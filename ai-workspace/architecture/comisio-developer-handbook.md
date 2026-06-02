# Comisio Developer Handbook

**Дата:** 2026-06-01
**Назначение:** практический guide по работе с Comisio: как запустить, дебагать, добавлять фичи, тестировать и безопасно ship'ить.
**Аудитория:** Claude Code, Codex, любой будущий разработчик, founder.

Architecture rules живут в [`comisio-frontend-architecture.md`](comisio-frontend-architecture.md). Этот файл — как практически работать с кодом.

> **Backend coverage disclaimer.** Этот handbook сейчас перевешен в сторону **frontend** workflow — это отражает текущий focus проекта (PAGE-POLISH-1 + QUALITY-FIX-1A/B/C + ARCH-REFACTOR-1A only touched frontend; ARCH-REFACTOR-1B-1F тоже frontend). Backend разделы (Section 10, 11, 12) короче и описывают **существующие правила**, не подробный backend recipe book. Если backend layer становится приоритетным (BL-102 controllers/services split, AI endpoints, REFERRAL-FOUNDATION-1) — добавить отдельный **Backend Handbook** (`comisio-backend-handbook.md`) с deep dive в routes/controllers/services patterns, Prisma queries, ownership checks, scheduler jobs, EU gateway HMAC client. На сегодня — backend secrets, deploy, и safety covered здесь; deeper backend recipe work ждёт своей задачи.

---

## Quick Navigation

**Чаще всего нужное:**
- [Local setup](#5-local-setup) · [Environment variables](#6-environment-variables) · [Common Development Recipes](#23-common-development-recipes) · [Definition of Done](#24-definition-of-done)
- [Debugging guide](#18-debugging-guide) · [Common pitfalls](#19-common-pitfalls) · [Manual QA checklist](#17-manual-qa-checklist)

**Реже, но критично:**
- [Branch and deployment workflow](#4-branch-and-deployment-workflow) · [Prisma / database safety](#11-prisma--database-safety) · [Git / commit workflow](#20-git--commit-workflow)
- [Agent workflow](#21-agent-workflow) · [Backend / API workflow + Zod stripping warning](#10-backend--api-workflow)

**По домену:**
- Frontend: [Frontend dev workflow](#7-frontend-development-workflow) · [Feature folder](#8-feature-folder-workflow) · [Modal workflow](#9-modal-workflow)
- AI / Coins: [AI dev workflow](#12-ai-development-workflow) · [Coins / pricing](#13-comisio-coins--pricing-workflow)
- Integrations: [Telegram / Avito](#14-telegram--avito-workflow) · [SEO / public](#15-seo-and-public-pages-workflow)
- Testing: [Testing and validation](#16-testing-and-validation)

**Контекст и roadmap:**
- [Product overview](#2-product-overview) · [Repository map](#3-repository-map) · [Next roadmap](#22-next-engineering-roadmap)

### Status legend

Разделы и подразделы помечены тегами, чтобы было ясно, что **уже работает**, что **должно стать целевой архитектурой**, и что **запланировано, но не сделано**.

| Tag | Meaning |
|---|---|
| **CURRENT** | Реально существует в коде на 2026-06-01 — можно использовать сегодня |
| **TARGET** | Целевая архитектура — куда движется проект; частично реализовано или ещё нет |
| **PLANNED** | Запланировано (есть BL номер в backlog), но ещё не начато |

Если расхождения между CURRENT и TARGET — это нормально; их закрывают ARCH-REFACTOR-1B-1G блоки. Не "чинить" CURRENT без задачи.

---

## 1. Purpose

Этот handbook — **практическое руководство** по Comisio:
- как запускать backend / frontend / Telegram bot / EU gateway локально
- как добавлять страницу, фичу, API endpoint, миграцию
- как дебагать типичные проблемы
- как делать commits и pushes безопасно
- что является common pitfall и как избежать

Architecture rules (folder layout, primitive contracts, motion tokens, modal stack policy, AI foundation) — в [`comisio-frontend-architecture.md`](comisio-frontend-architecture.md). Когда хочешь понять "почему" — там. Когда хочешь "как сделать" — здесь.

---

## 2. Product overview

Comisio (внутри код = RieltCRM, public brand = Comisio / comisio.ru) — CRM/workspace для риэлторов и агентств.

**Core areas (`/app/*`):**
- **Dashboard** — главная сводка, AI command strip, мини-kanban, recent deals/clients/showings
- **Deals** — kanban (rent / purchase / sale / commercial), list view, showings view, drag/drop по этапам воронки
- **Clients** — база клиентов, Hot/Warm/Cold/Closed статусы, QuickView modal-first
- **Tasks** — operational tasks с overdue/today/soon/later группами, QuickView, status update
- **Properties** — объекты по категориям (residential/rent/commercial), grid/list, Avito import
- **Calendar** — month/week, tasks/deals/showings как события, current-time line
- **Integrations** — Telegram (token-based connect, /lead /today /unlink), Avito (OAuth, import, disconnect)
- **Settings** — profile, security, notifications, modules, team, billing/Coins, API keys

**Дифференциаторы:**
- **Telegram bot** — `/lead` AI-parsing создаёт client + deal + task в один шаг
- **Avito integration** — OAuth, import объявлений, future publish
- **AI parsing** через EU AI Gateway (Anthropic за HMAC-подписанным прокси в Амстердаме, обход RU IP block 403)
- **Comisio Coins** — internal AI credit система (1 Coin = 1 AI call), ledger + admin finance
- **Modal-first workflows** — daily quick actions через QuickView modals

**Visual:** Comisio 2.0 — purple/indigo ambient canvas, liquid glass surfaces, token-driven tones, premium feel. См. AGENTS.md "COMISIO 2.0 VISUAL STANDARD" и Section 6 архитектурного документа.

---

## 3. Repository map

**Status:** **CURRENT** (как есть на 2026-06-01). Папки `components/comisio/{page,data,feedback,controls,modal}/` и `frontend/src/utils/{money,date,text,contact,numbers}.ts` — **TARGET** для ARCH-REFACTOR-1C/E/F, сейчас структура плоская.

Монорепо с npm workspaces. Root `package.json` оркестрирует 4 workspace.

```
.
├── package.json                  ← root workspace orchestrator
├── docker-compose.yml            ← local Postgres + services
├── Dockerfile                    ← backend container (production)
│
├── frontend/                     ← React 18 + Vite + TypeScript SPA
│   ├── src/
│   │   ├── api/                  ← axios clients (admin, ai, analytics, auth, avito, clients, deals, errors, properties, settings, tasks, telegram)
│   │   ├── components/
│   │   │   ├── comisio/          ← shared page primitives (PageHead, GlassControlCluster, KpiStrip/KpiCube, InsightBanner, FilterTabs, ViewSwitch, Skeleton)
│   │   │   ├── ui/               ← legacy primitives (Button, Input, Select, KpiCard)
│   │   │   ├── layout/           ← DashboardLayout, AppFooter
│   │   │   ├── charts/           ← Recharts wrappers
│   │   │   ├── internal/         ← FounderVisualSandbox (env-gated)
│   │   │   └── EmptyState, SpotlightSearch, ErrorBoundary, …
│   │   ├── features/
│   │   │   ├── auth/             ← Login/Register/Forgot/Reset pages
│   │   │   ├── dashboard/        ← DashboardPage + AppSectionPage
│   │   │   ├── deals/            ← DealsKanbanPage + components (DealQuickView, ScheduleShowingModal, CreateTaskModal, ShowingQuickView)
│   │   │   ├── clients/          ← ClientsListPage + ClientNewPage + ClientEditPage + ClientQuickView
│   │   │   ├── tasks/            ← TasksPage + TaskQuickView
│   │   │   ├── properties/       ← PropertiesListPage + PropertyEditPage + PropertyNewPage + PhotoUpload
│   │   │   ├── calendar/         ← CalendarPage + MonthView + WeekView + CreateEventModal + GoogleSyncModal
│   │   │   ├── integrations/     ← IntegrationsPage
│   │   │   ├── settings/         ← SettingsPage
│   │   │   ├── admin/            ← AdminPage + AdminAiFinanceSection + AdminUserBillingDrawer
│   │   │   ├── telegram/         ← TgAuthPage + TgDashboardPage + TgDealPage (Telegram Mini App)
│   │   │   └── landing/          ← Public landing
│   │   ├── store/                ← Zustand stores (authStore, toastStore, dashboardOrderStore)
│   │   ├── router/               ← React Router config
│   │   ├── types/                ← TS types per entity
│   │   ├── utils/                ← date.ts, money.ts, numbers.ts, text.ts, formatContact.ts (1C ✅)
│   │   ├── styles/               ← system-level CSS (1F.2 ✅): tokens/base/utilities/primitives/layout/modals
│   │   ├── i18n/                 ← react-i18next
│   │   ├── config/api.ts         ← runtime API URL detection
│   │   ├── index.css             ← import hub only (50 lines) — DO NOT add rules here
│   │   └── main.tsx
│   ├── public/                   ← manifest.json, offline.html, favicon, icons
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config (CSS-first, no JS config)
│   └── package.json
│
├── backend/                      ← Node.js + Express 5 + TypeScript
│   ├── src/
│   │   ├── app.ts                ← Express bootstrap
│   │   ├── routes/               ← thin route definitions
│   │   ├── controllers/          ← req → service → res mapping
│   │   ├── services/             ← business logic (ai-credits, ai-intake, telegram, avito, claude, settings, etc.)
│   │   ├── middleware/           ← auth, isAdmin, validate (Zod), error handling
│   │   ├── validators/           ← Zod schemas (⚠ Zod silently strips unknown fields — см. Section 11)
│   │   ├── utils/
│   │   ├── config/
│   │   ├── types/
│   │   └── scheduler.ts          ← cron jobs (reminders, no-contact, matching)
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/           ← 15 migrations (additive only — см. Section 11)
│   │   ├── seed.ts / seed.js
│   │   └── dev.db                ← SQLite (not used; PostgreSQL is the real DB)
│   ├── test/                     ← node:test runner; baseline 214 tests
│   ├── tsconfig.json + tsconfig.test.json
│   ├── .env.example
│   └── package.json
│
├── telegram-bot/                 ← Node long-polling bot (separate process)
│   ├── src/bot.js
│   ├── Dockerfile
│   ├── .env.example
│   └── package.json
│
├── eu-gateway/                   ← Fastify + HMAC, Amsterdam VPS, EU AI Gateway
│   ├── src/index.ts
│   ├── test/hmac.test.ts
│   ├── Dockerfile
│   ├── .env.example
│   └── package.json
│
├── ai-workspace/                 ← documentation & planning
│   ├── architecture/
│   │   ├── comisio-frontend-architecture.md   ← architecture rules (1A done, 1B-1G planned)
│   │   └── comisio-developer-handbook.md      ← THIS FILE
│   ├── audits/
│   ├── decisions/                ← ADR-001..009
│   ├── history/completed-work.md
│   ├── prompts/
│   ├── tasks-drafts/
│   │   ├── backlog.md
│   │   ├── next-execution-plan.md
│   │   ├── product-roadmap.md
│   │   └── task-template.md
│   ├── current-status.md
│   ├── agent-operating-manual.md
│   └── agent-start-protocol.md
│
└── AGENTS.md                     ← AI agent rules (read first)
```

**Unknowns / "verify in source":**
- Точные пути `coolify/` или `deploy/` директорий — не найдены отдельно; deploy управляется через Coolify UI, конфиг в env переменных платформы.
- `apps/api/` — не существует; backend в `backend/`.

---

## 4. Branch and deployment workflow

| Branch | Target | URL | Auto-deploy |
|---|---|---|---|
| `dev` | staging | `staging.evometr.ru` (frontend), staging backend через Coolify | yes |
| `main` | production | `comisio.ru`, `www.comisio.ru`, `api.comisio.ru` (production backend), `comisio.ru/tg/auth` (Telegram Mini App) | yes |

**EU AI Gateway**
- Staging: `ai-gateway.evometr.ru`
- Production: `ai-gateway.comisio.ru` (pending — sets via env)

**Telegram-bot**
- Отдельный процесс, long polling
- Production env: `CRM_API_URL=https://api.comisio.ru/api` (**`/api` suffix критичен**), `CRM_APP_URL=https://comisio.ru`, `NODE_OPTIONS=--dns-result-order=ipv4first`

**Правила**
- **`dev` → staging.** Push в `dev` → Coolify auto-deploy. Всегда тестировать на staging перед main.
- **`main` → production.** Push в `main` **только с explicit approval product owner**. Никаких "залью и проверим".
- **Никогда `git push --force main`.**
- **Никогда не assume `test.evometr.ru`** unless user explicitly это назвал. Primary staging URL — `staging.evometr.ru`.
- **Destructive DB changes** (drop, truncate, alter type/nullability) — **deploy запрещён** без explicit approval. См. Section 11.
- После пуша в `dev`: подождать Coolify deploy, проверить deployed dist (`grep -r "some_new_string" backend/dist/` или Coolify deploy logs).
- AI/Gateway изменения — обязательный E2E на staging: send Telegram lead → check `🤖 Распознано AI` → check `/ai_balance` -1 → check AiUsageLedger row.

См. AGENTS.md "Hard rules — deploy and production" для полного протокола.

---

## 5. Local setup

### Prerequisites
- Node.js (LTS-class, проверь актуальную версию в `.nvmrc` если есть, иначе 20+)
- PostgreSQL (либо локальный, либо `docker-compose up postgres`)
- npm (workspaces включены)

### Install + bootstrap
```bash
git clone <repo> && cd rielt_crm_mvp
npm install
# postinstall hook автоматически делает: npm run db:generate --workspace backend
cp backend/.env.example backend/.env       # заполни значения
cp frontend/.env.example frontend/.env     # минимум VITE_API_URL
# Telegram bot и EU gateway env — только если нужны локально
```

### Start everything (concurrent)
```bash
npm run dev
# blue = backend (ts-node src/app.ts)
# green = frontend (vite, host 127.0.0.1)
```

### Start individually
```bash
npm run dev:backend           # → backend on http://localhost:5001 (default; verify in backend/src/app.ts)
npm run dev:frontend          # → frontend on http://localhost:5173
npm run dev:telegram          # → telegram-bot long polling (нужен TELEGRAM_BOT_TOKEN)
# EU gateway локально не нужен — backend сам fallback'нется, или используй staging gateway
```

### Build
```bash
npm run build                 # backend + frontend
npm run build:backend         # tsc → backend/dist/
npm run build:frontend        # tsc -b && vite build → frontend/dist/
npm run predeploy:local       # local pre-deploy: branch/dirty checks + BE tests/build + FE build + EU gateway test
```

### Tests
```bash
npm test --workspace backend                  # node:test runner (396 tests after ARCH-REFACTOR-1G.6/1G.7)
npm --prefix eu-gateway test                  # HMAC tests (eu-gateway is not a root npm workspace)
# Frontend unit tests — пока нет (planned ARCH-REFACTOR-1G)
```

### Common local URLs
- Frontend: `http://localhost:5173` (Vite default; check `frontend/vite.config.ts`)
- Backend API: `http://localhost:5001/api` (set `VITE_API_URL` to this in `frontend/.env`)
- Backend health: `http://localhost:5001/api/health`
- Prisma Studio: `npm run db:studio --workspace backend` → `http://localhost:5555`

### Troubleshooting login/register locally
- Check `frontend/.env` `VITE_API_URL` — должно указывать на backend (`http://localhost:5001/api`)
- Open DevTools Network — посмотри что POST `/api/auth/login` идёт на правильный host
- 401 — backend not running, или JWT_SECRET не установлен
- 403 / CORS — проверь `FRONTEND_URL` в `backend/.env` (должен соответствовать origin фронта)
- DB connection error — `DATABASE_URL` неверный, или Postgres не запущен (`docker-compose up postgres`)
- Browser console errors — `?` open DevTools, F12, look at Network + Console tabs

---

## 6. Environment variables

**Никогда не коммить `.env` файлы.** Все секреты — только в Coolify env / server env / локальные `.env`.

### Frontend (`frontend/.env`, prefix `VITE_`)
| Var | Назначение |
|---|---|
| `VITE_API_URL` | Backend API base URL (e.g. `http://localhost:5001/api` локально, `https://api.comisio.ru/api` в prod) |
| `VITE_SUPABASE_URL` | Legacy Supabase URL — нужен только если используется Supabase Auth (default off) |
| `VITE_SUPABASE_ANON_KEY` | Legacy Supabase anon key — same |
| `VITE_ENABLE_FOUNDER_LAB` | `'true'` чтобы показать Founder Lab триггер. Только для `me@samirgb.ru` в любом случае |

`VITE_*` exposed to client bundle — можно публиковать.

### Backend (`backend/.env`)
| Group | Vars |
|---|---|
| **Server** | `NODE_ENV`, `HOST`, `PORT`, `FRONTEND_URL`, `PUBLIC_API_BASE_URL` |
| **Database** | `DATABASE_URL` (PostgreSQL), `POSTGRES_PASSWORD` |
| **Auth** | `JWT_SECRET` (≥32 char random), `USE_SUPABASE_AUTH` (default false), `ADMIN_EMAILS` (CSV) |
| **Email (password reset)** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET` (must match bot worker), `TELEGRAM_BOT_USERNAME` |
| **Avito** | `AVITO_CLIENT_ID`, `AVITO_CLIENT_SECRET`, `AVITO_WEBHOOK_SECRET` |
| **AI / Anthropic** | `ANTHROPIC_API_KEY` (**только на EU gateway, не на RU backend production**), `CLAUDE_PARSING_MODEL` |
| **AI Gateway (RU backend → EU)** | `AI_GATEWAY_URL`, `AI_GATEWAY_SHARED_SECRET` |
| **AI Finance** | `AI_COIN_SELL_PRICE_RUB` (default `'1'`), `AI_USD_RUB_RATE` (default `'90'`) |
| **Logging** | `LOG_LEVEL` (`error\|warn\|info\|debug`), `AUTH_DEBUG` |
| **Legacy Supabase** | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (service role = backend only) |

### Telegram bot (`telegram-bot/.env`)
| Var | Назначение |
|---|---|
| `TELEGRAM_BOT_TOKEN` | From @BotFather |
| `TELEGRAM_BOT_SECRET` | Shared secret, **must match** backend `TELEGRAM_BOT_SECRET` |
| `CRM_API_URL` | **MUST include `/api` suffix** (e.g. `https://api.comisio.ru/api`). Без `/api` все вызовы → 404 → silent fail |
| `CRM_APP_URL` | Frontend URL для Mini App ссылок (`https://comisio.ru`) |
| `OPENAI_API_KEY` | Optional legacy field |
| `NODE_OPTIONS` | Production: `--dns-result-order=ipv4first` (Alpine/musl + Telegram API DNS gotcha) |

### EU Gateway (`eu-gateway/.env`)
| Var | Назначение |
|---|---|
| `ANTHROPIC_API_KEY` | **Только здесь!** Никогда на RU backend production |
| `GATEWAY_SHARED_SECRET` | HMAC shared secret, must match backend `AI_GATEWAY_SHARED_SECRET`. Generate: `openssl rand -hex 32` |
| `PORT` | Internal port (Caddy terminates TLS, proxies here) |
| `NODE_ENV` | `production` |
| `MAX_RPS` | optional rate limit (default 20) |
| `TIMESTAMP_TOLERANCE_SEC` | anti-replay window (default 300 = 5 min) |

### Rules
- **`VITE_*` / `NEXT_PUBLIC_*` style** = exposed to client bundle, безопасно публиковать
- **Service-role keys, JWT secrets, API tokens** = backend only, никогда в client bundle
- **HMAC secrets, bot tokens** = backend / bot process only
- Production env — только через Coolify UI. Никаких `.env` в `git`
- Никогда не логировать `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, JWT, API keys
- Никогда не хардкодить домены (`evometr.ru`, `comisio.ru`) в runtime — env-driven

---

## 7. Frontend development workflow

**Status:** **CURRENT** — shared primitives под `@/components/comisio` уже работают на 7 страницах после ARCH-REFACTOR-1A. **TARGET** (1E) — добавятся `StatusBadge`, `LiquidCard`, `LiquidRow`, `NoticeBanner`, `EmptyInline`, `FormField`, `Toggle`, `Pagination`, `CopyableToken`.

### Добавляем новую `/app/*` страницу

1. **Создай файл** `frontend/src/features/<feature>/pages/<Feature>Page.tsx`
2. **Compose из shared primitives** (импорт `@/components/comisio`):

```tsx
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  InsightBanner,
  FilterTabs,
  type FilterTabItem,
} from '@/components/comisio'

type Filter = 'all' | 'active' | 'done'

export default function MyFeaturePage() {
  const [filter, setFilter] = useState<Filter>('active')
  const [search, setSearch] = useState('')

  const stats = useMemo(() => ({ /* derived from API data */ }), [/*…*/])

  const filterItems: FilterTabItem<Filter>[] = [
    { id: 'active', label: 'Активные', count: stats.active },
    { id: 'done',   label: 'Готово',   count: stats.done },
    { id: 'all',    label: 'Все',      count: stats.total },
  ]

  return (
    <div className="my-page">
      <PageHead
        crumbs="CRM › Раздел"
        title="Раздел"
        subtitle="Краткое описание."
        actions={
          <GlassControlCluster>
            <div className="dk-search">…</div>
            <button type="button" className="dk-primary-btn" onClick={onCreate}>
              + Новый объект
            </button>
          </GlassControlCluster>
        }
      />

      <KpiStrip>
        <KpiCube label="Всего" value={stats.total > 0 ? stats.total : '—'} delta="…" />
        <KpiCube label="Активных" value={stats.active > 0 ? stats.active : '—'} delta="…" />
        <KpiCube label="…" value="—" />
        <KpiCube label="…" value="—" />
      </KpiStrip>

      <InsightBanner actions={<button className="dk-ai-pill">Подсказка →</button>}>
        {aiText}
      </InsightBanner>

      <div className="cl-controls">
        <FilterTabs<Filter> value={filter} onChange={setFilter} items={filterItems} />
      </div>

      <main className="my-main">
        {/* content */}
      </main>
    </div>
  )
}
```

3. **Add route** в `frontend/src/router/index.tsx`
4. **Используй `--c-*` tokens** для всех цветов. **Никаких `#2D5BFF`**, никаких `bg-amber-100 text-amber-700`
5. **app-ambient-canvas** уже на `DashboardLayout <main>` — page root остаётся transparent
6. **Skeleton** для loading state (см. `@/components/ui/Skeleton`)
7. **EmptyState** для empty state (см. `@/components/EmptyState`)
8. **`cl-notice` / `cl-notice-ok` / `cl-notice-err`** для inline notice banners
9. **Long AI/Telegram parsed text — clamp** (`-webkit-line-clamp: 2`). Full text → QuickView modal
10. **Не копировать** `<div className="dk-page-head">` или `<div className="dk-kpi-card">` markup. Если новая нужная форма не покрыта primitive — это сигнал для extension в ARCH-REFACTOR-1E, не для fork'а в feature

### Что НЕ делать
- **Не вводить новые color hex literal'ы.** Использовать `var(--c-accent)` / `var(--c-rose-soft)` etc.
- **Не дублировать STAGE_LABELS / STATUS_COLORS maps.** Положить в `features/<feature>/constants.ts` (ARCH-REFACTOR-1C).
- **Не вводить animation libraries.** Текущие `--motion-*` CSS tokens + transitions достаточны.
- **Не делать "пока маленький, потом extracts'нем" компонент 400 строк inline в page файле.** Сразу `features/<feature>/components/`.

---

## 8. Feature folder workflow

**Status:** **CURRENT** — структура реализована после ARCH-REFACTOR-1C/1F. Все целевые pages имеют `constants.ts`, дублирующиеся status maps централизованы, тяжёлые компоненты вынесены из page файлов в `components/`.

```
features/<feature>/
  pages/                ← page-level only (composeят primitives + feature components)
    <Feature>Page.tsx
  components/           ← feature-specific cards, rows, modals, forms
    <Feature>Card.tsx
    <Feature>QuickView.tsx
    Create<Feature>Modal.tsx
  constants.ts          ← STATUS_LABELS, STAGE_LABELS, tone maps, options
  utils.ts              ← feature-specific helpers (stuckDays, previewNotes)
  types.ts              ← feature-specific types если не глобальные
  api.ts                ← only if feature has its own wrapper (обычно лежит в src/api/)
```

### Правила
- **Pages композят** primitives + feature components. Pages **не содержат** больших inline компонентов
- **Большие компоненты не остаются embedded** внутри page файлов. >200 строк inline = warning sign
- Feature-specific cards / rows / modals живут в `components/`. Пример: `features/deals/components/DealCard.tsx`, `DealQuickView.tsx`
- Status labels / status colors / stage maps — `constants.ts`. **Не дублировать** в каждом QuickView
- Feature-specific format helpers (`previewNotes`, `stuckDays`) — `utils.ts`
- Generic formatting (`formatMoney`, `dateTimeRu`, `formatPhone`) — `src/utils/`
- **Один файл с >500 строк mixed concerns — кандидат на split**

### CSS placement rule (after 1F)
- New global / utility / primitive / layout / modal CSS → corresponding `frontend/src/styles/*.css` file.
- New feature-scoped CSS → `frontend/src/features/<feature>/<feature>.css`. If creating a new feature folder, add the `@import` line to `index.css`.
- **Never add CSS rules to `index.css`** — it is a 50-line `@import` hub only.
- Modal CSS goes in `styles/modals.css`. Inner classes `.dm-section` / `.dm-input` / `.dm-grid` / `.dm-field` / `.dm-btn` / `.dm-footer-right` / `.dm-error` / `.dm-stage-pill` / `.dm-rent-box` / `.ss-*` / `.dv-*` are active and styled inside ModalShell body. Outer-shell classes (`.deal-modal`, `.dm-header`, `.dm-body`, etc.) were deleted in 1F.4 — do not re-introduce them.
- Cross-feature shared classes that visually live in feature CSS (`.dk-page-head`, `.cl-notice*`, etc.) — leave them where they are; cascade works via global import chain.

### Post-1F status
- ✅ `CreateDealModal` lives in `features/deals/components/CreateDealModal.tsx` (was inline in DealsKanbanPage).
- ✅ `CreatePropertyModal` lives in `features/properties/components/CreatePropertyModal.tsx`.
- ✅ `PropertyCard` lives in `features/properties/components/PropertyCard.tsx`.
- ✅ `CreateTaskPanel` lives in `features/tasks/components/CreateTaskPanel.tsx` (now on ModalShell).
- ✅ `NavGroup` + `MobileMoreSheet` live in `components/layout/{NavGroup,MobileMoreSheet}.tsx`.

### Still deferred (page-specific, low priority)
- `DealCard` is inline in `DealsKanbanPage.tsx` — extraction deferred (not on the critical path).
- `DashboardPage` inner components — deferred to a focused "Dashboard 2.0" pass.
- Legacy edit/new pages (ClientEditPage, ClientNewPage, DealEditPage, PropertyEditPage) — wait for their polish pass.
- Sensitive settings components (`ApiKeyRow`) — extraction would require careful one-time-reveal preservation.
- Status maps дублируются в `DealQuickView`, `ClientQuickView`, `TaskQuickView`, `ShowingQuickView`, page файлах

---

## 9. Modal workflow

**Status:** **CURRENT** — `<ModalShell>` shipped в ARCH-REFACTOR-1B (✅ complete 2026-06-01). Все 10 целевых модалов на нём. CSS layer `cm-*` остаётся как visual primitives (overlay/shell/head/body/footer). Legacy `.dm-*` inner-content классы (`dm-section`, `dm-input`, etc.) активно используются внутри migrated modals — cleanup отложен до 1F.

### Standard usage — **CURRENT**

```tsx
import { ModalShell } from '@/components/comisio'

<ModalShell
  open
  onClose={onClose}
  size="md"                        // 'sm' | 'md' | 'lg' | 'xl' (520/720/920 max-width; sm=400)
  title="Новая задача"
  subtitle="Появится в задачах и календаре"
  icon={<MyIcon />}                // small SVG в .cm-shell-icon slot
  footer={
    <>
      <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>Отмена</button>
      <div className="dm-footer-right">
        <button type="submit" form="my-form-id" className="dm-btn dm-btn-primary" disabled={saving}>
          Создать
        </button>
      </div>
    </>
  }
>
  <form id="my-form-id" onSubmit={handleSubmit}>
    {/* fields */}
  </form>
</ModalShell>
```

### Что ModalShell делает за тебя

- portal в `document.body` (`createPortal`)
- ARIA: `role="dialog"`, `aria-modal="true"`, `aria-labelledby` from `title` (или `aria-label` from `ariaLabel`)
- ESC close — только topmost через module-level `modalStack`
- backdrop click → onClose — только topmost
- `stopPropagation` на shell
- refcounted body scroll lock
- z-index 200 (base) / 240 (`nested={true}`)
- visual layer (overlay, shell, head, close button) — никакого hand-rolled markup

### Правила

- **Use `<ModalShell>` для любого нового modal.** Не копи-пастить overlay/shell mechanics.
- **Не добавлять локальные ESC/backdrop/scroll-lock workaround'ы.** Если ModalShell ведёт себя неправильно — починить в `ModalShell.tsx` системно (как было сделано в 1B.5 для topmost stack).
- **Nested modal** (открывается из уже открытого modal): передать `nested={true}` — это управляет visual z-index (240 vs 200). ESC/backdrop topmost behavior — уже системные, локальные guards не нужны.
- **Submit button outside form**: использовать HTML5 `form="form-id"` attribute. Тело модала содержит `<form id="form-id">`, footer slot имеет `<button type="submit" form="form-id">`.
- **Preserve sensitive token behavior** (Telegram bot token, API key one-time display) — preserve exact DOM exposure pattern. **Никогда не добавлять token в new state shape** что может leak в logger / Sentry / DOM.
- **Mobile bottom-sheet** behavior — handled by `.cm-overlay` media query (`max-height: 92vh`, safe-area-inset-bottom). Ничего ручного не надо.

### Deferred (не делать в `ModalShell` без отдельного блока)
- focus trap (Tab cycling)
- return-focus-on-close к trigger element
- `inert` / `aria-hidden` на background siblings
- broad `window.confirm()` → `ConfirmDialog` adoption (11 callsites)
- broad `ActionSheet` adoption

См. `comisio-frontend-architecture.md` Section 9 + Section 10 (z-index ladder).

---

## 10. Backend / API workflow

**Status:** **CURRENT** — layered structure (routes/controllers/services/middleware/validators) уже соблюдается. Zod stripping warning относится к существующему `validate()` middleware. 9-layer API contract checklist выведен из реального P0-1 bug 2026-05-31. **Backend deeper recipe book — отдельный документ, ещё не написан (см. backend-handbook disclaimer в начале файла).**

### Layered structure
```
backend/src/
  routes/        ← thin: GET /api/clients → controller method
  controllers/   ← read req → call service → map errors to HTTP
  services/      ← business logic, Prisma calls
  validators/    ← Zod schemas applied via validate() middleware
  middleware/    ← auth, isAdmin, validate, error handler
  utils/         ← shared backend utilities
```

### Adding / changing an endpoint safely

1. **Inspect** существующий route/controller/service для feature
2. **Identify owner/user isolation**: ownership check (`where: { id, userId }` в Prisma)
3. **Identify Prisma vs Supabase branch**: новые фичи — Prisma; Supabase legacy phasing out
4. **Check existing error codes** в `errors.ts`
5. **Make smallest safe change**
6. **Add/suggest tests**

### Validation middleware + Zod stripping warning ⚠

**`validate(SomeSchema)` middleware silently strips unknown fields from `req.body` before controller sees them.**

**Real example (P0-1, 2026-05-31):**
- Browser sent `clientId` в `POST /api/tasks` payload ✓
- Prisma migration с `clientId` колонкой существовала ✓
- Controller writing `data.clientId` в Prisma create ✓
- **Bug:** `CreateTaskSchema` Zod не имел `clientId` field → `validate()` стрипал поле → controller получал `undefined` → DB сохранялся `null`

Симптом: "field sent from UI, not saved in DB". Root cause: Zod middleware, не DB layer.

**Защита:**
- Каждое поле в `req.body`, которое controller использует, **обязано быть в Zod schema**
- `.passthrough()` или `.strict()` — explicit choice, не default
- Add regression test: `expect(schema.parse({ ...payload, clientId: 'x' }).clientId).toBe('x')`

### 9-layer API contract checklist (Section 12 архитектурного doc)

Когда добавляешь поле на entity, **все 9 слоёв** должны быть обновлены:

| # | Layer | Where |
|---|---|---|
| 1 | Frontend type/interface | `frontend/src/types/<entity>.ts` |
| 2 | Form/payload | `frontend/src/api/<entity>.ts` или RHF form values |
| 3 | **Zod schema** | `backend/src/validators/` — **silently strips unknown fields** |
| 4 | API client | axios call shape в `frontend/src/api/` |
| 5 | Controller | reads `req.body.<field>` в `backend/src/controllers/` |
| 6 | Prisma model | column в `backend/prisma/schema.prisma` если persisted |
| 7 | Mapper/serializer | возвращает поле в response (`mapTask()`, `mapDeal()`) |
| 8 | Frontend render | UI читает / рендерит / фильтрует поле |
| 9 | Tests | покрывают full path (schema pass-through + mapper output + UI render) |

**Не доверять payload alone.** Symptom "field sent from UI, not saved in DB" — почти всегда Zod middleware.

### Auth & ownership
- All routes под `authMiddleware` (JWT в httpOnly cookie + `Authorization: Bearer`)
- Admin routes под `isAdminMiddleware` (env `ADMIN_EMAILS` CSV; no runtime role management yet)
- **Ownership check** в каждом read/write per entity: `where: { id, userId }` в Prisma queries
- **Bot endpoints** под `X-Bot-Secret` header (`TELEGRAM_BOT_SECRET` matches backend env)

### AI / EU Gateway flow
- RU backend → EU gateway: HMAC-SHA256(`secret`, `timestamp + "." + rawBody`), header `x-gateway-timestamp` (Unix sec)
- EU gateway → Anthropic API (because Anthropic blocks RU IP 403)
- `ANTHROPIC_API_KEY` **только** на EU gateway, **никогда** на RU backend production env
- Anti-replay window: 5 min
- Coin spend invariants — см. AGENTS.md "AI parsing rules", **никогда не нарушать**

См. AGENTS.md "Backend rules" для полного протокола.

---

## 11. Prisma / database safety

**Status:** **CURRENT** — все правила здесь активны. 15 миграций в `backend/prisma/migrations/`. Root `npm run db:push` script deliberately errors out as a safety net (verified в `package.json`).

⚠ **Prisma migrations are destructive-risk work.** Read this section before any schema change.

### Hard rules

- **Never** `prisma migrate reset` — уничтожает все данные
- **Never** `prisma db push` в staging/prod — root `package.json` script `db:push` **deliberately errors** с подсказкой использовать `db:migrate`
- **Never** drop/recreate существующие таблицы
- **Additive by default**: новые поля `nullable` (`String?`, `Int?`) или с `default`. Existing rows должны остаться valid после migration
- **No `ALTER COLUMN`** меняющий type или nullability — **STOP and ask**
- **No statements** removing/overwriting existing rows — **STOP and ask**
- **Production**: `npx prisma migrate deploy` only — non-interactive, safe for CI/Coolify

### Safe migration checklist

1. **Edit `backend/prisma/schema.prisma`** — add field/relation
2. **Generate migration in --create-only mode** (preview SQL):
   ```bash
   cd backend && npx prisma migrate dev --create-only --name describe_change
   ```
3. **Inspect generated SQL**:
   ```bash
   cat backend/prisma/migrations/<timestamp>_describe_change/migration.sql
   ```
   - Если содержит `DROP`, `TRUNCATE`, `CREATE TABLE` на existing table — **STOP**
   - Если содержит `ALTER COLUMN` меняющий type / dropping nullable — **STOP, ask product owner**
4. **Apply locally**:
   ```bash
   npx prisma migrate dev
   ```
5. **Regenerate Prisma client + run tests**:
   ```bash
   cd backend && npx prisma generate
   npm test --workspace backend
   npm run build --workspace backend
   ```
6. **Update mapper, controller, Zod schema, types, frontend type, UI render, tests** — все 9 layers checklist
7. **Commit** with clear message
8. **Push to `dev`** → staging
9. **Verify staging deploy** (через Coolify logs)
10. **Production**: only after explicit product owner approval — `npx prisma migrate deploy` через Coolify

### What's allowed
- Add new nullable column with default
- Add new table
- Add new index
- Add new unique constraint (only if existing rows already unique)
- Backfill data via app-level script after migration

### What requires explicit approval
- Dropping column
- Dropping table
- Changing column type
- Removing nullable
- Adding NOT NULL constraint (without default) on existing table
- Renaming column (Prisma migrate handles, но проверяй SQL — оно может быть DROP + ADD)

См. AGENTS.md "Hard rules — migrations".

---

## 12. AI development workflow

**Status:** **CURRENT** AI foundation (gateway, ledger, Coins, two spend paths) — production-verified 2026-05-29. **PLANNED** (AI-FOUNDATION-1, AI-PRICING-1 — пока без BL номера) — `features/ai/`, AiSourceBadge, Parse Quality, Next Step, Follow-up Draft, Daily Focus, Property Match, Showing Summary.

### Current AI foundation (production-verified) — **CURRENT**
- **EU AI Gateway** (`ai-gateway.evometr.ru` staging, `ai-gateway.comisio.ru` prod pending) — Fastify + HMAC + TLS termination through Caddy
- **Anti-replay**: `x-gateway-timestamp` 5-min window
- **AiUsageLedger** (Prisma) с полями: `provider`, `model`, `inputTokens`, `outputTokens`, `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`
- **callStatus values**: `'success'` (provider called, 1 Coin charged) | `'fallback'` (no API key, 0 Coins) | `'error'` (provider exception, 0 Coins)
- **AiCreditAccount**: per-user balance (monthly + purchased)
- **Comisio Coins**: 1 Coin = 1 AI call
- **spendAiCredits** atomic transaction — единственный entry point для charge
- **Two intake paths** call `spendAiCredits`: `ai-intake.service.ts → parseIntakeMessage` AND `telegram.service.ts → parseLeadTextFromTelegram`
- **Pricing** в `aiProviderCost.service.ts`: Sonnet $3/$15, Haiku $0.80/$4, Opus $15/$75 per MTok input/output
- **Revenue/exchange env**: `AI_COIN_SELL_PRICE_RUB` (default `'1'`), `AI_USD_RUB_RATE` (default `'90'`)
- **Admin AI Finance** dashboard: `GET /api/admin/ai-finance/summary`, `/usage`, `/export.csv` (CSV export, paginated table, summary stats)
- **Model router** `resolveModel(actionType, plan)` — static, env-based
- **canonical actionType**: `lead_parsing` unified across all spend paths

### Rules for future AI features
1. **AI must create real product value, not decorative banners.** "AI ·" label OK для system insights derived из data. **Не personify** ("AI-ассистент обнаружил…") когда данные — derived counts, не LLM inference (QUALITY-FIX-1B уже убрал эту лексику)
2. **AI actions must show coin cost** перед paid AI action. Insufficient balance → paywall/upgrade modal
3. **AI calls must write ledger** with correct `callStatus` (success/fallback/error)
4. **Coin spend invariants** (см. AGENTS.md "AI parsing rules"):
   - Provider success → `aiUsed: true` → 1 Coin charged, `callStatus: 'success'`
   - No API key / local fallback → `aiUsed: false` → 0 Coins, `callStatus: 'fallback'`
   - Provider exception → catch → fallback parse → 0 Coins, `callStatus: 'error'`
5. **Sensitive client data needs PII redaction** перед EU gateway (AI-REDACTION-1, BL-071 planned) — phones, names, emails replaced with placeholders pre-request, merged back post-response in-memory only
6. **AI pricing must align** с admin AI finance dashboard — single source of truth

### Future AI features (см. comisio-frontend-architecture.md Section 13)
- `AiSourceBadge` — "✦ AI" chip on entities created via Telegram parse (frontend-only, simplest)
- Parse quality badge — "Распознано 5 из 6 полей" в DealQuickView
- Next Step — suggested action на stale Deal cards
- Follow-up Draft — AI-drafted message for client
- Daily Focus — daily summary для dashboard top
- Property Match — score client ↔ property
- Showing Summary — auto-parse showing notes

---

## 13. Comisio Coins / pricing workflow

**Status:** **CURRENT** — Coin ledger + admin AI Finance работают; 1 Coin = 1 AI call; coin spend invariants enforced. **PLANNED** — admin-managed pricing table, paywall flow при insufficient coins (BILLING-CREDITS-1, BL-054), AI-PRICING-1.

### Foundation
```
AI action → Coin cost → ledger entry → user balance updated → admin finance view
```

### Rules
- **Show cost before paid AI action.** "Создать → -1 Coin" в primary button или modal footer
- **Insufficient balance** → open paywall / upgrade / add coins path (BILLING-CREDITS-1, BL-054 planned)
- **Don't hardcode prices в scattered UI.** Single source of truth (constants file or admin-managed)
- **Admin-managed pricing** future — позволит менять цены без deploy

### Action-cost draft table (✏ draft — final pricing via admin)

| Action | Cost (draft) |
|---|---|
| Telegram lead parse (`/lead`) | 1 Coin |
| Next step suggestion | 1 Coin |
| Follow-up message draft | 1 Coin |
| Daily focus summary | 2 Coins |
| Property match (client ↔ object) | 2-3 Coins |
| Batch funnel analysis | 5 Coins |

**Не хардкодить** эти числа в pages — только в `features/ai/constants.ts` или admin-managed config.

См. tariff architecture в audits / `TARIFF-ARCH-1` (BL-053 done).

---

## 14. Telegram / Avito workflow

**Status:** **CURRENT** — обе интеграции production-verified (Telegram /lead AI-parsing + Avito OAuth/import). Production gotchas (CRM_API_URL `/api` suffix, NODE_OPTIONS DNS, drainPendingUpdates) — реальные и fragile. **Не трогать без explicit task scope.**

### Telegram

**Components**
- `telegram-bot/` — отдельный Node.js процесс, long polling (ADR-009)
- Backend `telegram.service.ts` — link tokens, /lead parsing, /today, deal/client/task creation
- Frontend `IntegrationsPage` + `SettingsPage` notifications tab — connect/revoke UI

**Behaviors**
- **Link token flow**: user requests token in CRM → backend creates time-limited `RIELT-XXXXXX` → user sends `/start RIELT-XXXXXX` to bot → bot calls backend `/api/telegram/bot/link` → backend pairs Telegram chat ID with user account
- **Token reveal** в frontend Settings/Integrations — **time-limited** (`expiresAt` shown via `dateTimeRu`); token rendered as `<code>` text, not persisted in DOM beyond the one render
- **`/lead`** parsing — `parseLeadTextFromTelegram` → EU gateway → Anthropic → create client + rental deal + task in CRM
- **`/today`** — show today's tasks/showings for the linked user
- **`/unlink`** — direct user to unlink in app
- **`/ai_balance`** — show current Coin balance

**Production gotchas** (do NOT touch unless explicitly assigned)
- `CRM_API_URL` **MUST include `/api`** suffix (`https://api.comisio.ru/api`)
- `CRM_APP_URL` separate (`https://comisio.ru`)
- `NODE_OPTIONS=--dns-result-order=ipv4first` (Alpine/musl + Telegram API IPv6 timeout fix)
- `drainPendingUpdates()` on start — messages во время redeploy теряются; user должен `/start RIELT-XXXXXX` заново
- Telegram-bot должен быть в Coolify сети `coolify` (network isolation otherwise → connect timeouts)

### Avito

**Components**
- Backend `avito.service.ts` — OAuth flow, token refresh, import items, publish, feed
- Frontend `IntegrationsPage` + `PropertiesListPage` Avito import button

**Behaviors**
- **OAuth**: `avitoApi.getOAuthUrl()` → `window.location.href = res.data.url` → Avito redirects back с `?avitoConnected=1` или `?avitoError=…`
- **Import**: `avitoApi.importItems()` returns count, surface as notice
- **Disconnect**: confirm + `avitoApi.disconnect()` + clear local state
- **Publish** (future): `POST /avito/properties/:id/publish` через user's connected account

**Rules**
- **No fake integrations.** Не добавлять "Connect" button which doesn't actually do anything
- **Не логировать** Avito tokens / OAuth secrets
- **Mock external fetch in tests**

### Rules for both
- **Do not touch Telegram bot** unless task explicitly says so. Production gotchas fragile
- **Preserve token reveal safety**: no extra state, no localStorage persistence, no logger output
- **No fake status**: when API unavailable, show "Статус временно недоступен", не fake "Подключено"

---

## 15. SEO and public pages workflow

**Status:** **PLANNED** — весь SEO/referral stack ещё не существует (BL-105..110). Single landing page существует на `/` (legacy RieltCRM branding, ждёт отдельного redesign pass). `/app/*` и `/admin/*` уже под auth gate; `noindex` policy будет enforced в SEO-BASE-1.

### Future SEO foundation (см. backlog BL-105..108) — **PLANNED**

**Order**
1. **SEO-BASE-1** — meta tags, sitemap.xml, robots.txt, OG-теги, structured data, Yandex Metrica
2. **SEO-LANDING-TEMPLATE-1** — reusable `<SeoLanding>` template (hero / features / pricing / faq slots), MDX or JSON-driven
3. **SEO-PAGES-1** — first 10 landing страниц через template (сегменты × города)
4. **SEO-PAGES-2** — expand to 30 pages, internal linking, sitemap update

### Rules
- **`/app/*` и `/admin/*` must be `noindex`.** Authenticated CRM никогда не индексировать
- **Public SEO pages must use reusable template**, не 30 отдельных компонентов = технический долг
- **No raw AI/app private data in public SEO pages.** Don't accidentally leak client lists, deal stats, internal KPIs through SEO landing
- **SEO-BASE-1 before SEO pages.** Meta foundation первой
- **SEO-LANDING-TEMPLATE-1 before SEO-PAGES-1/2.** Template — single source of truth

### Referral (после SEO)
- **REFERRAL-FOUNDATION-1** — Prisma `Referral` / `ReferralRedemption` model, code generation, source tracking, anti-self-referral
- **REFERRAL-MVP-1** — UI "Пригласи друга" в Settings, `/r/:code` landing, Coins начисление, admin overview

---

## 16. Testing and validation

### Command matrix

| Change type | Command(s) |
|---|---|
| Frontend-only UI change | `npm run build --workspace frontend` |
| Backend logic change | `npm test --workspace backend` + `npm run build --workspace backend` |
| API contract change (new field/endpoint) | Both above + manual: send payload, check DB, check response |
| Prisma migration | Review SQL (`--create-only`) + `npx prisma generate` + tests + `migrate dev` locally |
| Telegram bot change | No automated tests yet; manual smoke test in staging Telegram |
| EU gateway change | `npm --prefix eu-gateway test` (HMAC tests) + manual E2E |
| Full check before merge | `npm run build` (root, runs backend + frontend) + `npm test --workspace backend` |

### Test baselines
- Backend: **214 tests** as of 2026-05-31 (node:test runner)
- Frontend: **build clean** as bar (TypeScript via `tsc -b` + Vite); no unit tests yet (Playwright/component tests require explicit approval)
- EU gateway: HMAC test suite

### Rules
- **Never merge if test count decreases** without explanation
- **Don't add tests with `.skip` or `.todo`** — make them pass or delete
- **Source-scan tests** для invariants (e.g., "this file must call spendAiCredits with callStatus") — catch silent regressions across two code paths

### Deploy verification
- After `git push origin dev`: wait for Coolify staging deploy
- `grep -r "some_new_string" backend/dist/` or Coolify deploy logs to confirm fresh dist deployed
- For AI/Gateway changes: Telegram E2E — send lead, check `🤖 Распознано AI`, check `/ai_balance` -1, check AiUsageLedger row

См. AGENTS.md "Testing rules".

---

## 17. Manual QA checklist

Перед PR / push в `main` пройти:

### Auth
- [ ] Login (existing user) — redirect к `/app/dashboard` или `/admin` если admin
- [ ] Register (new email) — pending confirmation flow или auto-login
- [ ] Forgot password — email link
- [ ] Reset password — token from email → new password set
- [ ] Logout — clears session, redirects to login

### Dashboard
- [ ] Loads with KPI strip + AI command strip + блоки
- [ ] Mini-kanban drag-drop preserves order in localStorage
- [ ] QuickView modals open from cards (Deal / Showing / Client / Task)
- [ ] Empty states render when no data

### Clients
- [ ] Create new client → appears in list
- [ ] Open ClientQuickView → status, contacts, related deals/tasks visible
- [ ] Search/filter by status (Hot/Warm/Cold/Closed) works
- [ ] Sort by name/date/budget works
- [ ] Pagination works
- [ ] Delete client → confirm → removed

### Deals
- [ ] Kanban view: drag deal between stages — status persists after refresh
- [ ] List view: row click opens DealQuickView
- [ ] Showings view: shows all showings sorted by date
- [ ] CreateDealModal: full create flow (purchase / sale / rent / commercial)
- [ ] Schedule showing from QuickView → ScheduleShowingModal works
- [ ] Create task from QuickView → CreateTaskModal works
- [ ] CSV export downloads file
- [ ] Delete deal → confirm → removed

### Tasks
- [ ] Create task — appears with correct group (overdue / today / soon / later)
- [ ] Checkbox toggles status (open ↔ done)
- [ ] TaskQuickView opens, edit/save works
- [ ] Delete confirm works
- [ ] Filter Active / Сегодня / Просрочено / В работе / Готово / Все works

### Properties
- [ ] Create property (residential / rent / commercial) — appears in correct category
- [ ] Photo upload works (preview + storage)
- [ ] Grid/list view switch works
- [ ] Status filter works
- [ ] Avito import button — when connected, fetches items
- [ ] Edit property page works
- [ ] Delete confirm works

### Calendar
- [ ] Month view shows tasks/deals/showings as event chips with correct type colors
- [ ] Week view shows hourly grid with all-day strip
- [ ] Today / prev / next navigation works
- [ ] Day click → CreateEventModal opens с pre-filled date
- [ ] Week slot click → CreateEventModal opens с pre-filled date+time
- [ ] GoogleSyncModal opens (button works, sync itself disabled "скоро")

### Integrations
- [ ] Telegram: создать token → reveal panel shows command + expiry → click "Открыть бота" → bot URL opens
- [ ] Telegram: /start RIELT-XXXXXX → Settings shows connected status
- [ ] Telegram: revoke → confirm → disconnected
- [ ] Avito: connect → OAuth redirect → callback → "Подключено" status
- [ ] Avito: import → notice shows count
- [ ] Avito: disconnect → confirm → cleared

### Settings
- [ ] Profile: edit name/phone/city → save → header avatar updates
- [ ] Avatar upload works
- [ ] Password change validates + saves
- [ ] 2FA toggles save
- [ ] Notifications toggles save
- [ ] Modules toggle hide/show in sidebar
- [ ] Team: invite/role-change/delete (if not at limit)
- [ ] Billing: plan info renders, usage bars correct
- [ ] API keys: create → full token shown once → revoke

### Mobile (390 / 430 / 768 px)
- [ ] Bottom nav: 4 tabs + "Ещё", active state indigo
- [ ] Mobile header glass background blends with ambient canvas
- [ ] FAB shows on mobile, opens 3 quick actions
- [ ] MobileMoreSheet slides up smoothly
- [ ] QuickView modals → mobile bottom-sheet behavior
- [ ] All Comisio 2.0 pages: no horizontal page-level overflow
- [ ] Long text clamps don't break layout

### Sensitive data
- [ ] Telegram bot token shown once with expiry
- [ ] API key full token shown once after creation
- [ ] Copy-to-clipboard works on tokens
- [ ] Spotlight search: technical emails (`@rieltcrm.local`, `@comisio.local`) skipped silently
- [ ] `tg:` phone values not rendered raw
- [ ] No console errors with PII

### AI / Coins
- [ ] Coins balance visible in user dropdown
- [ ] "AI временно отключён" banner appears if `isAiBlocked: true`
- [ ] /lead in Telegram → `🤖 Распознано AI` → /ai_balance -1 → ledger row written

---

## 18. Debugging guide

| Symptom | Likely cause / where to look |
|---|---|
| **Frontend white screen** | DevTools Console: TypeError, missing import, build artifact mismatch. Check `frontend/dist/` deployed. |
| **API 401/403** | JWT cookie not set or expired. `auth.middleware.ts`. Verify `FRONTEND_URL` env matches origin (CORS). |
| **CORS errors** | Backend `FRONTEND_URL` env vs actual frontend origin mismatch. Check `app.ts` cors config + `.env`. |
| **API URL wrong** | `VITE_API_URL` in `frontend/.env` или runtime `window.__env.VITE_API_URL`. See `frontend/src/config/api.ts`. |
| **Login/register fails locally** | `JWT_SECRET` missing in `backend/.env` (backend won't start in prod mode). DB connection (`DATABASE_URL`). Email service (`SMTP_*`) if password reset. |
| **Prisma field missing in response** | Mapper не возвращает поле (`mapTask`, `mapDeal`). Or Prisma `include` не включает relation. Or DB column не существует (check migration applied). |
| **Zod stripped field — "sent from UI, not saved"** | **Most common gotcha.** Field в payload + DB column ✓ but Zod schema не разрешает поле → `validate()` middleware strips. Add field в `validators/` schema. See Section 10. |
| **Build TypeScript error** | `npm run build --workspace frontend` shows error. Check imports, types. `tsc -b` runs first, then `vite build`. |
| **Stale staging deploy** | Coolify cache. `grep -r "new string" backend/dist/` — if not present, deploy failed. Check Coolify logs. |
| **Coolify env mismatch** | Local works, staging doesn't. Check Coolify UI env vars for that service. Restart service after env change. |
| **Telegram bot not receiving updates** | Check `CRM_API_URL` includes `/api` suffix. Check `TELEGRAM_BOT_TOKEN` + `TELEGRAM_BOT_SECRET` match. Check bot in coolify Docker network. Check logs for `UND_ERR_CONNECT_TIMEOUT` (DNS/IPv6 issue → set `NODE_OPTIONS=--dns-result-order=ipv4first`). |
| **Telegram bot drained pending on restart** | `drainPendingUpdates()` by design. User must `/start RIELT-XXXXXX` again. |
| **Avito OAuth callback fails** | `?avitoError=...` in URL. Check `AVITO_CLIENT_ID/SECRET` + redirect URI registered in Avito developer console. Backend logs: `avito.service.ts` errors. |
| **AI gateway 401 unsigned** | HMAC mismatch. Verify `AI_GATEWAY_SHARED_SECRET` (RU backend) == `GATEWAY_SHARED_SECRET` (EU gateway). Check timestamp — `x-gateway-timestamp` within 5 min. |
| **AI gateway 403 / RU IP block** | If `ANTHROPIC_API_KEY` accidentally on RU backend → calls Anthropic directly → 403. Remove key from RU env, route through EU gateway. |
| **Coin balance not decrementing** | `spendAiCredits` not called. Check `aiUsed: true` flag in the spend path. Check AiUsageLedger row exists with `callStatus: 'success'`. |

---

## 19. Common pitfalls

- **Zod strips unknown fields silently.** Most common bug source. Add field to Zod schema FIRST. See Section 10.
- **"Payload exists but DB saves null"** = Zod stripping. Not DB. Not Prisma. Not controller.
- **`#2D5BFF` legacy royal blue.** Banned in new code. Use `var(--c-accent)`. ARCH-REFACTOR-1D cleans existing 82 callsites.
- **`RieltCRM` legacy name.** Already removed from index.html title, manifest, offline, auth pages, Settings API blurb (QUALITY-FIX-1A). Still in: landing page (out of scope), dev READMEs (intentional), privacy filters (`@rieltcrm.local` — **must keep**).
- **`@rieltcrm.local` + `@comisio.local` privacy filters must stay** in `formatContact.ts` + `SpotlightSearch.tsx`. They hide technical emails from UI. Removing them = privacy leak.
- **Raw Telegram/AI text breaking layout.** Long AI-parsed notes / `previewNotes` / lead text must be clamped in list/card previews. Full text only in QuickView. Use `-webkit-line-clamp: 1-2`.
- **Modal visual cliff.** Opening a QuickView that uses `bg-amber-100 text-amber-700` from a Comisio 2.0 page feels broken. Migrate all modals to `cm-*` (done in QUALITY-FIX-1C) or wait for ModalShell (1B).
- **Random `z-[999]` values.** No. Use the ladder (Section 10 of architecture doc). Spotlight stays above modals; toast above everything.
- **`prisma migrate reset` / `db push` danger.** Both destroy data on existing DB. Root `npm run db:push` is `echo "ЗАПРЕЩЕНО" && exit 1`. Use `db:migrate` only.
- **Adding 30 SEO pages as 30 separate components.** Use template (BL-106). Otherwise = 30 files of duplicate JSX.
- **Adding "AI" banners that aren't real AI.** "AI · обнаружил X задач" when X is just a `filter().length` = misleading. Use neutral copy ("AI · N задач требуют follow-up") — implies surfacing, not inference. Real AI = real EU gateway call → ledger row → Coin cost. QUALITY-FIX-1B already cleaned existing copy.
- **Don't rename `bieltcrm-frontend` / `rielt-crm-mvp` package names.** Internal identifiers. Public brand is Comisio (UI strings, manifest, etc.).
- **Touching Telegram bot without explicit task assignment.** Production gotchas (CRM_API_URL suffix, NODE_OPTIONS, drainPendingUpdates) fragile. Don't optimize without scope.
- **Force-push to main.** Never. Period.

---

## 20. Git / commit workflow

### Per-change discipline

1. **Small atomic commits.** One feature / refactor block per commit.
2. **Run `git status --short` before AND after.** Confirm only intended files staged.
3. **Stage by name.** `git add path1 path2` not `git add -A` или `git add .` — accidentally stages `.env`, test artifacts, `node_modules`.
4. **Clear commit message.** Format used in repo:
   ```
   <type>: <summary>

   Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
   ```
   Types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`.
5. **No `--amend` on pushed commits.** Create new commit instead.
6. **Never `git push --force main`.** Period.
7. **Push `dev`** for staging. Wait for Coolify deploy + verify.
8. **PR / merge to `main`** only with explicit product owner approval + pre-main checklist (security, AI ledger, E2E Telegram).

### Commit content rules

- **Don't commit `.env` files.** All env via Coolify / server env.
- **Don't commit large binaries** (use git-lfs if needed).
- **Don't commit `console.log` / debug statements** unless DEV-gated.
- **Don't skip pre-commit hooks** (`--no-verify`) unless user explicitly approves.

### Report after each commit
- Changed files list (`git diff --cached --stat`)
- Behavior preserved (handlers, API calls, modals, sensitive flows)
- Intentionally deferred items
- Risk / manual QA needed

### Commit message examples

Берём из реальной истории `dev` branch — это форма, в которой репозиторий уже работает.

**Feature (новый функционал):**
```
feat: polish properties page with Comisio 2.0 design

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
```

**Refactor (без изменения поведения):**
```
refactor: migrate calendar page to Comisio primitives

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
```

**Fix (баг):**
```
fix: clamp long parsed deal text in deals list

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
```

**Docs (документация):**
```
docs: record Comisio 2.0 visual rollout

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
```

**Multi-line с обоснованием (когда нужен контекст почему):**
```
refactor: extract DealCard out of DealsKanbanPage

Page file dropped from 1219 to 920 lines. DealCard now lives in
features/deals/components/DealCard.tsx; only the kanban grid logic
remains in the page. No visual or behavior change.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
```

**Запрещённые формы:**
- `wip` / `temp` / `fixes` без контекста — не информативны
- `Update` / `Changes` / `Updated files` — мусор
- All-caps shouting (`FIX CRITICAL BUG!!!`) — не нужен
- Smiley/emoji кроме `✅/✔️` в плановых статус-заметках где этот стиль уже укоренился
- Commit без Co-Authored-By trailer когда работает агент — нарушает CONTRIBUTING contract

### How to write a commit message in a HEREDOC

Для multi-line messages используй HEREDOC, чтобы избежать escaping mess:
```bash
git commit -m "$(cat <<'EOF'
feat: add ModalShell primitive

Migrate GoogleSyncModal as canary. Preserves Escape/backdrop/
stopPropagation, no business logic change.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## 21. Agent workflow

(Same as Section 15 of `comisio-frontend-architecture.md` — repeated here for handbook completeness.)

### Before editing
1. `git status --short`
2. `git branch --show-current` — must be `dev` unless user explicitly says otherwise
3. Identify scope (which files / features / out-of-scope)
4. Inspect relevant files (Read > Edit > Verify)
5. Output a short plan if задача сложная (3+ files, миграция, new component)

### During editing
- **Don't touch unrelated files.** No "while I'm here" cleanup.
- **Frontend-only tasks: don't touch backend / Prisma / migrations.**
- **No destructive commands** (`rm -rf`, `prisma migrate reset`, force-push, hook-skip).
- **Prefer existing primitives** over new patterns. Check `components/comisio/` first.
- **Preserve business logic** unless task explicitly changes it.
- **No global search/replace** without auditing and reporting it in the plan.

### After editing
1. Run build/test command required by task scope
2. Output changed files, behavior preserved, intentionally deferred items
3. Provide `git add` commands; **don't commit unless user asks**
4. Report build size deltas + any risks / manual QA needed

### Anti-patterns (do not do)
- "Я заодно пофиксил..." — нет
- "Это мелочь, в plan не вписывал" — нет
- "Build clean ✓" без actual output — нет
- "Migrated all pages" в задаче про одну страницу — нет
- "Added new utility class because it felt right" — нет

---

## 22. Next engineering roadmap

В порядке исполнения. Каждый блок имеет BL номер в `ai-workspace/tasks-drafts/backlog.md` и подробности в `ai-workspace/tasks-drafts/next-execution-plan.md`.

1. **ARCH-REFACTOR-1B — ModalShell** (BL-098, ✅ done 2026-06-01) — ModalShell + 10 modal migration. Focus trap, return-focus, broad confirm() replacement deferred.
2. **ARCH-REFACTOR-1C — Utils / constants** (BL-099, ✅ done 2026-06-01) — `utils/{money,numbers,text,date}.ts` + feature `constants.ts`.
3. **ARCH-REFACTOR-1D — Token unification** (BL-100, ✅ done 2026-06-01) — app shell `#2D5BFF` removed.
4. **ARCH-REFACTOR-1E — UI primitives** (BL-101, ✅ done 2026-06-01) — StatusBadge/NoticeBanner with canary; other primitives exported.
5. **ARCH-REFACTOR-1F — CSS / page split** (BL-102, ✅ done 2026-06-02) — `index.css` → import hub; 6 styles/* + 9 features/* CSS files; CreateDealModal/CreatePropertyModal/PropertyCard/CreateTaskPanel/NavGroup/MobileMoreSheet extracted; dead modal CSS + App.css removed; last CSS `#2D5BFF` swapped.

6. **ARCH-REFACTOR-1G — QA / testing contracts ✅ complete / Block 1 closed 2026-06-02** (BL-111)
   - **1G.1 ✅:** [comisio-qa-testing-contracts.md](comisio-qa-testing-contracts.md) — 12-flow manual QA runbook, 9-layer API/Zod contract checklist, 16 frontend invariants, validation command matrix.
   - **1G.2–1G.6 ✅:** backend regression coverage for Zod contracts, Deals ownership, Clients/Tasks/Properties ownership + P0 task `clientId` fix, Telegram intake, and AI ledger invariants. Backend total documented at **396 tests**.
   - **1G.7 ✅:** `scripts/pre-deploy.sh` + `npm run predeploy:local` for local pre-deploy validation. Runs branch/dirty checks, architecture greps, backend tests/build, frontend build, and EU gateway HMAC test. No runtime behavior, Prisma, Telegram, EU gateway, dependency, Husky, Playwright, or CI/CD changes.

7. **FLOW-QA-1 — End-to-end realtor workflow QA** (BL-103)
   lead → client → deal → task → showing → result; Telegram intake; Dashboard daily; Mobile.

8. **MOBILE-PASS-1** (BL-093) — final mobile polish on new primitives.

9. **PROPERTY-QUICKVIEW-1** (BL-090) — last modal-first quickview.

10. **AI-FOUNDATION-1** (future) — `features/ai/` + `AiSourceBadge` (frontend-only canary).

11. **AI-PRICING-1** (future) — admin-managed AI action pricing + Coin paywall flow.

12. **Growth foundation** (BL-105..110):
    - SEO-BASE-1 (meta / sitemap / OG / structured data / Yandex Metrica)
    - SEO-LANDING-TEMPLATE-1 (`<SeoLanding>` reusable)
    - SEO-PAGES-1 (first 10 landing pages)
    - SEO-PAGES-2 (expand to 30)
    - REFERRAL-FOUNDATION-1 (Prisma model + code generation)
    - REFERRAL-MVP-1 (UI + `/r/:code` + Coins start)

---

## 23. Common development recipes

Практические рецепты на типичные задачи. Каждый рецепт — minimum viable workflow без лишних шагов; для глубокого rationale → architecture doc.

### 23.1 Add a new field on an entity (e.g. `clientId` on task)

Применять **9-layer API contract checklist** ([Section 10](#10-backend--api-workflow)). Минимальный набор изменений:

```
1. backend/prisma/schema.prisma                ← add column (nullable / default)
2. cd backend && npx prisma migrate dev --create-only --name add_<field>_to_<entity>
3. inspect generated SQL → if has DROP/ALTER COLUMN: STOP, ask
4. npx prisma migrate dev                       ← apply locally
5. backend/src/validators/<entity>.ts          ← add field to Zod schema (CRITICAL — Zod strips unknown silently)
6. backend/src/controllers/<entity>.ts         ← read req.body.<field>, pass to service
7. backend/src/services/<entity>.ts            ← write to Prisma create/update
8. backend/src/utils/mappers.ts (or service)   ← include field in response shape
9. frontend/src/types/<entity>.ts              ← add to TS type
10. frontend/src/api/<entity>.ts               ← include in payload type
11. frontend/src/features/<entity>/...         ← form / render / filter
12. backend test                                ← assert schema accepts field + mapper returns it
13. npm test --workspace backend
14. npm run build --workspace frontend
```

**Watch:** если step 5 (Zod) пропущен — backend будет работать в dev (where validate may be permissive), но fail в prod silently. Test the schema pass-through explicitly.

### 23.2 Add a new `/app/*` page (after 1F)

```
1. frontend/src/features/<feature>/                       ← create feature folder
   ├── pages/<Feature>Page.tsx                            ← page composition (PageHead + KpiStrip + ...)
   ├── components/                                        ← feature-specific reusable components
   ├── constants.ts                                       ← STATUS_LABELS, tone maps (if duplicated)
   ├── helpers.ts                                         ← pure data-shape helpers (optional)
   └── <feature>.css                                      ← feature-scoped CSS (`.<feature>-*` namespace)

2. frontend/src/index.css                                 ← add @import './features/<feature>/<feature>.css';
   (Feature CSS files load AFTER styles/* so they can override primitives.
    Add the import in alphabetic / logical order with existing feature imports.)

3. frontend/src/features/<feature>/pages/<Feature>Page.tsx
   - compose PageHead + GlassControlCluster + KpiStrip + InsightBanner + FilterTabs/ViewSwitch
   - import from '@/components/comisio'
   - if needed: NoticeBanner, StatusBadge, EmptyInline from same barrel
   - page root: <div className="<feature>-page"> with min-height + transparent bg
   - use existing `.app-ambient-canvas` already applied by DashboardLayout <main>
   - format money via formatMoney/formatCurrencyRub/formatCompactMoney from '@/utils/money'
   - parse number inputs via parseNumberInput from '@/utils/numbers'
   - format dates via formatLocalDate/formatShortDateRu from '@/utils/date'
   - text helpers (clampText, normalizeWhitespace, initials, joinNonEmpty) from '@/utils/text'

4. frontend/src/features/<feature>/components/
   - any reusable card/row/modal → its own file from day one (do not inline into page)
   - any modal → use <ModalShell> from '@/components/comisio' (no raw cm-overlay)

5. frontend/src/router/index.tsx              ← add { path: 'app/<feature>', element: <FeaturePage /> }

6. (optional) frontend/src/components/layout/DashboardLayout.tsx
   - add to mainNav or analyticsNav array if it's a top-level /app menu item

7. npm run build --workspace frontend         ← MUST pass
```

**Reference implementations**:
- `ClientsListPage.tsx` + `clients.css` + `clients/constants.ts` + `clients/components/ClientQuickView.tsx` — full Comisio 2.0 flow with QuickView modal.
- `PropertiesListPage.tsx` + `properties.css` + `properties/constants.ts` + `properties/helpers.ts` + `properties/components/{PropertyCard,CreatePropertyModal}.tsx` — page + card + modal extraction pattern (post-1F.3).
- `TasksPage.tsx` + `tasks.css` + `tasks/components/CreateTaskPanel.tsx` — page + panel-on-ModalShell pattern.

**Anti-patterns**:
- ❌ Inlining `CreateXModal` definition inside `<Feature>Page.tsx`. Always extract into `features/<feature>/components/` from day one.
- ❌ Importing components from another page file (`import { X } from '@/features/.../pages/...'`). Always import from `components/`.
- ❌ Adding CSS rules to `index.css`. Only `@import` chain belongs there.
- ❌ Hand-rolling `<div className="cm-overlay">…</div>`. Always use `<ModalShell>`.
- ❌ Hand-rolling status badges with `rounded-[5px] px-2 py-0.5 text-[11px] font-semibold cm-tone-*`. Use `<StatusBadge tone="…" />`.
- ❌ Hand-rolling notice divs with `cl-notice cl-notice-ok|err`. Use `<NoticeBanner tone="ok|err">`.

### 23.3 Add a new shared primitive

Только если pattern повторяется в **3+** местах. Иначе оставить feature-local.

```
1. frontend/src/components/comisio/<Primitive>.tsx ← new
   - typed props (no any)
   - reuse existing CSS classes from index.css if possible
2. frontend/src/components/comisio/index.ts    ← export from barrel
3. (optional) frontend/src/components/comisio/index.ts comment ← note current/target status
4. migrate 1-2 sites as canary
5. document in this handbook section 7 if it's a page-level primitive
```

**Не делать:** компонент с 12 props "на вырост" перед первым реальным use case.

### 23.4 Migrate a modal to ModalShell (1B ✅ complete — pattern reference)

Все 10 целевых модалов мигрированы 2026-06-01. Если в будущем найдётся ещё один hand-rolled modal — следовать этому паттерну:

```
1. import { ModalShell } from '@/components/comisio'
2. Wrap existing inner form/body with <ModalShell open onClose title subtitle icon footer>
3. Remove inline overlay div + Escape useEffect + stopPropagation handlers (ModalShell owns them)
4. Move footer buttons into the footer prop slot. If submit lives in footer, use form="form-id" HTML5 attribute
5. Keep all form handlers and API calls UNTOUCHED
6. NO local closeOnEscape={!nestedOpen} or closeOnBackdrop={!nestedOpen} guards — topmost behavior is systemic
7. Build + manual smoke (open/close/Escape/backdrop/nested)
8. Commit per-modal
```

**Известный остаток:** `frontend/src/features/tasks/pages/TasksPage.tsx` — `CreateTaskPanel` (не Modal, "panel") обёрнут в raw `<div className="cm-overlay">`. Не входил в 10-modal scope; мигрировать в отдельном блоке либо во время 1F.

### 23.5 Add an AI action (PLANNED, design-stage)

After AI-FOUNDATION-1 ships:

```
1. backend/src/services/aiActions/<action>.service.ts ← new
   - call EU gateway via existing HMAC client
   - parse response with Zod
   - call spendAiCredits with correct actionType + callStatus
   - return result OR fallback
2. backend/src/controllers/aiActions.controller.ts ← thin wrapper
3. backend/src/routes/aiActions.ts ← POST /api/ai/actions/<action>
4. backend/src/validators/aiActions.ts ← Zod schemas
5. backend test ← cover success + fallback + error + Coin spend
6. frontend/src/features/ai/api.ts ← typed wrapper
7. frontend/src/features/ai/components/AiActionButton.tsx ← shows coin cost
8. integrate into the relevant page/QuickView
```

**Invariants:**
- Provider success → `aiUsed: true`, 1 Coin charged, `callStatus: 'success'`
- No API key → `aiUsed: false`, 0 Coins, `callStatus: 'fallback'`
- Provider exception → catch → fallback path → 0 Coins, `callStatus: 'error'`

### 23.6 Add an admin-only endpoint

```
1. backend/src/routes/admin/<area>.ts          ← protected by isAdminMiddleware
2. backend/src/controllers/admin/<area>.ts
3. backend/src/services/admin<Area>.service.ts
4. ADMIN_EMAILS env уже gates access; no runtime role table yet
5. add tests with both admin + non-admin caller (expect 403 for non-admin)
6. frontend/src/api/admin.ts wrapper
7. frontend/src/features/admin/ component
```

### 23.7 Replace a Tailwind tonal block with token-based badge

For 1D pass or when touching code that uses raw `bg-amber-100 text-amber-700`:

```
Before: className={`rounded-[5px] px-2 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-700`}
After:  className={`rounded-[5px] px-2 py-0.5 text-[11px] font-semibold cm-tone-amber`}

Mapping (cm-tone-*):
  slate / gray  → cm-tone-slate
  amber / yellow → cm-tone-amber
  rose / red    → cm-tone-rose
  emerald / green → cm-tone-green
  blue / indigo / violet → cm-tone-accent
  cyan          → cm-tone-cyan
```

Не делать blind global replace — пройтись по callsite, проверить semantic match (например, `amber` иногда означает warning, иногда medium priority).

### 23.8 Run a destructive-shaped migration safely

Если task требует drop column / change type / remove nullable — это **explicit approval territory**:

```
1. STOP. Re-read AGENTS.md + Section 11.
2. Write proposed migration SQL in chat, get explicit user approval.
3. Locally: backup database before applying
4. npx prisma migrate dev --create-only --name <describe>
5. Inspect SQL — every line
6. If approved: npx prisma migrate dev
7. Test with existing data (seed.js / staging snapshot if possible)
8. Document in commit message what was dropped and why
9. Production deploy ONLY after staging E2E + explicit owner approval
```

Если задача не требует destructive change — найти additive alternative (new nullable column, dual-write period, lazy migration).

### 23.9 Diagnose "field sent from UI, not saved in DB"

(Most common Comisio bug class — see [Section 19](#19-common-pitfalls) common pitfalls.)

```
Checklist (in order):
1. Browser DevTools Network tab → request payload includes field? ✓/✗
   - If ✗: frontend api/form bug, fix there
2. backend/src/validators/<entity>.ts schema includes field?
   - .strict() blocks unknown → 400 error
   - .strip() (default) silently removes → CHECK HERE FIRST
   - Add field to schema, restart backend, retry
3. backend/src/controllers/<entity>.ts reads req.body.<field>?
4. backend/src/services/<entity>.ts writes to Prisma?
5. Prisma column exists? backend/prisma/schema.prisma → run `npx prisma db pull --print` to see DB shape
6. mapper returns field in response?
7. Add backend test: `expect(schema.parse({ ...validBody, <field>: 'x' }).<field>).toBe('x')`
```

90% случаев — step 2 (Zod). Это документированный P0-1 (2026-05-31).

---

## 24. Definition of Done

**Status:** **CURRENT** — это working contract на 2026-06-01. Каждая задача (refactor, feature, fix, docs) считается *done* когда:

### 24.1 For any task (universal)

- [ ] `git status --short` чист на старте; на финише только намеренно изменённые файлы
- [ ] Branch = `dev` (или explicit other branch user named)
- [ ] Task scope соблюдён — нет unrelated changes / "while I'm here" cleanup
- [ ] Build commands required by task scope passed clean (см. matrix [Section 16](#16-testing-and-validation))
- [ ] Report включает: changed files, behavior preserved, intentionally deferred items, risks, manual QA notes
- [ ] `git add` commands provided для review (commit/push **только** по explicit user request)

### 24.2 Frontend code task

- [ ] `npm run build --workspace frontend` clean (no TypeScript errors, no Vite warnings except known chunk-size)
- [ ] No `console.log` / `console.debug` без DEV gate (`if (import.meta.env.DEV)`)
- [ ] No hardcoded `#2D5BFF` или raw Tailwind tonal blocks (`bg-amber-100 text-amber-700`) в новом коде
- [ ] Tokens used (`var(--c-*)`)
- [ ] Shared primitives used когда применимо (PageHead/KpiStrip/InsightBanner/etc.)
- [ ] Long AI/Telegram-parsed text clamped (`-webkit-line-clamp`)
- [ ] Mobile считан (390/430/768 px) — no horizontal page overflow
- [ ] Skeleton / EmptyState / Notice patterns используются для loading/empty/error
- [ ] `prefers-reduced-motion` respected если добавлены анимации
- [ ] Sensitive controls preserved (Telegram token reveal, API key one-time display, password fields)

### 24.3 Backend code task

- [ ] `npm test --workspace backend` passes; test count >= 214 (baseline) unless explained
- [ ] `npm run build --workspace backend` clean
- [ ] Zod schema covers every field controller reads from `req.body` ([Section 10](#10-backend--api-workflow))
- [ ] Ownership check (`where: { id, userId }`) на read/write per-entity routes
- [ ] Admin routes protected by `isAdminMiddleware`
- [ ] No secrets logged (JWT, ANTHROPIC_API_KEY, AI_GATEWAY_SHARED_SECRET, bot tokens, API keys)
- [ ] No hardcoded domains (`evometr.ru`, `comisio.ru`) in runtime code — all via env
- [ ] If AI spend path touched: `spendAiCredits` invariants intact (success/fallback/error → 1/0/0 Coins)
- [ ] If new error code: documented in errors module + response mapper

### 24.4 Prisma migration task

- [ ] Migration is **additive only** (new nullable column or with default; new table; new index)
- [ ] Generated SQL inspected via `--create-only` flow before apply
- [ ] No `DROP`, `TRUNCATE`, `ALTER COLUMN` changing type/nullability without **explicit user approval**
- [ ] Local migration applied + Prisma client regenerated + tests passing
- [ ] All 9 API contract layers updated for new field (Section 10)
- [ ] **Production deploy ONLY** after staging E2E + explicit product owner approval
- [ ] **Never** `prisma migrate reset` / `prisma db push`

### 24.5 Docs-only task

- [ ] No runtime code modified (`git diff --stat` shows only `.md` files)
- [ ] No invented commands (use `verify in package.json` if unknown)
- [ ] No invented file paths (use "not found / verify" tag)
- [ ] Existing context preserved (staging rules, Prisma safety, AI Finance, Telegram production, Founder Lab, privacy filters)
- [ ] Links to other docs use relative paths that resolve
- [ ] No frontend build run (docs don't need build verification)

### 24.6 Telegram / Avito task

- [ ] Production gotchas preserved (CRM_API_URL `/api` suffix, NODE_OPTIONS DNS, drainPendingUpdates)
- [ ] No fake integration UI / fake status added
- [ ] Tokens / OAuth secrets never logged
- [ ] Manual smoke test on staging Telegram bot if bot logic changed (`/lead`, `/today`, `/unlink`, `/ai_balance`)
- [ ] Avito OAuth callback тестирован если flow touched

### 24.7 Refactor task

- [ ] Visual / behavioral output **identical or extremely close** to pre-refactor
- [ ] No business logic change (handlers, API payloads, validation, ownership checks)
- [ ] Files touched are within stated scope; no surprise migrations
- [ ] Build clean
- [ ] Report explicitly says "behavior preserved" with checklist of preserved items
- [ ] One refactor block per commit

### 24.8 Deployment / merge to `main`

- [ ] Staging E2E pass on `dev` (`staging.evometr.ru`)
- [ ] Coolify staging deploy logs verified
- [ ] Pre-main security checklist run (см. `ai-workspace/security/pre-main-security-checklist.md` if exists)
- [ ] AI Finance ledger row spot-check after AI-touching changes (`callStatus: 'success'`, provider cost > 0)
- [ ] Telegram E2E if bot/gateway touched (`/lead` → `🤖 Распознано AI` → `/ai_balance` -1)
- [ ] **Explicit product owner approval** для merge `dev → main`
- [ ] No `git push --force main`. Period.

---

## Связанные документы

- [AGENTS.md](../../AGENTS.md) — operational rules для агентов (short)
- [comisio-frontend-architecture.md](comisio-frontend-architecture.md) — architecture rules (long, "почему")
- [comisio-qa-testing-contracts.md](comisio-qa-testing-contracts.md) — QA runbook, API/Zod contract checklist, frontend invariants, automation plan (1G.1 ✅)
- [ai-workspace/current-status.md](../current-status.md) — текущий статус продукта
- [ai-workspace/tasks-drafts/next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — ближайшие задачи
- [ai-workspace/tasks-drafts/backlog.md](../tasks-drafts/backlog.md) — все BL задачи
- [ai-workspace/tasks-drafts/product-roadmap.md](../tasks-drafts/product-roadmap.md) — product roadmap
- [ai-workspace/history/completed-work.md](../history/completed-work.md) — completed work archive
- [ai-workspace/decisions/architecture-decisions.md](../decisions/architecture-decisions.md) — ADR log
