import { fetch } from 'sdk';

const TIKWM_API = 'https://www.tikwm.com/api/';
const TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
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

export async function resolveTikTokVideo(url) {
  const response = await fetch(TIKWM_API, {
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; NexoSaveBot/1.0)',
    },
    body: fetch.body.form({ url, hd: 1 }),
  });

  if (!response.ok) {
    throw new Error('TikTok resolver request failed');
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 0 || !payload?.data) {
    const error = new Error('TikTok video is unavailable');
    error.code = 'VIDEO_UNAVAILABLE';
    throw error;
  }

  // TikWM's HD stream is preferred; use its standard no-watermark stream when
  // an HD rendition is not available for this video.
  const videoUrl = payload.data.hdplay || payload.data.play;
  if (typeof videoUrl !== 'string') {
    const error = new Error('TikTok video has no downloadable rendition');
    error.code = 'VIDEO_UNAVAILABLE';
    throw error;
  }

  const videoAuthority = getHttpsAuthority(videoUrl);
  if (!videoAuthority || videoAuthority.includes('@')) {
    const error = new Error('TikTok resolver returned an invalid video URL');
    error.code = 'VIDEO_UNAVAILABLE';
    throw error;
  }

  return {
    platform: 'tiktok',
    url: videoUrl,
    title: typeof payload.data.title === 'string' ? payload.data.title : '',
  };
}
