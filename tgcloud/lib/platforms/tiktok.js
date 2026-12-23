import { fetch } from 'sdk';

const TIKWM_API = 'https://www.tikwm.com/api/';
const TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);
const VIDEO_HOST_SUFFIXES = [
  'tiktok.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokv.com',
  'tiktokv.us',
  'tiktokv.eu',
  'byteoversea.com',
  'bytefcdn-oversea.com',
  'byteicdn.com',
  'ibytedtos.com',
  'bytegecko.com',
  'bytedance.com',
  'tikwm.com',
  'tiktokcdn.com.akamaized.net',
  'tiktokcdn-us.com.akamaized.net',
  'tiktokcdn-eu.com.akamaized.net',
];
const VIDEO_EXACT_HOSTS = new Set([
  'v16m-default.akamaized.net',
  'p16-tiktokcdn-com.akamaized.net',
]);

function getHttpsAuthority(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^https:\/\/([^/?#\s]+)(?:[/?#]|$)/i);
  return match ? match[1].toLowerCase() : null;
}

export function supportsTikTokUrl(value) {
  const authority = getHttpsAuthority(value);
  return authority !== null && TIKTOK_HOSTS.has(authority);
}

function parseHttpsAuthority(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^https:\/\/([^/?#\s]+)(?:[/?#][^\s]*)?$/i);
  if (!match) return null;

  const authority = match[1];
  if (authority.includes('@') || authority.includes('\\')) return null;
  const authorityMatch = authority.match(/^([a-z0-9.-]+)(?::([0-9]{1,5}))?$/i);
  if (!authorityMatch) return null;

  const hostname = authorityMatch[1].toLowerCase();
  const port = authorityMatch[2];
  if (port && Number(port) !== 443) return null;
  if (hostname.length > 253 || hostname.startsWith('.') || hostname.endsWith('.') || hostname.includes('..')) {
    return null;
  }
  if (hostname.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
    return null;
  }

  return hostname;
}

export function getTikTokMediaHost(value) {
  return parseHttpsAuthority(value);
}

export function isAllowedTikTokMediaUrl(value) {
  const host = parseHttpsAuthority(value);
  if (!host) return false;
  // Reject IP literals and local/internal names; only known TikTok/TikWM domains
  // and their subdomains may be used as media hosts.
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host)) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;

  return VIDEO_EXACT_HOSTS.has(host)
    || VIDEO_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

export async function resolveTikTokVideo(url) {
  const response = await fetch(TIKWM_API, {
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; NexoSaveBot/1.0)',
    },
    body: fetch.body.form({ url, hd: 1 }),
  });

  if (!response.ok) {
    const error = new Error('TikTok resolver request failed');
    error.code = 'RESOLVER_HTTP_ERROR';
    error.status = response.status;
    throw error;
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 0 || !payload?.data) {
    const error = new Error('TikTok video is unavailable');
    error.code = 'VIDEO_UNAVAILABLE';
    throw error;
  }

  // TikWM's HD stream is preferred; use its standard no-watermark stream when
  // an HD rendition is not available for this video.
  const rawVideoUrls = [payload.data.hdplay, payload.data.play]
    .filter((value) => typeof value === 'string' && value.trim());
  if (rawVideoUrls.length === 0) {
    const error = new Error('TikTok video has no downloadable rendition');
    error.code = 'VIDEO_UNAVAILABLE';
    throw error;
  }

  // Prefer HD, but fall back to TikWM's standard no-watermark URL if the HD
  // rendition is malformed or points outside the media-host allowlist.
  let videoUrl = null;
  let rejectedHost = 'invalid URL';
  for (const rawVideoUrl of rawVideoUrls) {
    const value = rawVideoUrl.trim();
    let candidate;
    if (/^https?:/i.test(value)) {
      candidate = value;
    } else if (value.startsWith('//')) {
      candidate = `https:${value}`;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
      candidate = value;
    } else {
      // TikWM may return root-relative (/video/...) or relative (video/...) paths.
      candidate = `https://www.tikwm.com/${value.replace(/^\/+/, '')}`;
    }

    if (isAllowedTikTokMediaUrl(candidate)) {
      videoUrl = candidate;
      break;
    }
    rejectedHost = getTikTokMediaHost(candidate) ?? 'invalid URL';
  }

  if (!videoUrl) {
    const error = new Error('TikTok resolver returned no valid, allowed video URL');
    error.code = 'RESOLVER_URL_UNTRUSTED';
    error.host = rejectedHost;
    throw error;
  }

  return {
    platform: 'tiktok',
    url: videoUrl,
    title: typeof payload.data.title === 'string' ? payload.data.title : '',
  };
}
