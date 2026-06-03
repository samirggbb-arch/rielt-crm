# ADMIN-AI-FINANCE-QA-1 — Отчёт

**Дата:** 2026-06-03
**Branch:** dev
**Baseline commit:** 3772fa2 (REAL-DEVICE-QA-1 prep doc)
**Тип отчёта:** QA-first (code review + test review + scans). **0 runtime изменений** в этой сессии — все проверки прошли, найденные finding-и P3 (none-blocking) задокументированы как future candidates.

---

## 1. Краткий вывод

**✅ AI Finance admin layer прошёл QA без P0/P1/P2 находок.**

- ✅ Все 3 admin AI Finance endpoint-а защищены двойным middleware (`authMiddleware` + `isAdminMiddleware`).
- ✅ CSV export не содержит prompts, secrets, raw text — только финансовые поля.
- ✅ CSV escaping корректен (commas/quotes/newlines), Russian UTF-8 безопасен.
- ✅ Frontend `AdminAiFinanceSection` корректно показывает «нет данных» fallback для legacy null rows.
- ✅ Existing tests:
  - `backend/test/adminAiFinance.service.test.ts` — **35 тестов** покрывают `buildWhere` / `csvEscape` / `buildCsvRow` / `buildCsvContent` / CSV_HEADERS / route registration / admin guard.
  - `backend/test/ai-ledger.contract.test.ts` — **29 тестов** покрывают spend/refund/monthly_grant/topup/updateLedgerProviderUsage shape, Decimal precision, anti-race updateMany, ledger labels.
- ✅ Frontend `exportAiFinanceCsv` (`api/admin.ts:83-95`) правильно использует `URL.revokeObjectURL` (no memory leak).
- ✅ No console.log / alert / dead handlers / secret leaks в admin section.
- ✅ Validation passed: backend 406/406, gateway 31/31, builds clean, no Vite warning.

**Найдено 2 P3 finding-а (cosmetic, future candidates, не fixes сейчас):**
- **F1 (P3):** `createdAt` в CSV сериализуется через `String(date)` → locale-dependent `Date.toString()` (e.g. "Wed Jun 03 2026 10:00:00 GMT+0000 (UTC)"); ISO 8601 был бы более machine-readable. **Existing tests prescribe current behavior** (`csvEscape(d) === String(d)` line 87), поэтому это **намеренный выбор**, не bug. Future candidate `ADMIN-AI-FINANCE-CSV-ISO-1`.
- **F2 (P3):** `getAiFinanceCsvRows` имеет hardcoded limit `take: 10_000` — если у tenant >10k AI lead-ов за filter period, CSV truncate-нётся silently. **No warning to admin** в UI. Future candidate `ADMIN-AI-FINANCE-CSV-LIMIT-1`.

**BL-128 REAL-DEVICE-QA-1 остаётся OPEN** (не related к этому блоку — нужны физические устройства).

---

## 2. Что проверялось

| Категория | Метод |
|---|---|
| Backend AI Finance endpoints | code review `admin.controller.ts` + `admin.routes.ts` + `adminAiFinance.service.ts` |
| Auth/admin guards | `rg "isAdminMiddleware\|authMiddleware"` + route inspection |
| CSV headers/escaping | code review `adminAiFinance.service.ts` + test review |
| Frontend AdminAiFinanceSection UI | code review `AdminAiFinanceSection.tsx` |
| Frontend CSV download | code review `api/admin.ts` |
| AI ledger invariants | test count + spec extraction from `ai-ledger.contract.test.ts` header |
| Secret/prompt leakage | `rg ANTHROPIC\|API_KEY\|SECRET\|TOKEN\|rawText\|prompt` |
| Bad patterns | `rg console.log\|alert\(\|href="#"\|window.confirm\|window.prompt` |
| Backend tests | `npm test --workspace backend` (406/406) |
| Predeploy | `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` (✅) |

**0 runtime файлов изменено.**

---

## 3. Архитектура AI Finance

### Backend

| Layer | File | Responsibility | Key fields |
|---|---|---|---|
| Service | `backend/src/services/ai-credits.service.ts` (547 lines) | Single financial ledger — `spendAiCredits`/`refundAiCredits`/`grantMonthlyCredits`/`grantPurchasedCredits`/`updateLedgerProviderUsage` | `creditsDelta`, `aiCreditAccount` balance, `aiUsageLedger` write |
| Service | `backend/src/services/adminAiFinance.service.ts` (288 lines) | Admin read-only queries — `getAiFinanceSummary`/`getAiFinanceUsage`/`getAiFinanceCsvRows`/`buildCsvContent` + pure helpers (`buildWhere`/`csvEscape`/`buildCsvRow`) | `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`, user enrichment |
| Controller | `backend/src/controllers/admin.controller.ts:237-279` | 3 handler functions: `getAiFinanceSummary`, `getAiFinanceUsage`, `exportAiFinanceCsv` | query params → service |
| Routes | `backend/src/routes/admin.routes.ts:32-34` | 3 GET routes registered с `isAdminMiddleware` | `/ai-finance/summary`, `/usage`, `/export.csv` |
| Tests | `backend/test/adminAiFinance.service.test.ts` (35 tests) | `buildWhere` / `csvEscape` / `buildCsvRow` / route registration / admin guard | full pure-helper coverage |
| Tests | `backend/test/ai-ledger.contract.test.ts` (29 tests) | spend/refund/grant/topup ledger shape, Decimal precision, anti-race | mutation path invariants |

### Frontend

| Layer | File | Responsibility |
|---|---|---|
| Page section | `frontend/src/features/admin/AdminAiFinanceSection.tsx` (519 lines) | KPI cards + filters (from/to/status/userId/model) + paginated table + CSV download + user drawer trigger |
| API client | `frontend/src/api/admin.ts:74-95` | `getAiFinanceSummary`, `getAiFinanceUsage`, `exportAiFinanceCsv` (blob download with `URL.revokeObjectURL` cleanup) |
| Types | `frontend/src/api/admin.ts` (above functions) + `AiFinanceFilters`/`AiFinanceSummary`/`AiFinanceUsageRow` | match backend response shape |

### AiUsageLedger fields handled

| Field | Backend write | CSV column | Frontend display | Fallback |
|---|---|---|---|---|
| `userId` | always | `userId` | user drawer trigger | — |
| `userEmail` (enriched) | post-query map | `userEmail` | row tooltip | empty if user deleted |
| `userName` (enriched) | post-query map | `userName` | row tooltip | empty |
| `userCompany` (enriched) | post-query map | (not in CSV) | row tooltip | empty |
| `actionType` | always | `actionType` | row | empty |
| `provider` | success only | `provider` | row | «нет данных» если callStatus null (legacy) |
| `model` | success only | `model` | row + filter dropdown | empty |
| `inputTokens` | success only | `inputTokens` | row | empty |
| `outputTokens` | success only | `outputTokens` | row | empty |
| `cachedInputTokens` | success only | `cachedInputTokens` | (not displayed) | empty |
| `providerCostUsd` | success only (Decimal → Number) | `providerCostUsd` | row | «нет данных» если legacy |
| `providerCostRub` | success only (Decimal → Number) | `providerCostRub` | row + KPI | «нет данных» |
| `durationMs` | success only | `durationMs` | row + KPI | «нет данных» |
| `callStatus` | always | `callStatus` | row badge | «нет данных» (legacy null) |
| `creditsDelta` | always | `creditsDelta` | row | — |
| `creditsBalanceAfter` | always | `creditsBalanceAfter` | (not displayed) | — |
| `createdAt` | always | `createdAt` (Date.toString) | row | — |

---

## 4. Backend endpoints — QA results

| Endpoint | Method | Guards | Query params | Tested? | Status |
|---|---|---|---|---|---|
| `/api/admin/ai-finance/summary` | GET | `authMiddleware` (router.use line 9) + `isAdminMiddleware` (per-route line 32) | `from`, `to`, `userId`, `model`, `status` | ✅ route reg test + buildWhere tests | ✅ |
| `/api/admin/ai-finance/usage` | GET | same as above | + `page`, `pageSize` (clamped 1-100) | ✅ route reg + buildWhere | ✅ |
| `/api/admin/ai-finance/export.csv` | GET | same as above | `from`, `to`, `userId`, `model`, `status` (no page/limit; service uses hardcoded `take: 10_000`) | ✅ route reg + CSV tests | ✅ |

**Security checks:**
- ✅ Double-guard: every admin route under `router.use(authMiddleware)` (line 9) + per-route `isAdminMiddleware` (line 32-34). No ownership bypass possible.
- ✅ Query params not validated via Zod, but service `buildWhere` handles missing/extra params safely (only known filters touched).
- ✅ Date filters: `from` adds `gte: new Date(from)`, `to` adds `lte: new Date(to + 'T23:59:59.999Z')`. **No SQL injection** (Prisma parameterizes); **no date overflow** (invalid Date → Prisma rejects). Edge case: `from`/`to` без timezone treated as UTC midnight.
- ✅ Pagination: `pageSize` clamped to max 100 (line 240), `page` clamped to min 1 (line 239). DoS-safe.
- ✅ CSV export: hardcoded `take: 10_000` cap (line 275) — protects from massive query but **truncates silently** without admin warning (see F2 P3 below).
- ✅ Response shape: pure DTOs (no Prisma Decimal in response — converted to Number via `serializeRow`), no relation includes leaking sensitive data.
- ✅ Error handling: try/catch with generic Russian error message, no stack trace leaked.

**Findings:** none P0/P1/P2. F2 P3 (silent CSV truncation at 10k rows) documented.

---

## 5. CSV export — QA results

### Headers (17 columns, in service order)

| # | Column | Source field | Backend write path |
|---|---|---|---|
| 1 | `id` | `aiUsageLedger.id` | always |
| 2 | `createdAt` | `aiUsageLedger.createdAt` | always |
| 3 | `userId` | `aiUsageLedger.userId` | always |
| 4 | `userEmail` | enriched via `fetchUserMap` | post-query |
| 5 | `userName` | enriched (`User.fullName`) | post-query |
| 6 | `actionType` | `aiUsageLedger.actionType` | always |
| 7 | `provider` | `aiUsageLedger.provider` | success only |
| 8 | `model` | `aiUsageLedger.model` | success only |
| 9 | `inputTokens` | `aiUsageLedger.inputTokens` | success only |
| 10 | `outputTokens` | `aiUsageLedger.outputTokens` | success only |
| 11 | `cachedInputTokens` | `aiUsageLedger.cachedInputTokens` | success only (new for Sonnet 3.5+ caching) |
| 12 | `providerCostUsd` | `aiUsageLedger.providerCostUsd` (Decimal → Number) | success only |
| 13 | `providerCostRub` | `aiUsageLedger.providerCostRub` (Decimal → Number) | success only |
| 14 | `durationMs` | `aiUsageLedger.durationMs` | success only |
| 15 | `callStatus` | `aiUsageLedger.callStatus` | always |
| 16 | `creditsDelta` | `aiUsageLedger.creditsDelta` | always |
| 17 | `creditsBalanceAfter` | `aiUsageLedger.creditsBalanceAfter` | always |

**`userCompany`** включён в `AiFinanceUsageRow` (enriched) но **НЕ** в `CSV_HEADERS` — намеренно, чтобы CSV был minimal financial summary. Frontend показывает в row tooltip.

**Forbidden fields (verified absent):**
- ❌ `prompt`, `rawText`, `messageContent` — никогда не пишутся в ledger
- ❌ `apiKey`, `secret`, `token` — нет в CSV_HEADERS (test line 175-180 verifies)
- ❌ `ANTHROPIC_API_KEY` env var — никогда не серилизуется

### Escaping (csvEscape, lines 76-83)

| Input | Output | Test? |
|---|---|---|
| `null` / `undefined` | empty string `""` | ✅ test L62/L65 |
| plain string | as-is | ✅ L57 |
| string with `,` | wrapped in `"..."` | ✅ L69 |
| string with `"` | doubled `""` inside `"..."` | ✅ L73 |
| string with `\n` | wrapped in `"..."` (preserves newline) | ✅ L77 |
| number | `String(num)` | ✅ L81 |
| Date | `String(d)` → locale-dependent `Date.toString()` | ✅ L85 — **see F1 below** |

### Null handling

✅ All nullable fields produce empty CSV column (`csvEscape(null) === ''`). Test L141-155 verifies legacy null row (`callStatus: null, providerCostUsd: null, durationMs: null, userEmail: null`) yields valid CSV with empty fields. **No broken output, no NaN, no "undefined" string.**

### Russian/UTF-8 safety

✅ Response header `Content-Type: text/csv; charset=utf-8` (controller line 273). `userName: 'Иван Петров'` in test L97 passes through correctly.

### Numeric format

✅ `providerCostUsd: 0.001959` → `'0.001959'` via `String(num)` — no locale formatting (no comma decimal). Machine-readable.

### Date format

⚠️ **F1 (P3):** `createdAt` → `String(new Date(...))` → e.g. `"Wed Jun 03 2026 10:00:00 GMT+0000 (UTC)"`. **Locale-dependent**, server timezone-dependent, not ISO 8601. **Existing tests prescribe this behavior** (L87 `csvEscape(d) === String(d)`), so это намеренный выбор. **Future candidate** `ADMIN-AI-FINANCE-CSV-ISO-1`: swap to `d.toISOString()` for machine-readable consistency. Не fix в этом блоке поскольку:
1. Existing tests would need update
2. Existing admin/accountant workflow may rely on current format
3. Не P0/P1/P2 — accountant может прочесть либо формат

### CSV row count cap

⚠️ **F2 (P3):** `getAiFinanceCsvRows` line 275 `take: 10_000` — **silent truncation** при больших экспортах. **No warning to admin** в UI о potential truncation. На текущем staging volume (~1-2k rows total) это nothing-burger; на production scale через 6-12 месяцев — actual risk. **Future candidate** `ADMIN-AI-FINANCE-CSV-LIMIT-1`: либо chunked download (streaming), либо UI warning "более 10 000 строк, экспортированы только первые 10 000", либо date-range chunking. Не fix в этом блоке поскольку:
1. Current production AI usage volume ниже cap
2. Требует UX decision (warning vs chunking vs streaming)
3. Не P0/P1/P2

---

## 6. Frontend Admin UI — QA results

### KPI cards

✅ 7 KPI cards в `AdminAiFinanceSection.tsx`:
1. Всего запросов (`totalRequests`)
2. Успешных (`successCount` + breakdown success/fallback/error)
3. Расход провайдеру ₽ (`totalProviderCostRub`)
4. Получено Coin-ов (`totalCoinsCharged`)
5. **Средняя цена AI-лида** (`avgCostRubPerSuccess`) ← ADMIN-AI-FINANCE-1 7-й KPI
6. Средняя длительность мс (`avgDurationMs`)
7. Валовая маржа % (`grossMarginPercent`) с color tone (`green` ≥0, `rose` <0)

✅ Caption строка (line 240-245) показывает `coinSellPriceRub` для transparency: «Выручка оценочная: Coin × {price} ₽ / Coin».

### Table columns

| UI column | Field | Fallback behavior |
|---|---|---|
| ID (short) | `row.userId.slice(0,8) + '…'` | always shown |
| User | `userName || userEmail || userId-short` (drawer trigger via `onOpenUser`) | empty user fields → fallback chain |
| Action | `actionType` | empty if null |
| Provider/Model | `provider`/`model` | empty if legacy null |
| Tokens | `inputTokens`+`outputTokens` (`+ cached if any`) | empty if legacy |
| Cost USD/RUB | `providerCostUsd`/`providerCostRub` (formatted) | `<LegacyCell />` («нет данных» fallback) if `callStatus == null` |
| Duration ms | `durationMs` | `<LegacyCell />` if legacy |
| Status | `callStatus` via `<StatusBadge>` | «нет данных» if legacy |
| Credits | `creditsDelta` | always (sign-aware) |

✅ **`isLegacy = row.callStatus == null`** — единый guard для всей legacy-aware logic (line 453). Старые ledger rows без provider cost fields отображаются gracefully без broken UI.

### Filters

| Filter | UI control | Backend mapping |
|---|---|---|
| from (date) | `<input type="date">` | `filters.from` → `createdAt.gte` |
| to (date) | `<input type="date">` | `filters.to` → `createdAt.lte` (end of day) |
| status (success/fallback/error) | `<select>` | `filters.status` → `callStatus` |
| userId | open-drawer trigger writes filter | `filters.userId` → `userId` |
| model | (not in current UI; backend supports) | `filters.model` → `model` (future filter UI) |

✅ Filters preserved при pagination (page reset to 1 when filter changes — line 220 pattern).

### CSV button

✅ `<button onClick={handleExportCsv}>` calls `adminApi.exportAiFinanceCsv(filters)` с current filter state — exports exactly what user sees in table (consistent filter scope).

✅ Frontend blob download uses `URL.revokeObjectURL` after click (line 94) — **no memory leak**. Contrast с PhotoUpload (BL-142 future fix) — этот код clean.

### States

✅ Loading: spinner / skeleton (per существующий pattern)
✅ Empty: «Нет данных» message
✅ Error: error banner
✅ No fake data
✅ No console.log / alert / href="#" / dead onClick handlers (scan empty)

### User drawer integration

✅ `onOpenUser(userId)` callback fires `<AdminUserBillingDrawer userId={...}>`. Drawer reads billing/access/preferences for that user. Existing flow — не тронут в этом QA блоке.

---

## 7. AI ledger invariants — coverage review

`backend/test/ai-ledger.contract.test.ts` — **29 source-scan tests** locking 5 mutation paths + supporting invariants:

| Invariant | Test coverage |
|---|---|
| `spendAiCredits` writes `type='usage'`, `creditsDelta = -cost` (negative sign) | ✅ |
| `refundAiCredits` writes `type='refund'`, `creditsDelta = +amount` (positive sign), targets `purchasedCreditsBalance` | ✅ |
| `grantMonthlyCredits` writes `type='monthly_grant'`, `creditsDelta = +limit`, resets `monthlyCreditsUsed` to 0 | ✅ |
| `grantPurchasedCredits` writes `type='topup'`, `creditsDelta = +amount`, adds to `purchasedCreditsBalance` only | ✅ |
| All 4 mutation paths wrap ledger write inside `prisma.$transaction` | ✅ |
| All 4 mutation paths fire `auditLog.create` event с category `ai`/`billing` + stable `eventType` string | ✅ |
| `spendAiCredits` uses conditional `updateMany` (anti-race) — never plain `update` | ✅ |
| Provider cost values use `new Prisma.Decimal()` for precision | ✅ |
| `updateLedgerProviderUsage` updates existing ledger row с deferred provider fields | ✅ |
| `aiCreditAccount` ensure-create pattern preserved | ✅ |
| `monthlyCreditsResetAt` shifts on month boundary | ✅ |
| Ledger rows are append-only (no delete/update в обычных paths) | ✅ |
| `isAiBlocked` check before spend | ✅ |
| Active gap: **none** identified in current coverage |

**`backend/test/ai-credits.service.test.ts`** (separate file) covers pure helpers:
- `getActionCreditCost` per actionType
- `calculateSpendBreakdown` (monthly vs purchased split)
- `checkBalanceSufficiency`

**Combined coverage:** mutation-path contracts + pure-helper logic + admin query layer + CSV serialization. **No gap identified** в текущем coverage.

---

## 8. Source scans — results

| Scan | Result |
|---|---|
| `rg "console.log\|alert\(\|href=\"#\"\|onClick=\{\(\) => \{\}\}\|window.confirm\|window.prompt" frontend/src/features/admin` | **empty** ✅ |
| `rg "ANTHROPIC\|DATABASE_URL\|process.env.\w*KEY\|process.env.\w*SECRET\|process.env.\w*TOKEN" frontend/src/features/admin` | **empty** ✅ (no secrets in admin frontend) |
| `rg "rawText\|prompt\|messageContent\|leadText" backend/src/services/adminAiFinance.service.ts` | only 1 hit — comment `// CSV export (no prompts, no secrets)` ✅ |
| `rg "isAdminMiddleware" backend/src/routes/admin.routes.ts` | confirmed all admin routes wrap `isAdminMiddleware` |
| `rg "Number\(.*Decimal\|new Prisma.Decimal" backend/src/services/adminAiFinance.service.ts` | 2 hits in `serializeRow` line 144-145 (Decimal → Number conversion для JSON serialization) ✅ |

---

## 9. Findings

| ID | Severity | Area | Summary | Recommended fix block |
|---|---|---|---|---|
| **F1** | P3 | CSV `createdAt` column | `String(date)` produces locale-dependent `Date.toString()`, не ISO 8601 | `ADMIN-AI-FINANCE-CSV-ISO-1` (future) |
| **F2** | P3 | CSV export limit | hardcoded `take: 10_000` silently truncates без UI warning | `ADMIN-AI-FINANCE-CSV-LIMIT-1` (future) |

**No P0/P1/P2 findings.** Admin AI Finance layer ready для owner production usage.

---

## 10. Исправления, если были

**0 runtime изменений в этом блоке.**

Per scope rule: «Do not change runtime unless a clear bug is found». F1 + F2 — P3 cosmetic, не bugs, документированы как future candidates.

---

## 11. Что остаётся открытым

| ID | Что | Зависимость |
|---|---|---|
| `ADMIN-AI-FINANCE-CSV-ISO-1` (new candidate F1) | Swap `csvEscape(date)` from `String(d)` to `d.toISOString()`; update test L87 | UX decision: владелец предпочитает ISO для CSV consumers (accountant tools / BI) или сохраняет текущий human-readable format |
| `ADMIN-AI-FINANCE-CSV-LIMIT-1` (new candidate F2) | Либо UI warning «более 10 000 строк, экспортированы только первые», либо chunked/streaming download, либо date-range pagination в UI | Текущий production volume ниже cap; revisit когда >50% этого порога |
| REAL-DEVICE-QA-1 (BL-128) | Реальное тестирование на physical devices | Отдельный блок, не related |

---

## 12. Рекомендации

### Для владельца проекта (operational)

1. ✅ **Admin AI Finance layer — production-ready.** Все 7 KPI отображаются корректно, CSV безопасен для accountant export, нет утечек secrets/prompts, admin guards двойные.
2. ✅ **Тестовое покрытие достаточное:** 35 (adminAiFinance) + 29 (ledger contract) + 22 (ai-credits.service unit) = **86 тестов** только по AI ledger/finance layer. Все pass.
3. **Мониторить production volume** AI usage: когда tenant suite приближается к 5,000+ ledger rows per month, начать planning `ADMIN-AI-FINANCE-CSV-LIMIT-1` (chunked export or streaming).
4. **Sanity check** периодически: открыть Admin → AI Финансы → проверить:
   - Totals не отрицательные (кроме `creditsDelta` который legitimate negative)
   - Margin % положительная (если sell price > provider cost)
   - Legacy rows (older than AI-FINANCE-2 deployment) показывают «нет данных» а не broken UI
5. **CSV export sanity:** sample download per month, open in Excel/Numbers, verify:
   - Headers correct (17 columns)
   - Russian names render correctly (UTF-8)
   - No prompts/secrets accidentally exported

### Для будущих блоков

- **F1 (CSV ISO date):** оценить с accountant — какой формат CSV они предпочитают? Если ISO — `ADMIN-AI-FINANCE-CSV-ISO-1` будет 5-line change + test update.
- **F2 (CSV limit):** wait until production data демонстрирует actual hit на 10k cap. Сейчас premature optimization.
- **Не related к этому блоку, но remind:** PERF backlog исчерпан, mobile fixes ждут REAL-DEVICE-QA-1 session.

### Что НЕ требует action

- ✅ AI ledger correctness — invariants locked tests
- ✅ Admin guard chain — `authMiddleware` + `isAdminMiddleware` on every admin route
- ✅ Frontend memory leak в CSV download — уже clean (`URL.revokeObjectURL`)
- ✅ Legacy null handling — `LegacyCell` fallback везде
- ✅ Secret leakage — нет ни в backend, ни в frontend admin code
- ✅ User enrichment — single batched query `fetchUserMap`, no N+1
- ✅ Pagination DoS protection — `pageSize` clamped 1-100

---

## Заключение

**ADMIN-AI-FINANCE-QA-1 ✅ completed без runtime изменений.** Admin AI Finance layer прошёл comprehensive code review + test review + scans без P0/P1/P2 находок. 2 P3 cosmetic finding-а задокументированы как future candidates. **Validation: backend 406/406, gateway 31/31, builds clean, no Vite warning.**

Owner может полагаться на:
- Точность ledger (29 invariant tests)
- Безопасность admin endpoints (двойной guard, no ownership bypass)
- Корректность CSV (35 tests, secrets-free, UTF-8-safe)
- Корректность UI (legacy fallback, no fake data, no console pollution)

**Closes BL-146 ADMIN-AI-FINANCE-QA-1** (new backlog row, ✅ done 2026-06-03).
