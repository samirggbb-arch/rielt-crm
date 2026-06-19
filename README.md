# Comisio (RieltCRM)

Comisio — **AI-агент для риэлторов, а не просто CRM**. Поверх классической CRM (клиенты, объекты, сделки, задачи, показы, аналитика) работает AI-слой, который захватывает лиды и разбирает свободный текст/объекты из Telegram в подтверждаемые CRM-действия. Публичный бренд: Comisio / comisio.ru; внутреннее кодовое имя — RieltCRM.

> Этот README — гид по локальной разработке. Актуальная карта продукта, правила для агентов, инварианты AI-биллинга и текущее состояние staging/prod описаны в **[AGENTS.md](AGENTS.md)** (раздел «Current project state — 2026-06-19») и в `ai-workspace/architecture/comisio-current-project-map.md`. **Проверяйте live-состояние через `/health` перед операциями.** Telegram AI / property-flow блок — **PROD LIVE с 2026-06-19**: `main` = `dev` = `a42eb6e`; prod backend/frontend под Coolify, prod-бот (`Comisio_bot`, порт 3002) временно управляется вручную на EU VPS — **не нажимайте Deploy/Restart для Coolify bot-приложений** до `COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1`. staging-бот (`rielt_crm_bot`, 3001) отдельный.

Проект собран как единый workspace:

- `backend` - REST API на Express, TypeScript, Prisma и PostgreSQL (локально SQLite/libSQL).
- `frontend` - SPA на React, TypeScript, Vite, Tailwind CSS, Zustand и Recharts.
- `telegram-bot` - отдельный процесс Telegram-бота, который работает через backend API (отдельные токены/контейнеры для staging и prod).

## Возможности

- Регистрация и авторизация пользователей по JWT.
- Восстановление пароля через email-ссылку.
- CRUD по клиентам риэлтора.
- Поиск, фильтрация по статусу и пагинация клиентов.
- Дашборд с KPI, графиком выручки за 6 месяцев и воронкой.
- Изоляция данных по пользователю: пользователь видит только своих клиентов.

## Стек

### Backend

- Node.js
- TypeScript
- Express 5
- Prisma 7
- SQLite через `@prisma/adapter-libsql`
- JWT
- bcryptjs
- Nodemailer

### Frontend

- React 19
- TypeScript
- Vite
- React Router
- Zustand
- React Hook Form
- Zod
- Tailwind CSS
- Recharts
- Axios

## Структура проекта

```text
.
├── instructions
│   ├── README.md
│   ├── core/
│   ├── audit/
│   ├── integrations/
│   ├── deployment/
│   ├── product/
│   └── prompts/
├── backend
│   ├── prisma
│   │   ├── migrations
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── src
│   │   ├── controllers
│   │   ├── middleware
│   │   ├── routes
│   │   ├── services
│   │   ├── utils
│   │   └── app.ts
│   └── package.json
├── frontend
│   ├── src
│   │   ├── api
│   │   ├── components
│   │   ├── features
│   │   ├── router
│   │   ├── store
│   │   └── types
│   ├── vite.config.ts
│   └── package.json
└── README.md
```

## Инструкции

Проектные инструкции и рабочие документы вынесены в папку `instructions/`.

Основные файлы:

- `instructions/README.md`
- `instructions/core/AGENTS.md`
- `instructions/audit/AUDIT_REPORT.md`
- `instructions/integrations/AVITO_INTEGRATION.md`
- `instructions/deployment/DEPLOYMENT_REG_RU.md`
- `instructions/deployment/SUPABASE_SETUP.md`

## Быстрый запуск

Требования:

- Node.js 20+
- npm

Установите зависимости из корня:

```bash
npm install
```

Создайте env-файлы:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Для текущего кода backend использует SQLite-файл `backend/dev.db`. В `backend/.env` важно задать:

```env
PORT=5001
FRONTEND_URL=http://localhost:3000
JWT_SECRET=change_this_secret
```

Почему `5001`: в `frontend/vite.config.ts` прокси `/api` настроен на `http://localhost:5001`. Если хотите запускать backend на `5000`, поменяйте target в Vite-конфиге.

Запустите все приложение одной командой из корня:

```bash
npm run dev
```

Это поднимет:

- frontend dev server на `3000`
- backend API на `5001`

Приложение будет доступно по адресу:

```text
http://localhost:3000
```

API healthcheck:

```text
http://localhost:5001/api/health
```

## Демо-данные

В проекте есть seed-файл `backend/prisma/seed.ts`, который создает пользователя:

```text
demo@bieltcrm.ru / Demo1234
```

И добавляет 10 тестовых клиентов.

Скрипт seed пока не добавлен в `backend/package.json`. Его можно запустить вручную через `ts-node` из папки `backend`:

```bash
npx ts-node prisma/seed.ts
```

## Backend API

Базовый путь API:

```text
/api
```

Публичные маршруты:

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/health` | Проверка работы API |
| `POST` | `/api/auth/signup` | Регистрация |
| `POST` | `/api/auth/login` | Вход |
| `POST` | `/api/auth/forgot-password` | Запрос ссылки сброса пароля |
| `POST` | `/api/auth/reset-password` | Сброс пароля |

Защищенные маршруты требуют заголовок:

```text
Authorization: Bearer <token>
```

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/clients` | Список клиентов |
| `POST` | `/api/clients` | Создание клиента |
| `GET` | `/api/clients/:id` | Получение клиента |
| `PUT` | `/api/clients/:id` | Обновление клиента |
| `DELETE` | `/api/clients/:id` | Удаление клиента |
| `GET` | `/api/analytics` | KPI, график выручки и воронка |

Параметры списка клиентов:

| Параметр | Описание |
| --- | --- |
| `page` | Номер страницы, по умолчанию `1` |
| `limit` | Размер страницы, по умолчанию `20`, максимум `100` |
| `status` | `Hot`, `Warm`, `Cold` или `Closed` |
| `search` | Поиск по имени, телефону или email |

## Модель данных

Основные сущности:

- `User` - пользователь CRM.
- `Client` - клиент пользователя со статусом сделки и бюджетом.
- `PasswordResetToken` - одноразовый токен восстановления пароля.

Статусы клиента:

```text
Hot, Warm, Cold, Closed
```

## Команды

Корень:

| Команда | Назначение |
| --- | --- |
| `npm run dev` | Запустить frontend и backend вместе |
| `npm run dev:frontend` | Запустить только frontend |
| `npm run dev:backend` | Запустить только backend |
| `npm run build` | Собрать backend и frontend |
| `npm run start` | Запустить backend в production-режиме |
| `npm run dev:telegram` | Запустить Telegram-бота |

Backend:

| Команда | Назначение |
| --- | --- |
| `npm run dev` | Запуск API в dev-режиме через nodemon и ts-node |
| `npm run build` | Сборка TypeScript в `dist` |
| `npm run start` | Запуск собранного API |
| `npm run db:migrate` | Применить Prisma migration dev |
| `npm run db:generate` | Сгенерировать Prisma Client |
| `npm run db:studio` | Открыть Prisma Studio |

Frontend:

| Команда | Назначение |
| --- | --- |
| `npm run dev` | Запуск Vite dev server |
| `npm run build` | TypeScript build и Vite production build |
| `npm run lint` | ESLint |
| `npm run preview` | Предпросмотр production build |

## Env-переменные

Backend:

| Переменная | Назначение |
| --- | --- |
| `PORT` | Порт API |
| `FRONTEND_URL` | URL frontend для CORS и ссылок сброса пароля |
| `JWT_SECRET` | Секрет подписи JWT |
| `DATABASE_URL` | Используется Prisma CLI в `prisma.config.ts` |
| `SMTP_HOST` | SMTP host |
| `SMTP_PORT` | SMTP port |
| `SMTP_USER` | SMTP user |
| `SMTP_PASS` | SMTP password |
| `SMTP_FROM` | Email отправителя |
| `TELEGRAM_BOT_SECRET` | Общий секрет backend и Telegram-бота для bot API |
| `TELEGRAM_BOT_USERNAME` | Username бота без `@`, нужен для ссылки в интерфейсе |

Frontend:

| Переменная | Назначение |
| --- | --- |
| `VITE_API_URL` | Сейчас в axios не используется, потому что API client ходит на относительный `/api` через Vite proxy |

Telegram bot:

| Переменная | Назначение |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Токен из BotFather |
| `TELEGRAM_BOT_SECRET` | Такой же секрет, как в `backend/.env` |
| `CRM_API_URL` | Backend API, локально `http://127.0.0.1:5001/api` |

## Telegram-интеграция

1. Создайте бота через BotFather и получите `TELEGRAM_BOT_TOKEN`.
2. В `backend/.env` добавьте `TELEGRAM_BOT_SECRET` и `TELEGRAM_BOT_USERNAME`.
3. В `telegram-bot/.env` добавьте `TELEGRAM_BOT_TOKEN`, тот же `TELEGRAM_BOT_SECRET` и `CRM_API_URL`.
4. Запустите CRM: `npm run dev`.
5. Запустите бота отдельным процессом: `npm run dev:telegram`.
6. В CRM откройте `Интеграции -> Telegram-бот`, создайте код и отправьте боту `/start RIELT-XXXXXX`.

Команды бота: `/lead`, `/today`, `/cancel`.

## Известные технические замечания

- `backend/.env.example` содержит PostgreSQL URL, но фактическая Prisma-схема настроена на `sqlite`, а runtime-клиент подключается к `backend/dev.db` через libSQL adapter.
- Backend по умолчанию стартует на `5000`, но frontend proxy указывает на `5001`. Для запуска без правок задайте `PORT=5001` в `backend/.env`.
- В `frontend/.env.example` указан `VITE_API_URL`, но `frontend/src/api/axios.ts` использует `baseURL: '/api'`.
- В репозитории присутствуют собранные папки `backend/dist` и `frontend/dist`; обычно их не коммитят, если нет отдельной причины.
