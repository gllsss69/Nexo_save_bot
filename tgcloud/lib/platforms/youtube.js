import { fetch, kv } from 'sdk';

export const COBALT_API_URL = 'https://eulogy-c.meowing.de/';
export const COBALT_API_KEY_STORAGE_KEY = 'secret:cobalt-api-key';

const COBALT_HOST = 'eulogy-c.meowing.de';
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

function parseHttpsUrl(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^https:\/\/([^/?#\s]+)(\/[^?#\s]*)?(?:[?#][^\s]*)?$/i);
  if (!match) return null;

  const authority = match[1];
  const pathname = match[2] || '/';
  if (authority.includes('@') || authority.includes('\\')) return null;
  const authorityMatch = authority.match(/^([a-z0-9.-]+)$/i);
  if (!authorityMatch) return null;

  const hostname = authorityMatch[1].toLowerCase();
  if (hostname.length > 253 || hostname.startsWith('.') || hostname.endsWith('.') || hostname.includes('..')) {
    return null;
  }
  if (hostname.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
    return null;
  }
  return { hostname, pathname };
}

export function supportsYouTubeShortsUrl(value) {
  const parsed = parseHttpsUrl(value);
  return parsed !== null
    && YOUTUBE_HOSTS.has(parsed.hostname)
    && /^\/shorts\/[A-Za-z0-9_-]{6,32}\/?$/u.test(parsed.pathname);
}

export function getCobaltMediaHost(value) {
  return parseHttpsUrl(value)?.hostname ?? null;
}

export function isAllowedCobaltMediaUrl(value) {
  return getCobaltMediaHost(value) === COBALT_HOST;
}

function providerError(code, providerCode) {
  const error = new Error('Cobalt could not resolve this YouTube Short');
  error.code = code;
  if (providerCode) error.providerCode = providerCode;
  return error;
}

export async function resolveYouTubeShortsVideo(url) {
  if (!supportsYouTubeShortsUrl(url)) {
    throw providerError('VIDEO_UNAVAILABLE');
  }

  const apiKey = await kv.get(COBALT_API_KEY_STORAGE_KEY);
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    const error = new Error('Cobalt API key is not configured');
    error.code = 'RESOLVER_NOT_CONFIGURED';
    throw error;
  }

  const response = await fetch(COBALT_API_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Api-Key ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      url,
      downloadMode: 'auto',
      videoQuality: '1080',
      alwaysProxy: true,
    }),
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (payload?.status === 'error') {
    const error = providerError('VIDEO_UNAVAILABLE', payload.error?.code);
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    const error = new Error('Cobalt request failed');
    error.code = 'RESOLVER_HTTP_ERROR';
    error.status = response.status;
    throw error;
  }
  if (payload?.status !== 'tunnel' || typeof payload.url !== 'string') {
    throw providerError('RESOLVER_UNSUPPORTED_RESPONSE');
  }
  if (!isAllowedCobaltMediaUrl(payload.url)) {
    const error = new Error('Cobalt returned a media URL outside its own instance');
    error.code = 'RESOLVER_URL_UNTRUSTED';
    error.host = getCobaltMediaHost(payload.url) ?? 'invalid URL';
    throw error;
  }

  return {
    platform: 'youtube-shorts',
    url: payload.url,
    filename: 'youtube-shorts.mp4',
  };
}
