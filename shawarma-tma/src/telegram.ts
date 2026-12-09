export const tg = window.Telegram.WebApp;

/** true — открыто внутри Telegram (есть подписанные данные пользователя). */
export const inTelegram = tg.initData !== '';

export const devMock: { user: { id: number; first_name: string } | null } = { user: null };

export function authHeader(): string | null {
  if (inTelegram) return `tma ${tg.initData}`;
  if (import.meta.env.DEV && devMock.user)
    return `mock ${encodeURIComponent(JSON.stringify(devMock.user))}`;
  return null; // вне Telegram и без мока — не авторизованы
}