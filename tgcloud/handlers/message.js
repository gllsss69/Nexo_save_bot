import { api, tasks } from 'sdk';
import { supportsVideoUrl } from '../lib/platforms.js';

const WELCOME = [
  'Hi! I can help you download public TikTok videos without a watermark.',
  '',
  'Send me a video link, and I’ll send it back here in the best quality available.',
  '',
  'Only download videos you have the right to save.',
].join('\n');

function extractUrl(text) {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[),.!?;]+$/u, '') : null;
}

export default async function (message) {
  const chatId = message?.chat?.id;
  if (!chatId) return;

  const text = typeof message.text === 'string' ? message.text.trim() : '';
  const command = text.split(/\s+/, 1)[0].split('@', 1)[0].toLowerCase();

  if (command === '/start' || command === '/help') {
    await api.sendMessage({ chat_id: chatId, text: WELCOME });
    return;
  }

  const url = extractUrl(text);
  if (!url) {
    await api.sendMessage({
      chat_id: chatId,
      text: 'Please send a link to a public TikTok video, for example: https://www.tiktok.com/@name/video/1234567890',
    });
    return;
  }

  try {
    if (!supportsVideoUrl(url)) {
      await api.sendMessage({
        chat_id: chatId,
        text: 'I currently support TikTok links only. Please send a link to a TikTok video.',
      });
      return;
    }

    await tasks.enqueue('downloadVideo', { chatId, url });
    await api.sendMessage({
      chat_id: chatId,
      text: 'Link received. I’m downloading the video and will send it here as soon as it’s ready.',
    });
  } catch (error) {
    console.error('TikTok download task could not be queued:', error?.code ?? error?.message ?? 'unknown error');
    await api.sendMessage({
      chat_id: chatId,
      text: 'I couldn’t start the download. Please try again a little later.',
    });
  }
}
