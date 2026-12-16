import { timingSafeEqual } from 'node:crypto';
import { env } from 'node:process';
import { HttpError } from '../server/auth.js';
import { json, readJson, withErrors } from '../server/http.js';

type TelegramUpdate = {
  message?: {
    text?: unknown;
    chat?: { id?: unknown };
  };
};

function isExpectedSecret(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

function getWebAppUrl(): string {
  const raw = env.WEB_APP_URL;
  if (!raw) throw new HttpError(500, 'На сервере не настроен WEB_APP_URL');

  let url: URL;
  try { url = new URL(raw); }
  catch { throw new HttpError(500, 'Некорректно настроен WEB_APP_URL'); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new HttpError(500, 'WEB_APP_URL должен быть HTTPS-адресом');
  }
  return url.href;
}

export const POST = withErrors(async (req) => {
  const expectedSecret = env.BOT_WEBHOOK_SECRET;
  if (!expectedSecret || !/^[A-Za-z0-9_-]{1,256}$/.test(expectedSecret)) {
    throw new HttpError(500, 'На сервере не настроен BOT_WEBHOOK_SECRET');
  }
  const receivedSecret = req.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (!isExpectedSecret(receivedSecret, expectedSecret)) throw new HttpError(401, 'Нет авторизации');

  const botToken = env.BOT_TOKEN;
  if (!botToken) throw new HttpError(500, 'На сервере не настроен BOT_TOKEN');

  const body = await readJson(req) as TelegramUpdate;
  const message = body.message;
  if (typeof message?.text !== 'string' || !/^\/start(?:@\w+)?(?:\s|$)/.test(message.text)) {
    return json({ ok: true });
  }

  const chatId = message.chat?.id;
  if (typeof chatId !== 'number' || !Number.isSafeInteger(chatId)) {
    throw new HttpError(400, 'Некорректный Telegram chat id');
  }

  const webAppUrl = getWebAppUrl();
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: 'Привет! Рады вас видеть 😊\nОткройте меню, выберите любимые блюда и оформите заказ — всё просто.',
        reply_markup: {
          inline_keyboard: [[{ text: 'Открыть меню', web_app: { url: webAppUrl } }]],
        },
      }),
      signal: AbortSignal.timeout(5000),
    });
    const result = await response.json() as { ok?: boolean; description?: string };
    if (!response.ok || !result.ok) {
      console.error('[bot] sendMessage failed', result.description || `HTTP ${response.status}`);
      return json({ error: 'Не удалось отправить сообщение Telegram' }, 502);
    }
  } catch (error) {
    console.error('[bot] sendMessage failed', error instanceof Error ? error.name : 'Unknown error');
    return json({ error: 'Не удалось отправить сообщение Telegram' }, 502);
  }

  return json({ ok: true });
});
