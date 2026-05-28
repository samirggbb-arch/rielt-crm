# Execution Plan — следующие задачи

**Обновлён:** 2026-05-28  
**Горизонт:** ближайший sprint / 1-2 сессии  
**Источник порядка:** завершённые работы 2026-05-28 + бизнес-приоритет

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

## Завершено 2026-05-28

| Код | Задача | Статус |
|---|---|---|
| SEC-GATEWAY-1 | HMAC timestamp anti-replay + toBodyString fix + 31 тест (BL-072) | ✅ done |
| AI-PROVIDER-E2E | EU gateway deployed, E2E staging pass: `🤖 Распознано AI` → `/ai_balance` -1 | ✅ done |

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

### #1 — AI-FINANCE-2: Provider usage + cost persistence (BL-058) 🔴 P0

| Поле | Значение |
|---|---|
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | **P0** — required before production rollout |
| **BL** | BL-058 |
| **Зависимости** | MODEL-ROUTER-1 ✅, AI-FINANCE-1 ✅, AI-GATEWAY-1 ✅, AI-GATEWAY-2 ✅, SEC-GATEWAY-1 ✅ |

**Контекст:** Gateway работает E2E, токены от Anthropic возвращаются в response, но `AiUsageLedger` не заполняет финансовые поля (`inputTokens`, `outputTokens`, `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`). Деплой в production без финансовой видимости = blind AI spend.

**Текущее состояние AiUsageLedger (Prisma):**

| Поле | Есть в схеме | Заполняется сейчас |
|---|---|---|
| `inputTokens Int?` | ✅ | ❌ NULL |
| `outputTokens Int?` | ✅ | ❌ NULL |
| `cachedInputTokens Int?` | ✅ | ❌ NULL |
| `model String?` | ✅ | ❌ NULL |
| `provider String?` | ✅ | ❌ NULL |
| `providerCostUsd Decimal?` | ✅ | ❌ NULL |
| `providerCostRub Decimal?` | ✅ | ❌ NULL |
| `durationMs Int?` | ❌ отсутствует | — нужна миграция |
| `callStatus String?` | ❌ отсутствует | — нужна миграция |

**Что сделать:**

1. **Аддитивная Prisma-миграция** — добавить к `AiUsageLedger`:
   ```prisma
   durationMs  Int?
   callStatus  String?   // 'success' | 'fallback' | 'error'
   ```
   Только additive. Не трогать существующие поля. Существующие строки → NULL (нормально).

2. **Новый сервис `aiProviderCost.service.ts`** — централизованный прайс-лист:
   ```
   claude-sonnet-4-6:       input $3/1M,    output $15/1M
   claude-haiku-4-5-20251001: input $0.80/1M, output $4/1M
   claude-opus-4-7:          input $15/1M,   output $75/1M
   неизвестная модель →      fallback на sonnet цены + isEstimated: true
   ```
   Env: `AI_USD_RUB_RATE` (default 90).  
   Экспортировать: `computeProviderCost(model, inputTokens, outputTokens): { costUsd, costRub, isEstimated }`

3. **Обновить `logAiCall` в `ai-limits.service.ts`** — принимать и писать:
   `inputTokens`, `outputTokens`, `cachedInputTokens`, `model`, `provider`, `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`

4. **Обновить `parseLeadText` в `claude.service.ts`**:
   - `started = Date.now()` в начале
   - При **success** (`aiUsed: true`): читать `response.usage.input_tokens`, `output_tokens`; вычислить cost; передать всё в `logAiCall` с `callStatus: 'success'`
   - При **fallback** (нет API): передать `callStatus: 'fallback'`, `durationMs`, остальные 0
   - При **catch** (provider error): передать `callStatus: 'error'`, `durationMs`, остальные null

5. **Coin spend инварианты (не менять):**
   - `callStatus: 'success'` → `aiUsed: true` → 1 Coin
   - `callStatus: 'fallback'` → `aiUsed: false` → 0 Coins
   - `callStatus: 'error'` → catch → fallback parse → 0 Coins

6. **Тесты** в `aiProviderCost.service.test.ts`:
   - sonnet: 1000 input + 500 output → корректный USD
   - haiku: аналогично
   - неизвестная модель → isEstimated: true + sonnet цены
   - нулевые токены → costUsd: 0, costRub: 0

**Scope:** `backend/prisma/schema.prisma` + migration + `aiProviderCost.service.ts` (новый) + `ai-limits.service.ts` + `claude.service.ts` + тесты  
**Запрещено:** не трогать Supabase; не менять существующие поля ledger; не делать breaking changes; не коммитить

---

### #2 — ADMIN-AI-FINANCE-1: Admin AI Finance dashboard + CSV export (BL-079)

| Поле | Значение |
|---|---|
| **Статус** | ⏸️ blocked |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **BL** | BL-079 |
| **Зависимости** | AI-FINANCE-2 (#1) |

**Что сделать:**

Backend:
1. `backend/src/services/aiFinanceReport.service.ts` (новый):
   - `getFinanceKpi(from, to)` → `{ totalRequests, totalCostUsd, totalCostRub, totalCoinsCharged, grossMarginPct }`
   - `getFinanceLedger(params)` → пагинированная таблица с фильтрами: dateRange, userId, model, actionType, callStatus
   - `exportFinanceCsv(from, to)` → CSV stream
   - Revenue: `creditsSpent × process.env.COIN_INTERNAL_PRICE_RUB (default 5.0)`
   - Gross margin: `(revenue − costRub) / revenue × 100`
2. Endpoints в `admin.routes.ts`:
   - `GET /api/admin/ai/finance/kpi?from=&to=`
   - `GET /api/admin/ai/finance/ledger?page=&limit=&from=&to=&userId=&model=&actionType=&callStatus=`
   - `GET /api/admin/ai/finance/export?from=&to=` → `text/csv; charset=utf-8`

Frontend:
3. Добавить `'ai_finance'` в `Section` type в `AdminPage.tsx`
4. `AiFinanceSection.tsx` (новый):
   - 4 KPI cards: AI-запросы · провайдер $ · провайдер ₽ · монеты · маржа %
   - Период: кнопки 7д / 30д / 90д + custom DatePicker
   - Таблица: `createdAt | user | actionType | model | inputTokens | outputTokens | costUsd | costRub | coins | callStatus`
   - Фильтры: model, actionType, callStatus (dropdowns)
   - Кнопка «⬇ CSV» → `GET /api/admin/ai/finance/export`

**CSV колонки:** `createdAt, userId, actionType, model, callStatus, inputTokens, outputTokens, cachedInputTokens, durationMs, creditsSpent, costUsd, costRub`

---

### #3 — PROD-ROLLOUT-1: Production rollout (BL-080)

| Поле | Значение |
|---|---|
| **Статус** | ⏸️ blocked |
| **Тип** | deployment |
| **Приоритет** | P1 |
| **BL** | BL-080 |
| **Зависимости** | AI-FINANCE-2 (#1) ← обязательно; ADMIN-AI-FINANCE-1 (#2) ← желательно |

**Принцип:** не деплоить в production пока нет финансовой видимости (`durationMs`, `callStatus`, `providerCostUsd` заполняются в staging).

**Чеклист выполнения:**
1. Все тесты pass: `npm test --workspace backend` → 152+ pass; `eu-gateway npm run test` → 31+ pass
2. `npm run build --workspace backend` → 0 ошибок
3. Staging E2E: AiUsageLedger строка имеет непустые `inputTokens`, `outputTokens`, `providerCostUsd`, `durationMs`, `callStatus`
4. `git checkout main && git merge dev` — только с явного подтверждения
5. Coolify auto-deploy production запускается
6. EU gateway: `curl https://ai-gateway.evometr.ru/health` → 200
7. Coolify production env: `AI_GATEWAY_URL=https://ai-gateway.evometr.ru` ✅
8. `ANTHROPIC_API_KEY` удалён из RU production env
9. E2E production: Telegram лид → `🤖 Распознано AI` → `/ai_balance` -1
10. Admin: `/api/admin/ai/finance/kpi` → данные за текущий день

**Запрещено:** не делать `git push --force main`; не пушить секреты; не деплоить без явного `git merge main` апрува

---

### #4 — AI-REDACTION-1: PII redaction перед EU gateway (BL-071)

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

### #5 — SEC-GATEWAY-2: IP allowlist + firewall + SSH hardening (BL-074)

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

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| **P0** | **AI-FINANCE-2** | **Provider usage/cost persistence: migration + price list + logAiCall (BL-058)** | **implementation** | **P0** | **⬜ todo** |
| 2 | ADMIN-AI-FINANCE-1 | Admin AI Finance dashboard + CSV export (BL-079) | implementation | P1 | ⏸️ blocked |
| 3 | PROD-ROLLOUT-1 | Production rollout checklist (BL-080) | deployment | P1 | ⏸️ blocked |
| 4 | AI-REDACTION-1 | PII redaction перед EU gateway (BL-071) | implementation | P1 | ⬜ todo |
| 5 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening EU VPS (BL-074) | security | P1 | ⬜ todo |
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

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
