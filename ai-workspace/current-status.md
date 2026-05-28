# Текущий статус — Comisio (RieltCRM)

**Снимок:** 2026-05-28  
**Назначение:** быстрый старт для нового агента — всё важное в одном месте.

---

## Где мы сейчас

**Staging (`dev` → `staging.evometr.ru`):** работает, всё зелено.  
**Production:** не задеплоено (ожидает explicit product owner approval, см. PROD-ROLLOUT-1).  
**Тесты:** 187/187 pass. Builds: backend ✅, frontend ✅.

---

## Завершено в этой сессии (2026-05-28)

### AI-FINANCE-2 — Provider cost persistence (BL-058..062) ✅

- Prisma migration: `durationMs Int?` + `callStatus String?` добавлены к `AiUsageLedger` (`ALTER TABLE ADD COLUMN`, аддитивно)
- **Migration создана с `--create-only` — к БД НЕ применена. Нужно `prisma migrate deploy` перед PROD-ROLLOUT-1**
- `aiProviderCost.service.ts`: прайс-лист sonnet/haiku/opus, env `AI_USD_RUB_RATE`
- Оба spend-path обновлены: `telegram.service.ts → parseLeadTextFromTelegram` и `ai-intake.service.ts → parseIntakeMessage`
- `spendAiCredits` теперь пишет `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus` в каждую ledger-строку

### ADMIN-AI-FINANCE-1 — Admin AI Finance dashboard (BL-079) ✅

- Backend: `adminAiFinance.service.ts` + 3 endpoints (`/api/admin/ai-finance/summary|usage|export.csv`)
- Frontend: `AdminAiFinanceSection.tsx` + типы + API methods + AdminPage wiring
- 29 новых тестов; 187 всего

### AGENTS.md — полное обновление ✅

AGENTS.md переписан: service topology, EU AI Gateway HMAC, Comisio Coins/AiUsageLedger, AI Finance dashboard, Admin panel, deploy model, hard rules (migrations, secrets, deploy/production).

---

## Следующий P0: PROD-ROLLOUT-1

**Блокер снят.** Можно начинать rollout.

### Чеклист (в порядке)

1. `cd backend && npx prisma migrate deploy` на **staging** — применить pending migration
2. `npm test --workspace backend` → ≥187 pass
3. Staging E2E: Telegram лид → `🤖 Распознано AI` → `/ai_balance` -1 → AiUsageLedger row с непустыми финансовыми полями
4. Staging Admin: `GET /api/admin/ai-finance/summary` → данные
5. **Явное подтверждение product owner** → `git checkout main && git merge dev`
6. Coolify auto-deploy production (branch `main`)
7. `npx prisma migrate deploy` на **production**
8. Проверить: `AI_GATEWAY_URL` задан в production env ✅
9. Проверить: `ANTHROPIC_API_KEY` **отсутствует** в RU production env
10. Production E2E: Telegram лид → `🤖 Распознано AI` → AiUsageLedger row non-null
11. Production Admin: AI Finance summary → данные за текущий день

**Нельзя:** `git push --force main`; пушить без явного approval; деплоить без пункта 5.

---

## Архитектура (ключевые точки)

### Два spend-path (оба обновлены в AI-FINANCE-2)

```
Telegram Bot сообщение
    │
    ├─ быстрый /lead flow ──► telegram.service.ts → parseLeadTextFromTelegram
    │                                                     └─ spendAiCredits(... callStatus:'success' ...)
    │
    └─ свободный текст/forwarded ──► ai-intake.service.ts → parseIntakeMessage
                                              └─ spendAiCredits(... callStatus:'success' ...)
```

Оба пути передают `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`. Source-scan тесты гарантируют не-регрессию.

### Coin spend инварианты

| Ситуация | aiUsed | Coins | callStatus |
|---|---|---|---|
| Provider success | true | -1 | 'success' |
| No API key / local fallback | false | 0 | 'fallback' |
| Provider exception | false | 0 | 'error' |

### EU AI Gateway

- URL: `https://ai-gateway.evometr.ru` (staging); `https://ai-gateway.comisio.ru` (prod, не готов)
- Auth: `HMAC-SHA256(secret, timestamp + "." + rawBody)`; header `x-gateway-timestamp`; anti-replay 5 min
- `ANTHROPIC_API_KEY` — только на EU gateway, **никогда в RU backend**

### Admin AI Finance

- Endpoints: `GET /api/admin/ai-finance/summary|usage|export.csv` (все под `isAdminMiddleware`)
- Env: `AI_COIN_SELL_PRICE_RUB` (default 1), `AI_USD_RUB_RATE` (default 90)
- CSV: 15 колонок, RFC-4180, max 10,000 строк

---

## Следующие задачи после PROD-ROLLOUT-1

| Приоритет | Код | Задача |
|---|---|---|
| P1 | AI-REDACTION-1 | PII redaction перед EU gateway (152-ФЗ compliance) |
| P1 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening EU VPS |
| P2 | CRM-UX-1 | CRM UX polish — клиенты/сделки/задачи/показы |
| P2 | CRM-AI-1 | AI inside CRM — smart recommendations |

---

## Ключевые файлы и их состояние

| Файл | Статус | Примечание |
|---|---|---|
| `backend/prisma/schema.prisma` | ✅ актуален | `durationMs` + `callStatus` добавлены |
| `backend/prisma/migrations/20260528170030_*/migration.sql` | ✅ создана | НЕ применена к БД — нужен `migrate deploy` |
| `backend/src/services/aiProviderCost.service.ts` | ✅ новый | Прайс-лист + `computeProviderCost` |
| `backend/src/services/ai-credits.service.ts` | ✅ обновлён | `SpendOptions` + финансовые поля в ledger |
| `backend/src/services/claude.service.ts` | ✅ обновлён | `ParseLeadResult` + cost computation |
| `backend/src/services/telegram.service.ts` | ✅ обновлён | Spend-path #1 с финансовыми полями |
| `backend/src/services/ai-intake.service.ts` | ✅ обновлён | Spend-path #2 с финансовыми полями |
| `backend/src/services/adminAiFinance.service.ts` | ✅ новый | Summary + usage + CSV |
| `backend/src/controllers/admin.controller.ts` | ✅ обновлён | 3 новых handler |
| `backend/src/routes/admin.routes.ts` | ✅ обновлён | 3 новых route |
| `frontend/src/types/admin.ts` | ✅ обновлён | `AiFinanceSummary`, `AiFinanceUsageRow`, `AiFinanceFilters` |
| `frontend/src/api/admin.ts` | ✅ обновлён | 3 новых метода |
| `frontend/src/features/admin/AdminAiFinanceSection.tsx` | ✅ новый | KPI + table + filters + CSV export |
| `frontend/src/features/admin/AdminPage.tsx` | ✅ обновлён | 'ai-finance' section |
| `AGENTS.md` | ✅ полностью переписан | 2026-05-28 |

---

## Что НЕ делать

- Не запускать `prisma migrate reset` — уничтожает данные
- Не коммитить без запроса пользователя
- Не пушить в `main` без explicit product owner approval
- Не логировать `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, тела AI-запросов
- Не хардкодировать домены (`evometr.ru`, `comisio.ru`) в runtime-коде
- Не менять `spendAiCredits` транзакционную логику без понимания coin инвариантов
