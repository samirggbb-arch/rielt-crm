# Comisio (RieltCRM) — AI Agent Rules

## Project

Comisio is a CRM for real estate agents and agencies. Public brand: Comisio / comisio.ru. Internal code stays as RieltCRM.

Main product scenarios:
- Auth and user profile
- Clients, properties, rental deals funnel
- Tasks, viewings, activities
- Analytics
- Telegram bot for quick rental lead capture
- Telegram Mini App (mobile PWA inside Telegram)
- Avito integration: OAuth, import, feed, stats, messages
- Admin panel (superadmin only)
- Comisio Coins — internal AI credit system
- AI lead parsing through EU AI Gateway

---

## Current architecture

### Service topology

```
[User browser]
      │
      ▼
[Frontend SPA — React/Vite] ──► deployed on Timeweb RU (staging.evometr.ru / comisio.ru)
      │
      ▼
[Backend — Node/Express] ──────► deployed on Timeweb RU
      │          │
      │          └──► [EU AI Gateway — Fastify] ──► [Anthropic API]
      │                 Amsterdam VPS
      │                 ai-gateway.evometr.ru (staging)
      │                 ai-gateway.comisio.ru (prod, not yet)
      │
      ▼
[PostgreSQL — Prisma ORM]
      │
      └── partial legacy layer: Supabase (some read operations, being phased out)

[Telegram Bot — long polling] ──► backend API (no direct DB access)
[Telegram Mini App] ──► frontend /tg/* routes + backend HMAC auth
```

### EU AI Gateway

- **URL:** `https://ai-gateway.evometr.ru` (staging; prod: `ai-gateway.comisio.ru`)
- **Auth:** HMAC-SHA256 — `signature = HMAC(secret, timestamp + "." + rawBody)`; header `x-gateway-timestamp` (Unix seconds); anti-replay window 5 min
- **Why:** Anthropic API blocks RU IP ranges (403). Gateway sits in EU Amsterdam, proxies to Anthropic
- **RU backend config:** `AI_GATEWAY_URL` env var; `AI_GATEWAY_SHARED_SECRET` env var
- **Key rule:** `ANTHROPIC_API_KEY` must NOT exist in RU backend production env — only on EU gateway
- **Status:** E2E verified on staging 2026-05-28. Production rollout pending (PROD-ROLLOUT-1)

### Comisio Coins and AiUsageLedger

- **Comisio Coins** = internal AI credits. 1 Coin = 1 AI call.
- `AiCreditAccount` — per-user balance (monthly + purchased buckets)
- `AiUsageLedger` — immutable usage ledger; every AI spend/grant creates an entry
- Key fields now populated (post AI-FINANCE-2): `provider`, `model`, `inputTokens`, `outputTokens`, `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`
- `callStatus` values: `'success'` (provider called, 1 Coin charged) | `'fallback'` (no API key, 0 Coins) | `'error'` (provider exception, 0 Coins)
- Price list: `aiProviderCost.service.ts` — sonnet $3/$15, haiku $0.80/$4, opus $15/$75 per MTok input/output
- Coin spend paths: `ai-credits.service.ts → spendAiCredits()` — only called when `aiUsed: true`
- Both intake paths call `spendAiCredits`: `ai-intake.service.ts → parseIntakeMessage` AND `telegram.service.ts → parseLeadTextFromTelegram`

### AI Finance dashboard

- Admin panel → "AI Финансы" section (ADMIN-AI-FINANCE-1, implemented 2026-05-28)
- Backend: `adminAiFinance.service.ts` — summary, paginated usage table, CSV export
- Endpoints: `GET /api/admin/ai-finance/summary`, `GET /api/admin/ai-finance/usage`, `GET /api/admin/ai-finance/export.csv`
- All admin endpoints require `isAdminMiddleware`
- Revenue estimate env: `AI_COIN_SELL_PRICE_RUB` (default `'1'`)
- Exchange rate env: `AI_USD_RUB_RATE` (default `'90'`)

### Admin panel

- `AdminPage.tsx` — sections: Обзор, Тенанты, Пользователи, Доступ, Биллинг, AI Финансы, Поддержка
- Admin access: env `ADMIN_EMAILS` (comma-separated); no runtime role management yet
- All billing/AI routes protected by `isAdminMiddleware`
- Admin controller: `admin.controller.ts`; admin service: `admin.service.ts` + `adminBilling.service.ts` + `adminAiFinance.service.ts`

### Deploy model

- **Branch `dev`** → Coolify auto-deploy → `staging.evometr.ru`
- **Branch `main`** → Coolify auto-deploy → production (currently not in sync — PROD-ROLLOUT-1 pending)
- Never force-push `main`. Never merge `dev → main` without explicit product owner confirmation.
- After code changes: `git push origin dev` first, wait for Coolify staging deploy, then verify

---

## Backend stack

- Node.js + TypeScript
- Express 5
- Prisma Client + PostgreSQL
- JWT / httpOnly cookie auth
- bcryptjs, nodemailer
- Partial Supabase legacy/fallback layer (being phased out — use Prisma)
- Anthropic Claude API (via EU gateway)
- Avito API, Telegram Bot API

## Frontend stack

- React 18 + TypeScript
- Vite
- React Router, Zustand, React Hook Form, Zod
- Tailwind CSS v4 (CSS-first config — no `tailwind.config.js`; uses `@import "tailwindcss"` in index.css)
- CSS custom properties (design tokens): `--c-surface`, `--c-surface-2`, `--c-line`, `--c-line-2`, `--c-glass`, `--c-glass-hi`, `--c-shadow-sm/md`, `--c-accent`, `--c-accent-soft`, `--c-ink`, `--c-ink-2`, `--c-muted`, `--c-muted-2`, `--c-rose`, `--c-rose-soft`, `--c-amber`, `--c-amber-soft`
- Recharts, Axios

## Bot

- Node.js long polling (ADR-009)
- Uses backend API as the only CRM data source — no direct DB access
- All bot-to-backend endpoints protected with `X-Bot-Secret` header

---

## Architecture rules

**Routes must stay thin.** Controllers: read req → call service → map errors to HTTP. Services contain business logic.

**Use Prisma, not Supabase** for new features. Before editing any data service, identify which branch (Prisma / Supabase / both) is active.

---

## Hard rules — migrations

These are mandatory. No exceptions without explicit written product owner approval.

### Never run destructive commands
- `prisma migrate reset` — **NEVER** (destroys all data)
- `DROP TABLE` — **NEVER** without approval
- `DROP COLUMN` — **NEVER** without approval
- `TRUNCATE` — **NEVER** without approval
- `ALTER COLUMN` that changes type or removes nullability on existing rows — **STOP and ask**
- Any statement that removes or overwrites existing rows — **STOP and ask**

### Every schema change is additive by default
- New fields must be nullable (`String?`, `Int?`) or have a default value
- Use `ALTER TABLE ADD COLUMN` — not `DROP` or `CREATE TABLE` on existing tables
- Existing rows must remain valid after migration

### Show SQL before applying
```bash
# Always preview first — do not apply yet
npx prisma migrate dev --create-only --name describe_change
# Then inspect:
cat backend/prisma/migrations/<timestamp>_describe_change/migration.sql
```
Review the SQL. If it contains `DROP`, `TRUNCATE`, or `CREATE TABLE` on an existing table — stop.

### Schema changes are separate tasks
Never mix Prisma schema changes with UI, logic, or unrelated refactoring in the same task.

### After schema edit, run
```bash
cd backend && npx prisma generate
npm test --workspace backend
npm run build --workspace backend
```

---

## Hard rules — secrets and security

- **Never** log or print `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, any JWT, any API key
- **Never** hardcode domain names (`evometr.ru`, `comisio.ru`) in runtime code — all domain values must be env-driven
- **Never** log raw request/response bodies from the AI gateway or Anthropic
- **Never** expose `ANTHROPIC_API_KEY` in RU backend — it lives only on EU gateway
- **Never** commit `.env` files or secrets to git
- All secrets live in Coolify env / server env only

---

## Hard rules — deploy and production

- **Staging = dev branch.** Test everything on staging first.
- **Production rollout** requires explicit checklist (PROD-ROLLOUT-1): all tests pass, staging E2E verified, AiUsageLedger rows populated, explicit `git merge main` approval
- **Never** `git push --force main`
- **Never** deploy to production without explicit confirmation from product owner
- After code changes on `dev`: commit + push, wait for Coolify staging deploy, verify deployed dist before claiming success
- To verify deployed dist: `grep -r "some_new_string" backend/dist/` or check Coolify deploy logs
- For AI/Gateway changes: test Telegram E2E (send lead, check `🤖 Распознано AI`, check `/ai_balance` -1, check AiUsageLedger row)

---

## Protected areas

Do not casually modify:
- Auth middleware, JWT/cookie auth
- Production env validation
- Prisma schema (additive only — see migration rules)
- Supabase migrations
- Avito token/OAuth logic
- Telegram bot secret validation
- App startup/listen/shutdown
- Scheduler side effects
- Payment/billing/limits logic
- EU gateway HMAC logic (`computeGatewaySignature`, `verifySignature`)
- `spendAiCredits` atomic transaction logic

Any change to these areas must include a risk explanation.

---

## Backend rules

Before editing backend code:
1. Inspect relevant route, controller and service
2. Identify owner/user isolation requirements
3. Identify Prisma vs Supabase branch
4. Check existing error codes
5. Explain planned files
6. Make the smallest safe change
7. Add or suggest tests

For every backend feature, check:
- Ownership/user isolation
- Validation
- Error mapping
- Side effects
- External API failures
- Response shape consistency

---

## Frontend rules

Preserve existing UX style. Use React + TypeScript + Tailwind + existing API layer + existing stores + existing feature structure.

Do not create duplicate API clients.

For every UI feature, include: loading state, empty state, error state, mobile-safe layout, clear CTA.

---

## Telegram bot rules

- Separate process, long polling
- Uses backend API as only CRM data source — never direct DB
- All bot-to-backend endpoints protected with secret header
- Bot state is in memory — do not rely on it for persistent business data
- AI lead parsing goes through backend → EU gateway → Anthropic

---

## Avito rules

High-risk integration.

Before changing Avito code: inspect OAuth state handling + token refresh + Supabase/Prisma data path. Do not log tokens/secrets. Mock external fetch in tests.

---

## AI parsing rules

Claude API parsing must be safe. If Claude returns invalid JSON: fallback parser must work, original flow must not crash, usage logging must not hide fallback behavior.

Coin spend invariants (never break these):
- Provider success → `aiUsed: true` → 1 Coin charged, `callStatus: 'success'`
- No API key / local fallback → `aiUsed: false` → 0 Coins, `callStatus: 'fallback'`
- Provider exception → catch → fallback parse → 0 Coins, `callStatus: 'error'`

Both spend paths must include `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus` when calling `spendAiCredits`.

---

## Testing rules

Backend test runner: node:test.

Before finishing any backend change:
```bash
npm test --workspace backend
npm run build --workspace backend
npm run build --workspace frontend
```

Test count baseline: 187 tests as of 2026-05-28. Never merge if count decreases without explanation.

Write source-scan tests for invariants (e.g., "this file must call spendAiCredits with callStatus"). These catch silent regressions across two code paths.
