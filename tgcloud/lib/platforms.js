import { resolveTikTokVideo, supportsTikTokUrl } from './platforms/tiktok.js';
import { resolveYouTubeShortsVideo, supportsYouTubeShortsUrl } from './platforms/youtube.js';

// Keep each platform behind the same resolver contract so more providers can be
// added here without changing the Telegram message handler.
const platforms = [
  { label: 'TikTok', supports: supportsTikTokUrl, resolve: resolveTikTokVideo },
  { label: 'YouTube Shorts', supports: supportsYouTubeShortsUrl, resolve: resolveYouTubeShortsVideo },
];

export async function resolveVideo(url) {
  const platform = platforms.find((candidate) => candidate.supports(url));
  if (!platform) return null;
  return { ...(await platform.resolve(url)), platformLabel: platform.label };
}

export function supportsVideoUrl(url) {
  return platforms.some((candidate) => candidate.supports(url));
}

export function getPlatformLabel(url) {
  return platforms.find((candidate) => candidate.supports(url))?.label ?? 'video';
}
