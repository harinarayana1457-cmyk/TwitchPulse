/**
 * TwitchPulse — Twitch API & Zero-Config Live Checker
 * Supports both:
 *  1) Zero-Config Mode (works immediately with no API key via public Twitch channel metadata)
 *  2) Official Twitch Helix API Mode (optional OAuth for full followed-list sync & exact viewer counts)
 */

export const DEFAULT_SETTINGS = {
  myUsername: '',
  myDisplayName: '',
  myAvatarUrl: '',
  autoSyncOnTwitchVisit: true,
  pollIntervalMinutes: 1,
  notificationsEnabled: true,
  notifyVipOnly: false,
  dndEnabled: false,
  dndStart: '23:00',
  dndEnd: '08:00',
  badgeColor: '#9146FF',
  theme: 'dark',
  sortBy: 'favorites', // 'favorites' | 'viewers' | 'uptime' | 'alpha'
  showThumbnails: true,
  openInNewTab: true,
  clientId: '',
  accessToken: '',
  twitchUser: null, // { id, login, display_name, profile_image_url }
};

/**
 * Normalize a username or Twitch URL into a clean lowercase login.
 */
export function sanitizeLogin(input) {
  if (!input || typeof input !== 'string') return '';
  let s = input.trim();
  // Strip URL prefix if pasted
  s = s.replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\//i, '');
  // Strip leading @ or /
  s = s.replace(/^[@/]+/, '');
  // Strip query string, hash, or trailing path
  s = s.split(/[/?#]/)[0].trim().toLowerCase();
  // Valid Twitch login characters: alphanumeric + underscore, 2..25 chars
  if (!/^[a-z0-9_]{2,25}$/.test(s)) return '';
  return s;
}

/**
 * Parse a Twitch live channel OR past broadcast (VOD) input.
 * Accepts:
 *  - Live channel: "shroud", "@shroud", "https://www.twitch.tv/shroud"
 *  - Past broadcast (VOD): "https://www.twitch.tv/videos/2345678901",
 *    "https://www.twitch.tv/videos/2345678901?t=1h20m", "video:2345678901", "v2345678901", "2345678901"
 * Returns normalized token string: "shroud" or "video:2345678901" (or "video:2345678901@1h20m"), or "".
 */
export function parseStreamTarget(input) {
  if (!input || typeof input !== 'string') return '';
  const raw = input.trim();
  if (!raw) return '';

  // 1. Check for serialized VOD token: video:123456789 or video:123456789@1h2m3s
  const tokenMatch = raw.match(/^video:(\d{6,15})(?:@([0-9hms]+))?$/i);
  if (tokenMatch) {
    return tokenMatch[2] ? `video:${tokenMatch[1]}@${tokenMatch[2]}` : `video:${tokenMatch[1]}`;
  }

  // 2. Check for Twitch VOD URL: twitch.tv/videos/123456789 (?t=...)
  const urlVodMatch = raw.match(/twitch\.tv\/videos\/(\d{6,15})(?:[^\s]*[?&]t=([0-9hms]+))?/i);
  if (urlVodMatch) {
    return urlVodMatch[2] ? `video:${urlVodMatch[1]}@${urlVodMatch[2]}` : `video:${urlVodMatch[1]}`;
  }

  // 3. Check for bare VOD ID: v123456789 or 123456789 (6..15 digits)
  const bareVodMatch = raw.match(/^v?(\d{6,15})$/i);
  if (bareVodMatch) {
    return `video:${bareVodMatch[1]}`;
  }

  // 4. Otherwise parse as live channel login
  return sanitizeLogin(raw);
}

export async function getStorageState() {
  const data = await chrome.storage.local.get([
    'streamers',
    'settings',
    'liveState',
    'activityLog',
    'lastCheckedAt',
  ]);
  return {
    streamers: Array.isArray(data.streamers) ? data.streamers : [],
    settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
    liveState: data.liveState && typeof data.liveState === 'object' ? data.liveState : {},
    activityLog: Array.isArray(data.activityLog) ? data.activityLog : [],
    lastCheckedAt: data.lastCheckedAt || null,
  };
}

export async function saveStorageState(patch) {
  await chrome.storage.local.set(patch);
}

/**
 * Check if current local time falls within Quiet Hours (DND).
 */
export function isInQuietHours(settings, now = new Date()) {
  if (!settings.dndEnabled) return false;
  const parseHM = (str) => {
    const [h, m] = (str || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const start = parseHM(settings.dndStart);
  const end = parseHM(settings.dndEnd);
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  if (start < end) {
    return cur >= start && cur < end;
  }
  // Overnight span (e.g. 23:00 -> 08:00)
  return cur >= start || cur < end;
}

/**
 * Build a live preview thumbnail URL for a channel.
 */
export function getPreviewThumbnailUrl(login, width = 320, height = 180) {
  const bucket = Math.floor(Date.now() / 60000); // Bust cache once per minute
  return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${encodeURIComponent(login)}-${width}x${height}.jpg?t=${bucket}`;
}

/* =========================================================================
   MODE 1: ZERO-CONFIG PUBLIC CHECKER (No API Key Required)
   ========================================================================= */

/**
 * Parse public JSON-LD & OpenGraph metadata from https://www.twitch.tv/<login>
 */
export function parseTwitchChannelHtml(login, html) {
  const result = {
    login,
    displayName: login,
    isLive: false,
    title: '',
    game: '',
    viewers: null,
    startedAt: null,
    avatarUrl: '',
    thumbnailUrl: '',
    tags: [],
    source: 'public',
  };

  if (!html || typeof html !== 'string') return result;

  // 1. Extract avatar from og:image or twitter:image
  const ogImgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  if (ogImgMatch && ogImgMatch[1] && !ogImgMatch[1].includes('twitch_logo')) {
    result.avatarUrl = ogImgMatch[1];
  }

  // 2. Extract display name from og:title (e.g. "shroud - Twitch")
  const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (ogTitleMatch && ogTitleMatch[1]) {
    const cleaned = decodeHtmlEntities(ogTitleMatch[1]).replace(/\s*-\s*Twitch\s*$/i, '').trim();
    if (cleaned && cleaned.toLowerCase() !== 'twitch') {
      result.displayName = cleaned;
    }
  }

  // 3. Parse JSON-LD blocks (Twitch injects BroadcastEvent / VideoObject when live)
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = ldRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        // Check publication / BroadcastEvent
        const pub = item.publication;
        const pubs = Array.isArray(pub) ? pub : (pub ? [pub] : []);
        const livePub = pubs.find((p) => p && p.isLiveBroadcast === true);
        if (livePub || item.isLiveBroadcast === true) {
          result.isLive = true;
          if (item.description) {
            result.title = decodeHtmlEntities(String(item.description)).trim();
          }
          if (livePub && livePub.startDate) {
            result.startedAt = livePub.startDate;
          } else if (item.uploadDate) {
            result.startedAt = item.uploadDate;
          }
          if (item.thumbnailUrl) {
            const thumb = Array.isArray(item.thumbnailUrl) ? item.thumbnailUrl[0] : item.thumbnailUrl;
            if (typeof thumb === 'string') result.thumbnailUrl = thumb;
          }
          if (item.name && !result.title) {
            result.title = decodeHtmlEntities(String(item.name)).trim();
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 4. Fallback check for "isLiveBroadcast":true in inline metadata
  if (!result.isLive && /"isLiveBroadcast"\s*:\s*true/i.test(html)) {
    result.isLive = true;
  }

  if (result.isLive && !result.thumbnailUrl) {
    result.thumbnailUrl = getPreviewThumbnailUrl(login);
  }

  return result;
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

export async function checkChannelPublic(login) {
  try {
    const resp = await fetch(`https://www.twitch.tv/${encodeURIComponent(login)}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        'Accept': 'text/html,application/xhtml+xml',
      },
    });
    if (!resp.ok) {
      return { login, isLive: false, error: `HTTP ${resp.status}`, source: 'public' };
    }
    const html = await resp.text();
    return parseTwitchChannelHtml(login, html);
  } catch (err) {
    return { login, isLive: false, error: err.message || 'Network error', source: 'public' };
  }
}

export async function checkChannelsPublic(logins, concurrency = 5) {
  const results = {};
  const queue = [...logins];
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length > 0) {
      const login = queue.shift();
      if (!login) break;
      results[login] = await checkChannelPublic(login);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Parse public JSON-LD metadata from https://www.twitch.tv/videos/<videoId>
 * Extracts exact real-world start timestamp (uploadDate), streamer name, and title.
 */
export function parseTwitchVodHtml(videoId, html) {
  const result = {
    videoId: String(videoId),
    channel: '',
    title: '',
    createdAt: null,
    startMs: null,
    durationSec: null,
  };
  if (!html || typeof html !== 'string') return result;

  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = ldRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const graph = Array.isArray(parsed?.['@graph'])
        ? parsed['@graph']
        : (Array.isArray(parsed) ? parsed : [parsed]);
      for (const item of graph) {
        if (!item || typeof item !== 'object') continue;
        if (item['@type'] === 'VideoObject' || item.uploadDate) {
          if (item.uploadDate) {
            const ms = Date.parse(item.uploadDate);
            if (!Number.isNaN(ms)) {
              result.createdAt = item.uploadDate;
              result.startMs = ms;
            }
          }
          if (item.name) {
            const fullName = decodeHtmlEntities(String(item.name)).trim();
            // Twitch format: "<title> - <channel> on Twitch"
            const chanMatch = fullName.match(/\s+-\s+([a-zA-Z0-9_]{2,25})\s+on\s+Twitch\s*$/i);
            if (chanMatch) {
              result.channel = chanMatch[1];
              result.title = fullName.replace(/\s+-\s+[a-zA-Z0-9_]{2,25}\s+on\s+Twitch\s*$/i, '').trim();
            } else {
              result.title = fullName;
            }
          }
          if (!result.channel && item.description) {
            const descMatch = String(item.description).match(/^([a-zA-Z0-9_]{2,25})\s+went\s+live/i);
            if (descMatch) result.channel = descMatch[1];
          }
          if (item.duration && typeof item.duration === 'string') {
            const dMatch = item.duration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
            if (dMatch) {
              const sec = (Number(dMatch[1] || 0) * 3600) + (Number(dMatch[2] || 0) * 60) + Number(dMatch[3] || 0);
              if (sec > 0) result.durationSec = sec;
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  return result;
}

export async function fetchVodMetadataPublic(videoId) {
  try {
    const cleanId = String(videoId).replace(/^v/i, '');
    const resp = await fetch(`https://www.twitch.tv/videos/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (!resp.ok) return { videoId: cleanId, error: `HTTP ${resp.status}` };
    const html = await resp.text();
    return parseTwitchVodHtml(cleanId, html);
  } catch (err) {
    return { videoId: String(videoId), error: err.message || 'Network error' };
  }
}

export async function fetchVodsMetadata(videoIds, settings = {}) {
  const uniqueIds = [...new Set(videoIds.map((id) => String(id).replace(/^v/i, '')).filter((id) => /^\d{6,15}$/.test(id)))];
  const results = {};
  if (uniqueIds.length === 0) return results;

  // Prefer Helix API if connected
  if (settings.clientId && settings.accessToken) {
    try {
      const url = new URL('https://api.twitch.tv/helix/videos');
      uniqueIds.forEach((id) => url.searchParams.append('id', id));
      const resp = await fetch(url.toString(), {
        headers: {
          'Client-Id': settings.clientId,
          'Authorization': `Bearer ${settings.accessToken}`,
        },
      });
      if (resp.ok) {
        const json = await resp.json();
        for (const v of json.data || []) {
          const ms = v.created_at ? Date.parse(v.created_at) : NaN;
          results[v.id] = {
            videoId: v.id,
            channel: v.user_name || v.user_login || '',
            title: v.title || '',
            createdAt: v.created_at || null,
            startMs: Number.isNaN(ms) ? null : ms,
            durationSec: null,
          };
        }
      }
    } catch {
      // Fall through to public fetcher for any missing IDs
    }
  }

  // Fetch any remaining VODs via public JSON-LD
  const missing = uniqueIds.filter((id) => !results[id]?.startMs);
  await Promise.all(
    missing.map(async (id) => {
      results[id] = await fetchVodMetadataPublic(id);
    })
  );

  return results;
}

/* =========================================================================
   MODE 2: OFFICIAL TWITCH HELIX API (Optional OAuth)
   ========================================================================= */

export async function startTwitchOAuth(clientId) {
  if (!clientId || !clientId.trim()) {
    throw new Error('Please enter your Twitch Client ID first.');
  }
  const redirectUri = chrome.identity.getRedirectURL();
  const scopes = encodeURIComponent('user:read:follows');
  const authUrl =
    `https://id.twitch.tv/oauth2/authorize` +
    `?client_id=${encodeURIComponent(clientId.trim())}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&response_type=token` +
    `&scope=${scopes}` +
    `&force_verify=true`;

  const responseUrl = await chrome.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true,
  });

  if (!responseUrl) {
    throw new Error('Authentication was cancelled.');
  }

  const hash = new URL(responseUrl).hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const accessToken = params.get('access_token');
  if (!accessToken) {
    const errDesc = params.get('error_description') || params.get('error') || 'No access token returned.';
    throw new Error(errDesc);
  }

  // Fetch authenticated user info
  const userResp = await fetch('https://api.twitch.tv/helix/users', {
    headers: {
      'Client-Id': clientId.trim(),
      'Authorization': `Bearer ${accessToken}`,
    },
  });
  if (!userResp.ok) {
    throw new Error(`Failed to verify Twitch user (HTTP ${userResp.status})`);
  }
  const userJson = await userResp.json();
  const user = userJson.data && userJson.data[0];
  if (!user) {
    throw new Error('Could not load Twitch account profile.');
  }

  return {
    accessToken,
    twitchUser: {
      id: user.id,
      login: user.login,
      display_name: user.display_name,
      profile_image_url: user.profile_image_url,
    },
  };
}

export async function fetchFollowedChannelsHelix(clientId, accessToken, userId) {
  const followed = [];
  let cursor = null;
  let pages = 0;

  while (pages < 10) {
    const url = new URL('https://api.twitch.tv/helix/channels/followed');
    url.searchParams.set('user_id', userId);
    url.searchParams.set('first', '100');
    if (cursor) url.searchParams.set('after', cursor);

    const resp = await fetch(url.toString(), {
      headers: {
        'Client-Id': clientId,
        'Authorization': `Bearer ${accessToken}`,
      },
    });

    if (resp.status === 401) {
      throw new Error('TWITCH_AUTH_EXPIRED');
    }
    if (!resp.ok) {
      throw new Error(`Twitch API error (HTTP ${resp.status})`);
    }
    const json = await resp.json();
    if (Array.isArray(json.data)) {
      for (const ch of json.data) {
        followed.push({
          login: ch.broadcaster_login.toLowerCase(),
          displayName: ch.broadcaster_name,
          broadcasterId: ch.broadcaster_id,
          followedAt: ch.followed_at,
        });
      }
    }
    cursor = json.pagination && json.pagination.cursor;
    if (!cursor) break;
    pages++;
  }

  return followed;
}

export async function checkChannelsHelix(clientId, accessToken, logins) {
  const results = {};
  const uniqueLogins = [...new Set(logins.map((l) => l.toLowerCase()))];

  // Initialize offline entries
  for (const login of uniqueLogins) {
    results[login] = {
      login,
      displayName: login,
      isLive: false,
      title: '',
      game: '',
      viewers: null,
      startedAt: null,
      avatarUrl: '',
      thumbnailUrl: '',
      tags: [],
      source: 'helix',
    };
  }

  // Batch in chunks of 100 (Helix limit)
  for (let i = 0; i < uniqueLogins.length; i += 100) {
    const chunk = uniqueLogins.slice(i, i + 100);

    // 1. Fetch live streams
    const streamsUrl = new URL('https://api.twitch.tv/helix/streams');
    streamsUrl.searchParams.set('first', '100');
    chunk.forEach((l) => streamsUrl.searchParams.append('user_login', l));

    const streamsResp = await fetch(streamsUrl.toString(), {
      headers: {
        'Client-Id': clientId,
        'Authorization': `Bearer ${accessToken}`,
      },
    });

    if (streamsResp.status === 401) {
      throw new Error('TWITCH_AUTH_EXPIRED');
    }
    if (streamsResp.ok) {
      const json = await streamsResp.json();
      for (const s of json.data || []) {
        const login = s.user_login.toLowerCase();
        results[login] = {
          ...(results[login] || {}),
          login,
          displayName: s.user_name || login,
          isLive: s.type === 'live',
          title: s.title || '',
          game: s.game_name || '',
          viewers: typeof s.viewer_count === 'number' ? s.viewer_count : null,
          startedAt: s.started_at || null,
          thumbnailUrl: s.thumbnail_url
            ? s.thumbnail_url.replace('{width}', '320').replace('{height}', '180') + `?t=${Math.floor(Date.now() / 60000)}`
            : getPreviewThumbnailUrl(login),
          tags: Array.isArray(s.tags) ? s.tags : [],
          source: 'helix',
        };
      }
    }

    // 2. Fetch user profiles (avatars + display names)
    const usersUrl = new URL('https://api.twitch.tv/helix/users');
    chunk.forEach((l) => usersUrl.searchParams.append('login', l));

    const usersResp = await fetch(usersUrl.toString(), {
      headers: {
        'Client-Id': clientId,
        'Authorization': `Bearer ${accessToken}`,
      },
    });
    if (usersResp.ok) {
      const uJson = await usersResp.json();
      for (const u of uJson.data || []) {
        const login = u.login.toLowerCase();
        if (results[login]) {
          results[login].displayName = u.display_name || results[login].displayName;
          results[login].avatarUrl = u.profile_image_url || results[login].avatarUrl;
        }
      }
    }
  }

  return results;
}
