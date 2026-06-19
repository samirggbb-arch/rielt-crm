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

## Current project state — 2026-06-19

Comisio is currently positioned as an **AI agent layer for realtors, not just a CRM**. CRM writes from Telegram are confirmation-gated. Deterministic parsing is free. Paid AI calls are ledgered and debit AI credits (Comisio Coins) only on useful successful AI output.

### Production status — Telegram AI / property flow is **PROD LIVE** as of 2026-06-19

- The Telegram AI / property flow block was promoted dev → main (fast-forward) and rolled out to production on **2026-06-19**. `main` = `dev` = **`a42eb6e`** (previous prod tip was `8ff59d8`).
- Production DB migration applied: `20260618120000_add_ai_provider_config` (additive table `ai_provider_configs`; non-destructive — do not roll back / drop without approval).
- **Prod backend & frontend are Coolify-managed** (live & healthy on `a42eb6e`).
- **Prod Telegram bot is temporarily MANUAL-managed on the EU VPS** after the rollout (recreated by hand). Coolify's bot app may show red / out-of-sync.
  - ⚠️ **Do NOT click Deploy/Restart on Coolify Telegram bot apps** until `COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1` — risk of a second poller → duplicate polling / TELEGRAM_409.
- **Staging and prod bot runtimes are separate** and must never share a token. Prod bot = `Comisio_bot` on port **3002**; staging bot = `rielt_crm_bot` on port **3001**.

### Branch / runtime split

- **`origin/main` / production**: **`a42eb6e`** — **PROD LIVE** (rolled out 2026-06-19). Latest Telegram bot behavior commit: `90cbbc6` (docs `4a1d67c`, `a42eb6e` on top did not change bot code).
- **`origin/dev`**: `a42eb6e` — in sync with main (source for **staging**, `staging.evometr.ru`).
- **Production Telegram bot** (`Comisio_bot`): `main-a42eb6e` (gitSha `a42eb6e`), port **3002**, lease `telegram-bot:prod:Comisio_bot`, menu `https://comisio.ru/tg/auth`. **Manual-managed on the EU VPS** (see Production status above). Separate token/container.
- **Staging Telegram bot** (`rielt_crm_bot`): `dev-90cbbc6`, port **3001** (`127.0.0.1:3001/health`). Untouched by the prod rollout. Separate token/container — never merge or share a token with prod.

### Telegram bot capabilities (PROD LIVE @ a42eb6e; same on staging)

Backend Telegram bot routes are live in **production and staging** (verify with `/health` / `401`-guard before relying):

- `POST /api/telegram/bot/enrich-lead` — AI lead enrichment / recommendations.
- `POST /api/telegram/bot/assistant` — Telegram AI assistant (daily / risk / client_status / reply_coach MVP).
- `GET  /api/telegram/bot/properties/search` — read-only property search for matching.
- `GET  /api/telegram/bot/clients/:id/context` — read-only client context for matching.
- `POST /api/telegram/bot/parse-property` — AI property-text parse (fallback for unclear/typo messages).
- `POST /api/telegram/bot/parsed-properties` — confirmed property create from Telegram.

**Lead enrichment labels:** deterministic drafts show **"⚡ Быстрый разбор"**; AI enrichment shows **"🧠 ИИ-рекомендации"**. A useful enrichment success charges exactly 1 Coin; failures do not debit.

**AI assistant:** a real AI response is labeled **"🧠 AI-ассистент"**. Failures are honest — they never fake an AI label or fabricate output.

### AI billing / ledger invariants

- **No paid AI without a ledger entry and a Coin debit.** Deterministic parsing is free (0 Coins).
- AI labels (🧠) appear **only when real AI was used**; deterministic results use ⚡.
- Useful successful AI output charges exactly **1 Coin**; failures / fallbacks do **not** debit.
- Monthly credits are spent **before** purchased credits.
- **AI Finance dashboard labels:** Telegram lead enrichment → **"AI-рекомендации по лиду"**; property AI parse → **"AI-разбор объекта"**; true lead parse → **"Разбор лида"**.
- **AI Credits UI** shows: total available, monthly used/limit, monthly remaining, purchased credits, and explains that monthly credits are spent before purchased.

### Property creation from Telegram

- Telegram can **parse property text into a draft**. Confirmed property creation writes to the CRM **only after the user taps "✅ Создать объект"** (no CRM write without explicit confirmation).
- **Text-only** property creation is supported. **Photos are not supported yet** (see `TELEGRAM-PROPERTY-PHOTO-UPLOAD-1`).
- `floor` is currently folded into the description if it is not persisted by the shared property-create service (see follow-up below).
- **User-facing labels are human-readable:** deal type → `Продажа / Аренда / Коммерция`; type → `квартира / дом / участок / коммерция`. Raw internal values (e.g. `residential`, `apartment`) must **not** be shown to users.

### AI property parse and rent price sanity

- Unclear / typo property messages can use the **AI fallback**, labeled **"🧠 ИИ-анализ объекта"**.
- A property AI parse charges **1 Coin only on a useful successful AI parse**; ledger `relatedEntityType = telegram_property_parse`; Admin AI Finance label = **"AI-разбор объекта"**.
- **Rent price sanity:** a suspicious rent price (e.g. `12 млн ₽/мес`) triggers a warning. The user can **confirm rent**, **convert to sale**, or **correct the price**. The clarification step **does not call AI, does not debit a Coin, and does not write to the CRM**.

### Known limitations / follow-ups

- `TELEGRAM-PROPERTY-PHOTO-UPLOAD-1` — Telegram property photos not implemented yet.
- `AI-LAST-DEBIT-LINE-1` — last-debit line follow-up.
- `TELEGRAM-PROPERTY-PRICE-FIX-FOLLOWUP-1` — rent/price fix follow-up (if not already implemented/deployed).
- Durable backend **idempotency for property create** is not implemented.
- `floor` field persistence in the shared property-create service.
- `EU-GATEWAY-HEALTHCHECK-FIX-1` — EU gateway healthcheck.
- `SECURITY-AUDIT-MVP-1`.
- `PROPERTY-QUICKVIEW-THUMBNAIL-DEEP-FIX-LATER`.
- `PROPERTY-CREATED-OBJECT-LOAD-PERF-1`.
- `CALENDAR-MONTH-EVENT-OVERFLOW-FIX-1`.
- `COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1` — prod Telegram bot is healthy but **manual-managed on the EU VPS** after the 2026-06-19 rollout; Coolify bot app shows red/out-of-sync. Reconcile ownership in a controlled window; **do not Deploy/Restart Coolify bot apps** until then (duplicate-polling risk).
- `SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1` — GitHub Quality job fails on an npm-audit HIGH vuln involving **nodemailer**. Do **not** run `npm audit fix --force` (it proposes a breaking `nodemailer@9.0.1`). Investigate separately (`npm audit --json`, `npm ls nodemailer`) and fix in its own PR with tests.

> Live status note: **production is PROD LIVE on `main` `a42eb6e` as of 2026-06-19** (backend/frontend Coolify-managed; prod bot temporarily manual-managed on the EU VPS — see Production status). Verify with `/health` before operating.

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

### Admin AI Providers & text model routing (ADMIN-AI-PROVIDER-CONTROL-1, MODEL-ROUTER-2)

- Admin panel → **AI Providers** section. Config lives in `ai_provider_configs` (Prisma). **No secrets are ever stored in the DB** — real API keys stay in env only.
- **Provider key status is env-derived** (`aiProviderConfig.service.ts → providerKeyStatus`). `providerKeyStatus('anthropic')` counts an **EU-gateway config** (`AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET`), not only a direct `ANTHROPIC_API_KEY`.
- The UI may display **env defaults**. After ADMIN-AI-PROVIDER-SAVE-DEFAULT-FIX-1, clicking **«Сохранить (в БД)»** persists the current effective values as a **DB override row (upsert)** even when they equal the env defaults; the source badge then flips «env по умолчанию» → «из БД» on refetch.
- **MODEL-ROUTER-2:** text-AI useCases `lead_parse` / `task_parse` / `message_reply` route through the admin config; the resolved provider/model is logged in `ai_usage_ledger`. **OpenAI text transport is intentionally NOT implemented yet** (`IMPLEMENTED_TEXT_PROVIDERS = ['anthropic','eu_gateway']`). Explicit failure classes: `provider_disabled`, `provider_unsupported`, `provider_key_missing`.
- **Capability rules:** Anthropic / EU Gateway = **text AI only**; OpenAI Whisper = **voice transcription (STT) only**. Do **not** describe Anthropic / EU Gateway as direct audio-transcription providers.
- Diagnostics on each config row: `lastSuccessAt`, `lastErrorAt`, `lastErrorClass`.

### Voice pipeline (STT)

- Correct flow: **voice → STT transcription → text → deterministic parser / AI fallback → draft** (confirm-before-save still applies — no CRM write without explicit «✅ Создать»).
- STT runs in the backend via **OpenAI Whisper** (`voiceTranscription.service.ts`); it **requires `OPENAI_API_KEY`** and fails if missing. The bot makes no direct provider call.
- **Staging today:** `OPENAI_API_KEY` is missing → the voice-transcription provider is not configured, so voice ingestion fails. Future block: **OPENAI-VOICE-STAGING-ENABLE-1**.
- Anthropic / EU Gateway can analyze the **transcript text**, but are not a direct STT path. Do not document voice as fully working while `OPENAI_API_KEY` is absent.

### Admin panel

- `AdminPage.tsx` — sections: Обзор, Тенанты, Пользователи, Доступ, Биллинг, AI Финансы, Поддержка
- Admin access: env `ADMIN_EMAILS` (comma-separated); no runtime role management yet
- All billing/AI routes protected by `isAdminMiddleware`
- Admin controller: `admin.controller.ts`; admin service: `admin.service.ts` + `adminBilling.service.ts` + `adminAiFinance.service.ts`

### Deploy model

- **Branch `dev`** → Coolify auto-deploy → **staging** (`staging.evometr.ru`). Do **not** use `test.evometr.ru` for staging.
- **Branch `main`** → Coolify auto-deploy → **production** (`comisio.ru`). Production is live; `main`/prod is intentionally **behind `dev`** — new dev/staging features (e.g. ADMIN-AI-PROVIDER-CONTROL-1, MODEL-ROUTER-2) are promoted to prod only after explicit owner approval.
- Never force-push `main`. Never merge `dev → main` without explicit product owner confirmation.
- After code changes: `git push origin dev` first, wait for Coolify staging deploy, then verify.

#### VPS split

- **Russian VPS** — backend / web / DB runtime only (staging from `dev`, prod from `main`).
- **EU VPS (Amsterdam)** — Telegram bot runtimes only. Staging container `comisio-telegram-bot-staging` (health `127.0.0.1:3001/health`, → `https://staging.evometr.ru/api`); prod container `comisio-telegram-bot-prod` (health `127.0.0.1:3002/health`, → `https://comisio.ru/api`). Separate tokens per env — never reuse.
- The staging bot may report an older `gitSha` until the bot image is rebuilt; this is expected when no `telegram-bot/` files changed. As of 2026-06-19 the latest Telegram bot behavior commit is `90cbbc6` (prior rent sanity guard `4094f17`; earlier confirmed `e6ed2f1`) — always confirm the live value with `127.0.0.1:3001/health` rather than assuming.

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

- React 19 + TypeScript
- Vite
- React Router, Zustand, React Hook Form, Zod
- Tailwind CSS 3.4 (`@tailwind` directives in `frontend/src/styles/tokens.css`; `tailwind.config.js` exists)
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

## ARCH-REFACTOR-1 — Architecture discipline checkpoint

**Status: planned. Required before final large `dev → main` production rollout.**

Fast AI-assisted development on `dev` is intentional. But before a major `dev → main` rollout, a global architecture review is required. The goal: a real developer must be able to open this repo, understand the structure, add a button, add a modal, add one API route, or change one Telegram bot behavior — without rewriting half the app.

**This is not cosmetic cleanup. It is a product engineering safety checkpoint.**

### Timing

After CRM-UX-1 core phases (modals, pages, mobile pass) are mostly complete, and before the final large `dev → main` production rollout. It must not be skipped because it's inconvenient.

### Warning for all agents

Do not let agent-generated code accumulate into unmaintainable spaghetti. Specific rules:
- If you are about to add a 5th copy of a repeated UI pattern → extract a shared component instead.
- If you are about to create a file over 500 lines with mixed concerns → split it first.
- If you are about to dump feature-specific CSS into `index.css` → scope it to a feature module.
- If you are about to copy-paste a modal from another page → the modal system needs a shared primitive, not a third copy.
- If you are about to hardcode a domain or env assumption in runtime code → stop.
- Buried architectural decisions that live only in chat history and not in docs create unmaintainable projects. Document them.

### Scope (full details in backlog BL-085 / product-roadmap ARCH-REFACTOR-1)

1. **Frontend:** shared UI primitives in `frontend/src/components/ui/`; feature components in `frontend/src/features/<feature>/components/`; `index.css` is for tokens and app-level primitives only; no giant mixed-responsibility page files.
2. **Backend:** thin routes; focused services; no duplicated helpers; admin routes always protected; no secrets in logs.
3. **Prisma/DB:** schema review; migration history review; additive-only changes; no destructive statements without written approval.
4. **Telegram bot:** env gotchas documented and enforced; CRM_API_URL includes /api; CRM_APP_URL set; bot token never exposed.
5. **EU AI Gateway:** RU backend uses gateway mode; ANTHROPIC_API_KEY not in RU env; AI finance fields preserved in all spend paths.
6. **Deployment/env:** dev → staging; main → production; no hardcoded domains; no force-push main.
7. **Tests:** backend tests pass; frontend build clean; no broken scripts.
8. **Docs:** AGENTS.md and planning docs reflect current reality.
9. **Security:** no secrets in logs; admin protected; ownership checks in place; no technical emails in user-facing UI.

---

## FOUNDER-LAB-1 — Founder-only visual sandbox

**Status: v0.1 IMPLEMENTED (2026-05-30). Core sliders live.**

A private visual playground for Samir (me@samirgb.ru) to experiment live with the Comisio look and feel.

**Implementation:** `frontend/src/components/internal/FounderVisualSandbox.tsx`  
**Keyboard shortcut:** `Cmd/Ctrl + Shift + D`  
**localStorage:** `comisio.founderVisualSandbox.v1`  
**CSS hook:** `[data-founder-lab="on"]` on `<html>` — all overrides scoped to this attribute

**This is NOT:**
- a customer-facing feature
- an admin feature for all admins
- a settings page for users
- a billing/plans feature or theme marketplace

**This IS:**
- a private founder tool — only for `me@samirgb.ru`
- local experimentation first (localStorage-only)
- hidden behind env flag `VITE_ENABLE_FOUNDER_LAB=true`
- a fast path to finding the final premium Comisio look

**Access requires ALL THREE:**
1. `VITE_ENABLE_FOUNDER_LAB=true` env flag
2. Authenticated user email === `'me@samirgb.ru'` (exact)
3. User authenticated

**v0.1 controls (8 sliders):**
- Card radius (12–32px), Glass opacity (0.20–0.95), Glass blur (0–40px)
- Border strength (0.05–0.45), Shadow strength (0–1)
- Density (0.85–1.2×), Font scale (0.92–1.12×)
- Risk softness: soft / medium / strong (affects overdue task background alpha)

**Warning for agents:** Do not expose Founder Lab to normal users. Do not add new controls without explicit product owner request. Do not commit `VITE_ENABLE_FOUNDER_LAB=true` to any environment config.
---

## MODAL-FIRST COMMAND CENTER — Core Product Principle

**Principle:** For daily CRM work, the default interaction should be: click entity → open contextual quick-view/edit modal → perform action → stay in context.

Full pages still exist but are secondary — for deep editing, advanced filtering, bulk management, admin/analytics, and complex workflows.

### Default entity behavior

| Entity | Default interaction |
|---|---|
| Deal click | Deal Quick View modal |
| Client click | Client Quick View modal |
| Task click | Task Quick View/Edit modal |
| Showing click | Showing Quick View/Edit modal |
| Property click | Property Quick View modal |

Each quick-view modal should include:
- Compact entity summary
- Key context (status, counterparty, relevant dates)
- Related quick actions
- Recent activity if available
- Button "Открыть полную карточку →" that navigates to the full page

### Why this matters

Comisio's product concept is a **command center**:
- **Telegram** — capture and notifications
- **Dashboard** — live overview and quick navigation
- **Modals** — fast daily actions (most frequent)
- **Full pages** — deeper work (less frequent)

This reduces navigation friction for daily tasks. A realtor shouldn't need to leave the dashboard to mark a task done, reschedule a showing, or see a client's key info.

### Quickview implementation status

| Код | Задача | Приоритет | BL | Статус |
|---|---|---|---|---|
| ~~DEAL-QUICKVIEW-1~~ | ~~Deal Quick View modal~~ | P0 — CRM-UX-1 | BL-081 | ✔️ done (LIQUID-GLASS-1, 2026-05-30) |
| CLIENT-QUICKVIEW-1 | Client quick-view modal | P1 | BL-087 | ✔️ done (LIQUID-GLASS-1, 2026-05-30) |
| TASK-QUICKVIEW-1 | Task quick-view/edit modal | P1 | BL-088 | ✔️ done (LIQUID-GLASS-1, 2026-05-30) |
| SHOWING-QUICKVIEW-1 | Showing quick-view/edit modal | P1 | BL-089 | ✔️ done (SHOWING-QUICKVIEW-1, 2026-05-31) |
| PROPERTY-QUICKVIEW-1 | Property quick-view modal | P2 — после CLIENT/TASK | BL-090 | 📋 planned |

Implement all remaining entities incrementally — one at a time. Do not ship all at once.

### Warning for all agents

Do **not** replace every full page with a modal. Pages remain essential. The principle is:
- **Modal-first** for daily quick actions (80% case)
- **Page-second** for deep workflows (20% case)

Never remove a full page to "simplify." Ensure the quick modal covers the common case and the page covers complex editing, bulk actions, and filtering.

---

## COMISIO LIQUID GLASS — Visual UI Principle

**Principle:** Every surface in Comisio should feel like premium glass — translucent, layered, physically present. Not flat cards with borders. Not harsh shadows. Glass with depth.

### Core visual rules

**Cards (`.dash-liquid-card`, `.nlc-card`, `.rdc-card`, `.mk-card`, `comisio-card`):**
- Light: warm cream background (`#FDFDFA`), subtle border (`rgba(15,15,15,0.08)`), bevel highlight `inset 0 1px 0 rgba(255,255,255,0.92)`, soft outer shadow `0 4px 20px rgba(15,15,15,0.06)`
- Dark: `backdrop-filter: blur(24px) saturate(160%)`, background `rgba(22,22,28,0.88)`, bevel `inset 0 1.5px 0 rgba(255,255,255,0.13)`, rim `0 0 0 1px rgba(0,0,0,0.55)`, depth `0 8px 40px -8px rgba(0,0,0,0.60)`
- Never use flat `background: #ffffff` cards in dark mode without glass treatment

**Row cells (`.dlr`):**
- Gap-based lists (`.dlr-list`), not dividers between rows
- Each row is its own bordered glass cell: `background: rgba(0,0,0,0.025)`, `border-radius: 10px`
- Hover lifts with `box-shadow: 0 2px 8px rgba(15,15,15,0.07)`

**Risk/status colors:**
- Overdue tasks: calm rose left rail (`border-left: 2.5px solid var(--c-rose)`) + barely-there background (`rgba(225,29,72,0.04)`)
- Never: full red card outline or aggressive red background on overdue rows
- Status badges: soft pill with `background: var(--c-*-soft)` and `color: var(--c-*)`

**Shadows in dark mode:**
- Outer box-shadows with `rgba(15,15,15,...)` are invisible on dark backgrounds — always use `rgba(0,0,0,...)` for dark mode depth
- Replace flat shadow with: rim glow `0 0 0 1px rgba(0,0,0,0.55)` + depth shadow `0 8px 40px -8px rgba(0,0,0,0.60)`

### CSS token reference

Light/dark design tokens are in `index.css` `:root` / `[data-theme="dark"]` block. Key tokens:
- `--c-glass`, `--c-glass-hi`, `--c-surface`, `--c-surface-2`, `--c-line`, `--c-line-2`
- `--c-rose`, `--c-rose-soft`, `--c-amber`, `--c-amber-soft`, `--c-accent`, `--c-accent-soft`
- `--c-ink`, `--c-ink-2`, `--c-muted`, `--c-muted-2`
- `--c-shadow-sm`, `--c-shadow-md`

### Warning for agents

- Do not revert glass cards to flat colored backgrounds
- Do not add `border-bottom` dividers between list items — use `.dlr-list` gap pattern
- Do not use aggressive solid-color borders for error/overdue states — use the calm rail pattern
- When adding a new card-like surface, use `.dash-liquid-card` or `comisio-card` CSS classes, not bespoke inline styles

---

## COMISIO 2.0 VISUAL STANDARD — Authenticated app shell

**Status: rolled out across Deals, Clients, Tasks, Integrations, Properties, Calendar, Settings (2026-05-31).**

The Comisio 2.0 visual standard is mandatory for every authenticated `/app/*` page.

### Core rules

- **Ambient canvas is shared.** `.app-ambient-canvas` (founder-approved purple/indigo gradient) lives on `DashboardLayout <main>`. **Do not duplicate** the gradient inside pages and **do not** reintroduce flat `bg-white` / `bg-black` page backgrounds. Page roots must be transparent.
- **Token-based surfaces only.** Use design tokens (`--c-glass`, `--c-glass-hi`, `--c-line`, `--c-line-2`, `--c-accent`, `--c-accent-soft`, `--c-rose-soft`, `--c-amber-soft`, `--c-green-soft`, `--c-muted`, `--c-muted-2`). No hardcoded `#2D5BFF` / `bg-slate-100` / `bg-emerald-50` blocks for state — use `*-soft` tokens.
- **Liquid cards/lists, not admin tables.** Prefer the existing pattern systems (`dk-*` for kanban/page-head/KPI/AI banner, `cl-*` for liquid cards, `tk-*` for task rows, `pr-*` for property tiles, `cal-*` for calendar shells, `st-*` for settings, `in-*` for integrations). Use `<table>` only if it actually is tabular data with sortable columns — even then keep glass tokens.
- **Clamp parsed text.** Long AI-/Telegram-parsed strings (notes, descriptions, addresses, lead text) **must be clamped** in list/card previews (`-webkit-line-clamp` 1–2). The full raw text belongs inside `QuickView` / detail surfaces, never in a compact row that can blow up the layout.
- **Status color semantics.** Overdue/cancelled = soft rose (`--c-rose-soft`), warning/amber = `--c-amber-soft`, success/done = `--c-green-soft`, primary/active = `--c-accent` / `--c-accent-soft`. Never use a full saturated red block for overdue.
- **Dark mode parity.** Every new glass surface must define a `[data-theme="dark"] .your-class { background: var(--c-glass-2); ... }` rule. Don't ship light-only styles.

### Warning for agents

- Do not revert any `/app/*` page to flat white/black page chrome — `.app-ambient-canvas` is the shared background.
- Do not introduce per-page accent colors (legacy `#2D5BFF`, teal `#0F9F8E`, orange `#F4510B`) for primary buttons — use `--c-accent`.
- Do not add new top-level CSS prefixes when an existing `dk-/cl-/tk-/pr-/cal-/st-/in-` class fits. Reuse first, extend second.
- Do not delete the `.dk-page-head` / `.dk-kpi-strip` / `.dk-ai-banner` / `.dk-ctrl-row` pattern from any of the rolled-out pages.

---

## PAGE POLISH STANDARD — Standard page pattern

Every authenticated `/app/*` page should follow this top-to-bottom anatomy (skipping a slot is fine if there's nothing meaningful to show):

1. **Page-head** — breadcrumbs (`dk-page-crumbs` "CRM › <Раздел>"), `h1` (`dk-page-h1`), short subtitle.
2. **Glass control cluster** (`dk-ctrl-row`) — search · icon-buttons (refresh, secondary actions) · single primary `dk-primary-btn`. Compact, premium, not a row of loose buttons.
3. **KPI / status cubes** (`dk-kpi-strip` × 4 `dk-kpi-card`) — only when metrics are meaningful and derived from live data. Use `—` as the safe fallback. Never invent numbers.
4. **AI / system insight banner** (`dk-ai-banner`) — static visual; copy can react to current state; pills may filter/scroll/open. **Do not call an LLM** from this banner — it's UX framing, not an AI call.
5. **Filters / tabs** — `dk-type-tabs`, `cl-status-tabs`, `dk-view-switch`. Tokenized, not Tailwind white/slate.
6. **Liquid cards / list** — `cl-*`, `tk-*`, `pr-*`, `in-*`, glass surfaces with soft borders and inner highlight. Inline empty state uses dashed-border glass; full empty state uses the existing `EmptyState` component.
7. **Mobile** — page-head wraps cleanly, KPI cubes drop to 2×2, lists collapse to 1 column, BottomNav clearance preserved, no horizontal page-level overflow.

### Modal-first preserved

Pages that already open `QuickView` modals (`Deal`, `Client`, `Task`, `Showing`) must keep that interaction in the new layout. Card click opens the QuickView; inline action buttons (edit/delete) must `stopPropagation`. Don't replace QuickViews with full-page navigation when the modal flow already exists.

### Source-of-truth and references

- HTML vision files in `ai-workspace/...` (Comisio Objects.html, Calendar.html, Settings.html, etc.) are **visual references only**.
- **Do not copy-paste** static HTML into React. Re-build the structure in React using the existing class system above.
- **Do not create fake working integrations / fake data** to fill the layout. If a metric isn't backed by live data, show `—`. If an integration isn't real, don't render a clickable "Connect" button.

### Warning for agents

- Don't add a 5th page in a per-page accent color — accent is `--c-accent`, page identity comes from copy + KPI selection, not custom palettes.
- Don't add a KPI cube that displays `0` from an empty array — fallback to `—`.
- Don't add a banner that calls `claude.service.ts` or `ai-gateway`. The banner is presentation only.
- Don't bypass the standard pattern to "ship faster." Future ARCH-REFACTOR-1A will extract these into shared React primitives — keep them consistent now so that refactor is mechanical.

---

## COMISIO FRONTEND ARCHITECTURE — Shared primitives, modals, refactor protocol

**Status:** ARCH-REFACTOR-1A→1G complete. 1A page primitives, 1B ModalShell + 10 modal migration, 1C utils/constants, 1D token unification, 1E UI primitives, 1F CSS split + heavy component extraction + dead-CSS cleanup, 1G QA/testing contracts + backend regression coverage + lightweight pre-deploy automation. **Block 1 closure ✅ complete (2026-06-02)** — see [comisio-qa-testing-contracts.md](ai-workspace/architecture/comisio-qa-testing-contracts.md). **FRONTEND-ARCHITECTURE-GUARD-1 ✅ complete (2026-06-04)** adds the living guard doc + source-scan test for Block 2 frontend rules.

**Full architecture reference:** [ai-workspace/architecture/comisio-frontend-architecture.md](ai-workspace/architecture/comisio-frontend-architecture.md). Read it before frontend work. This section is the short operational summary.

**Before frontend work:** read `ai-workspace/architecture/comisio-frontend-architecture.md`, preserve modal-first QuickViews, use `ModalShell`/`ConfirmDialog`, avoid native dialogs and hardcoded brand blue, preserve `lazyRoute` + `manualChunks`, and do not make "while I'm here" changes.

**Practical developer handbook:** [ai-workspace/architecture/comisio-developer-handbook.md](ai-workspace/architecture/comisio-developer-handbook.md). Read it before complex tasks — covers repo map, local setup, env vars, frontend/backend workflows, Prisma safety, AI/Telegram/Avito specifics, manual QA checklist, debugging guide, common pitfalls. When the architecture doc says *why*, the handbook says *how*.

**QA / testing contracts (1G ✅):** [ai-workspace/architecture/comisio-qa-testing-contracts.md](ai-workspace/architecture/comisio-qa-testing-contracts.md). Read it before any PR that touches a product flow. Contains: 12-flow manual QA runbook, 9-layer API/Zod contract checklist (codifies the P0-1 silent-strip lesson), 16 frontend architecture invariants, validation command matrix by change type, backend regression coverage summary, and local pre-deploy command `npm run predeploy:local`.

### Shared primitives (`frontend/src/components/comisio/`)

| Primitive | When to use |
|---|---|
| `PageHead` | every `/app/*` page — crumbs + h1 + actions |
| `GlassControlCluster` | search + icon buttons + primary action on page-head |
| `KpiStrip` + `KpiCube` | 4-up KPI / status row below the page-head |
| `InsightBanner` | AI / system insight banner (override `label` for non-AI text) |
| `FilterTabs<V>` | status/category/type tabs (`variant: 'pill' \| 'type'`) |
| `ViewSwitch<V>` | grid/list/kanban segmented switch |

**Rule:** new pages must compose these. Do not copy-paste `<div className="dk-page-head">` / `dk-kpi-card` / `dk-ai-banner` markup. If a needed shape doesn't fit a primitive, ask whether to extend the primitive (1E candidate) or stay feature-local — don't fork silently.

### Modal architecture (1B ✅ complete)

`components/comisio/modal/ModalShell.tsx` is the standard modal primitive. It owns: portal to `document.body`, ARIA (`role="dialog"`, `aria-modal`, `aria-labelledby`), ESC close (topmost only), backdrop close (topmost only), `stopPropagation` on shell, refcounted body scroll lock, z-index 200 (base) / 240 (`nested`), `cm-overlay`/`cm-shell` visual layer, mobile bottom-sheet via media query.

**All 10 target modals migrated:** GoogleSync, CreateEvent, ScheduleShowing, CreateTask, ShowingQuickView, TaskQuickView, ClientQuickView, DealQuickView, CreateDealModal, CreatePropertyModal.

**Use it for any new modal:** `import { ModalShell } from '@/components/comisio'`. Do NOT add local ESC/backdrop/scroll-lock workarounds — module-level `modalStack` already handles topmost-only behavior, so nested modals work without `closeOnEscape={!childOpen}` patches. If a behavior is wrong, fix `ModalShell.tsx` systemically.

`ConfirmDialog` and `ActionSheet` are exported next to `ModalShell`. `ConfirmDialog` is the required primitive for destructive confirmations; native `window.confirm()`, `window.prompt()`, and `alert()` must not return to product code. Focus trap, return-focus-on-close, and background `inert`/`aria-hidden` remain deferred.

Inner content classes `.dm-section` / `.dm-input` / `.dm-grid` / `.dm-field` / `.dm-btn` / `.dm-footer-right` / `.dm-error` stay (active — they style ModalShell body content). Dead outer-shell classes (`.deal-modal`, `.dm-header`, `.dm-body`, `.dm-footer`, `.dv-modal`, etc.) were removed in 1F.4 — do not re-introduce them.

### Frontend CSS architecture (1F ✅ complete)

`frontend/src/index.css` is now an **import hub only** — 50-line file with `@import` chain. Do NOT add CSS rules here.

| File | Owns |
|---|---|
| `styles/tokens.css` | Google Fonts `@import`, `@tailwind` directives, `:root` + `[data-theme="dark"]` token defs (`--c-*`, `--bg-*`, `--text-*` legacy, motion vars) |
| `styles/base.css` | body/scrollbar, dark-mode Tailwind coercion, theme-switcher, user dropdown, calendar legend, Founder Lab `[data-founder-lab]` rules |
| `styles/utilities.css` | `.num`/`.numeric`/`.mono-num`/`.mono-label`, motion tokens + reduced-motion + universal press/lift transitions, mobile tappable min-heights |
| `styles/primitives.css` | `.kpi-card` theme-aware, `.comisio-card` system, `.skeleton*` foundation |
| `styles/layout.css` | desktop nav pill, mobile header, bottom nav, MMS sheet (`.mms-*`), spotlight, app footer, `.app-ambient-canvas` |
| `styles/modals.css` | `.dm-*` inner content + `.ss-*` schedule-showing + `.dv-*` QuickView + entire `.cm-*` ModalShell layer (in that order — `.dm-*` before `.cm-*`) |
| `features/<feature>/<feature>.css` | All `.dk-*` / `.cl-*` / `.tk-*` / `.pr-*` / `.cal-*` / `.st-*` / `.in-*` / `.cqv-*` / `.dash-*` / `.nlc-*` / `.rdc-*` / `.dlr-*` page-specific rules |
| `features/auth/auth.css` | `.auth-*` |

**Rules for new CSS:**
- New global / utility / primitive / layout rule → put in the appropriate `styles/*.css` file.
- New feature-scoped rule → put in `features/<feature>/<feature>.css`. Never extend `index.css`.
- New modal styling → goes in `styles/modals.css`; prefer ModalShell + existing `.cm-*` / `.dm-*` classes over inventing new ones.
- Do NOT delete CSS without a source scan (`grep -rln <class>` against `frontend/src --include="*.tsx"`). Cross-feature consumers (e.g. `<NoticeBanner>` reading `.cl-notice*` from `clients.css`) work transparently via the import chain.
- Do NOT rename classes without updating all TSX callsites in the same commit.
- Do NOT touch Telegram legacy tokens (`--bg-*` / `--text-*` / `--accent`) — Telegram Mini App still consumes them.

**Deferred (documented for future maintainers):**
- Shared `.dk-*` primitives subset (`dk-page-head`, `dk-kpi-*`, `dk-ai-banner`, `dk-view-switch`) stays inline in `features/deals/deals.css` rather than `styles/primitives.css` — splitting would fragment cascade into 6+ pieces. Same for shared `.cl-notice*`/`.cl-pagination`/`.cl-page-btn` in `features/clients/clients.css`. Cascade is correct because feature CSS loads after primitives.css.

### Frontend large-file / component extraction (1F.3 ✅ complete)

Extracted these inline components into feature/component files:

| Component | New location | Was inline in |
|---|---|---|
| `CreateDealModal` | `features/deals/components/CreateDealModal.tsx` | DealsKanbanPage (5 importers updated) |
| `CreatePropertyModal` | `features/properties/components/CreatePropertyModal.tsx` | PropertiesListPage |
| `PropertyCard` | `features/properties/components/PropertyCard.tsx` | PropertiesListPage |
| `CreateTaskPanel` | `features/tasks/components/CreateTaskPanel.tsx` (now on ModalShell, last raw `cm-overlay` gone) | TasksPage |
| `NavGroup` (+ `NavItem` type) | `components/layout/NavGroup.tsx` | DashboardLayout |
| `MobileMoreSheet` | `components/layout/MobileMoreSheet.tsx` | DashboardLayout |

Shared data/helpers also extracted: `features/deals/constants.ts` now exports `SALES_COLUMNS`/`RENT_COLUMNS`/`statusFromStage`; `features/properties/constants.ts` exports `CATEGORY_CONFIG`; new `features/properties/helpers.ts` for `getCategory`/`getRooms`/`getPricePerMeter`/`statusLabel`.

**Rule:** do NOT import shared components from page files (e.g., never `import { X } from '@/features/.../pages/...'`). Always extract into `features/<feature>/components/` first. Page files own page composition; components own re-usable UI.

**Deferred:**
- `DashboardPage` inner-component extraction — wait for a focused "Dashboard 2.0" pass.
- Legacy edit/new pages (ClientEditPage, ClientNewPage, DealEditPage, PropertyEditPage) — wait for their polish pass.
- Landing redesign and Telegram Mini App theme cleanup.
- Settings sensitive components (`ApiKeyRow` reveal lifetime preserve byte-for-byte).
- Modal focus trap / return-focus-on-close.
- `window.confirm()` → `ConfirmDialog` global migration.
- `ActionSheet` broad adoption.

### Z-index ladder

| Layer | z-index |
|---|---|
| Page content | 1 |
| Header / nav | 30 |
| BottomNav / FAB | 40 |
| Dropdowns / popovers | 80 |
| MobileMoreSheet | 120 |
| Modal overlay | 200 |
| Nested modal | 240 |
| Spotlight (⌘K) | 400 |
| Toast | 9999 |

No random `z-[999]` values. If a new layer is needed, update this table first. Spotlight stays above modals; toasts above everything.

### API contract checklist (Zod lesson)

When adding a field to an entity, verify all 9 layers: frontend type → form payload → **Zod schema** (silently strips unknown fields — root cause of P0-1) → API client → controller → Prisma column → mapper → frontend render → tests. Don't trust the payload alone.

### Prisma safety (reinforced)

- Never `prisma migrate reset` — destroys data
- Never `db push` in staging/prod — only `migrate deploy`
- Schema changes additive-only (nullable / defaulted)
- `--create-only` to preview SQL before applying
- No schema changes mixed with UI/logic refactor — separate tasks

### Visual standard (reinforced)

- `.app-ambient-canvas` is the only authenticated-app background. No `bg-white` / `bg-black` page roots
- Tokens only: `--c-*` family. `#2D5BFF` is banned in new code — use `var(--c-accent)`
- No raw Tailwind `bg-amber-100 text-amber-700` status pills — use `cm-tone-*` or `StatusBadge` (1E)
- Long AI / Telegram-parsed text must be clamped in cards/lists; full text only in QuickView/detail
- `AI ·` label is the preferred banner style — drop personifying verbs ("AI-ассистент обнаружил…") when the data is just a derived count

### Agent execution protocol

**Before editing:**
1. `git status --short` + `git branch --show-current` (must be `dev` unless user says otherwise)
2. Identify scope; inspect relevant files; output a short plan for complex tasks

**During editing:**
- Don't touch unrelated files. No "while I'm here" cleanup
- Frontend-only tasks: don't touch backend / Prisma / migrations
- No destructive commands (`rm -rf`, `migrate reset`, force-push, hook-skip)
- Prefer existing primitives over new patterns
- Preserve business logic unless the task explicitly changes it
- No global search/replace without auditing and reporting it in the plan

**After editing:**
1. Run the build/test command required by the task
2. Output changed files, behavior preserved, intentionally deferred items
3. Provide `git add` commands; do not commit unless the user asks
4. Report build size deltas and any risks / manual QA needed

---

## DO NOT TRUST PAYLOAD ALONE — Full API field checklist

When adding a new field to any entity (e.g. `clientId` on a task):

**Every layer in this chain must be updated. Missing any one layer silently breaks the feature.**

| Layer | What to check |
|---|---|
| 1. Frontend payload | Does the API client send the field? Check `frontend/src/api/*.ts` |
| 2. Frontend type | Is the field in the TS type (`types/*.ts`)? Does it match the API response? |
| 3. Zod schema (backend) | Is the field in the Zod schema used by `validate()` middleware? **Zod silently strips unknown fields.** |
| 4. Controller / service | Does the controller read the field from `req.body`? Does it write to Prisma? |
| 5. Prisma model + migration | Does the DB column exist? Run `--create-only` to preview SQL before applying. |
| 6. Response mapper | Does `mapTask()` / `mapDeal()` / etc. read the field from DB and include it in the response? |
| 7. Prisma `include` | Is the relation included in `findMany` / `create` / `update` queries? |
| 8. Frontend render/filter | Does the UI read `.clientId` or `.client`? Does it filter/display correctly? |
| 9. Tests | Test schema pass-through, mapper output, and the UI filter logic. |

**Root cause of P0-1 (2026-05-31):** `clientId` was present in browser payload, Prisma migration was correct, controller was correct — but `validate(CreateTaskSchema)` stripped `clientId` before the controller saw it because `CreateTaskSchema` did not declare the field. The symptom was "field sent from UI, not saved in DB" — traced to Zod middleware, not the DB layer.

---

## Hard rules — migrations

### Staging/production migration command

**Only use `migrate deploy` for staging and production — never `migrate dev`, never `db push`.**

```bash
# Inside backend container (staging/prod):
npx prisma migrate deploy
```

`migrate deploy` applies pending migrations without generating new ones. It is non-interactive and safe for CI/Coolify. `migrate dev` is for local development only — it may prompt for schema drift and create unintended migrations.

### Never run destructive commands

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
- For AI/Gateway changes: test Telegram E2E (send lead, check the AI label — deterministic `⚡ Быстрый разбор` vs AI `🧠 ИИ-рекомендации` / `🧠 ИИ-анализ объекта` — check `/ai_balance` -1 only on useful AI success, check AiUsageLedger row)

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

### Frontend module structure

Authoritative rules live in `ai-workspace/architecture/comisio-frontend-architecture.md`.

- `frontend/src/components/comisio/` — Comisio shared primitives, including `ModalShell` and `ConfirmDialog`.
- `frontend/src/components/ui/` — legacy small primitives still used by forms.
- `frontend/src/features/<feature>/components/` — feature-specific cards, rows, forms, modals, QuickViews.
- `frontend/src/features/<feature>/pages/` — page-level composition only.
- `frontend/src/utils/` — shared formatting, calculation, and parsing helpers.
- `frontend/src/index.css` — import hub only. New selectors go to `styles/*.css` or `features/<feature>/<feature>.css`.

File size discipline:
- A page file with 10+ internal components should be split — move components to `features/<feature>/components/`.
- Files over 400-500 lines with mixed concerns are a warning sign. Split before adding more.
- New modals must reuse a shared `ModalShell` / `ComisioModal` primitive — not copy-paste from another page.

Acceptable exception: small helper types and utilities co-located in the same file as the component that exclusively uses them. But once a helper is used in 2+ places, extract it.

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

The same Coin-spend invariants apply to the newer Telegram AI paths (lead enrichment, property parse, assistant): 1 Coin only on useful AI success, 0 on fallback/error, deterministic parsing is free. Property AI parse is ledgered with `relatedEntityType = telegram_property_parse` (Admin AI Finance label "AI-разбор объекта"). See **Current project state — 2026-06-19** above for the full label/ledger map and the confirmation-gated property-create flow.

---

## Testing rules

Backend test runner: node:test.

Before finishing any backend change:
```bash
npm test --workspace backend
npm run build --workspace backend
npm run build --workspace frontend
```

Test count baseline: 214 tests as of 2026-05-31. Never merge if count decreases without explanation.

Write source-scan tests for invariants (e.g., "this file must call spendAiCredits with callStatus"). These catch silent regressions across two code paths.
