# RieltCRM: архитектура проекта и стратегия тестирования

Дата ревизии: 2026-05-21.

Этот документ описывает текущее устройство проекта, ключевые потоки данных, зоны риска и практический план тестирования. Он не заменяет README, а фиксирует инженерную картину проекта: что за что отвечает, где находятся границы модулей и какие тесты нужно добавлять в первую очередь.

## 1. Назначение проекта

RieltCRM MVP - CRM для риэлторов и агентств недвижимости.

Основные сценарии:

- регистрация, вход, профиль пользователя;
- база клиентов;
- база объектов недвижимости;
- сделки и арендная воронка;
- задачи, показы, активности по сделкам;
- аналитика по сделкам, выручке и воронке;
- настройки пользователя, команды, API-ключи;
- Telegram-бот для быстрых действий с арендными лидами;
- Avito-интеграция: OAuth, импорт объявлений, публикации, XML feed, статистика и входящие сообщения;
- admin-раздел для владельцев/саппорта.

Проект сделан как npm workspace:

```text
.
├── backend       REST API, бизнес-логика, Prisma, интеграции
├── frontend      React SPA
├── telegram-bot  отдельный polling-процесс Telegram-бота
├── supabase      legacy/edge функции и SQL-миграции
└── instructions  рабочие инструкции, аудит, deployment docs
```

## 2. Текущий стек

Backend:

- Node.js, TypeScript;
- Express 5;
- Prisma Client;
- PostgreSQL в Prisma schema;
- JWT/cookie auth;
- bcryptjs;
- nodemailer;
- частичная поддержка Supabase как legacy/fallback/integration layer;
- Anthropic Claude API для парсинга Telegram-лидов;
- Avito API;
- Telegram Bot API.

Frontend:

- React 19;
- TypeScript;
- Vite;
- React Router;
- Zustand;
- React Hook Form;
- Zod;
- Tailwind CSS;
- Recharts;
- Axios.

Bot:

- Node.js;
- long polling через Telegram `getUpdates`;
- backend API как единственный источник CRM-данных.

Тесты:

- сейчас добавлен базовый backend test runner на `node:test`;
- есть unit-тесты для `backend/src/services/ai-limits.service.ts`;
- frontend и telegram-bot тестовой инфраструктуры пока не имеют.

## 3. Архитектура backend

Backend находится в `backend/src`.

Слои:

```text
app.ts
  └── routes/*
        └── controllers/*
              └── services/*
                    ├── prisma
                    ├── supabase legacy client
                    ├── external APIs
                    └── utils/*
```

### 3.1 `app.ts`

`backend/src/app.ts` собирает Express-приложение:

- загружает `.env`;
- валидирует production env;
- включает `helmet`;
- настраивает CORS;
- включает cookie parser и JSON body parser;
- регистрирует Telegram routes до глобального rate limit;
- включает глобальный rate limit;
- включает отдельный auth rate limit;
- включает upload rate limit для profile endpoints;
- подключает API routes;
- отдает frontend build из `frontend/dist`, если он существует;
- содержит глобальный error handler;
- стартует HTTP server;
- настраивает graceful shutdown.

Важный нюанс: `app.ts` сразу вызывает `app.listen`. Для API/integration-тестов это неудобно. Лучше разделить:

- `createApp()` или `app.ts` - только Express app;
- `server.ts` - запуск `listen`, scheduler и shutdown.

Это позволит тестировать HTTP routes без поднятия реального порта.

### 3.2 Routes

Routes только связывают URL и controller:

- `auth.routes.ts` - signup, login, logout, reset password, change password, me;
- `clients.routes.ts` - CRUD клиентов;
- `deals.routes.ts` - CRUD сделок, смена статусов/этапов, rent actions, задачи, показы, CSV export;
- `properties.routes.ts` - CRUD объектов и фото;
- `analytics.routes.ts` - KPI и воронка;
- `settings.routes.ts` - профиль, уведомления, модули, команда, API-ключи;
- `admin.routes.ts` - доступ и overview;
- `telegram.routes.ts` - пользовательское подключение Telegram и bot endpoints;
- `avito.routes.ts` - OAuth, feed, импорт, публикации, статистика;
- `tasks.routes.ts` - общий список задач.

Общее правило: routes должны оставаться тонкими. В них не должно быть бизнес-логики.

### 3.3 Controllers

Controllers должны:

- читать `req.params`, `req.query`, `req.body`;
- брать `userId` из `authMiddleware`;
- вызывать service;
- переводить доменные ошибки сервиса в HTTP-коды;
- возвращать JSON/CSV/XML.

Их тестировать стоит на уровне route/API-тестов, а не unit-тестами каждого controller.

### 3.4 Services

Services - главный слой бизнес-логики.

#### `auth.service.ts`

Отвечает за:

- регистрацию;
- логин;
- forgot/reset password;
- change password;
- генерацию JWT;
- bcrypt hash/compare;
- Supabase Auth ветку, если включена конфигурацией.

Риски:

- правильные ошибки `EMAIL_TAKEN`, `INVALID_CREDENTIALS`, `INVALID_TOKEN`;
- reset token должен быть одноразовым и иметь срок жизни;
- Supabase и Prisma ветки должны вести себя одинаково для API-клиента;
- `changePassword` сейчас Prisma-only, при Supabase auth это может быть несовместимо.

#### `clients.service.ts`

Отвечает за:

- список клиентов с пагинацией, поиском, сортировкой, фильтром по статусу;
- получение клиента только владельцем;
- создание, обновление, удаление;
- поддержку Prisma и Supabase ветки.

Риски:

- утечка данных между пользователями;
- корректность `search`;
- корректность сортировки и пагинации;
- одинаковый response shape в Supabase и Prisma ветках.

#### `properties.service.ts`

Отвечает за:

- список объектов с фильтрами;
- CRUD объектов;
- работу с фото;
- stub импорта.

Риски:

- объект должен принадлежать пользователю;
- фото нельзя удалить у чужого объекта;
- `photos` полностью заменяются при update;
- текущая Prisma schema использует поля `type`, `rooms`, `url`, а frontend API оперирует `propertyType`, `bedrooms`, `publicUrl`; это нормализуется mapper-ами.

#### `deals.service.ts`

Отвечает за:

- список и карточку сделки;
- создание/обновление/удаление сделки;
- связь сделки с клиентом и объектом;
- проверку ownership клиента и объекта через `utils/ownership.ts`;
- смену статуса и этапа;
- rent actions;
- задачи внутри сделки;
- показы внутри сделки;
- CSV export;
- Telegram-уведомление при закрытии сделки.

Ключевая бизнес-логика:

```text
schedule_showing -> stage viewing, status viewing, можно создать DealShowing
showing_liked    -> stage thinking, status viewing
ready_deposit    -> stage documents, status offer
to_contract      -> stage contract, status offer
move_in          -> stage move_in, status closed
reject           -> stage rejected, status cancelled
```

Риски:

- нельзя привязать чужого клиента или чужой объект;
- закрытые сделки должны получать `closedAt`;
- invalid rent action должен падать;
- task/showing должен принадлежать правильной сделке;
- Telegram notification запускается fire-and-forget и не должен ломать основной поток.

#### `analytics.service.ts`

Отвечает за:

- KPI;
- revenue chart за 6 месяцев;
- funnel;
- активные сделки;
- cold deals;
- viewings week;
- Supabase и Prisma ветки.

Риски:

- расчет комиссии;
- месячные границы;
- закрытые сделки;
- `closedAt` в Prisma ветке сейчас выводится из `updatedAt`, если статус `closed`; в модели уже есть `closedAt`, стоит синхронизировать расчет с реальным полем.

#### `settings.service.ts`

Отвечает за:

- профиль;
- notification prefs;
- включенные модули приложения;
- тариф/usage;
- команда;
- API-ключи;
- avatar/profile metadata;
- Supabase и Prisma ветки.

Риски:

- большой разрыв между Supabase schema и Prisma schema;
- часть возможностей в Prisma ветке может быть stub/упрощением;
- API-ключи должны храниться безопасно, с last four/masked representation;
- update team member должен проверять ownership.

#### `admin.service.ts`

Отвечает за:

- проверку admin доступа через `ADMIN_EMAILS`;
- admin overview;
- список access rules;
- stub grant/revoke.

Риски:

- доступ только по env email;
- `grantAdminAccess` сейчас stub и не пишет в БД;
- `revokeAdminAccess` не может удалить env access.

#### `telegram.service.ts`

Отвечает за backend-часть Telegram:

- статус подключения;
- link token;
- привязку chatId к user settings;
- создание lead/client/deal из bot input;
- AI parsing через `claude.service.ts` и `ai-limits.service.ts`;
- список активных rent deals;
- список задач/показов на сегодня;
- rent actions из Telegram;
- schedule showing;
- pending reminders;
- post-showing prompts;
- follow-ups;
- notification helpers;
- webhook handler для простых команд.

Риски:

- link token должен быть одноразовым и истекать;
- bot endpoints должны быть защищены secret header на уровне controller;
- создание Telegram-лида создает Client, Deal и DealTask;
- phone validation сейчас довольно строгая;
- fallback phone генерируется из chatId;
- `sendTelegramMessage` не должен ломать основной flow при ошибке сети;
- pending reminders должны помечаться sent, чтобы не дублироваться.

#### `ai-limits.service.ts`

Отвечает за:

- лимиты AI по тарифу;
- anti-spam rate limit: недавний вызов за 30 секунд;
- дневной hard limit 50 вызовов;
- месячный usage;
- increment через Supabase RPC;
- логирование AI-вызовов;
- warning при 80% лимита.

Риски:

- сервис сейчас полностью зависит от Supabase;
- при ошибке increment usage запрос должен падать, иначе лимит можно обойти;
- конкурентные запросы должны корректно инкрементиться на стороне БД/RPC.

#### `claude.service.ts`

Отвечает за:

- парсинг свободного текста Telegram-лида;
- вызов Anthropic Messages API;
- извлечение JSON из ответа;
- нормализацию полей;
- fallback parsing без AI;
- логирование успешных и неуспешных AI-вызовов.

Риски:

- API может вернуть невалидный JSON;
- fallback должен быть безопасным;
- логирование ошибки не должно скрывать сам fallback;
- модель указана через `CLAUDE_PARSING_MODEL`, дефолт выглядит будущим/нестандартным и должен проверяться перед production.

#### `avito.service.ts`

Отвечает за:

- Avito OAuth connect/callback;
- refresh token;
- authenticated Avito fetch с retry на 401;
- account status/disconnect;
- импорт Avito items в properties;
- Avito XML feed;
- публикацию property через autoload;
- sync price;
- stats;
- incoming messages.

Риски:

- сервис использует Supabase напрямую, а не Prisma;
- часть таблиц Avito есть в Supabase migrations, но не в Prisma schema;
- OAuth state должен быть одноразовым;
- tokens/secrets нельзя логировать;
- XML должен корректно escape-ить значения;
- Avito API payloads нестабильны, нормализация должна быть покрыта тестами;
- retry на 401 должен происходить один раз, без бесконечного цикла.

### 3.5 Middleware и utils

`auth.middleware.ts`:

- читает token из cookie `token` или `Authorization: Bearer`;
- если `USE_SUPABASE_AUTH=true`, проверяет токен через Supabase;
- иначе проверяет локальный JWT;
- кладет `req.userId`, `req.userEmail`.

`ownership.ts`:

- проверяет, что client/property/deal принадлежит текущему userId;
- используется при создании/обновлении сделок.

`prisma.ts`:

- singleton `PrismaClient`.

`supabase.ts`:

- лениво создает Supabase auth/admin clients;
- `isSupabaseConfigured()` требует URL, anon key и service role key.

## 4. Модель данных

Текущая Prisma schema:

- `User`;
- `PasswordResetToken`;
- `Client`;
- `Deal`;
- `DealTask`;
- `DealActivity`;
- `DealShowing`;
- `Property`;
- `PropertyPhoto`;
- `UserSettings`;
- `TelegramLinkToken`;
- `ApiKey`;
- `TeamMember`.

Главные связи:

- `User -> Client[]`;
- `User -> Deal[]`;
- `User -> Property[]`;
- `Deal -> Client?`;
- `Deal -> Property?`;
- `Deal -> DealTask[]`;
- `Deal -> DealActivity[]`;
- `Deal -> DealShowing[]`;
- `Property -> PropertyPhoto[]`;
- `User -> UserSettings?`;
- `User -> TelegramLinkToken[]`.

Важный технический долг:

- README местами описывает SQLite/libSQL и старую модель, но Prisma schema сейчас PostgreSQL;
- `supabase/migrations` содержит более широкую схему, чем Prisma schema;
- некоторые сервисы работают через Prisma, некоторые через Supabase, некоторые поддерживают обе ветки;
- Avito-таблицы не отражены в Prisma schema;
- `admin_access` упоминается в миграциях/старом коде, но admin service сейчас env/stub.

Нужно решить архитектурно: либо полностью мигрировать runtime на Prisma/PostgreSQL, либо официально оставить Supabase как отдельный data layer для интеграций. Сейчас состояние гибридное.

## 5. Frontend архитектура

Frontend находится в `frontend/src`.

Слои:

```text
router/index.tsx
  └── features/*
        ├── pages/*
        └── components/*

api/*
store/*
components/*
types/*
utils/*
```

Основные маршруты:

- `/` landing;
- `/auth/login`;
- `/auth/signup`;
- `/auth/forgot-password`;
- `/auth/reset-password`;
- `/admin`;
- `/app/dashboard`;
- `/app/deals`;
- `/app/deals/new`;
- `/app/deals/:id`;
- `/app/dashboard/clients`;
- `/app/dashboard/clients/new`;
- `/app/clients/:id`;
- `/app/properties`;
- `/app/properties/new`;
- `/app/properties/:id`;
- `/app/calendar`;
- `/app/tasks`;
- `/app/reports`;
- `/app/integrations`;
- `/app/settings`;
- `/app/help`;
- `/app/notifications`.

`PrivateRoute` берет пользователя из `authStore`. `AdminRoute` дополнительно вызывает `adminApi.access()`.

API слой:

- `api/axios.ts` - общий HTTP client;
- `api/auth.ts`;
- `api/clients.ts`;
- `api/deals.ts`;
- `api/properties.ts`;
- `api/tasks.ts`;
- `api/settings.ts`;
- `api/analytics.ts`;
- `api/admin.ts`;
- `api/telegram.ts`;
- `api/avito.ts`.

Состояние:

- `store/authStore.ts` - пользователь, токен/инициализация;
- `store/toastStore.ts` - toast notifications.

Frontend тесты стоит строить отдельно:

- unit для utils и mappers;
- component tests для форм;
- e2e smoke для основных пользовательских сценариев.

## 6. Telegram bot архитектура

`telegram-bot/src/bot.js` - отдельный процесс.

Он:

- читает `TELEGRAM_BOT_TOKEN`, `CRM_API_URL`, `TELEGRAM_BOT_SECRET`;
- делает long polling Telegram API;
- общается с backend через `/api/telegram/bot/*`;
- передает secret header `x-telegram-bot-secret`;
- хранит transient state в памяти:
  - ручное создание лида;
  - планирование показа;
  - AI-confirm карточки;
  - причина отказа.

Команды:

- `/start RIELT-XXXXXX` - привязка Telegram к CRM;
- `/lead` - пошаговое создание арендного лида;
- `/rent` - список активных арендных сделок;
- `/today` - задачи и показы на сегодня;
- `/cancel` - сброс текущего ввода.

Free text:

- любой обычный текст пытается пройти через AI parsing;
- бот показывает распознанные поля;
- пользователь выбирает сохранить или перейти к ручному вводу.

Автоматизации:

- каждые 5 минут бот запрашивает pending reminders, post-showing prompts и follow-ups;
- отправляет inline keyboard для действий.

Риски:

- state хранится в памяти и теряется при перезапуске;
- polling-процесс должен быть один, иначе возможна конкуренция offsets;
- все backend bot endpoints должны быть защищены secret;
- Telegram send failures нужно логировать, но не ломать polling.

## 7. Текущая тестовая инфраструктура

Добавлено:

- `backend/package.json`: `npm test --workspace backend`;
- `backend/tsconfig.json`: Node types;
- `backend/test/ai-limits.service.test.ts`: unit-тесты `ai-limits.service.ts`.

Запуск:

```bash
npm test --workspace backend
```

Что покрыто сейчас:

- `shouldWarnLimit`;
- Supabase unavailable;
- recent rate limit;
- daily hard limit;
- starter plan without quota;
- successful pro usage increment;
- RPC error propagation.

Текущий результат:

```text
7 tests passed
```

Также проверено:

```bash
npm run build --workspace backend
```

## 8. Целевая стратегия тестирования backend

Тесты нужно строить слоями. Цель - быстро ловить ошибки бизнес-логики и отдельно проверять реальные интеграционные контракты.

### 8.1 Unit-тесты сервисов

Самый важный слой.

Принцип:

- не ходим в реальную БД;
- не ходим в Telegram, Avito, Claude, email;
- мокируем `prisma`, `supabase`, `fetch`, email helpers;
- проверяем чистые бизнес-решения.

Что тестировать:

- входные данные;
- доменные ошибки;
- ownership;
- какие запросы к dependency были сделаны;
- какой response shape возвращается.

Кандидаты:

- `deals.service.ts`;
- `telegram.service.ts`;
- `auth.service.ts`;
- `clients.service.ts`;
- `properties.service.ts`;
- `analytics.service.ts`;
- `claude.service.ts`;
- `avito.service.ts`.

### 8.2 Integration-тесты с тестовой БД

Этот слой должен проверять реальные Prisma-запросы.

Принцип:

- отдельная `DATABASE_URL` для тестов;
- перед тестом clean/seed;
- после теста cleanup;
- никаких production/staging credentials.

Что тестировать:

- создание клиента;
- создание сделки с клиентом и объектом;
- запрет привязки чужого клиента;
- cascade delete;
- задачи и показы;
- analytics на реальных строках.

### 8.3 API route tests

Нужны для Express-слоя.

Лучше сначала разделить app/server:

```text
src/app.ts      export app без listen
src/server.ts   app.listen + scheduler + shutdown
```

После этого можно добавить `supertest`.

Что тестировать:

- `401` без токена;
- `400` на невалидный body;
- `404` на чужой ресурс;
- `200/201` на happy path;
- cookie auth и bearer auth;
- Telegram bot secret;
- XML/CSV responses.

### 8.4 Contract tests для внешних API

Нужны для Avito, Claude, Telegram.

Принцип:

- network мокируется через `global.fetch`;
- проверяем request URL, method, headers, body;
- проверяем реакцию на 401/429/500/invalid JSON.

### 8.5 E2E smoke

Самый дорогой слой, но важен для главных потоков.

Минимальный набор:

- signup/login;
- создать клиента;
- создать объект;
- создать сделку;
- перевести сделку по rent funnel;
- увидеть изменения на dashboard;
- создать Telegram link token;
- проверить admin access для admin email.

Для frontend e2e лучше использовать Playwright, но добавлять его отдельно, когда backend unit/integration база уже стабильна.

## 9. Приоритетный план тестов

### Этап 1. Базовая инфраструктура

- Создать `backend/test/helpers`.
- Вынести helper для подмены модулей через `require.cache`.
- Создать `fake-prisma`.
- Создать фабрики:
  - `makeUser`;
  - `makeClient`;
  - `makeProperty`;
  - `makeDeal`;
  - `makeTask`;
  - `makeShowing`.
- Добавить `npm run test:watch --workspace backend`, если нужен watch mode.

### Этап 2. `deals.service.ts`

Приоритет высокий.

Тесты:

- `listDeals` возвращает только сделки пользователя;
- `getDeal` падает `NOT_FOUND`, если сделка чужая/не существует;
- `createDeal` проверяет ownership клиента и объекта;
- `createDeal` создает activity `created`;
- `updateDeal` правильно мапит amount/commission/stage/status;
- закрытие сделки выставляет `closedAt`;
- `patchDealStatus` создает activity;
- `patchDealStage` создает activity;
- каждый rent action переводит в правильный stage/status;
- `schedule_showing` создает `DealShowing`;
- invalid rent action падает `ACTION_INVALID`;
- `completeDealTask` не дает закрыть чужую/не ту задачу;
- `updateDealShowing` принимает только `planned/completed/cancelled`;
- `exportDealsCsv` экранирует запятые и кавычки.

### Этап 3. `telegram.service.ts`

Приоритет высокий.

Тесты:

- `createLinkToken` удаляет старые unused tokens;
- `linkChatByToken` нормализует token uppercase;
- invalid token -> `TOKEN_INVALID`;
- used token -> `TOKEN_INVALID`;
- expired token -> `TOKEN_EXPIRED`;
- successful link делает transaction: userSettings upsert + token usedAt;
- `createLeadFromTelegram` требует linked chat;
- invalid phone -> `PHONE_INVALID`;
- lead creation создает client, deal и high priority task;
- `parseLeadTextFromTelegram` возвращает skipped при limit exceeded;
- `createParsedLeadFromTelegram` использует fallback phone;
- `listPendingShowingReminders` помечает reminders sent;
- notification helpers не падают без bot token.

### Этап 4. `auth.service.ts`

Приоритет высокий.

Тесты:

- register создает user и hash password;
- duplicate email -> `EMAIL_TAKEN`;
- login wrong email/password -> `INVALID_CREDENTIALS`;
- login success не возвращает password;
- forgot password не раскрывает существование email;
- forgot password удаляет старые reset tokens;
- reset expired/invalid token -> `INVALID_TOKEN`;
- reset success меняет password и удаляет token;
- changePassword wrong current -> `INVALID_CURRENT_PASSWORD`;
- Supabase branch returns mapped session.

### Этап 5. `clients.service.ts` и `properties.service.ts`

Приоритет средний/высокий.

Clients:

- pagination;
- search по name/phone/email;
- filter status;
- sorting;
- get/update/delete только по `userId`.

Properties:

- filters type/status/price/search;
- create with photos;
- update replaces photos;
- deletePhoto проверяет ownership property;
- import stub response shape.

### Этап 6. `analytics.service.ts`

Приоритет средний.

Тесты:

- `emptyAnalytics`;
- commission calculation;
- conversion;
- avgDays;
- monthly revenue chart;
- active/cold/thinking deals;
- funnel;
- Prisma ветка должна использовать `closedAt`, если поле есть.

### Этап 7. `avito.service.ts`

Приоритет высокий, если Avito в production.

Тесты:

- missing Supabase -> `SUPABASE_NOT_CONFIGURED`;
- missing Avito client id/secret;
- OAuth URL содержит state, redirect_uri, scope;
- callback rejects invalid state;
- callback deletes state after use;
- token fetch error mapping;
- `avitoFetch` refreshes token once on 401;
- import normalizes item fields;
- XML feed escapes unsafe symbols;
- publishProperty handles upload failure and writes failed status;
- incoming message creates/updates client/deal according to expected business rule.

### Этап 8. API tests

После разделения `app` и `server`.

Минимум:

- auth endpoints;
- clients CRUD;
- deals rent actions;
- Telegram bot secret;
- Avito public feed XML;
- admin access.

## 10. Что нужно поправить в архитектуре перед расширением тестов

### 10.1 Разделить app и server

Сейчас `app.ts` импортируется и сразу запускает сервер. Это мешает API-тестам.

Рекомендуемая структура:

```text
backend/src/app.ts       создает и экспортирует Express app
backend/src/server.ts    вызывает listen, scheduler, shutdown
```

`package.json`:

```json
{
  "dev": "ts-node src/server.ts",
  "start": "node dist/server.js"
}
```

### 10.2 Изолировать scheduler

`import './scheduler'` в `app.ts` запускает side effects при импорте. Для тестов лучше запускать scheduler только из `server.ts`.

### 10.3 Унифицировать data layer

Сейчас есть смешение:

- Prisma runtime;
- Supabase runtime;
- Supabase migrations;
- Prisma migrations.

Нужно принять решение:

1. Prisma/PostgreSQL как основной runtime, Avito/AI тоже мигрировать в Prisma.
2. Или явно оставить Supabase для Avito/AI/admin и описать это как отдельный subsystem.

Для тестов проще и надежнее вариант 1.

### 10.4 Стабилизировать error mapping

Services бросают строки в `Error.message`: `NOT_FOUND`, `PHONE_INVALID`, `TOKEN_EXPIRED`.

Нужно завести единый helper:

```ts
class AppError extends Error {
  constructor(public code: string, public status: number, message?: string) {}
}
```

Тогда controllers смогут стабильно возвращать HTTP-коды, а тесты не будут завязаны на разрозненные строки.

### 10.5 Вынести чистые функции

Для простого unit-тестирования стоит экспортировать или вынести в отдельные модули:

- rent stage map;
- CSV escaping;
- analytics calculations;
- Avito item normalization;
- XML escaping/building;
- Claude fallback parse/normalize;
- Telegram date parsing.

Сейчас часть логики находится внутри сервисов и тестируется только через тяжелые mocks.

## 11. Рекомендуемая структура тестов

```text
backend/test
├── helpers
│   ├── module-mock.ts
│   ├── fake-prisma.ts
│   ├── fake-supabase.ts
│   └── factories.ts
├── services
│   ├── ai-limits.service.test.ts
│   ├── auth.service.test.ts
│   ├── clients.service.test.ts
│   ├── deals.service.test.ts
│   ├── telegram.service.test.ts
│   ├── analytics.service.test.ts
│   └── avito.service.test.ts
├── routes
│   ├── auth.routes.test.ts
│   ├── clients.routes.test.ts
│   ├── deals.routes.test.ts
│   └── telegram.routes.test.ts
└── integration
    ├── prisma.clients.test.ts
    ├── prisma.deals.test.ts
    └── prisma.analytics.test.ts
```

Пока можно оставить все на `node:test`. Если API/component тесты станут тяжелее, можно позже перейти на Vitest, но сейчас это не обязательно.

## 12. Definition of Done для backend-фичи

Для любой новой backend-фичи:

- есть сервисный unit-тест на happy path;
- есть тест на ownership/user isolation;
- есть тест на главную ошибку/валидацию;
- если есть route, есть API-тест на HTTP status;
- если есть внешний API, `fetch` замокан и проверены URL/method/body;
- если есть миграция, есть integration-тест или ручная проверка seed сценария;
- `npm test --workspace backend` проходит;
- `npm run build --workspace backend` проходит.

## 13. Ближайшие практические задачи

1. Перенести текущий `backend/test/ai-limits.service.test.ts` в `backend/test/services/ai-limits.service.test.ts`.
2. Создать `backend/test/helpers/fake-supabase.ts` и переиспользовать его в Avito/clients/settings/analytics тестах.
3. Создать `backend/test/helpers/module-mock.ts`, чтобы не копировать `require.cache` руками.
4. Покрыть `deals.service.ts`, потому что это ядро CRM и там больше всего бизнес-логики.
5. Покрыть `telegram.service.ts`, потому что там много автоматизаций и внешних side effects.
6. Разделить `app.ts` и `server.ts`.
7. Добавить route-тесты для auth/clients/deals/telegram.
8. Решить вопрос Prisma vs Supabase для Avito и AI usage.
9. Обновить README, потому что он сейчас частично описывает старую архитектуру.
10. Добавить CI-команду: `npm test --workspace backend && npm run build --workspace backend && npm run build --workspace frontend`.

## 14. Главный вывод

Проект уже имеет рабочую модульную структуру: routes/controllers/services разделены, Prisma-модель покрывает основное CRM-ядро, frontend разложен по feature-модулям, Telegram-бот отделен процессом.

Главный архитектурный риск сейчас не в структуре папок, а в гибридном runtime: Prisma и Supabase одновременно. Для тестов это означает, что нужно явно фиксировать ветку выполнения каждого сервиса и мокировать зависимости на границе сервиса. Пока data layer не унифицирован, тесты должны особенно тщательно покрывать ownership, response shape и интеграционные side effects.
