import { api, kv, tasks } from 'sdk';
import { supportsVideoUrl } from '../lib/platforms.js';

const DOWNLOAD_LIMIT = 5;
const DOWNLOAD_WINDOW_SECONDS = 60;

const WELCOME = [
  'Hi! I can help you download public TikTok videos without a watermark.',
  '',
  'Send me a video link, and I’ll send it back here in the best quality available.',
  '',
  'Use /settings to choose whether I send videos as a video or as a file.',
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
  const senderId = message.from?.id ?? chatId;

  if (command === '/start' || command === '/help') {
    await api.sendMessage({ chat_id: chatId, text: WELCOME });
    return;
  }

  if (command === '/settings') {
    const mode = (await kv.get(`delivery-mode:${senderId}`)) === 'file' ? 'file' : 'video';
    const modeLabel = mode === 'file' ? 'file' : 'video';
    await api.sendMessage({
      chat_id: chatId,
      text: `Choose how I should send downloaded videos.\nCurrent setting: ${modeLabel}.`,
      reply_markup: {
        inline_keyboard: [[
          { text: mode === 'video' ? '✓ Send as video' : 'Send as video', callback_data: `delivery:video:${senderId}` },
          { text: mode === 'file' ? '✓ Send as file' : 'Send as file', callback_data: `delivery:file:${senderId}` },
        ]],
      },
    });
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

    // Atomic counter with a one-minute TTL limits queue growth per Telegram user.
    // Use the chat id only as a fallback for messages without a sender (for example,
    // anonymous group admins).
    const rateKey = `download-rate:${senderId}`;
    const requestCount = await kv.incr(rateKey, 1, { ttl: DOWNLOAD_WINDOW_SECONDS });
    if (requestCount > DOWNLOAD_LIMIT) {
      await api.sendMessage({
        chat_id: chatId,
        text: 'You’ve sent too many download requests. Please wait a minute and try again.',
      });
      return;
    }

    await tasks.enqueue('downloadVideo', { chatId, senderId, url });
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
