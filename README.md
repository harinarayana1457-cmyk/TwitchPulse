# TwitchPulse — Chrome Extension for Twitch Streamers & 2×2 Quad View

**TwitchPulse** is a sleek, obsidian-violet Manifest V3 Chrome extension to track the Twitch streamers you follow, watch **4 streams at once in a native 2×2 Quad View**, and **sync recorded IRL group VODs** to the exact same real-world moment—all with **zero API keys required**.

## Key Features

- **Username-First Tracking (Zero API Key)**: Enter your Twitch username to automatically sync and track all the streamers you follow, plus passive background auto-sync whenever you browse `twitch.tv`. *(Optional Official Twitch OAuth / Helix API sync is also built into Settings.)*
- **Native 2×2 Quad-View Theater**: Watch up to **4 live streams or past broadcasts (VODs)** simultaneously inside a single Chrome tab with:
  - **Layouts**: `2×2 Quad`, `1+3 Focus` (1 main stage + 3 side streams), and `2×1 Split` with instant zero-reload layout switching.
  - **Audio Controls**: Independent per-stream mute/unmute + 1-click **🔊 Unmute All / 🔇 Mute All**.
  - **Play Any Channel or VOD**: Paste any Twitch username, channel URL, or past broadcast URL (`twitch.tv/videos/...`) right into the top bar or any quadrant.
  - **Slide-Out Multi-Chat & Fullscreen**: Switch live Twitch chat between active streams in a slide-out sidebar.
- **IRL Group VOD Sync Engine**:
  - **⚡ Auto-Sync VODs**: Automatically reads each VOD's exact real-world start timestamp (`uploadDate` / `created_at`), calculates each streamer's offset, and jumps all recorded streams to the exact same real-world second.
  - **Master Timeline Scrubbing**: Jump all synced VODs together (`-5m`, `-1m`, `-10s`, `+10s`, `+1m`, `+5m`, or custom timestamp like `1h15m`), **🔄 Re-Sync**, and per-stream **`±1s` / `±5s`** fine-tune nudge controls.
- **Luxury Popup & Alerts**:
  - Live counter badge on the Chrome toolbar icon with customizable colors.
  - Hero 16:9 live preview cards, Compact View toggle, 1-click **Watch**, **Popout**, **Chat**, and **Past Broadcasts (VODs)**.
  - Instant desktop go-live notifications, **★ VIP pinning**, custom tags & notes, **⚡ Auto-Open Tab**, **🌙 Quiet Hours (DND)**, Activity feed, Dark/Light themes, and JSON backup import/export.

## How to Install in Chrome

1. Download or clone this repository:
   ```bash
   git clone https://github.com/harinarayana1457-cmyk/TwitchPulse.git
   ```
2. Open Chrome and go to `chrome://extensions/`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the cloned `TwitchPulse` folder.
5. Pin **TwitchPulse** to your toolbar, enter your Twitch username, and click **Sync Follows**!
