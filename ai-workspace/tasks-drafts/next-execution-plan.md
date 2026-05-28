# Execution Plan — следующие задачи

**Обновлён:** 2026-05-27  
**Горизонт:** ближайший sprint / 1-2 сессии  
**Источник порядка:** завершённые работы 2026-05-27 + бизнес-приоритет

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

## Завершено 2026-05-26

| Код | Задача | Статус |
|---|---|---|
| AI-LIMITS-1 | Prisma AiCreditAccount + AiUsageLedger + ai-credits.service.ts (BL-036) | ✅ done |
| AI-LIMITS-2 | Comisio Coins: CRM dropdown, Mini App card, bot /ai_balance, 2 endpoints (BL-037) | ✅ done |
| AI-PARSE-2 | Lead parsing → Comisio Coins: checkAiBalance + spendAiCredits wired (BL-056) | ✅ done |
| BUILD-FIX-1 | tsconfig rootDir . → scripts in dist/scripts/; Dockerfile CMD updated | ✅ done |
| TG-AUTH-FIX | SPA fallback /tg/auth — restored after dist/src/app.js path change | ✅ done |

---

## Только что завершено (2026-05-25)

| Код | Задача | Статус |
|---|---|---|
| T4 | Telegram команды /mydeals, /stats, /add_client, /rent — E2E | ✅ done |
| T5 | Telegram connection Settings — /start linking flow | ✅ done |
| TG-UX-1 | /lead professional flow (skip, cancel, confirm) | ✅ done |
| TG-UX-2 | /lead missing-phone draft fix | ✅ done |
| TG-UX-3 | /rent compact list → select → detail → back | ✅ done |
| TG-UX-5 | getUserFriendlyError() — дружелюбные тексты ошибок (BL-022) | ✅ done |
| TG-BUG-2 | /today showings — поля date/deal исправлены | ✅ done |
| F-01 | drainPendingUpdates() — no duplicate processing on restart | ✅ done |
| F-02 | isPhoneError() — unified phone catch в lead:create + getUserFriendlyError | ✅ done |
| F-03 | noop:* callback handler — friendly toast | ✅ done |
| F-04 | isChatLinked() gate перед handleFreeTextLead — unlinked users | ✅ done |
| F-05 | ensurePollingMode() — webhook guard on startup | ✅ done |
| TG-UX-6 | Telegram MVP manual staging E2E — все сценарии PASS (BL-023) | ✅ done |
| TG-UX-4 | Deep links — все 10 точек с `/app/deals/:id` или `/app/dashboard` (BL-021) | ✅ done |
| F3 | clients.service.ts write isolation + clientSubtitle реальные данные | ✅ done |
| CI | npm audit qs fix + backend tsconfig/test setup (7/7 tests pass) | ✅ done |
| infra | telegram-bot-staging в Coolify, lightweight Dockerfile, ADR-009 | ✅ done |
| docs | AGENTS.md, ai-workspace/, instructions/, tasks/, ADR-001..ADR-010 | ✅ done |
| TG-APP-1 | Telegram Mini App architecture doc (ADR-011, BL-026) | ✅ done |
| TODAY-1 | Аудит /today + дизайн «что горит» (BL-031) | ✅ done |
| TG-APP-2 | Frontend Mini App shell — `/tg/*` routes (BL-028) | ✅ done |
| TG-APP-3 | Backend HMAC auth `POST /api/auth/telegram-miniapp` (BL-027) | ✅ done |
| TG-APP-5 | Bot `web_app` кнопки + persistent menu button (BL-030) | ✅ done |
| TG-APP-4 | Mini App dashboard с реальными данными (BL-029) | ✅ done |
| TODAY-2a | getTodayForChat() → TodayDashboard 6 секций (BL-032) | ✅ done |
| TODAY-2b | handleToday() → «🔥 Что горит сегодня» rendering (BL-033) | ✅ done |
| AI-ARCH-1 | Архитектура AI credits, лимитов, тарифов, видимости (BL-034) | ✅ done |

---

## Следующие задачи

### ~~TG-APP-3~~ ✅ DONE 2026-05-25 | ~~TG-APP-5~~ ✅ DONE 2026-05-25 | ~~TG-APP-4~~ ✅ DONE 2026-05-25

- TG-APP-3: `POST /api/auth/telegram-miniapp` — HMAC verify, telegramChatId lookup, JWT cookie; 11/11 тестов pass
- TG-APP-3: `TgAuthPage.tsx` — native fetch, DiagBlock, redirect on success/not-linked/error
- TG-APP-3: Telegram SDK script в `index.html`; `https://telegram.org` в helmet scriptSrc
- TG-APP-5: `buildMiniAppLink()`, `web_app` кнопки в `sendConnectedMenu` + keyboard handler, `configureBotMenuButton()`

---

### ~~TG-APP-2~~ ✅ DONE 2026-05-25 — Frontend Mini App shell

- 5 роутов: `/tg/auth`, `/tg/not-linked`, `/tg/dashboard`, `/tg/deals/:id`, `/tg/clients/:id`
- Без `PrivateRoute`, без `DashboardLayout` — mobile-first `TelegramLayout`
- Staging verified: staging.evometr.ru/tg/* все 5 роутов ✅
- Build: 252 модулей, 0 ошибок ✅

---

### ~~TG-APP-4~~ ✅ DONE 2026-05-25 — Mini App dashboard с реальными данными

- `TgDashboardPage.tsx`: KPI row + Сегодня (tasks+showings) + Активные сделки (top 4) + Actions
- `TgDealPage.tsx`: client + tel: link + stage badge + amount + next task + next showing + CTA
- Frontend-only — `Promise.allSettled([analytics, deals, tasks])`; нет нового backend-эндпоинта
- Build: 0 ошибок TS, 252 модулей ✅

---

### ~~TODAY-2a + TODAY-2b~~ ✅ DONE 2026-05-25 — /today «что горит»

- TODAY-2a: `getTodayForChat()` → `TodayDashboard` с 6 типизированными секциями; 6 параллельных Prisma-запросов; `Promise.all`; userId-scoped; build clean; тесты 11/11 pass
- TODAY-2b: `handleToday()` → `🔥 Что горит сегодня`; 6 секций только если непустые; лимит 3 на секцию + `…ещё N`; пустое состояние `✅ Всё спокойно`; inline кнопки `🌐 Comisio` + `📱 Mini App`

---

### ~~AI-ARCH-1~~ ✅ DONE 2026-05-25 — AI credits & limits architecture

- Аудит текущего состояния: `ai-limits.service.ts`, `claude.service.ts`, Supabase-таблицы
- Терминология: «AI кредиты» (не токены); 1 кредит = 1 действие
- Тарифы: Free (0) / Pro (100 кр/мес) / Business (500 кр/мес)
- Таблица стоимостей: parsing=1, daily_summary=2, next_action=1, object_matching=3, message_draft=2, pipeline=5
- Data model: `ai_credit_accounts`, `ai_usage_ledger`, `ai_credit_purchases`, `plan_entitlements`
- Service API: `checkBalance`, `reserveCredits`, `commitUsage`, `refundUsage`, `getUsageSummary`
- Правила: charge on reserve, refund on provider error, no charge on fallback
- UX: CRM header chip, /app/billing page, bot /stats строка, Mini App chip
- Фазы: AI-PARSE-1 → AI-LIMITS-1 → AI-LIMITS-2 → AI-ACTIONS-1 → BILLING-1
- **Документ:** `ai-workspace/decisions/ai-usage-credits-architecture.md`

---

### ~~TARIFF-ARCH-1~~ ✅ DONE 2026-05-25 — Финальная модель тарифов (BL-053)

- Тарифы: Free / Trial (14д, 100кр) / Pro (1290₽/250кр) / Business (3990₽/1000кр)
- Таблица стоимостей AI-действий: 10 типов от 1 до 8 кредитов
- Маршрутизация моделей: sonnet / haiku / whisper / local-regex по действию и плану
- Маржинальная математика: Pro avg 95.9% / Business avg 94.7%; hard cap 20% COGS безопасен
- Top-up: pack_100 (490₽/92.9% margin), pack_300 (1190₽/91.2%), pack_800 (2490₽/88.8%)
- Referral coins: 500 монет/реферал, max 30% скидка подписки, max 50% top-up
- AI-LIMITS-1 теперь использует Prisma, не Supabase (4 модели + $transaction atomicity)
- **Документ:** `ai-workspace/decisions/pricing-ai-credits-architecture.md`

---

### ~~SEC-AUDIT-1~~ ✅ DONE 2026-05-25 — Иммутабельный platform_audit_log (BL-049)

- Prisma-модель `PlatformAuditLog` + additive migration `20260525200421_add_platform_audit_log`
- `backend/src/services/audit-log.service.ts`: `auditLog`, `auditLogFireAndForget`, `scrubAuditMetadata`
- `scrubAuditMetadata`: 13 sensitive key fragments, case-insensitive, recursive, normalizes `_-`
- 5 unit tests для scrubAuditMetadata: 16/16 pass включая все старые
- Никакого Supabase; атомарность через Prisma; сбой не блокирует бизнес-запросы

---

### ~~AI-PARSE-1~~ ✅ DONE 2026-05-25 — Lead parsing hardening (BL-035)

- `claude.service.ts`: модель → `claude-sonnet-4-6`; `phone` в ParsedLead + промпт + normalizePhone; propagate `aiUsed`
- `telegram.service.ts`: `parsed.phone ?? formatPhoneFallback`; `aiUsed` в return
- `bot.js`: `aiInputStates` Set; `/lead` → 📝/🤖 кнопки; `lead:mode:manual|ai`; confirmation card с phone + source; aiSkipped fix; phone reminder after save

---

### ~~#2 — AI-LIMITS-1~~ ✅ DONE 2026-05-26 — Prisma AI credit account + ledger (BL-036)

- 4 Prisma-модели: `AiCreditAccount`, `AiUsageLedger`, `AiCreditPurchase`, `PlanEntitlement`
- Аддитивная миграция `20260526_add_ai_credits` (только CREATE TABLE + INDEX)
- `ai-credits.service.ts`: `checkAiBalance`, `spendAiCredits`, `grantMonthlyCredits`, `getAiBalance`, `refundAiCredits`
- Атомарность через `$transaction`; immutable ledger; `auditLogFireAndForget` на каждой операции
- 15 unit tests — все pass; `checkAiLimit` (Supabase) оставлен backward-compatible

---

### ~~AI-LIMITS-2~~ ✅ DONE 2026-05-26 — Comisio Coins visibility (BL-037)

- Backend: `GET /api/ai/balance` + `GET /api/telegram/bot/ai-balance`
- CRM: монеты в user dropdown (`DashboardLayout`)
- Mini App: монеты карточка в `TgDashboardPage`
- Bot: команда `/ai_balance` → текстовый ответ с балансом

---

### ~~AI-PARSE-2~~ ✅ DONE 2026-05-26 — Lead parsing → Comisio Coins

- `parseLeadTextFromTelegram`: `checkAiBalance` перед провайдером, `spendAiCredits` только при `aiUsed:true`
- Fallback (без API key) → `aiUsed:false` → монеты не тратятся
- `logAiCall` fire-and-forget чтобы сбой Supabase не ломал `aiUsed`
- 9 новых тестов — 40/40 pass

---

### ~~TG-AUTH-FIX~~ ✅ DONE 2026-05-26 — SPA fallback /tg/auth

- `app.ts`: probe-based path (`../../../frontend/dist` → `../../frontend/dist`)
- Исправлена регрессия после tsconfig rootDir change; Express снова отдаёт `index.html` для `/tg/*`

---

### ~~ADMIN-PLAN-1~~ ✅ DONE 2026-05-27 — Admin plan + Coins management (BL-056)

- `adminBilling.service.ts`: grantPlan, revokePlan, grantCoins, revokeAvailableCoins, blockUserAi, unblockUserAi
- 8 admin endpoints; Zod validation; reason ≥ 10 chars enforced
- Frontend: AdminUserDetailPage вкладка «Монеты и AI»
- Все операции пишут в `PlatformAuditLog` (append-only)
- `AiUsageLedger` только через reversal entries, нет удаления строк

---

### ~~AI-INTAKE-1 + AI-INTAKE-1b~~ ✅ DONE 2026-05-27 — Intake Router (BL-040)

- `ai-intake.service.ts`: `parseIntakeMessage`, `looksLikeLead`, `countMeaningfulFields`
- `claude.service.ts`: `SUSPICIOUS_NAMES`, `isSuspiciousName()`, fallback name filtering
- `telegram.service.ts`: `parseIntakeFromTelegram`; controller ветвится по наличию `source`
- `bot.js`: `detectForwardedSource`, `handleIntakeLead`, `buildLeadCardLines`
- Fallback UX: «📝 Черновик по шаблону» + предупреждение + «⚠️ Данных мало» при < 2 полях
- Canonical actionType `lead_parsing`; ghost aliases убраны из `ACTION_CREDIT_COSTS`
- 132 тестов pass; build clean; bot syntax clean

---

### ~~INFRA-AI-TUNNEL-PROOF~~ ✅ DONE 2026-05-27 — RU IP блок подтверждён (BL-067)

- RU/Timeweb → `POST api.anthropic.com/v1/messages` → **403 Request not allowed**
- EU/Amsterdam VPS → `POST api.anthropic.com/v1/messages` → **200 OK** (claude-sonnet-4-6, usage returned)
- **Вывод:** причина — geo/IP блокировка Anthropic. Ключ и workspace валидны.
- **Следующий шаг:** AI-GATEWAY-1 (BL-069) — реализовать EU gateway

---

### ~~INFRA-EU-AI-GATEWAY (arch)~~ ✅ DONE 2026-05-27 — EU AI Gateway архитектура (BL-068)

- `ru-core-eu-ai-gateway-architecture.md` создан
- RU Core: PostgreSQL + business logic + coins. EU Gateway: stateless Anthropic proxy
- MVP: `/anthropic/v1/messages` proxy + HMAC-SHA256 auth
- `ANTHROPIC_API_KEY` → EU gateway; RU backend получает `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET`
- Rollback: `AI_GATEWAY_URL` не задан → fallback parse, 0 Coins
- AI-FINANCE-2 зависит от рабочего gateway → выполнять после BL-070

---

### ~~AI-GATEWAY-1~~ ✅ DONE 2026-05-27 — EU gateway сервис реализован (BL-069)

- `eu-gateway/src/index.ts` — Fastify, `POST /anthropic/*` (HMAC → forward), `GET /health`, rate limiter
- `eu-gateway/src/hmac.ts` — `verifySignature` с `timingSafeEqual`; `signBody` для RU backend тестов
- `eu-gateway/src/upstream.ts` — `forwardToAnthropic` с `AbortSignal.timeout(20_000)`
- `eu-gateway/src/logger.ts` — структурированный JSON лог (без тела запроса/ответа)
- `eu-gateway/Dockerfile` — Node 22 alpine multi-stage; HEALTHCHECK встроен
- `eu-gateway/Caddyfile` — TLS + `reverse_proxy localhost:3100`
- `eu-gateway/.env.example` — `ANTHROPIC_API_KEY`, `GATEWAY_SHARED_SECRET`, `PORT=3100`
- Локальный smoke test: `/health` → 200; без подписи → 401; с неверной подписью → 401; с верной → проходит до Anthropic
- **Следующий шаг:** деплой на Amsterdam VPS (`docker build && docker run`)

---

### ~~AI-GATEWAY-2~~ ✅ DONE 2026-05-27 — RU backend wiring (BL-070)

- `claude.service.ts`: `createHmac` из `node:crypto`; приоритет `AI_GATEWAY_URL` > `ANTHROPIC_API_KEY` > fallback
- `bodyStr = JSON.stringify(...)` собирается один раз — используется и для HMAC, и как тело fetch
- `x-gateway-signature` header; `AbortSignal.timeout(25_000)` на gateway
- Transitional: если `AI_GATEWAY_URL` не задан, но `ANTHROPIC_API_KEY` есть — прямой вызов (пока gateway не верифицирован)
- 144/144 тестов pass; `tsc --noEmit` чист
- **Следующий шаг:** деплой EU gateway → добавить `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET` в Coolify RU → staging test → удалить `ANTHROPIC_API_KEY` с RU

**Env на RU backend:** `AI_PROVIDER_MODE=gateway`, `AI_GATEWAY_URL=https://ai-gateway.evometr.ru`, `AI_GATEWAY_SHARED_SECRET`, `AI_GATEWAY_TIMEOUT_MS=15000`

---

### 🔴 P0 — SEC-GATEWAY-1: MVP security hardening (BL-072)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | security implementation |
| **Приоритет** | **P0** — required before production |
| **BL** | BL-072 |
| **Зависимости** | AI-GATEWAY-1 ✅ BL-069, AI-GATEWAY-2 ✅ BL-070 |
| **Документ** | `ru-core-eu-ai-gateway-architecture.md` разделы 8, 14, 18 |

**Gap analysis — что не покрыто текущим BL-069:**

| Требование | Текущее состояние |
|---|---|
| HMAC-SHA256 подпись | ✅ реализовано |
| x-gateway-timestamp anti-replay | ❌ **отсутствует** |
| Reject stale timestamp >5 min | ❌ **отсутствует** |
| Max body size (64KB) | ❌ **отсутствует** |
| Sanitized errors (без stack traces) | ⚠️ частично |
| HMAC включает timestamp в message | ❌ **другой формат** |

**Что сделать в eu-gateway/src/:**
1. `hmac.ts`: обновить `verifySignature` — `message = timestamp + "." + rawBody` вместо `rawBody`
2. `index.ts`: добавить `x-gateway-timestamp` verification (read → age check → reject if stale/missing)
3. `index.ts`: добавить max body bytes check → 413
4. `index.ts`: все error responses проверить — нет stack traces, нет body content
5. `.env.example`: добавить `TIMESTAMP_TOLERANCE_SEC=300`, `MAX_BODY_BYTES=65536`
6. Тесты: fresh timestamp → pass; stale → 401; missing → 401; oversized body → 413

**Что сделать в backend/src/services/claude.service.ts:**
1. Добавить `x-gateway-timestamp` header в gateway request
2. Обновить HMAC: `message = timestamp + "." + bodyStr`

**После выполнения SEC-GATEWAY-1:**
- Replay attack через перехват запроса отклоняется через 5 мин
- 144+ тестов pass; build clean; production readiness gate items 2–9 выполнены

---

### ~~MODEL-ROUTER-1~~ ✅ DONE 2026-05-27 — Static AI model router

- `backend/src/services/aiModelRouter.service.ts` (новый): `resolveModel(input)` → `AiModelResolution`
- Priority chain: `CLAUDE_BUSINESS_PARSING_MODEL` (env) → `CLAUDE_PARSING_MODEL` (env) → `claude-sonnet-4-6` (hardcoded fallback)
- `configSource`: `'env'` | `'static_default'` | `'fallback'`; env читается при каждом вызове (no module-load caching)
- `claude.service.ts`: убран `PARSING_MODEL` константа; `parseLeadText` принимает `options?: { plan? }` и использует `resolveModel`
- 12 тестов: все env-кейсы + unknown actionType + shape invariants — 144/144 pass; build clean

---

### ~~AI-FINANCE-1~~ ✅ DONE 2026-05-27 — AI cost & margin reporting architecture

- `ai-workspace/decisions/ai-finance-reporting-architecture.md` создан
- Gap: `providerCostUsd/providerCostRub` в ledger всегда NULL; нужна миграция `durationMs + callStatus`
- Прайс-лист: opus-4-7 ($15/$75/MTok), sonnet-4-6 ($3/$15), haiku ($0.80/$4); env: `EXCHANGE_RATE_USD_TO_RUB=90`, `COIN_INTERNAL_PRICE_RUB=5.0`
- 20+ метрик; admin dashboard: 4 KPI + 4 таблицы; CSV export; roadmap BL-057..BL-062

---

### #1 — AI-FINANCE-2: Аддитивная миграция + logAiCall

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **BL** | BL-058 |
| **Зависимости** | MODEL-ROUTER-1 ✅, AI-FINANCE-1 ✅ |

**Что сделать:**
1. Аддитивная Prisma-миграция: `durationMs Int?` и `callStatus String?` в `AiUsageLedger`
2. Обновить `logAiCall` в `ai-limits.service.ts`: принимать и писать оба новых поля
3. Обновить `claude.service.ts` `parseLeadText`: передавать `durationMs = Date.now() - started`, `callStatus = 'success'|'fallback'|'error'`
4. Тесты: `logAiCall` с новыми полями; fallback path → `callStatus='fallback'`

**Scope:** `backend/prisma/schema.prisma` + миграция + `ai-limits.service.ts` + `claude.service.ts`  
**Запрещено:** не трогать Supabase; не изменять существующие поля ledger; не делать breaking изменения

---

### ~~ADMIN-INTEGRATIONS-ARCH-1~~ ✅ DONE 2026-05-27 — Platform integrations architecture

- `ai-workspace/decisions/admin-integrations-architecture.md` создан
- 7 платформенных интеграций: Anthropic, OpenAI, YooKassa, Telegram Bot, SMTP, Avito, Supabase
- Env vars inventory: все используемые ключи задокументированы
- Masking rules: Anthropic first6+last4; Telegram token — никогда; SMTP pass — никогда; model names — показывать
- Test connection: `/v1/models` для Anthropic, `getMe` для Telegram, `verify()` для SMTP
- Rate limit 1/provider/min; sanitizeTestError pipeline; auditLog на каждый test
- RBAC dependency: secret editing → 501 до ADMIN-RBAC-1 (BL-066)
- Roadmap: BL-063..BL-066

---

### #2 — ADMIN-INTEGRATIONS-1: Read-only integration status page

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **BL** | BL-064 |
| **Зависимости** | ADMIN-INTEGRATIONS-ARCH-1 ✅ |

**Что сделать:**

Backend:
1. `backend/src/services/integrationStatus.service.ts` (новый): `buildIntegrationStatus()`, `maskApiKey()`, `sanitizeTestError()`, `testIntegration(provider)`, in-memory rate limit
2. `backend/src/controllers/admin.integrations.controller.ts` (новый): `getStatus`, `testProvider`
3. В `backend/src/routes/admin.routes.ts`: добавить `GET /integrations/status` + `POST /integrations/:provider/test`

Frontend:
4. `AdminPage.tsx`: добавить `'integrations'` в `Section` type + nav link + render
5. `frontend/src/features/admin/IntegrationsSection.tsx` (новый): 4 группы (AI / Payments / Messaging / Infrastructure), IntegrationCard, test button

Tests:
6. `backend/test/integrationStatus.service.test.ts`: maskApiKey, sanitizeTestError, buildIntegrationStatus, rate limiter
7. Integration: 401 без auth; 200 с auth; 400 unknown provider; 429 rate limit

**Scope:** 2 новых backend файла + 1 новый frontend компонент + изменения в `admin.routes.ts` + `AdminPage.tsx`  
**Запрещено:** редактирование ключей из UI; раскрытие секретов; логирование API key values

---

### #3 — AI-PROVIDER-E2E: E2E тест AI парсинга (staging)

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | test |
| **Приоритет** | P1 |
| **Зависимости** | AI-PARSE-2 ✅, AI-INTAKE-1 ✅, rebuild staging |

**Что сделать:**
1. Пересобрать контейнер на staging (триггер в Coolify)
2. В Coolify terminal: `node /app/backend/dist/scripts/grant-ai-credits.js EMAIL pro`
3. `/ai_balance` → должно быть 250 / 250
4. Отправить текст лида в бот → должно быть `🤖 Распознано AI` → `/ai_balance` → 249 / 250
5. Удалить ANTHROPIC_API_KEY из env → отправить текст → `📝 Черновик по шаблону` → баланс без изменений
6. Установить 0 монет → отправить текст → ошибка недостаточно монет
7. Переслать сообщение → source = `forwarded_text` → карточка показывает `📩 Пересланное сообщение`

---

### #3 — P2 cleanup в bot.js (F-06, F-07, F-08)

| Поле | Значение |
|---|---|
| **Код** | F-06/F-07/F-08 |
| **Статус** | ⬜ todo |
| **Тип** | code-quality |
| **Приоритет** | P2 |

**Что делать:**  
- F-06: Удалить `normalizeEmpty()` и `COMMAND_MENU` (мёртвый код)
- F-07: `console.error('Automation polling error:', err.message)` → `err` (полный объект)
- F-08: Slash guard в `leadPhoneStates`: `/command` во время ожидания телефона

**Scope:** `telegram-bot/src/bot.js` только

---

## Отложено / Следующий горизонт

| Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|
| Admin | Bot Studio — управление текстами бота из UI | design-only | Later | 💡 idea |
| R0 | Rebrand strategy ADR | design-only | P1 | ⬜ todo |
| R1 | UI тексты → Comisio | implementation | P1 | ⬜ todo |
| S8 | npm audit в CI (GitHub Actions step) | security | P1 | ⬜ todo |
| B1 | Тарифные планы в БД design | design-only | P1 | ⬜ todo |
| F2 | Client-property matching design | design-only | P1 | ⬜ todo |
| AI-LIMITS-2 | Видимость баланса UI: CRM chip + /app/billing + Mini App (BL-037) | implementation | P1 | ✅ done |
| AI-INTAKE-1 | Intake Router — текст + forwarded message (BL-040) | implementation | P1 | ✅ done |
| AI-ACTIONS-1 | AI-рекомендации /today (BL-038) | implementation | P2 | ⬜ todo |
| BILLING-1 | Credit top-up + YooKassa (BL-039) | implementation | P2 | ⬜ todo |
| AI-INTAKE-2 | Intake Router — скриншот / vision parse (BL-041) | implementation | P2 | ⬜ todo |
| AI-INTAKE-3 | Intake Router — голосовая записка / STT (BL-042) | implementation | P3 | ⬜ todo |

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| — | TG-UX-5 | Качество текстов ошибок (BL-022) | implementation | P1 | ✅ done |
| — | BL-025 | Telegram preprod P1 hardening (F-01..F-05) | implementation | P1 | ✅ done |
| — | TG-UX-6 | Telegram MVP E2E чек-лист (BL-023) | test-fix | P1 | ✅ done |
| — | TG-UX-4 | Open Comisio deep links (BL-021) | implementation | P1 | ✅ done |
| — | TODAY-1 | Аудит /today + дизайн «что горит» (BL-031) | audit | P2 | ✅ done |
| — | TODAY-2a | Backend: getTodayForChat → TodayDashboard (BL-032) | implementation | P2 | ✅ done |
| — | TODAY-2b | Bot: handleToday → 6-секционный /today (BL-033) | implementation | P2 | ✅ done |
| — | AI-ARCH-1 | Архитектура AI credits, лимитов, видимости (BL-034) | architecture | P1 | ✅ done |
| — | AI-PARSE-1 | Lead parsing hardening: модель, phone, UX (BL-035) | implementation | P1 | ✅ done |
| — | SEC-AUDIT-1 | Иммутабельный platform_audit_log Prisma (BL-049) | implementation | P1 | ✅ done |
| — | TARIFF-ARCH-1 | Финальная модель тарифов, credits, top-up (BL-053) | architecture | P1 | ✅ done |
| — | AI-LIMITS-1 | Ledger + AiCreditAccount Prisma (BL-036) | implementation | P1 | ✅ done |
| — | AI-LIMITS-2 | Comisio Coins: CRM + Mini App + bot (BL-037) | implementation | P1 | ✅ done |
| — | ADMIN-PLAN-1 | Admin plan + Comisio Coins management (BL-056) | implementation | P1 | ✅ done |
| — | AI-INTAKE-1 | Intake Router — текст + forwarded message (BL-040) | implementation | P1 | ✅ done |
| — | AI-INTAKE-1b | Safer fallback UX + suspicious name filtering | implementation | P1 | ✅ done |
| — | actionType | Canonical lead_parsing unified; ghost aliases removed | code-quality | P1 | ✅ done |
| — | MODEL-ROUTER-1 | Static AI model router: resolveModel(actionType, plan); 12 тестов | implementation | P1 | ✅ done |
| — | AI-FINANCE-1 | AI cost & margin reporting architecture (BL-057) | architecture | P1 | ✅ done |
| — | ADMIN-INTEGRATIONS-ARCH-1 | Platform integrations architecture (BL-063) | architecture | P1 | ✅ done |
| — | INFRA-AI-TUNNEL-PROOF | 403 Anthropic диагностика (BL-067): RU=403, EU=200 | infra-diagnostics | P0 | ✅ done |
| — | INFRA-EU-AI-GATEWAY | EU AI Gateway архитектура (BL-068) | architecture | P0 | ✅ done |
| — | AI-GATEWAY-1 | EU gateway сервис: Fastify + HMAC + TLS + Dockerfile (BL-069) | implementation | P0 | ✅ done |
| — | AI-GATEWAY-2 | RU backend → gateway: claude.service.ts + Coolify env (BL-070) | implementation | P0 | ✅ done |
| **P0** | **SEC-GATEWAY-1** | **Timestamp anti-replay + max body + sanitized errors (BL-072)** | **security** | **P0** | **⬜ todo** |
| 1 | AI-PROVIDER-E2E | Deploy EU gateway → Coolify env → E2E staging Telegram test | test/deploy | P0 | ⬜ todo |
| 2 | AI-REDACTION-1 | PII redaction перед EU gateway (BL-071) | implementation | P1 | ⬜ todo |
| 3 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening на EU VPS (BL-074) | security | P1 | ⬜ todo |
| 4 | SEC-SECRETS-1 | Secret rotation runbook + staging/prod key separation (BL-076) | security | P1 | ⬜ todo |
| 5 | SEC-OBS-1 | Monitoring + uptime alerts + spend anomaly (BL-077) | infra | P1 | ⬜ todo |
| 6 | SEC-LEGAL-1 | Cross-border AI/privacy legal review (BL-078) | legal | P1 | ⬜ todo |
| 7 | AI-FINANCE-2 | Миграция durationMs + callStatus + logAiCall (BL-058) | implementation | P1 | ⬜ todo |
| 8 | ADMIN-INTEGRATIONS-1 | Read-only integration status page + test endpoint (BL-064) | implementation | P1 | ⬜ todo |
| 4 | F-06/07/08 | P2 cleanup в bot.js | code-quality | P2 | ⬜ todo |
| Later | SEC-FLAGS-1 | Feature flags + kill switches (BL-050) | implementation | P1 | ⬜ todo |
| Later | ADMIN-AI-2 | Read-only AI admin dashboard (BL-044) | implementation | P1 | ⬜ todo |
| — | TG-APP-1 | Telegram Mini App architecture doc | architecture | P1 | ✅ done |
| — | TG-APP-2 | Frontend `/tg/*` shell (BL-028) | implementation | P1 | ✅ done |
| — | TG-APP-3 | Backend HMAC auth `POST /api/auth/telegram-miniapp` (BL-027) | implementation | P1 | ✅ done |
| — | TG-APP-5 | Bot web_app buttons + BotFather menu (BL-030) | implementation | P2 | ✅ done |
| — | TG-APP-4 | Mini App dashboard с реальными данными (BL-029) | implementation | P1 | ✅ done |
| Later | AI-INTAKE-2 | Intake Router — скриншот / vision parse (BL-041) | implementation | P2 | ⬜ todo |
| Later | AI-INTAKE-3 | Intake Router — голосовая записка / STT (BL-042) | implementation | P3 | ⬜ todo |
| Later | BILLING-CREDITS-1 | Top-up пакеты + YooKassa webhook (BL-054) | implementation | P2 | ⬜ todo |
| Later | REF-ARCH-1 | Реферальные монеты — архитектура (BL-055) | architecture | P2 | ⬜ todo |
| — | ADMIN-AI-1 | AI Admin Control Center — архитектура (BL-043) | architecture | P1 | ✅ done |
| — | SEC-OPS-1 | Product Safety & Ops — архитектура (BL-048) | architecture | P1 | ✅ done |
| — | SEC-AUDIT-1 | Иммутабельный platform_audit_log Prisma (BL-049) | implementation | P1 | ✅ done |
| — | TARIFF-ARCH-1 | Финальная модель тарифов, AI кредитов, top-up (BL-053) | architecture | P1 | ✅ done |
| Later | SEC-FLAGS-1 | Feature flags + kill switches (BL-050) | implementation | P1 | ⬜ todo |
| Later | ADMIN-AI-2 | Read-only AI admin dashboard (BL-044) | implementation | P1 | ⬜ todo |
| Later | ADMIN-AI-3 | Ручные корректировки + блокировка (BL-045) | implementation | P1 | ⬜ todo |
| Later | ADMIN-AI-4 | Action/model config management (BL-046) | implementation | P2 | ⬜ todo |
| Later | ADMIN-AI-5 | Kill switches + abuse monitoring (BL-047) | implementation | P2 | ⬜ todo |
| Later | SEC-RISK-1 | Risk scoring — AI + referral + payment (BL-051) | implementation | P2 | ⬜ todo |
| Later | BILLING-LEDGER-1 | Payment ledger + webhook safety (BL-052) | implementation | P2 | ⬜ todo |
| Later | Bot Studio | Admin panel для управления текстами бота | design-only | Later | 💡 idea |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
