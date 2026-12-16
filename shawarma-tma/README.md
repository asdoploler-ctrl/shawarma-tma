# Шаверма у Мишани — Telegram Mini App

Мини-приложение для заказа шавермы в Telegram: клиент просматривает меню, оформляет доставку или самовывоз и отслеживает заказ. Оператор управляет меню, принимает заказы и меняет их статусы; API хранит данные в Neon и проверяет Telegram `initData` на сервере.

## Ссылки

- Production-домен: `https://shawarma-tma-eta.vercel.app`.
- Production Mini App: `https://t.me/<имя_бота>/<short_name_приложения>` — заполнить после настройки BotFather.
- Репозиторий: `<ссылка_на_репозиторий>`.

## Стек

- React 19, TypeScript, Vite 8, React Router 7.
- Vercel Functions и Neon Postgres.
- Telegram Mini Apps SDK через `Telegram.WebApp`.

## Локальный запуск

Требуются Node.js 20.6+ и npm. Секреты не добавляйте в Git.

```bash
npm i
npx vercel link
npx vercel env pull .env
npm run db:migrate
npx vercel dev
```

Откройте `http://localhost:3000`. Для локального mock-режима добавьте `ALLOW_MOCK_AUTH=1` в `.env` и откройте `/?mock=client` или `/?mock=admin`. Это работает только локально; на Vercel `ALLOW_MOCK_AUTH` задавать нельзя.

Для отладки в настоящем Telegram используйте отдельного тестового бота. В локальном `.env` укажите токен именно этого бота и `ALLOW_MOCK_AUTH=0`, затем запустите `npx vercel dev` и `cloudflared tunnel --url http://localhost:3000`. У тестового бота задайте Menu Button на выданный `https://…trycloudflare.com/?eruda`. Туннель закрывайте после отладки; production-бот должен вести на production-домен.

## Переменные окружения

Значения секретов намеренно не хранятся в README.

| Имя | Назначение | Где задавать |
| --- | --- | --- |
| `BOT_TOKEN` | Проверка `initData` и отправка уведомлений | Vercel Production и Preview как Sensitive; локально — токен выбранного бота |
| `BOT_WEBHOOK_SECRET` | Проверка запросов Telegram webhook | Vercel как Sensitive и локально; должен совпадать со значением при `setWebhook` |
| `WEB_APP_URL` | HTTPS-адрес Mini App; используется в кнопке `/start` | Production/Preview Vercel и локально для тестового бота |
| `ADMIN_IDS` | Telegram ID операторов через запятую | Vercel Production и Preview; локально для разработки |
| `DATABASE_URL` | Подключение к Neon Postgres | Интеграция Neon в Vercel; локально через `vercel env pull` |
| `ALLOW_MOCK_AUTH` | Мок-вход `?mock=client/admin` | Только локально. Никогда не добавлять в Vercel. Для туннеля установить `0` |

Другие переменные, которые добавляет интеграция Neon, в приложении напрямую не настраиваются.

## API

Все ошибки API возвращаются в JSON. Пользовательские запросы используют `Authorization: tma <initData>`; административные маршруты проверяют роль оператора.

| Метод | Путь | Назначение |
| --- | --- | --- |
| `GET` | `/api/ping` | Проверка доступности API |
| `GET` | `/api/me` | Проверенный Telegram-пользователь и роль |
| `GET` | `/api/menu` | Категории и блюда; `?all=1` — полный список для оператора |
| `GET`, `POST` | `/api/orders` | Список заказов пользователя и оформление заказа; оператору доступен `?scope=all` |
| `GET`, `PATCH` | `/api/orders/:id` | Просмотр заказа и разрешённая смена статуса/отмена |
| `POST` | `/api/admin/categories` | Создание категории |
| `PATCH` | `/api/admin/categories/:id` | Переименование, порядок, скрытие или показ категории |
| `POST` | `/api/admin/items` | Создание блюда |
| `PATCH` | `/api/admin/items/:id` | Изменение блюда; скрытие вместо удаления |
| `POST` | `/api/bot` | Telegram webhook: проверяет `X-Telegram-Bot-Api-Secret-Token`, отвечает на `/start` кнопкой Mini App |

После добавления `BOT_WEBHOOK_SECRET` и `WEB_APP_URL` в Production и повторного деплоя задайте webhook. Vercel не возвращает Secret-значения локальному CLI, поэтому создайте игнорируемый Git файл `.env.production.local` и укажите в нём production-токен из BotFather, тот же `BOT_WEBHOOK_SECRET` и публичный URL:

```dotenv
BOT_TOKEN=полный_токен_из_BotFather
BOT_WEBHOOK_SECRET=тот_же_секрет_что_в_Vercel
WEB_APP_URL=https://shawarma-tma-eta.vercel.app
```

Если секрет потерян, задайте новый в Vercel и сохраните то же значение в этом файле. Затем зарегистрируйте webhook:

```bash
npm run bot:webhook:set:production
```

Не используйте `vercel env pull` как источник Secret-значений: вместо них CLI записывает `[SENSITIVE]`, это не настоящий токен. Команда `setWebhook` отправляет Telegram callback URL `WEB_APP_URL/api/bot`, `secret_token` и `allowed_updates: ["message"]`. Для локального тестового бота используйте отдельный `.env` с его токеном, секретом и туннельным `WEB_APP_URL`, затем `npm run bot:webhook:set`. Не регистрируйте тестовый туннель на production-боте.

## Проверки и бонусы

```bash
npm run build
npm run typecheck
npm run lint
```

На Windows PowerShell можно выполнить автоматические production-проверки подписи и доступа:

```powershell
.\scripts\check-production.ps1
```

Скрипт скрыто запрашивает `initData` оператора и клиента, не печатает их и не записывает в файл. Проверку срока действия повторите с тем же initData через сутки.

Реализованы Telegram MainButton и BackButton, haptic feedback, запрос номера телефона и разрешения писать в личные сообщения, автообновление статуса заказа, отложенная загрузка изображений с заглушкой и dev-консоль Eruda по параметру `?eruda`. Eruda и mock-auth исключаются из production-сборки.

## Перед сдачей

- Проверьте production Mini App с аккаунта оператора и отдельного аккаунта клиента.
- Проведите проверки подписи `initData`, отключённого mock-auth, прав клиента и SPA-маршрутизации по методичке. Не вставляйте `initData` или токен в README, коммиты или сообщения.
- Удалите тестовые заказы только для мок-ID `111111` и `999999`, если они есть.
- В BotFather проверьте, что production Menu Button и Mini App URL указывают на короткий production-домен, а не на Preview или туннель.
- Заполните ссылки в начале README и отправьте проверяющему production-ссылку, репозиторий и Telegram ID оператора.
