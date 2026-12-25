import { api, InputFile, kv } from 'sdk';
import { downloadVideoFile, MAX_VIDEO_BYTES } from '../lib/download.js';
import { getPlatformLabel, resolveVideo } from '../lib/platforms.js';

export default async function ({ chatId, senderId, url }) {
  let resolvedVideoUrl;
  let stage = 'resolve';
  let video;
  let platformLabel = getPlatformLabel(url);

  try {
    video = await resolveVideo(url);
    if (!video) {
      await api.sendMessage({
        chat_id: chatId,
        text: 'I currently support TikTok videos and YouTube Shorts links.',
      });
      return;
    }

    platformLabel = video.platformLabel;
    resolvedVideoUrl = video.url;
    const deliveryMode = senderId === undefined || (await kv.get(`delivery-mode:${senderId}`)) !== 'file'
      ? 'video'
      : 'file';
    await api.sendChatAction({
      chat_id: chatId,
      action: deliveryMode === 'file' ? 'upload_document' : 'upload_video',
    });
    stage = 'download';
    const file = await downloadVideoFile(video.url, video.platform);
    const filename = video.filename ?? 'video.mp4';
    const upload = new InputFile(file.bytes, filename, { type: file.contentType });
    stage = 'upload';
    if (deliveryMode === 'file') {
      await api.sendDocument({ chat_id: chatId, document: upload });
    } else {
      await api.sendVideo({
        chat_id: chatId,
        video: upload,
        supports_streaming: true,
      });
    }
  } catch (error) {
    console.error(`${platformLabel} download task failed:`, {
      stage,
      code: error?.code ?? 'UNKNOWN_ERROR',
      status: error?.status,
      host: error?.host,
      providerCode: error?.providerCode,
      message: error?.message ?? 'unknown error',
    });

    let text;
    if (error?.code === 'VIDEO_UNAVAILABLE') {
      text = error?.providerCode?.startsWith('error.api.youtube.')
        ? 'YouTube Shorts are temporarily unavailable on the download service. Please try again later.'
        : `I couldn’t find the ${platformLabel}. Make sure it’s public and that you copied the full link.`;
    } else if (error?.code === 'RESOLVER_NOT_CONFIGURED') {
      text = 'YouTube Shorts support hasn’t been configured yet.';
    } else if (error?.code === 'VIDEO_TOO_LARGE' && resolvedVideoUrl) {
      text = [
        `The video exceeds Telegram’s ${Math.floor(MAX_VIDEO_BYTES / (1024 * 1024))} MB limit, so here’s a download link:`,
        resolvedVideoUrl,
        '',
        'The link may expire, so open it soon.',
      ].join('\n');
    } else if (error?.code === 'RESOLVER_URL_UNTRUSTED') {
      text = `${platformLabel}’s download service returned an unsupported media host (${error.host}).`;
    } else if (error?.code === 'MEDIA_REDIRECT_UNTRUSTED') {
      text = `The video server redirected to an unsupported media host (${error.host}).`;
    } else if (error?.code === 'MEDIA_HTTP_ERROR') {
      text = `The video source returned an error (HTTP ${error.status}). Please try again later.`;
    } else if (error?.code === 'MEDIA_NOT_VIDEO') {
      text = 'The video source returned an error page instead of a video. Please try again later.';
    } else if (error?.code === 'RESOLVER_HTTP_ERROR') {
      text = `${platformLabel}’s download service returned an error (HTTP ${error.status}). Please try again later.`;
    } else if (error?.code === 'RESOLVER_UNSUPPORTED_RESPONSE') {
      text = `${platformLabel}’s download service returned an unsupported response. Please try again later.`;
    } else if (stage === 'upload') {
      text = 'I downloaded the video, but Telegram couldn’t send it. Try /settings and choose Send as file.';
    } else if (stage === 'resolve') {
      text = `${platformLabel}’s download service couldn’t process this link right now. Check that it’s public, then try again later.`;
    } else if (stage === 'download') {
      text = `${platformLabel} was found, but its video server failed to provide the file. Please try again later.`;
    } else {
      text = 'I couldn’t download the video. Please try again a little later.';
    }

    await api.sendMessage({ chat_id: chatId, text });
  }
}
