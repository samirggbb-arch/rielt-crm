# Чек-лист перед слиянием dev → main

**Версия:** 1.0  
**Обновлён:** 2026-05-21  
**Назначение:** Повторяемый ручной процесс, обязательный до `git push origin main`.  
**Применять при:** любом PR из `dev` в `main`, независимо от размера изменений.

> Этот файл — живой документ. После каждого инцидента — добавь пункт.

---

## Правило одной строки

**Ни один коммит не попадает в `main` без прохождения всех 5 блоков.**

---

## Блок 1 — Git состояние

### Команды

```bash
# Что изменено относительно main
git diff --stat main...dev

# Полный список файлов (без содержимого)
git diff --name-only main...dev

# Нет ли нечаянно включённых файлов
git status --short
```

### Что проверять

| Файл / паттерн | Допустимо в main? | Действие при нарушении |
|---|---|---|
| `backend/.env` | **Никогда** | Убрать из коммита, добавить в .gitignore |
| `frontend/.env.local` | **Никогда** | То же |
| `*.pem`, `*.key`, `*.p12` | **Никогда** | Удалить, сменить ключ |
| `backend/.env.example` | Да (без реальных значений) | Проверить, что все values — заглушки |
| `frontend/.env.production` | Да (только `VITE_*` публичные) | Не должно содержать секретов |
| `package-lock.json` (корень) | Да | Обязан идти вместе с `backend/package.json` |
| `backend/prisma/migrations/` | Да | Обязана идти вместе с `schema.prisma` |
| `ai-workspace/` | Да | Только документация, не runtime код |

### Стоп-сигналы

- В диффе есть изменение `.env` — **стоп**.
- `package.json` изменён, а `package-lock.json` — нет — **стоп**.
- `schema.prisma` изменён, а в `migrations/` нет новой папки — **стоп**.

---

## Блок 2 — Сборка

### Команды (запускать в корне репозитория)

```bash
# 1. Backend TypeScript build (tsc -b, не --noEmit)
npm run build --workspace backend

# 2. Frontend Vite build
npm run build --workspace frontend

# 3. Lockfile синхронизирован
npm ci

# 4. Линтер frontend (должен быть 0 errors перед main)
npm run lint --workspace frontend
```

### Почему `tsc -b`, а не `tsc --noEmit`

`tsc --noEmit` и `tsc -b` дают разные результаты при composite-проектах и project references.  
Несколько раз `--noEmit` проходил, а Docker build (`tsc -b`) падал с ошибками типов.  
**Всегда запускать именно `npm run build`, которое использует `tsc -b`.**

### Ожидаемые результаты

| Команда | Допустимый результат |
|---|---|
| `npm run build --workspace backend` | exit 0, папка `backend/dist/` создана |
| `npm run build --workspace frontend` | exit 0, папка `frontend/dist/` создана |
| `npm ci` | exit 0, без `npm warn` о lockfile |
| `npm run lint --workspace frontend` | 0 errors (warnings — допустимо, не блокируют) |

---

## Блок 3 — Тесты

> В текущем MVP выделенных тестов нет (`npm test` не настроен).  
> Этот блок — шаблон для будущего покрытия.

```bash
# Когда тесты появятся:
npm test --workspace backend

# Ожидание: все тесты зелёные, 0 failures
```

### Ручная smoke-проверка (пока нет автотестов)

До деплоя выполни вручную в dev-окружении:

- [ ] Логин работает, JWT-cookie выставляется
- [ ] Список клиентов возвращает только своих
- [ ] Создание сделки — clientId и propertyId принадлежат текущему пользователю
- [ ] Telegram webhook: `POST /api/telegram/webhook` без секрета → 401 (не 200)
- [ ] Avito `/api/avito/account` без авторизации → 401 (не 200, не 500)
- [ ] `GET /api/admin/*` от обычного пользователя → 403

---

## Блок 4 — Security review

Этот блок — ручной. Проходи по каждому пункту, смотри на диф: `git diff main...dev`.

### 4.1 Аутентификация и JWT

- [ ] `JWT_SECRET` — нет фоллбэка `|| 'change_me'` в `jwt.ts`
- [ ] `cookieParser()` зарегистрирован **до** любых routes в `app.ts`
- [ ] `app.set('trust proxy', 1)` — первая строка после `express()`
- [ ] `httpOnly: true` сохранено в cookie options при `res.cookie()`
- [ ] `authMiddleware` добавлен на все новые routes (кроме намеренно публичных)
- [ ] Намеренно публичные routes задокументированы комментарием почему

### 4.2 Изоляция данных по userId (IDOR)

> История: аудит 2026-05-21 нашёл, что `createDeal` / `updateDeal` не проверяли,
> принадлежит ли `clientId` / `propertyId` текущему `userId`.

- [ ] Каждый Prisma-запрос на **чтение** включает `where: { ..., userId }` или проверку через `include`
- [ ] Каждый Prisma-запрос на **запись** (update/delete) включает `where: { id, userId }`
- [ ] `createDeal` / `updateDeal`: `clientId` и `propertyId` проверены через `findFirst({ id, userId })` перед записью
- [ ] Нет `findUnique({ id })` без последующей проверки `record.userId === req.userId`
- [ ] Новые сервисы следуют паттерну из `resolveOwnedClientId` / `resolveOwnedPropertyId`

### 4.3 Утечка токенов и секретов

> История: ADR-002 зафиксировал случай, когда `feedToken` (Avito OAuth) возвращался фронтенду.

- [ ] `feedToken` / `access_token` / `refresh_token` **не** возвращаются в API-ответах фронтенду
- [ ] `apiKeys` (полные значения) **не** включены в `include` Prisma-запросов, возвращаемых через controller
- [ ] `telegramChatId` / `telegramLinkToken` — не возвращаются в endpoints, которые видит клиент
- [ ] В логах нет `console.log` с секретами или токенами
- [ ] `.env.example` содержит только заглушки, нет реальных значений

### 4.4 Публичные endpoints

- [ ] `POST /api/auth/login` и `/api/auth/signup` — публичные, это нормально
- [ ] `POST /api/telegram/webhook` — открыт для Telegram, но **только** с проверкой `TELEGRAM_BOT_SECRET`
- [ ] Если `TELEGRAM_BOT_SECRET` не задан — webhook возвращает 503, не 200
- [ ] `GET /api/avito/account` — проверяет `authMiddleware` (не должен возвращать данные без JWT)
- [ ] Нет других routes зарегистрированных без `authMiddleware` случайно

### 4.5 Prisma / Supabase симметрия

> История: ADR-001 — Prisma основной data layer, Supabase — legacy/fallback.
> Несколько раз Prisma-ветку обновляли, забывая Supabase-ветку.

- [ ] Если есть `if (useSupabase) { ... } else { ... }` — обе ветки обновлены
- [ ] Новые функции в `telegram.service.ts` не используют Supabase напрямую
- [ ] `prisma.$disconnect()` не вызывается в середине request-handler

### 4.6 Telegram bot

- [ ] `hasBotAccess` или `findSettingsByChatId` проверяется перед любым bot-действием
- [ ] `TELEGRAM_BOT_SECRET` проверка не пропущена (не только `if (secret && ...)`)
- [ ] Bot не имеет прямого доступа к БД — только через `/api/telegram/*` endpoints

### 4.7 npm зависимости

- [ ] Новые пакеты в `package.json` — объяснена причина
- [ ] `npm audit --omit=dev` — 0 known vulnerabilities
- [ ] Нет пакетов с подозрительными именами (typosquatting: `expres`, `lodsh`, etc.)

### 4.8 Migrations

- [ ] `schema.prisma` изменён → в `migrations/` есть новая папка с этим коммитом
- [ ] `package-lock.json` в корне обновлён вместе с любым `package.json`
- [ ] SQL файл миграции прочитан вручную (`cat backend/prisma/migrations/<timestamp>/migration.sql`)
- [ ] SQL **не содержит** ни одного из следующих выражений на существующих таблицах:
  - `DROP TABLE`
  - `DROP COLUMN`
  - `TRUNCATE`
  - `DROP TYPE` / пересоздание enum с потерей данных
  - `CREATE TABLE` для таблицы которая уже существует
- [ ] Новые поля добавлены как nullable или с default value (не `NOT NULL` без default на непустой таблице)
- [ ] `prisma migrate reset` **не** использовался (если да — явное одобрение подтверждено)
- [ ] Миграция применялась через `--create-only` + ревью SQL **до** `prisma migrate deploy`

**Если SQL содержит `DROP` или `TRUNCATE` → стоп, не мержить, требуется явное одобрение.**

---

## Блок 5 — QA промпт для ChatGPT

Используй этот промпт если изменения затрагивают **backend** (controllers, services, middleware):

```
Ты — senior backend security engineer. Я дам тебе git diff перед слиянием в production.

Задача: найди потенциальные уязвимости.

Что проверять:
1. IDOR — есть ли запросы к БД без фильтрации по userId?
2. Утечка токенов — возвращаются ли access_token / feedToken / apiKey в ответах?
3. Аутентификация — есть ли новые routes без authMiddleware?
4. Инъекции — есть ли конкатенация входных данных в SQL / shell-команды?
5. Секреты — есть ли hardcode паролей, токенов, ключей?
6. Middleware порядок — cookieParser и cors идут до routes?
7. Telegram secret — проверяется ли TELEGRAM_BOT_SECRET всегда, не только if (secret)?

Формат ответа: список найденных проблем. Если проблем нет — написать "All clear".

Вот diff:
[вставь сюда вывод: git diff main...dev]
```

---

## Definition of Done — финальный чек перед merge

Все пункты должны быть отмечены:

- [ ] **Блок 1** — нет запрещённых файлов в диффе, lockfile и migrations синхронизированы
- [ ] **Блок 2** — backend build OK, frontend build OK, `npm ci` OK, lint 0 errors
- [ ] **Блок 3** — smoke-тесты пройдены вручную (или автотесты зелёные)
- [ ] **Блок 4** — все пункты security review проверены, нет красных флагов
- [ ] **Блок 5** — QA промпт прогнан (если изменения в backend)
- [ ] **Финал** — `git diff --stat main...dev` прочитан глазами, ничего неожиданного

Только после этого: `git push origin main` или merge через PR.

---

## История инцидентов (учись на них)

| Дата | Что случилось | Почему | Пункт чек-листа |
|---|---|---|---|
| 2026-05 | Docker `npm ci` exit 1 | `node-cron` установлен, но `package-lock.json` не закоммичен | Блок 1 — lockfile sync |
| 2026-05 | Docker `tsc -b` exit 2 | `tsc --noEmit` прошёл локально, `tsc -b` нашёл ошибки типов | Блок 2 — build команда |
| 2026-05 | Все auth telegram запросы → 401 | `cookieParser()` зарегистрирован после telegram routes | Блок 4.1 — middleware порядок |
| 2026-05 | Интеграции страница редиректит на логин | Avito `getAccount` кидал 500, interceptor воспринимал как 401 | Блок 4.4 — публичные endpoints |
| 2026-05 | `X-Forwarded-For ValidationError` в логах | `trust proxy` не выставлен, rate-limiter не мог распарсить IP | Блок 4.1 — trust proxy |
| 2026-05 | `feedToken` утекал фронтенду | Avito сервис возвращал полный объект с токеном | Блок 4.3 — утечка токенов |
| 2026-05 | Сделку можно привязать к чужому клиенту | `createDeal` не проверял `clientId.userId` перед записью | Блок 4.2 — IDOR |

---

## Связанные документы

- [ADR-001 — Prisma как основной data layer](../decisions/architecture-decisions.md)
- [ADR-002 — Avito feedToken](../decisions/architecture-decisions.md)
- [ADR-008 — Security gate перед main](../decisions/architecture-decisions.md)
- [common-mistakes.md — Разбор реальных ошибок](../agent-training/common-mistakes.md)
- [ownership-isolation-audit.md — Аудит изоляции данных](../audits/AUDIT_REPORT_2026-05-21_DEV.md)
