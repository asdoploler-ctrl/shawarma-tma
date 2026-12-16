import { env } from 'node:process';

type TelegramSendResult = { ok: true } | { ok: false; error: string };

/** Sends a Telegram message with a short timeout and one retry for transient failures. */
export async function sendTelegramMessage(chatId: number, text: string): Promise<TelegramSendResult> {
  const token = env.BOT_TOKEN;
  if (!token) return { ok: false, error: 'BOT_TOKEN is not configured' };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(2500),
      });
      const result = await response.json().catch(() => ({})) as { ok?: boolean; description?: string };
      if (response.ok && result.ok) return { ok: true };

      const error = result.description || `Telegram returned HTTP ${response.status}`;
      if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      return { ok: false, error };
    } catch (error) {
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      return { ok: false, error: error instanceof Error ? error.name : 'Telegram request failed' };
    }
  }

  return { ok: false, error: 'Telegram request failed' };
}
