# Worker grantchi.uz

Один Worker со статическими файлами на бесплатном тарифе Cloudflare:

- `/` (лендинг), `/app/` (Telegram Mini App) и `/admin` — статические файлы из `public/`. Они отдаются без вызова Worker и не тратят лимит в 5000 запросов в сутки.
- `/api/catalog`, `/api/me*` — API Mini App. Вход по подписи Telegram (`Authorization: tma <initData>`). Каталог — один снимок на тариф (бесплатный или Premium) в Cache API на 10 минут: открытие приложения почти не читает D1.
- `/api/bot/webhook` — Telegram-бот: `/start` (и ссылки `?start=o<id>` на карточку), `/eslatmalar`, `/profil`, кнопка «Topshirdim» в напоминаниях.
- `/api/internal/*` — приём черновиков и расхода квот AI от сборщика. Доступ по секрету `INGEST_SECRET`. Одна и та же программа из разных источников сохраняется один раз: черновики сверяются по нормализованной официальной ссылке (`official_key`; домашние страницы сайтов не учитываются).
- `/api/admin/*` — API модерации. Доступ через Cloudflare Access: Worker сам проверяет токен Access и отказывает, если Access не настроен.
- Один cron раз в 10 минут: отправляет до 40 напоминаний о дедлайнах (за 30, 7 и 1 день, в 09:00 по Ташкенту), а раз в сутки после 00:00 UTC снимает с каталога карточки с прошедшим дедлайном.
- В админке у одобренной карточки есть кнопка «Kanalga yuborish»: пост в канал со ссылкой на карточку в боте.
- Вкладка «Manbalar»: здоровье источников сборщика — какие сломались, сколько раз подряд, последняя ошибка. Сборщик присылает отчёт после каждого запуска (`/api/internal/source-health`). Вкладку можно открыть ссылкой `grantchi.uz/admin/#sources` (так же работают остальные вкладки).
- Истории победителей: пользователь присылает свою историю из профиля Mini App (одна на модерации за раз), модератор одобряет во вкладке «Hikoyalar», и до 5 последних историй приходят вместе со снимком каталога — без отдельного запроса.

## Бесплатно и Premium

- Бесплатно: весь каталог, кроме карточек моложе 7 дней (у них видны только название, тип, страна и срок); до 3 сохранённых возможностей с напоминаниями.
- Premium (`users.premium_until` в будущем): новые карточки сразу, без лимита сохранённых.
- Оплата — подписка Telegram Stars на 30 дней (`/api/me/premium/invoice`, `pre_checkout_query`, `successful_payment` в webhook). **Выключена**, пока в `wrangler.jsonc` не задан `PREMIUM_STARS` (цена в Stars). Включать или нет и по какой цене — решение владельца; анализ предлагает около 100 Stars ([docs/market.md](../docs/market.md)).

Это Worker, а не Pages Functions: у Pages нет cron.

## База D1

- `opportunities`: черновики и одобренные карточки. Поля для фильтров (`status`, `type`, `deadline`, `collected_at`) вынесены в отдельные колонки, и на каждый WHERE и ORDER BY есть индекс.
- `ai_quota`: одна строка на (провайдер, день).
- `users`, `saved` (трекер заявок с чек-листом), `reminders` (очередь напоминаний).

Списки отдаются постранично, курсором, без `OFFSET` и `COUNT(*)`.

## Первый запуск (делает владелец аккаунта)

Одной командой из `worker/`, после `npx wrangler login`:

```sh
bash scripts/launch.sh
```

Скрипт сначала проверяет токен бота (до любых изменений в аккаунте), затем:
1. Создаёт D1 и вписывает её `database_id`.
2. Применяет миграции.
3. Вписывает имя бота в `wrangler.jsonc`, Mini App и лендинг.
4. Деплоит Worker.
5. Задаёт секреты.
6. Настраивает webhook бота.

Повторный запуск пропускает сделанное. В конце он печатает, что остаётся сделать руками: Access, правило WAF, секреты GitHub, права бота в канале.

То же по шагам, если нужно вручную:

1. Создать базу: `npx wrangler d1 create grantchi`. Вписать её `database_id` в `wrangler.jsonc`.
2. Секрет для сборщика: придумать длинную случайную строку.
   - В Worker: `npx wrangler secret put INGEST_SECRET`.
   - В GitHub, в секретах Actions: `GRANTCHI_INGEST_SECRET` с тем же значением и переменная `GRANTCHI_API_URL` = `https://grantchi.uz`.
3. Cloudflare Access (Zero Trust, бесплатно до 50 человек): приложение на `grantchi.uz/admin` и `grantchi.uz/api/admin`, доступ по почте модераторов. Его AUD-тег и имя команды вписать в `wrangler.jsonc`: `ACCESS_AUD` и `ACCESS_TEAM_DOMAIN`.
4. WAF: одно правило ограничения частоты на `/api/*` (на бесплатном тарифе доступно одно правило).
5. Бот: создать в @BotFather, затем `npx wrangler secret put BOT_TOKEN` и `npx wrangler secret put BOT_WEBHOOK_SECRET` (любая длинная строка). В `wrangler.jsonc` вписать `BOT_USERNAME` и `CHANNEL_ID` (бот должен быть админом канала). В `public/app/app.js` и `public/index.html` заменить `grantchi_bot` на настоящее имя бота. После деплоя один раз: `curl -X POST -H "Authorization: Bearer <INGEST_SECRET>" https://grantchi.uz/api/internal/bot-setup` — webhook, команды и кнопка меню.
6. Деплой из CI: в GitHub, в секретах Actions, `CLOUDFLARE_API_TOKEN` (права Workers Scripts, D1, Workers Routes на зону grantchi.uz) и `CLOUDFLARE_ACCOUNT_ID`. После этого каждый пуш в `main` с изменениями в `worker/` проверяет код, применяет миграции и деплоит.

## Локально

```sh
npm ci
npm test          # тесты в рантайме Workers с локальной D1
npm run typecheck
npm run dev       # локальный сервер с локальной D1
bash scripts/e2e/run.sh   # вся цепочка на этой машине (см. ниже)
```

`scripts/e2e/run.sh` проходит всю цепочку локально, не трогая аккаунт Cloudflare:
1. Поднимает Worker с локальной D1 и заглушку AI.
2. Сборщик читает настоящие источники, черновики уходят в Worker.
3. Черновики одобряются так же, как это делает API модерации.
4. Пользователь Mini App с подписанным `initData` открывает каталог, сохраняет карточки (на бесплатном тарифе четвёртая — отказ), бот принимает `/start`.
5. Экраны Mini App снимаются в браузере.

Каждый шаг печатает PASS или FAIL.
