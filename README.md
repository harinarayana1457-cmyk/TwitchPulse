<div align="center">

<img src="icons/icon128.png" alt="TwitchPulse Logo" width="92" />

# 🟣 TWITCHPULSE
### *Zero-Config Twitch Streamer Tracker, Native 2×2 Quad-View Theater & IRL Group VOD Sync Engine*

A sleek, obsidian-violet **Chrome Manifest V3** extension engineered to track your followed Twitch channels with instant go-live notifications, watch **up to 4 live streams or recorded broadcasts simultaneously** in an isolated Shadow DOM **2×2 Quad-View Theater**, and **time-align multi-POV IRL group VODs** to the exact same real-world second — **with zero API keys required**.

---

[![Chrome MV3](https://img.shields.io/badge/Chrome%20Extension-Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](manifest.json)
[![JavaScript ES2022](https://img.shields.io/badge/JavaScript-ES2022%20Modules-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](src/background.js)
[![Zero Config](https://img.shields.io/badge/Setup-Zero%20API%20Key%20Required-9146FF?style=for-the-badge&logo=twitch&logoColor=white)](#1-dual-mode-data--sync-engine)
[![Shadow DOM](https://img.shields.io/badge/Quad%20Theater-Shadow%20DOM%202x2-A855F7?style=for-the-badge)](#2-native-22-quad-view-theater)
[![VOD Sync](https://img.shields.io/badge/IRL%20Engine-Real--World%20VOD%20Sync-00E5FF?style=for-the-badge)](#3-irl-group-vod-sync-engine)
[![Privacy](https://img.shields.io/badge/Privacy-100%25%20Local%20Storage-00C853?style=for-the-badge)](#-permissions--privacy-model)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

<br/>

[Overview](#-overview) • [Live Visual Previews](#-live-visual-previews) • [System Architecture](#-system-architecture) • [Key Highlights](#-key-highlights) • [Feature Deep Dive](#-feature-deep-dive) • [Installation & Quickstart](#-installation--quickstart) • [Quad-View URL Reference](#-quad-view-url--target-reference) • [Permissions & Privacy](#-permissions--privacy-model) • [Project Structure](#-project-structure) • [Connect & Author](#-connect--author)

---

</div>

<br/>

## 📖 Overview

Watching multiple Twitch streamers during esports tournaments, co-streams, or multi-creator IRL trips usually requires juggling lagging third-party multistream sites, manual timestamp math across different VOD start times, or tedious Twitch Developer API setup.

**TwitchPulse** solves all three inside a lightweight, zero-dependency Manifest V3 browser extension:
1. **Zero-Config Live Tracking**: Enter your Twitch username to automatically discover and monitor the channels you follow using concurrent public JSON-LD / OpenGraph parsing and passive `twitch.tv` DOM sync — with optional **Official Twitch Helix OAuth 2.0** support built right into Settings.
2. **First-Party 2×2 Quad-View Theater**: Injects an isolated Shadow DOM theater directly onto `www.twitch.tv` (`parent=www.twitch.tv`), allowing 4 official Twitch players (live channels or recorded VODs) to play smoothly in `2×2 Quad`, `1+3 Focus`, or `2×1 Split` layouts alongside a tabbed live chat sidebar.
3. **Real-World IRL VOD Synchronization**: Automatically reads each recorded broadcast's exact UTC start timestamp, computes per-streamer time offsets, and snaps every POV to the exact same real-world second with master timeline scrubbing and per-slot `±1s / ±5s` fine-tuning.

---

## 🖥️ Live Visual Previews

### 1. Native 2×2 Quad-View Multi-Stream Theater
Watch up to **4 simultaneous live Twitch channels or past broadcasts** inside a single browser tab with an active-audio glow border, inline quick-play bar, 1-click **🔊 Unmute All**, slide-out chat, and fullscreen mode:

<div align="center">
  <img src="screenshots/quad-view.jpg" alt="TwitchPulse 2×2 Quad View — 4 Simultaneous Live Streams" width="100%" />
  <p><em><strong>2×2 Quad Grid</strong> — 4 concurrent first-party Twitch players running smoothly inside an isolated Shadow DOM overlay on <code>twitch.tv</code>.</em></p>
</div>

<br/>

### 2. Zero-Reload `1+3 Focus` Stage & Master IRL VOD Sync Dock
Switch instantaneously between grid geometries without reloading active video streams, or open the **⏱ VOD Sync** dock to time-align recorded multi-POV broadcasts:

<div align="center">
  <img src="screenshots/focus-layout.jpg" alt="TwitchPulse 1+3 Focus Layout — Main Stage + 3 Side Streams" width="100%" />
  <p><em><strong>1+3 Focus Layout</strong> — Spotlight a primary tournament or co-stream on the main stage while keeping 3 secondary POVs stacked live on the right.</em></p>
</div>

<br/>

<div align="center">
  <img src="screenshots/vod-sync.jpg" alt="TwitchPulse Master VOD Sync Dock" width="100%" />
  <p><em><strong>Master IRL VOD Sync Dock</strong> — 1-click <code>⚡ Auto-Sync VODs</code>, <code>🔄 Re-Sync</code>, synchronized timeline scrubbing (<code>-5m</code> to <code>+5m</code>), and custom <code>Jump All</code> timestamp seeking.</em></p>
</div>

<br/>

### 3. Obsidian-Violet Toolbar Popup & Live Stream HUD

<table>
  <tr>
    <td width="380" align="center">
      <img src="screenshots/popup-ui.jpg" alt="TwitchPulse Obsidian-Violet Popup UI" width="360" />
    </td>
    <td valign="top">
      <h4>⚡ Instant Command Center</h4>
      <ul>
        <li><strong>Username-First Sync</strong>: Inline <code>@username</code> identity chip with 1-click follow sync and live counter pill (<code>🔴 4 LIVE</code>).</li>
        <li><strong>Segmented Navigation</strong>: Switch cleanly across <strong>Live</strong>, <strong>Offline</strong>, and a 50-event <strong>Activity</strong> history feed.</li>
        <li><strong>16:9 Hero Preview Cards</strong>: Cache-busted live stream thumbnails with live uptime badges (<code>5h 3m</code>) and multi-select Quad/Tile checkboxes.</li>
        <li><strong>1-Click Stream Actions</strong>: Launch <code>▶ Watch</code>, borderless <code>Popout</code>, or <code>Chat</code>, plus per-streamer <strong>★ VIP</strong>, <strong>🔔 Desktop Alert</strong>, <strong>⚡ Auto-Open Tab</strong>, and <strong>🏷️ Custom Tag/Note</strong> controls.</li>
        <li><strong>Compact & Filtered Views</strong>: Instant search, VIP filter chip, custom tag dropdown, sort modes (<code>VIP First</code>, <code>Viewers</code>, <code>Uptime</code>, <code>A–Z</code>), and Compact View toggle.</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph UI["Extension Surfaces"]
        POP["Action Popup (popup.html / popup.js)<br/>Live · Offline · Activity Tabs · 16:9 Previews · Multi-Select"]
        OPT["Settings Suite (options.html / options.js)<br/>Username Sync · Optional Helix OAuth · Quiet Hours · JSON Backup"]
    end

    subgraph Worker["MV3 Background Service Worker (background.js)"]
        ALARM["chrome.alarms Scheduler<br/>(1–15 Min Polling Loop)"]
        ROUTER["Async IPC Message Bus<br/>(chrome.runtime.onMessage)"]
        ALERT["Transition & Alert Engine<br/>(Offline → Live Diff · DND Filter · VIP Priority · Auto-Open)"]
        TILER["Desktop Window Tiler<br/>(chrome.windows 2×1 & 2×2 Geometry)"]
        STORE[("chrome.storage.local<br/>streamers · liveState · settings · activityLog")]
    end

    subgraph DataEngine["Dual-Mode Twitch Data Engine (twitch-api.js)"]
        PUBLIC["Mode 1: Zero-Config Public Checker<br/>(5-Worker Pool · JSON-LD BroadcastEvent / VideoObject + OpenGraph)"]
        HELIX["Mode 2: Official Twitch Helix API<br/>(chrome.identity OAuth · Batched /streams, /users, /videos, /followed)"]
    end

    subgraph ContentScripts["Twitch.tv Content Scripts"]
        FOLLOW["Follow Auto-Sync (content-twitch.js)<br/>(Sidebar & /directory/following Auto-Scroll + Passive Sync)"]
        QUAD["2×2 Quad-View Theater (content-quadview.js)<br/>(Shadow DOM Host · 3 Grid Layouts · Tabbed Chat · IRL VOD Sync Dock)"]
    end

    POP <-->|GET_STATE / REFRESH / UPDATE| ROUTER
    OPT <-->|SET_USERNAME / OAUTH / BACKUP| ROUTER
    ALARM --> ALERT
    ROUTER <--> STORE
    ALERT <--> STORE
    ROUTER --> TILER

    ALERT --> HELIX
    HELIX -.->|Zero-Downtime Fallback| PUBLIC
    ALERT --> PUBLIC

    ROUTER <-->|SCRAPE_TWITCH_FOLLOWS| FOLLOW
    FOLLOW -->|PASSIVE_SYNC_FOLLOWS| ROUTER
    QUAD <-->|GET_STATE / GET_VOD_METADATA| ROUTER
```

---

## ✨ Key Highlights

- **🔑 Username-First, Zero-API-Key Setup**: Works immediately out of the box — enter your `@username` to sync followed channels from your signed-in `twitch.tv` session, plus passive background discovery whenever you browse Twitch.
- **🎬 Native Shadow DOM 2×2 Quad-View**: Watch up to **4 concurrent live streams or past broadcasts (VODs)** in one tab with **zero-reload layout switching** (`2×2 Quad`, `1+3 Focus`, `2×1 Split`), per-quadrant mute/unmute, 1-click **🔊 Unmute All / 🔇 Mute All**, and a slide-out multi-channel chat panel.
- **⏱️ Automatic IRL Group VOD Sync**: Align 2–4 recorded streams from the same real-world event in one click (`⚡ Auto-Sync VODs`), scrub all players together (`-5m` to `+5m` or custom `1h15m` jump), view dual relative + wall-clock time, and nudge individual slots by `±1s` or `±5s`.
- **🔔 Intelligent Alerts, VIPs & Quiet Hours**: Instant desktop notifications on offline-to-live transitions, clickable notification tab focusing, **★ VIP pinning**, **⚡ Auto-Open Tab**, overnight-aware **🌙 Quiet Hours (DND)**, custom tags, and personal streamer notes.
- **🪟 Native Desktop Window Tiling**: Prefer separate OS windows over an in-tab grid? Select 2–4 streamers in the popup and click **Tile** to automatically calculate monitor dimensions and spawn borderless side-by-side popup windows.
- **🔒 100% Local & Portable**: Zero external backend servers, zero telemetry, full Dark/Light theme support, 5 toolbar badge color presets, bulk username/URL import, and 1-click `.json` backup export/restore.

---

## 🔍 Feature Deep Dive

### 1. Dual-Mode Data & Sync Engine
Implemented in [`src/twitch-api.js`](src/twitch-api.js), TwitchPulse uses a resilient two-tier fetching architecture so users never hit an onboarding wall:
- **Mode 1 — Zero-Config Public Engine (Default)**: Dispatches a 5-worker concurrent fetch pool to parse embedded `application/ld+json` (`BroadcastEvent` / `VideoObject`) and OpenGraph metadata directly from public channel and VOD pages, paired with [`src/content-twitch.js`](src/content-twitch.js) to sync followed channels from your active `twitch.tv` session.
- **Mode 2 — Official Twitch Helix API (Optional)**: Connects via `chrome.identity.launchWebAuthFlow` (`user:read:follows`) to query `/helix/channels/followed` (cursor-paginated up to 1,000 follows), `/helix/streams` & `/helix/users` (batched 100 logins per request), and `/helix/videos` for exact viewer counts, game categories, and stream tags — automatically falling back to Mode 1 if an OAuth token expires.

### 2. Native 2×2 Quad-View Theater
Implemented in [`src/content-quadview.js`](src/content-quadview.js), launching Quad View navigates to `https://www.twitch.tv/directory?tp_quad=...`, silences underlying background media, and mounts a full-viewport **Shadow DOM** theater (`#twitchpulse-quad-host`):
- **First-Party Embed Compliance**: Because the theater runs directly on `www.twitch.tv`, official `player.twitch.tv` and `twitch.tv/embed/<channel>/chat` iframes authenticate seamlessly with `parent=www.twitch.tv`.
- **Zero-Reload Layout Switching**: Toggle instantaneously between **`2×2 Quad`**, **`1+3 Focus`** (featuring 1-click `★ Main` stage promotion without reloading unaffected slots), and **`2×1 Split`**.
- **Independent Audio Matrix**: Unmute a single primary stream or engage **🔊 Unmute All** to mix audio across all active POVs simultaneously.

### 3. IRL Group VOD Sync Engine
When 2 or more recorded broadcasts (`twitch.tv/videos/...`) are loaded into Quad View, the **VOD Sync Dock** automatically opens to eliminate multi-POV timestamp drift:

1. **Metadata Extraction**: Queries each VOD's exact real-world start timestamp (`startMs` from `VideoObject.uploadDate` or Helix `created_at`).
2. **Common Real-World Anchor**: Computes the earliest real-world moment all loaded streamers were broadcasting simultaneously:
   $$T_{\text{anchor}} = \max_{i \in \text{VODs}} \left( T_{\text{start}, i} \right)$$
3. **Offset & Master Timeline Projection**: Calculates each slot's offset in seconds and seeks all players together along a unified master clock $t_{\text{master}}$:
   $$\Delta_i = \left\lfloor \frac{T_{\text{anchor}} - T_{\text{start}, i}}{1000} \right\rfloor, \qquad t_i = \max\left(0,\; t_{\text{master}} + \Delta_i + \delta_{\text{nudge}, i}\right)$$
4. **Live Scrubbing & Fine-Tuning**: Jump every VOD simultaneously (`-5m`, `-1m`, `-10s`, `+10s`, `+1m`, `+5m`, or custom `1h15m` / `01:15:00`), click **🔄 Re-Sync** if one player buffers, or apply per-slot **`-5s / -1s / +1s / +5s`** nudges to compensate for encoder latency.

### 4. Smart Alerts, Quiet Hours & Backup Portability
Implemented across [`src/background.js`](src/background.js) and [`src/options.js`](src/options.js):
- **Flicker-Proof Transition Diffing**: Preserves prior live state across transient network hiccups so temporary packet drops never trigger duplicate go-live alerts.
- **Overnight-Aware Quiet Hours (DND)**: Silences desktop alerts across configurable windows (e.g., `23:00` → `08:00`) while still updating the live toolbar badge and 50-event activity feed.
- **Bulk Import & JSON Snapshots**: Paste newline/comma-separated channel lists or export/import full `.json` backups of your tracked roster, tags, notes, VIP flags, and preferences.

---

## 🚀 Installation & Quickstart

### Prerequisites
- **Browser**: Google Chrome, Brave, Microsoft Edge, Arc, or any Chromium-based browser supporting **Manifest V3**.

### 1. Clone the Repository
```bash
git clone https://github.com/harinarayana1457-cmyk/TwitchPulse.git
cd TwitchPulse
```

### 2. Load Unpacked in Chrome
1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked** and select the cloned `TwitchPulse` root folder (containing `manifest.json`).
4. Pin **TwitchPulse** (`🟣`) from the puzzle-piece Extensions menu to your browser toolbar.

### 3. Connect & Watch
1. Click the **TwitchPulse** toolbar icon.
2. Enter your Twitch username (`@your_username`) and click **Sync Follows** (ensure you are signed in to `twitch.tv` in Chrome so your full followed list can be read), **or** click `+` to quick-play / track any channel or VOD URL immediately.
3. Select up to 4 live channels (or click the **2×2 Quad View** button in the header) to launch the multi-stream theater!

<details>
<summary><strong>⚙️ Optional: Connecting Official Twitch Helix OAuth 2.0</strong></summary>

<br/>

TwitchPulse works out of the box with zero API keys, but you can optionally connect a free Twitch Developer App for 100-channel batched Helix polling and exact viewer counts:
1. Open **TwitchPulse Settings** (gear icon in the popup).
2. Copy the pre-generated **OAuth Redirect URL** shown in the **Twitch Account Sync** card.
3. Create a free app in the [Twitch Developer Console](https://dev.twitch.tv/console/apps/create) (*Category*: `Browser Extension`) and paste the Redirect URL.
4. Paste your **Client ID** into TwitchPulse Settings and click **Connect Twitch**.

</details>

---

## 🔗 Quad-View URL & Target Reference

Quad View persists its state cleanly in the URL bar so you can bookmark or share multi-stream setups:

```text
https://www.twitch.tv/directory?tp_quad=shroud,tarik,tenz,kyedae&tp_layout=quad
```

| Query Param / Input | Supported Formats | Description |
| :--- | :--- | :--- |
| `tp_quad` | `login1,login2,video:2345678901@1h20m` | Comma-separated list of up to 4 live channels or VOD tokens |
| `tp_layout` | `quad` \| `focus` \| `split` | Initial grid geometry (`2×2 Quad`, `1+3 Focus`, or `2×1 Split`) |
| **Quick-Play Input** | `shroud`, `@shroud`, `https://www.twitch.tv/shroud` | Loads a live channel into the next available slot |
| **VOD Input** | `https://www.twitch.tv/videos/2345678901?t=1h15m`, `v2345678901`, `video:2345678901` | Loads a recorded past broadcast and unlocks the **⏱ VOD Sync** dock |

---

## 🛡️ Permissions & Privacy Model

TwitchPulse runs **100% locally in your browser** — no user data, watch history, or OAuth tokens ever leave your machine except for direct requests to Twitch.

| Permission | Purpose in TwitchPulse |
| :--- | :--- |
| `storage` | Persists tracked streamers, VIP/tag notes, Quiet Hours, live state cache, and activity history in `chrome.storage.local` |
| `alarms` | Schedules lightweight MV3 background live-check intervals (`1` to `15` minutes) |
| `notifications` | Delivers desktop go-live alerts when tracked streamers start broadcasting |
| `identity` | Powers the optional `chrome.identity.launchWebAuthFlow` OAuth 2.0 handshake with Twitch |
| `tabs` | Focuses existing stream tabs on notification click, tiles multi-stream windows, and performs background follow sync |
| `*.twitch.tv` / `*.jtvnw.net` | Reads public stream/VOD metadata, renders live preview thumbnails, and mounts the first-party Shadow DOM Quad-View Theater |

---

## 📂 Project Structure

```text
TwitchPulse/
├── icons/
│   ├── icon16.png               # Toolbar & favicon 16×16 asset
│   ├── icon32.png               # Retina toolbar 32×32 asset
│   ├── icon48.png               # Extensions page 48×48 asset
│   └── icon128.png              # Brand mark, notifications & Quad-View badge (128×128)
├── screenshots/
│   ├── quad-view.jpg            # 2×2 Quad-View Theater running 4 simultaneous live streams
│   ├── focus-layout.jpg         # Zero-reload 1+3 Focus stage layout preview
│   ├── vod-sync.jpg             # Master IRL Group VOD Sync dock & timeline controls
│   └── popup-ui.jpg             # Obsidian-violet extension popup & 16:9 hero preview cards
├── src/
│   ├── background.js            # MV3 service worker: polling, alerts, badge, window tiling & IPC router
│   ├── twitch-api.js            # Dual-mode data layer: Zero-Config JSON-LD/OG parser + Helix OAuth API
│   ├── content-quadview.js      # Shadow DOM 2×2 Quad-View Theater, multi-chat & IRL VOD Sync Engine
│   ├── content-twitch.js        # Automated & passive followed-channel discovery on twitch.tv
│   ├── popup.html               # Extension popup shell, quick-play drawer, filters & edit modal
│   ├── popup.css                # Obsidian-violet dark/light design tokens & responsive card styling
│   ├── popup.js                 # Popup state controller, live timers, multi-select & actions
│   ├── options.html             # Full settings dashboard (Username, Helix OAuth, DND, Backup)
│   ├── options.css              # Settings dashboard layout & theme styling
│   └── options.js               # Settings persistence, OAuth trigger, bulk import & JSON export/import
├── manifest.json                # Chrome Extension Manifest V3 configuration
├── LICENSE                      # MIT License
├── .gitignore                   # OS & editor ignore rules
└── README.md                    # Architecture, visual showcase & installation guide
```

---

## 🔗 Connect & Author

**Harinarayana Avvari**

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Harinarayana%20Avvari-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/hari-narayana-035ba1389/)
[![GitHub](https://img.shields.io/badge/GitHub-harinarayana1457--cmyk-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/harinarayana1457-cmyk)

---

## 📄 License

This project is licensed under the terms of the [MIT License](LICENSE).
