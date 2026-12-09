/**
 * TwitchPulse — Options Page Controller
 */

import { sanitizeLogin } from './twitch-api.js';

const $ = (id) => document.getElementById(id);

let appState = null;
let toastTimer = null;

function sendBg(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!resp || !resp.ok) {
        reject(new Error(resp?.error || 'Request failed'));
        return;
      }
      resolve(resp);
    });
  });
}

function showStatus(text, isError = false) {
  const el = $('statusToast');
  el.textContent = text;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3800);
}

function renderState(state) {
  appState = state;
  const s = state.settings;

  document.documentElement.setAttribute('data-theme', s.theme || 'dark');

  // Your Twitch Username
  const activeUsername = s.myUsername || s.twitchUser?.login || '';
  $('myUsernameInput').value = activeUsername;
  $('usernameStatusBadge').textContent = activeUsername ? `@${activeUsername}` : 'Not Set';
  $('usernameStatusBadge').classList.toggle('connected', Boolean(activeUsername));
  $('autoSyncOnTwitchVisit').checked = s.autoSyncOnTwitchVisit !== false;

  // Redirect URI
  $('redirectUriCode').textContent = chrome.identity.getRedirectURL();

  // OAuth status
  const isConnected = Boolean(s.clientId && s.accessToken && s.twitchUser);
  $('oauthBadge').textContent = isConnected ? `Connected (@${s.twitchUser.login})` : 'Zero-Config Mode';
  $('oauthBadge').classList.toggle('connected', isConnected);
  $('connectedBox').classList.toggle('hidden', !isConnected);
  $('oauthSetupBox').classList.toggle('hidden', isConnected);

  if (isConnected) {
    $('connectedAvatar').src = s.twitchUser.profile_image_url || '../icons/icon48.png';
    $('connectedName').textContent = s.twitchUser.display_name || s.twitchUser.login;
  }
  $('clientIdInput').value = s.clientId || '';

  // Polling & notifications
  $('pollInterval').value = String(s.pollIntervalMinutes || 1);
  $('notificationsEnabled').checked = Boolean(s.notificationsEnabled);
  $('notifyVipOnly').checked = Boolean(s.notifyVipOnly);
  $('dndEnabled').checked = Boolean(s.dndEnabled);
  $('dndStart').value = s.dndStart || '23:00';
  $('dndEnd').value = s.dndEnd || '08:00';

  // Appearance
  $('themeSelect').value = s.theme || 'dark';
  $('showThumbnails').checked = Boolean(s.showThumbnails);
  document.querySelectorAll('.swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.color === (s.badgeColor || '#9146FF'));
  });
}

async function updateSetting(patch, feedback = 'Settings saved') {
  try {
    const res = await sendBg({ type: 'UPDATE_SETTINGS', patch });
    renderState(res.state);
    if (feedback) showStatus(feedback);
  } catch (err) {
    showStatus(err.message, true);
  }
}

function bindEvents() {
  // Save Username & Sync Follows
  $('btnSaveUsername').addEventListener('click', async () => {
    const username = sanitizeLogin($('myUsernameInput').value);
    if (!username) {
      showStatus('Please enter a valid Twitch username.', true);
      return;
    }
    showStatus(`Connecting @${username} and syncing your follows...`);
    try {
      const res = await sendBg({ type: 'SET_MY_USERNAME', username, autoSyncNow: true });
      renderState(res.state);
      if (res.needsLogin) {
        showStatus(`Saved @${username}! Sign in to Twitch in the tab that opened, then click Save & Sync again.`, true);
      } else {
        showStatus(`Synced ${res.totalFound} followed channels for @${username} (${res.addedCount} new)!`);
      }
    } catch (err) {
      showStatus(err.message, true);
    }
  });

  $('autoSyncOnTwitchVisit').addEventListener('change', (e) =>
    updateSetting({ autoSyncOnTwitchVisit: e.target.checked })
  );

  // Copy Redirect URI
  $('btnCopyRedirect').addEventListener('click', async () => {
    const uri = chrome.identity.getRedirectURL();
    await navigator.clipboard.writeText(uri);
    showStatus('Copied Redirect URL!');
  });

  // Connect Twitch OAuth
  $('btnConnectTwitch').addEventListener('click', async () => {
    const clientId = $('clientIdInput').value.trim();
    if (!clientId) {
      showStatus('Please paste your Twitch Client ID first.', true);
      return;
    }
    showStatus('Opening Twitch login...');
    try {
      const res = await sendBg({ type: 'START_TWITCH_OAUTH', clientId });
      renderState(res.state);
      showStatus(`Connected as @${res.twitchUser.login} and imported ${res.addedCount} followed channels!`);
    } catch (err) {
      showStatus(err.message, true);
    }
  });

  // Sync Follows Now
  $('btnSyncFollows').addEventListener('click', async () => {
    showStatus('Syncing followed channels...');
    try {
      const res = await sendBg({ type: 'SYNC_HELIX_FOLLOWS' });
      renderState(res.state);
      showStatus(`Synced ${res.totalFollowed} follows (${res.addedCount} newly added)!`);
    } catch (err) {
      showStatus(err.message, true);
    }
  });

  // Disconnect Twitch
  $('btnDisconnect').addEventListener('click', async () => {
    const res = await sendBg({ type: 'DISCONNECT_TWITCH' });
    renderState(res.state);
    showStatus('Disconnected Twitch account (switched to Zero-Config Mode).');
  });

  // Polling & Notifications
  $('pollInterval').addEventListener('change', (e) =>
    updateSetting({ pollIntervalMinutes: Number(e.target.value) })
  );
  $('notificationsEnabled').addEventListener('change', (e) =>
    updateSetting({ notificationsEnabled: e.target.checked })
  );
  $('notifyVipOnly').addEventListener('change', (e) =>
    updateSetting({ notifyVipOnly: e.target.checked })
  );
  $('dndEnabled').addEventListener('change', (e) =>
    updateSetting({ dndEnabled: e.target.checked })
  );
  $('dndStart').addEventListener('change', (e) =>
    updateSetting({ dndStart: e.target.value })
  );
  $('dndEnd').addEventListener('change', (e) =>
    updateSetting({ dndEnd: e.target.value })
  );

  // Appearance
  $('themeSelect').addEventListener('change', (e) =>
    updateSetting({ theme: e.target.value })
  );
  $('showThumbnails').addEventListener('change', (e) =>
    updateSetting({ showThumbnails: e.target.checked })
  );
  $('badgeSwatches').addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch');
    if (!btn) return;
    updateSetting({ badgeColor: btn.dataset.color });
  });

  // Bulk Add
  $('btnBulkAdd').addEventListener('click', async () => {
    const raw = $('bulkInput').value.trim();
    if (!raw) return;
    const logins = raw
      .split(/[\n,\s]+/)
      .map(sanitizeLogin)
      .filter(Boolean);
    if (logins.length === 0) {
      showStatus('No valid Twitch usernames found.', true);
      return;
    }
    showStatus(`Adding ${logins.length} streamer(s)...`);
    try {
      const res = await sendBg({ type: 'ADD_STREAMERS', streamers: logins });
      renderState(res.state);
      $('bulkInput').value = '';
      showStatus(`Added ${res.addedCount} new streamer(s)!`);
    } catch (err) {
      showStatus(err.message, true);
    }
  });

  // Export JSON Backup
  $('btnExportJson').addEventListener('click', () => {
    if (!appState) return;
    const exportObj = {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      streamers: appState.streamers,
      settings: {
        ...appState.settings,
        accessToken: '', // Never export secret OAuth token
      },
    };
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twitchpulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showStatus('Backup exported!');
  });

  // Import JSON Backup
  $('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await sendBg({ type: 'IMPORT_BACKUP', payload });
      renderState(res.state);
      showStatus(`Backup imported! Added ${res.addedCount} streamer(s).`);
    } catch (err) {
      showStatus(`Invalid backup file: ${err.message}`, true);
    } finally {
      e.target.value = '';
    }
  });
}

async function init() {
  bindEvents();
  const res = await sendBg({ type: 'GET_STATE' });
  renderState(res.state);
}

init();
