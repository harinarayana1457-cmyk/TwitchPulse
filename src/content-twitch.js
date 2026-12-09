/**
 * TwitchPulse — Twitch.tv Content Script
 * Automatically reads your followed channels from Twitch.tv (sidebar & Following page)
 * so TwitchPulse works using just your Twitch username with zero API keys.
 */

const RESERVED_PATHS = new Set([
  'directory', 'downloads', 'jobs', 'turbo', 'settings', 'subscriptions',
  'wallet', 'inventory', 'drops', 'videos', 'search', 'u', 'p', 'moderator',
  'friends', 'messages', 'prime', 'bits', 'activate', 'login', 'signup',
  'popout', 'embed', 'team', 'clip', 'clips', 'collections', 'schedule',
  'about', 'store', 'security', 'privacy', 'legal', 'creatorcamp', 'broadcast',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractLoginFromHref(href) {
  if (!href) return '';
  try {
    const url = new URL(href, 'https://www.twitch.tv');
    if (!url.hostname.endsWith('twitch.tv')) return '';
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length !== 1) return '';
    const login = segments[0].toLowerCase();
    if (RESERVED_PATHS.has(login)) return '';
    if (!/^[a-z0-9_]{2,25}$/.test(login)) return '';
    return login;
  } catch {
    return '';
  }
}

function isUserLoggedOut() {
  const loginBtn = document.querySelector('[data-a-target="login-button"]');
  const userMenu = document.querySelector('[data-a-target="user-menu-toggle"]');
  return Boolean(loginBtn && !userMenu);
}

function collectVisibleFollows() {
  const found = new Map();

  const collectAnchor = (anchor) => {
    const login = extractLoginFromHref(anchor.getAttribute('href'));
    if (!login || found.has(login)) return;

    const titleEl =
      anchor.querySelector('[data-a-target="side-nav-title"]') ||
      anchor.querySelector('h4') ||
      anchor.querySelector('h3') ||
      anchor.querySelector('p[title]');
    const displayName = (titleEl?.textContent || login).trim();
    const imgEl = anchor.querySelector('img');
    const avatarUrl = imgEl?.src && imgEl.src.includes('jtvnw.net') ? imgEl.src : '';

    found.set(login, { login, displayName, avatarUrl });
  };

  // 1. Left sidebar followed channels
  const sidebarLinks = document.querySelectorAll(
    '[data-a-target="side-nav-card-link"], ' +
    '[data-test-selector="followed-channel"] a[href^="/"], ' +
    'div[aria-label*="Followed Channels"] a[href^="/"]'
  );
  sidebarLinks.forEach(collectAnchor);

  // 2. Following directory page (/directory/following/channels, /live, etc.)
  if (window.location.pathname.startsWith('/directory/following')) {
    const dirLinks = document.querySelectorAll(
      '[data-a-target="preview-card-channel-link"], ' +
      'a[data-a-target="tw-box-art-card-link"], ' +
      'main [data-target="directory-container"] a[href^="/"], ' +
      'main [data-a-target="followed-channel-card"] a[href^="/"], ' +
      'main article a[href^="/"], ' +
      'main a[href^="/"]'
    );
    dirLinks.forEach((a) => {
      // Only accept anchors that look like channel cards (contain avatar or heading/title)
      if (a.querySelector('img, h3, h4, p') || a.closest('[data-a-target*="card"]')) {
        collectAnchor(a);
      }
    });
  }

  return Array.from(found.values());
}

async function scrapeFollowedChannels({ autoScroll = false } = {}) {
  if (isUserLoggedOut()) {
    return { notLoggedIn: true, channels: [] };
  }

  if (autoScroll) {
    // Expand sidebar "Show More" up to 3 times if present
    for (let i = 0; i < 3; i++) {
      const showMore = document.querySelector('[data-a-target="side-nav-show-more-button"]');
      if (!showMore) break;
      showMore.click();
      await sleep(350);
    }

    // If on the Following directory page, scroll the main container a few times to load more cards
    if (window.location.pathname.startsWith('/directory/following')) {
      const scroller =
        document.querySelector('.simplebar-scroll-content') ||
        document.querySelector('[data-a-target="root-scroller"]') ||
        document.scrollingElement ||
        document.documentElement;
      if (scroller) {
        for (let i = 0; i < 4; i++) {
          scroller.scrollTop = scroller.scrollHeight;
          await sleep(600);
        }
        scroller.scrollTop = 0;
      }
    }
  }

  const channels = collectVisibleFollows();
  return {
    notLoggedIn: channels.length === 0 && isUserLoggedOut(),
    channels,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'SCRAPE_TWITCH_FOLLOWS') {
    scrapeFollowedChannels({ autoScroll: Boolean(message.autoScroll) })
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));
    return true;
  }
});

// Passive auto-sync: quietly sync newly followed channels when the user browses twitch.tv
setTimeout(() => {
  try {
    if (!chrome.runtime?.id || isUserLoggedOut()) return;
    const channels = collectVisibleFollows();
    if (channels.length > 0) {
      chrome.runtime.sendMessage({ type: 'PASSIVE_SYNC_FOLLOWS', channels }).catch(() => {});
    }
  } catch {
    // Ignore if extension context was invalidated during a reload
  }
}, 4000);
