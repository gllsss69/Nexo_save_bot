import { fetch } from 'sdk';

export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export async function downloadVideoFile(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('The media server could not provide the video');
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
    throw new Error('The media server returned an empty video');
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim();
  return {
    bytes,
    contentType: contentType?.startsWith('video/') ? contentType : 'video/mp4',
  };
}
