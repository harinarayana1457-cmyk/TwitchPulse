/**
 * TwitchPulse — Native 2x2 Quad-View Theater
 * Activates on https://www.twitch.tv/directory?tp_quad=...
 * Uses Twitch's official first-party embed (parent=www.twitch.tv) inside a
 * Shadow DOM overlay so 4 streams play smoothly side-by-side in one tab.
 */

(() => {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('tp_quad')) return;

  // Prevent double-mount
  if (document.getElementById('twitchpulse-quad-host')) return;

  const parseTarget = (raw) => {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';

    const tokenMatch = trimmed.match(/^video:(\d{6,15})(?:@([0-9hms]+))?$/i);
    if (tokenMatch) {
      return tokenMatch[2] ? `video:${tokenMatch[1]}@${tokenMatch[2]}` : `video:${tokenMatch[1]}`;
    }

    const urlVodMatch = trimmed.match(/twitch\.tv\/videos\/(\d{6,15})(?:[^\s]*[?&]t=([0-9hms]+))?/i);
    if (urlVodMatch) {
      return urlVodMatch[2] ? `video:${urlVodMatch[1]}@${urlVodMatch[2]}` : `video:${urlVodMatch[1]}`;
    }

    const bareVodMatch = trimmed.match(/^v?(\d{6,15})$/i);
    if (bareVodMatch) {
      return `video:${bareVodMatch[1]}`;
    }

    const s = trimmed
      .replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//i, '')
      .replace(/^[@/]+/, '')
      .split(/[/?#]/)[0]
      .trim()
      .toLowerCase();
    return /^[a-z0-9_]{2,25}$/.test(s) ? s : '';
  };

  const isVodTarget = (target) => typeof target === 'string' && target.startsWith('video:');
  const getVodId = (target) => (isVodTarget(target) ? target.replace(/^video:/, '').split('@')[0] : '');

  const parseTimeToSeconds = (str) => {
    if (!str || typeof str !== 'string') return 0;
    const s = str.trim().toLowerCase();
    // Format: 1h20m15s
    const hms = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (hms && (hms[1] || hms[2] || hms[3])) {
      return (Number(hms[1] || 0) * 3600) + (Number(hms[2] || 0) * 60) + Number(hms[3] || 0);
    }
    // Format: HH:MM:SS or MM:SS
    if (s.includes(':')) {
      const parts = s.split(':').map((n) => Number(n));
      if (parts.every((n) => !Number.isNaN(n) && n >= 0)) {
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
      }
    }
    const num = Number(s);
    return !Number.isNaN(num) && num >= 0 ? Math.floor(num) : 0;
  };

  const formatSecondsToTwitch = (totalSec) => {
    const s = Math.max(0, Math.floor(totalSec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${h}h${m}m${sec}s`;
  };

  const formatSecondsClock = (totalSec) => {
    const sign = totalSec < 0 ? '-' : '';
    const s = Math.abs(Math.floor(totalSec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${sign}${h}:${pad(m)}:${pad(sec)}` : `${sign}${pad(m)}:${pad(sec)}`;
  };

  // VOD Sync state
  const vodMetaCache = {}; // videoId -> { channel, title, createdAt, startMs }
  const vodOffsets = [0, 0, 0, 0]; // per-slot offset in seconds relative to master timeline
  let syncDockOpen = false;
  let syncMasterSec = 0; // master timeline position in seconds
  let syncAnchorMs = null; // real-world UTC ms of master t=0 (latest VOD start time)
  let syncTickStartedAt = null; // Date.now() when master playback started/synced
  let syncStatusMsg = '';

  const formatTargetLabel = (target) => {
    if (!isVodTarget(target)) return target;
    const id = getVodId(target);
    const meta = vodMetaCache[id];
    if (meta && meta.channel) return `${meta.channel} · VOD`;
    return `VOD #${id}`;
  };

  // Parse initial 4 slots from ?tp_quad=a,b,video:123456789,d
  const rawList = (params.get('tp_quad') || '')
    .split(',')
    .map(parseTarget)
    .filter(Boolean);

  const slots = [rawList[0] || '', rawList[1] || '', rawList[2] || '', rawList[3] || ''];
  // Track per-slot mute state independently (first active slot unmuted by default, others muted, or user can Unmute All)
  const firstActive = slots.findIndex(Boolean);
  const mutedSlots = [true, true, true, true];
  if (firstActive >= 0) mutedSlots[firstActive] = false;
  else mutedSlots[0] = false;

  let layout = params.get('tp_layout') || 'quad'; // 'quad' | 'focus' | 'split'
  if (!['quad', 'focus', 'split'].includes(layout)) layout = 'quad';
  let chatOpen = false;
  let activeChatSlot = firstActive >= 0 ? firstActive : 0;
  let pickerSlotIndex = null;
  let liveTracked = [];

  // Quietly pause/mute any underlying Twitch videos so only our Quad-View plays audio
  const silenceUnderlyingPage = () => {
    document.querySelectorAll('video').forEach((v) => {
      try {
        v.muted = true;
        v.pause();
      } catch {
        // Ignore
      }
    });
  };
  silenceUnderlyingPage();
  const silenceTimer = setInterval(silenceUnderlyingPage, 2500);

  // Set page title
  const updateTitleAndUrl = () => {
    const active = slots.filter(Boolean);
    document.title = active.length
      ? `TwitchPulse Quad (${active.join(' · ')})`
      : 'TwitchPulse Quad View';
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('tp_quad', slots.filter(Boolean).join(','));
    nextUrl.searchParams.set('tp_layout', layout);
    try {
      history.replaceState(null, '', nextUrl.toString());
    } catch {
      // Ignore
    }
  };

  // Fetch user's live tracked streamers from background worker
  const fetchLiveTracked = async () => {
    try {
      if (!chrome.runtime?.id) return;
      const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
      if (resp && resp.ok && resp.state) {
        const { streamers = [], liveState = {} } = resp.state;
        liveTracked = streamers
          .filter((s) => liveState[s.login]?.isLive)
          .map((s) => ({
            login: s.login,
            displayName: s.displayName || s.login,
            avatarUrl: s.avatarUrl || '',
            game: liveState[s.login]?.game || '',
            title: liveState[s.login]?.title || '',
          }));
      }
    } catch {
      // Ignore
    }
  };

  // Mount Shadow DOM host
  const host = document.createElement('div');
  host.id = 'twitchpulse-quad-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#09080e;';
  document.documentElement.style.overflow = 'hidden';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const iconUrl = chrome.runtime.getURL('icons/icon128.png');

  const STYLES = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    :host {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      color: #f6f4fb;
      -webkit-font-smoothing: antialiased;
    }
    .shell {
      display: flex;
      flex-direction: column;
      width: 100vw;
      height: 100vh;
      background: #09080e;
      background-image: radial-gradient(ellipse 700px 220px at 50% -80px, rgba(145, 70, 255, 0.22), transparent 72%);
      overflow: hidden;
    }

    /* Top Control Bar */
    .topbar {
      height: 46px;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 14px;
      background: rgba(17, 15, 26, 0.92);
      border-bottom: 1px solid rgba(216, 180, 254, 0.1);
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 9px;
    }
    .brand img {
      width: 26px;
      height: 26px;
      border-radius: 6px;
      filter: drop-shadow(0 2px 8px rgba(145, 70, 255, 0.45));
    }
    .brand-name {
      font-weight: 800;
      font-size: 14.5px;
      letter-spacing: -0.3px;
    }
    .brand-accent {
      background: linear-gradient(135deg, #d8b4fe 0%, #a855f7 60%, #9146ff 100%);
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .quad-pill {
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(145, 70, 255, 0.18);
      border: 1px solid rgba(185, 118, 255, 0.35);
      color: #c490ff;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.6px;
    }

    /* Layout Switcher */
    .layout-group {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 3px;
      border-radius: 9px;
      background: #0d0b14;
      border: 1px solid rgba(216, 180, 254, 0.1);
    }
    .layout-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 26px;
      padding: 0 10px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: #a69fb8;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s;
    }
    .layout-btn:hover { color: #f6f4fb; }
    .layout-btn.active {
      background: #1c172b;
      color: #fff;
      box-shadow: inset 0 1px 0 rgba(216, 180, 254, 0.14);
    }

    /* Top Quick-Play Any Channel Input */
    .quickplay-form {
      display: flex;
      align-items: center;
      gap: 5px;
      background: #0d0b14;
      border: 1px solid rgba(216, 180, 254, 0.14);
      border-radius: 8px;
      padding: 2px 3px 2px 9px;
      transition: border-color 0.15s;
    }
    .quickplay-form:focus-within {
      border-color: #9146ff;
    }
    .quickplay-form input {
      width: 155px;
      height: 24px;
      border: none;
      background: transparent;
      color: #f6f4fb;
      font-size: 11.5px;
      outline: none;
    }
    .quickplay-form input::placeholder {
      color: #7c7491;
    }
    .quickplay-btn {
      height: 24px;
      padding: 0 9px;
      border: none;
      border-radius: 6px;
      background: linear-gradient(135deg, #9d50ff 0%, #772ce8 100%);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .quickplay-btn:hover {
      filter: brightness(1.1);
    }

    /* Inline Empty-Slot Quick-Play Form */
    .empty-play-form {
      display: flex;
      gap: 6px;
      width: 100%;
      max-width: 280px;
    }
    .empty-play-form input {
      flex: 1;
      height: 34px;
      padding: 0 11px;
      border-radius: 9px;
      border: 1px solid rgba(216, 180, 254, 0.22);
      background: #09080e;
      color: #f6f4fb;
      font-size: 12.5px;
      outline: none;
    }
    .empty-play-form input:focus {
      border-color: #9146ff;
    }
    .empty-play-form button {
      height: 34px;
      padding: 0 14px;
      border: none;
      border-radius: 9px;
      background: linear-gradient(135deg, #9d50ff 0%, #772ce8 100%);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .empty-play-form button:hover {
      filter: brightness(1.08);
    }
    .empty-slot-label {
      font-size: 12px;
      font-weight: 700;
      color: #c490ff;
    }

    /* Right Actions */
    .top-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .top-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 29px;
      padding: 0 10px;
      border-radius: 8px;
      border: 1px solid rgba(216, 180, 254, 0.14);
      background: #161321;
      color: #e6e2f2;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s;
    }
    .top-btn:hover {
      border-color: rgba(185, 118, 255, 0.48);
      background: #1f1a30;
    }
    .top-btn.active {
      background: linear-gradient(135deg, #9d50ff 0%, #772ce8 100%);
      border-color: transparent;
      color: #fff;
    }
    .top-btn.danger:hover {
      border-color: rgba(255, 77, 87, 0.5);
      color: #ff6b74;
    }

    /* Main Workspace (Grid + Optional Chat Drawer) */
    .workspace {
      flex: 1;
      min-height: 0;
      display: flex;
      overflow: hidden;
    }

    /* Stream Grid — Exact 2x2 Rounded-Outer-Corner Quad Silhouette */
    .grid-wrap {
      flex: 1;
      min-width: 0;
      min-height: 0;
      padding: 10px;
      display: flex;
    }
    .stream-grid {
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: grid;
      gap: 8px;
    }
    .stream-grid.layout-quad {
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr 1fr;
    }
    .stream-grid.layout-focus {
      grid-template-columns: 2.35fr 1fr;
      grid-template-rows: repeat(3, 1fr);
    }
    .stream-grid.layout-focus .slot[data-slot="0"] {
      grid-row: 1 / span 3;
      grid-column: 1;
    }
    .stream-grid.layout-split {
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr;
    }
    .stream-grid.layout-split .slot[data-slot="2"],
    .stream-grid.layout-split .slot[data-slot="3"] {
      display: none;
    }

    /* Quadrant Slot Cards */
    .slot {
      position: relative;
      background: #14111e;
      border: 1.5px solid rgba(216, 180, 254, 0.18);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: border-color 0.18s ease, box-shadow 0.18s ease;
    }
    /* Match the exact outer rounded corners of the 2x2 quad reference */
    .layout-quad .slot[data-slot="0"] { border-radius: 16px 4px 4px 4px; }
    .layout-quad .slot[data-slot="1"] { border-radius: 4px 16px 4px 4px; }
    .layout-quad .slot[data-slot="2"] { border-radius: 4px 4px 4px 16px; }
    .layout-quad .slot[data-slot="3"] { border-radius: 4px 4px 16px 4px; }

    .layout-focus .slot[data-slot="0"] { border-radius: 16px 4px 4px 16px; }
    .layout-focus .slot[data-slot="1"] { border-radius: 4px 16px 4px 4px; }
    .layout-focus .slot[data-slot="2"] { border-radius: 4px; }
    .layout-focus .slot[data-slot="3"] { border-radius: 4px 4px 16px 4px; }

    .layout-split .slot[data-slot="0"] { border-radius: 16px 4px 4px 16px; }
    .layout-split .slot[data-slot="1"] { border-radius: 4px 16px 16px 4px; }

    .slot.audio-active {
      border-color: rgba(168, 85, 247, 0.72);
      box-shadow: 0 0 0 1px rgba(168, 85, 247, 0.35), 0 8px 28px rgba(145, 70, 255, 0.18);
    }

    .slot iframe {
      width: 100%;
      height: 100%;
      border: none;
      background: #09080e;
      color-scheme: dark;
      display: block;
      opacity: 0;
      transition: opacity 0.28s ease;
    }
    .slot iframe.loaded {
      opacity: 1;
    }
    .slot-loader {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      background: #0d0b14;
      color: #a69fb8;
      font-size: 12px;
      font-weight: 600;
      pointer-events: none;
      z-index: 2;
      transition: opacity 0.25s ease;
    }
    .slot-loader.hidden {
      opacity: 0;
    }
    .spinner {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2.5px solid rgba(185, 118, 255, 0.2);
      border-top-color: #a855f7;
      animation: spin 0.75s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* Floating Hover Bar inside each quadrant */
    .slot-bar {
      position: absolute;
      top: 8px;
      left: 8px;
      right: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease;
      z-index: 5;
    }
    .slot:hover .slot-bar,
    .slot-bar:focus-within {
      opacity: 1;
      pointer-events: auto;
    }
    .slot-tag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(10, 9, 16, 0.82);
      backdrop-filter: blur(8px);
      border: 1px solid rgba(216, 180, 254, 0.18);
      font-size: 11.5px;
      font-weight: 700;
      color: #fff;
    }
    .slot-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #ff4757;
    }
    .slot-dot.vod {
      background: #c490ff;
    }
    .slot-controls {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .slot-btn {
      height: 26px;
      padding: 0 8px;
      border-radius: 7px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(10, 9, 16, 0.84);
      backdrop-filter: blur(8px);
      color: #f4f4f8;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      transition: all 0.14s;
    }
    .slot-btn:hover {
      background: rgba(145, 70, 255, 0.85);
      border-color: transparent;
    }
    .slot-btn.active-audio {
      background: rgba(145, 70, 255, 0.92);
      border-color: rgba(216, 180, 254, 0.45);
    }
    .slot-btn.danger:hover {
      background: rgba(235, 4, 0, 0.88);
    }

    /* Empty Slot State */
    .empty-slot {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 20px;
      text-align: center;
      background: radial-gradient(circle at center, rgba(145, 70, 255, 0.08) 0%, transparent 70%);
    }
    .add-slot-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 9px 16px;
      border-radius: 10px;
      border: 1px solid rgba(185, 118, 255, 0.42);
      background: rgba(145, 70, 255, 0.16);
      color: #e9d5ff;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s;
    }
    .add-slot-btn:hover {
      background: linear-gradient(135deg, #9d50ff 0%, #772ce8 100%);
      border-color: transparent;
      color: #fff;
      transform: translateY(-1px);
    }
    .quick-picks {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px;
      max-width: 320px;
    }
    .pick-chip {
      padding: 4px 9px;
      border-radius: 999px;
      border: 1px solid rgba(216, 180, 254, 0.16);
      background: #1b1729;
      color: #c490ff;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.14s;
    }
    .pick-chip:hover {
      background: #9146ff;
      color: #fff;
      border-color: transparent;
    }

    /* Bottom Master VOD Sync Dock */
    .sync-dock {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 8px 14px 10px;
      background: rgba(17, 15, 26, 0.96);
      border-top: 1px solid rgba(185, 118, 255, 0.25);
    }
    .sync-dock.hidden { display: none; }
    .sync-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .sync-group {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .sync-cta {
      height: 28px;
      padding: 0 12px;
      border: none;
      border-radius: 8px;
      background: linear-gradient(135deg, #9d50ff 0%, #772ce8 55%, #c06bff 100%);
      color: #fff;
      font-size: 11.5px;
      font-weight: 800;
      cursor: pointer;
      box-shadow: 0 3px 12px rgba(145, 70, 255, 0.35);
      transition: filter 0.14s, transform 0.12s;
    }
    .sync-cta:hover { filter: brightness(1.1); transform: translateY(-1px); }
    .sync-btn {
      height: 26px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(216, 180, 254, 0.16);
      background: #161321;
      color: #e6e2f2;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .sync-btn:hover { border-color: #9146ff; background: #221c35; }
    .sync-clock {
      padding: 4px 10px;
      border-radius: 7px;
      background: #0d0b14;
      border: 1px solid rgba(216, 180, 254, 0.18);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-weight: 700;
      color: #d8b4fe;
    }
    .sync-jump-form {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .sync-jump-form input {
      width: 96px;
      height: 26px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(216, 180, 254, 0.18);
      background: #09080e;
      color: #fff;
      font-size: 11.5px;
      outline: none;
    }
    .sync-jump-form input:focus { border-color: #9146ff; }
    .sync-status {
      font-size: 11px;
      color: #a69fb8;
      font-weight: 600;
    }
    .sync-slots-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .sync-slot-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border-radius: 8px;
      background: #14111e;
      border: 1px solid rgba(216, 180, 254, 0.14);
      font-size: 11px;
    }
    .sync-slot-name {
      font-weight: 700;
      color: #f6f4fb;
    }
    .sync-slot-off {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: #c490ff;
      font-weight: 700;
    }
    .nudge-btn {
      height: 20px;
      padding: 0 5px;
      border-radius: 4px;
      border: 1px solid rgba(216, 180, 254, 0.16);
      background: #1e192e;
      color: #e6e2f2;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
    }
    .nudge-btn:hover { background: #9146ff; border-color: transparent; color: #fff; }

    /* Slide-out Chat Sidebar */
    .chat-panel {
      width: 330px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: #110f1a;
      border-left: 1px solid rgba(216, 180, 254, 0.12);
    }
    .chat-panel.hidden { display: none; }
    .chat-tabs {
      display: flex;
      gap: 4px;
      padding: 6px 8px;
      border-bottom: 1px solid rgba(216, 180, 254, 0.1);
      overflow-x: auto;
    }
    .chat-tab {
      padding: 4px 9px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: #a69fb8;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .chat-tab.active {
      background: rgba(145, 70, 255, 0.22);
      border-color: rgba(185, 118, 255, 0.4);
      color: #fff;
    }
    .chat-frame {
      flex: 1;
      width: 100%;
      border: none;
      background: #0e0e10;
    }

    /* Stream Picker Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(5, 4, 10, 0.72);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 30;
    }
    .modal-backdrop.hidden { display: none; }
    .modal {
      width: 390px;
      max-width: 92vw;
      background: #14111e;
      border: 1px solid rgba(216, 180, 254, 0.2);
      border-radius: 16px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75);
      overflow: hidden;
    }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 13px 16px;
      border-bottom: 1px solid rgba(216, 180, 254, 0.1);
      font-weight: 800;
      font-size: 14px;
    }
    .modal-body {
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .picker-form {
      display: flex;
      gap: 8px;
    }
    .picker-form input {
      flex: 1;
      height: 36px;
      padding: 0 11px;
      border-radius: 9px;
      border: 1px solid rgba(216, 180, 254, 0.2);
      background: #09080e;
      color: #fff;
      font-size: 13px;
      outline: none;
    }
    .picker-form input:focus { border-color: #9146ff; }
    .picker-submit {
      height: 36px;
      padding: 0 15px;
      border: none;
      border-radius: 9px;
      background: linear-gradient(135deg, #9d50ff 0%, #772ce8 100%);
      color: #fff;
      font-weight: 700;
      font-size: 12.5px;
      cursor: pointer;
    }
    .live-section-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #8b83a0;
    }
    .live-picker-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 240px;
      overflow-y: auto;
    }
    .live-picker-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid rgba(216, 180, 254, 0.1);
      background: #1b1729;
      color: #fff;
      cursor: pointer;
      text-align: left;
      transition: all 0.14s;
    }
    .live-picker-item:hover {
      border-color: #9146ff;
      background: #241e38;
    }
    .live-picker-name { font-weight: 700; font-size: 13px; }
    .live-picker-sub { font-size: 11px; color: #a69fb8; }
  `;

  shadow.innerHTML = `
    <style>${STYLES}</style>
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <img src="${iconUrl}" alt="TwitchPulse" />
          <span class="brand-name">Twitch<span class="brand-accent">Pulse</span></span>
          <span class="quad-pill">QUAD VIEW</span>
        </div>

        <div class="layout-group" id="layoutGroup">
          <button class="layout-btn" data-layout="quad" title="2x2 Quad Grid">
            <svg viewBox="0 0 18 18" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6">
              <rect x="1.5" y="1.5" width="6.2" height="6.2" rx="1.5"/>
              <rect x="10.3" y="1.5" width="6.2" height="6.2" rx="1.5"/>
              <rect x="1.5" y="10.3" width="6.2" height="6.2" rx="1.5"/>
              <rect x="10.3" y="10.3" width="6.2" height="6.2" rx="1.5"/>
            </svg>
            2×2 Quad
          </button>
          <button class="layout-btn" data-layout="focus" title="1 Main + 3 Side">
            <svg viewBox="0 0 18 18" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6">
              <rect x="1.5" y="1.5" width="9.5" height="15" rx="1.5"/>
              <rect x="13" y="1.5" width="3.5" height="3.8" rx="0.8"/>
              <rect x="13" y="7.1" width="3.5" height="3.8" rx="0.8"/>
              <rect x="13" y="12.7" width="3.5" height="3.8" rx="0.8"/>
            </svg>
            1+3 Focus
          </button>
          <button class="layout-btn" data-layout="split" title="2 Side-by-Side">
            <svg viewBox="0 0 18 18" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6">
              <rect x="1.5" y="1.5" width="6.5" height="15" rx="1.5"/>
              <rect x="10" y="1.5" width="6.5" height="15" rx="1.5"/>
            </svg>
            2×1 Split
          </button>
        </div>

        <div class="top-actions">
          <form class="quickplay-form" id="topQuickPlayForm">
            <input id="topQuickPlayInput" type="text" placeholder="Channel or VOD URL..." autocomplete="off" spellcheck="false" />
            <button type="submit" class="quickplay-btn" title="Load any live Twitch channel or past broadcast (VOD) into the next slot">+ Play</button>
          </form>
          <button class="top-btn" id="btnVodSync" title="Sync multiple recorded VODs to the same real-world moment">⏱ VOD Sync</button>
          <button class="top-btn" id="btnMuteAll" title="Unmute or mute all active streams at once">🔊 Unmute All</button>
          <button class="top-btn" id="btnChat">Chat</button>
          <button class="top-btn" id="btnFullscreen">Fullscreen</button>
          <button class="top-btn danger" id="btnExit">Exit</button>
        </div>
      </header>

      <div class="workspace">
        <div class="grid-wrap">
          <div class="stream-grid layout-${layout}" id="streamGrid"></div>
        </div>
        <aside class="chat-panel hidden" id="chatPanel">
          <div class="chat-tabs" id="chatTabs"></div>
          <iframe class="chat-frame" id="chatFrame" title="Twitch Chat"></iframe>
        </aside>
      </div>

      <section class="sync-dock hidden" id="syncDock">
        <div class="sync-row">
          <div class="sync-group">
            <button class="sync-cta" id="btnAutoSyncVods" title="Fetch each VOD's exact start time and sync all recorded streams to the same real-world second">⚡ Auto-Sync VODs</button>
            <button class="sync-btn" id="btnResyncNow" title="Re-snap all VODs to the current synced timestamp if one buffered">🔄 Re-Sync</button>
            <button class="sync-btn" data-scrub="-300" title="Jump all VODs back 5 min">-5m</button>
            <button class="sync-btn" data-scrub="-60" title="Jump all VODs back 1 min">-1m</button>
            <button class="sync-btn" data-scrub="-10" title="Jump all VODs back 10 sec">-10s</button>
            <span class="sync-clock" id="syncClock">00:00</span>
            <button class="sync-btn" data-scrub="10" title="Jump all VODs forward 10 sec">+10s</button>
            <button class="sync-btn" data-scrub="60" title="Jump all VODs forward 1 min">+1m</button>
            <button class="sync-btn" data-scrub="300" title="Jump all VODs forward 5 min">+5m</button>
          </div>
          <div class="sync-group">
            <form class="sync-jump-form" id="syncJumpForm">
              <input id="syncJumpInput" type="text" placeholder="e.g. 1h15m" autocomplete="off" spellcheck="false" />
              <button type="submit" class="sync-btn">Jump All</button>
            </form>
            <span class="sync-status" id="syncStatus"></span>
          </div>
        </div>
        <div class="sync-slots-row" id="syncSlotsRow"></div>
      </section>
    </div>

    <div class="modal-backdrop hidden" id="pickerModal">
      <div class="modal">
        <div class="modal-head">
          <span id="pickerTitle">Choose Stream for Slot 1</span>
          <button class="slot-btn" id="btnClosePicker">✕</button>
        </div>
        <div class="modal-body">
          <form class="picker-form" id="pickerForm">
            <input id="pickerInput" type="text" placeholder="Username or VOD link (twitch.tv/videos/...)" autocomplete="off" spellcheck="false" />
            <button type="submit" class="picker-submit">Load</button>
          </form>
          <div class="live-section-label">Your Live Tracked Streamers</div>
          <div class="live-picker-list" id="livePickerList"></div>
        </div>
      </div>
    </div>
  `;

  const $s = (id) => shadow.getElementById(id);
  const gridEl = $s('streamGrid');
  const chatPanel = $s('chatPanel');
  const chatTabs = $s('chatTabs');
  const chatFrame = $s('chatFrame');
  const pickerModal = $s('pickerModal');
  const pickerTitle = $s('pickerTitle');
  const pickerInput = $s('pickerInput');
  const livePickerList = $s('livePickerList');

  const syncDock = $s('syncDock');
  const syncClock = $s('syncClock');
  const syncStatus = $s('syncStatus');
  const syncSlotsRow = $s('syncSlotsRow');

  const getActiveVodIndices = () =>
    slots.map((t, i) => (isVodTarget(t) ? i : -1)).filter((i) => i >= 0);

  const getCurrentMasterSec = () => {
    if (!syncTickStartedAt) return syncMasterSec;
    return syncMasterSec + Math.floor((Date.now() - syncTickStartedAt) / 1000);
  };

  const updateSyncClockDisplay = () => {
    const cur = getCurrentMasterSec();
    let label = formatSecondsClock(cur);
    if (syncAnchorMs) {
      const wall = new Date(syncAnchorMs + cur * 1000);
      const hh = String(wall.getHours()).padStart(2, '0');
      const mm = String(wall.getMinutes()).padStart(2, '0');
      const ss = String(wall.getSeconds()).padStart(2, '0');
      label += ` · ${hh}:${mm}:${ss}`;
    }
    syncClock.textContent = label;
  };

  const syncClockTimer = setInterval(() => {
    if (syncDockOpen) updateSyncClockDisplay();
  }, 1000);

  const renderSyncDock = () => {
    const vodIndices = getActiveVodIndices();
    const shouldShow = syncDockOpen;
    syncDock.classList.toggle('hidden', !shouldShow);
    $s('btnVodSync').classList.toggle('active', shouldShow);
    if (!shouldShow) return;

    updateSyncClockDisplay();
    syncStatus.textContent = syncStatusMsg;

    if (vodIndices.length === 0) {
      syncSlotsRow.innerHTML = `<span class="sync-status">Load 2+ recorded VODs (twitch.tv/videos/...) to sync them to the same real-world time.</span>`;
      return;
    }

    syncSlotsRow.innerHTML = vodIndices
      .map((i) => {
        const id = getVodId(slots[i]);
        const meta = vodMetaCache[id];
        const name = meta?.channel || `Slot ${i + 1}`;
        const off = vodOffsets[i] || 0;
        const offStr = (off >= 0 ? '+' : '') + formatSecondsClock(off);
        return `
          <div class="sync-slot-chip">
            <span class="sync-slot-name">${escapeHtml(name)}</span>
            <span class="sync-slot-off">${offStr}</span>
            <button class="nudge-btn" data-nudge-idx="${i}" data-nudge="-5" title="Shift ${escapeHtml(name)} back 5s">-5s</button>
            <button class="nudge-btn" data-nudge-idx="${i}" data-nudge="-1" title="Shift ${escapeHtml(name)} back 1s">-1s</button>
            <button class="nudge-btn" data-nudge-idx="${i}" data-nudge="1" title="Shift ${escapeHtml(name)} forward 1s">+1s</button>
            <button class="nudge-btn" data-nudge-idx="${i}" data-nudge="5" title="Shift ${escapeHtml(name)} forward 5s">+5s</button>
          </div>
        `;
      })
      .join('');
  };

  const enrichVodMetadata = async () => {
    const vodIndices = getActiveVodIndices();
    if (vodIndices.length === 0) return;
    const idsToFetch = vodIndices
      .map((i) => getVodId(slots[i]))
      .filter((id) => id && !vodMetaCache[id]);

    if (idsToFetch.length > 0) {
      try {
        if (!chrome.runtime?.id) return;
        const resp = await chrome.runtime.sendMessage({
          type: 'GET_VOD_METADATA',
          videoIds: idsToFetch,
        });
        if (resp && resp.ok && resp.metadata) {
          Object.assign(vodMetaCache, resp.metadata);
          // Update visible slot tag labels without reloading iframes!
          for (const i of vodIndices) {
            const tagEl = gridEl.children[i]?.querySelector('.slot-tag');
            if (tagEl) {
              tagEl.innerHTML = `<span class="slot-dot vod"></span>${escapeHtml(formatTargetLabel(slots[i]))}`;
            }
          }
        }
      } catch {
        // Ignore metadata fetch errors
      }
    }

    // Auto-open the VOD Sync dock when 2+ VODs are loaded
    if (vodIndices.length >= 2 && !syncDockOpen) {
      syncDockOpen = true;
    }
    renderSyncDock();
  };

  const applySyncedSeek = (masterSec, onlySlotIdx = null) => {
    const vodIndices = getActiveVodIndices();
    if (vodIndices.length === 0) return;

    syncMasterSec = Math.max(0, Math.floor(masterSec));
    syncTickStartedAt = Date.now();

    const targetsToUpdate = onlySlotIdx !== null ? [onlySlotIdx] : vodIndices;
    for (const i of targetsToUpdate) {
      if (!isVodTarget(slots[i])) continue;
      const id = getVodId(slots[i]);
      const slotSec = Math.max(0, syncMasterSec + (vodOffsets[i] || 0));
      slots[i] = `video:${id}@${formatSecondsToTwitch(slotSec)}`;
      renderSlotContent(gridEl.children[i], i);
    }

    updateTitleAndUrl();
    renderSyncDock();
  };

  const autoSyncVods = async () => {
    const vodIndices = getActiveVodIndices();
    if (vodIndices.length < 2) {
      syncStatusMsg = 'Load at least 2 recorded VODs to auto-sync.';
      renderSyncDock();
      return;
    }

    syncStatusMsg = 'Fetching exact VOD start timestamps...';
    renderSyncDock();
    await enrichVodMetadata();

    const timed = vodIndices
      .map((i) => ({ idx: i, meta: vodMetaCache[getVodId(slots[i])] }))
      .filter((x) => x.meta && typeof x.meta.startMs === 'number');

    if (timed.length < 2) {
      syncStatusMsg = 'Could not read start times—use ±1s/±5s nudge buttons to sync manually.';
      renderSyncDock();
      return;
    }

    // Anchor = the latest start time among all loaded VODs (first moment everyone was live together!)
    const anchorMs = Math.max(...timed.map((x) => x.meta.startMs));
    syncAnchorMs = anchorMs;

    let maxOffsetSec = 0;
    for (const { idx, meta } of timed) {
      const off = Math.max(0, Math.round((anchorMs - meta.startMs) / 1000));
      vodOffsets[idx] = off;
      if (off > maxOffsetSec) maxOffsetSec = off;
    }

    if (maxOffsetSec > 16 * 3600) {
      syncStatusMsg = `Note: VODs are ${formatSecondsClock(maxOffsetSec)} apart (different days?) — use Jump/Nudge if needed.`;
    } else {
      syncStatusMsg = `Synced ${timed.length} VODs to real-world time!`;
    }
    applySyncedSeek(0);
  };

  const escapeHtml = (str) =>
    String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const buildPlayerUrl = (target, muted) => {
    if (isVodTarget(target)) {
      const [rawId, timestamp] = target.replace(/^video:/, '').split('@');
      const timePart = timestamp ? `&time=${encodeURIComponent(timestamp)}` : '';
      return `https://player.twitch.tv/?video=v${encodeURIComponent(rawId)}&parent=www.twitch.tv&muted=${muted ? 'true' : 'false'}&autoplay=true${timePart}`;
    }
    return `https://player.twitch.tv/?channel=${encodeURIComponent(target)}&parent=www.twitch.tv&muted=${muted ? 'true' : 'false'}&autoplay=true`;
  };

  const buildChatUrl = (login) =>
    `https://www.twitch.tv/embed/${encodeURIComponent(login)}/chat?parent=www.twitch.tv&darkpopout`;

  const updateMuteAllButton = () => {
    const btn = $s('btnMuteAll');
    if (!btn) return;
    const activeIndices = slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    const allUnmuted = activeIndices.length > 0 && activeIndices.every((i) => !mutedSlots[i]);
    btn.textContent = allUnmuted ? '🔇 Mute All' : '🔊 Unmute All';
    btn.classList.toggle('active', allUnmuted);
  };

  const renderSlotContent = (slotEl, idx) => {
    const target = slots[idx];
    const muted = Boolean(mutedSlots[idx]);
    const isAudio = !muted && Boolean(target);
    slotEl.classList.toggle('audio-active', isAudio);

    if (!target) {
      const available = liveTracked.filter((s) => !slots.includes(s.login)).slice(0, 6);
      slotEl.innerHTML = `
        <div class="empty-slot">
          <div class="empty-slot-label">Slot ${idx + 1} — Live stream or Past Broadcast (VOD)</div>
          <form class="empty-play-form" data-slot-form="${idx}">
            <input type="text" placeholder="Channel or twitch.tv/videos/..." autocomplete="off" spellcheck="false" />
            <button type="submit">Play</button>
          </form>
          ${available.length ? `
            <div class="quick-picks">
              ${available.map((s) => `<button class="pick-chip" data-slot-action="quick" data-idx="${idx}" data-login="${escapeHtml(s.login)}">${escapeHtml(s.displayName)}</button>`).join('')}
            </div>
          ` : ''}
        </div>
      `;
      updateMuteAllButton();
      return;
    }

    const isVod = isVodTarget(target);
    const label = formatTargetLabel(target);
    slotEl.innerHTML = `
      <div class="slot-loader">
        <div class="spinner"></div>
        <span>Loading ${escapeHtml(label)}...</span>
      </div>
      <div class="slot-bar">
        <span class="slot-tag"><span class="slot-dot ${isVod ? 'vod' : ''}"></span>${escapeHtml(label)}</span>
        <div class="slot-controls">
          <button class="slot-btn ${isAudio ? 'active-audio' : ''}" data-slot-action="audio" data-idx="${idx}" title="${isAudio ? 'Mute this stream' : 'Unmute this stream'}">
            ${isAudio ? '🔊 Unmuted' : '🔇 Muted'}
          </button>
          ${layout === 'focus' && idx !== 0 ? `<button class="slot-btn" data-slot-action="main" data-idx="${idx}" title="Move to main stage">★ Main</button>` : ''}
          <button class="slot-btn" data-slot-action="pick" data-idx="${idx}" title="Swap stream or VOD">Swap</button>
          <button class="slot-btn danger" data-slot-action="clear" data-idx="${idx}" title="Remove stream">✕</button>
        </div>
      </div>
      <iframe
        src="${buildPlayerUrl(target, muted)}"
        allow="autoplay; fullscreen"
        title="${escapeHtml(label)}"
      ></iframe>
    `;

    // Smoothly reveal iframe once loaded (eliminates blinding white flash)
    const iframe = slotEl.querySelector('iframe');
    const loader = slotEl.querySelector('.slot-loader');
    const reveal = () => {
      iframe?.classList.add('loaded');
      loader?.classList.add('hidden');
    };
    if (iframe) {
      iframe.addEventListener('load', () => setTimeout(reveal, 250), { once: true });
      setTimeout(reveal, 3500); // Safety fallback
    }
    updateMuteAllButton();
  };

  const updateLayoutClasses = () => {
    gridEl.className = `stream-grid layout-${layout}`;
    shadow.querySelectorAll('.layout-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layout === layout);
    });
    updateTitleAndUrl();
  };

  const renderGrid = () => {
    gridEl.className = `stream-grid layout-${layout}`;
    shadow.querySelectorAll('.layout-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layout === layout);
    });

    if (gridEl.children.length !== 4) {
      gridEl.innerHTML = '';
      for (let i = 0; i < 4; i++) {
        const div = document.createElement('div');
        div.className = 'slot';
        div.dataset.slot = String(i);
        gridEl.appendChild(div);
      }
    }

    for (let i = 0; i < 4; i++) {
      renderSlotContent(gridEl.children[i], i);
    }

    updateTitleAndUrl();
    updateMuteAllButton();
    renderChat();
  };

  const renderChat = () => {
    chatPanel.classList.toggle('hidden', !chatOpen);
    $s('btnChat').classList.toggle('active', chatOpen);
    if (!chatOpen) return;

    const activeIndices = slots
      .map((t, i) => (t && !isVodTarget(t) ? i : -1))
      .filter((i) => i >= 0);

    if (activeIndices.length === 0) {
      chatTabs.innerHTML = `<span style="font-size:11.5px;color:#8b83a0;padding:4px;">Live chat is available for live streams</span>`;
      chatFrame.src = 'about:blank';
      return;
    }

    if (!slots[activeChatSlot] || isVodTarget(slots[activeChatSlot])) {
      activeChatSlot = activeIndices[0];
    }

    chatTabs.innerHTML = activeIndices
      .map((i) => `<button class="chat-tab ${i === activeChatSlot ? 'active' : ''}" data-chat-idx="${i}">${escapeHtml(slots[i])}</button>`)
      .join('');

    const targetUrl = buildChatUrl(slots[activeChatSlot]);
    if (chatFrame.src !== targetUrl) {
      chatFrame.src = targetUrl;
    }
  };

  const openPicker = async (idx) => {
    pickerSlotIndex = idx;
    pickerTitle.textContent = `Choose Stream for Slot ${idx + 1}`;
    pickerInput.value = slots[idx] || '';
    await fetchLiveTracked();

    if (liveTracked.length === 0) {
      livePickerList.innerHTML = `<div style="font-size:12px;color:#8b83a0;padding:6px 2px;">No live tracked streamers right now — type any Twitch username above!</div>`;
    } else {
      livePickerList.innerHTML = liveTracked
        .map((s) => `
          <button class="live-picker-item" data-pick-login="${escapeHtml(s.login)}">
            <div>
              <div class="live-picker-name">${escapeHtml(s.displayName)}</div>
              <div class="live-picker-sub">${escapeHtml(s.game || s.title || 'Live on Twitch')}</div>
            </div>
            <span class="quad-pill">LIVE</span>
          </button>
        `)
        .join('');
    }

    pickerModal.classList.remove('hidden');
    pickerInput.focus();
    pickerInput.select();
  };

  const closePicker = () => {
    pickerSlotIndex = null;
    pickerModal.classList.add('hidden');
  };

  // Topbar quick-play any Twitch channel or VOD
  $s('topQuickPlayForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $s('topQuickPlayInput');
    const target = parseTarget(input.value);
    if (!target) return;
    input.value = '';
    const maxSlots = layout === 'split' ? 2 : 4;
    let targetIdx = slots.slice(0, maxSlots).findIndex((s) => !s);
    if (targetIdx === -1) targetIdx = maxSlots - 1;
    slots[targetIdx] = target;
    vodOffsets[targetIdx] = 0;
    renderSlotContent(gridEl.children[targetIdx], targetIdx);
    updateTitleAndUrl();
    renderChat();
    if (isVodTarget(target)) enrichVodMetadata();
    else renderSyncDock();
  });

  // VOD Sync Dock controls
  $s('btnVodSync').addEventListener('click', () => {
    syncDockOpen = !syncDockOpen;
    if (syncDockOpen) enrichVodMetadata();
    renderSyncDock();
  });

  $s('btnAutoSyncVods').addEventListener('click', autoSyncVods);

  $s('btnResyncNow').addEventListener('click', () => {
    const cur = getCurrentMasterSec();
    syncStatusMsg = `Re-synced all VODs to ${formatSecondsClock(cur)}`;
    applySyncedSeek(cur);
  });

  syncDock.addEventListener('click', (e) => {
    const scrubBtn = e.target.closest('[data-scrub]');
    if (scrubBtn) {
      const delta = Number(scrubBtn.dataset.scrub);
      const nextSec = Math.max(0, getCurrentMasterSec() + delta);
      syncStatusMsg = `Jumped all VODs ${delta > 0 ? '+' : ''}${formatSecondsClock(delta)}`;
      applySyncedSeek(nextSec);
      return;
    }

    const nudgeBtn = e.target.closest('[data-nudge]');
    if (nudgeBtn) {
      const idx = Number(nudgeBtn.dataset.nudgeIdx);
      const delta = Number(nudgeBtn.dataset.nudge);
      const curMaster = getCurrentMasterSec();
      vodOffsets[idx] = (vodOffsets[idx] || 0) + delta;
      syncStatusMsg = `Nudged Slot ${idx + 1} by ${delta > 0 ? '+' : ''}${delta}s`;
      applySyncedSeek(curMaster, idx);
    }
  });

  $s('syncJumpForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $s('syncJumpInput');
    const sec = parseTimeToSeconds(input.value);
    input.value = '';
    syncStatusMsg = `Jumped all VODs to ${formatSecondsClock(sec)}`;
    applySyncedSeek(sec);
  });

  // Unmute All / Mute All button
  $s('btnMuteAll').addEventListener('click', () => {
    const activeIndices = slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    if (activeIndices.length === 0) return;
    const allUnmuted = activeIndices.every((i) => !mutedSlots[i]);
    const nextMuted = allUnmuted; // If all are unmuted -> mute all; otherwise -> unmute all
    for (const i of activeIndices) {
      if (mutedSlots[i] !== nextMuted) {
        mutedSlots[i] = nextMuted;
        renderSlotContent(gridEl.children[i], i);
      }
    }
    updateMuteAllButton();
  });

  // Inline empty-slot quick-play submit
  gridEl.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-slot-form]');
    if (!form) return;
    e.preventDefault();
    const idx = Number(form.dataset.slotForm);
    const input = form.querySelector('input');
    const target = parseTarget(input?.value);
    if (!target) return;
    slots[idx] = target;
    vodOffsets[idx] = 0;
    renderSlotContent(gridEl.children[idx], idx);
    updateTitleAndUrl();
    renderChat();
    if (isVodTarget(target)) enrichVodMetadata();
    else renderSyncDock();
  });

  // Event listeners inside Shadow DOM (ZERO-reload layout switching!)
  $s('layoutGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.layout-btn');
    if (!btn) return;
    layout = btn.dataset.layout;
    updateLayoutClasses();
  });

  $s('btnChat').addEventListener('click', () => {
    chatOpen = !chatOpen;
    renderChat();
  });

  $s('btnFullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  $s('btnExit').addEventListener('click', () => {
    clearInterval(silenceTimer);
    clearInterval(syncClockTimer);
    host.remove();
    document.documentElement.style.overflow = '';
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('tp_quad');
    cleanUrl.searchParams.delete('tp_layout');
    history.replaceState(null, '', cleanUrl.toString());
  });

  gridEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-slot-action]');
    if (!btn) return;
    const action = btn.dataset.slotAction;
    const idx = Number(btn.dataset.idx);

    if (action === 'pick') {
      openPicker(idx);
    } else if (action === 'quick') {
      const target = parseTarget(btn.dataset.login);
      if (target) {
        slots[idx] = target;
        renderSlotContent(gridEl.children[idx], idx);
        updateTitleAndUrl();
        renderChat();
      }
    } else if (action === 'audio') {
      // Independent per-stream mute/unmute (never reloads other quadrants!)
      mutedSlots[idx] = !mutedSlots[idx];
      renderSlotContent(gridEl.children[idx], idx);
      updateMuteAllButton();
    } else if (action === 'main') {
      const tmpTarget = slots[0];
      const tmpMute = mutedSlots[0];
      const tmpOff = vodOffsets[0];
      slots[0] = slots[idx];
      mutedSlots[0] = mutedSlots[idx];
      vodOffsets[0] = vodOffsets[idx];
      slots[idx] = tmpTarget;
      mutedSlots[idx] = tmpMute;
      vodOffsets[idx] = tmpOff;
      renderSlotContent(gridEl.children[0], 0);
      renderSlotContent(gridEl.children[idx], idx);
      updateTitleAndUrl();
      renderChat();
      renderSyncDock();
    } else if (action === 'clear') {
      slots[idx] = '';
      vodOffsets[idx] = 0;
      renderSlotContent(gridEl.children[idx], idx);
      updateTitleAndUrl();
      renderChat();
      renderSyncDock();
    }
  });

  chatTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-chat-idx]');
    if (!btn) return;
    activeChatSlot = Number(btn.dataset.chatIdx);
    renderChat();
  });

  $s('btnClosePicker').addEventListener('click', closePicker);
  pickerModal.addEventListener('click', (e) => {
    if (e.target === pickerModal) closePicker();
  });

  $s('pickerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (pickerSlotIndex === null) return;
    const target = parseTarget(pickerInput.value);
    if (!target) return;
    slots[pickerSlotIndex] = target;
    vodOffsets[pickerSlotIndex] = 0;
    renderSlotContent(gridEl.children[pickerSlotIndex], pickerSlotIndex);
    updateTitleAndUrl();
    renderChat();
    if (isVodTarget(target)) enrichVodMetadata();
    else renderSyncDock();
    closePicker();
  });

  livePickerList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-pick-login]');
    if (!item || pickerSlotIndex === null) return;
    const target = parseTarget(item.dataset.pickLogin);
    if (!target) return;
    slots[pickerSlotIndex] = target;
    vodOffsets[pickerSlotIndex] = 0;
    renderSlotContent(gridEl.children[pickerSlotIndex], pickerSlotIndex);
    updateTitleAndUrl();
    renderChat();
    if (isVodTarget(target)) enrichVodMetadata();
    else renderSyncDock();
    closePicker();
  });

  // Mount grid IMMEDIATELY so Twitch players start loading right away without waiting for background IPC
  renderGrid();

  // Enrich any loaded VODs with exact channel name + start timestamp (and auto-open Sync Dock if 2+ VODs)
  enrichVodMetadata();

  // Populate quick-pick chips on empty slots in the background (never reloads active iframes)
  fetchLiveTracked().then(() => {
    for (let i = 0; i < 4; i++) {
      if (!slots[i] && gridEl.children[i]) {
        renderSlotContent(gridEl.children[i], i);
      }
    }
  });
})();
