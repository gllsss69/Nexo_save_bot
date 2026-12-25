import { fetch } from 'sdk';
import { getTikTokMediaHost, isAllowedTikTokMediaUrl } from './platforms/tiktok.js';
import { COBALT_API_URL, getCobaltMediaHost, isAllowedCobaltMediaUrl } from './platforms/youtube.js';

export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export async function downloadVideoFile(url, platform = 'tiktok') {
  const isAllowedMediaUrl = platform === 'youtube-shorts'
    ? isAllowedCobaltMediaUrl
    : isAllowedTikTokMediaUrl;
  const getMediaHost = platform === 'youtube-shorts'
    ? getCobaltMediaHost
    : getTikTokMediaHost;
  const referer = platform === 'youtube-shorts' ? COBALT_API_URL : 'https://www.tikwm.com/';

  const response = await fetch(url, {
    headers: { Referer: referer },
  });
  // The Serverless fetch client follows redirects automatically. Validate the
  // final destination so legitimate TikTok CDN redirects work while unknown
  // destinations are rejected before their response body is consumed.
  if (response.url && !isAllowedMediaUrl(response.url)) {
    const error = new Error('The media server redirected to an untrusted domain');
    error.code = 'MEDIA_REDIRECT_UNTRUSTED';
    error.host = getMediaHost(response.url) ?? 'invalid URL';
    throw error;
  }
  if (!response.ok) {
    const error = new Error('The media server could not provide the video');
    error.code = 'MEDIA_HTTP_ERROR';
    error.status = response.status;
    throw error;
  }

  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_VIDEO_BYTES) {
    const error = new Error('The video is larger than Telegram allows');
    error.code = 'VIDEO_TOO_LARGE';
    throw error;
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of response.body) {
    totalBytes += chunk.byteLength;
    if (totalBytes > MAX_VIDEO_BYTES) {
      const error = new Error('The video is larger than Telegram allows');
      error.code = 'VIDEO_TOO_LARGE';
      throw error;
    }
    chunks.push(chunk);
  }

  if (totalBytes === 0) {
    const error = new Error('The media server returned an empty video');
    error.code = 'MEDIA_EMPTY';
    throw error;
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType && !contentType.startsWith('video/')
      && contentType !== 'application/octet-stream' && contentType !== 'application/mp4') {
    const error = new Error('The media server returned a non-video response');
    error.code = 'MEDIA_NOT_VIDEO';
    throw error;
  }
  return {
    bytes,
    contentType: contentType?.startsWith('video/') || contentType === 'application/mp4'
      ? contentType
      : 'video/mp4',
  };
}
