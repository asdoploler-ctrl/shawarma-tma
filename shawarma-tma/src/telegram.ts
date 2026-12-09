export const tg = window.Telegram.WebApp;

/** true — открыто внутри Telegram (есть подписанные данные пользователя). */
export const inTelegram = tg.initData !== '';