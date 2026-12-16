export const tg = window.Telegram.WebApp;

/** true — открыто внутри Telegram (есть подписанные данные пользователя). */
export const inTelegram = tg.initData !== '';

/** Нативный лёгкий отклик для действий. Вне Telegram безопасно ничего не делает. */
export function hapticImpact() {
  if (!inTelegram) return;
  try { tg.HapticFeedback.impactOccurred('light'); } catch { /* API может отсутствовать в старой версии клиента */ }
}

/** Лёгкий отклик для переключения вкладок и выбора. */
export function hapticSelection() {
  if (!inTelegram) return;
  try { tg.HapticFeedback.selectionChanged(); } catch { /* API может отсутствовать в старой версии клиента */ }
}

export function hapticNotification(type: 'success' | 'error' | 'warning') {
  if (!inTelegram) return;
  try { tg.HapticFeedback.notificationOccurred(type); } catch { /* API может отсутствовать в старой версии клиента */ }
}

export const devMock: { user: { id: number; first_name: string } | null } = { user: null };

export function authHeader(): string | null {
  if (inTelegram) return `tma ${tg.initData}`;
  if (import.meta.env.DEV && devMock.user)
    return `mock ${encodeURIComponent(JSON.stringify(devMock.user))}`;
  return null; // вне Telegram и без мока — не авторизованы
}
