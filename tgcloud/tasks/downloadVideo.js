import { api, InputFile, kv } from 'sdk';
import { downloadVideoFile, MAX_VIDEO_BYTES } from '../lib/download.js';
import { resolveVideo } from '../lib/platforms.js';

export default async function ({ chatId, senderId, url }) {
  let resolvedVideoUrl;
  let stage = 'resolve';

  try {
    const video = await resolveVideo(url);
    if (!video) {
      await api.sendMessage({
        chat_id: chatId,
        text: 'I currently support TikTok links only. Please send a link to a TikTok video.',
      });
      return;
    }

    resolvedVideoUrl = video.url;
    const deliveryMode = senderId === undefined || (await kv.get(`delivery-mode:${senderId}`)) !== 'file'
      ? 'video'
      : 'file';
    await api.sendChatAction({
      chat_id: chatId,
      action: deliveryMode === 'file' ? 'upload_document' : 'upload_video',
    });
    stage = 'download';
    const file = await downloadVideoFile(video.url);
    const upload = new InputFile(file.bytes, 'tiktok-video.mp4', { type: file.contentType });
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
    console.error('TikTok video task failed:', {
      stage,
      code: error?.code ?? 'UNKNOWN_ERROR',
      status: error?.status,
      host: error?.host,
      message: error?.message ?? 'unknown error',
    });

    let text;
    if (error?.code === 'VIDEO_UNAVAILABLE') {
      text = 'I couldn’t find the video. Make sure it’s public and that you copied the full link.';
    } else if (error?.code === 'VIDEO_TOO_LARGE' && resolvedVideoUrl) {
      text = [
        `The video exceeds Telegram’s ${Math.floor(MAX_VIDEO_BYTES / (1024 * 1024))} MB limit, so here’s a download link:`,
        resolvedVideoUrl,
        '',
        'The link may expire, so open it soon.',
      ].join('\n');
    } else if (error?.code === 'RESOLVER_URL_UNTRUSTED') {
      text = `TikTok’s link service returned an unsupported media host (${error.host}).`;
    } else if (error?.code === 'MEDIA_REDIRECT_UNTRUSTED') {
      text = `The video server redirected to an unsupported media host (${error.host}).`;
    } else if (error?.code === 'MEDIA_HTTP_ERROR') {
      text = `The video source returned an error (HTTP ${error.status}). Please try again later.`;
    } else if (error?.code === 'MEDIA_NOT_VIDEO') {
      text = 'The video source returned an error page instead of a video. Please try again later.';
    } else if (error?.code === 'RESOLVER_HTTP_ERROR') {
      text = `TikTok’s link service returned an error (HTTP ${error.status}). Please try again later.`;
    } else if (stage === 'upload') {
      text = 'I downloaded the video, but Telegram couldn’t send it. Try /settings and choose Send as file.';
    } else if (stage === 'resolve') {
      text = 'TikTok’s link service couldn’t process this link right now. Check that the video is public, then try again later.';
    } else if (stage === 'download') {
      text = 'TikTok found the video, but its video server failed to provide the file. Please try again later.';
    } else {
      text = 'I couldn’t download the video. Please try again a little later.';
    }

    await api.sendMessage({ chat_id: chatId, text });
  }
}
