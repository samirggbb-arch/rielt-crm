# Comisio Backend Architecture

**Назначение:** стабильная карта backend-архитектуры Comisio (rielt_crm_mvp), чтобы новые агенты могли безопасно и единообразно добавлять backend-функциональность без угадывания.

**Источник истины:** реальный код в `backend/src/` и `backend/prisma/`. Документ описывает то, что **есть сейчас**, и явно помечает несоответствия как _Current state → Future hardening candidate_, не выдумывая архитектуру.

**Снимок:** 2026-06-03 после `DEPLOY-HARDENING-1`. Baseline: backend 412/412 tests, gateway 31/31, builds clean, no Vite warning.

**Связанные документы:**
- [`backend-architecture-audit-1.md`](../reports/backend-architecture-audit-1.md) — глубокий аудит backend и risk register
- [`comisio-developer-handbook.md`](comisio-developer-handbook.md) — общий handbook (фронт + общая навигация)
- [`comisio-frontend-architecture.md`](comisio-frontend-architecture.md) — фронтенд-архитектура
- [`comisio-qa-testing-contracts.md`](comisio-qa-testing-contracts.md) — QA/test contracts (включая 1G.x test patterns)
- [`AGENTS.md`](../../AGENTS.md) — общие правила для агентов

---

## Содержание

1. [Краткий вывод](#1-краткий-вывод)
2. [Backend stack](#2-backend-stack)
3. [Directory structure](#3-directory-structure)
4. [Request lifecycle](#4-request-lifecycle)
5. [Route → controller → service pattern](#5-route--controller--service-pattern)
6. [Validation patterns](#6-validation-patterns)
7. [Ownership rules](#7-ownership-rules)
8. [Auth / admin rules](#8-auth--admin-rules)
9. [Prisma / DB rules](#9-prisma--db-rules)
10. [AI ledger / money-critical rules](#10-ai-ledger--money-critical-rules)
11. [Settings / team / API keys rules](#11-settings--team--api-keys-rules)
12. [Integrations boundaries](#12-integrations-boundaries)
13. [Error handling rules](#13-error-handling-rules)
14. [Tests strategy](#14-tests-strategy)
15. [Deploy / staging assumptions](#15-deploy--staging-assumptions)
16. [How to add a new backend feature](#16-how-to-add-a-new-backend-feature)
17. [Do-not-touch / requires approval list](#17-do-not-touch--requires-approval-list)
18. [Known inconsistencies / future hardening](#18-known-inconsistencies--future-hardening)

---

## 0. Backend Refactor Phase #1 — CLOSED 🎉 (2026-06-07)

Backend Refactor Phase #1 is **CLOSED** as of 2026-06-07 via `BACKEND-REFACTOR-CLOSURE-1`. The phase covered the foundation pass:

- **Service extraction:** `tasks.service.ts` + `tasks.validator.ts` (BL-189/190).
- **Error-handling foundation:** `utils/respond-error.ts` (BL-191) + `middleware/error.middleware.ts` (BL-192) mounted exactly once + `tasks.controller` catch cleanup (BL-193).
- **Scheduler testability:** `scheduler.ts` is wiring-only; `scheduler.service.ts` owns 3 named async jobs (BL-195).
- **Avito split (BL-196..BL-210):** `services/avito.service.ts` **deleted** (was a 846-LOC god-object); `services/avito/index.ts` is the **canonical Avito public surface** (composition-only barrel); 12 single-responsibility modules under `services/avito/` (avito-account.service / avito-feed.service / avito-import.mapper / avito-import.service / avito-messages.service / avito-oauth.config / avito-oauth.service / avito-publications.service / avito-shared / avito-stats.service / avito-token.service / avito-xml.utils). `avito.controller.ts` imports via `import * as avitoService from '../services/avito'`.
- **Architecture gating (BL-211):** `backend/test/backend-architecture-guard.contract.test.ts` — 41 source-scan + filesystem tests across 9 sections gating the layout above. Per-block guards (BL-188..BL-210) remain active alongside.
- **Test baseline:** 753 → **1416** (+663). Gateway 31/31 unchanged.

**Standalone closure report:** [`ai-workspace/history/backend-refactor-phase-1-closure.md`](../history/backend-refactor-phase-1-closure.md) — executive summary, full sequence, deltas, before/after, deferred items, risks, handoff checklist.

### Rules for future changes

- **Do NOT recreate `services/avito.service.ts`** — anti-zombie guard fires immediately. Add new Avito surfaces inside the relevant `services/avito/avito-*` module, then expose via the canonical `services/avito/index.ts` barrel.
- **Do NOT bypass the Avito barrel from controllers** — `avito.controller` must import from `../services/avito` only. The §1 guard in `backend-architecture-guard.contract.test.ts` enforces this.
- **Do NOT recreate inline 4-arg `app.use((err, req, res, next))`** — single `errorMiddleware` is mounted exactly once. Add error semantics inside the middleware, not at the app shell.
- **If starting the security phase** (AVITO-TOKEN-ENCRYPT-AT-REST-1, APIKEY-HASH-AT-REST-1, etc.) — intentionally update the BL-211 §6 sweep and the `security-hardening.contract.test.ts` PINNED DEFERRED guard in the same block that introduces the encryption helpers / cipher columns. This is migration-friendly by design.
- **If starting Redis / Arq / AI Runtime** — intentionally update the BL-211 §7 sweep in the block that introduces the queue library import or the `workers/` directory or the `runAiTask` definition. Same migration-friendly pattern.
- **If adding a Prisma model surface** that previously appeared on the banned list (`encryptedToken`, `tokenCipher`, `cipherText`, etc.) — intentionally update the BL-211 §9 schema sanity test in the migration block.
- **If a new controller needs direct Prisma access** — extend `PRISMA_ALLOWLIST` in `backend-architecture-guard.contract.test.ts` §3 explicitly with a comment explaining why a service layer is not enough. Default answer is: extract a service.

### Next operational validation (in order)

1. **STAGING-SMOKE-AFTER-REFACTOR-1** — interactive HTTP/API smoke on staging (owner-gated).
2. **AVITO-INTEGRATION-SMOKE-1** — real Avito integration smoke (requires real Avito test account).
3. **BACKEND-LOAD-TEST-PLAN-1** → HARNESS → RUN → PERF-FIXES (conditional).

Phases that stay deferred (do NOT mix into operational validation): security hardening, AI Runtime planning + implementation, Prisma schema evolution (BL-174), second-wave hardening (Telegram / Settings / Deals / Clients / Properties / Admin), EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1.

This closure does NOT mean no future refactor — it records that the Phase #1 foundation pass is complete.

---

## 1. Краткий вывод

Backend Comisio — это **Express 5 + Prisma 5 + Postgres + JWT** с 11 route groups, 18 services, 17 Prisma моделей, ~90 endpoints, 412 unit/contract/ownership/source-scan тестов.

**Ключевые инварианты, которые НЕЛЬЗЯ нарушать:**

1. **Ownership-by-userId** — каждый список/чтение/мутация привязаны к `req.userId`. Cross-entity ссылки (clientId, propertyId, dealId) проверяются через `utils/ownership.ts` перед записью.
2. **AI ledger immutability** — все мутации credits идут через 5 фиксированных путей в `ai-credits.service.ts`, transaction-wrapped. Никакой коин не списывается на ошибке/fallback провайдера.
3. **Прайс-лист и pricing constants** — менять только через явный owner approval.
4. **Prisma destructive операции запрещены** — `db push` шёл-блокирован, `migrate reset` — никогда без явного approval.
5. **Никакого hardcoding доменов в runtime** — `staging.evometr.ru`/`comisio.ru` зашиты как safe defaults в CORS allowlist; всё остальное — env-driven (`FRONTEND_URL`).
6. **Никакого secret-logging** — `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, `JWT_SECRET`, `TELEGRAM_BOT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, API keys пользователей — не должны попадать ни в логи, ни в CSV-экспорты, ни в error messages.

Сейчас сосуществуют 3 паттерна валидации, 2 паттерна admin-guard (route-level + controller-level в админ-доступе), legacy Supabase auth branch. Это задокументировано в Section 18 как known inconsistencies + кандидаты на hardening blocks.

---

## 2. Backend stack

Версии — из `backend/package.json` (snapshot 2026-06-03).

### Runtime

| Компонент | Версия | Назначение |
|---|---|---|
| Node.js | `>=20` (use `--test`) | Runtime |
| TypeScript | `^6.0.3` | Source language |
| Express | `^5.2.1` | HTTP сервер |
| Prisma Client | `^5.22.0` | ORM |
| Prisma CLI | `^5.22.0` | Migrations / generate |
| PostgreSQL | provider | Primary database |
| Zod | `^4.4.3` | Schema validation |
| JWT | `jsonwebtoken ^9.0.3` | Auth tokens (HS256) |
| bcryptjs | `^3.0.3` | Password hash (12 rounds) |
| helmet | `^8.1.0` | Security headers / CSP |
| express-rate-limit | `^8.5.2` | Per-IP rate limiting |
| cookie-parser | `^1.4.7` | httpOnly cookies |
| cors | `^2.8.6` | CORS |
| dotenv | `^17.4.2` | Env loading |
| winston | `^3.19.0` | Structured logger |
| nodemailer | `^8.0.7` | SMTP (password reset) |
| node-cron | `^4.2.1` | Scheduled jobs (`scheduler.ts`) |
| @supabase/supabase-js | `^2.105.3` | Legacy auth/storage fallback |

### Tests

- Runner: `node --test` (native) с `ts-node/register` для TypeScript
- Assertion: `node:assert/strict`
- Тестовый конфиг: `backend/tsconfig.test.json`
- Запуск: `npm test --workspace backend`
- Baseline: **412/412 pass** после DEPLOY-HARDENING-1 (было 406 до него; +6 source-scan tests в `deploy-hardening.contract.test.ts`)

### Deploy / build

- Build: `tsc` → `backend/dist/`
- Start: `node dist/src/app.js`
- Dev: `ts-node src/app.ts` (через `npm run dev`)
- Pre-deploy: `npm run predeploy:local` (`scripts/pre-deploy.sh`) — orchestrates tests + builds + branch + drift + scans
- Никаких новых deps без явного approval

---

## 3. Directory structure

```
backend/
├── src/
│   ├── app.ts                  ← Express app + middleware chain + server.listen
│   ├── scheduler.ts            ← node-cron wiring only (после BL-195) — registers 3 jobs by reference; bodies live in services/scheduler.service.ts
│   ├── config/
│   │   └── env.ts              ← validateProductionEnv (JWT_SECRET >= 32 chars etc)
│   ├── routes/                 ← 11 route groups, 1 файл на entity
│   ├── controllers/            ← 11 контроллеров, 1 на route group
│   ├── services/               ← 19 services (бизнес-логика + Prisma calls); включает scheduler.service.ts после BL-195 (cron job bodies)
│   ├── middleware/
│   │   ├── auth.middleware.ts  ← JWT cookie/Bearer auth
│   │   └── isAdmin.middleware.ts ← admin route gate
│   ├── validators/
│   │   ├── schemas.ts          ← `validate()` middleware + общие Zod schemas
│   │   ├── clients.validator.ts
│   │   ├── deals.validator.ts
│   │   ├── properties.validator.ts
│   │   └── admin.validator.ts  ← admin-only Zod (`safeParse` pattern)
│   └── utils/
│       ├── prisma.ts           ← Singleton Prisma client
│       ├── ownership.ts        ← assertClientOwned/PropertyOwned/DealOwned + resolveOwned*Id
│       ├── jwt.ts              ← issueToken / verifyToken / cookie helpers
│       ├── logger.ts           ← Winston logger (NO secret-logging allowed)
│       ├── email.ts            ← nodemailer wrapper
│       ├── telegramInitData.ts ← Telegram Mini App initData HMAC verify
│       ├── frontend-dist.ts    ← Resolve frontend dist path (multi-candidate)
│       └── supabase.ts         ← Supabase admin client (legacy)
├── prisma/
│   └── schema.prisma           ← 17 models + 4 applied migrations
├── scripts/
│   ├── db-push-guard.sh        ← Защита от `prisma db push` на проде
│   ├── smoke-check.sh          ← Post-deploy curl smoke (5 endpoints)
│   ├── fix-deal-types.ts       ← One-off (admin-only, requires approval)
│   ├── grant-ai-credits.ts     ← One-off (admin-only, requires approval)
│   └── reset-password.ts       ← One-off (admin-only, requires approval)
├── test/                       ← 24 test файлов, 412 tests total
└── package.json
```

**Принцип:** один entity → один файл на каждом слое (route/controller/service). Validators могут быть либо в общем `schemas.ts` (где `validate()` middleware), либо в собственном `<entity>.validator.ts` (где экспортируется `validateXxxBody()` или `validateXxxQuery()` функция).

---

## 4. Request lifecycle

Полный путь запроса (`backend/src/app.ts:42-133`):

```
HTTP request
  ↓
[1] trust proxy = 1                   ← реальный IP из X-Forwarded-For
  ↓
[2] helmet (CSP + security headers)   ← connectSrc 'self' + AI_GATEWAY_ORIGIN
  ↓
[3] CORS                              ← safe-default allowlist + FRONTEND_URL env
                                         (staging.evometr.ru, comisio.ru, www.comisio.ru, localhost:5173/3000)
  ↓
[4] cookie-parser                     ← req.cookies.token
  ↓
[5] express.json({ limit: '2mb' })    ← body
  ↓
[6] /api/telegram/*                   ← БЕЗ rate-limit (Telegram IPs);
                                         self-authenticated via x-telegram-bot-secret
  ↓
[7] global rate-limit (300/15min)     ← все остальные роуты
  ↓
[8] auth rate-limit (5/15min)         ← /api/auth/login, /signup, /telegram-miniapp
  ↓
[9] upload rate-limit (20/15min)      ← /api/settings/profile
  ↓
[10] routes/*                         ← route → controller → service
  ↓
[11] /api/health                      ← public, без auth
  ↓
[12] express.static + SPA fallback    ← если SERVE_FRONTEND=true и dist найден
  ↓
[13] global error handler             ← logger.error + 500 'Внутренняя ошибка сервера'
```

**Важно:** Telegram routes регистрируются ДО глобального rate-limiter (намеренно, см. комментарий в `app.ts:88-92`). Любая новая публичная route, которая принимает webhook-traffic от внешних серверов с фиксированными IP, должна следовать тому же паттерну (но с собственным secret-header validation).

---

## 5. Route → controller → service pattern

### Слои и их обязанности

| Слой | Файл | Что делает | Что НЕ делает |
|---|---|---|---|
| Route | `routes/<entity>.routes.ts` | Express Router, регистрирует middleware (auth/admin/validate) и делегирует контроллеру | Никакой бизнес-логики, никаких Prisma calls |
| Controller | `controllers/<entity>.controller.ts` | Парсит req (body/query/params), вызывает validator(s), вызывает service, формирует HTTP response | Никаких Prisma calls напрямую (исключения — см. ниже); никакой бизнес-логики |
| Service | `services/<entity>.service.ts` | Бизнес-логика, Prisma queries, ownership checks, mapping DB row ↔ DTO | Никакого `req`/`res` объекта; не возвращает HTTP-коды |
| Validator | `validators/<entity>.validator.ts` или `validators/schemas.ts` | Zod schema + парсинг payload | Никаких side-effects |
| Mapper / DTO | inline в service или в отдельной функции | Convert DB row → API response shape | — |

### Канонический пример (clients)

```ts
// routes/clients.routes.ts
const router = Router()
router.use(authMiddleware)
router.get('/', clientsController.list)
router.post('/', clientsController.create)
router.get('/:id', clientsController.getOne)
router.put('/:id', clientsController.update)
router.delete('/:id', clientsController.remove)

// controllers/clients.controller.ts
export async function list(req: AuthRequest, res: Response) {
  try {
    const userId = req.userId!
    const params = validateClientListQuery(req.query as Record<string, unknown>)
    const result = await clientsService.listClients({ userId, ...params })
    res.json(result)
  } catch (err: unknown) {
    if (err instanceof Error && err.message.endsWith('_INVALID')) {
      res.status(400).json({ error: validationMessage(err.message) })
      return
    }
    res.status(500).json({ error: 'Failed to fetch clients' })
  }
}

// services/clients.service.ts
export async function listClients({ userId, page, limit, ... }: ListParams) {
  const where = { userId, ...(status && { status }), ...(search && { OR: [...] }) }
  const [items, total] = await prisma.$transaction([
    prisma.client.findMany({ where, take: limit, skip: ... }),
    prisma.client.count({ where }),
  ])
  return { items: items.map(mapClientRow), total, page, limit }
}
```

### Документированные исключения

- **Avito public routes** (`feed/:token.xml`, `incoming-message`, `oauth/callback`) — регистрируются ДО `router.use(authMiddleware)`. Authentication внутри контроллера (token validation, signature verify, OAuth state check).
- **Telegram bot routes** (`/api/telegram/bot/*`) — БЕЗ `authMiddleware`, self-authenticated через header `x-telegram-bot-secret` внутри controller-а.
- **Admin `/access` и `/overview`** — auth-only (без `isAdminMiddleware`), потому что endpoint используется для self-check ("я admin?"). Внутри controller-а делает явный `checkAdminAccess(req.userId)`.
- **`auth.controller.ts` direct prisma** — `telegramMiniAppAuth` делает `prisma.userSettings.findFirst` напрямую (legitimate auth-flow lookup). Allowlisted в `backend/test/backend-contract-hardening.contract.test.ts` (`ALLOWED_DIRECT_PRISMA = { 'auth.controller.ts' }`).

Для нового кода: **всегда** ставь `authMiddleware` на router-уровне и `isAdminMiddleware` для admin-роутов на route-уровне. Контроллер-уровень admin-checks — legacy паттерн, не применять без обоснования.

> **TASKS-SERVICE-EXTRACT-1 / BL-189 (2026-06-05).** До BL-189 `tasks.controller.ts` был единственный controller с direct prisma + owned mapTask + ownership imports (F3 pinned tech debt). После BL-189 tasks следует канонический pattern: `routes/tasks.routes.ts` → `controllers/tasks.controller.ts` (thin: parse req → call service → respond + HTTP status mapping) → `services/tasks.service.ts` (exported `mapTask` + `listTasks`/`createTask`/`updateTask`/`deleteTask`; throws semantic `Error('TITLE_REQUIRED'|'DEAL_NOT_OWNED'|'CLIENT_NOT_OWNED'|'TASK_NOT_FOUND')`). Controller drops `prisma` import, drops `assertDealOwned`/`assertClientOwned` imports. Service owns all Prisma queries, all ownership checks, and the response mapper. Source-scan guard `backend/test/tasks.service.test.ts` + inverted F3 in `backend-contract-hardening` pin the new clean state. Remaining direct-prisma allowlist after BL-189: **only `auth.controller.ts`**.

---

## 6. Validation patterns

### Current state — 3 паттерна сосуществуют

| # | Паттерн | Где живёт | Как выглядит | Используется |
|---|---|---|---|---|
| A | **Route-level `validate()` middleware** | `validators/schemas.ts` + route file | `router.post('/', validate(SomeSchema), controller.create)` | auth |
| B | **Controller-level `validateXxxBody()` call** (throws `'FIELD_INVALID'`) | `validators/<entity>.validator.ts` + controller | `const body = validateCreateClientBody(req.body)` | clients, deals, properties |
| C | **Controller-level `schema.safeParse()` helper** | `validators/admin.validator.ts` + admin controller | `const parsed = SomeSchema.safeParse(req.body); if (!parsed.success) { ... }` | admin |
| D | **Controller-level Zod-wrapper validator + custom `*ValidationError`** (BL-190 hybrid) | `validators/<entity>.validator.ts` re-uses `schemas.ts` + controller | `const body = validateCreateTaskBody(req.body)` (throws `TaskValidationError` carrying `details: string[]`); controller emits `{ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details }` HTTP 400 | tasks |

Все три рабочие, все три covered тестами. Inconsistency распознана в [`backend-architecture-audit-1.md` Section 11 R5](../reports/backend-architecture-audit-1.md).

### Preferred rule для новых endpoints

1. **Если уже есть `validate(Schema)` для этой entity** (auth) — продолжай этот паттерн: добавь schema в `schemas.ts`, добавь `validate(...)` в route.
2. **Если есть `validateXxxBody()`** для entity (clients/deals/properties) — продолжай: добавь validator-функцию в существующий `<entity>.validator.ts`, вызывай в controller.
3. **Если есть `validateXxxBody()` Zod-wrapper + `<Entity>ValidationError`** (tasks, BL-190 hybrid) — продолжай этот паттерн для Zod-backed entities: validator re-uses shared `schemas.ts` schemas, throws `<Entity>ValidationError extends Error` carrying `details: string[]`, controller catches и emits `{ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details }` HTTP 400.
4. **Для нового entity** (нет существующего паттерна) — предпочитай **controller-level Zod-wrapper validator** (паттерн D, как tasks после BL-190): единый wire-format envelope `code: 'VALIDATION_ERROR'`, schemas остаются shared в `schemas.ts`, контроллер catches custom error class. Меньше route-level magic чем middleware, проще тестировать validator напрямую.
5. **Никогда не возвращай 500** из validation error. Только 400 с понятным русским `error.message`.

> **TASKS-VALIDATOR-EXTRACT-1 / BL-190 (2026-06-05).** Tasks мигрированы с паттерна A (route-level `validate(Schema)` middleware) на новый **паттерн D** (Zod-wrapper validator file): `backend/src/validators/tasks.validator.ts` re-uses `CreateTaskSchema` / `UpdateTaskSchema` из `schemas.ts`, exports `TaskValidationError` + `validateCreateTaskBody` + `validateUpdateTaskBody`. Контроллер вызывает helpers и emits **байт-в-байт identical** envelope `{ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details }` (тот же, что middleware emit-ил раньше). Wire-format не изменился — frontend и monitoring rules без изменений. Routes simplified — больше нет `validate()` middleware. `tasks.service` defensive `TITLE_REQUIRED` check сохранён как belt-and-braces для direct service callers. См. `backend/test/tasks.validator.test.ts` (22 tests pinning success normalization + failure path + `TaskValidationError` shape + source-scan на schema reuse / exports / discipline).

### Что НЕ делать

- Не пиши новый паттерн (D, E…) — это умножит inconsistency
- Не вызывай Prisma в validator-е (только schema validation)
- Не дублируй проверки в разных слоях (если Zod уже проверил тип `email`, не вызывай вторичный regex в controller)

### Discipline (locked by `backend/test/backend-contract-hardening.contract.test.ts`)

После **BACKEND-CONTRACT-HARDENING-1 (2026-06-04)** — source-scan тесты pin discipline на текущей структуре:

- Каждый mutating route (POST/PUT/PATCH/DELETE) должен иметь validation pattern (A/B/C) ИЛИ documented exception в `MUTATION_EXCEPTIONS` list с rationale. Новый endpoint без validation провалит test.
- Каждый exception в `MUTATION_EXCEPTIONS` должен иметь reason (≥10 chars) — нельзя добавить exception без объяснения.
- Controllers НЕ доверяют `req.body.userId` / `req.body.user_id` / `req.body.ownerId` / `req.params.userId`. Owner — только из `req.userId` (set by `authMiddleware`) или server-derived (например, через `findSettingsByChatId` для telegram bot).
- Route files (`backend/src/routes/*.ts`) НЕ импортируют `prisma` напрямую. Бизнес-логика → services.
- Controllers импортируют `prisma` напрямую только в whitelisted exception files: `tasks.controller.ts` (legacy — `tasks.service` ещё не extracted, F3 PINNED) + `auth.controller.ts` (`telegramMiniAppAuth` user lookup).
- Global error handler в `app.ts` НЕ возвращает `err.stack`/`err.message` клиенту — только generic `'Внутренняя ошибка сервера'`. Стек идёт только в winston.

### Known gaps (PINNED DEFERRED — fail-when-regressed tests)

| ID | Severity | Что | Future block |
|---|---|---|---|
| F1 | P3 | `PUT /api/settings/notifications` body без Zod schema (передаётся в `settingsService.updateNotifications(userId, req.body)` напрямую) | **SETTINGS-NOTIFICATIONS-SCHEMA-1** (add `NotificationsSchema` к pattern A/B; mind backward compatibility) |
| F2 | P3 | `dealsController.updateShowing` использует только inline `{result}` destructure — нет full-shape Zod | **DEALS-SHOWING-SCHEMA-1** |
| F3 | tech-debt | `tasks.controller.ts` использует Prisma напрямую (≥4 calls); нет `tasks.service.ts` | **TASKS-SERVICE-EXTRACT-1** (рефакторинг tasks layer в service-pattern, чтобы соответствовать другим entities) |

### Future broader hardening

Полная унификация на один pattern (например, всех controller-level `validateXxxBody` мигрировать на route-level `validate(...)` через адаптер) — отдельный future block **BACKEND-CONTRACT-UNIFICATION-1** (не в scope 1; рискованно мигрировать живой code только ради единообразия).

---

## 7. Ownership rules

Real-estate данные user-а ВСЕГДА изолированы по `userId`. Это hard-rule, нарушение — security regression.

### Базовые правила

1. **List queries** — `where: { userId, ... }` всегда (если это не admin-route)
2. **Get/Update/Delete by id** — `prisma.<model>.findFirst({ where: { id, userId } })` (НЕ `findUnique({ where: { id } })` без последующего userId check)
3. **Cross-entity refs (clientId, propertyId, dealId)** — проверяй ownership перед записью через `utils/ownership.ts`:
   - `assertClientOwned(clientId, userId)` — throw `CLIENT_NOT_OWNED` если не принадлежит user-у
   - `assertPropertyOwned(propertyId, userId)`
   - `assertDealOwned(dealId, userId)`
   - `resolveOwnedClientId(clientId | null, userId)` — null-safe wrapper, возвращает clientId или null
4. **Admin routes** — `isAdminMiddleware` на route-уровне; admin может видеть всех users, но мутации должны быть audit-log-нуты (`audit-log.service.ts`).
5. **Telegram bot routes** — chatId → userId резолвится через `TelegramConnection.userId`; **никогда не доверяй chatId напрямую**. Пример: `telegram.service.ts → resolveUserIdByChatId(chatId)`.
6. **Avito routes** — token-в-URL для `/feed/:token.xml` резолвится в userId через `AvitoAccount`; OAuth callback использует `state` параметр для верификации.
7. **AI ledger** — `userId` — partition key. `spendAiCredits({ userId, ... })` обновляет только rows этого user-а через atomic conditional updateMany.

### Что проверяют существующие тесты

- `clients.ownership.test.ts` (10 tests) — list/get/update/delete не пускают чужие clients
- `deals.ownership.test.ts` (25 tests) — то же для deals + связанные DealTask/DealActivity/DealShowing
- `properties.ownership.test.ts` — properties + photos
- `tasks.ownership.test.ts` — tasks
- `ai-ledger.contract.test.ts` (29 tests) — partition by userId на всех 5 mutation paths

### Что НЕ делать

- Не использовать `prisma.<model>.findUnique({ where: { id } })` без обёртки в `userId` check
- Не делать `req.params.userId` source-of-truth — только `req.userId` из middleware
- Не пропускать ownership check, потому что "и так через relation"
- Не дать админу мутировать данные пользователя без записи в `audit-log`

### Settings / Team / API keys

- `settings.service.ts` — все запросы фильтруются `where: { userId }`
- `TeamMember` принадлежит owner-user; team_member.id → ownership через owner relation
- `ApiKey` — reveal-once на создание, hash-only после; ownership через `userId`
- `apiKeys` НЕЛЬЗЯ переустановить через PATCH — только revoke + create заново

---

## 8. Auth / admin rules

### Auth flow

1. Login (`POST /api/auth/login`) — bcrypt compare (12 rounds), issue JWT (HS256), set httpOnly cookie + return token in JSON body
2. Каждый запрос на `/api/*` (кроме phantom routes ниже) проходит через `authMiddleware`:
   - читает cookie `token` ИЛИ `Authorization: Bearer ...` (cookie приоритет)
   - `verifyToken(token)` → `{ userId, email }`
   - сохраняет в `req.userId`, `req.userEmail`
   - 401 если токен отсутствует/невалидный/истёк
3. Logout — clear cookie

### Admin gate

- `/api/admin/*` — все routes начинаются с `authMiddleware`
- Conventions:
  - **Новые admin routes** — добавляй `isAdminMiddleware` на router-уровне (`router.get('/users', isAdminMiddleware, ...)`)
  - **Legacy `/access` и `/overview`** — проверяют admin внутри контроллера (это self-check endpoints, не мутации)
- `isAdminMiddleware` использует `checkAdminAccess(userId)` из `admin.service.ts`, которая читает `ADMIN_EMAILS` env + (опционально) `AdminGrant` записи

### JWT и cookie security

- JWT signed HS256, `JWT_SECRET` минимум 32 chars (production-enforced в `config/env.ts`)
- httpOnly cookie с флагами:
  - `httpOnly: true`
  - `secure: process.env.NODE_ENV === 'production'`
  - `sameSite: 'lax'` (CSRF protection для cross-site requests с credentials)
- Cookie path: `/`, без domain (default = текущий домен)
- Expiry: см. `utils/jwt.ts` (зафиксировано в config; verify before changing)

### Phantom routes (без auth)

| Route | Зачем |
|---|---|
| `GET /api/health` | Public health check (Coolify/Nginx) |
| `POST /api/telegram/bot/*` | Self-authenticated via `x-telegram-bot-secret` |
| `POST /api/telegram/webhook` | Self-authenticated via `x-telegram-bot-api-secret-token` |
| `GET /api/avito/feed/:token.xml` | Token в URL, validated в controller |
| `POST /api/avito/incoming-message` | Self-authenticated via `AVITO_WEBHOOK_SECRET` |
| `GET /api/avito/oauth/callback` | `state` параметр для CSRF-защиты OAuth |
| `POST /api/auth/login,signup,forgot-password,reset-password,telegram-miniapp` | Public по дизайну (login flow) |

### Что НЕ делать

- Не добавлять public routes без явной причины (новая public route = новая attack surface)
- Не добавлять admin-проверку только в controller если route уже использует `isAdminMiddleware` (дубликат)
- Не делать `req.userId = req.body.userId` (trusting client input)
- Не логировать JWT, cookie value, password, refresh tokens

### Future hardening

- **SECURITY-HARDENING-1** (BL-153) — verify cookie flags production-ready, JWT expiration policy, CSP tighter (см. Section 18)
- **LEGACY-SUPABASE-CLEANUP-1** (BL-156) — убрать `USE_SUPABASE_AUTH` branch если confirmed legacy unused

---

## 9. Prisma / DB rules

### 17 моделей (snapshot)

User, PasswordResetToken, Client, Deal, Property, DealTask, DealActivity, DealShowing, UserSettings, TeamMember, ApiKey, TelegramConnection, TelegramLinkToken, AvitoAccount, AvitoListingPublication, AiCreditAccount, AiUsageLedger, PlatformAuditLog (некоторые из перечисленных могут быть актуализированы; см. `backend/prisma/schema.prisma` как single source of truth).

### Запреты

| Команда | Статус | Почему |
|---|---|---|
| `prisma migrate reset` | 🚨 **NEVER** | Стирает все данные |
| `prisma db push` (без флагов) | 🚨 **NEVER** | `npm run db:push` блокирован shell-уровне (`backend/package.json:15`) |
| `prisma db push --force-reset` | 🚨 **NEVER** | То же + reset |
| `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` | ⚠️ Только с явным owner approval | Невосстановимо |
| `ALTER COLUMN type` | ⚠️ Только с явным approval + migration plan | Может потерять данные |
| `npm run db:push:force-dev` | ⚠️ Local dev only | Требует `db-push-guard.sh --force-dev` подтверждение |

### Разрешено

| Команда | Когда | Кто |
|---|---|---|
| `npm run db:generate` (`prisma generate`) | После любого schema change | Любой агент после approval schema-изменения |
| `npm run db:migrate -- --name <descriptive>` (`prisma migrate dev`) | Local dev migration | Любой агент при работе над schema-блоком |
| `npm run db:migrate:deploy` (`prisma migrate deploy`) | Staging/prod deploy | Только в рамках утверждённого deploy блока |
| `prisma studio` | Local inspect | Любой агент локально |

### Schema change rules

1. **Schema change = отдельный блок.** Никогда не миксуй schema change с UI/logic/test change в одном commit.
2. **Additive только по умолчанию.** Adding new model/field/index = safe. Removing field/model = breaking — требует **двух-шаговой миграции** (deploy A: ignore field в коде, deploy B: drop field в schema).
3. **Migration name** — `<topic>-<short-description>` (snake_case или kebab); например `add_property_avito_publication`.
4. **Review SQL** — Prisma генерирует `prisma/migrations/<timestamp>_<name>/migration.sql`. **Всегда читай SQL** перед merge — Prisma может генерировать `DROP CONSTRAINT` который ломает FK без warning.
5. **Backfill plan** — если новый required field, нужен defaul или backfill migration.
6. **Никаких raw SQL** в `migration.sql` без owner approval (Prisma migrate dev предпочтительнее).
7. **Audit log** — schema changes документируются в `ai-workspace/history/completed-work.md`.

### Schema → AI ledger связь

- `AiUsageLedger` — append-only по дизайну. **Никогда не делай `update` строки ledger** напрямую вне `updateLedgerProviderUsage` (см. Section 10)
- Constraints на `AiUsageLedger` (например, `creditsDelta`, `callStatus`) — money-critical, менять только в утверждённом блоке

### One-off scripts

`backend/scripts/*.ts` (например `fix-deal-types.ts`, `grant-ai-credits.ts`, `reset-password.ts`) — admin-only, требуют **явного owner approval перед запуском**. Никогда не запускать в production без явного письменного разрешения. Никогда не запускать на staging без проверки, что данные синхронизируются с prod.

### Future hardening

- **BACKEND-DOCS-1** (BL-157) — собрать handbook с inventory всех one-off scripts (что каждый делает, когда вызывался последний раз, кто owner)

---

## 10. AI ledger / money-critical rules

AI ledger — **финансовая** часть Comisio. Любая ошибка тут стоит реальных денег (списанные коины пользователя или не-списанные коины при successful API call).

> **Future hardening note — AI-RUNTIME-QUEUE-READINESS-PLAN-1 (BL-198, queued).** Owner requirement (2026-06-05): backend refactor должен сохранять AI execution **queue-ready** так чтобы future Redis/Arq/worker-based async execution drops in без redesign. Implementation NOT in current refactor scope; future planning block produces architecture doc `comisio-ai-runtime-plan.md` + follow-up implementation blocks.
>
> Required runtime properties (для проектирования, не реализации сейчас):
> 1. **taskType-based prompt registry** — every AI task identified by stable string key (reuses ACTION_CREDIT_COSTS taskType set: `lead_parsing`, `screenshot_lead_parse`, `voice_lead_parse`, `document_lead_parse`, `message_draft`, `daily_summary`, `pipeline_analysis`, `weekly_report`).
> 2. **External prompt files** — `backend/src/ai/prompts/<taskType>.md` (or `.txt`), loaded at boot; **not** embedded in `.ts` source.
> 3. **Schema registry** — Zod input + output schemas keyed by taskType; runtime validates both ends; mismatched output → ledger fail + retry.
> 4. **Unified `runAiTask(taskType, input, opts)` interface** — single entry point; controllers/services **never** call `claude.service` / `aiProviderCost.service` / `aiModelRouter.service` / EU gateway client directly.
> 5. **Sync now, async queue later** — `runAiTask` returns Promise resolving синхронно today; future drop-in `runAiTaskAsync(taskType, input, opts)` enqueues to Redis/Arq, returns `jobId`, status pollable via `getAiTaskStatus(jobId)`. Sync surface kept stable for backward compat.
> 6. **Ledger row for every AI task** — extended ledger captures `taskType` + `idempotencyKey` + `status` + `inputHash` + `outputHash` + `costCoins` + `providerUsed` + `latencyMs` + `errorCode?`. **Current 5-mutation-path policy preserved** (BL-pre 1G.5/1G.6 invariants): Coin списывается только при provider success.
> 7. **Redis/Arq / worker-based execution accommodated by design** — queue topic per taskType OR shared queue with taskType routing; worker fetches job → loads prompt+schema → executes → writes back result + status. NOT installed now.
> 8. **Idempotency keys** — deterministic `user_id + taskType + input_hash` OR client-supplied; повторный enqueue с тем же ключом returns existing job; защита от double-charge.
> 9. **Retries / timeouts per taskType** — config `maxRetries`, `timeoutMs`, `backoffStrategy` ('linear'|'exponential'). Retries write separate ledger rows linked by `parentJobId` (no Coin double-charge — failed attempts before success are refundable per current policy).
> 10. **Job status tracking** — `pending` → `running` → `success` / `failed` / `timeout` / `cancelled`; status transitions persisted; status API for frontend polling.
> 11. **NO direct AI calls from controllers** — source-scan guard pins this invariant once `runAiTask` indirection lands.
>
> Constraints for the planning block when it runs: 0 deps, 0 Redis/Arq install, 0 Prisma schema migration (delta proposed only), 0 Coin policy change, 0 EU gateway change, 0 Telegram runtime change. Position in sequence: **strictly after** backend framework blocks BL-189..BL-197 complete — thin controllers + dedicated services + global error middleware + scheduler extraction pattern provide the foundation.

### 5 фиксированных mutation paths в `ai-credits.service.ts`

| Path | Знак | Когда вызывается | callStatus | Тесты |
|---|---|---|---|---|
| `spendAiCredits` | **negative** `creditsDelta` | После successful AI provider call | `'success'` | `ai-credits.service.test.ts` + `ai-ledger.contract.test.ts` |
| Refund (`refundAiCredits`) | **positive** | Если provider call неудался ПОСЛЕ списания (race condition) | `'refund'` | `ai-ledger.contract.test.ts` |
| Monthly grant (`grantMonthlyCredits`) | **positive** | Cron job (1-е число месяца) или manual admin grant | `'monthly_grant'` | same |
| Topup (`topupAiCredits`) | **positive** | После успешной YooKassa оплаты | `'topup'` | same |
| `updateLedgerProviderUsage` | **no creditsDelta change** | Дописать `providerCostUsd/Rub`/`durationMs`/`callStatus` в существующую row | n/a (metadata only) | `adminAiFinance.service.test.ts` |

### Инвариант 3-state coin policy

Из `comisio-qa-testing-contracts.md` § AI coin invariant:

| Состояние | aiUsed | spendAiCredits вызывается? | coinsSpent |
|---|---|---|---|
| Provider success | `true` | yes, callStatus `'success'` | **1** |
| Provider error/timeout | `false` | no | **0** |
| No API key configured | `false` | no | **0** |
| Race (parse OK, spend threw) | (success path продолжается) | spend wrapped, throws → caught | **0** + `warnings: ['coins_spend_failed']` |

**Запрещено:**
- Списывать коин на fallback path (когда `aiUsed=false`)
- Делать direct `prisma.aiUsageLedger.create(...)` вне 5 paths выше
- Менять `creditsDelta` через update
- Изменять constants pricing (provider rates, exchange rate) без owner approval — см. `aiProviderCost.service.ts`

### Транзакционная безопасность

Все 5 mutation paths используют **`prisma.$transaction`** + **anti-race conditional `updateMany`** (см. `ai-credits.service.test.ts:148` "uses atomic transaction with anti-race conditional updateMany"). Никогда не дроби спендинг на несколько запросов — это потерянная атомарность.

### Admin AI Finance CSV экспорт

`adminAiFinance.service.ts → getAiFinanceCsvRows()`:

- 17 columns whitelist: `id, createdAt, userId, userEmail, userName, actionType, provider, model, inputTokens, outputTokens, cachedInputTokens, providerCostUsd, providerCostRub, durationMs, callStatus, creditsDelta, creditsBalanceAfter`
- **Никогда не добавляй**: `rawText`, `prompt`, `response`, `apiKey`, `secret`, JWT, password — это leak prompt content или secrets через admin download
- Escaping: `csvEscape()` handles `,` / `"` / `\n` / null (locked by tests)
- `take: 10_000` silent limit — known limitation, future ADMIN-AI-FINANCE-CSV-LIMIT-1 (BL-148)

### Audit log

Все admin mutations (grant/revoke plan, grant/revoke coins, block AI и т.п.) пишут в `PlatformAuditLog` через `audit-log.service.ts`. Не пропускай audit-log в новых admin actions.

### Future hardening

- **F1 → ADMIN-AI-FINANCE-CSV-ISO-1** (BL-147 P3) — CSV `createdAt` через ISO 8601 вместо locale-dependent `String(date)`
- **F2 → ADMIN-AI-FINANCE-CSV-LIMIT-1** (BL-148 P3) — chunked download или UI warning при truncation

---

## 11. Settings / team / API keys rules

`settings.service.ts` (428 строк) обслуживает 8 endpoints: get settings, update profile (с avatar upload), update notifications, update modules, team CRUD (4 endpoints), API key CRUD (2 endpoints).

### Правила

1. **Все запросы фильтруются `where: { userId }`** — settings строго scoped к owner.
2. **TeamMember** — принадлежит owner-user; `TeamMember.userId` указывает на owner; team-member.id используется в URL params.
3. **ApiKey lifecycle:**
   - Create: сгенерировать plaintext key, **показать один раз** в response, сохранить hash (через bcrypt или sha256 — verify `settings.service.ts`)
   - Read list: только metadata (name, lastUsedAt, createdAt) — никогда не возвращать plaintext
   - Revoke: delete row (или mark `revokedAt` — verify implementation)
4. **Avatar upload** (`PUT /api/settings/profile`):
   - Wrapped в `uploadLimiter` (20 req / 15 min)
   - Body limit: 2MB (global `express.json({ limit: '2mb' })`)
   - **Future hardening:** explicit MIME whitelist + size verification (R8 в audit-report → SETTINGS-CONTRACT-1)
5. **Notifications / modules** — простой shape `{ <feature>: boolean }`. Validation схем явно прописана в schema (или должна быть — см. R3).

### Что НЕ делать

- Не выводить plaintext API key после первого create response
- Не позволять PATCH-ить `apiKey.id` (revoke + recreate only)
- Не давать team-member-у читать данные owner-а если roles не реализованы (текущее: только owner CRUD, team — display-only)

### Current gaps

R3 (audit) — **settings.service.ts без dedicated test file**. Закрывается **SETTINGS-CONTRACT-1** (BL-151, P1, next recommended block).

---

## 12. Integrations boundaries

### Telegram

**Components:**
- Telegram bot (отдельный workspace `telegram-bot/`) — Node process, отправляет requests на backend через `CRM_API_URL`
- Backend Telegram routes (`/api/telegram/*`) — 14+ endpoints
- Telegram Mini App (frontend `/tg/*` routes) — авторизация через `verifyTelegramInitData()` (`utils/telegramInitData.ts`)

**Rules:**
- **Bot routes** (`/api/telegram/bot/*`) — БЕЗ `authMiddleware`, self-authenticated через header `x-telegram-bot-secret` сравнение с env `TELEGRAM_BOT_SECRET`
- **Webhook** (`/api/telegram/webhook`) — self-authenticated через header `x-telegram-bot-api-secret-token` (Telegram-managed)
- **Mini App auth** (`POST /api/auth/telegram-miniapp`) — verify initData HMAC (через `verifyTelegramInitData`), затем issue JWT
- **userId resolution** — chatId → userId через `TelegramConnection.userId` lookup; **никогда не доверять chatId как-будто-userId**
- **Env gotchas (production):**
  - `CRM_API_URL` должен включать `/api` суффикс
  - `NODE_OPTIONS=--dns-result-order=ipv4first` (см. `current-status.md` production rollout notes)
- **Никаких изменений Telegram bot runtime** в backend-блоках без отдельного коммита/блока на bot

### Avito

**Components (post-BL-210, current 2026-06-07):**
- **`services/avito.service.ts` — DELETED** (god-object gone after BL-210 AVITO-BARREL-CLEANUP-1).
- **`services/avito/index.ts` — canonical Avito public surface** (composition-only barrel). Used by `avito.controller.ts` via `import * as avitoService from '../services/avito'`.
- **12 modules under `services/avito/`:**
  - `avito-account.service.ts` — `getAccountStatus`, `disconnectAccount`, `requireActiveAccount`, private `getAccountByUserId`.
  - `avito-feed.service.ts` — `buildFeedXml`, private `getAccountByFeedToken`.
  - `avito-import.mapper.ts` — pure mappers `propertyTypeFromAvito`/`listingCategoryFromAvito`/`collectImageUrls`/`normalizeAvitoItem`.
  - `avito-import.service.ts` — `importItems` (DI factory), `upsertPublication`, private `replacePropertyPhotos`, `ImportDeps` type.
  - `avito-messages.service.ts` — `ingestIncomingMessage`, `AvitoIncomingMessageInput` type, private `findOrCreateClientForIncomingMessage`.
  - `avito-oauth.config.ts` — pure config: `AVITO_OAUTH_URL` + `getClientId`/`getClientSecret`/`getOAuthRedirectUri` env accessors.
  - `avito-oauth.service.ts` — `getOAuthConnectUrl`, `handleOAuthCallback` (DI factory), `OAuthDeps` type.
  - `avito-publications.service.ts` — `publishProperty` (DI), `syncPropertyPrice` (DI), `getPropertyPublication`, `PublicationsDeps` type.
  - `avito-shared.ts` — shared helpers `supabase`/`text`/`numberOrZero`/`toIsoOrNow`/`toArray`.
  - `avito-stats.service.ts` — `syncPropertyStats` (DI), `StatsSummary` + `StatsDeps` types.
  - `avito-token.service.ts` — `fetchAvitoToken`, `refreshAccessToken`, `avitoFetch` (retry-once).
  - `avito-xml.utils.ts` — `escapeXml`.
- 3 public routes + ~6 authenticated routes (unchanged).

**Architecture gate:** `backend/test/backend-architecture-guard.contract.test.ts` (BL-211, 41 tests across 9 sections) pins this layout: avito.service.ts MUST NOT exist; services/avito/index.ts is the canonical surface; controller imports from `'../services/avito'` only; each of the 12 modules owns its declared exports; barrel is composition-only.

**Rules:**
- **OAuth flow** — `state` параметр для CSRF protection; verify в `oauth/callback` controller.
- **Feed XML** — token в URL (`/feed/:token.xml`) валидируется как `AvitoAccount.feedToken` → resolves userId.
- **Incoming message** — `AVITO_WEBHOOK_SECRET` header check.
- **Listing publication** — ownership via `propertyId` belongs to user.
- **Никаких secrets в логах** (token, OAuth secret, webhook secret).
- **Controller → barrel only** — avito.controller MUST NOT import from `services/avito/avito-*` per-module paths.

**Status:** R1 closed via BL-201..BL-210 source-extraction sequence + BL-197/199/200 tests-only safety net (282 Avito tests) + BL-211 architecture guard. Backend baseline **1416/1416**. Real Avito integration smoke (OAuth connect + feed XML + publication + webhook ingest) is queued as **AVITO-INTEGRATION-SMOKE-1** after **BACKEND-REFACTOR-CLOSURE-1** + **STAGING-SMOKE-AFTER-REFACTOR-1**; load testing queued after that as **BACKEND-LOAD-TEST-PLAN-1** → HARNESS → RUN. Security/AI/Redis/Arq остаются deferred (see Section 17 + Section 18).

### EU AI Gateway

**Components:**
- Backend: `services/claude.service.ts` + `services/aiModelRouter.service.ts` — выбор pathway (direct vs. через EU gateway)
- EU gateway (отдельный workspace `eu-gateway/`) — proxy с HMAC signature verification, обслуживает Anthropic API из EU host

**Rules:**
- **Signature** — backend подписывает request: `signMessage(secret, timestamp + "." + body)`; gateway verifies (`gateway-signing.test.ts` 31 tests + cross-side test)
- **Timestamp** — 5-min tolerance (anti-replay)
- **HMAC SHA-256** — не MD5/SHA-1
- **`ANTHROPIC_API_KEY`** живёт ТОЛЬКО на EU gateway, НЕ в RU backend env (см. AGENTS.md)
- **`AI_GATEWAY_SHARED_SECRET`** — на обоих сторонах; **никогда не логировать**
- **Никаких изменений gateway runtime** в backend-блоках без отдельного коммита/блока

### Email

- `nodemailer` 8 — `utils/email.ts` обёртка
- SMTP env: `SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM`
- Текущее использование: password reset email (из `auth.service.ts`)
- **Не логировать SMTP credentials**
- **Future:** R7 → EMAIL-AUDIT-1 (BL-158)

### CSV / downloads

- Admin AI Finance CSV (см. Section 10)
- Deals export CSV (`GET /api/deals/export.csv`) — **без dedicated test** (R12 → BACKEND-TEST-GAPS-1, BL-155)
- **Rule:** CSV должен escapsleep `,` / `"` / `\n` / null; whitelist полей; никогда не включать secrets

### Files / uploads

**Data-URL-at-rest pattern (current architecture, документировано после PROPERTY-PHOTO-UPLOAD-404-FIX-1 2026-06-04):**

Backend **не имеет file storage backend** (no Supabase Storage / S3 / local fs / multer). Images stored as **base64 data URLs в String columns**:
- `User.avatarUrl` — String; данные `"data:image/jpeg;base64,..."`
- `PropertyPhoto.url` — String; same pattern; mapped в response shape как `{storagePath: url, publicUrl: url}`

**Frontend конвертирует file → data URL** через `FileReader.readAsDataURL(file)` client-side (no upload endpoint). Frontend отправляет data URL в JSON body как часть entity submit payload (`PUT /api/settings/profile` для avatar; `POST/PUT /api/properties` для photos).

**Размеры (после PROPERTY-PHOTO-SAVE-500-FIX-1 2026-06-04):**
- **10MB global body limit** (`express.json({ limit: '10mb' })`) — bumped from 2mb потому что property submit с data URL photos может exceed 2mb (1 photo 2MB raw → ~2.67MB data URL; 3-5 photos = 8-13MB body). При 2mb Express throwал `PayloadTooLargeError` → global handler возвращал 500 "Внутренняя ошибка сервера" на save-with-photo
- Frontend size guard: 2MB per file (PhotoUpload.tsx `MAX_MB`)
- Frontend MIME whitelist: `image/jpeg`, `image/png`, `image/webp`
- Frontend photo cap: 20 per property (PhotoUpload.tsx `MAX_PHOTOS`)
- **Realistic capacity:** 3-5 photos × 2MB raw ≈ 8-13MB body (fits 10mb с margin); 20 × 2MB ≈ 53MB (теоретический максимум, превысит 10mb — пользователь увидит generic 500). Pin защищён `properties-photo-save.contract.test.ts` (body limit ≥ 5mb)

**Avatar upload** (`PUT /api/settings/profile`):
- Rate-limited `uploadLimiter` 20 req/15min на `/api/settings/profile`
- Body: JSON `{avatarUrl: "data:image/..."}`

**Property photo upload** (NOT a separate endpoint):
- Frontend `PhotoUpload.tsx` uses FileReader; передаёт data URL через property submit
- `POST /api/properties` body: `{address, ..., photos: [{storagePath, publicUrl}]}`
- Backend `createProperty` / `updateProperty` сохраняет `PropertyPhoto.url = publicUrl ?? storagePath`
- **Photo delete** (`DELETE /api/properties/:id/photos/:photoId`) — отдельный route, protected by BACKEND-TEST-GAPS-1

**Rule:** не добавлять `POST /api/properties/upload` без full storage backend integration (PROPERTY-PHOTO-STORAGE-BACKEND-1). Pin защищён `properties-photo-upload.contract.test.ts`.

### Future hardening

- **PROPERTY-PHOTO-STORAGE-BACKEND-1** — миграция на Supabase Storage / S3 (CDN URLs вместо inline data URLs); решает problem of `users` + `property_photos` table size при большом количестве photos. Требует: storage bucket + auth flow + upload endpoint + at-rest migration of existing data URLs. **Не в scope текущего MVP.**
- **R8 → AVATAR-UPLOAD-HARDENING-1** (MIME/size verification на backend; frontend guards already exist)

### Avito service split — pre-split test coverage (AVITO-TEST-GAPS-1 / BL-197 ✅ 2026-06-05)

`avito.service.ts` (846 LOC God-object) is queued for a 9-block split per BL-196 plan. Before any extraction lands, BL-197 added behaviour pins for the lower-risk surfaces. **No source changes** — the file is locked at its current shape by source-stability negative pins.

| Test file | Coverage |
|---|---|
| `backend/test/avito-xml.behavior.test.ts` (16 tests) | `escapeXml` mirror byte-for-byte + 5-entity coverage + idempotency-NOT-pinned (documented quirk) + 4 source-stability negative pins (no split started; no `services/avito/` dir; no token encryption; no Redis/Arq client) |
| `backend/test/avito-feed.behavior.test.ts` (28 tests after BL-202) | per-Ad render mirror (11 cases) + feed root wrapper mirror + 7 source-scan pins (XML declaration / root attrs / 9 child element names / Category map / sync_status whitelist / ordering / NOT_FOUND throw / 7 escapeXml-around-interpolation pins — all retargeted to `avito-feed.service.ts` after BL-202) + 7 NEW BL-202 positive pins (feed module exports buildFeedXml + feed imports escapeXml from utils + getAccountByFeedToken lives in feed module with feed_token + is_active=true pins AND is NOT exported + service re-exports buildFeedXml + service no longer locally defines buildFeedXml + service no longer defines getAccountByFeedToken + barrel re-exports both BL-201/BL-202 surfaces with 16 banned identifiers + getAccountByFeedToken not in barrel) |
| `backend/test/avito-controller.behavior.test.ts` (31 tests) | getAccount defensive 5-key empty-state + oauthCallback 4 redirect-URL fragments + feedXml mixed content-type quirk + 8 per-handler 500 byte-for-byte pins + 8 semantic-error → status mappings + ingest 401/400/201 + getStats days narrowing + disconnect success + negative pin on respondError adoption |
| `backend/test/avito-import.behavior.test.ts` (43 tests after BL-203B) | mirror `propertyTypeFromAvito` / `listingCategoryFromAvito` / `collectImageUrls` / `normalizeAvitoItem` + decision tables + fallback chains + hardcoded fields + source-scan keyword lists (on `avito-import.mapper.ts` after BL-203A) + 8 BL-203B pins (importItems body now in `avito-import.service.ts` + service-side absence of upsertPublication/replacePropertyPhotos + `ImportDeps` type with 5 banned OAuth identifiers `refreshAccessToken/fetchAvitoToken/getAccountByUserId/handleOAuthCallback/getOAuthConnectUrl` + DI wrapper shape `importItemsImpl + { requireActiveAccount, avitoFetch }` + upsertPublication exported + replacePropertyPhotos private + avitoFetch + requireActiveAccount still in avito.service.ts) |
| `backend/test/avito-stats.behavior.test.ts` (38 tests after BL-205) | mirror 4 pure helpers (text/numberOrZero/toIsoOrNow/toArray) + Avito API endpoint URL template + POST body + 3-step stat selection + StatsSummary 7 keys + upsert table + onConflict + post-stats update + ownership scoping — all retargeted on `avito-stats.service.ts` after BL-205. **+11 NEW BL-205 pins** in section 7: syncPropertyStats + StatsSummary + StatsDeps exports + StatsDeps type pinned with 5 banned OAuth identifiers + shared helper imports from ./avito-shared + 3 negative pins on service-side body fragments + DI wrapper shape pinned with full regex + barrel does NOT re-export + 9 service-side surfaces stay + BL-201/202/203A/203B/204 surfaces still in their modules + no token encryption + no Redis/Arq. AVITO_PUBLICATION_NOT_FOUND count tightened from `>= 2` to `=== 2`. |
| `backend/test/avito-token.behavior.test.ts` (80 tests after BL-209) | 11-section single file. **BL-209 retarget**: NEW `AVITO_TOKEN_SRC` constant; §1 AVITO_API retargeted (now in token.service + duplicated in oauth.service; service.ts dropped its copy); **§§3-5 (fetchAvitoToken / refreshAccessToken / avitoFetch — ~22 source-scans) retargeted from AVITO_SERVICE_SRC → AVITO_TOKEN_SRC**; §9 directory allowlist flipped to "Avito split COMPLETE; 13 files"; §9 "still owns OAuth + token + refresh" pin flipped to "no longer owns fetchAvitoToken/refreshAccessToken/avitoFetch bodies; OAuth wrappers still locally declared"; §10 BL-208 pins updated (service no longer imports oauth.config; refresh pin retargeted to AVITO_TOKEN_SRC; AVITO_API equality now between token.service + oauth.service). **§11 (NEW, +10 BL-209 pins)**: token.service exports fetchAvitoToken/refreshAccessToken/avitoFetch + imports supabase/text from shared + getClientId/getClientSecret from oauth.config + no import from avito.service (no circular) + service imports {fetchAvitoToken, avitoFetch} + handleOAuthCallback wrapper still injects {fetchAvitoToken} + 4 DI wrappers still inject {requireActiveAccount, avitoFetch} + requireActiveAccount + getAccountByUserId remain in service + no token-encryption helpers + no Redis/Arq + Avito split COMPLETE (13 files exactly). Original 10-section coverage from BL-208 below: 10-section single file. **§§1-2 + 6-7 retargeted on BL-208 OAuth files** (`AVITO_OAUTH_CONFIG_SRC` + `AVITO_OAUTH_SERVICE_SRC`); §§3-5 (fetchAvitoToken / refreshAccessToken / avitoFetch) still target `AVITO_SERVICE_SRC`. §1 endpoint constants: AVITO_API stays in service + AVITO_OAUTH_URL moved to config + new pin "AVITO_API duplicated byte-for-byte in oauth.service". §2 env accessors retargeted on config. §6 getOAuthConnectUrl retargeted on oauth.service. §7 handleOAuthCallback retargeted on oauth.service (fetchAvitoToken regex now accepts `(deps.)?fetchAvitoToken`). §8 token-leak prevention return shape retargeted. §9 security deferrals: token-encryption + Redis/Arq bans extended to 3 files; crypto-import test rewritten (1 import in oauth.service; 0 in service); directory allowlist flipped to "now contains avito-oauth.*; bans only avito-token". **§10 (NEW, +13 BL-208 pins)**: config exports + oauth.service exports + OAuthDeps with 4 banned identifiers + oauth.service imports from config/shared + no import from avito.service + 6 negative pins on service-side body fragments + 2 DI wrapper shapes + refresh still calls config + oauth.config has no side-effects (8-token `.includes` scan) + AVITO_API byte-for-byte equal. Original 9-section coverage below: 9-section single file: §1 endpoint constants + §2 env accessors (mirror) + §3 fetchAvitoToken request/response + §4 refreshAccessToken (`new \|\| old` refresh rotation + in-place account mutation) + §5 avitoFetch retry-once (**negative pin: `_retry` referenced in EXACTLY 2 places**) + §6 getOAuthConnectUrl (state via randomBytes(24) + 5 URLSearchParams keys + scope literal verbatim) + §7 handleOAuthCallback positional sequence (lookup → DELETE → exchange → profile → upsert) + §8 token-leak prevention (no token/secret interpolation in throws/logs/redirects) + §9 security deferrals (8 banned token-encryption helper names; 7 banned column names scanned across all Prisma migrations; AVITO-TOKEN-ENCRYPT-AT-REST-1 stays planning-only) |
| `backend/test/avito-account.behavior.test.ts` (24 tests, **BL-207 ✅ 2026-06-06**) | 5-section file covering account-status + disconnect extraction. **§1 Module shape (5)**: exports getAccountStatus/disconnectAccount + supabase/text imports from `./avito-shared` + 6 banned identifiers (`avitoFetch/requireActiveAccount/refreshAccessToken/fetchAvitoToken/getOAuthConnectUrl/handleOAuthCallback`) with code-only filter that strips line/block comments + getAccountByUserId private in new module + same helper still in service.ts (used by requireActiveAccount DI) + **both bodies byte-for-byte identical** via whitespace-collapsed equality check. **§2 Service wrappers (3)**: disconnectAccount DI wrapper shape + getAccountStatus DI wrapper shape + 3 negative pins on body fragments (token-null UPDATE chain absent, `connected: Boolean(account[` absent, `hasToken: Boolean(text(account[` absent). **§3 getAccountStatus behaviour (6)**: empty-state 5-key shape exact return literal + connected-state 5-key shape per-field + `hasToken: Boolean(text(account[access_token]))` + **return literal negative pin: must NOT emit access_token/refresh_token keys** + `connected: Boolean(account[is_active])` + 3 text(...) wraps on profile_name/avito_user_id/feed_token. **§4 disconnectAccount behaviour (3)**: UPDATE shape `{is_active: false, access_token: null, refresh_token: null, token_expires_at: null}` + `.eq('user_id', userId)` ownership pin + void return (no `return` keyword in body besides wrapper). **§5 Shared/barrel/source-stability (7)**: supabase + text still in avito-shared.ts + barrel does NOT re-export account functions + does NOT reference `./avito-account.service` + BL-201..BL-206 surfaces still in their modules + 6 OAuth/token surfaces stay in service + no avito-token/oauth files yet + no token encryption + no Redis/Arq. |
| `backend/test/avito-publications.behavior.test.ts` (28 tests, **BL-204 ✅ 2026-06-06**) | 6-section file covering publication-flow extraction: module shape (3) — exports of publishProperty/syncPropertyPrice/getPropertyPublication, upsertPublication import from BL-203B, PublicationsDeps type pin banning 5 OAuth identifiers; service-side wrappers (4) — DI shape for publish/syncPrice + passthrough for getPublication + 3 negative pins on body fragments; publishProperty behaviour (5) — autoload endpoint string, feed URL template, NOT_FOUND throw, syncStatus success/failed branches + AVITO_UPLOAD_FAILED literal, 7-field upsertPublication call shape, return shape; syncPropertyPrice behaviour (5) — update_price endpoint string, joined-select lookup, **exactly-2 AVITO_PUBLICATION_NOT_FOUND throws**, post-call UPDATE shape, return `{success: true}`; getPropertyPublication behaviour (2) — Supabase chain pin + no-DI signature pin; barrel/source-stability carry-overs (9) — barrel does NOT re-export 3 functions, BL-201/202/203A/203B surfaces still in their modules, syncPropertyStats stays in service, 8 OAuth-token surfaces stay, no avito-token/oauth/messages/stats files yet, no token encryption, no Redis/Arq |
| `backend/test/avito-messages.behavior.test.ts` (84 tests after BL-206) | 12-section file. **§§1-11 unchanged** but `SERVICE_SRC` retargeted on `avito-messages.service.ts` after BL-206; new `AVITO_SERVICE_SRC` constant added for negative pins; §1 type flipped to "exported from new module + absent in service"; §9 toIsoOrNow retargeted to `avito-shared.ts`; §11 directory allowlist flipped to "must contain `avito-messages.service.ts`; no avito-token/oauth/account yet". **§12 (NEW, +10 BL-206 pins):** module exports + private helper + shared/clientsService imports + 4 negative service-side pins + DI wrapper shape + barrel non-re-export + BL-201..BL-205 source-of-truth carry-overs + OAuth/account surfaces stay. Original 11-section coverage below: 11-section single file covering ingest path: §1 `AvitoIncomingMessageInput` type contract (3 required + 8 optional; NOT exported — pinned) + §2 controller→service mapping (asText/\|\|null on 8 optional fields + 201-wrap + mirror `asText` + mirror `avitoWebhookAuthorized` + public-route-before-authMiddleware) + §3 account lookup (`avito_user_id` + `is_active=true` + maybeSingle + `AVITO_ACCOUNT_NOT_CONFIGURED` throw + controller cross-pin → 404 unique quirk) + §4 property/publication fallback (gated `!propertyId && propertyExternalId` + tenant-scoped `(account_id, external_item_id)` + narrow select + mirror direct-propertyId-wins) + §5 `findOrCreateClientForIncomingMessage` (private async + phone-first reuse via `(user_id, phone)` + createClient delegation + mirror 3 paths) + §6 client defaults byte-for-byte (`Клиент с Авито` / `+7 (000) 000-00-00` / **synthetic email `avito-${customerId\|\|chatId}@rieltcrm.local`** BL-179 family / `Warm` / Russian notes template) + §7 conversation upsert (13 fields + onConflict `avito_chat_id` + **CRITICAL security pin: `user_id: account.user_id` (negative pin uses lookbehind to exclude legitimate `avito_user_id`)** + `unread_count: 1` documented overwrite quirk + `.select('*').single()` + `AVITO_CONVERSATION_UPSERT_FAILED` throw) + §8 message upsert **idempotency contract** (**onConflict `external_message_id`** + 7 fields + `direction: 'incoming'` hard-pinned + `raw_payload: input` + body `?? null` + mirror duplicate-collapse) + §9 sentAt = `toIsoOrNow(input.sentAt)` reused for both timestamps + §10 return shape `{ conversationId, clientId, propertyId }` exact 3 keys + §11 source-stability carry-overs (no `services/avito/` + 6 banned token-encryption names + 8 banned queue libs + no new ingest-table migrations + BL-197 webhook-auth-before-body + BL-199 token-isolation: zero refs to OAuth/token helpers in ingest body) |

**Documented quirks pinned as carry-overs** (NOT bugs — intentional designs locked):

| # | Quirk | Pinned in |
|---|---|---|
| Q1 | `escapeXml` is NOT idempotent (running twice double-escapes the amp) | avito-xml.behavior |
| Q2 | `feedXml` 404 emits `text/plain "Feed not found"` (mixed content type — BL-196 Q5) | avito-controller.behavior |
| Q3 | `getAccount` never emits 4xx/5xx — defensive empty-state (BL-196 Q4; mirrors analytics BL-194) | avito-controller.behavior |
| Q4 | `ingestIncomingMessage` uniquely maps `AVITO_ACCOUNT_NOT_CONFIGURED` to 404 (other handlers → 409) | avito-controller.behavior |
| Q5 | `toArray` preserves nested arrays because `typeof [] === "object"` | avito-stats.behavior |
| Q6 | `avito.controller` deliberately does NOT adopt the BL-191 `respondError` helper | avito-controller.behavior |
| Q7 | `unread_count: 1` is hard-set on every conversation upsert (NOT incremented) — overwrites any higher prior count silently; no consumer treats it as a true counter today | avito-messages.behavior |
| Q8 | `AvitoIncomingMessageInput` type is intentionally NOT exported — controller uses it implicitly via the service signature only | avito-messages.behavior |

**Future Avito split blocks** (per BL-196 plan, queued in order):
- ~~AVITO-TOKEN-TEST-GAPS-1~~ ✅ BL-199 2026-06-06.
- ~~AVITO-INGEST-TEST-GAPS-1~~ ✅ BL-200 2026-06-06 — **Avito tests-only safety net COMPLETE at 282 tests across 8 files**.
- ~~AVITO-XML-EXTRACT-1~~ ✅ BL-201 2026-06-06 — **first real Avito source extraction**. `escapeXml` (8 LOC) moved to NEW `backend/src/services/avito/avito-xml.utils.ts`; NEW `backend/src/services/avito/index.ts` barrel re-exports only escapeXml; `avito.service.ts` adds `import { escapeXml } from './avito/avito-xml.utils'` and keeps all other functions/exports. 7 `buildFeedXml` interpolation call sites unchanged. 5 affected tests updated: `avito-xml.behavior` mirror retargeted on `avito-xml.utils.ts` + 4 new BL-201 source-scan pins; `avito.contract.test.ts` escapeXml helper test retargeted on the new file; `avito-token.behavior` + `avito-messages.behavior` directory-absent pins relaxed to allowlist `{avito-xml.utils.ts, index.ts}` + negative regex bans on oauth/token/refresh and message/ingest/chat/conversation entries.
- ~~BACKEND-ARCHITECTURE-GUARD-2~~ ✅ BL-211 2026-06-07 — **final tests-only closure block; backend refactor phase #1 CLOSED**. NEW `backend/test/backend-architecture-guard.contract.test.ts` (~470 LOC, +41 tests across 9 sections): §1 Avito split anti-regression (avito.service.ts MUST NOT exist; barrel = canonical surface; controller barrel-only; 11 public surfaces exported — getOAuthConnectUrl/handleOAuthCallback/getAccountStatus/disconnectAccount/importItems/publishProperty/syncPropertyPrice/getPropertyPublication/syncPropertyStats/ingestIncomingMessage/buildFeedXml; composition-only with 10 banned business-logic substrings — no `sb.from(`/`supabase()`/`new URLSearchParams(`/`crypto.randomBytes`/`fetch(`/`isSupabaseConfigured`/`getSupabaseAdmin`/`access_token:`/`AVITO_API`/`AVITO_OAUTH_URL`); no body redefinitions); §2 Avito module boundaries (`AVITO_MODULE_FILES` map of 11 modules with required exports + cross-cutting ownership pins ensuring `fetchAvitoToken`/`refreshAccessToken`/`avitoFetch` live ONLY in token.service; `getOAuthConnectUrl`/`handleOAuthCallback` ONLY in oauth.service; `getAccountStatus`/`disconnectAccount`/`requireActiveAccount`/`getAccountByUserId` ONLY in account.service; `ingestIncomingMessage`/`findOrCreateClientForIncomingMessage` ONLY in messages.service; `syncPropertyStats`/`StatsSummary` ONLY in stats.service; `publishProperty`/`syncPropertyPrice`/`getPropertyPublication` ONLY in publications.service; `importItems`/`upsertPublication`/`replacePropertyPhotos` ONLY in import.service; 4 mappers ONLY in import.mapper; `buildFeedXml`/`getAccountByFeedToken` ONLY in feed.service; `escapeXml` ONLY in xml.utils); §3 controller → service architecture (no `@prisma/client` direct imports across all 11 controllers; no `utils/prisma` outside `PRISMA_ALLOWLIST = {auth.controller.ts}`; avito.controller does NOT import from `services/avito/avito-*` per-module paths — barrel only); §4 scheduler architecture (wiring-only — `scheduler.ts` imports cron + scheduler-service jobs; no `prisma`/`utils/prisma`/`@prisma/client`; no direct `telegram.service` import; no inline `prisma.<model>.<crud>(` calls; 3 cron literals `'0 * * * *'`/`'0 10 * * *'`/`'0 9 * * *'` preserved); §5 error handling architecture (`error.middleware.ts` exists with `errorMiddleware` export; `app.ts` imports + mounts `app.use(errorMiddleware)` **exactly once**; no inline 4-arg `app.use((err, req, res, next))`; `respond-error.ts` helper exists with `respondError` + `respondValidationError`; `tasks.controller.ts` adopts both helpers); §6 no accidental security phase (project-wide sweep of entire `backend/src/` for 8 token-encryption helper names — `encryptToken`/`decryptToken`/`encryptApiKey`/`decryptApiKey`/`tokenCipher`/`apiKeyCipher`/`KMS_KEY_ID`/`AES_GCM_KEY` — + 5 banned column names in migrations + 4 API-key-cipher column names); §7 no accidental queue/AI Runtime phase (project-wide sweep for 8 queue library imports — `redis`/`ioredis`/`bull`/`bullmq`/`kue`/`bee-queue`/`arq`/`@redis/` — + no `workers/` directory + no `runAiTask`/`promptRegistry`/`schemaRegistry`/`getAiTaskStatus` function/const definitions); §8 no direct AI provider calls from controllers (6 banned imports — `@anthropic-ai/sdk`/`anthropic`/`openai`/`aiModelRouter`/`aiProviderCost`/`claude.service` — scanned across all controllers); §9 Prisma/migration sanity (no `encryptedToken`/`tokenCipher`/`cipherText` model surfaces in `schema.prisma`; controllers outside `PRISMA_ALLOWLIST` do NOT call `prisma.<model>.<crud>(` via regex `/\bprisma\.[a-zA-Z_]+\.(?:findMany|findFirst|findUnique|create|update|delete|upsert|count|aggregate)\s*\(/g`). **Где guard duplicates an earlier per-block test (BL-191 respond-error, BL-192 errorMiddleware mount count, BL-195 cron literals, BL-210 anti-zombie), the duplication is intentional** — this file is the high-level architecture gate that closes the BL-188..BL-210 sequence. **0 runtime source changes; no new dependencies; uses existing `node:test` + `assert` pattern.** Validation: backend **1375 → 1416/1416 (+41)**, gateway 31/31, frontend build clean 606ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Backend refactor phase #1 CLOSED.** Architecture is now gated by source-scan tests at every level: Avito split (BL-201..BL-210) + Tasks service/validator extraction (BL-189/BL-190) + respond-error helper (BL-191) + global error middleware (BL-192) + error catch cleanup (BL-193) + scheduler unit-testability (BL-195) + BL-211 high-level gates.
- ~~AVITO-BARREL-CLEANUP-1~~ ✅ BL-210 2026-06-07 — **Avito BL-196 split sequence FINALIZED**. Mechanical cleanup, Option A from prompt: DELETED `backend/src/services/avito.service.ts` (god-object, ~189 LOC after BL-209 shrinkage from the original ~846 LOC). Widened `backend/src/services/avito/index.ts` (8 → ~90 LOC) into the canonical public surface: same 6 pure re-exports (BL-201/202/203A) + 10 composition wrappers (DI for handleOAuthCallback + 4 import/publish/syncPrice/syncStats wrappers; passthrough for getOAuthConnectUrl/getAccountStatus/disconnectAccount/getPropertyPublication/ingestIncomingMessage) + AvitoIncomingMessageInput type re-export. Consolidated `requireActiveAccount` + private `getAccountByUserId` into `backend/src/services/avito/avito-account.service.ts` (BL-207 Option-A duplicate gone — single canonical home). Controller `backend/src/controllers/avito.controller.ts` import path changed to `'../services/avito'`; all `avitoService.<name>(...)` call sites unchanged. 11 tests retargeted: `AVITO_SERVICE_SRC` reads `services/avito/index.ts`; 10 obsolete BL-207..BL-209 interim invariants flipped to BL-210 reality; wrapper-import-path regexes bulk-rewritten `./avito/<module>` → `./<module>` (barrel-internal paths); `avito.contract.test.ts` sb.from threshold flipped from `>= 1` to `=== 0`; `security-hardening.contract.test.ts` PINNED DEFERRED — AVITO-TOKEN-ENCRYPT-AT-REST-1 retargeted onto the barrel for the no-encryption-helper scan. **3 new BL-210 guard tests**: anti-zombie (avito.service.ts MUST NOT exist) + canonical controller import (banned `../services/avito.service`) + no business logic in barrel (composition-only). Original 846-LOC god-object **gone**; new public path = `import * as avitoService from 'services/avito'`.
- ~~AVITO-TOKEN-EXTRACT-1~~ ✅ BL-209 2026-06-06 — **tenth and FINAL extraction; token exchange + refresh + avitoFetch chain**. Most security-sensitive block. NEW `backend/src/services/avito/avito-token.service.ts` (~95 LOC) exports `fetchAvitoToken(params)` + `refreshAccessToken(account)` + `avitoFetch(account, path, init?, _retry=true)` byte-for-byte. AVITO_API duplicated byte-for-byte across token.service + oauth.service (pinned via match-and-compare). No DI factory — the 3 functions form a closed chain. avito.service.ts removes the AVITO_API const + 3 function bodies (~77 LOC) + the BL-208 `import { getClientId, getClientSecret, getOAuthRedirectUri }` (refreshAccessToken moved out of service); adds `import { fetchAvitoToken, avitoFetch } from './avito/avito-token.service'`. **5 wrappers unchanged** — they still inject `{ fetchAvitoToken }` for handleOAuthCallback and `{ requireActiveAccount, avitoFetch }` for the 4 DI factories; only the source of `fetchAvitoToken` and `avitoFetch` changed. `requireActiveAccount` + private `getAccountByUserId` remain in service.ts as DI scaffolding. **service.ts shrinks from ~265 LOC to ~125 LOC** — purely thin wrappers + private DI scaffolding + 4 still-orphaned utility helpers (left per BL-205/BL-207 precedent). Barrel unchanged (6 static exports). 9 tests modified (+10 BL-209 pins in `avito-token.behavior.test.ts` §11; the 22 source-scans in §§3-5 retargeted on the new module; allowlists across xml/account/publications/messages/stats/import tests updated; `security-hardening.contract.test.ts` pinned-deferral retargeted onto token.service + oauth.service). **🎉 Avito BL-196 split sequence COMPLETE: 10/10 extraction blocks done.** Token exchange + refresh + Authorization Bearer + retry-once contract preserved byte-for-byte.
- ~~AVITO-OAUTH-EXTRACT-1~~ ✅ BL-208 2026-06-06 — **ninth extraction; OAuth connect/callback**. Security-sensitive. **2-module split**: NEW `backend/src/services/avito/avito-oauth.config.ts` (~28 LOC, exports AVITO_OAUTH_URL + getClientId/getClientSecret/getOAuthRedirectUri env-var accessors byte-for-byte; pure config — no I/O, no side-effects, pinned via 8-token `.includes` scan) + NEW `backend/src/services/avito/avito-oauth.service.ts` (~110 LOC, exports getOAuthConnectUrl + handleOAuthCallback + OAuthDeps type). Function bodies copied byte-for-byte. **DI factory** for handleOAuthCallback: `fetchAvitoToken` stays in service (bound to refresh/avitoFetch chain), injected via `{ fetchAvitoToken }` deps. getOAuthConnectUrl static-style wrapper. **AVITO_API duplicated** byte-for-byte across both files (match-and-compare pin). avito.service.ts removes 4 function bodies + `AVITO_OAUTH_URL` const + the now-orphaned `import crypto` + adds 4 named imports + 2 thin wrappers preserving public signatures. `refreshAccessToken` still imports `getClientId`/`getClientSecret` from the config module. Barrel unchanged (6 static exports). 6 tests modified: avito-token.behavior gains 13 new BL-208 pins in §10 (config + service exports + OAuthDeps with 4 banned identifiers + imports from config/shared + 6 negative pins on service-side body fragments + 2 DI wrapper shapes + refresh still calls config + oauth.config purity + AVITO_API equality); avito.contract.test.ts 3 OAuth source-scan tests retargeted on new module + sb.from threshold lowered from `>= 7` to `>= 2`; avito-xml.behavior directory allowlist expanded to 12 files; avito-account.behavior + avito-publications.behavior + avito-messages.behavior "no avito-* yet" pins trimmed to "no avito-token yet". **OAuth scope literal** byte-for-byte preserved (owner-forbidden change). **State generation** (`crypto.randomBytes(24).toString('hex')`), **15-min TTL cleanup**, **state lookup → delete → token exchange → profile fetch → upsert sequencing**, **7-field upsert + onConflict 'user_id'**, and **return shape `{userId, avitoUserId, profileName}` only** (no token leak) all preserved. **Avito split progress: 9/10 extraction blocks done.**
- ~~AVITO-ACCOUNT-EXTRACT-1~~ ✅ BL-207 2026-06-06 — **eighth extraction; account status + disconnect**. `getAccountStatus` (~13 LOC body) + `disconnectAccount` (~12 LOC body) moved to NEW `backend/src/services/avito/avito-account.service.ts` (~45 LOC). Imports `supabase`/`text` from BL-203B shared. **Option A** for `getAccountByUserId`: private inlined copy in the new module (used by `getAccountStatus`); the service-side copy stays because `requireActiveAccount` (DI-injected into 4 wrappers) still calls it. Both copies pinned byte-for-byte equal by a collapsed-whitespace string-compare source-scan test. No DI factory needed — both functions are standalone. avito.service.ts removes the 2 function bodies + adds 2-name import + 2 thin wrappers preserving public signatures. Barrel unchanged (6 static exports). NEW `test/avito-account.behavior.test.ts` (~250 LOC, **24 tests** across 5 sections: module shape + service wrappers + getAccountStatus 6 pins + disconnectAccount 3 pins + shared/barrel/source-stability carry-overs). 4 carry-over tests modified (avito-xml directory allowlist expanded to 10 files; avito-publications "no avito-* yet" pin trimmed; avito-messages §11 directory pin relaxed; avito.contract.test.ts sb.from threshold lowered from `>= 8` to `>= 7` + disconnectAccount source-scan test retargeted on the new module). **Token-leak prevention** pinned negatively (getAccountStatus return literal must NOT emit access_token/refresh_token); `hasToken: Boolean(text(account[access_token]))` preserved (presence-only flag, never the raw token). **Avito split progress: 8/10 extraction blocks done.**
- ~~AVITO-MESSAGES-EXTRACT-1~~ ✅ BL-206 2026-06-06 — **seventh extraction; incoming-message ingest**. `ingestIncomingMessage` (~70 LOC body) + private `findOrCreateClientForIncomingMessage` (~28 LOC) + `AvitoIncomingMessageInput` type (13 LOC) moved to NEW `backend/src/services/avito/avito-messages.service.ts` (~125 LOC). Imports `supabase`/`toIsoOrNow` from BL-203B shared + `clientsService` from `../clients.service`. **No DI factory needed** — ingest is webhook-driven; uses its own `avito_accounts.eq('avito_user_id', input.avitoUserId)` lookup; does NOT call `requireActiveAccount`/`avitoFetch`. The 3-line wrapper in service.ts is purely for back-compat + to keep contract-test `export async function` count ≥ 10. avito.service.ts removes type + both function bodies + the now-unused `clientsService` import; adds 2-name import (function alias + type) + 3-line back-compat wrapper preserving public path `avitoService.ingestIncomingMessage(input)`. Barrel unchanged (6 static exports). 4 tests modified (avito-messages.behavior `SERVICE_SRC` retargeted on new module + new `AVITO_SERVICE_SRC` constant for negative pins + §1 type test flipped + §9 toIsoOrNow retargeted on shared + §11 directory allowlist flipped + token/queue bans extended to both files + **+10 NEW BL-206 pins in §12**; avito-xml.behavior directory allowlist expanded to 9 files; avito-publications.behavior "no avito-* yet" pin trimmed; avito.contract.test.ts ingestIncomingMessage userId pin retargeted on new module). Idempotency contract (`onConflict: 'external_message_id'`), unread_count: 1 overwrite quirk (Q7), synthetic email family, AVITO_ACCOUNT_NOT_CONFIGURED throw, and userId-from-account security invariant all preserved. **Avito split progress: 7/10 extraction blocks done.**
- ~~AVITO-STATS-EXTRACT-1~~ ✅ BL-205 2026-06-06 — **sixth extraction; stats sync function**. `syncPropertyStats` (~65 LOC body) + private `StatsSummary` type (8 LOC) moved to NEW `backend/src/services/avito/avito-stats.service.ts` (~100 LOC). Re-uses BL-203B shared helpers (`supabase`/`text`/`numberOrZero`/`toArray`). Exports `StatsSummary` type and `StatsDeps` type alias `{ requireActiveAccount, avitoFetch }` mirroring BL-203B `ImportDeps`/BL-204 `PublicationsDeps`. DI factory pattern. avito.service.ts removes `StatsSummary` type + `syncPropertyStats` body; adds 1 import + 3-line DI wrapper preserving public signature `syncPropertyStats(userId, propertyId, periodDays)`. Barrel unchanged (6 static exports); syncPropertyStats not re-exported (DI wrapper doesn't fit static re-export). 3 tests modified (avito-stats.behavior: 16 source-scan tests retargeted on `AVITO_STATS_SRC` + 11 new BL-205 positive pins in new section 7; avito-xml.behavior: directory allowlist expanded to 8 files; avito-publications.behavior: "no avito-stats yet" pin trimmed). `AVITO_PUBLICATION_NOT_FOUND` count tightened from `>= 2` to `=== 2` (both throws now live in the same module). **Avito split progress: 6/10 extraction blocks done.**
- ~~AVITO-PUBLICATIONS-EXTRACT-1~~ ✅ BL-204 2026-06-06 — **fifth extraction; publication-flow surfaces**. `publishProperty` (~37 LOC body) + `syncPropertyPrice` (~30 LOC body) + `getPropertyPublication` (~10 LOC body) moved to NEW `backend/src/services/avito/avito-publications.service.ts` (~110 LOC). Re-uses BL-203B `upsertPublication` from import.service + `supabase`/`text` from shared. Exports `PublicationsDeps` type alias `{ requireActiveAccount, avitoFetch }` mirroring BL-203B `ImportDeps`. DI factory pattern for publishProperty + syncPropertyPrice (OAuth-coupled); passthrough for getPropertyPublication (no OAuth coupling). avito.service.ts removes 3 function bodies (~83 LOC) + now-unused `upsertPublication` import; adds 3-name import + 3 thin wrappers preserving public signatures `publishProperty(userId, propertyId, apiBaseUrl)` / `syncPropertyPrice(userId, propertyId)` / `getPropertyPublication(userId, propertyId)`. Barrel `services/avito/index.ts` unchanged (6 static re-exports); publication functions NOT re-exported, consistent with BL-203B importItems pattern. NEW `test/avito-publications.behavior.test.ts` (~280 LOC, **28 tests**) covering module shape + service-side wrappers + per-function behaviour pins (endpoint strings, return shapes, throw counts) + barrel/source-stability carry-overs. `avito-xml.behavior.test.ts` directory allowlist expanded to 7 files; `avito-import.behavior.test.ts` BL-203B "service re-imports upsertPublication" pin flipped to "publications module imports it directly". **Avito split progress: 5/10 extraction blocks done.**
- ~~AVITO-IMPORT-SERVICE-EXTRACT-1~~ ✅ BL-203B 2026-06-06 — **fourth extraction; import service + shared helpers**. Completes the import path split begun in BL-203A. `importItems` body (~70 LOC) + `upsertPublication` (~32 LOC) + private `replacePropertyPhotos` (~15 LOC) moved to NEW `backend/src/services/avito/avito-import.service.ts` (~140 LOC). NEW `backend/src/services/avito/avito-shared.ts` (~30 LOC) exports 5 helpers byte-for-byte from avito.service.ts (`supabase`/`text`/`numberOrZero`/`toIsoOrNow`/`toArray`) — the threshold of 3+ extracted modules sharing the same helpers has been reached. **DI factory pattern** for `importItems`: signature changes to `(userId, deps: ImportDeps)`; avito.service.ts keeps a 3-line wrapper that injects `{ requireActiveAccount, avitoFetch }` so OAuth-coupled privates stay in service and the public path `avitoService.importItems(userId)` is unchanged. `ImportDeps` type alias is exported and source-scan-pinned with 5 banned OAuth identifiers. avito-feed.service.ts + avito-import.mapper.ts refactored to import from shared (deduplicates BL-202 + BL-203A inlined copies). avito.service.ts re-imports `upsertPublication` back because `publishProperty` still calls it. Barrel `services/avito/index.ts` unchanged (still 6 static exports: escapeXml + buildFeedXml + 4 mappers); importItems not re-exported because DI wrapper doesn't fit static re-export shape. 3 tests modified (avito-import.behavior: 3 BL-203A pins replaced with 8 BL-203B pins; avito-xml.behavior: directory allowlist expanded to 6 files, "still owns" list to 14 functions; avito.contract: 2 tests retargeted on avito-import.service.ts). `requireActiveAccount` + `avitoFetch` + all OAuth/token/refresh code remain in avito.service.ts. **Avito split progress: 4/10 extraction blocks done.**
- ~~AVITO-IMPORT-MAPPER-EXTRACT-1~~ ✅ BL-203A 2026-06-06 — **third extraction; pure import mapper helpers**. Four leaf-pure helpers (`propertyTypeFromAvito`/`listingCategoryFromAvito`/`collectImageUrls`/`normalizeAvitoItem`) moved byte-for-byte to NEW `backend/src/services/avito/avito-import.mapper.ts` (~90 LOC, 3 inlined private helpers `text()`/`numberOrZero()`/`toArray()`). `avito.service.ts` removes 4 mapper bodies (~68 LOC) and adds `import { normalizeAvitoItem } from './avito/avito-import.mapper'` so the unchanged `importItems` body still resolves. `text()`/`numberOrZero()`/`toArray()` stay in service (still used by ~14 other functions). Barrel grew from 2 to 6 exports across 3 source modules (escapeXml + buildFeedXml + 4 mappers); 16 banned identifiers + 6 banned `./avito-*` paths (now `./avito-import.service` + `./avito-import.repo` instead of broad `./avito-import`). 3 tests modified (avito-import.behavior section 5 source-scan retargeted on `AVITO_IMPORT_MAPPER_SRC` + 7 new BL-203A positive pins in new section 6; avito-xml.behavior directory allowlist expanded to `{avito-xml.utils.ts, avito-feed.service.ts, avito-import.mapper.ts, index.ts}`; avito-feed.behavior ban list updated). **importItems / upsertPublication / replacePropertyPhotos / avitoFetch all remain in avito.service.ts** — BL-203B will move them. **Avito split progress: 3/9 extraction blocks done (now ~3/10 with the BL-203 split into A/B).**
- ~~AVITO-FEED-EXTRACT-1~~ ✅ BL-202 2026-06-06 — **second extraction; feed XML generation**. `buildFeedXml` (export async, ~73 LOC body) + private `getAccountByFeedToken` (single caller — moved alongside) extracted to NEW `backend/src/services/avito/avito-feed.service.ts` (~108 LOC total). 2 inlined private helpers `supabase()` + `text()` (~7 LOC) — inlining justified at the 2nd extraction; dedicated `services/avito/avito-shared.ts` becomes worthwhile from BL-203 onward when 3+ files share helpers. Feed module imports `escapeXml` from `./avito-xml.utils` (BL-201 carry). `avito.service.ts` removes both function bodies + the BL-201 `escapeXml` import (no longer used locally) + adds top-of-file `export { buildFeedXml } from './avito/avito-feed.service'` back-compat re-export so `avito.controller.ts:185` `avitoService.buildFeedXml(...)` keeps resolving via the same module path. Barrel updated to export `{escapeXml, buildFeedXml}` only (16 banned identifiers + 6 banned `./avito-*` paths pinned). XML wire format byte-for-byte preserved. 3 tests modified, 2 unchanged: `avito-feed.behavior` section 4 source-scan retargeted on new `AVITO_FEED_SRC` + 7 NEW BL-202 positive pins in section 5; `avito-xml.behavior` directory allowlist expanded to `{avito-xml.utils.ts, avito-feed.service.ts, index.ts}` + "still owns the larger surfaces" list reduced from 14 to 13 functions; `avito.contract.test.ts` 3 buildFeedXml/getAccountByFeedToken tests retargeted to read the new file; `avito-token.behavior` + `avito-messages.behavior` UNCHANGED (already extraction-tolerant via regex bans). **Avito split progress: 2/9 extraction blocks done.**
- AVITO-XML-EXTRACT-1 → AVITO-FEED-EXTRACT-1 → AVITO-IMPORT-EXTRACT-1 → AVITO-PUBLICATIONS-EXTRACT-1 → AVITO-STATS-EXTRACT-1 → AVITO-MESSAGES-EXTRACT-1.
- AVITO-OAUTH-EXTRACT-1 + AVITO-TOKEN-EXTRACT-1 — **security-sensitive, owner approval required**.
- AVITO-BARREL-CLEANUP-1 — finalise.
- **AVITO-TOKEN-ENCRYPT-AT-REST-1** — security migration, deferred (Section 17 do-not-touch).

---

## 13. Error handling rules

### Слои

1. **Validation error** (400) — controller catches `*_INVALID` error code, returns русское `error.message`. Никогда не возвращай 500 на validation.
2. **Ownership error** (404 или 403) — service throws `CLIENT_NOT_OWNED` / `DEAL_NOT_OWNED` etc. Controller отвечает 404 (не 403!) чтобы не leak existence другой записи.
3. **Auth error** (401) — middleware-уровне. Контроллер сам не возвращает 401 (кроме `/api/auth/*` где это intentional).
4. **Admin error** (403) — `isAdminMiddleware` отвечает 403 'Forbidden'.
5. **Rate-limit error** (429) — express-rate-limit отвечает русским сообщением.
6. **CORS error** — `cors` middleware throws → ловится глобальным error handler → 500. Это OK для CORS.
7. **Unhandled error** (500) — глобальный error middleware **`backend/src/middleware/error.middleware.ts`** (formalised в GLOBAL-ERROR-MIDDLEWARE-1 / BL-192; раньше был inline catch-all на `app.ts:171`). Mounted последним в `app.ts` (after static + SPA fallback) через `app.use(errorMiddleware)`. Logs через `winston` (`logger.error({ message, stack, url, method })`) + returns `'Внутренняя ошибка сервера'` через `respondError(res, 500, …)`. **Никогда не leak stack trace** клиенту — pinned by source-scan тестами в `global-error-middleware.contract.test.ts`, `backend-contract-hardening.contract.test.ts` и `properties-photo-save.contract.test.ts`. Defensive `if (res.headersSent) return next(err)` guard защищает от "Cannot set headers after they are sent" crashes.

### Shared response helper (CONTROLLER-ERROR-ENVELOPE-1 / BL-191, 2026-06-05)

Чтобы будущие endpoint-ы не drift-or-bikeshed envelope shapes, заведён **shared helper** `backend/src/utils/respond-error.ts`:

```ts
// Bare { error: message }
respondError(res, status, message)
// Auth-style { error: message, code }
respondError(res, status, message, { code })
// Tasks-style 400 { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details }
respondValidationError(res, details)
```

Helper **по умолчанию** emits bare `{ error: message }` (most-common shape today) — caller opts into `code` через `{ code }`. Это keeps wire format identical для всех existing routes и не forces новые поля.

**Adoption scope BL-191:** only `tasks.controller.ts`. Все 7 hand-written error responses → helper; wire format byte-for-byte preserved (caught by `backend/test/controller-error-envelope.contract.test.ts` 15 source-scan tests).

**Remaining adoption scope (future blocks):**

| Controller | Why not yet | Block |
|---|---|---|
| `clients.controller.ts` / `deals.controller.ts` / `properties.controller.ts` | используют inline `validationMessage()` helper для русских validation translations — нужен tighter migration plan для preservation of message texts | CONTROLLER-ERROR-ENVELOPE-1B |
| `auth.controller.ts` | do-not-touch constraint (auth surface frozen) | requires owner approval |
| `telegram.controller.ts` | bot runtime do-not-touch constraint; many bot routes с custom `messageForError(err)` | requires bot-team review |
| `avito.controller.ts` | mixed JSON + text/plain responses (XML feed); integration runtime do-not-touch | requires Avito-team review |

**Что НЕ делает BL-191:**

- Не вводит global error middleware (это BL-192). Существующий single catch-all `app.use((err, req, res, next))` at `app.ts:171` остаётся единственным — pinned by `controller-error-envelope.contract.test.ts` test "app.ts still has exactly ONE four-arg error middleware".
- Не меняет controller try/catch structure.
- Не добавляет required fields в existing envelopes.

### Future blocks

- **GLOBAL-ERROR-MIDDLEWARE-1 (BL-192) ✅ done 2026-06-05** — formalised inline `app.ts` catch-all as named middleware `backend/src/middleware/error.middleware.ts`. Wire format byte-for-byte preserved (`500 { error: 'Внутренняя ошибка сервера' }`); defensive `headersSent → next(err)` guard added; no semantic mapping introduced (TASK_NOT_FOUND etc. still mapped in controllers). 18 source-scan tests pin all invariants. Backend 916 → 934.
- **ERROR-CATCH-CLEANUP-1 (BL-193) ✅ done 2026-06-05** — first pass, scoped to `tasks.controller.ts` only. Strategy chosen: **Option B (local helper, no `next(err)`)** because routing 500s через `errorMiddleware` would change the per-handler text (`'Failed to fetch tasks'` etc.) into the generic `'Внутренняя ошибка сервера'` — forbidden by the BL-193 prompt. New local helper `handleUnexpectedTaskError(res, message, err)` collapses the 4 duplicated `logger.error / respondError(500, ...)` catch tails. Semantic branches (TaskValidationError, TITLE_REQUIRED, DEAL/CLIENT/TASK_NOT_FOUND) untouched; errorMiddleware untouched; 10 other controllers untouched. Backend 934 → 955. **Future ERROR-CATCH-CLEANUP-1B** can revisit Option A (next(err) → errorMiddleware) — but only after a coordinated wire-format decision lets us collapse the per-handler 500 texts into a single generic message. Owner approval required first.
- **CONTROLLER-ERROR-ENVELOPE-1B** — adopt `respondError` in clients / deals / properties controllers, replacing inline `validationMessage()` indirection while preserving every Russian translation byte-for-byte.

### Logging

- Используй `import { logger } from '../utils/logger'`, не `console.log`
- Levels: `error` для exceptions, `warn` для подозрительных событий, `info` для startup/shutdown, `debug` для AUTH_DEBUG
- **Никогда не логировать** (см. `telegram-intake.contract.test.ts:463`):
  - Template-literal interpolation секретов: `` console.error(`... ${SECRET} ...`) ``
  - Direct env access: `console.log(process.env.SECRET)`
  - Bare `token` / `secret` identifiers: `console.log(token, ...)`
- **Можно** логировать startup validation: `console.error('TELEGRAM_BOT_SECRET is required')` (не value, а fact что отсутствует)
- **После SECURITY-HARDENING-1A (2026-06-04):** правило ужесточено до **0 `console.*` calls** в backend runtime tree (`src/routes`, `src/controllers`, `src/services`, `src/middleware`). Защищено source-scan тестом `backend/test/security-hardening.contract.test.ts`. Все логи — через `logger` (winston). Convention: `logger.error('[scope] message', err)`. Pattern примеры: `scheduler.ts` (cron logs), `audit-log.service.ts`, `analytics/avito/telegram` controllers.

### Error messages

- Все user-facing messages на **русском**
- Generic: `'Внутренняя ошибка сервера'`, `'Unauthorized'`, `'Forbidden'`, `'Не найдено'`
- Validation: конкретное поле + причина (`'Полное имя должно быть от 2 до 100 символов'`)
- **Не** возвращать русский текст с английскими backend-кодами в продакшн response (только в логах/dev)

---

## 14. Tests strategy

### Test typology

| Тип | Pattern | Примеры |
|---|---|---|
| **Service unit** | Mock prisma client, проверить логику service-функции | `ai-credits.service.test.ts`, `adminAiFinance.service.test.ts`, `aiProviderCost.service.test.ts` |
| **Controller** | HTTP-level через supertest, проверить status/body | `tasks.controller.test.ts`, `admin-billing.test.ts` |
| **Ownership** | Контролируемая Prisma + проверка изоляции по userId | `clients.ownership.test.ts`, `deals.ownership.test.ts`, `properties.ownership.test.ts`, `tasks.ownership.test.ts` |
| **Contract** | Source-scan (regex over file content) — фиксирует код-инварианты без runtime | `auth.contract.test.ts`, `clients.contract.test.ts`, `deals.contract.test.ts`, `properties.contract.test.ts`, `ai-ledger.contract.test.ts`, `telegram-intake.contract.test.ts`, `deploy-hardening.contract.test.ts` |
| **Utility** | Pure functions | `audit-log.service.test.ts`, `frontend-dist.test.ts`, `telegramInitData.test.ts`, `gateway-signing.test.ts` |

### Baseline

```bash
npm test --workspace backend   # 412/412 pass (DEPLOY-HARDENING-1 baseline)
cd eu-gateway && npm test      # 31/31 pass
```

### Required validation перед commit (backend changes)

1. `npm test --workspace backend` — обязательно
2. `npm run build --workspace backend` — type-check
3. `npm run build --workspace frontend` — если касались shared contracts (API shape, error codes которые читает фронт)
4. `cd eu-gateway && npm test` — если касались signing или predeploy
5. `npm run predeploy:local` (или `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local`) — оркестрирует всё выше + branch/drift/scan checks

### Source-scan contract test pattern

Используй для locked-in инвариантов которые легко регрессировать (URL hardcoding, secret logging, business logic in routes etc.). Пример: `deploy-hardening.contract.test.ts` (6 tests), `telegram-intake.contract.test.ts:441-503` (URL hardcoding + secret logging guards), `ai-ledger.contract.test.ts` (29 tests).

```ts
// Template
import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

const BACKEND_ROOT = path.join(__dirname, '..')

test('runtime файл не содержит запрещённый паттерн', () => {
  const src = fs.readFileSync(path.join(BACKEND_ROOT, 'src/some-file.ts'), 'utf8')
  assert.ok(!/forbidden_pattern/.test(src), 'reason')
})
```

### Ownership test pattern

Для каждой mutation/read endpoint:
1. Create user A + user B
2. Create entity owned by A
3. Verify B's request returns 404 (not 403)
4. Verify A's request succeeds

### Finance invariant test pattern

`ai-ledger.contract.test.ts` — locks:
- 5 mutation paths и их shape
- Decimal precision (providerCostUsd, providerCostRub)
- Atomic transactions
- updateMany anti-race
- callStatus values
- creditsBalanceAfter consistency

Никогда не туши эти тесты без явного approval. Если тест ломается — это **money-critical regression**, не "тест устарел".

---

## 15. Deploy / staging assumptions

### Branches → environments

| Branch | Environment | URL | Auto-deploy |
|---|---|---|---|
| `dev` | Staging | `https://staging.evometr.ru` | Coolify auto-deploy on push |
| `main` | Production | `https://comisio.ru` + `https://www.comisio.ru` | Coolify auto-deploy на push (с явным approval) |
| feature branches | Локально | localhost | manual |

### Rules

1. **`main`** — touch только с явным owner approval. `git push origin main` = production deploy.
2. **`dev`** — обычный рабочий branch для агентов; auto-deploy в staging — OK для тестирования.
3. **Никаких force-push** в main; force-push в dev только если уверен что никто не работает параллельно.
4. **Никаких `--no-verify`** при commit (hooks важны для drift detection).
5. **Никакого `--no-gpg-sign`** (signing требуется).
6. **CORS allowlist** — safe defaults включают staging + prod + localhost; `FRONTEND_URL` env extends; **никаких hardcoded test.evometr.ru** (закрыто DEPLOY-HARDENING-1).
7. **Telegram bot prod env** — `CRM_API_URL` должен включать `/api`; `NODE_OPTIONS=--dns-result-order=ipv4first` (production rollout gotcha, см. memory).
8. **Smoke check** после deploy: `BASE_URL=https://staging.evometr.ru bash backend/scripts/smoke-check.sh` (или prod URL).

### Backend ENV (правила, не значения)

| Env | Required в production | Назначение |
|---|---|---|
| `NODE_ENV` | yes | `production` / `development` / `test` |
| `PORT` | yes | Backend port |
| `HOST` | yes | Backend bind host |
| `DATABASE_URL` | yes | Postgres connection |
| `JWT_SECRET` | yes (≥32 chars) | Validated в `config/env.ts` |
| `FRONTEND_URL` | recommended | Comma-separated CORS extension; staging: `https://staging.evometr.ru`; prod: `https://comisio.ru,https://www.comisio.ru` |
| `ADMIN_EMAILS` | yes | Comma-separated admin emails |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `TELEGRAM_BOT_USERNAME` | yes if Telegram on | — |
| `AVITO_CLIENT_ID`, `AVITO_CLIENT_SECRET`, `AVITO_WEBHOOK_SECRET` | yes if Avito on | — |
| `AI_GATEWAY_ORIGIN` | recommended | CSP `connectSrc`; default `https://*.evometr.ru` |
| `AI_GATEWAY_SHARED_SECRET` | yes if AI on | HMAC secret для подписи requests на EU gateway |
| `ANTHROPIC_API_KEY` | **ONLY** на EU gateway | Никогда не в RU backend env |
| `USE_SUPABASE_AUTH` | optional | Legacy; default `false`; future cleanup BL-156 |
| `SMTP_*` | yes if email on | nodemailer |
| `LOG_LEVEL` | optional | `info` default |
| `AUTH_DEBUG` | optional | `true` для verbose auth логов |
| `SERVE_FRONTEND` | yes для single-process deploy | `true` — backend сервит frontend dist |

Никогда не commit-и `.env`. `.env.example` — единственный committed env template.

### Deploy workflow

`.github/workflows/deploy.yml` — env-driven через Coolify webhook UUID (никаких hardcoded URLs в workflow). `dev` push → triggers Coolify staging redeploy webhook. `main` push → triggers production webhook.

---

## 16. How to add a new backend feature

Step-by-step чеклист. **Используй буквально** при добавлении нового endpoint.

### 1. Define entity / use-case

- Какую entity создаёт/читает/мутирует?
- Кто owner — user (95% случаев) или admin?
- Public route или auth-required?

### 2. Check Prisma schema

- Существующая модель имеет нужные поля?
- Если нужен **новый field/model/index** — **STOP**. Schema change = отдельный блок, требует owner approval. Не миксуй schema change с фичей.

### 3. Add Zod schema (validator)

- Если entity уже использует `validate(Schema)` middleware (паттерн A — auth/tasks):
  - Добавь `<Name>Schema` в `validators/schemas.ts`
- Если entity использует `validateXxxBody()` (паттерн B — clients/deals/properties):
  - Добавь функцию в `validators/<entity>.validator.ts`
- Для нового entity — предпочитай **паттерн A** (см. Section 6)

### 4. Add service function

```ts
// services/<entity>.service.ts
export async function createSomething({ userId, ...data }: CreateParams) {
  // 1. Resolve/validate cross-entity refs through ownership.ts
  const clientId = await resolveOwnedClientId(data.clientId, userId)
  // 2. Prisma call within try or transaction
  const row = await prisma.something.create({
    data: { userId, clientId, ...data },
  })
  // 3. Map DB row → DTO
  return mapSomethingRow(row)
}
```

**Rules:**
- WHERE clauses всегда содержат `userId` (если не admin route)
- Cross-entity ownership через `assert*Owned` / `resolveOwned*Id`
- `prisma.$transaction` для multi-step мутаций
- Mapping функция возвращает API-shape (camelCase), не Prisma row directly

### 5. Add controller

```ts
// controllers/<entity>.controller.ts
export async function create(req: AuthRequest, res: Response) {
  try {
    const userId = req.userId!
    // 5a. Validation (паттерн A — body уже валидирован middleware, just cast)
    //     или (паттерн B — explicit call)
    const body = validateCreateSomethingBody(req.body)
    const result = await somethingService.createSomething({ userId, ...body })
    res.status(201).json(result)
  } catch (err: unknown) {
    if (err instanceof Error && err.message.endsWith('_INVALID')) {
      res.status(400).json({ error: validationMessage(err.message) })
      return
    }
    if (err instanceof Error && err.message.endsWith('_NOT_OWNED')) {
      res.status(404).json({ error: 'Не найдено' })
      return
    }
    logger.error({ err, action: 'create-something' })
    res.status(500).json({ error: 'Внутренняя ошибка сервера' })
  }
}
```

### 6. Add route

```ts
// routes/<entity>.routes.ts
const router = Router()
router.use(authMiddleware)  // или explicit per-route
router.post('/', validate(CreateSomethingSchema), somethingController.create)
//                ↑ паттерн A — здесь  ↑
```

Не забудь wire-up в `app.ts`:
```ts
import somethingRoutes from './routes/something.routes'
app.use('/api/something', somethingRoutes)
```

### 7. Add tests

Минимум 5 тестов на endpoint:

1. **Auth required** — без cookie/Bearer → 401
2. **Ownership isolation** — user B не видит entity user-а A → 404
3. **Validation invalid payload** — 400 с понятным `error`
4. **Success path** — 200/201 + body shape match
5. **Edge / null handling** — пустые поля, optional fields, max lengths

Используй существующие паттерны:
- Ownership test: см. `clients.ownership.test.ts`
- Contract test: см. `clients.contract.test.ts`
- Controller test: см. `tasks.controller.test.ts`

### 8. Run validation

```bash
npm test --workspace backend
npm run build --workspace backend
# If shared contracts changed:
npm run build --workspace frontend
# Если касался gateway signing:
cd eu-gateway && npm test
# Перед commit:
PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local
```

### 9. Update docs

- `ai-workspace/current-status.md` — TL;DR entry
- `ai-workspace/history/completed-work.md` — retrospective с диффом
- `ai-workspace/tasks-drafts/backlog.md` — mark task ✅ done

### 10. One block = one commit

Не миксуй несколько features в один commit. Не миксуй refactor + feature. Schema change — всегда отдельный commit.

---

## 17. Do-not-touch / requires approval list

Скомпонован из `backend-architecture-audit-1.md` Section 12 + DEPLOY-HARDENING-1 опыта.

### ✅ Safe to change (без явного approval, small scope)

- Controller body validation (using existing Zod schemas)
- Pure helper functions (getActionCreditCost, csvEscape, buildWhere)
- Добавить новый test file (additive)
- Добавить новый route handler если использует existing patterns + middleware
- Русские error messages
- Documentation files в `ai-workspace/`
- `backend/.env.example` documentation comments
- `backend/scripts/smoke-check.sh` (защищён contract test)

### ⚠️ Requires explicit owner approval

- **Любое изменение Prisma schema** (всегда — separate task)
- Добавление нового глобального middleware (e.g. другой rate-limiter)
- Изменение rate-limit чисел (300/15min, 5/15min, 20/15min)
- Изменение CORS allowlist (DEPLOY-HARDENING-1 был с явным approval)
- Изменение auth middleware логики
- Изменение admin middleware логики
- Изменение AI ledger mutation paths
- Изменение JWT issuance / expiration
- Добавление новой external integration
- Удаление legacy Supabase support (BL-156)
- Editing one-off scripts в `backend/scripts/`
- CSP directive changes
- Cookie flag changes
- Pricing constants (`aiProviderCost.service.ts`)
- Удаление endpoint-а (breaking change для фронта/Telegram bot)
- **Удаление `validate(...)` middleware из existing route** — снимает Zod validation, может расширить acceptable payload (защищено `backend-contract-hardening.contract.test.ts`)
- **Добавление exception в `MUTATION_EXCEPTIONS` list** в `backend-contract-hardening.contract.test.ts` без rationale ≥10 chars (test проваливается на пустых reasons)
- **Добавление direct `prisma.*` import в новый controller** (whitelist: только `tasks.controller.ts` + `auth.controller.ts`) — новые controllers должны делегировать в services

### 🚨 Forbidden

- `prisma migrate reset` — destroys all data
- `prisma db push` на staging/prod — `npm run db:push` блокирован; никогда не bypass
- `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` без явного approval
- `ALTER COLUMN` меняющий type или removing nullability на rows
- Hardcoding domain names (`evometr.ru`, `comisio.ru`) в runtime code (защищено `deploy-hardening.contract.test.ts`)
- Логирование `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, JWTs, API keys, passwords
- Размещение `ANTHROPIC_API_KEY` в RU backend env (живёт только на EU gateway)
- Force-pushing main
- Deploying to production без явного owner approval
- Mixing schema change с UI/logic change в одном commit
- Skipping hooks (`--no-verify`) или signing (`--no-gpg-sign`)
- Списывание AI коина на fallback/error path

### Must validate after changes

- `npm test --workspace backend` (currently 412/412)
- `npm run build --workspace backend`
- `npm run build --workspace frontend` (no Vite warning)
- `cd eu-gateway && npm test` (currently 31/31)
- `npm run predeploy:local` (orchestrates above + branch + drift + scans)

---

## 18. Known inconsistencies / future hardening

Текущие "несоответствия" в backend, которые **известны и задокументированы**. Не fix-аются ad-hoc — каждое имеет dedicated hardening block.

| ID | Inconsistency | Текущее состояние | Hardening block | Backlog |
|---|---|---|---|---|
| I1 | 3 validation patterns | A `validate()` (auth, tasks); B `validateXxxBody()` (clients, deals, properties); C `safeParse()` (admin) — все рабочие, locked tests-ами | **BACKEND-CONTRACT-HARDENING-1** | future |
| I2 | Admin route guard split | `/access` и `/overview` — controller-level; остальные admin routes — route-level `isAdminMiddleware` | Документировано в Section 8; cleanup при следующем admin route changes | future |
| I3 | Legacy Supabase auth branch | `USE_SUPABASE_AUTH=true` всё ещё ветвится в `auth.middleware.ts:12` | **LEGACY-SUPABASE-CLEANUP-1** | BL-156 |
| I4 | CSP wildcard `*.evometr.ru` | Wildcard в `connectSrc` (env-overridable через `AI_GATEWAY_ORIGIN`); production-tighter не сделано | **SECURITY-HARDENING-1** | BL-153 |
| I5 | Cookie flags production verify | httpOnly+Secure+SameSite — verify in production deploy | **SECURITY-HARDENING-1** | BL-153 |
| I6 | JWT expiration / rotation policy | Текущая expiration не задокументирована visible-here; refresh-token нет | **SECURITY-HARDENING-1** | BL-153 |
| I7 | Settings endpoints без тестов | settings.service.ts (428 строк), 8 endpoints — нет dedicated test file | **SETTINGS-CONTRACT-1** | BL-151 (next P1) |
| I8 | Avito untested | 846 строк, 3 public routes — нет тестов; OAuth flow, signature verify, publication lifecycle | **AVITO-INTEGRATION-QA-1** | BL-152 |
| I9 | Telegram webhook design | Webhook вне rate-limit (намеренно); нужен design review (per-secret limit? alerts?) | **TELEGRAM-BACKEND-QA-1** | BL-154 |
| I10 | Analytics endpoint без теста | analytics.service.ts 206 строк — без test | **BACKEND-TEST-GAPS-1** | BL-155 |
| I11 | Deals CSV export без теста | `/api/deals/export.csv` route без test | **BACKEND-TEST-GAPS-1** | BL-155 |
| I12 | Email/SMTP usage не аудитировано | nodemailer есть; что именно шлёт — не документировано | **EMAIL-AUDIT-1** | BL-158 |
| I13 | Avatar upload без MIME/size verify | `/api/settings/profile` принимает avatar; explicit MIME/size guard не documented | **AVATAR-UPLOAD-HARDENING-1** (часть SETTINGS-CONTRACT-1) | BL-151 |
| I14 | One-off scripts без provenance | `backend/scripts/{fix-deal-types,grant-ai-credits,reset-password}.ts` — admin-only, нет writeup кто/когда/зачем | **BACKEND-DOCS-1** (developer handbook) | BL-157 |
| I15 | AI Finance CSV `createdAt` locale-dependent | `String(date)` вместо ISO 8601 | **ADMIN-AI-FINANCE-CSV-ISO-1** (P3) | BL-147 |
| I16 | AI Finance CSV silent `take: 10_000` truncate | No UI warning при exceedance | **ADMIN-AI-FINANCE-CSV-LIMIT-1** (P3) | BL-148 |
| I17 | `emptyAnalytics()` revenueChart entry has 2 keys `{date, revenue}` but `buildAnalytics()` entry has 3 keys `{date, revenue, deals}` — frontend tile reading `point.deals` sees `undefined` в empty state | **Pinned by BL-194** в `test/analytics.behavior.test.ts` ("DOCUMENTED inconsistency" test) — divergence visible; not fixed because resolving it touches an analytics formula (constraint forbids without owner approval + frontend behaviour audit) | **EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1** | future (P3) |
| I18 | Analytics controller never errors to client — catch path returns `emptyAnalytics()` HTTP 200 instead of 5xx | **Pinned by BL-194** ("never returns a 4xx/5xx" test) — intentional defensive design; surfacing transient outages would need a coordinated frontend toast/empty-state messaging change | — | documented |

### Recommended Block 3 hardening sequence (after this docs block)

Порядок (do not all at once):

1. **BACKEND-DEVELOPER-HANDBOOK-1** — собрать handbook (one-off scripts inventory, env table, deploy flow) — natural follow-up к этому docs-блоку (BL-157)
2. **SETTINGS-CONTRACT-1** — test-only, P1 (BL-151)
3. **AVITO-INTEGRATION-QA-1** — audit + tests, P1 (BL-152)
4. **TELEGRAM-BACKEND-QA-1** — bot endpoints + webhook design review, P2 (BL-154)
5. **BACKEND-CONTRACT-HARDENING-1** — унификация 3 validation patterns, P2 (future)
6. **SECURITY-HARDENING-1** — cookie/JWT/CSP, P2 (BL-153)
7. **DEPLOY-HARDENING follow-ups** если найдутся (full env-driven CORS, smoke-check expansion)
8. **BLOCK-3-BACKEND-SNAPSHOT** — owner-facing summary всего Block 3

**Note:** DEPLOY-HARDENING-1 был выполнен ДО этого docs-блока — потому что audit нашёл конкретный P1 runtime URL risk (CORS hardcoded `test.evometr.ru` ↔ `staging.evometr.ru` mismatch). В обычном порядке docs шли бы первыми; здесь runtime fix был приоритетнее ради безопасности staging deploy.

---

## Update log

- **2026-06-03** — BACKEND-ARCHITECTURE-DOCS-1 ✅ — первый коммит документа. Snapshot после DEPLOY-HARDENING-1 (412/412 backend tests). Источник: real code inspection + `backend-architecture-audit-1.md`.

---

**Конец документа.** Backend architecture rules запечатаны для агентов. Изменения архитектуры — отдельные hardening blocks.
