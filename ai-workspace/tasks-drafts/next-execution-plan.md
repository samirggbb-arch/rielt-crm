# Execution Plan — следующие задачи

**Обновлён:** 2026-05-31  
**Горизонт:** ближайший sprint / 1-2 сессии  
**Источник порядка:** CRM-UX-1 quickviews ✅ → compact dashboard ✅ → footer ✅ → MOBILE-PASS-1 → PAGE-POLISH-1

> Этот файл фокусируется на 3-5 ближайших задачах.  
> Полный бэклог — в `backlog.md`. История выполненного — в `completed-work.md`.

---

## Статусы

| Статус | Значение |
|---|---|
| `⬜ todo` | Не начато |
| `🔄 in progress` | Активная работа |
| `✅ done` | Завершено, закоммичено |
| `⏸️ blocked` | Ждёт зависимости |

---

## Завершено 2026-05-31

| Код | Задача | Статус |
|---|---|---|
| P0-AUDIT-1 | Полный аудит кодовой базы — 14 разделов (git, build, routing, modal-first, API, privacy, founder lab, SW, CSS, perf, arch, security) | ✅ done |
| P0-1 | task-client relation: Prisma migration `20260531062404_add_task_client_id` + controller clientId + CreateTaskSchema clientId + 21 тест | ✅ done |
| P0-2 | Spotlight `tg:` privacy leak — `formatClientSubtitle` guards `tg:` prefix, показывает «Telegram» вместо цифр | ✅ done |
| P0-3 | `CreateDealModal` Escape + backdrop close — `useEffect` keydown + `onClick={onClose}` overlay + `stopPropagation` panel | ✅ done |
| SHOWING-QUICKVIEW-1 | `ShowingQuickView.tsx` modal — клик на показ с дашборда, статус update (planned/completed/cancelled), К сделке →, Escape/backdrop (BL-089) | ✅ done |
| DASHBOARD-COMPACT-1 | Compact lower row: leads(4cols) + showings(3cols) + recent(5cols) = 12; slice to 4 rows; modal-first buttons | ✅ done |
| APP-FOOTER-1 | `AppFooter.tsx` liquid-glass capsule in DashboardLayout — Comisio brand, nav links, scroll-to-top, mobile clearance | ✅ done |

## Завершено 2026-05-30

| Код | Задача | Статус |
|---|---|---|
| CRM-UX-1 Phase 1 | Layout: sidebar удалён, floating pill nav, z-index лестница | ✅ done |
| CRM-UX-1 Phase 2 | Bottom Nav: 4 таба + «Ещё» dropdown, `lg:hidden` | ✅ done |
| CRM-UX-1 Phase 3 | Dashboard: перетаскиваемые блоки, localStorage `comisio.dashboard.order.v1`, мини-kanban | ✅ done |
| CRM-UX-1 Phase 4A | Theme selector: light/dark, CSS токены, `data-theme` на html | ✅ done |
| CRM-UX-1 Phase 4A-2 | Spotlight: Apple Spotlight редизайн; State A кружки; State B список; glass panel 700px; иконка-лупа | ✅ done |
| CRM-UX-1 Phase 4B-1 | Hero: compact command-center header; HeroChip компонент; summaryText; Обновить/+Новая сделка справа | ✅ done |
| CRM-UX-1 Spotlight privacy | isTechnicalEmail + formatPhoneForDisplay + formatClientSubtitle; telegram→«Telegram»; @rieltcrm.local скрывается | ✅ done |
| CRM-UX-1 LIQUID-GLASS-1 | Deal Quick View modal: Comisio glass shell, spring animation, z-index 200, deal modal design system (.dm-*) | ✅ done |
| CRM-UX-1 LIQUID-GLASS-2 | Dashboard glass: comisio-card dark mode, mk-col/mk-card upgrade, nlc-card/rdc-card glass, showing-row dark | ✅ done |
| CRM-UX-1 LIQUID-GLASS-3 | Hard visual pass: `.dash-liquid-card` shell, `.dlr`/`.dlr-list` cell row system, all 5 blocks + 4 row variants, overdue calm rose rail | ✅ done |
| FOUNDER-LAB-v0.1 | Founder Visual Sandbox: `FounderVisualSandbox.tsx` (8 sliders), CSS `[data-founder-lab="on"]` overrides, DashboardLayout wiring, ⌘⇧D shortcut | ✅ done |

## Завершено 2026-05-29

| Код | Задача | Статус |
|---|---|---|
| PROD-ROLLOUT-1 | Production rollout: `main` merge + Coolify deploy + prisma migrate deploy + E2E verify. comisio.ru LIVE (BL-080) | ✅ done |
| BOT-PROD-FIX-1 | Telegram-bot production env fix: `CRM_API_URL` + `CRM_APP_URL` + DNS/network gotcha | ✅ done |

## Завершено 2026-05-28

| Код | Задача | Статус |
|---|---|---|
| SEC-GATEWAY-1 | HMAC timestamp anti-replay + toBodyString fix + 31 тест (BL-072) | ✅ done |
| AI-PROVIDER-E2E | EU gateway deployed, E2E staging pass: `🤖 Распознано AI` → `/ai_balance` -1 | ✅ done |
| AI-FINANCE-2 | Prisma migration `durationMs`+`callStatus` + `aiProviderCost.service.ts` + `spendAiCredits` финансовые поля + оба spend-path исправлены (BL-058..062) | ✅ done |
| ADMIN-AI-FINANCE-1 | Admin AI Finance: 3 endpoints + `adminAiFinance.service.ts` + `AdminAiFinanceSection.tsx` + AdminPage + 29 тестов; builds clean (BL-079) | ✅ done |

**Факты по AI-PROVIDER-E2E:**
- `https://ai-gateway.evometr.ru/health` → `{"status":"ok"}` ✅
- Gateway logs: `POST /v1/messages status=200 latencyMs=265` и `latencyMs=2034` (от реального провайдера)
- ip=`217.18.60.125` (RU backend Timeweb) ✅
- Telegram лид → `🤖 Распознано AI` ✅ → `/ai_balance` -1 Coin ✅
- Unsigned requests → 401 ✅
- Gateway logs: тело запроса/ответа НЕ логируется ✅

---

## Завершено 2026-05-27

| Код | Задача | Статус |
|---|---|---|
| ADMIN-PLAN-1 | Admin: plan assign/revoke + Comisio Coins grant/revoke/block (BL-056) | ✅ done |
| AI-INTAKE-1 | Intake Router: текст + forwarded message, source detection, lead heuristic (BL-040) | ✅ done |
| AI-INTAKE-1b | Safer fallback UX: suspicious name filtering, «Черновик по шаблону», low-data warning | ✅ done |
| actionType | Canonical `lead_parsing` unified across all spend paths; ghost aliases removed | ✅ done |
| MODEL-ROUTER-1 | Static AI model router: resolveModel(actionType, plan) → AiModelResolution; env-based routing; 12 тестов pass | ✅ done |
| AI-FINANCE-1 | AI cost & margin reporting architecture: gap-анализ, метрики, прайс-лист, dashboard дизайн, CSV-экспорт, BL-057..062 | ✅ done |
| ADMIN-INTEGRATIONS-ARCH-1 | Platform integrations architecture: integration types, masking rules, test endpoint, RBAC dep, BL-063..066 | ✅ done |
| INFRA-AI-TUNNEL-PROOF | RU IP блок подтверждён (BL-067): RU=403, EU=200 | ✅ done |
| INFRA-EU-AI-GATEWAY | EU AI Gateway архитектура v2 — 19 разделов (BL-068) | ✅ done |
| AI-GATEWAY-1 | EU gateway сервис: Fastify + HMAC + TLS + Dockerfile (BL-069) | ✅ done |
| AI-GATEWAY-2 | RU backend → gateway: claude.service.ts + Coolify env (BL-070) | ✅ done |

---

## Завершено 2026-05-26

| Код | Задача | Статус |
|---|---|---|
| AI-LIMITS-1 | Prisma AiCreditAccount + AiUsageLedger + ai-credits.service.ts (BL-036) | ✅ done |
| AI-LIMITS-2 | Comisio Coins: CRM dropdown, Mini App card, bot /ai_balance, 2 endpoints (BL-037) | ✅ done |
| AI-PARSE-2 | Lead parsing → Comisio Coins: checkAiBalance + spendAiCredits wired (BL-056) | ✅ done |
| BUILD-FIX-1 | tsconfig rootDir . → scripts in dist/scripts/; Dockerfile CMD updated | ✅ done |
| TG-AUTH-FIX | SPA fallback /tg/auth — restored after dist/src/app.js path change | ✅ done |

---

## Завершено 2026-05-25

| Код | Задача | Статус |
|---|---|---|
| T4 | Telegram команды /mydeals, /stats, /add_client, /rent — E2E | ✅ done |
| T5 | Telegram connection Settings — /start linking flow | ✅ done |
| TG-UX-1..3 | /lead и /rent professional flows | ✅ done |
| TG-UX-5 | getUserFriendlyError() — дружелюбные тексты ошибок (BL-022) | ✅ done |
| F-01..F-05 | Preprod hardening: drain, isPhoneError, noop, gate, webhookGuard | ✅ done |
| TG-UX-6 | Telegram MVP manual staging E2E — все сценарии PASS (BL-023) | ✅ done |
| TG-UX-4 | Deep links — все 10 точек с `/app/deals/:id` или `/app/dashboard` (BL-021) | ✅ done |
| TG-APP-1..5 | Telegram Mini App: arch + frontend shell + HMAC auth + dashboard + bot кнопки | ✅ done |
| TODAY-1..2b | /today «🔥 Что горит сегодня» — audit + backend + bot (BL-031..033) | ✅ done |
| AI-ARCH-1 | AI credits, лимитов, видимости — архитектура (BL-034) | ✅ done |
| AI-PARSE-1 | Lead parsing hardening: модель, phone, UX (BL-035) | ✅ done |
| SEC-AUDIT-1 | Иммутабельный platform_audit_log Prisma (BL-049) | ✅ done |
| TARIFF-ARCH-1 | Финальная модель тарифов, credits, top-up, маржа (BL-053) | ✅ done |

---

## Следующие задачи

### #1 — CRM-UX-1: Beta-ready UI (BL-081) 🔴 P0 — до June 1

| Поле | Значение |
|---|---|
| **Статус** | 🔄 in progress |
| **Тип** | implementation |
| **Приоритет** | **P0** |
| **BL** | BL-081 |
| **Зависимости** | PROD-ROLLOUT-1 ✅ |

**Цель:** довести production CRM до beta-ready состояния до 1 июня.

**Выполненные фазы:**
- ✅ Phase 1: Layout (sidebar удалён, floating pill nav)
- ✅ Phase 2: Bottom Nav (4 таба + «Ещё»)
- ✅ Phase 3: Dashboard blocks (DnD + localStorage)
- ✅ Phase 4A: Theme selector
- ✅ Phase 4A-2: Spotlight Apple redesign
- ✅ Phase 4B-1: Hero command-center header + chips
- ✅ Spotlight privacy fix (isTechnicalEmail / formatPhoneForDisplay / formatClientSubtitle)
- ✅ Phase 4C: New Deal modal redesign (Comisio glass, spring animation, z-index 200)
- ✅ Phase 4D: Motion, depth, premium visual polish (tokens, card system, micro-interactions, motion guard)
- ✅ LIQUID-GLASS-1: Deal Quick View + ClientQuickView + TaskQuickView — modal design system (.dm-*)
- ✅ LIQUID-GLASS-2: Dashboard glass — comisio-card dark mode, mk-col/mk-card upgrade, nlc/rdc cards glass, showing-row
- ✅ LIQUID-GLASS-3: Hard visual pass — `.dash-liquid-card`, `.dlr`/`.dlr-list` cell row system, all 5 blocks, overdue rail
- ✅ SHOWING-QUICKVIEW-1: ShowingQuickView modal — клик на показ с дашборда, статус update, BL-089
- ✅ DASHBOARD-COMPACT-1: Compact lower row leads(4)+showings(3)+recent(5)=12; modal-first buttons
- ✅ APP-FOOTER-1: Liquid-glass footer в DashboardLayout — все /app/* страницы

**Следующие фазы (в порядке приоритета):**
- MOBILE-PASS-1: финальный мобильный пас — все ключевые экраны, tap targets, bottom-nav clearance (BL-093)
- PAGE-POLISH-1: полировка страниц Сделки / Клиенты / Задачи / Показы (фильтры, empty states, карточки) (BL-094)
- PROPERTY-QUICKVIEW-1 — Property quick-view модал (BL-090)
- Финальный staging-тест → merge в main только после explicit approval

**После CRM-UX-1 core → обязательно ARCH-REFACTOR-1 перед крупным main rollout** (BL-085)

**Ограничения:** не менять схему БД, не создавать новые backend endpoints без необходимости, не ломать Telegram.

---

### #2 — ARCH-REFACTOR-1: Global architecture checkpoint (BL-085)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo — после CRM-UX-1 core |
| **Тип** | architecture |
| **Приоритет** | P1 — обязательно до крупного main rollout |
| **BL** | BL-085 |
| **Зависимости** | CRM-UX-1 основные фазы (модалки, страницы, мобильный пас) |

**Миссия:** до финального крупного `dev → main` rollout — выполнить полный архитектурный обзор всего проекта: frontend, backend, Prisma, Telegram bot, EU AI Gateway, deployment/env, docs, tests, security.

**Предупреждение:** Fast AI-assisted development on `dev` — допустимо. Но `main/prod` не должен получать крупный rollout, пока architecture debt не проверен. Не позволяй agent-созданному коду накапливаться в unmaintainable spaghetti.

**Ключевые action items:**
- Frontend: shared UI primitives в `components/ui/`; feature components в `features/<feature>/components/`; нет файлов >500 строк mixed concerns; новые модалы — через shared ModalShell
- Backend: thin routes; focused services; admin routes protected; нет секретов в логах
- Prisma: additive-only; review migration history; нет деструктивных операций без одобрения
- Telegram: env gotchas documented; CRM_API_URL с /api; TOKEN не в логах
- EU Gateway: ANTHROPIC_API_KEY только на EU; AI finance поля сохранены во всех spend paths
- Deployment: dev→staging, main→prod; нет hardcoded доменов
- Docs: AGENTS.md и planning docs актуальны
- Security: ownership checks, admin protected, нет technical emails в UI

**Полный scope:** backlog BL-085 и product-roadmap ARCH-REFACTOR-1

---

### #3 — AI-REDACTION-1: PII redaction перед EU gateway (BL-071)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **BL** | BL-071 |
| **Зависимости** | AI-GATEWAY-2 ✅, SEC-GATEWAY-1 ✅ |

**Цель:** не передавать ПД (телефоны, имена) на EU gateway → Anthropic до подписания DPA (152-ФЗ).

**Что сделать:**
- `redactLeadText(text)` → `{ redacted: string, map: Record<'PHONE_1'|'NAME_1'..., string> }`
- `mergeRedactedResult(parsed, map)` → восстановить реальные значения в parsed объект
- Вызывать redact в RU backend **до** `JSON.stringify` для gateway; merge **после** получения parsed JSON
- Mapping живёт только в памяти одного request — gateway stateless, никакого хранения
- Тесты: `redactLeadText` заменяет phone/name; `mergeRedactedResult` восстанавливает

---

### #4 — SEC-GATEWAY-2: IP allowlist + firewall + SSH hardening (BL-074)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | security |
| **Приоритет** | P1 |
| **BL** | BL-074 |
| **Зависимости** | SEC-GATEWAY-1 ✅ (BL-072) |

**Что сделать:**
- EU VPS: `PasswordAuthentication no`, `PermitRootLogin no` в `/etc/ssh/sshd_config`
- UFW: allow port 80/443 + allow port 22 от admin IPs only
- Gateway: `ALLOWED_BACKEND_IPS` env var (comma-separated) → если задан, проверять `x-forwarded-for`; иначе → 403

---

### #4 — CRM-UX-1: CRM UX polish (BL-081)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P2 — после PROD-ROLLOUT-1 |
| **BL** | BL-081 |
| **Зависимости** | PROD-ROLLOUT-1 (#1) — после стабилизации production |

**Цель:** улучшить UX ключевых CRM-экранов: клиенты, сделки, задачи.

**Что сделать:**
- Клиенты: улучшить фильтрацию, сортировку, bulk-действия
- Сделки: kanban-вид или улучшенный list-вид с drag-and-drop стадий
- Задачи: улучшить группировку по дате (просроченные / сегодня / будущие)
- Показы: календарный вид + быстрое создание
- Общее: улучшить мобильную адаптацию ключевых экранов

**Scope:** только frontend, не менять схему, не добавлять новые backend endpoints без необходимости

---

## Отложено / Следующий горизонт

| Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|
| ADMIN-INTEGRATIONS-1 | Read-only integration status page + test endpoint (BL-064) | implementation | P1 | ⬜ todo |
| SEC-SECRETS-1 | Secret rotation runbook + staging/prod key separation (BL-076) | security | P1 | ⬜ todo |
| SEC-OBS-1 | Monitoring + uptime alerts + spend anomaly (BL-077) | infra | P1 | ⬜ todo |
| SEC-LEGAL-1 | Cross-border AI/privacy legal review (BL-078) | legal | P1 | ⬜ todo |
| F-06/07/08 | P2 cleanup в bot.js | code-quality | P2 | ⬜ todo |
| AI-INTAKE-2 | Intake Router — скриншот / vision parse (BL-041) | implementation | P2 | ⬜ todo |
| AI-INTAKE-3 | Intake Router — голосовая записка / STT (BL-042) | implementation | P3 | ⬜ todo |
| BILLING-CREDITS-1 | Top-up пакеты + YooKassa webhook (BL-054) | implementation | P2 | ⬜ todo |
| SEC-FLAGS-1 | Feature flags + kill switches (BL-050) | implementation | P1 | ⬜ todo |
| ADMIN-AI-2 | Read-only AI admin dashboard (BL-044) | implementation | P1 | ⬜ todo |
| AI-GATEWAY-STRUCTURED | Structured /ai/lead-parse endpoint (BL-073) | implementation | P2 | ⬜ todo |
| SEC-GATEWAY-3 | mTLS research (BL-075) | research | P3 | 💡 idea |
| **FOUNDER-LAB-1** | **Founder-only visual sandbox (me@samirgb.ru) — шрифты, цвета, glow, radius (BL-086)** | **implementation** | **Later** | **💡 idea — не реализовывать в рамках обычных задач** |
| CLIENT-QUICKVIEW-1 | Client quick-view модал — MODAL-FIRST принцип (BL-087) | implementation | P1 | ✅ done (2026-05-30, LIQUID-GLASS-1) |
| TASK-QUICKVIEW-1 | Task quick-view/edit модал — MODAL-FIRST принцип (BL-088) | implementation | P1 | ✅ done (2026-05-30, LIQUID-GLASS-1) |
| SHOWING-QUICKVIEW-1 | Showing quick-view/edit модал (BL-089) | implementation | P1 | ✅ done (2026-05-31) |
| DASHBOARD-COMPACT-1 | Compact lower dashboard row (BL-091) | implementation | P1 | ✅ done (2026-05-31) |
| APP-FOOTER-1 | Premium liquid-glass footer (BL-092) | implementation | P1 | ✅ done (2026-05-31) |
| MOBILE-PASS-1 | Финальный мобильный пас (BL-093) | implementation | P1 | 📋 planned |
| PAGE-POLISH-1 | Полировка страниц: Сделки/Клиенты/Задачи/Показы (BL-094) | implementation | P1 | 📋 planned |
| PROPERTY-QUICKVIEW-1 | Property quick-view модал (BL-090) | implementation | P2 — после MOBILE-PASS-1 | 📋 planned |

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| **P0** | **CRM-UX-1** | **Beta-ready UI — MOBILE-PASS-1, PAGE-POLISH-1 (BL-081)** | **implementation** | **P0** | **🔄 in progress** |
| **2** | **ARCH-REFACTOR-1** | **Global architecture checkpoint — после CRM-UX-1 core, до main rollout (BL-085)** | **architecture** | **P1** | **⬜ todo** |
| 3 | AI-REDACTION-1 | PII redaction перед EU gateway (BL-071) | implementation | P1 | ⬜ todo |
| 4 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening EU VPS (BL-074) | security | P1 | ⬜ todo |
| — | ADMIN-AI-FINANCE-1 | Admin AI Finance dashboard + CSV export (BL-079) | implementation | P1 | ✅ done |
| — | AI-FINANCE-2 | Provider cost persistence: migration + `aiProviderCost` + both spend paths (BL-058..062) | implementation | P0 | ✅ done |
| — | SEC-GATEWAY-1 | HMAC timestamp anti-replay + toBodyString fix (BL-072) | security | P0 | ✅ done |
| — | AI-PROVIDER-E2E | EU gateway deployed, staging E2E: 🤖 AI → /ai_balance -1 | test/deploy | P0 | ✅ done |
| — | AI-GATEWAY-1 | EU gateway сервис: Fastify + HMAC + TLS + Dockerfile (BL-069) | implementation | P0 | ✅ done |
| — | AI-GATEWAY-2 | RU backend → gateway: claude.service.ts + Coolify env (BL-070) | implementation | P0 | ✅ done |
| — | AI-FINANCE-1 | AI cost & margin reporting architecture (BL-057) | architecture | P1 | ✅ done |
| — | ADMIN-INTEGRATIONS-ARCH-1 | Platform integrations architecture (BL-063) | architecture | P1 | ✅ done |
| — | MODEL-ROUTER-1 | Static AI model router: resolveModel(actionType, plan); 12 тестов | implementation | P1 | ✅ done |
| — | AI-INTAKE-1 | Intake Router — текст + forwarded message (BL-040) | implementation | P1 | ✅ done |
| — | ADMIN-PLAN-1 | Admin plan + Comisio Coins management (BL-056) | implementation | P1 | ✅ done |
| — | AI-LIMITS-1 | Ledger + AiCreditAccount Prisma (BL-036) | implementation | P1 | ✅ done |
| — | AI-LIMITS-2 | Comisio Coins: CRM + Mini App + bot (BL-037) | implementation | P1 | ✅ done |
| Later | ADMIN-INTEGRATIONS-1 | Read-only integration status page (BL-064) | implementation | P1 | ⬜ todo |
| Later | SEC-SECRETS-1 | Secret rotation runbook (BL-076) | security | P1 | ⬜ todo |
| Later | SEC-OBS-1 | Monitoring + spend alerts (BL-077) | infra | P1 | ⬜ todo |
| Later | SEC-LEGAL-1 | Cross-border AI/privacy legal review (BL-078) | legal | P1 | ⬜ todo |
| Later | AI-INTAKE-2 | Intake Router — скриншот / vision parse (BL-041) | implementation | P2 | ⬜ todo |
| Later | BILLING-CREDITS-1 | Top-up пакеты + YooKassa webhook (BL-054) | implementation | P2 | ⬜ todo |
| Later | FOUNDER-LAB-1 | Founder-only visual sandbox me@samirgb.ru — шрифты/цвета/glow/radius (BL-086) | implementation | Later | 💡 idea — после стабилизации CRM-UX-1 |
| — | CLIENT-QUICKVIEW-1 | Client quick-view модал — MODAL-FIRST (BL-087) | implementation | P1 | ✅ done 2026-05-30 |
| — | TASK-QUICKVIEW-1 | Task quick-view/edit модал — MODAL-FIRST (BL-088) | implementation | P1 | ✅ done 2026-05-30 |
| — | SHOWING-QUICKVIEW-1 | Showing quick-view/edit модал (BL-089) | implementation | P1 | ✅ done 2026-05-31 |
| — | DASHBOARD-COMPACT-1 | Compact lower dashboard row (BL-091) | implementation | P1 | ✅ done 2026-05-31 |
| — | APP-FOOTER-1 | Premium liquid-glass footer (BL-092) | implementation | P1 | ✅ done 2026-05-31 |
| Next | MOBILE-PASS-1 | Финальный мобильный пас (BL-093) | implementation | P1 | 📋 planned |
| Next | PAGE-POLISH-1 | Полировка страниц: Сделки/Клиенты/Задачи/Показы (BL-094) | implementation | P1 | 📋 planned |
| Later | PROPERTY-QUICKVIEW-1 | Property quick-view модал (BL-090) | implementation | P2 | 📋 planned |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
