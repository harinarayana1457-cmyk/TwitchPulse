/**
 * TwitchPulse — Popup UI Controller (Redesigned Hero Cards & Crisp SVG Icons)
 */

import { sanitizeLogin, parseStreamTarget, getPreviewThumbnailUrl } from './twitch-api.js';

let appState = {
  streamers: [],
  settings: {},
  liveState: {},
  activityLog: [],
  lastCheckedAt: null,
};

let activeTab = 'live'; // 'live' | 'offline' | 'activity'
let searchQuery = '';
let vipOnly = false;
let selectedTag = '';
let selectedMulti = new Set();
let editingLogin = null;
let toastTimer = null;
let forceShowUsernameSetup = false;
let userManuallySwitchedTab = false;

/* =========================================================================
   CRISP INLINE SVG ICONS
   ========================================================================= */

const ICONS = {
  starFilled: `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  starOutline: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  bell: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
  bellOff: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
  zap: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
  x: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  play: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  playSm: `<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  popout: `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  chat: `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  vod: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 15 12 10 15 10 9"/></svg>`,
  radio: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
};

/* =========================================================================
   DOM REFERENCES
   ========================================================================= */

const $ = (id) => document.getElementById(id);

const els = {
  livePill: $('livePill'),
  livePillCount: $('livePillCount'),
  btnQuadView: $('btnQuadView'),
  btnToggleAdd: $('btnToggleAdd'),
  btnSyncTwitch: $('btnSyncTwitch'),
  btnRefresh: $('btnRefresh'),
  btnTheme: $('btnTheme'),
  btnSettings: $('btnSettings'),
  usernameSetup: $('usernameSetup'),
  usernameForm: $('usernameForm'),
  myUsernameInput: $('myUsernameInput'),
  btnConnectUsername: $('btnConnectUsername'),
  userStrip: $('userStrip'),
  userStripAvatar: $('userStripAvatar'),
  userStripName: $('userStripName'),
  btnQuickSync: $('btnQuickSync'),
  btnChangeUser: $('btnChangeUser'),
  addForm: $('addForm'),
  addInput: $('addInput'),
  btnPlayAny: $('btnPlayAny'),
  btnQuadAny: $('btnQuadAny'),
  toast: $('toast'),
  tabLiveCount: $('tabLiveCount'),
  tabOfflineCount: $('tabOfflineCount'),
  tabActivityCount: $('tabActivityCount'),
  toolbar: $('toolbar'),
  searchInput: $('searchInput'),
  btnVipFilter: $('btnVipFilter'),
  tagFilter: $('tagFilter'),
  sortSelect: $('sortSelect'),
  multiBar: $('multiBar'),
  multiCount: $('multiCount'),
  btnQuadSelected: $('btnQuadSelected'),
  btnTileWatch: $('btnTileWatch'),
  btnClearMulti: $('btnClearMulti'),
  contentList: $('contentList'),
  footerStatus: $('footerStatus'),
  btnFooterThumbs: $('btnFooterThumbs'),
  btnFooterOptions: $('btnFooterOptions'),
  // Modal
  editModal: $('editModal'),
  modalTitle: $('modalTitle'),
  modalTagsInput: $('modalTagsInput'),
  modalNotesInput: $('modalNotesInput'),
  modalVipCheck: $('modalVipCheck'),
  modalNotifyCheck: $('modalNotifyCheck'),
  modalAutoOpenCheck: $('modalAutoOpenCheck'),
  btnCloseModal: $('btnCloseModal'),
  btnCancelModal: $('btnCancelModal'),
  btnSaveModal: $('btnSaveModal'),
};

/* =========================================================================
   MESSAGING & UTILITIES
   ========================================================================= */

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

function showToast(text, isError = false) {
  els.toast.textContent = text;
  els.toast.classList.toggle('error', isError);
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 3600);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatViewers(n) {
  if (typeof n !== 'number' || Number.isNaN(n)) return '';
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

function formatUptime(startedAt) {
  if (!startedAt) return '';
  const diffMs = Math.max(0, Date.now() - new Date(startedAt).getTime());
  const mins = Math.floor(diffMs / 60000);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs > 0) return `${hrs}h ${remMins}m`;
  return `${remMins}m`;
}

function formatTimeAgo(ts) {
  if (!ts) return 'Never';
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

function openUrl(url) {
  chrome.tabs.create({ url });
}

function openPopout(url, width = 960, height = 560) {
  chrome.windows.create({ url, type: 'popup', width, height });
}

/* =========================================================================
   INITIALIZATION
   ========================================================================= */

async function init() {
  bindEvents();
  try {
    const res = await sendBg({ type: 'GET_STATE' });
    applyState(res.state);

    const liveCount = getLiveStreamers().length;
    if (liveCount === 0 && appState.streamers.length > 0) {
      setActiveTab('offline');
    }

    const ageMs = appState.lastCheckedAt ? Date.now() - appState.lastCheckedAt : Infinity;
    if (appState.streamers.length > 0 && ageMs > 45000) {
      refreshNow(true);
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function applyState(state) {
  if (!state) return;
  appState = state;
  const s = appState.settings;
  document.documentElement.setAttribute('data-theme', s.theme || 'dark');
  els.sortSelect.value = s.sortBy || 'favorites';
  els.btnFooterThumbs.textContent = s.showThumbnails ? 'Compact View' : 'Show Previews';

  const activeUserLogin = s.twitchUser?.login || s.myUsername || '';
  const activeDisplayName = s.twitchUser?.display_name || s.myDisplayName || activeUserLogin;
  const activeAvatar = s.twitchUser?.profile_image_url || s.myAvatarUrl || '../icons/icon32.png';

  const hasUser = Boolean(activeUserLogin) && !forceShowUsernameSetup;
  els.usernameSetup.classList.toggle('hidden', hasUser);
  els.userStrip.classList.toggle('hidden', !hasUser);

  if (hasUser) {
    els.userStripAvatar.src = activeAvatar;
    els.userStripName.textContent = `@${activeDisplayName}`;
  } else if (activeUserLogin && !els.myUsernameInput.value) {
    els.myUsernameInput.value = activeUserLogin;
  }

  for (const login of [...selectedMulti]) {
    if (!appState.liveState[login]?.isLive) {
      selectedMulti.delete(login);
    }
  }

  populateTagFilter();
  renderAll();
}

function populateTagFilter() {
  const tags = new Set();
  for (const s of appState.streamers) {
    for (const t of s.tags || []) {
      if (t) tags.add(t);
    }
  }
  const prev = selectedTag;
  const sorted = [...tags].sort((a, b) => a.localeCompare(b));
  els.tagFilter.innerHTML =
    `<option value="">All Tags</option>` +
    sorted.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
  if (tags.has(prev)) {
    els.tagFilter.value = prev;
  } else {
    selectedTag = '';
    els.tagFilter.value = '';
  }
}

/* =========================================================================
   FILTERING & SORTING
   ========================================================================= */

function getLiveStreamers() {
  return appState.streamers.filter((s) => appState.liveState[s.login]?.isLive);
}

function getOfflineStreamers() {
  return appState.streamers.filter((s) => !appState.liveState[s.login]?.isLive);
}

function filterAndSort(list, isLiveList) {
  const q = searchQuery.trim().toLowerCase();
  let filtered = list.filter((s) => {
    if (vipOnly && !s.vip) return false;
    if (selectedTag && !(s.tags || []).includes(selectedTag)) return false;
    if (!q) return true;
    const live = appState.liveState[s.login] || {};
    const hay = [
      s.login,
      s.displayName,
      s.notes,
      ...(s.tags || []),
      live.title,
      live.game,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const sortBy = appState.settings.sortBy || 'favorites';
  filtered.sort((a, b) => {
    const la = appState.liveState[a.login] || {};
    const lb = appState.liveState[b.login] || {};

    if (sortBy === 'favorites') {
      if (Boolean(a.vip) !== Boolean(b.vip)) return a.vip ? -1 : 1;
      if (isLiveList) {
        const va = la.viewers ?? -1;
        const vb = lb.viewers ?? -1;
        if (va !== vb) return vb - va;
      }
      return (a.displayName || a.login).localeCompare(b.displayName || b.login);
    }
    if (sortBy === 'viewers') {
      const va = la.viewers ?? -1;
      const vb = lb.viewers ?? -1;
      if (va !== vb) return vb - va;
      return (a.displayName || a.login).localeCompare(b.displayName || b.login);
    }
    if (sortBy === 'uptime') {
      const ta = la.startedAt ? new Date(la.startedAt).getTime() : Infinity;
      const tb = lb.startedAt ? new Date(lb.startedAt).getTime() : Infinity;
      if (ta !== tb) return ta - tb;
      return (a.displayName || a.login).localeCompare(b.displayName || b.login);
    }
    return (a.displayName || a.login).localeCompare(b.displayName || b.login);
  });

  return filtered;
}

/* =========================================================================
   RENDERING
   ========================================================================= */

function renderAll() {
  const liveList = getLiveStreamers();
  const offlineList = getOfflineStreamers();

  els.livePillCount.textContent = String(liveList.length);
  els.livePill.classList.toggle('hidden', liveList.length === 0);
  els.tabLiveCount.textContent = String(liveList.length);
  els.tabOfflineCount.textContent = String(offlineList.length);
  els.tabActivityCount.textContent = String(appState.activityLog.length);

  els.toolbar.classList.toggle('hidden', activeTab === 'activity');
  updateMultiBar();

  const checkedLabel = appState.lastCheckedAt
    ? `Updated ${formatTimeAgo(appState.lastCheckedAt)}`
    : 'Ready';
  els.footerStatus.textContent = checkedLabel;

  if (activeTab === 'live') {
    renderStreamersList(filterAndSort(liveList, true), true);
  } else if (activeTab === 'offline') {
    renderStreamersList(filterAndSort(offlineList, false), false);
  } else {
    renderActivityList();
  }
}

function updateMultiBar() {
  const show = activeTab === 'live' && selectedMulti.size >= 2;
  els.multiBar.classList.toggle('hidden', !show);
  els.multiCount.textContent = `${selectedMulti.size} streams selected`;
}

function renderAvatar(streamer, isLive) {
  const initial = escapeHtml((streamer.displayName || streamer.login || '?')[0].toUpperCase());
  const imgHtml = streamer.avatarUrl
    ? `<img class="avatar avatar-img" src="${escapeHtml(streamer.avatarUrl)}" alt="" /><div class="avatar avatar-fallback hidden">${initial}</div>`
    : `<div class="avatar">${initial}</div>`;
  return `<div class="avatar-wrap ${isLive ? 'live' : ''}" data-action="watch" data-login="${escapeHtml(streamer.login)}">${imgHtml}</div>`;
}

function renderStreamersList(list, isLiveTab) {
  if (appState.streamers.length === 0) {
    els.contentList.innerHTML = `
      <div class="empty-state">
        <img src="../icons/icon128.png" alt="TwitchPulse" class="empty-brand-logo" />
        <div class="empty-title">Track your Twitch follows</div>
        <div class="empty-desc">
          Enter your Twitch username above to automatically pull all your followed channels, or click <strong>+</strong> to add any streamer manually.
        </div>
        <div class="empty-actions">
          <button class="btn-gradient" id="emptySyncBtn">Sync My Follows</button>
        </div>
      </div>
    `;
    $('emptySyncBtn')?.addEventListener('click', syncFromTwitch);
    return;
  }

  if (list.length === 0) {
    const msg = isLiveTab
      ? (searchQuery || vipOnly || selectedTag
        ? 'No live streamers match your current filters.'
        : 'None of your tracked streamers are live right now.')
      : 'No offline streamers match your current filters.';
    els.contentList.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon-circle">${ICONS.moon}</div>
        <div class="empty-title">${isLiveTab ? 'All quiet right now' : 'No matches found'}</div>
        <div class="empty-desc">${escapeHtml(msg)}</div>
      </div>
    `;
    return;
  }

  const showThumbs = Boolean(appState.settings.showThumbnails);
  els.contentList.innerHTML = list
    .map((s, idx) => (isLiveTab ? renderLiveCard(s, showThumbs, idx) : renderOfflineCard(s, idx)))
    .join('');
}

function renderLiveCard(s, showThumbs, idx) {
  const live = appState.liveState[s.login] || {};
  const login = escapeHtml(s.login);
  const name = escapeHtml(s.displayName || s.login);
  const title = escapeHtml(live.title || 'Live on Twitch');
  const game = escapeHtml(live.game || '');
  const viewers = formatViewers(live.viewers);
  const uptime = formatUptime(live.startedAt);
  const thumbUrl = escapeHtml(live.thumbnailUrl || getPreviewThumbnailUrl(s.login));
  const checked = selectedMulti.has(s.login) ? 'checked' : '';
  const delayStyle = `animation-delay: ${Math.min(idx * 35, 220)}ms`;

  const tagsHtml = (s.tags || [])
    .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
    .join('');

  return `
    <article class="card ${s.vip ? 'is-vip' : ''}" data-login="${login}" style="${delayStyle}">
      ${showThumbs ? `
        <div class="hero-thumb" data-action="watch" data-login="${login}">
          <img src="${thumbUrl}" alt="${name} live preview" loading="lazy" />
          <div class="hero-scrim"></div>
          <div class="hero-play-overlay">
            <div class="hero-play-circle">${ICONS.play}</div>
          </div>
          <div class="hero-top-left">
            <span class="hero-live-badge"><span class="pulse-dot"></span>LIVE</span>
          </div>
          <div class="hero-top-right">
            <label class="multi-check-pill" title="Select for Multi-Stream watch">
              <input type="checkbox" data-action="multi" data-login="${login}" ${checked} />
            </label>
          </div>
          <div class="hero-bottom-left">
            ${viewers ? `<span class="glass-pill"><span class="v-dot"></span>${viewers}</span>` : ''}
          </div>
          <div class="hero-bottom-right">
            ${uptime ? `<span class="glass-pill">${uptime}</span>` : ''}
          </div>
        </div>
      ` : ''}

      <div class="card-body">
        <div class="card-top">
          ${!showThumbs ? `<input type="checkbox" class="multi-check-inline" data-action="multi" data-login="${login}" title="Select for Multi-Stream" ${checked} />` : ''}
          ${renderAvatar(s, true)}
          <div class="card-info" data-action="watch" data-login="${login}">
            <div class="card-header-row">
              <div class="streamer-name">
                ${s.vip ? `<span class="vip-badge" title="VIP Favorite">${ICONS.starFilled}</span>` : ''}
                <span>${name}</span>
              </div>
              ${!showThumbs ? `
                <div class="live-meta">
                  ${viewers ? `<span class="viewer-badge">● ${viewers}</span>` : ''}
                  ${uptime ? `<span class="uptime-badge">${uptime}</span>` : ''}
                </div>
              ` : ''}
            </div>
            <div class="stream-title" title="${title}">${title}</div>
            ${game || tagsHtml ? `
              <div class="stream-sub">
                ${game ? `<span class="game-pill" title="${game}">${game}</span>` : ''}
                ${tagsHtml}
              </div>
            ` : ''}
            ${s.notes ? `<div class="note-line" title="${escapeHtml(s.notes)}">${escapeHtml(s.notes)}</div>` : ''}
          </div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button class="mini-btn watch" data-action="watch" data-login="${login}">${ICONS.playSm} Watch</button>
            <button class="mini-btn" data-action="popout" data-login="${login}" title="Open popout player">${ICONS.popout} Popout</button>
            <button class="mini-btn" data-action="chat" data-login="${login}" title="Open popout chat">${ICONS.chat} Chat</button>
          </div>
          <div class="action-group">
            <button class="mini-icon ${s.vip ? 'active-vip' : ''}" data-action="vip" data-login="${login}" title="Toggle VIP Favorite">${s.vip ? ICONS.starFilled : ICONS.starOutline}</button>
            <button class="mini-icon ${s.notify !== false ? 'active-notify' : ''}" data-action="notify" data-login="${login}" title="Toggle live alert">${s.notify !== false ? ICONS.bell : ICONS.bellOff}</button>
            <button class="mini-icon ${s.autoOpen ? 'active-auto' : ''}" data-action="autoOpen" data-login="${login}" title="Auto-open tab when live">${ICONS.zap}</button>
            <button class="mini-icon" data-action="edit" data-login="${login}" title="Edit tags & notes">${ICONS.tag}</button>
            <button class="mini-icon danger" data-action="remove" data-login="${login}" title="Remove streamer">${ICONS.x}</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

function renderOfflineCard(s, idx) {
  const login = escapeHtml(s.login);
  const name = escapeHtml(s.displayName || s.login);
  const lastSeen = s.lastSeenLive ? `Last live ${formatTimeAgo(s.lastSeenLive)}` : 'Offline';
  const tagsHtml = (s.tags || [])
    .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
    .join('');
  const delayStyle = `animation-delay: ${Math.min(idx * 20, 180)}ms`;

  return `
    <article class="card offline ${s.vip ? 'is-vip' : ''}" data-login="${login}" style="${delayStyle}">
      <div class="card-body">
        <div class="card-top">
          ${renderAvatar(s, false)}
          <div class="card-info" data-action="watch" data-login="${login}">
            <div class="card-header-row">
              <div class="streamer-name">
                ${s.vip ? `<span class="vip-badge">${ICONS.starFilled}</span>` : ''}
                <span>${name}</span>
              </div>
              <div class="action-group">
                <button class="mini-icon" data-action="vods" data-login="${login}" title="Watch Past Broadcasts (VODs)">${ICONS.vod}</button>
                <button class="mini-icon ${s.vip ? 'active-vip' : ''}" data-action="vip" data-login="${login}" title="Toggle VIP Favorite">${s.vip ? ICONS.starFilled : ICONS.starOutline}</button>
                <button class="mini-icon ${s.notify !== false ? 'active-notify' : ''}" data-action="notify" data-login="${login}" title="Toggle live alert">${s.notify !== false ? ICONS.bell : ICONS.bellOff}</button>
                <button class="mini-icon ${s.autoOpen ? 'active-auto' : ''}" data-action="autoOpen" data-login="${login}" title="Auto-open tab when live">${ICONS.zap}</button>
                <button class="mini-icon" data-action="edit" data-login="${login}" title="Edit tags & notes">${ICONS.tag}</button>
                <button class="mini-icon danger" data-action="remove" data-login="${login}" title="Remove streamer">${ICONS.x}</button>
              </div>
            </div>
            <div class="offline-sub">${escapeHtml(lastSeen)}</div>
            ${tagsHtml ? `<div class="stream-sub">${tagsHtml}</div>` : ''}
            ${s.notes ? `<div class="note-line">${escapeHtml(s.notes)}</div>` : ''}
          </div>
        </div>
      </div>
    </article>
  `;
}

function renderActivityList() {
  const log = appState.activityLog || [];
  if (log.length === 0) {
    els.contentList.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon-circle">${ICONS.clock}</div>
        <div class="empty-title">No go-live activity yet</div>
        <div class="empty-desc">Whenever a tracked streamer goes live, it will appear here so you never miss what happened.</div>
      </div>
    `;
    return;
  }

  els.contentList.innerHTML = `
    <div class="activity-header-bar">
      <span>Recent Go-Live Events</span>
      <button class="link-btn" id="btnClearActivity">Clear History</button>
    </div>
    ${log.map((ev) => `
      <div class="activity-item" data-action="watch" data-login="${escapeHtml(ev.login)}">
        <div class="avatar-wrap">
          ${ev.avatarUrl
            ? `<img class="avatar avatar-img" src="${escapeHtml(ev.avatarUrl)}" alt="" /><div class="avatar avatar-fallback hidden">${escapeHtml((ev.displayName || ev.login || '?')[0].toUpperCase())}</div>`
            : `<div class="avatar">${escapeHtml((ev.displayName || ev.login || '?')[0].toUpperCase())}</div>`}
        </div>
        <div class="activity-body">
          <div class="activity-head">
            <strong>${escapeHtml(ev.displayName || ev.login)}</strong>
            <span class="activity-time">${formatTimeAgo(ev.timestamp)}</span>
          </div>
          <div class="activity-desc">
            ${ev.game ? `[${escapeHtml(ev.game)}] ` : ''}${escapeHtml(ev.title || 'Went live')}
          </div>
        </div>
      </div>
    `).join('')}
  `;

  $('btnClearActivity')?.addEventListener('click', async () => {
    const res = await sendBg({ type: 'CLEAR_ACTIVITY_LOG' });
    applyState(res.state);
    showToast('Activity log cleared.');
  });
}

/* =========================================================================
   ACTIONS & EVENT HANDLERS
   ========================================================================= */

function setActiveTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  renderAll();
}

async function refreshNow(quiet = false) {
  els.btnRefresh.classList.add('spinning');
  try {
    const res = await sendBg({ type: 'REFRESH_NOW' });
    applyState(res.state);
    if (!userManuallySwitchedTab && activeTab === 'offline' && getLiveStreamers().length > 0) {
      setActiveTab('live');
    }
    if (!quiet) showToast('Updated live status.');
  } catch (err) {
    if (!quiet) showToast(err.message, true);
  } finally {
    els.btnRefresh.classList.remove('spinning');
  }
}

async function syncFromTwitch() {
  showToast('Syncing your followed channels from Twitch...');
  els.btnRefresh.classList.add('spinning');
  try {
    const res = await sendBg({ type: 'SYNC_FOLLOWS_BY_USERNAME' });
    applyState(res.state);
    if (res.needsLogin) {
      showToast('Please sign in to Twitch in the tab that opened, then click Sync!', true);
    } else if (res.totalFound === 0) {
      showToast('No followed channels found. Make sure you are signed in to twitch.tv.', true);
    } else {
      showToast(`Synced ${res.totalFound} follows (${res.addedCount} newly added)!`);
    }
  } catch (err) {
    showToast(err.message, true);
  } finally {
    els.btnRefresh.classList.remove('spinning');
  }
}

function openEditModal(login) {
  const streamer = appState.streamers.find((s) => s.login === login);
  if (!streamer) return;
  editingLogin = login;
  els.modalTitle.textContent = `Edit ${streamer.displayName || streamer.login}`;
  els.modalTagsInput.value = (streamer.tags || []).join(', ');
  els.modalNotesInput.value = streamer.notes || '';
  els.modalVipCheck.checked = Boolean(streamer.vip);
  els.modalNotifyCheck.checked = streamer.notify !== false;
  els.modalAutoOpenCheck.checked = Boolean(streamer.autoOpen);
  els.editModal.classList.remove('hidden');
}

function closeEditModal() {
  editingLogin = null;
  els.editModal.classList.add('hidden');
}

function openQuadView(targets) {
  const clean = [...new Set((targets || []).map(parseStreamTarget).filter(Boolean))].slice(0, 4);
  const url = `https://www.twitch.tv/directory?tp_quad=${encodeURIComponent(clean.join(','))}&tp_layout=quad`;
  openUrl(url);
}

function openSingleTarget(target) {
  if (target.startsWith('video:')) {
    const [id, ts] = target.replace(/^video:/, '').split('@');
    const url = ts
      ? `https://www.twitch.tv/videos/${encodeURIComponent(id)}?t=${encodeURIComponent(ts)}`
      : `https://www.twitch.tv/videos/${encodeURIComponent(id)}`;
    openUrl(url);
  } else {
    openUrl(`https://www.twitch.tv/${encodeURIComponent(target)}`);
  }
}

function bindEvents() {
  // Open 2x2 Quad View from header (auto-fills up to 4 live streamers, or selected ones)
  els.btnQuadView.addEventListener('click', () => {
    const chosen = selectedMulti.size > 0
      ? [...selectedMulti]
      : filterAndSort(getLiveStreamers(), true).slice(0, 4).map((s) => s.login);
    openQuadView(chosen);
  });

  // Toggle Quick-Add Drawer
  els.btnToggleAdd.addEventListener('click', () => {
    const isHidden = els.addForm.classList.toggle('hidden');
    els.btnToggleAdd.classList.toggle('active', !isHidden);
    if (!isHidden) els.addInput.focus();
  });

  // Username setup form
  els.usernameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = sanitizeLogin(els.myUsernameInput.value);
    if (!username) {
      showToast('Enter a valid Twitch username (letters, numbers, underscores).', true);
      return;
    }
    els.btnConnectUsername.disabled = true;
    els.btnConnectUsername.textContent = 'Syncing...';
    showToast(`Connecting @${username} and syncing your follows...`);
    try {
      const res = await sendBg({ type: 'SET_MY_USERNAME', username, autoSyncNow: true });
      forceShowUsernameSetup = false;
      applyState(res.state);
      if (res.needsLogin) {
        showToast(`Saved @${username}! Sign into Twitch in the opened tab, then click Sync.`, true);
      } else {
        showToast(`Connected @${username}! Synced ${res.totalFound} follows (${res.addedCount} new).`);
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      els.btnConnectUsername.disabled = false;
      els.btnConnectUsername.textContent = 'Sync Follows';
    }
  });

  els.btnQuickSync.addEventListener('click', syncFromTwitch);
  els.btnChangeUser.addEventListener('click', () => {
    forceShowUsernameSetup = true;
    applyState(appState);
    els.myUsernameInput.focus();
    els.myUsernameInput.select();
  });

  // Tabs
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      userManuallySwitchedTab = true;
      setActiveTab(btn.dataset.tab);
    });
  });

  // Quick-Play any live stream or past broadcast (VOD) directly from popup
  els.btnPlayAny.addEventListener('click', () => {
    const parts = els.addInput.value.trim().split(/[\s,]+/).map(parseStreamTarget).filter(Boolean);
    if (parts.length === 0) {
      showToast('Enter any Twitch channel or VOD URL (twitch.tv/videos/...).', true);
      return;
    }
    els.addInput.value = '';
    if (parts.length === 1) {
      openSingleTarget(parts[0]);
    } else {
      openQuadView(parts);
    }
  });

  // Open any live stream(s) or VOD(s) in 2x2 Quad View directly from popup
  els.btnQuadAny.addEventListener('click', () => {
    const parts = els.addInput.value.trim().split(/[\s,]+/).map(parseStreamTarget).filter(Boolean);
    if (parts.length === 0) {
      showToast('Enter 1–4 Twitch channels or VOD URLs for Quad View.', true);
      return;
    }
    els.addInput.value = '';
    openQuadView(parts);
  });

  // Quick-add streamer form
  els.addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = els.addInput.value.trim();
    if (!raw) return;

    const parts = raw.split(/[\s,]+/).map(sanitizeLogin).filter(Boolean);
    if (parts.length === 0) {
      showToast('Enter a valid Twitch username (letters, numbers, underscores).', true);
      return;
    }

    els.addInput.value = '';
    showToast(`Adding ${parts.join(', ')}...`);
    try {
      const res = await sendBg({ type: 'ADD_STREAMERS', streamers: parts });
      applyState(res.state);
      if (res.addedCount > 0) {
        showToast(`Added ${res.addedCount} streamer${res.addedCount === 1 ? '' : 's'}!`);
        els.addForm.classList.add('hidden');
        els.btnToggleAdd.classList.remove('active');
      } else {
        showToast('Already tracking that streamer.');
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Header buttons
  els.btnSyncTwitch.addEventListener('click', syncFromTwitch);
  els.btnRefresh.addEventListener('click', () => refreshNow(false));
  els.btnSettings.addEventListener('click', () => chrome.runtime.openOptionsPage());
  els.btnFooterOptions.addEventListener('click', () => chrome.runtime.openOptionsPage());

  els.btnTheme.addEventListener('click', async () => {
    const next = (appState.settings.theme || 'dark') === 'dark' ? 'light' : 'dark';
    const res = await sendBg({ type: 'UPDATE_SETTINGS', patch: { theme: next } });
    applyState(res.state);
  });

  els.btnFooterThumbs.addEventListener('click', async () => {
    const next = !appState.settings.showThumbnails;
    const res = await sendBg({ type: 'UPDATE_SETTINGS', patch: { showThumbnails: next } });
    applyState(res.state);
  });

  // Toolbar controls
  els.searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderAll();
  });

  els.btnVipFilter.addEventListener('click', () => {
    vipOnly = !vipOnly;
    els.btnVipFilter.classList.toggle('active', vipOnly);
    renderAll();
  });

  els.tagFilter.addEventListener('change', (e) => {
    selectedTag = e.target.value;
    renderAll();
  });

  els.sortSelect.addEventListener('change', async (e) => {
    const res = await sendBg({ type: 'UPDATE_SETTINGS', patch: { sortBy: e.target.value } });
    applyState(res.state);
  });

  // Multi-stream actions
  els.btnQuadSelected.addEventListener('click', () => {
    openQuadView([...selectedMulti]);
  });

  els.btnTileWatch.addEventListener('click', async () => {
    const logins = [...selectedMulti];
    await sendBg({ type: 'OPEN_MULTISTREAM_TILED', logins });
  });

  els.btnClearMulti.addEventListener('click', () => {
    selectedMulti.clear();
    renderAll();
  });

  // Capture-phase image error fallback (MV3 CSP-safe — no inline onerror)
  els.contentList.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    img.classList.add('hidden');
    if (img.classList.contains('avatar-img') && img.nextElementSibling) {
      img.nextElementSibling.classList.remove('hidden');
    }
  }, true);

  // User strip avatar fallback
  els.userStripAvatar.addEventListener('error', () => {
    els.userStripAvatar.src = '../icons/icon32.png';
  });

  // Delegated clicks on contentList
  els.contentList.addEventListener('click', async (e) => {
    // Allow clicking the multi-check pill without opening the stream
    if (e.target.closest('.multi-check-pill') && !e.target.matches('input[type="checkbox"]')) {
      e.stopPropagation();
      return;
    }
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const login = target.dataset.login;
    if (!login) return;

    if (action === 'multi') {
      e.stopPropagation();
      if (target.checked) selectedMulti.add(login);
      else selectedMulti.delete(login);
      updateMultiBar();
      return;
    }

    e.stopPropagation();
    const streamer = appState.streamers.find((s) => s.login === login);

    switch (action) {
      case 'watch':
        openUrl(`https://www.twitch.tv/${encodeURIComponent(login)}`);
        break;
      case 'vods':
        openUrl(`https://www.twitch.tv/${encodeURIComponent(login)}/videos?filter=archives&sort=time`);
        break;
      case 'popout':
        openPopout(`https://player.twitch.tv/?channel=${encodeURIComponent(login)}&parent=twitch.tv`, 960, 560);
        break;
      case 'chat':
        openPopout(`https://www.twitch.tv/popout/${encodeURIComponent(login)}/chat`, 400, 680);
        break;
      case 'vip': {
        if (!streamer) return;
        const res = await sendBg({ type: 'UPDATE_STREAMER', login, patch: { vip: !streamer.vip } });
        applyState(res.state);
        break;
      }
      case 'notify': {
        if (!streamer) return;
        const next = streamer.notify === false ? true : false;
        const res = await sendBg({ type: 'UPDATE_STREAMER', login, patch: { notify: next } });
        applyState(res.state);
        showToast(next ? `Alerts enabled for ${streamer.displayName}` : `Muted ${streamer.displayName}`);
        break;
      }
      case 'autoOpen': {
        if (!streamer) return;
        const next = !streamer.autoOpen;
        const res = await sendBg({ type: 'UPDATE_STREAMER', login, patch: { autoOpen: next } });
        applyState(res.state);
        showToast(next ? `Auto-open enabled for ${streamer.displayName}` : `Auto-open disabled`);
        break;
      }
      case 'edit':
        openEditModal(login);
        break;
      case 'remove': {
        selectedMulti.delete(login);
        const res = await sendBg({ type: 'REMOVE_STREAMER', login });
        applyState(res.state);
        showToast(`Removed ${login}`);
        break;
      }
    }
  });

  // Edit Modal buttons
  els.btnCloseModal.addEventListener('click', closeEditModal);
  els.btnCancelModal.addEventListener('click', closeEditModal);
  els.editModal.addEventListener('click', (e) => {
    if (e.target === els.editModal) closeEditModal();
  });

  els.btnSaveModal.addEventListener('click', async () => {
    if (!editingLogin) return;
    const tags = els.modalTagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 6);
    const notes = els.modalNotesInput.value.trim().slice(0, 140);
    const res = await sendBg({
      type: 'UPDATE_STREAMER',
      login: editingLogin,
      patch: {
        tags,
        notes,
        vip: els.modalVipCheck.checked,
        notify: els.modalNotifyCheck.checked,
        autoOpen: els.modalAutoOpenCheck.checked,
      },
    });
    applyState(res.state);
    closeEditModal();
    showToast('Saved streamer preferences.');
  });
}

init();
