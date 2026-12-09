/**
 * TwitchPulse — Background Service Worker (Manifest V3)
 * Handles background polling, live notifications, badge updates, auto-open,
 * activity history, Twitch OAuth, and tiled multi-stream launcher.
 */

import {
  DEFAULT_SETTINGS,
  sanitizeLogin,
  getStorageState,
  saveStorageState,
  isInQuietHours,
  checkChannelPublic,
  checkChannelsPublic,
  checkChannelsHelix,
  fetchVodsMetadata,
  startTwitchOAuth,
  fetchFollowedChannelsHelix,
} from './twitch-api.js';

const ALARM_NAME = 'twitchpulse-poll';
let isChecking = false;

/* =========================================================================
   LIFECYCLE & ALARMS
   ========================================================================= */

chrome.runtime.onInstalled.addListener(async (details) => {
  const state = await getStorageState();
  await saveStorageState({
    settings: state.settings,
    streamers: state.streamers,
    liveState: state.liveState,
    activityLog: state.activityLog,
  });
  await schedulePollAlarm(state.settings.pollIntervalMinutes);
  await updateBadge(state.streamers, state.liveState, state.settings);
  if (state.streamers.length > 0) {
    // Silent initial check on install/update so we don't spam notifications
    await checkAllStreamers({ silent: details.reason === 'install' });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  const state = await getStorageState();
  await schedulePollAlarm(state.settings.pollIntervalMinutes);
  await checkAllStreamers({ silent: false });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    await checkAllStreamers({ silent: false });
  }
});

async function schedulePollAlarm(minutes) {
  const periodInMinutes = Math.max(1, Math.min(60, Number(minutes) || 1));
  await chrome.alarms.clear(ALARM_NAME);
  chrome.alarms.create(ALARM_NAME, {
    delayInMinutes: periodInMinutes,
    periodInMinutes,
  });
}

/* =========================================================================
   BADGE & NOTIFICATIONS
   ========================================================================= */

async function updateBadge(streamers, liveState, settings) {
  const liveCount = streamers.filter((s) => liveState[s.login]?.isLive).length;
  const text = liveCount > 0 ? String(liveCount) : '';
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({
    color: settings.badgeColor || '#9146FF',
  });
  if (chrome.action.setBadgeTextColor) {
    await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  }
}

async function sendLiveNotification(streamer, info) {
  const notifId = `twitchpulse-live-${streamer.login}-${Date.now()}`;
  const displayName = info.displayName || streamer.displayName || streamer.login;
  const gamePrefix = info.game ? `[${info.game}] ` : '';
  const body = `${gamePrefix}${info.title || 'Just went live on Twitch!'}`;

  try {
    await chrome.notifications.create(notifId, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: `🔴 ${displayName} is LIVE!`,
      message: body.slice(0, 220),
      priority: streamer.vip ? 2 : 1,
      silent: false,
    });
  } catch (err) {
    console.warn('[TwitchPulse] Notification failed:', err);
  }
}

chrome.notifications.onClicked.addListener(async (notifId) => {
  if (!notifId.startsWith('twitchpulse-live-')) return;
  const parts = notifId.replace('twitchpulse-live-', '').split('-');
  parts.pop(); // remove timestamp
  const login = parts.join('-');
  if (login) {
    await openOrFocusChannel(login);
  }
  chrome.notifications.clear(notifId);
});

async function openOrFocusChannel(login) {
  const targetUrl = `https://www.twitch.tv/${encodeURIComponent(login)}`;
  const tabs = await chrome.tabs.query({ url: `*://www.twitch.tv/${login}*` });
  if (tabs.length > 0 && tabs[0].id) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    if (tabs[0].windowId) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

/* =========================================================================
   CORE POLLING ENGINE
   ========================================================================= */

async function checkAllStreamers({ silent = false } = {}) {
  if (isChecking) {
    return getStorageState();
  }
  isChecking = true;

  try {
    const state = await getStorageState();
    const { streamers, settings, liveState: prevLiveState } = state;
    let activityLog = [...state.activityLog];

    if (streamers.length === 0) {
      await updateBadge(streamers, {}, settings);
      await saveStorageState({ lastCheckedAt: Date.now() });
      return getStorageState();
    }

    const logins = streamers.map((s) => s.login);
    let freshMap = null;
    let authExpired = false;

    // Prefer Official Twitch Helix API if connected
    if (settings.clientId && settings.accessToken) {
      try {
        freshMap = await checkChannelsHelix(settings.clientId, settings.accessToken, logins);
      } catch (err) {
        if (err.message === 'TWITCH_AUTH_EXPIRED') {
          authExpired = true;
          console.warn('[TwitchPulse] Twitch token expired; falling back to public checker.');
        } else {
          console.warn('[TwitchPulse] Helix check error; falling back to public checker:', err);
        }
      }
    }

    // Fallback or default: Zero-Config Public Checker
    if (!freshMap) {
      freshMap = await checkChannelsPublic(logins, 5);
    }

    const nextLiveState = {};
    const quietHours = isInQuietHours(settings);
    const updatedStreamers = streamers.map((streamer) => {
      const info = freshMap[streamer.login];
      const prev = prevLiveState[streamer.login] || {};

      // If network error happened, preserve previous live state to avoid flicker
      if (!info || info.error) {
        nextLiveState[streamer.login] = prev;
        return streamer;
      }

      const wasLive = Boolean(prev.isLive);
      const isNowLive = Boolean(info.isLive);

      // Merge avatar & displayName cleanly
      const displayName =
        info.displayName && info.displayName.toLowerCase() !== streamer.login
          ? info.displayName
          : streamer.displayName || info.displayName || streamer.login;
      const avatarUrl = info.avatarUrl || streamer.avatarUrl || '';

      nextLiveState[streamer.login] = {
        isLive: isNowLive,
        title: info.title || '',
        game: info.game || '',
        viewers: info.viewers ?? null,
        startedAt: info.startedAt || (isNowLive ? prev.startedAt || new Date().toISOString() : null),
        thumbnailUrl: info.thumbnailUrl || '',
        tags: info.tags || [],
        source: info.source || 'public',
        updatedAt: Date.now(),
      };

      // Detect offline -> live transition
      if (!wasLive && isNowLive) {
        activityLog.unshift({
          id: `${streamer.login}-${Date.now()}`,
          login: streamer.login,
          displayName,
          game: info.game || '',
          title: info.title || 'Live on Twitch',
          avatarUrl,
          timestamp: Date.now(),
        });

        const shouldNotify =
          !silent &&
          settings.notificationsEnabled &&
          !quietHours &&
          streamer.notify !== false &&
          (!settings.notifyVipOnly || Boolean(streamer.vip));

        if (shouldNotify) {
          sendLiveNotification(streamer, { ...info, displayName });
        }

        if (!silent && streamer.autoOpen) {
          openOrFocusChannel(streamer.login);
        }
      }

      return {
        ...streamer,
        displayName,
        avatarUrl,
        lastSeenLive: isNowLive ? Date.now() : streamer.lastSeenLive || null,
      };
    });

    // Cap activity log to latest 50 events
    activityLog = activityLog.slice(0, 50);

    const nextSettings = authExpired
      ? { ...settings, accessToken: '', twitchUser: null }
      : settings;

    await saveStorageState({
      streamers: updatedStreamers,
      liveState: nextLiveState,
      activityLog,
      settings: nextSettings,
      lastCheckedAt: Date.now(),
    });

    await updateBadge(updatedStreamers, nextLiveState, nextSettings);
    return getStorageState();
  } finally {
    isChecking = false;
  }
}

/* =========================================================================
   STREAMER MANAGEMENT HELPERS
   ========================================================================= */

async function addStreamers(rawInputs, { silent = true } = {}) {
  const state = await getStorageState();
  const existingMap = new Map(state.streamers.map((s) => [s.login, s]));
  const added = [];

  for (const item of rawInputs) {
    const rawLogin = typeof item === 'string' ? item : item?.login;
    const login = sanitizeLogin(rawLogin);
    if (!login || existingMap.has(login)) continue;

    const entry = {
      login,
      displayName: (typeof item === 'object' && item.displayName) || login,
      avatarUrl: (typeof item === 'object' && item.avatarUrl) || '',
      vip: Boolean(typeof item === 'object' && item.vip),
      notify: typeof item === 'object' && item.notify === false ? false : true,
      autoOpen: Boolean(typeof item === 'object' && item.autoOpen),
      tags: Array.isArray(item?.tags) ? item.tags : [],
      notes: (typeof item === 'object' && item.notes) || '',
      addedAt: Date.now(),
      lastSeenLive: null,
    };
    existingMap.set(login, entry);
    added.push(entry);
  }

  const nextStreamers = Array.from(existingMap.values());
  await saveStorageState({ streamers: nextStreamers });

  if (added.length > 0) {
    const fresh = await checkAllStreamers({ silent });
    return { addedCount: added.length, state: fresh };
  }
  return { addedCount: 0, state };
}

async function openTiledMultiStream(logins) {
  const unique = [...new Set(logins.map(sanitizeLogin).filter(Boolean))].slice(0, 4);
  if (unique.length === 0) return;

  const currentWin = await chrome.windows.getCurrent();
  const screenLeft = Math.max(0, currentWin.left ?? 0);
  const screenTop = Math.max(0, currentWin.top ?? 0);
  const screenW = Math.max(800, currentWin.width ?? 1440);
  const screenH = Math.max(600, currentWin.height ?? 900);

  const count = unique.length;
  const cols = count === 1 ? 1 : 2;
  const rows = count <= 2 ? 1 : 2;
  const tileW = Math.floor(screenW / cols);
  const tileH = Math.floor(screenH / rows);

  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    await chrome.windows.create({
      url: `https://www.twitch.tv/${encodeURIComponent(unique[i])}`,
      type: 'popup',
      left: screenLeft + col * tileW,
      top: screenTop + row * tileH,
      width: Math.max(400, tileW),
      height: Math.max(300, tileH),
    });
  }
}

/* =========================================================================
   USERNAME-BASED AUTO-SYNC VIA LOGGED-IN TWITCH.TV TAB
   ========================================================================= */

function waitForTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };

    const listener = (updatedId, changeInfo) => {
      if (updatedId === tabId && changeInfo.status === 'complete') {
        finish();
      }
    };

    chrome.tabs.onUpdated.addListener(listener);
    const timer = setTimeout(finish, timeoutMs);

    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        finish();
        return;
      }
      if (tab && tab.status === 'complete') {
        finish();
      }
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncFollowsViaBrowserTab() {
  let tab = null;
  let createdTempTab = false;

  // Check if user already has Twitch Following page open
  const existingFollowing = await chrome.tabs.query({
    url: 'https://www.twitch.tv/directory/following*',
  });

  if (existingFollowing.length > 0) {
    tab = existingFollowing[0];
  } else {
    // Open Twitch Following Channels quietly in the background
    tab = await chrome.tabs.create({
      url: 'https://www.twitch.tv/directory/following/channels',
      active: false,
    });
    createdTempTab = true;
    await waitForTabComplete(tab.id, 15000);
    // Give Twitch's React SPA a moment to hydrate the followed channels grid
    await delay(2800);
  }

  let scrapeResp = null;
  // Retry messaging the content script a couple times in case it's still initializing
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      scrapeResp = await chrome.tabs.sendMessage(tab.id, {
        type: 'SCRAPE_TWITCH_FOLLOWS',
        autoScroll: true,
      });
      if (scrapeResp && scrapeResp.ok) break;
    } catch {
      await delay(1000);
    }
  }

  // If user is not signed into Twitch in Chrome, bring the tab forward so they can sign in
  if (!scrapeResp || !scrapeResp.ok || scrapeResp.notLoggedIn) {
    if (createdTempTab && tab?.id) {
      await chrome.tabs.update(tab.id, { active: true });
    }
    return {
      needsLogin: true,
      addedCount: 0,
      totalFound: 0,
      state: await getStorageState(),
    };
  }

  const channels = Array.isArray(scrapeResp.channels) ? scrapeResp.channels : [];

  // Close the temporary background tab once scraping finishes
  if (createdTempTab && tab?.id) {
    try {
      await chrome.tabs.remove(tab.id);
    } catch {
      // Tab may have been closed by user already
    }
  }

  if (channels.length === 0) {
    return {
      needsLogin: false,
      addedCount: 0,
      totalFound: 0,
      state: await getStorageState(),
    };
  }

  const res = await addStreamers(channels, { silent: true });
  return {
    needsLogin: false,
    addedCount: res.addedCount,
    totalFound: channels.length,
    state: res.state,
  };
}

/* =========================================================================
   MESSAGE ROUTER (Popup, Options, Content Script)
   ========================================================================= */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((res) => sendResponse({ ok: true, ...res }))
    .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));
  return true; // Keep channel open for async response
});

async function handleMessage(msg) {
  switch (msg.type) {
    case 'GET_STATE': {
      const state = await getStorageState();
      return { state };
    }

    case 'SET_MY_USERNAME': {
      const login = sanitizeLogin(msg.username);
      if (!login) {
        throw new Error('Please enter a valid Twitch username (letters, numbers, underscores).');
      }
      const state = await getStorageState();
      // Fetch public Twitch profile avatar & display name for the user
      const profile = await checkChannelPublic(login);
      const nextSettings = {
        ...state.settings,
        myUsername: login,
        myDisplayName: profile.displayName || login,
        myAvatarUrl: profile.avatarUrl || '',
      };
      await saveStorageState({ settings: nextSettings });

      if (msg.autoSyncNow !== false) {
        // If connected via Helix OAuth, use Helix; otherwise use browser tab sync
        if (nextSettings.clientId && nextSettings.accessToken && nextSettings.twitchUser?.id) {
          const followed = await fetchFollowedChannelsHelix(
            nextSettings.clientId,
            nextSettings.accessToken,
            nextSettings.twitchUser.id
          );
          const { addedCount, state: freshState } = await addStreamers(followed, { silent: true });
          return { addedCount, totalFound: followed.length, needsLogin: false, state: freshState };
        }
        return await syncFollowsViaBrowserTab();
      }
      return { addedCount: 0, totalFound: 0, needsLogin: false, state: await getStorageState() };
    }

    case 'SYNC_FOLLOWS_BY_USERNAME': {
      const state = await getStorageState();
      const { clientId, accessToken, twitchUser } = state.settings;
      if (clientId && accessToken && twitchUser?.id) {
        const followed = await fetchFollowedChannelsHelix(clientId, accessToken, twitchUser.id);
        const { addedCount, state: freshState } = await addStreamers(followed, { silent: true });
        return { addedCount, totalFound: followed.length, needsLogin: false, state: freshState };
      }
      return await syncFollowsViaBrowserTab();
    }

    case 'PASSIVE_SYNC_FOLLOWS': {
      const state = await getStorageState();
      if (!state.settings.autoSyncOnTwitchVisit) {
        return { addedCount: 0 };
      }
      const channels = Array.isArray(msg.channels) ? msg.channels : [];
      if (channels.length === 0) return { addedCount: 0 };
      const res = await addStreamers(channels, { silent: true });
      return { addedCount: res.addedCount };
    }

    case 'REFRESH_NOW': {
      const state = await checkAllStreamers({ silent: false });
      return { state };
    }

    case 'ADD_STREAMERS': {
      const list = Array.isArray(msg.streamers) ? msg.streamers : [msg.login];
      return await addStreamers(list, { silent: true });
    }

    case 'REMOVE_STREAMER': {
      const login = sanitizeLogin(msg.login);
      const state = await getStorageState();
      const streamers = state.streamers.filter((s) => s.login !== login);
      const liveState = { ...state.liveState };
      delete liveState[login];
      await saveStorageState({ streamers, liveState });
      await updateBadge(streamers, liveState, state.settings);
      return { state: await getStorageState() };
    }

    case 'UPDATE_STREAMER': {
      const login = sanitizeLogin(msg.login);
      const state = await getStorageState();
      const streamers = state.streamers.map((s) =>
        s.login === login ? { ...s, ...(msg.patch || {}) } : s
      );
      await saveStorageState({ streamers });
      return { state: await getStorageState() };
    }

    case 'UPDATE_SETTINGS': {
      const state = await getStorageState();
      const nextSettings = { ...state.settings, ...(msg.patch || {}) };
      await saveStorageState({ settings: nextSettings });
      if (msg.patch && msg.patch.pollIntervalMinutes !== undefined) {
        await schedulePollAlarm(nextSettings.pollIntervalMinutes);
      }
      await updateBadge(state.streamers, state.liveState, nextSettings);
      return { state: await getStorageState() };
    }

    case 'START_TWITCH_OAUTH': {
      const state = await getStorageState();
      const clientId = (msg.clientId || state.settings.clientId || '').trim();
      const { accessToken, twitchUser } = await startTwitchOAuth(clientId);
      const nextSettings = {
        ...state.settings,
        clientId,
        accessToken,
        twitchUser,
      };
      await saveStorageState({ settings: nextSettings });

      // Automatically import followed channels right after connecting
      const followed = await fetchFollowedChannelsHelix(clientId, accessToken, twitchUser.id);
      const { addedCount, state: freshState } = await addStreamers(followed, { silent: true });
      return { addedCount, twitchUser, state: freshState };
    }

    case 'SYNC_HELIX_FOLLOWS': {
      const state = await getStorageState();
      const { clientId, accessToken, twitchUser } = state.settings;
      if (!clientId || !accessToken || !twitchUser?.id) {
        throw new Error('Twitch account is not connected.');
      }
      const followed = await fetchFollowedChannelsHelix(clientId, accessToken, twitchUser.id);
      const { addedCount, state: freshState } = await addStreamers(followed, { silent: true });
      return { addedCount, totalFollowed: followed.length, state: freshState };
    }

    case 'DISCONNECT_TWITCH': {
      const state = await getStorageState();
      const nextSettings = {
        ...state.settings,
        accessToken: '',
        twitchUser: null,
      };
      await saveStorageState({ settings: nextSettings });
      return { state: await getStorageState() };
    }

    case 'OPEN_MULTISTREAM_TILED': {
      await openTiledMultiStream(msg.logins || []);
      return {};
    }

    case 'GET_VOD_METADATA': {
      const state = await getStorageState();
      const ids = Array.isArray(msg.videoIds) ? msg.videoIds : [];
      const metadata = await fetchVodsMetadata(ids, state.settings);
      return { metadata };
    }

    case 'CLEAR_ACTIVITY_LOG': {
      await saveStorageState({ activityLog: [] });
      return { state: await getStorageState() };
    }

    case 'IMPORT_BACKUP': {
      const payload = msg.payload || {};
      const state = await getStorageState();
      const nextSettings = payload.settings
        ? { ...DEFAULT_SETTINGS, ...state.settings, ...payload.settings }
        : state.settings;
      await saveStorageState({ settings: nextSettings });
      if (Array.isArray(payload.streamers)) {
        const res = await addStreamers(payload.streamers, { silent: true });
        return { addedCount: res.addedCount, state: res.state };
      }
      return { addedCount: 0, state: await getStorageState() };
    }

    default:
      throw new Error(`Unknown message type: ${msg.type}`);
  }
}
