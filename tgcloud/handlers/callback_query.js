import { api, kv } from 'sdk';

function settingsKeyboard(userId, mode) {
  return {
    inline_keyboard: [[
      { text: mode === 'video' ? '✓ Send as video' : 'Send as video', callback_data: `delivery:video:${userId}` },
      { text: mode === 'file' ? '✓ Send as file' : 'Send as file', callback_data: `delivery:file:${userId}` },
    ]],
  };
}

export default async function (callbackQuery) {
  const callbackQueryId = callbackQuery?.id;
  const userId = callbackQuery?.from?.id;
  const data = typeof callbackQuery?.data === 'string' ? callbackQuery.data : '';
  const match = data.match(/^delivery:(video|file):(\d+)$/u);

  if (!callbackQueryId) return;
  if (!match || userId === undefined || String(userId) !== match[2]) {
    await api.answerCallbackQuery({
      callback_query_id: callbackQueryId,
      text: 'Please open /settings to change your own preference.',
      show_alert: true,
    });
    return;
  }

  const mode = match[1];
  try {
    await kv.set(`delivery-mode:${userId}`, mode);
  } catch {
    await api.answerCallbackQuery({
      callback_query_id: callbackQueryId,
      text: 'I couldn’t save that setting. Please try again.',
      show_alert: true,
    });
    return;
  }

  await api.answerCallbackQuery({
    callback_query_id: callbackQueryId,
    text: `Delivery mode set to ${mode}.`,
  });

  const message = callbackQuery.message;
  if (!message?.chat?.id || !message.message_id) return;

  try {
    await api.editMessageText({
      chat_id: message.chat.id,
      message_id: message.message_id,
      text: `Choose how I should send downloaded videos.\nCurrent setting: ${mode}.`,
      reply_markup: settingsKeyboard(userId, mode),
    });
  } catch (error) {
    // Selecting the already-active option can leave the message unchanged.
    if (error?.code !== 400) throw error;
  }
}
