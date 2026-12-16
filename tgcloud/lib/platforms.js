import { resolveTikTokVideo, supportsTikTokUrl } from './platforms/tiktok.js';

// Keep each platform behind the same resolver contract so more providers can be
// added here without changing the Telegram message handler.
const platforms = [
  { supports: supportsTikTokUrl, resolve: resolveTikTokVideo },
];

export async function resolveVideo(url) {
  const platform = platforms.find((candidate) => candidate.supports(url));
  return platform ? platform.resolve(url) : null;
}

export function supportsVideoUrl(url) {
  return platforms.some((candidate) => candidate.supports(url));
}
