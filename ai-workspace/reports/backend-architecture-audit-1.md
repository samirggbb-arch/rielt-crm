# BACKEND-ARCHITECTURE-AUDIT-1

**Дата:** 2026-06-03
**Branch:** dev
**Baseline commit:** 721d0b1 (BLOCK-2-VISUAL-STRUCTURE-SNAPSHOT)
**Тип:** Audit/report-first. **0 runtime изменений**, никаких Prisma команд. Это карта backend перед Block 3 hardening, не сама работа.

---

## 1. Краткий вывод

Backend в хорошей форме для текущего этапа, но есть несколько area где hardening нужен до публичной beta и кода публичных endpoints.

**Что в хорошем состоянии:**
- ✅ Auth: bcrypt 12 rounds + JWT + cookie/Bearer dual support + production env validation
- ✅ Ownership: каждый list/get/update/delete во всех 5 entities (Client/Deal/Property/Task/Showing) проверяет `userId` — locked 70+ ownership tests (1G.3/1G.4/1G.5/1G.6)
- ✅ Admin guards: двойной middleware (`authMiddleware` + `isAdminMiddleware`) per-route на всех billing/AI Finance endpoints
- ✅ Rate-limiting: global 300/15min + auth 5/15min + upload 20/15min
- ✅ Helmet CSP + CORS allowlist + express trust proxy: 1 (Coolify/Nginx)
- ✅ Prisma db push: hard-blocked в package.json с error message; force-dev требует guard script
- ✅ AI ledger: 29 invariant tests + 22 unit tests + 35 admin service tests = 86 tests money-control
- ✅ 406/406 tests pass; EU gateway HMAC 31/31; predeploy clean

**Что нуждается в hardening (P1):**
- ⚠️ **CORS allowlist содержит `test.evometr.ru`** — hardcoded staging URL, но docs говорят `staging.evometr.ru`; возможен mismatch
- ⚠️ **Telegram /tg/webhook не имеет explicit rate-limit** — global limit применяется, но bot webhooks могут получить много легитимного трафика
- ⚠️ **Validation pattern split** — auth/tasks используют middleware `validate(Schema)`, clients/properties/deals используют inline `validateXxxBody(req.body)` в controller, admin использует `schema.safeParse()` через helper. Работает, но inconsistent; risk что новый endpoint забудет validation.
- ⚠️ **Avito public routes (3): feed, incoming-message, oauth/callback** — без auth middleware. Нужен audit что они защищены своими mechanism-ами (signature/token check).
- ⚠️ **Frontend dist serving из backend** (`SERVE_FRONTEND=true`) — путь решается через `resolveFrontendDistPath`; нужен audit corner cases.

**Что нуждается в дополнительных тестах (P2):**
- analytics endpoint — нет dedicated test file (только тесты для `analytics.service`?)
- settings endpoint — нет dedicated test file (team member CRUD, API key CRUD, notifications/modules update)
- avito.service (846 lines) — самый большой service без тестов
- telegram.controller (335 lines) — есть `telegram-intake.contract.test.ts` для intake, но не для всех endpoints
- admin overview/access/listUsers — `admin-billing.test.ts` покрывает billing, но не все admin endpoints

**Что НЕ требует action прямо сейчас:**
- AI ledger correctness — `ai-ledger.contract.test.ts` + ADMIN-AI-FINANCE-QA-1 audit показали 0 P0/P1/P2 findings
- Password hashing — bcrypt 12 rounds, industry standard
- JWT secret validation — 32 chars min enforced в production
- Email enumeration protection — preserved (single INVALID_CREDENTIALS для обоих login paths, per FLOW-FIX-1B / AUTH-UX-1)

---

## 2. Safety / baseline validation

| Check | Result |
|---|---|
| git status | clean (only ignorable .DS_Store + .docx untracked) |
| branch | dev ✅ |
| Last commit | 721d0b1 (BLOCK-2-VISUAL-STRUCTURE-SNAPSHOT, docs only) |
| `npm test --workspace backend` | **406 / 406** tests pass |
| `npm run build --workspace backend` | clean |
| `npm run build --workspace frontend` | clean, **no Vite warning** |
| `npm test --workspace eu-gateway` | **31 / 31** HMAC tests pass |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | ✅ all checks passed |

---

## 3. Backend stack map

| Area | Current implementation | Files | Notes / risks |
|---|---|---|---|
| Framework | Express 5 | `backend/src/app.ts` (191 lines) | Express 5 stable; uses sync `_next: NextFunction` for error handler |
| Runtime | Node.js + TypeScript via ts-node (dev) / tsc → dist (prod) | `backend/package.json` scripts: `dev` ts-node, `build` tsc, `start` dist | No production type-check at runtime — relies on dist build clean |
| TypeScript | 5.x | `backend/tsconfig.json` | OK |
| Database | PostgreSQL + Prisma 5.22 ORM | `backend/prisma/schema.prisma` (343 lines, 17 models) | Prisma generate / migrate / migrate deploy scripts present; db push blocked |
| Auth | JWT (HS256 via `JWT_SECRET`) + bcrypt 12 rounds + httpOnly cookie OR Bearer token (dual) | `auth.middleware.ts` (59 lines), `auth.service.ts` (144 lines), `utils/jwt.ts` | OK; supports legacy Supabase auth via `USE_SUPABASE_AUTH=true` flag |
| Email | nodemailer 8.x | `nodemailer` dep in package.json | Used for password reset; need to verify no secrets in logs |
| Telegram backend | bot endpoints + Mini App init data verify + webhook | `telegram.controller.ts` (335 lines), `telegram.service.ts` (821 lines) | x-telegram-bot-secret header check; webhook accepts POST without rate-limit-stricter |
| Avito integration | OAuth + import + publication + feed XML + incoming-message ingest | `avito.controller.ts`, `avito.service.ts` (846 lines — largest service) | Largest service, no dedicated test file |
| AI credits / ledger | spendAiCredits, refundAiCredits, grantMonthlyCredits, grantPurchasedCredits, updateLedgerProviderUsage | `ai-credits.service.ts` (547 lines) | 86 tests audited в ADMIN-AI-FINANCE-QA-1 |
| Admin routes | overview, users, billing, AI finance, audit log | `admin.controller.ts`, `admin.service.ts` (300), `adminBilling.service.ts` (336), `adminAiFinance.service.ts` (288) | Double-guarded (auth + isAdmin) |
| Team/settings | team members, API keys, notifications, modules | `settings.controller.ts` (101), `settings.service.ts` (428) | No dedicated test file |
| CSV exports | deals/export.csv, admin/ai-finance/export.csv | `deals.controller.ts`, `admin.controller.ts` | `adminAiFinance` CSV audited 86 tests; `deals.export.csv` нужен audit |
| Validation | Zod 4.x | `validators/*.ts` + `validators/schemas.ts` | **Split pattern** (см. risk register) |
| Error handling | Global `app.use((err, req, res, _next)` → 500 generic | `app.ts:157-165` | Stack trace logged via winston, generic JSON returned (no leak) |
| Tests runner | `node --test -r ts-node/register` (native) | `backend/package.json:7` | No Jest, no Vitest; 23 test files, 406 tests |
| Deployment | Coolify (Docker, Dockerfile via Coolify config) | not in repo; docs in AGENTS.md | `dev` → staging, `main` → production |
| Logging | winston | `utils/logger.ts` | Need to verify no secret logging |
| Rate-limit | express-rate-limit 8.x | `app.ts:97-121` | Global 300/15min, auth 5/15min, upload 20/15min |
| CORS | manual allowlist + credentials true | `app.ts:61-79` | Hardcoded `test.evometr.ru` (P1 — docs say `staging.evometr.ru`) |
| CSP | helmet contentSecurityPolicy | `app.ts:42-57` | Hardcoded `*.evometr.ru` connectSrc default (env-overridable via `AI_GATEWAY_ORIGIN`) |
| Frontend serve | `express.static(distPath)` + SPA fallback | `app.ts:138-154` | Optional via `SERVE_FRONTEND=true`; needs corner-case audit |

### Env variables referenced (verified)

**Required в production (enforced):**
- `JWT_SECRET` (≥32 chars in production)
- `DATABASE_URL`
- `TELEGRAM_BOT_SECRET`

**Optional / feature-flag:**
- `NODE_ENV`, `PORT`, `HOST`
- `FRONTEND_URL` (comma-separated, appended to CORS allowlist + CSP connectSrc)
- `AI_GATEWAY_ORIGIN` (default `https://*.evometr.ru`)
- `USE_SUPABASE_AUTH` (legacy)
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (legacy)
- `SERVE_FRONTEND` (true → backend serves frontend dist)
- `AUTH_DEBUG` (verbose auth logging)
- `AI_COIN_SELL_PRICE_RUB` (default `'1'`)
- `AI_USD_RUB_RATE` (default `'90'`)
- `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET` (per AGENTS.md)
- Avito OAuth env (need separate audit)
- Email/SMTP env (need separate audit)

**Hardcoded staging URL warning:** `app.ts:62` contains literal `'https://test.evometr.ru'` в CORS allowlist. AGENTS.md states staging is `staging.evometr.ru`. **Mismatch.**

---

## 4. Route inventory

| Route group | File | Public/Auth/Admin | Middleware chain | Controller/service | Tests | Risk |
|---|---|---|---|---|---|---|
| `/api/auth` | auth.routes.ts | mixed (signup/login/forgot/reset public; me/change-password/telegram-miniapp need auth) | `validate(Schema)` per-route + authLimiter for sensitive | auth.controller + auth.service | `auth.contract.test.ts` (10) | LOW |
| `/api/clients` | clients.routes.ts | auth | `router.use(authMiddleware)` | clients.controller + clients.service (ownership-checked) | `clients.contract.test.ts` (13) + `clients.ownership.test.ts` (11) | LOW |
| `/api/deals` | deals.routes.ts | auth | `router.use(authMiddleware)` | deals.controller (13 routes) + deals.service (312) | `deals.contract.test.ts` (16) + `deals.ownership.test.ts` (25) | LOW |
| `/api/properties` | properties.routes.ts | auth | `router.use(authMiddleware)` | properties.controller (7 routes) + properties.service | `properties.contract.test.ts` (16) + `properties.ownership.test.ts` (18) | LOW |
| `/api/tasks` | tasks.routes.ts | auth | `router.use(authMiddleware)` + `validate(CreateTaskSchema)` + `validate(UpdateTaskSchema)` per-route | tasks.controller (140) | `tasks.controller.test.ts` (29) + `tasks.ownership.test.ts` (16) | LOW |
| `/api/analytics` | analytics.routes.ts | auth | `router.use(authMiddleware)` | analytics.controller + analytics.service (206) | **NO dedicated test file** | **P2 — нет тестов** |
| `/api/settings` | settings.routes.ts | auth | `router.use(authMiddleware)` + `uploadLimiter` для `/profile` | settings.controller (101) + settings.service (428) | **NO dedicated test file** | **P2 — нет тестов** (team CRUD, API key CRUD, notifications/modules) |
| `/api/admin` | admin.routes.ts | auth + admin (double-guard) | `router.use(authMiddleware)` + per-route `isAdminMiddleware` | admin.controller + 4 services | `admin-billing.test.ts` (43) + `adminAiFinance.service.test.ts` (35) | LOW (best-tested area) |
| `/api/telegram` | telegram.routes.ts | mixed: 3 user-auth (connection/link-token/revoke) + 15 bot-auth (x-telegram-bot-secret) + 1 webhook + 1 webhook/test (dev) | per-route mixed | telegram.controller (335) + telegram.service (821) | `telegram-intake.contract.test.ts` (30) + `telegramInitData.test.ts` (4) | **P2 — отдельные bot endpoints не покрыты unit tests** |
| `/api/avito` | avito.routes.ts | mixed: 3 public (feed, incoming-message, oauth/callback) + 8 user-auth | `router.use(authMiddleware)` после public routes | avito.controller + avito.service (846 — largest) | **NO dedicated test file** | **P1 — largest service, 3 public endpoints, нет тестов** |
| `/api/ai` | ai.routes.ts | auth | `router.use(authMiddleware)` | ai.controller (single endpoint `/balance`) | covered индирект via ai-credits tests | LOW |
| `/api/health` | inline app.ts | public | none | inline `app.get` | covered by `frontend-dist.test.ts` (7) | LOW |

**Total active routes:** ~90 endpoints across 11 route groups. **Test coverage gaps:** analytics, settings, avito (largest!), some telegram non-intake endpoints.

---

## 5. Controller/service ownership map

| Entity | Read/list ownership | Get ownership | Create owner attach | Update ownership | Delete ownership | Tests? | Risk |
|---|---|---|---|---|---|---|---|
| User | self via `/auth/me` | self via JWT | signup creates own User | change-password verifies current | account deletion not exposed | `auth.contract.test.ts` (10) | LOW |
| Client | `where: { userId }` (clients.service:89) | `findFirst({ id, userId })` (:128) | `userId` attached from JWT (:create) | `findFirst({ id, userId })` ensure + update (:207-218) | `findFirst({ id, userId })` ensure + delete (:236-238) | 13 contract + 11 ownership | LOW ✅ |
| Deal | `where: { userId }` (deals.service:95) | `findFirst({ id, userId })` | `resolveOwnedPropertyId` + `resolveOwnedClientId` before create | similar | similar | 16 contract + 25 ownership | LOW ✅ |
| DealTask | nested via deal owner | nested | `clientId` ownership check (1G.4 fix) | nested | nested | 29 controller + 16 ownership | LOW ✅ |
| Property | similar pattern | similar | userId attached | similar | similar (cascade deletes photos) | 16 contract + 18 ownership | LOW ✅ |
| PropertyPhoto | nested via property | inline `/:id/photos/:photoId` delete | created with property | — | cascade with property | (covered via property tests) | LOW |
| DealShowing | nested via deal owner | nested | userId via deal | nested | nested | covered (deals tests) | LOW |
| TeamMember | scoped via user | scoped via user (settings.service) | settings creates with userId | scoped | scoped | **NO test** | **P2** |
| ApiKey | scoped via user | scoped via user | settings creates with userId | — | scoped | **NO test** | **P2** — sensitive (key reveal lifetime) |
| TelegramLinkToken | scoped via user | resolveByChatId via settings | telegram endpoint creates with userId | — | revoke clears | covered indirectly (`telegram-intake.contract.test.ts`) | LOW |
| UserSettings | self via userId | self | self (defaulted on signup or lazy) | self | n/a | **NO test** | **P2** |
| AiCreditAccount | self via userId | `ensureAiCreditAccount(userId)` | atomic upsert with userId | atomic updateMany (anti-race) | n/a | ai-ledger 29 + ai-credits 22 | LOW ✅ |
| AiUsageLedger | self via userId; admin via isAdmin | self/admin | userId attached on write | append-only (only updateLedgerProviderUsage updates deferred fields) | n/a (append-only) | ai-ledger 29 + adminAiFinance 35 | LOW ✅ |
| PasswordResetToken | by token only | findUnique by token | created on forgot-password | n/a | consumed on reset | covered (`auth.contract.test.ts`) | LOW (one finding: `RESET_TOKEN_INVALID` vs `RESET_TOKEN_EXPIRED` split per AUTH-UX-1) |
| AvitoAccount/Publication | scoped via user (verify) | scoped via user | scoped | scoped | scoped | **NO test** | **P1** — largest service без тестов |
| PlatformAuditLog | admin-only (write от service layer) | admin via getUserAuditLog | service-driven | append-only | n/a | `audit-log.service.test.ts` (5) | LOW |
| PlanEntitlement | admin-only mutation; read via own billing | admin via admin endpoints | admin grant/revoke | admin | admin | `admin-billing.test.ts` (43) | LOW |
| AiCreditPurchase | self read; admin grant | self | admin via grant-coins | n/a | n/a | covered indirectly | LOW |

**Sweep summary:** 5 main entities (Client/Deal/Property/Task/Showing) — ownership locked. **3 gaps:** settings (team/apiKey/UserSettings), avito (entire service), no dedicated tests.

---

## 6. Auth / security map

| Area | Current behavior | Files | Tests | Risks / follow-up |
|---|---|---|---|---|
| Signup | bcrypt 12 rounds + JWT issuance + httpOnly cookie set | auth.service.ts:49 | covered | OK |
| Login | bcrypt.compare + email enumeration protection (single INVALID_CREDENTIALS) | auth.service.ts:75 + AUTH-UX-1 contracts | `auth.contract.test.ts` | OK ✅ |
| Password hashing | bcrypt 12 rounds | auth.service.ts:49,130,142 | covered | OK ✅ |
| JWT signing | HS256 via `utils/jwt.ts` | utils/jwt.ts | covered | JWT_SECRET ≥32 chars enforced in production via `validateProductionEnv` ✅ |
| JWT expiration | (need verify в utils/jwt.ts) | utils/jwt.ts | covered | needs audit if rotation/refresh exists |
| Current user `/auth/me` | reads JWT → returns user | auth.controller | covered | OK |
| Password reset token | 1-time, expires; AUTH-UX-1 split INVALID/EXPIRED codes | auth.service.ts forgotPassword + resetPassword | `auth.contract.test.ts` | OK |
| Forgot password privacy | 200 OK even если user не существует (no enumeration) | auth.service.ts | `auth.contract.test.ts` (privacy-preserving 200 без code) | OK ✅ |
| Change password | requires `currentPassword` verify | auth.service.ts:139 + INVALID_CURRENT_PASSWORD code | covered | OK |
| `authMiddleware` | dual cookie / Bearer; Supabase fallback if env enabled | auth.middleware.ts (59 lines) | covered via integration | OK; legacy Supabase support — risk если env accidentally enabled |
| `isAdminMiddleware` | checks `checkAdminAccess(userId)` from admin.service | isAdmin.middleware.ts (16 lines) | `admin-billing.test.ts` | OK ✅ |
| Global rate-limit | 300/15min | app.ts:97 | n/a | OK; не покрывает webhook routes |
| Auth rate-limit | 5/15min for login/signup/telegram-miniapp | app.ts:104-111 | n/a | OK; stricter than global |
| Upload rate-limit | 20/15min for `/api/settings/profile` | app.ts:116-121 | n/a | OK |
| CORS | manual allowlist (`test.evometr.ru` + localhost + FRONTEND_URL env) | app.ts:61-79 | n/a | **P1** — `test.evometr.ru` vs `staging.evometr.ru` mismatch |
| CSP | helmet + custom directives | app.ts:42-57 | n/a | hardcoded `https://*.evometr.ru` default; env-overridable; **P2** revisit для production CSP |
| Cookies | httpOnly via cookie-parser; secure flag conditional | utils/jwt.ts or auth.service | n/a | needs verify SameSite + Secure flags в production |
| API key handling | created via settings endpoint, reveal-once pattern (per AGENTS.md ARCH-REFACTOR-1F.3 note про ApiKeyRow) | settings.service.ts | **NO test** | **P2** — sensitive endpoint без unit tests |
| Telegram bot secret | env `TELEGRAM_BOT_SECRET` required в production; header check `x-telegram-bot-secret` | telegram.controller.ts:10-12, env.ts:5 | covered (`telegram-intake.contract.test.ts`) | OK ✅ |
| Avito OAuth state | OAuth callback endpoint public | avito.controller.ts | **NO test** | **P1** — нужен audit что state param verified, no CSRF risk |
| Secret logging | winston logger, `AUTH_DEBUG` flag для verbose auth | utils/logger.ts | source scans verified `rg ANTHROPIC|API_KEY` empty in admin code | OK; recommend periodic re-scan |
| Error message leakage | global error handler returns generic "Внутренняя ошибка сервера" + stack to winston only | app.ts:157-165 | n/a | OK |
| User enumeration | login returns single INVALID_CREDENTIALS; forgot-password returns 200 always | auth.service per AUTH-UX-1 | covered | OK ✅ |

---

## 7. AI ledger / money map

(Already audited in ADMIN-AI-FINANCE-QA-1; this section condenses)

| Function/Endpoint | File | Purpose | Mutation? | Tests | Risk |
|---|---|---|---|---|---|
| `spendAiCredits` | ai-credits.service.ts:271 | usage ledger write, atomic balance debit | YES (transaction + updateMany anti-race) | 29 invariant tests | LOW ✅ |
| `refundAiCredits` | :478 | refund ledger write, balance credit purchasedBucket | YES (transaction) | covered | LOW ✅ |
| `grantMonthlyCredits` | :368 | monthly_grant ledger, reset monthly used | YES (transaction) | covered | LOW ✅ |
| `grantPurchasedCredits` | :433 | topup ledger, purchasedBucket | YES (transaction) | covered | LOW ✅ |
| `updateLedgerProviderUsage` | :525 | deferred provider cost write (after API response) | YES (update by id) | covered | LOW ✅ |
| `ensureAiCreditAccount` | (ai-credits.service) | upsert account at first need | YES | covered | LOW (first-time provisioning emits `category:'ai'` audit log; harmonization → category-cleanup ticket per 1G.6 note) |
| `getAiFinanceSummary` | adminAiFinance.service.ts:174 | aggregate KPIs | NO | 35 unit tests | LOW ✅ |
| `getAiFinanceUsage` | :235 | paginated table | NO | covered | LOW ✅ |
| `getAiFinanceCsvRows` | :269 | up to 10_000 rows | NO | covered | P3 (F2: silent truncate cap — BL-148 future) |
| `buildCsvContent` | :285 | CSV serialization | NO | 35 tests including no-secrets verification | LOW ✅ |
| Telegram intake AI charging | telegram.service.ts → parseLeadTextFromTelegram → spendAiCredits | charge on success only | YES via spendAiCredits | `telegram-intake.contract.test.ts` (30) | LOW ✅ |
| 3-state invariant | success=charge / fallback=0 / error=0 | spendAiCredits + telegram.service.ts | locked by 1G.5 + 1G.6 | LOW ✅ |
| anti-race | conditional `updateMany` for balance debit | spendAiCredits | covered | LOW ✅ |
| Decimal precision | `new Prisma.Decimal()` for cost fields | spendAiCredits | locked by 1G.6 | LOW ✅ |
| USD/RUB rate | env `AI_USD_RUB_RATE` (default `'90'`) | aiProviderCost.service.ts | 5 tests | OK; admin sees `coinSellPriceRub` for transparency |
| Admin CSV no-secrets | csvEscape + headers exclude prompt/rawText/apiKey/secret | adminAiFinance.service.ts L175-180 test | covered | LOW ✅ |

**Summary:** money-critical layer locked by tests. No P0/P1/P2 risks identified.

---

## 8. Integrations map

| Integration | Backend files | External dependency | Auth/secret | Data mutated | Risks | Tests |
|---|---|---|---|---|---|---|
| **Telegram bot** | telegram.controller (335), telegram.service (821) | api.telegram.org | `TELEGRAM_BOT_SECRET` (header `x-telegram-bot-secret`); `TELEGRAM_BOT_TOKEN` (separate, in bot process) | TelegramLinkToken, lead creates Client/Deal, audit | webhook без stricter rate-limit; 14 bot endpoints with secret check | `telegram-intake.contract.test.ts` (30) + `telegramInitData.test.ts` (4) |
| **Telegram Mini App auth** | auth.controller `/telegram-miniapp` | telegram WebApp initData | `TELEGRAM_BOT_TOKEN` for HMAC verify | auth.userId set | OK; covered | `telegramInitData.test.ts` (4) + integration via auth.contract |
| **Avito OAuth + API** | avito.controller, avito.service (846) | api.avito.ru | OAuth state, Avito API key per account | AvitoAccount, AvitoPublication, Property import | **3 public routes** (feed XML, incoming-message, oauth callback); **largest service, no tests** | **NONE — P1** |
| **EU AI Gateway** | claude.service.ts (212) + ai-intake.service.ts (151) | ai-gateway.evometr.ru | `AI_GATEWAY_SHARED_SECRET` + HMAC signing | AI usage ledger | covered indirectly | `gateway-signing.test.ts` (8) in backend + 31 в eu-gateway workspace |
| **Anthropic** | через EU AI Gateway only; `ANTHROPIC_API_KEY` must NOT be in RU backend | not direct | secret должен existовать только на EU gateway | n/a | AGENTS.md rule enforced — но не CI-checked | covered by gateway tests |
| **Email/SMTP** | (need find — nodemailer dep in backend) | SMTP provider | SMTP env vars | n/a | **Need audit** — what email sends; password reset link; no secret leak в logs | **NO dedicated test** |
| **CSV/downloads** | `deals/export.csv` + `admin/ai-finance/export.csv` | n/a | auth required; admin endpoint double-guarded | n/a | admin CSV audited; **deals CSV не audited** | adminAiFinance 35 (CSV-aware); deals.controller 0 CSV tests |
| **File uploads (avatar)** | settings.controller `/profile` + uploadLimiter | n/a (in-memory base64 → storage?) | auth + uploadLimiter 20/15min | UserSettings | **Need audit** — storage path, MIME validation, max size | **NO test** |
| **PhotoUpload (Property)** | properties.controller routes | likely Supabase storage (per legacy) | auth | PropertyPhoto records | covered partially via property tests | covered indirectly |

---

## 9. Prisma / DB safety

### A. Data models (17 models)

| Model | Purpose | Owner field | Critical relations | Sensitive fields | Notes |
|---|---|---|---|---|---|
| User | accounts | self (id) | many ([Client, Deal, Property, etc.]) | `password` (bcrypt-hashed) | OK |
| PasswordResetToken | reset flow | userId | belongs to User | token (one-time) | OK |
| Client | CRM entity | userId | belongs to User, has Deal[] | phone/email (PII) | locked ownership tests |
| Deal | CRM entity | userId | Client + Property + Tasks + Showings + Activities | amount/commission | locked ownership tests |
| DealTask | nested task | userId | belongs to Deal + optional clientId | — | 1G.4 fixed clientId ownership |
| DealActivity | append-only audit per deal | userId | belongs to Deal | — | locked |
| DealShowing | scheduled showing | userId | belongs to Deal | — | locked |
| Property | CRM entity | userId | Photo[] | address | locked |
| PropertyPhoto | photos | userId via Property | belongs to Property (cascade) | storagePath | locked |
| UserSettings | per-user settings | userId | belongs to User (unique) | notification prefs | **NO test** |
| TelegramLinkToken | link token | userId | belongs to User | token | covered |
| ApiKey | API access | userId | belongs to User | hashed key | **NO test** — sensitive |
| TeamMember | team scoping | userId | belongs to User | email | **NO test** |
| PlatformAuditLog | admin audit | userId | nullable User | metadata | audit-log tests |
| PlanEntitlement | billing plan | userId | belongs to User | plan tier | admin-billing tests |
| AiCreditAccount | balance | userId | belongs to User (unique) | balances (numeric) | ai-credits tests |
| AiUsageLedger | append-only ledger | userId | belongs to User; nullable relatedEntityId | costs/tokens (Decimal) | 29 invariant tests |
| AiCreditPurchase | topup history | userId | belongs to User | amount | covered indirectly |

### B. Prisma scripts (`backend/package.json`)

| Script | Command | Safe? | When allowed | Notes |
|---|---|---|---|---|
| `db:generate` | `prisma generate` | ✅ SAFE | always | regenerates Prisma client only |
| `db:migrate` | `prisma migrate dev` | ⚠️ LOCAL DEV ONLY | local development | may prompt + create new migration |
| `db:migrate:deploy` | `prisma migrate deploy` | ✅ for CI/Coolify staging+prod | staging via dev push; prod via main merge | applies pending only, non-interactive |
| `db:generate` | `prisma generate` | ✅ | always | OK |
| `db:studio` | `prisma studio` | ⚠️ READ/WRITE UI | local only with caution | direct DB UI; авторизация только локальная |
| **`db:push`** | echo error + exit 1 | 🚨 **BLOCKED** by package.json | never | OK ✅ — hard-blocked with Russian error msg |
| `db:push:force-dev` | runs `db-push-guard.sh --force-dev` then `prisma db push` | 🚨 **DANGEROUS** — bypasses safety | local dev only, with explicit confirm | guard script blocks if `NODE_ENV=production` |
| `backend/scripts/db-push-guard.sh` | local guard | ✅ | only with --force-dev | shows red warning, blocks production env |

**One-off scripts (`backend/scripts/`):**
- `fix-deal-types.ts` — one-off migration; ⚠️ requires audit
- `grant-ai-credits.ts` — admin helper, manual grant; ⚠️ requires audit
- `reset-password.ts` — admin helper; ⚠️ requires audit (no UI exposure)
- `smoke-check.sh` — likely local smoke test
- `supabase/` — legacy Supabase migrations dir; ⚠️ scope of cleanup unclear

### Schema rules (enforced)

Per AGENTS.md:
- ❌ Never `prisma migrate reset`
- ❌ Never `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` without approval
- ❌ Never `ALTER COLUMN` changing type or removing nullability without ask
- ✅ Schema changes additive-only (nullable / default)
- ✅ `migrate dev --create-only` to preview SQL before applying
- ✅ Schema changes are separate tasks (no mixing with UI/logic)

---

## 10. Tests coverage map

| Test file | Layer | Count | What it protects | Gaps |
|---|---|---|---|---|
| `auth.contract.test.ts` | auth flow | 10 | 7 error codes; email-enumeration protection; reset token split | could add JWT expiry edge cases |
| `clients.contract.test.ts` | Zod schemas | 13 | create/update field shape | — |
| `clients.ownership.test.ts` | service ownership | 11 | list/get/update/delete enforce userId | — |
| `deals.contract.test.ts` | Zod schemas | 16 | create/update field shape (incl. photos array) | — |
| `deals.ownership.test.ts` | service ownership + mapper + route | 25 | broad coverage | — |
| `properties.contract.test.ts` | Zod | 16 | create/update | — |
| `properties.ownership.test.ts` | ownership | 18 | broad | — |
| `tasks.controller.test.ts` | controller | 29 | full CRUD + dueAt + clientId ownership | — |
| `tasks.ownership.test.ts` | ownership | 16 | locks | — |
| `admin-billing.test.ts` | billing service | 43 | grant/revoke plans, coins, monthly limits, block/unblock AI | — |
| `adminAiFinance.service.test.ts` | admin finance | 35 | buildWhere, csvEscape, buildCsvRow, headers, route reg | full coverage per QA-1 |
| `ai-credits.service.test.ts` | unit | 22 | pure helpers: getActionCreditCost, calculateSpendBreakdown, checkBalanceSufficiency | — |
| `ai-ledger.contract.test.ts` | mutation path invariants | 29 | spend/refund/grant/topup/updateProvider shape, Decimal, anti-race, transactions | — |
| `ai-intake.test.ts` | intake | 32 | full intake parse + spend integration | — |
| `ai-parse.service.test.ts` | parse | 20 | parse logic | — |
| `aiModelRouter.service.test.ts` | router | 12 | model selection | — |
| `aiProviderCost.service.test.ts` | cost calc | 5 | USD→RUB conversion | — |
| `ai-limits.service.test.ts` | limits | 7 | per-action limits | — |
| `audit-log.service.test.ts` | audit | 5 | log writes | could expand |
| `gateway-signing.test.ts` | HMAC signing (backend side) | 8 | sign/verify with EU gateway | + 31 in eu-gateway workspace |
| `telegram-intake.contract.test.ts` | telegram intake | 30 | 8 flow sections, 3-state AI coin invariant | — |
| `telegramInitData.test.ts` | Mini App initData verify | 4 | tampered/expired/missing hash | minimal — could expand |
| `frontend-dist.test.ts` | dist serving | 7 | resolveFrontendDistPath corner cases | — |

**Coverage GAPS (no dedicated test file):**
- ❌ `analytics.controller` / `analytics.service` (206 lines)
- ❌ `settings.controller` (101) / `settings.service` (428) — team CRUD, API key CRUD, notifications, modules, avatar upload
- ❌ `avito.controller` / `avito.service` (846 — largest) — **3 public routes без tests**
- ❌ Most `telegram.controller` bot endpoints (только intake covered)
- ❌ Admin: overview, access, listUsers, getUserBilling, getUserAuditLog (только billing service covered)
- ❌ Deals CSV export (`/api/deals/export.csv`)
- ❌ Properties photo delete inline route (`/:id/photos/:photoId`)

**Total: 406 tests across 23 files.**

---

## 11. Risk register

| ID | Severity | Area | Risk | Evidence | Suggested block | Runtime change needed? |
|---|---|---|---|---|---|---|
| **R1** | **P1** | Avito integration | 846-line service + 3 public routes (feed XML, incoming-message, oauth/callback) **без unit tests** | `avito.service.ts` file size; no `avito*.test.ts` in `backend/test/` | **AVITO-INTEGRATION-QA-1** | possibly — only if test reveals bug |
| **R2** | **P1** | CORS allowlist | hardcoded `https://test.evometr.ru` в app.ts:62; AGENTS.md и current-status say staging is `staging.evometr.ru` | `app.ts:61-66` vs AGENTS.md line 28 + current-status.md line 42 | **DEPLOY-HARDENING-1** | YES (small) |
| **R3** | **P1** | Settings integrity | `settings.service` (428 lines) + 8 routes (team CRUD, API key CRUD reveal-once, notifications, modules, avatar upload) **без dedicated test file** | no `settings*.test.ts` | **SETTINGS-CONTRACT-1** | possibly |
| **R4** | **P1** | Telegram webhook rate-limit | `/api/telegram/webhook` accepts POST under global 300/15min only — bot legitimate traffic могла бы превысить, причём rate-limit-IP не подходит для bot IP-ы | `app.ts:88-101` deliberate (per comment "Webhook POSTs come from Telegram servers; rate-limiting their IP would silently drop all incoming bot messages"); current design relies on `x-telegram-bot-secret` only | **TELEGRAM-BACKEND-QA-1** | only if found design weakness |
| **R5** | P2 | Validation pattern inconsistency | Three patterns coexist: `validate(Schema)` middleware (auth, tasks), `validateXxxBody()` controller call (clients, properties, deals), `schema.safeParse()` controller helper (admin). Risk что новый endpoint забудет validation. | route inventory above | **BACKEND-CONTRACT-HARDENING-1** | only if standardizing pattern |
| R6 | P2 | Analytics endpoint | `analytics.service` (206 lines) + 1 route — **NO test file** | route inventory | **BACKEND-TEST-GAPS-1** | n/a (test-only) |
| R7 | P2 | Email/SMTP | nodemailer dep но нет audit что именно sends, secrets handled correctly | dep in package.json | **EMAIL-AUDIT-1** | possibly (audit, then tests) |
| R8 | P2 | Avatar upload safety | `/api/settings/profile` accepts avatar (base64?); нет MIME/size verification documented | settings.controller | **AVATAR-UPLOAD-HARDENING-1** | possibly |
| R9 | P2 | Cookie security flags | need verify httpOnly + Secure + SameSite в production | utils/jwt.ts (need read) | **SECURITY-HARDENING-1** | possibly |
| R10 | P2 | JWT expiration / refresh | not visible in this audit; need verify expiry token rotation | utils/jwt.ts | **SECURITY-HARDENING-1** | possibly |
| R11 | P2 | Legacy Supabase auth flag | `USE_SUPABASE_AUTH=true` could accidentally enable; legacy migrations dir still in repo | auth.middleware.ts:12; backend/scripts/supabase/ | **LEGACY-SUPABASE-CLEANUP-1** | yes (removal cleanup) |
| R12 | P2 | Deals CSV export | `/api/deals/export.csv` route exists; **NO test for CSV correctness or auth** | `deals.controller.ts:11` | **BACKEND-TEST-GAPS-1** | n/a |
| R13 | P2 | Telegram bot endpoints | ~14 bot endpoints; только intake covered. Pending-reminders/pending-post-showing/pending-follow-ups/get-ai-balance не tested. | telegram.controller (335) | **TELEGRAM-BACKEND-QA-1** | n/a |
| R14 | P2 | CSP `*.evometr.ru` wildcard | helmet CSP default `https://*.evometr.ru` для connectSrc; вместе с AI_GATEWAY_ORIGIN env переопределяется. Production CSP could be tighter. | app.ts:36-37 | **SECURITY-HARDENING-1** | possibly |
| R15 | P3 | One-off scripts unaudited | `fix-deal-types.ts`, `grant-ai-credits.ts`, `reset-password.ts` — admin scripts without provenance review | `backend/scripts/` | **BACKEND-DOCS-1** | docs only |
| R16 | P3 | AI Finance CSV F1 | locale-dependent `String(date)` instead of ISO 8601 | `adminAiFinance.service.ts:86` | **ADMIN-AI-FINANCE-CSV-ISO-1** (BL-147) | tiny |
| R17 | P3 | AI Finance CSV F2 | silent truncate `take: 10_000` | `adminAiFinance.service.ts:275` | **ADMIN-AI-FINANCE-CSV-LIMIT-1** (BL-148) | small UI + backend |
| R18 | P3 | Frontend dist serving | `resolveFrontendDistPath` checks multiple candidates; corner cases when dist missing — process.exit(1) | `utils/frontend-dist.ts` + 7 frontend-dist tests | **DEPLOY-HARDENING-1** | tests already exist |

**Top 5 (by combined impact + ease of fix):**
1. **R2 CORS allowlist mismatch** — 1-line fix, blast radius staging+prod CORS
2. **R3 Settings contract tests** — sensitive endpoints (API keys, team) untested
3. **R1 Avito integration tests** — largest service untested + 3 public routes
4. **R5 Validation pattern unification** — maintainability, prevents future bugs
5. **R4 Telegram webhook rate-limit design** — current design is intentional; needs design review before changing

---

## 12. Backend rules / do-not-touch list для агентов

### ✅ Safe to change (without explicit approval, small scope)

- Controller body validation (using existing Zod schemas)
- Pure helper functions (getActionCreditCost, csvEscape, buildWhere)
- Add new test file (additive)
- Add new route handler if uses existing patterns + middleware
- Russian copy in error messages
- Documentation files

### ⚠️ Requires explicit approval

- Any change to Prisma schema (always — separate task)
- Adding new middleware globally (e.g. another rate-limiter)
- Changing rate-limit numbers
- Changing CORS allowlist (R2 fix is explicit owner approval)
- Changing auth middleware logic
- Changing admin middleware logic
- Changing AI ledger mutation paths
- Changing JWT issuance/expiration
- Adding new external integration
- Removing legacy Supabase support (R11)
- Editing one-off scripts in `backend/scripts/`
- CSP directive changes
- Cookie flag changes

### 🚨 Forbidden

- `prisma migrate reset` — destroys all data
- `prisma db push` on staging/prod — `npm run db:push` already blocks; never bypass
- `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` without explicit written approval
- `ALTER COLUMN` changing type or removing nullability на rows
- Hardcoding domain names (`evometr.ru`, `comisio.ru`) в runtime code
- Logging `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, JWTs, API keys
- Putting `ANTHROPIC_API_KEY` в RU backend env
- Force-pushing main
- Deploying to production без explicit owner approval
- Mixing schema change с UI/logic change в одном commit
- Skipping hooks (`--no-verify`) или signing (`--no-gpg-sign`)

### Must validate after changes

- `npm test --workspace backend` (currently 406/406)
- `npm run build --workspace backend`
- `npm run build --workspace frontend` (no Vite warning)
- `npm test --workspace eu-gateway` (currently 31/31)
- `npm run predeploy:local` (orchestrates above + branch + drift + scans)

---

## 13. Recommended Block 3 sequence

Order, не all at once. Each block is QA-first или small-scope hardening.

1. **DEPLOY-HARDENING-1** (P1) — fix R2 CORS hardcoded `test.evometr.ru` → `staging.evometr.ru`; verify CSP `*.evometr.ru` wildcard still fits staging+prod; document expected env vars list. **Small runtime change** (1-2 string swaps + tests).

2. **SETTINGS-CONTRACT-1** (P1) — add tests для settings (team CRUD, API key CRUD reveal-once lifetime, notifications/modules update, avatar upload size/MIME) per pattern существующих ownership tests. **Test-only**.

3. **AVITO-INTEGRATION-QA-1** (P1) — audit-first для Avito layer. Map: OAuth flow, state verification, public routes (feed/incoming-message/oauth-callback) auth mechanisms, publication lifecycle, error handling. Then create test file. **Audit + tests; possibly tiny fixes if bugs found.**

4. **SECURITY-HARDENING-1** (P2 batch) — verify cookie flags (httpOnly+Secure+SameSite production), JWT expiration, CSP production tighter. **Possibly small runtime changes; document anything found.**

5. **TELEGRAM-BACKEND-QA-1** (P2) — add tests для bot endpoints не покрытых intake test (pending-reminders, pending-post-showing, pending-follow-ups, ai-balance, schedule-showing, rent-action, rent-stage). Review webhook rate-limit design decision. **Tests + design review.**

6. **BACKEND-TEST-GAPS-1** (P2) — analytics, deals CSV export, properties photo delete — заполнить gaps. **Tests only.**

7. **LEGACY-SUPABASE-CLEANUP-1** (P2) — remove `USE_SUPABASE_AUTH` branch from auth middleware если confirmed legacy unused; remove `backend/scripts/supabase/` legacy migrations. **Removal cleanup; depends on owner confirm.**

8. **BACKEND-DOCS-1** (P3) — Backend developer handbook section (one-off scripts inventory, env vars table, deploy flow); reference этот audit report.

9. **EMAIL-AUDIT-1** (P2 если nodemailer actively used) — audit что именно email sends (only password reset?); SMTP env vars; no secret leak in logs.

10. **ADMIN-AI-FINANCE-CSV-ISO-1** (BL-147 P3) / **CSV-LIMIT-1** (BL-148 P3) — future cosmetic finance candidates.

**Do not over-plan** дальше item 5. Block 3 findings определят порядок остальных.

---

## 14. Short handoff for next agent

Скопируй следующему агенту:

```
BACKEND-ARCHITECTURE-AUDIT-1 завершён 2026-06-03.

Backend в хорошей форме (406/406 tests pass, predeploy clean, 86 tests на AI ledger
money-control layer). Block 2 продуктовый полностью закрыт на коде. Block 3 backend
foundation сейчас в audit-only stage.

Top 5 backend risks для hardening:
- R2 (P1): CORS hardcoded test.evometr.ru, docs говорят staging.evometr.ru → DEPLOY-HARDENING-1
- R3 (P1): settings endpoints (team/apiKey/notifications/modules/avatar) без тестов → SETTINGS-CONTRACT-1
- R1 (P1): Avito layer 846 lines + 3 public routes без тестов → AVITO-INTEGRATION-QA-1
- R5 (P2): validation pattern split — 3 разных способа в backend → BACKEND-CONTRACT-HARDENING-1
- R4 (P2): telegram webhook rate-limit design → нужен design review

Recommended next blocks:
1. DEPLOY-HARDENING-1 (small runtime fix)
2. SETTINGS-CONTRACT-1 (test-only)
3. AVITO-INTEGRATION-QA-1 (audit + tests)

Полный audit: ai-workspace/reports/backend-architecture-audit-1.md
Block 2 summary: ai-workspace/reports/block-2-visual-structure-summary.md

Правила: AGENTS.md + backend-architecture-audit-1.md Section 12 (do-not-touch list).

Перед любой code-задачей:
- git status / branch dev / inspect / short plan
- Никаких Prisma migrate без separate task
- Никаких db push никогда
- 0 secret logging
- Тесты должны pass после каждого изменения
```

---

**Конец отчёта.** Backend audit запечатан. Block 3 hardening — отдельный owner decision.

---

## Update log

- **2026-06-04 — R6 + R12 closed by BACKEND-TEST-GAPS-1.** Добавлен `backend/test/backend-test-gaps.contract.test.ts` (~310 строк, 17 source-scan tests) для analytics endpoint (R6), deals CSV export (R12), property photo delete. Защищены: analytics (auth + userId-scoped Supabase+Prisma paths + response shape numeric-only без PII); deals CSV (auth + Content-Type/Disposition/UTF-8 BOM + csvEscape + 9-column whitelist + 0 forbidden fields + routing order /export.csv перед /:id); property photo delete (auth + no body storagePath trust + ownership check ПЕРЕД deleteMany + double-scoped `{id, propertyId}`). **3 P3 findings PINNED (NOT fixed, out of scope test-only):** F1 csvEscape always-quote strategy (RFC 4180 compliant) → future DEALS-CSV-ESCAPE-EXPLICIT-1; F2 exportDealsCsv без row limit → future DEALS-CSV-EXPORT-LIMIT-1; F3 deletePhoto не cleanup external storage → future PROPERTY-PHOTO-STORAGE-CLEANUP-1. **0 P0/P1 findings.** Backend tests 503 → 520/520. **0 runtime изменений** (surfaces correct по существу). Полный retrospective: `ai-workspace/history/completed-work.md` → BACKEND-TEST-GAPS-1 ✅ 2026-06-04.
- **2026-06-04 — R5 closed by BACKEND-CONTRACT-HARDENING-1.** Backend имеет 3 active validation patterns (A `validate()` middleware — auth/tasks; B `validateXxxBody()` — clients/deals/properties; C `safeParse()` — admin). Broad migration на единый pattern запрещён (риск для живого code). Альтернатива применена: **discipline pinned source-scan тестами** в `backend/test/backend-contract-hardening.contract.test.ts` (~330 строк, 13 tests, 37 documented exceptions). Каждая mutating route либо validation pattern либо documented exception с rationale; controllers не trust req.body.userId/ownerId (0 hits filesystem walk); routes не импортируют prisma; controllers с direct prisma whitelist = 2 (tasks F3 legacy + auth telegramMiniAppAuth lookup); global error handler не leak stack/err.* в response. **3 PINNED DEFERRED tests** для F1 (settings/notifications без Zod → future SETTINGS-NOTIFICATIONS-SCHEMA-1), F2 (dealsController.updateShowing inline-only → DEALS-SHOWING-SCHEMA-1), F3 (tasks.controller direct prisma — legacy exception, future TASKS-SERVICE-EXTRACT-1). Architecture handbook Section 6 расширен "Discipline" + "Known gaps" sub-секциями; Section 17 — 3 новых approval-required правила. Backend tests 490 → 503/503. **0 runtime / payload / schema изменений**, **0 P0/P1 findings.** Полный retrospective: `ai-workspace/history/completed-work.md` → BACKEND-CONTRACT-HARDENING-1 ✅ 2026-06-04.
- **2026-06-04 — Security posture audit + tiny logger migration (SECURITY-HARDENING-1A, partial closure of R9/R10/R14 batch).** Cookie flags (httpOnly + Secure-on-prod + SameSite=strict), JWT (HS256 + ≥32 chars + getJwtSecret helper + algorithms whitelist), bcrypt 12 rounds, CORS no-wildcard, helmet CSP (objectSrc/frameSrc='none'), 3 rate-limit layers — все **уже correct** (no fix needed). 4 tiny logger migrations: `analytics.controller.ts` (NEW finding в этом audit) + `avito.controller.ts:81` (F1) + `telegram.controller.ts:34,49` (F1 × 2) — все `console.error` → `logger.error('[scope] message', err)` per existing winston pattern. NEW `backend/test/security-hardening.contract.test.ts` (~280 строк, 12 tests) — backend runtime tree **0 console.*** (filesystem walk + scan), no secret env interpolation in logs, cookie/JWT/bcrypt/CORS/CSP/rate-limit invariants pinned, 3 PINNED DEFERRED tests fail-when-regressed для APIKEY-HASH-AT-REST-1 / AVITO-TOKEN-ENCRYPT-AT-REST-1 / SECURITY-HARDENING-1B. Tightened 2 existing tests (avito ≤1 → 0 console.*, telegram ≤2 → 0). Backend tests 477 → 490/490. **Deferred (требуют schema + owner approval ИЛИ broad-policy decision):** APIKEY-HASH-AT-REST-1, AVITO-TOKEN-ENCRYPT-AT-REST-1, AVITO-FEED-TOKEN-ROTATION-1, SECURITY-HARDENING-1B (CSP wildcard tightening — нужен test matrix staging+prod+Mini App WebView). **0 schema/payload/auth изменений.** Полный retrospective: `ai-workspace/history/completed-work.md` → SECURITY-HARDENING-1A ✅ 2026-06-04.
- **2026-06-04 — R4 closed by TELEGRAM-BACKEND-QA-1.** Добавлен `backend/test/telegram-backend.contract.test.ts` (~340 строк, 21 source-scan tests) для Telegram backend layer (`telegram.routes.ts` 20 endpoints: 3 user-auth + 16 bot-secret + 2 webhook; `telegram.controller.ts` 335 строк; `telegram.service.ts` 821 строк; Mini App auth в `auth.controller.ts:110`). Защищены: webhook auth с другим header `x-telegram-bot-api-secret-token` (per Telegram spec); `sendStatus(200)` ПЕРЕД async handler (anti-block Telegram retry storm); `handleBotWebhook` @deprecated marker (ADR-009); **rate-limit bypass design lock** (`app.ts` mount order + explanatory comment) — это и есть формальный design review для R4; cross-tenant pending endpoints (3) под bot secret + response shape whitelist + filter подключённых users; AI balance response без provider secrets; Mini App auth controller (initData type guard + SAFE_INIT_DATA_ERRORS whitelist + server-resolved userSettings.telegramChatId + 404 на не-linked); bot rent actions используют settings.userId (chatId→findSettings) + closed BOT_RENT_ACTIONS enum; logging hygiene. **3 P3 findings documented (NOT fixed):** F1 controller 2× console.error → TELEGRAM-LOGGER-MIGRATE-1; F2 pending endpoints cross-tenant by trusted-server design → no fix needed; F3 mark-before-delivery idempotency trade-off → optional TELEGRAM-REMINDER-RETRY-1. **0 P0/P1 findings.** Backend tests 456 → 477/477. **0 runtime изменений.** **Avoided duplication** с существующим `telegram-intake.contract.test.ts` (28+ tests на bot secret + linkToken + AI ledger) и `telegramInitData.test.ts` (HMAC). **Все 4 P1 risks (R1+R2+R3+R4) теперь закрыты.** Полный retrospective: `ai-workspace/history/completed-work.md` → TELEGRAM-BACKEND-QA-1 ✅ 2026-06-04.
- **2026-06-03 — R1 closed by AVITO-INTEGRATION-QA-1.** Добавлен `backend/test/avito.contract.test.ts` (~410 строк, 25 source-scan tests) для Avito integration layer (`avito.routes.ts` 11 endpoints: 3 public + 8 authenticated; `avito.controller.ts` 232 строки; `avito.service.ts` 846 строк). Защищены: route boundaries (whitelist 3 public ДО authMiddleware), controller secret hygiene (`res.json` не возвращает tokens), OAuth flow (crypto.randomBytes state + lookup-before-exchange + one-time delete), webhook secret check ПЕРЕД body access, service userId-scoping (sliding-window + 10 whitelisted indirect patterns), `ingestIncomingMessage` server-resolved userId через account.user_id (type-level защита: `AvitoIncomingMessageInput` не содержит userId field), feed XML escapeXml на 5 entities + всех dynamic fields, logging hygiene (service 0 console.*, controller ≤1). **3 P3 findings documented (NOT fixed, out of scope test-only блока):** F1 controller console.error в OAuth catch → future AVITO-LOGGER-MIGRATE-1; F2 plaintext access/refresh tokens at-rest в `avito_accounts` Supabase table — external surface защищён (test #4) → future AVITO-TOKEN-ENCRYPT-AT-REST-1 (часть SECURITY-HARDENING-1); F3 public `/feed/:token.xml` token rotation → future AVITO-FEED-TOKEN-ROTATION-1. **0 P0/P1 findings.** Backend tests 431 → 456/456. **0 runtime изменений.** Полный retrospective: `ai-workspace/history/completed-work.md` → AVITO-INTEGRATION-QA-1 ✅ 2026-06-03.
- **2026-06-03 — R3 closed by SETTINGS-CONTRACT-1.** Добавлен `backend/test/settings.contract.test.ts` (~280 строк, 19 source-scan tests) для settings layer (`settings.routes.ts` + `settings.controller.ts` + `settings.service.ts` 428 строк). Защищены: auth-middleware globally + `userId` scoping в каждом prisma/Supabase call (sliding-window) + reveal-once API key contract (`createApiKey` returns token once; `mapApiKey` не leak-ает plaintext) + TeamMember owner-protection + module/role whitelist + 0 console-secrets в layer. Backend tests 412 → 431/431. **0 runtime изменений.** Known divergence (Prisma fallback path хранит plaintext `key` vs Supabase `key_hash` sha256) задокументирована как future hardening **APIKEY-HASH-AT-REST-1** — schema-level fix вне scope test-only блока, external attack surface уже защищён test #13. Полный retrospective: `ai-workspace/history/completed-work.md` → SETTINGS-CONTRACT-1 ✅ 2026-06-03.
- **2026-06-03 — R2 closed by DEPLOY-HARDENING-1.** CORS allowlist в `backend/src/app.ts` теперь содержит `staging.evometr.ru` + production safe defaults (`comisio.ru`, `www.comisio.ru`) вместо stale `test.evometr.ru`. `backend/scripts/smoke-check.sh` default переведён на staging. `backend/.env.example` уточнён. Добавлен `backend/test/deploy-hardening.contract.test.ts` (6 source-scan tests). Backend 412/412 pass. CSP wildcard tightening осталось в SECURITY-HARDENING-1 (BL-153). Полный retrospective: `ai-workspace/history/completed-work.md` → DEPLOY-HARDENING-1 ✅ 2026-06-03.
