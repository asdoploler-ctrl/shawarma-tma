const botToken = process.env.BOT_TOKEN;
const webhookSecret = process.env.BOT_WEBHOOK_SECRET;
const webAppUrlValue = process.env.WEB_APP_URL;

if (!botToken) throw new Error('Не задан BOT_TOKEN.');
if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
  throw new Error('BOT_TOKEN выглядит неверно. Нужен полный токен BotFather, без маски [SENSITIVE], пробелов и кавычек.');
}
if (!webhookSecret || !/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
  throw new Error('BOT_WEBHOOK_SECRET обязателен и должен содержать 1–256 символов A-Z, a-z, 0-9, _ или -.');
}
if (!webAppUrlValue) throw new Error('Не задан WEB_APP_URL.');

let webAppUrl;
try { webAppUrl = new URL(webAppUrlValue); }
catch { throw new Error('Некорректный WEB_APP_URL.'); }
if (webAppUrl.protocol !== 'https:' || webAppUrl.username || webAppUrl.password) {
  throw new Error('WEB_APP_URL должен быть публичным HTTPS-адресом.');
}

const webhookUrl = new URL('/api/bot', webAppUrl).href;
const response = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: webhookUrl,
    secret_token: webhookSecret,
    allowed_updates: ['message'],
  }),
  signal: AbortSignal.timeout(10000),
});

let result;
try { result = await response.json(); }
catch { throw new Error(`Telegram setWebhook вернул HTTP ${response.status} без JSON-ответа.`); }
if (!response.ok || !result.ok) {
  throw new Error(`Telegram setWebhook: ${result.description || `HTTP ${response.status}`}`);
}

console.log(`Webhook установлен: ${webhookUrl}`);
