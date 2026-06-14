# Project Structure Audit — Comisio / RieltCRM (PROJECT-STRUCTURE-AUDIT-1)

**Date:** 2026-06-14 · **Author:** analysis pass (read-only, no code changes).
**Repo state:** `dev` = `origin/dev` = `290ec18` · `main` = `origin/main` = `cad0ed2`.
**Source-of-truth rule:** where the **roadmap docs disagree with the repo/commits/QA**, this audit trusts
the newer source (`current-status.md`, git log, `ai-workspace/qa/*`). The roadmap docs
(`tasks-drafts/product-roadmap.md` 2026-05-31, `next-execution-plan.md` 2026-06-06) are **stale** — they
predate the entire June 11–14 Telegram-AI-Operator + infra-hardening + task-modal work (see §Contradictions).

---

## 1. Module map

### 1a. Product modules
| Module | Where | State |
|---|---|---|
| CRM core (auth, layout, dashboard) | `frontend/src/features/{auth,dashboard}`, `backend auth/analytics` | ✅ live |
| Clients | `features/clients`, `backend clients.*` | ✅ live (CRUD, list/detail/quickview) |
| Tasks | `features/tasks`, `backend tasks.*` | ✅ live (CRUD, create modal fixed 2026-06-14) |
| Properties | `features/properties`, `backend properties.*` | ✅ live (CRUD, photos, quickview; minor WIP uncommitted) |
| Deals / showings | `features/deals`, `backend deals.*` (`Deal`,`DealTask`,`DealActivity`,`DealShowing`) | ✅ live (kanban, edit, showings) |
| Telegram AI Operator | `telegram-bot/`, `backend telegram.*` | ✅ live (deterministic intents + AI classifier fallback) |
| AI Controller / billing | `backend ai.*`, `ai-credits`, `ai-runtime`, `AiCreditAccount/Ledger/Job` | ✅ live (Comisio Coins, env-gated runtime) |
| Admin / agency layer | `features/admin`, `backend admin.*`, `TeamMember`,`PlatformAuditLog` | ✅ live (AI finance, controls, telegram logs) |
| Integrations | `features/integrations`, `backend avito.*`, `AVITO_INTEGRATION.md` | 🟡 Avito live; others backlog |
| Calendar | `features/calendar` | ✅ live |
| Landing / marketing | `features/landing` | ✅ live |
| Reporting | weekly report runner (`ai-runtime`), admin finance | 🟡 partial |

### 1b. Technical modules
| Module | Where | Notes |
|---|---|---|
| Backend API | `backend/src` — 11 route groups (`admin, ai, analytics, auth, avito, clients, deals, properties, settings, tasks, telegram`) | Express + Prisma; service-extracted (Backend Refactor Phase #1 closed 2026-06-07; ~1416+ tests) |
| Frontend UI | `frontend/src` — 12 features, 27 pages | React 19 + Vite + Tailwind; SWR data layer (admin); `@/components/comisio` design system; FE architecture guard (BL-169) |
| Telegram bot runtime | `telegram-bot/src` — `bot.js` + ~24 pure modules | Node, no provider calls (AI via backend); single-poller DB lease; health/runtime guards |
| EU AI Gateway | `eu-gateway/`, runs on EU host `:3100` | HMAC-signed Anthropic proxy; ⚠️ observed unhealthy (separate follow-up) |
| Database / Prisma | `backend/prisma` — **27 models, 23 migrations** | additive migration discipline |
| Auth / security | JWT httpOnly cookies, fail2ban, bot-secret guard, IDOR isolation | ✅ hardened |
| CI/CD | `.github/workflows/` — `quality.yml`, `deploy.yml`, **`telegram-bot-image.yml`** (new 587bdf9) | app image auto-deploy via GHCR→Coolify; bot image now CI-built (build-only) |
| QA / runbooks | `ai-workspace/qa/*` (smoke, runbooks), `ai-workspace/history/*` | rich; this audit relies on them |

### 1c. Operational modules (canonical — from the 2026-06-14 closeout)
- **Prod runtime:** `comisio.ru` (backend served by RU Coolify app container `lpijtp2qsv9y24ukbaps8rqo-161304346746`).
- **Staging runtime:** `staging.evometr.ru` (RU app container `n4gyjvsch70af9hdyjl80oo3-160106882501`).
- **Bot pollers (EU ONLY):** host `ams-1-vm-3rua` / `147.45.228.107` — `comisio-telegram-bot-prod` (`:3002`, @Comisio_bot), `comisio-telegram-bot-staging` (`:3001`, @rielt_crm_bot). Old IP `217.18.60.125` DEPRECATED.
- **Monitoring/health:** bot `/health` (`:3001/:3002`) now exposes `gitSha`/`buildTime`/`pollingActive`/`lease`. App `/api/health`.
- **Deployment rules:** `TELEGRAM_BOT_TOKEN` in env ≠ poller (only `node src/bot.js` polls); NEVER stop RU app containers; keep RU duplicate pollers stopped. Full runbook: `qa/telegram-bot-runtime-hardening-1.md`.

---

## 2. Completed-work inventory (recent + foundational)

> 220 `##` blocks in `completed-work.md`. Below = the **recent/material** blocks (this session + immediate prior) that the stale roadmap omits, plus the foundation summary.

| Block | Area | What | Env | Commit | Status |
|---|---|---|---|---|---|
| TELEGRAM reliability foundation (db89dae…734f256) | Telegram/Infra | durable drafts, draft audit, inbox log, outbox retry, runtime lease, dup-poll guard, pending-flow guard, forwarded-lead parser | All | →`21746a0` | ✅ Done |
| MAIN-CI-FIX-SWR-MISSING-DEPS-1 | Frontend/CI | SWR foundation to unblock Build&Deploy | dev→main | `229c3da` | ✅ Done |
| TELEGRAM-AI-INTENT-FALLBACK-1 | Telegram AI | draft-only AI fallback module (pure, DI, no CRM write) | dev | `7ea025a` | ✅ Done |
| TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 | Telegram AI/Backend | `POST /telegram/bot/classify-intent`, reused `lead_parsing` billing, no migration | All | `457cf76` | ✅ Done |
| TELEGRAM-AI-INTENT-FALLBACK-VAGUE-TEXT-FIX-1 | Telegram AI | never draft AI lead without name+phone | All | `09f893c` | ✅ Done |
| TELEGRAM-AI-PRODUCTION-ROLLOUT-1 | Telegram AI/Prod | dev→main FF, prod live, smoke green | Prod | `cad0ed2` | ✅ Done |
| TELEGRAM-RUNTIME-CANONICALIZE-EU-ONLY-1 | Infra/Ops | stop RU duplicate pollers, EU-only pollers, fresh prod bot | Prod | (ops) | ✅ Done |
| INFRA-BOT-CI-CD-HARDENING-1 | Infra/CI | bot `/health` provenance, Dockerfile build args/labels, CI bot image, runbook | dev | `587bdf9` | ✅ Done (Phase 4 lease-reclaim deferred) |
| TASK-CREATE-MODAL-1 | Product/Tasks | keep task-create modal open on error (+validation, double-submit) | dev | `290ec18` | ✅ Done |
| **Foundation (pre-session)** | — | auth/CRUD, EU Gateway, AI Finance/Coins, PROD-ROLLOUT v1/v2, Comisio 2.0 visual, Backend Refactor Phase #1 (1416 tests), FLOW-QA, mobile passes, deterministic Telegram intents (task/note/showing/client) | All | many (BL-*) | ✅ Done |

**Test baselines (current):** backend **1940**, telegram-bot **300**, frontend build clean.

---

## 3. Pending / deferred / backlog inventory

| Task | Area | Why | Dependency | Priority | Suggested Notion status |
|---|---|---|---|---|---|
| TELEGRAM-AI-SHOWING-INTENT-1 | Telegram AI | AI showing/viewing intent → confirm-gated draft | none (Phase 0 discovery: showing model vs task) | **P1 — Next** | Next |
| INFRA-BOT-LEASE-AUTO-RECLAIM-1 | Infra | bot auto-reclaims lease after expiry (no manual restart) | bot runtime | P2 | Backlog (Next if ops pain) |
| TASK-CREATE-MODAL-DASHBOARD-PARITY-1 | Product | FAB host modal inline-error parity | TASK-CREATE-MODAL-1 ✅ | P3 | Backlog (small) |
| VERIFY-TELEGRAM-BOT-CI-IMAGE-1 | Infra/CI | confirm GHCR `:dev`/`:sha` published (owner UI) | `587bdf9` pushed | P2 | In Review |
| eu-ai-gateway unhealthy | Infra | gateway healthcheck red; AI path degrades safely | none | P2 | Backlog (risk) |
| AI intelligence layer (lead analysis, client summary, follow-up suggestions, task prioritizer, object quality) | AI | product value on top of classifier | classifier ✅, AI runtime | P2–P3 | Backlog |
| Integrations (Bitrix/amoCRM, MAX/WhatsApp, Meta leads) | Integrations | channel expansion | core stable | P3 | Backlog |
| Monetization / tariff architecture (P5.0) | Billing | plans/entitlements | AI billing ✅ | P3 | Backlog |
| Mobile polish / device QA (REAL-DEVICE-QA-1) | Product | physical-device pass deferred | none | P2 | Backlog |
| Property/photo WIP (uncommitted) | Product | local WIP in working tree | — | clarify | (not a roadmap row — local WIP) |

**Duplicates/obsolete to clean in Notion:** roadmap `P4 / P4.1 Telegram UX` and `P5 (legacy, superseded by P5.0)` — fold Telegram items into the **Telegram AI Operator** block; mark P5-legacy obsolete. `P3.0/P3.1` (gateway+rollout) are **Done** — move to archive.

---

## 4. Recommended roadmap hierarchy

**A. Foundation already built** ✅ — bot reliability (lease/dup-poll/drafts/outbox), AI billing/ledger/controller, draft→confirm safety, CRM base surfaces, CI/CD + EU-only canonical runtime + bot CI image.

**B. Current product foundation** 🟡 (mostly done) — client create/edit ✅, task create/edit ✅, property completeness 🟡 (WIP), list/detail UX ✅, FAB modal-first ✅ (parity follow-up open).

**C. Telegram AI Operator expansion** ◀ **active frontier** — lead intent ✅, task intent ✅, **showing intent (Next)**, property intent (backlog), follow-up intent (backlog), voice flows (backlog).

**D. AI intelligence layer** — lead analysis, client summary, follow-up suggestions, task prioritizer, object quality check (backlog; build on classifier + AI runtime).

**E. Agency/team layer** — team controls 🟡, usage-by-agent 🟡, audit log ✅(`PlatformAuditLog`), limits/entitlements 🟡, runtime status ✅.

**F. Integrations / channels** — Avito ✅; Bitrix/amoCRM, MAX/WhatsApp, Instagram/Meta leads (backlog).

**G. Production readiness / sales** — demo scenarios, mobile polish, failure drills, sales packaging (backlog; gate before scale).

---

## 5. Task logic rules

1. **Enter "Next"** when: scoped to one module, dependencies Done, no unresolved schema/billing/env decision, and it fits one session.
2. **"Done"** = code + tests + (QA/smoke where runtime) + commit + push; **prod/main changes require a separate rollout block** with its own smoke.
3. **"Deferred"** = safety-critical or decision-laden work intentionally split out (e.g. lease auto-reclaim) — has a written plan.
4. **"Backlog"** = valuable but not yet unblocked/scheduled.
5. **Area split:** *Product* (CRM UX), *CRM* (entity CRUD/contracts), *AI* (intelligence/billing), *Telegram* (bot intents/runtime), *Infra* (CI/CD/runtime/ops). One area per task.
6. **Never mix:** infra/risk with product UX; a feature with its prod rollout; a migration with anything else; observability with behavior change.
7. **Granularity:** Roadmap item = a meaningful block · Weekly Mission = 1–3 roadmap items → one business outcome · Calendar Action = a daily step. Done requires the §2 checklist.

---

## 6. Contradictions found (old roadmap vs current repo)

1. **`product-roadmap.md` (2026-05-31) is stale** — omits the entire Telegram-AI-Operator reliability block, AI intent classifier, prod rollout, EU canonicalization, infra hardening, and the task-modal fix (all June 11–14). → Treat `current-status.md` + commits as truth; re-sync the roadmap.
2. **"Modal-first task creation" listed as pending** in TASK-CREATE-MODAL-1 framing, but it **already existed** (`CreateTaskPanel`); the real work was an error-lifecycle fix. Roadmap should reflect "fixed", not "added".
3. **Host/IP drift:** older runbooks referenced `217.18.60.125`; canonical is now `147.45.228.107`. Banner added; older docs still contain the deprecated IP.
4. **P5 legacy monetization** marked superseded by P5.0 but both still present → mark legacy obsolete.
5. **Telegram items scattered** across P4/P4.1/P4.2 → consolidate under one "Telegram AI Operator" block (module C).

---

*Companion file:* `ai-workspace/reports/notion-roadmap-import-plan-1.md` (Notion schema + rows + weekly missions + calendar logic).
