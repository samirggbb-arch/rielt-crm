# Снимок архитектуры — RieltCRM / Comisio

**Создан:** 2026-05-21  
**Обновлять:** при изменении стека, деплоя, структуры сервисов  
**Аудитория:** AI-агенты (Claude Code, GPT), новые разработчики

---

## Как пользоваться этим файлом

Перед началом любой серьёзной задачи Claude Code должен прочитать:

1. `AGENTS.md` — правила агентов
2. `ai-workspace/agent-training/current-architecture-snapshot.md` — этот файл
3. `ai-workspace/decisions/architecture-decisions.md` — принятые решения (ADR)
4. Нужный task-файл из `/tasks/` или `ai-workspace/tasks-drafts/`

Этот файл отвечает на вопросы: **где что лежит, как собирается, как деплоится, что нельзя трогать.**

---

## 1. Обзор продукта

| Параметр | Значение |
|---|---|
| Техническое название | RieltCRM |
| Публичный бренд (планируемый) | Comisio / comisio.ru |
| Основной MVP | CRM для аренды недвижимости (rental CRM) |
| Вторичные направления | Продажи, коммерческая недвижимость |
| Целевой пользователь | Риэлтор, агент по аренде жилья |

**Что значит «rental CRM первичен»:**  
Воронка аренды (`inquiry → viewing → thinking → documents → contract → move_in`) реализована
полностью. Продажи присутствуют в схеме, но без специализированного UI. Новые функции
должны улучшать rental flow в первую очередь.

**Ребрендинг:**  
Код, переменные, имена пакетов, папки — всё остаётся как `RieltCRM` до явного task-файла
по ребрендингу. Только UI-строки и Telegram-сообщения могут меняться точечно.
Детали: `ai-workspace/decisions/architecture-decisions.md` (ADR-006).

---

## 2. Структура рабочего пространства

```
rielt_crm_mvp/
├── backend/            Node.js + Express + Prisma. REST API и вся бизнес-логика.
├── frontend/           React SPA. Собирается Vite, раздаётся бэкендом как статика.
├── telegram-bot/       Отдельный Node.js процесс. Тонкий клиент поверх backend API.
├── supabase/           Legacy SQL-миграции. Только чтение и история.
├── instructions/       Инструкции агентов и audit-отчёты.
├── tasks/              Готовые task-файлы для Claude Code.
├── ai-workspace/       Документация, бэклог, промпты, решения. Не runtime.
├── designs/            Скриншоты и дизайн-референсы.
├── Dockerfile          Трёхэтапная сборка (frontend + backend → prod image).
├── docker-compose.yml  Локальный запуск: app + postgres.
├── package.json        Корневой npm workspace (frontend + backend + telegram-bot).
└── package-lock.json   Корневой lockfile. Должен коммититься вместе с package.json.
```

---

## 3. Backend — снимок

### Стек

| Компонент | Версия / Пакет |
|---|---|
| Runtime | Node.js 20 |
| Язык | TypeScript ~6.0 |
| Фреймворк | Express 5 |
| ORM | Prisma ^5.22 |
| База данных | PostgreSQL 16 |
| Аутентификация | JWT (bcryptjs) в httpOnly cookie |
| Логирование | Winston |
| Валидация | Zod ^4 |
| Email | Nodemailer |
| Планировщик | node-cron ^4 |
| Авторизация Supabase (fallback) | @supabase/supabase-js |

### Структура `backend/src/`

```
backend/src/
├── app.ts              Точка входа. Express-приложение, middleware, routes.
├── scheduler.ts        Cron-jobs (showing reminders, no-contact, matching).
├── config/
│   └── env.ts          Валидация обязательных env в production.
├── controllers/        HTTP-обработчики. Тонкие — только req/res/userId → сервис.
├── middleware/
│   └── auth.middleware.ts  JWT/cookie валидация → req.userId, req.userEmail.
├── routes/             Маршруты. Каждый файл — один ресурс.
├── services/           Бизнес-логика. Здесь живут Prisma + Supabase ветки.
├── types/              Общие TypeScript типы.
├── utils/
│   ├── prisma.ts       Singleton Prisma Client.
│   ├── supabase.ts     Supabase Admin клиент (legacy).
│   ├── ownership.ts    Хелперы assertClientOwned/assertPropertyOwned/assertDealOwned.
│   ├── jwt.ts          verifyToken / signToken.
│   ├── logger.ts       Winston logger.
│   └── email.ts        Nodemailer.
└── validators/         Zod-схемы входных данных.
```

### Маршруты API (зарегистрированы в app.ts)

| Путь | Описание |
|---|---|
| `GET /api/health` | Healthcheck. Публичный. |
| `POST /api/auth/*` | Вход, регистрация, сброс пароля. |
| `GET/POST/PUT/DELETE /api/clients/*` | CRUD клиентов. Требует auth. |
| `GET/POST/PUT/DELETE /api/deals/*` | CRUD сделок + подресурсы (tasks, showings). |
| `GET/POST/PUT/DELETE /api/properties/*` | CRUD объектов. |
| `GET /api/analytics` | Аналитика. Только Prisma или Supabase (по конфигу). |
| `GET/POST/PUT/DELETE /api/settings/*` | Профиль, уведомления, команда, API-ключи. |
| `GET/POST/DELETE /api/telegram/*` | Статус подключения, link-token, webhook. |
| `GET/POST/DELETE /api/avito/*` | Avito OAuth, импорт, публикации, фид. |
| `GET/POST/DELETE /api/tasks/*` | Standalone задачи (не привязанные к сделке). |
| `GET/POST /api/admin/*` | Админ-панель. Проверяет ADMIN_EMAILS. |

### Порядок middleware в `app.ts` (критично!)

```
1. app.set('trust proxy', 1)    ← обязателен для Coolify/Nginx
2. helmet()                     ← CSP, security headers
3. cors()                       ← allowedOrigins + credentials
4. cookieParser()               ← ДОЛЖЕН быть до telegram routes
5. express.json({ limit: 2mb }) ← ДОЛЖЕН быть до telegram routes
6. app.use('/api/telegram', ...)← ДО rate limiter (webhook от Telegram)
7. rateLimit (300/15min)        ← глобальный
8. authLimiter (5/15min)        ← /api/auth/login, /api/auth/signup
9. uploadLimiter (20/15min)     ← /api/settings/profile
10. остальные routes
```

**Критическая ловушка:** если cookieParser или cors окажутся после `/api/telegram` —
все аутентифицированные telegram-запросы вернут 401. Это уже происходило.

### Scheduler (cron-jobs)

Запускаются при старте сервера через `import './scheduler'` в `app.ts`.

| Расписание | Задача |
|---|---|
| `0 * * * *` (каждый час) | Напоминания о показах на завтра (`reminderSent = false`) |
| `0 10 * * *` (ежедневно 10:00) | Уведомления о горячих клиентах без контакта 3+ дней |
| `0 9 * * *` (ежедневно 09:00) | Matching новых объектов с клиентами (бюджет ±30%) |

### Ключевые зоны риска бэкенда

- **Hybrid data layer:** сервисы имеют Prisma-ветку и Supabase-ветку. При изменении функции
  с fallback — нужно обновить обе ветки.
- **ownership.ts:** все запросы к БД должны фильтроваться по `userId`. Помощники
  `assertClientOwned`, `assertPropertyOwned`, `assertDealOwned` — использовать.
- **Prisma migrate:** только `prisma migrate dev --name ...`, никогда `prisma db push`.
- **Scheduler side effects:** cron-jobs запускаются автоматически. Изменения в `scheduler.ts`
  вступают в силу при перезапуске — тестировать осторожно.

---

## 4. Frontend — снимок

### Стек

| Компонент | Версия / Пакет |
|---|---|
| Фреймворк | React 19 |
| Язык | TypeScript ~6.0 |
| Сборщик | Vite 8 |
| Роутер | React Router DOM 6 |
| Состояние | Zustand 5 |
| HTTP | Axios 1 |
| Формы | React Hook Form 7 + Zod 4 |
| Стилизация | Tailwind CSS 3 |
| Графики | Recharts 3 |
| i18n | i18next / react-i18next |

### Страницы (features)

```
frontend/src/features/
├── admin/          Админ-панель (только ADMIN_EMAILS)
├── auth/           Вход, регистрация, сброс пароля
├── calendar/       Показы и встречи
├── clients/        Список, карточка, создание клиента
├── dashboard/      KPI, воронка, последние активности
├── deals/          Kanban, карточка сделки, задачи, показы
├── integrations/   Telegram + Avito подключение
├── landing/        Публичная страница (не требует auth)
├── properties/     Список и карточка объекта
├── settings/       Профиль, безопасность, уведомления, команда, API
└── tasks/          Standalone задачи
```

### API layer

```
frontend/src/api/
├── axios.ts        Singleton axios. Глобальный 401-interceptor → logout + redirect.
│                   ИСКЛЮЧЕНИЕ: /telegram/connection и /avito/account не редиректят.
├── auth.ts         /api/auth/*
├── clients.ts      /api/clients/*
├── deals.ts        /api/deals/*
├── properties.ts   /api/properties/*
├── settings.ts     /api/settings/*
├── telegram.ts     /api/telegram/*
├── avito.ts        /api/avito/*
├── tasks.ts        /api/tasks/*
├── analytics.ts    /api/analytics
└── admin.ts        /api/admin/*
```

### State management

- **Zustand** — хранит `user`, `initialized`. Персистируется в `sessionStorage`.
- `App.tsx` вызывает `setInitialized(true)` в useEffect — без проверки сервера.
  Это означает: если JWT-кука истекла, `user` есть в сторе, но API вернёт 401.

### Зоны риска фронтенда

- **Глобальный 401-interceptor** в `axios.ts` вызывает `logout()` + `window.location.href`
  на любой 401 кроме status-check URLs. Если добавить новый endpoint без auth — проверь
  не попадает ли он в interceptor.
- **VITE_API_URL** подставляется в `index.html` через `docker-entrypoint.sh` при старте
  контейнера (runtime injection, не buildtime). Переменная `%%VITE_API_URL%%` должна быть
  в шаблоне `index.html`.
- **TypeScript build vs noEmit:** `npm run build` использует `tsc -b` (строже).
  `npx tsc --noEmit` может пройти там где `tsc -b` упадёт. Всегда запускать именно build.

---

## 5. Telegram-bot — снимок

### Архитектура

```
telegram-bot/
├── package.json    { "name": "rieltcrm-telegram-bot", scripts: { dev, start } }
└── src/
    └── bot.js      Long polling или webhook-клиент. CommonJS.
```

### Ключевые правила (ADR-003)

- Бот — **тонкий клиент**. Не имеет прямого доступа к БД.
- Весь CRM-функционал — через `backend` API (`/api/telegram/bot/*` endpoints).
- Все bot-to-backend запросы используют `x-telegram-bot-secret` header.
- **Webhook-обработчик живёт в бэкенде:** `telegram.service.ts → handleBotWebhook`.
- Команды бота: `/start`, `/mydeals`, `/stats`, `/add_client`, `/help`.

### Зоны риска бота

- **In-memory state:** состояние диалога (если многошаговые команды) — только в памяти.
  При перезапуске бота — теряется.
- **Scheduler side effects:** cron-уведомления (`showingReminderNotification` и т.д.)
  отправляются из бэкенда, не из бота. Бот только принимает команды.
- **Telegram bot token:** `TELEGRAM_BOT_TOKEN` — в env бэкенда. Бот (если polling)
  может иметь свой `.env`. Убедись что не дублируются секреты.
- **telegram-bot/ не деплоится через Dockerfile** — он не включён в production image.
  Уточнить: деплоится ли отдельно или не деплоится вовсе.

---

## 6. База данных и data layer

### Основная БД

- **PostgreSQL 16** (в docker-compose: image `postgres:16-alpine`)
- Управляется через **Prisma ORM**
- Миграции: `backend/prisma/migrations/` (5+ миграций, последняя `20260521_add_telegram_prisma_fields`)
- Схема: `backend/prisma/schema.prisma`

### Prisma vs Supabase (ADR-001)

| Слой | Роль |
|---|---|
| Prisma + PostgreSQL | **Основной runtime** для всех новых функций |
| Supabase | Legacy/fallback для старых модулей + хранилище Avito-данных |

**Модули с двумя ветками (hybrid):**
- `clients.service.ts` — оба пути
- `deals.service.ts` — в основном Prisma, но Supabase в analytics fallback
- `analytics.service.ts` — оба пути
- `settings.service.ts` — оба пути
- `avito.service.ts` — только Supabase (avito_accounts, avito_publications и т.д.)

**Правило:** при изменении функции с Supabase-fallback — обновить **обе ветки**. Новые
функции — только Prisma. Не добавлять новые Supabase-таблицы без ADR.

### Команды Prisma

```bash
# Создать миграцию (ТОЛЬКО эта команда)
npx prisma migrate dev --name название-изменения

# Применить в production (запускается автоматически в Dockerfile CMD)
npx prisma migrate deploy

# Сгенерировать Prisma Client после изменения schema
npx prisma generate

# ЗАПРЕЩЕНО: меняет схему без миграции
# prisma db push
```

---

## 7. Docker и деплой через Coolify

### Трёхэтапный Dockerfile

```
Stage 1: frontend-builder (node:20-alpine)
  ├── COPY package.json, package-lock.json (корневые)
  ├── COPY frontend/package.json, backend/package.json, telegram-bot/package.json
  ├── RUN npm ci --ignore-scripts       ← корневой lockfile, все workspaces
  ├── COPY frontend/
  ├── ARG VITE_API_URL=/api             ← runtime injection, не значение
  └── RUN npm run build --workspace=frontend  → /app/frontend/dist/

Stage 2: backend-builder (node:20-alpine)
  ├── COPY backend/package*.json
  ├── RUN npm install                   ← только backend deps
  ├── COPY backend/
  ├── RUN npx prisma generate           ← генерирует Prisma Client
  └── RUN npm run build                 → /app/backend/dist/

Stage 3: production (node:20-slim)
  ├── apt-get: openssl, curl, sed       ← нужны для Prisma + entrypoint
  ├── COPY dist, node_modules, prisma
  ├── COPY docker-entrypoint.sh        ← патчит index.html runtime env
  ├── EXPOSE 5001
  ├── HEALTHCHECK: GET /api/health
  └── CMD: prisma migrate deploy && node backend/dist/app.js
```

### docker-compose.yml (локально)

| Сервис | Image | Port |
|---|---|---|
| `app` | build . | 5001:5001 |
| `postgres` | postgres:16-alpine | internal |

### Runtime env injection

`docker-entrypoint.sh` патчит `index.html` перед запуском сервера:

```sh
sed -i "s|%%VITE_API_URL%%|${VITE_API_URL:-/api}|g" /app/frontend/dist/index.html
```

Это позволяет менять API URL без пересборки image.

### Coolify (staging/production)

- Staging: `https://staging.evometr.ru` (НЕ `test.evometr.ru`)
- Production: `https://comisio.ru` (live)
- Деплой: push в нужную ветку → Coolify автоматически пересобирает и деплоит
- Ветки:
  - `dev` → staging (`staging.evometr.ru`)
  - `main` → production (`comisio.ru`)
- GitHub workflows: `.github/workflows/deploy.yml`, `.github/workflows/quality.yml`

### Зоны риска деплоя

| Риск | Описание |
|---|---|
| **package-lock mismatch** | `backend/package.json` изменился, но корневой `package-lock.json` не закоммичен → `npm ci` падает с exit code 1 в Stage 1 |
| **tsc -b vs tsc --noEmit** | `--noEmit` может пройти, `tsc -b` упасть в Stage 2. Всегда запускать `npm run build` |
| **trust proxy** | `app.set('trust proxy', 1)` обязателен. Без него Coolify/Nginx X-Forwarded-For вызывает ValidationError в rate limiter |
| **Prisma в production** | `prisma migrate deploy` запускается в CMD. Если миграция некорректна — контейнер не стартует |
| **openssl в prod image** | `node:20-slim` требует ручной установки openssl для Prisma. Уже добавлен в Dockerfile |
| **scheduler при старте** | Cron-jobs регистрируются при `import './scheduler'`. Если scheduler.ts содержит ошибку — приложение упадёт |

---

## 8. Переменные окружения (только имена, без значений)

### Обязательные в production

```
JWT_SECRET          Минимум 32 символа. Проверяется в config/env.ts.
DATABASE_URL        postgresql://user:pass@host:port/db
TELEGRAM_BOT_SECRET Секрет для валидации webhook и bot-to-backend запросов
```

### Группы переменных

**Приложение:**
```
NODE_ENV            development | production | test
HOST                0.0.0.0 в production
PORT                5001
FRONTEND_URL        Используется для CORS и email-ссылок
PUBLIC_API_BASE_URL Используется в Avito OAuth callback
```

**База данных:**
```
DATABASE_URL
POSTGRES_PASSWORD   Для docker-compose postgres сервиса
```

**Telegram:**
```
TELEGRAM_BOT_TOKEN       Токен бота от @BotFather (нужен для отправки сообщений)
TELEGRAM_BOT_SECRET      Секрет для /bot/* endpoints и webhook
TELEGRAM_BOT_USERNAME    Имя бота (без @) для ссылок в UI
```

**Avito:**
```
AVITO_CLIENT_ID
AVITO_CLIENT_SECRET
AVITO_WEBHOOK_SECRET
```

**AI / Claude:**
```
ANTHROPIC_API_KEY
CLAUDE_PARSING_MODEL    Например: claude-haiku-4-5
```

**Email / SMTP:**
```
SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
```

**Администрирование:**
```
ADMIN_EMAILS            Список email через запятую для доступа к /admin
```

**Supabase (legacy, необязательны если Prisma):**
```
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
USE_SUPABASE_AUTH       true = валидация через Supabase, false/не задан = JWT
```

**Отладка:**
```
LOG_LEVEL       error | warn | info | debug
AUTH_DEBUG      true = подробные логи auth middleware
```

---

## 9. Интеграции

### Avito

- **Тип:** REST API + OAuth 2.0
- **Цель:** импорт объявлений, публикация объектов, получение статистики, фид XML
- **Токены:** хранятся в Supabase (`avito_accounts` таблица), не в Prisma
- **OAuth callback:** `GET /api/avito/oauth/callback` — публичный endpoint
- **Фид:** `GET /api/avito/feed/:token.xml` — публичный, защищён только токеном
- **Webhook:** `POST /api/avito/incoming-message` — защищён `AVITO_WEBHOOK_SECRET`
- **Риск:** feedToken возвращается в `getAccountStatus` — см. ADR-002

### Telegram Bot API

- **Тип:** Webhook (production) / Long polling (telegram-bot процесс)
- **Webhook endpoint:** `POST /api/telegram/webhook`
- **Аутентификация:** `X-Telegram-Bot-Api-Secret-Token` header
- **Bot-to-backend:** `x-telegram-bot-secret` header на `/api/telegram/bot/*`
- **Уведомления:** отправляются из `telegram.service.ts` через `fetch` к Bot API

### Claude API (Anthropic)

- **Тип:** REST API
- **Цель:** AI-парсинг текста лида из Telegram в структурированные поля
- **Сервис:** `backend/src/services/claude.service.ts`
- **Лимиты:** `backend/src/services/ai-limits.service.ts`
- **Ключ:** `ANTHROPIC_API_KEY`

### Email / SMTP

- **Пакет:** Nodemailer
- **Цель:** письма для сброса пароля
- **Сервис:** `backend/src/utils/email.ts`

### Будущие интеграции

| Интеграция | Статус | Примечание |
|---|---|---|
| Cian | Planned | Требует design-only задачу до реализации (BL-010) |
| WhatsApp | Idea | Нет активного планирования |

---

## 10. Security-чувствительные области

| Область | Файл | Риск при неаккуратном изменении |
|---|---|---|
| Auth middleware | `middleware/auth.middleware.ts` | Все 401 или открытые routes |
| JWT / Cookie | `utils/jwt.ts`, `app.ts` | Утечка токенов, сломанный auth |
| Admin доступ | `services/admin.service.ts`, `controllers/admin.controller.ts` | Утечка данных всех пользователей |
| Avito OAuth | `services/avito.service.ts` | Компромис токенов других пользователей |
| Avito feedToken | `services/avito.service.ts` `getAccountStatus` | Публичный доступ к объектам |
| Telegram bot secret | `telegram.controller.ts` `hasBotAccess` | Открытые bot endpoints |
| userId isolation | `utils/ownership.ts`, все сервисы | IDOR — доступ к чужим данным |
| Env / secrets | `backend/.env` | Компромис credentials |
| Публичные endpoints | `avito.routes.ts` (feed, callback, webhook) | Намеренно публичные, не менять |
| Prisma/Supabase isolation | Все сервисы с обеими ветками | Данные одного пользователя в запросе другого |

---

## 11. Команды

### Локальная разработка

```bash
# Dev-режим (frontend + backend параллельно)
npm run dev                          # из корня

# Только backend
npm run dev:backend

# Только frontend  
npm run dev:frontend
```

### Проверка перед коммитом

```bash
# Состояние репозитория
git status --short
git diff --stat HEAD

# Сборка backend (TypeScript tsc -b — строже чем --noEmit)
npm run build --workspace backend

# Сборка frontend (tsc -b && vite build)
npm run build --workspace frontend

# Тесты backend
npm test --workspace backend

# TypeScript без сборки (быстро, но не заменяет build)
cd backend && npx tsc --noEmit
```

### База данных

```bash
# Создать новую миграцию
cd backend && npx prisma migrate dev --name название

# Открыть Prisma Studio
cd backend && npx prisma studio

# ЗАПРЕЩЕНО в production и staging
# npx prisma db push
```

### Docker локально

```bash
# Сборка и запуск
docker-compose up --build

# Только пересборка
docker-compose build

# Проверка healthcheck
curl http://localhost:5001/api/health
```

> ⚠️ Команды помечены как проверенные на основе реальных файлов проекта.
> `git` и `npm` команды — стандартные, подтверждения не требуют.

---

## 12. Что агент не должен трогать без явного разрешения

### Никогда без task-файла с явным Allowed

| Файл / область | Причина |
|---|---|
| `backend/prisma/schema.prisma` | Требует миграции, может сломать production БД |
| `supabase/migrations/` | Legacy. Изменение может сломать Supabase-ветку |
| `backend/package.json` | Изменение зависимостей требует пересинхронизации lockfile |
| `package.json` (корень) | Workspace конфигурация |
| `package-lock.json` (корень) | Должен коммититься вместе с package.json |
| `backend/.env` | Credentials и secrets |
| `Dockerfile` | Влияет на prod image и деплой |
| `docker-compose.yml` | Влияет на локальный dev и Coolify конфигурацию |
| `.github/workflows/` | CI/CD pipeline |

### Никогда без явного понимания последствий

| Действие | Риск |
|---|---|
| Менять порядок middleware в `app.ts` | Сломать auth, CORS или rate limiting |
| Трогать `auth.middleware.ts` | Открыть или сломать всю авторизацию |
| Менять `scheduler.ts` | Side effects при старте; cron запускается сразу |
| Менять Avito OAuth flow | Компромис токенов, потеря Avito-аккаунтов |
| Менять `hasBotAccess` в telegram.controller | Открыть bot endpoints без секрета |
| `git add .` или `git add -A` | Добавит `.env` и случайные файлы |
| `git push origin main` | Деплой в production |
| `git reset --hard` | Потеря несохранённой работы |
| `prisma db push` | Изменит схему без миграции |

---

## 13. Открытые вопросы

Эти детали **не подтверждены** или **требуют уточнения**. Не принимай решения на их
основе без проверки.

| # | Вопрос | Где уточнять |
|---|---|---|
| 1 | Точная конфигурация Coolify сервисов (сколько сервисов, как называются) | Coolify dashboard |
| 2 | ~~Production домен~~ — **подтверждено: `comisio.ru`** (live; deploy с ветки `main`). | — |
| 3 | ~~Деплоится ли `telegram-bot/` отдельно?~~ — **подтверждено: да**, отдельным рантаймом на **EU VPS** (staging `comisio-telegram-bot-staging`:3001, prod `comisio-telegram-bot-prod`:3002); RU VPS держит только backend/web/db. | — |
| 4 | Полный список env-переменных в Coolify staging vs production (они могут отличаться) | Coolify secrets |
| 5 | Стратегия ребрендинга: когда начинать менять UI-строки? | ADR-006, BL-001 |
| 6 | Путь миграции с Supabase на Prisma: есть ли план, есть ли дедлайн? | ADR-001 |
| 7 | `USE_SUPABASE_AUTH`: включён ли в staging/production? | backend/.env на сервере |
| 8 | GitHub Actions quality.yml и deploy.yml: что именно проверяют и деплоят? | `.github/workflows/` |
| 9 | `frontend/docker-entrypoint.sh`: переменная `%%VITE_API_URL%%` — как попадает в index.html при сборке? | Проверить vite.config.ts или index.html |
