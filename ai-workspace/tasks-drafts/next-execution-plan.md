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

### #1 — PROD-ROLLOUT-1: Production rollout (BL-080) 🔴 P0

| Поле | Значение |
|---|---|
| **Статус** | 🔄 in progress |
| **Тип** | deployment |
| **Приоритет** | **P0** |
| **BL** | BL-080 |
| **Зависимости** | AI-FINANCE-2 ✅, ADMIN-AI-FINANCE-1 ✅ |

**Принцип:** блокер снят — AiUsageLedger заполняет финансовые поля, Admin AI Finance dashboard работает. Теперь можно деплоить.

**Предварительно:** применить pending migration на staging/prod:
```bash
cd backend && npx prisma migrate deploy
```
(Миграция `20260528170030_add_ai_usage_duration_status` создана с `--create-only` — ещё не применена к БД.)

**Чеклист выполнения:**
1. `npx prisma migrate deploy` на staging → проверить что миграция прошла без ошибок
2. Все тесты pass: `npm test --workspace backend` → 187+ pass
3. `npm run build --workspace backend` → 0 ошибок; `npm run build --workspace frontend` → 0 ошибок
4. Staging E2E: AiUsageLedger строка имеет непустые `inputTokens`, `outputTokens`, `providerCostUsd`, `durationMs`, `callStatus`
5. Staging Admin: `GET /api/admin/ai-finance/summary` → данные за текущий день
6. `git checkout main && git merge dev` — **только с явного подтверждения product owner**
7. Coolify auto-deploy production запускается
8. `npx prisma migrate deploy` на production
9. EU gateway: `curl https://ai-gateway.evometr.ru/health` → 200
10. Coolify production env: `AI_GATEWAY_URL=https://ai-gateway.evometr.ru` ✅
11. `ANTHROPIC_API_KEY` **удалён** из RU production env (только на EU gateway)
12. E2E production: Telegram лид → `🤖 Распознано AI` → `/ai_balance` -1 → AiUsageLedger row non-null
13. Admin production: `GET /api/admin/ai-finance/summary` → данные за текущий день

**Запрещено:** не делать `git push --force main`; не пушить секреты; не деплоить без явного `git merge main` апрува от product owner

---

### #2 — AI-REDACTION-1: PII redaction перед EU gateway (BL-071)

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

### #3 — SEC-GATEWAY-2: IP allowlist + firewall + SSH hardening (BL-074)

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

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| **P0** | **PROD-ROLLOUT-1** | **Production rollout checklist (BL-080)** | **deployment** | **P0** | **🔄 in progress** |
| 2 | AI-REDACTION-1 | PII redaction перед EU gateway (BL-071) | implementation | P1 | ⬜ todo |
| 3 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening EU VPS (BL-074) | security | P1 | ⬜ todo |
| 4 | CRM-UX-1 | CRM UX polish (BL-081) | implementation | P2 | ⬜ todo |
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

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
