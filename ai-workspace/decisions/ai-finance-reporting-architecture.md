# AI Finance Reporting — Architecture Decision

**Документ:** AI-FINANCE-1  
**Статус:** ✅ architecture complete — 2026-05-27  
**Тип:** architecture-only (runtime code не меняется на этом этапе)  
**Связанные BL:** BL-057 (это) → BL-058 → BL-059 → BL-060 → BL-061 → BL-062

---

## 1. Цель

Дать администратору полную картину:
- **Сколько платим** провайдеру (Anthropic) за AI-вызовы
- **Сколько «зарабатываем»** в виде монет, потраченных пользователями
- **Валовая маржа** по периоду, модели, action type, фиче
- **CSV-экспорт** для бухгалтерии / внешней аналитики

Scope = только AI-вызовы через `claude.service.ts` (lead_parsing). Другие типы добавляются через тот же механизм при появлении.

---

## 2. Текущее состояние (gap-анализ)

### `AiUsageLedger` (Prisma)

| Поле | Тип | Заполняется сейчас? | Нужно для финансов |
|---|---|---|---|
| `id` | String | ✅ | ✅ |
| `userId` | String | ✅ | ✅ |
| `actionType` | String | ✅ | ✅ |
| `feature` | String | ✅ | ✅ |
| `model` | String | ✅ | ✅ |
| `provider` | String | ✅ | ✅ |
| `tokensUsed` | Int | ✅ | ✅ |
| `inputTokens` | Int | ✅ | ✅ |
| `outputTokens` | Int | ✅ | ✅ |
| `cachedInputTokens` | Int | ✅ | ✅ |
| `creditsSpent` | Int | ✅ | ✅ (revenue base) |
| `providerCostUsd` | Decimal? | ❌ NULL | ❌ не заполняем, вычисляем при агрегации |
| `providerCostRub` | Decimal? | ❌ NULL | ❌ не заполняем, вычисляем при агрегации |
| `success` | Boolean | ✅ | ✅ |
| `error` | String? | ✅ | ✅ |
| `createdAt` | DateTime | ✅ | ✅ |
| `durationMs` | Int? | ❌ **отсутствует** | ✅ нужен |
| `callStatus` | String? | ❌ **отсутствует** | ✅ нужен |

### Вывод

- `providerCostUsd` и `providerCostRub` существуют в схеме, но **никогда не заполняются** (`logAiCall` не вычисляет стоимость).
- Стоимость будет **вычисляться on-the-fly** при агрегации из токенов + статического прайс-листа. Запись в ledger не нужна — устаревает при смене цен.
- Нужна **аддитивная миграция** для двух недостающих полей (`durationMs`, `callStatus`).

---

## 3. Единственный источник данных

**`AiUsageLedger`** — primary data source. Суммирование и агрегация происходят в сервисе без промежуточных таблиц.

Причины:
- Уже содержит всё необходимое кроме двух полей
- Immutable ledger — надёжная база для финансовых отчётов
- Нет смысла дублировать данные в отдельную reporting table на текущем масштабе

### Аддитивная миграция (AI-FINANCE-2)

```sql
ALTER TABLE "AiUsageLedger"
  ADD COLUMN "durationMs"  INTEGER,
  ADD COLUMN "callStatus"  VARCHAR(32) DEFAULT 'success';
```

Существующие строки получат `durationMs = NULL`, `callStatus = NULL` (запросы трактуют NULL как `'success'`).

Источники значений:
- `durationMs` — `Date.now() - started` в `parseLeadText` → `logAiCall`
- `callStatus` — `'success'` | `'fallback'` | `'error'`

---

## 4. Статический прайс-лист провайдера (AI-FINANCE-3)

Файл: `backend/src/services/aiProviderCost.service.ts`

```
Provider: Anthropic (актуально 2026-05)

claude-opus-4-7:
  inputPricePerMTok:  15.00 USD
  outputPricePerMTok: 75.00 USD

claude-sonnet-4-6:
  inputPricePerMTok:  3.00 USD
  outputPricePerMTok: 15.00 USD

claude-haiku-4-5-20251001:
  inputPricePerMTok:  0.80 USD
  outputPricePerMTok: 4.00 USD

Неизвестная модель → fallback на sonnet-4-6 цены + флаг `estimatedPrice: true`
```

**Cached input tokens:** Anthropic billing — cached tokens ≈10% от обычной цены input.  
v1: cached tokens считаются как обычные input (консервативно, погрешность ≤ 5% для типичного mix).  
v2 (AI-FINANCE-3): отдельный коэффициент `cachedInputPriceMultiplier: 0.1`.

**Env vars:**
```
EXCHANGE_RATE_USD_TO_RUB=90          # курс, дефолт 90
COIN_INTERNAL_PRICE_RUB=5.0          # 1 монета = N рублей «выручки», дефолт 5.0
```

Обоснование `COIN_INTERNAL_PRICE_RUB=5.0`:
- Pro план: 1290₽ / 250 кр = 5.16 RUB/кр
- Business план: 3990₽ / 1000 кр = 3.99 RUB/кр
- Top-up pack_100: 490₽ / 100 кр = 4.90 RUB/кр
- Среднее ≈ 5.0; дефолт консервативный (чуть занижает выручку)

---

## 5. Финансовые метрики (15+)

### Агрегированные (за период)

| Метрика | Формула | Единица |
|---|---|---|
| `totalCalls` | COUNT(*) | шт |
| `successCalls` | COUNT WHERE success=true AND callStatus!='fallback' | шт |
| `fallbackCalls` | COUNT WHERE callStatus='fallback' OR model='local-fallback' | шт |
| `errorCalls` | COUNT WHERE success=false AND callStatus='error' | шт |
| `fallbackRate` | fallbackCalls / totalCalls | % |
| `successRate` | successCalls / totalCalls | % |
| `totalInputTokens` | SUM(inputTokens) | токены |
| `totalOutputTokens` | SUM(outputTokens) | токены |
| `totalCachedTokens` | SUM(cachedInputTokens) | токены |
| `cacheHitRate` | SUM(cachedInputTokens) / SUM(inputTokens) | % |
| `avgDurationMs` | AVG(durationMs) WHERE durationMs IS NOT NULL | мс |
| `providerCostUsd` | Σ (inputTok × inputPrice + outputTok × outputPrice) / 1_000_000 | USD |
| `providerCostRub` | providerCostUsd × exchangeRate | RUB |
| `revenueEquivalentRub` | SUM(creditsSpent) × coinInternalPrice | RUB |
| `grossMarginRub` | revenueEquivalentRub − providerCostRub | RUB |
| `grossMarginPct` | grossMarginRub / revenueEquivalentRub × 100 | % |
| `avgCostPerCallRub` | providerCostRub / successCalls | RUB |
| `avgRevenuePerCallRub` | revenueEquivalentRub / successCalls | RUB |
| `avgCreditsPerCall` | SUM(creditsSpent) / totalCalls | кр |

### Разбивки

| Разбивка | Ключ группировки |
|---|---|
| По дням | `DATE(createdAt)` |
| По модели | `model` |
| По actionType | `actionType` |
| По фиче | `feature` |
| По плану | через join `AiCreditAccount.plan` по userId |

---

## 6. Admin Dashboard — дизайн секции (AI-FINANCE-5)

### Структура

- Новая вкладка `'ai_finance'` в `AdminPage.tsx` (тип `Section`)
- URL: `/admin` → клик "AI Финансы" → `?tab=ai_finance`
- Фильтр периода: кнопки `7д` / `30д` / `90д` / custom date range (DatePicker)

### KPI Cards (4 штуки, верхний ряд)

```
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│  Расходы (RUB)   │ │  Выручка (RUB)   │ │  Маржа           │ │  Фолбэк-рейт     │
│  1 234.56 ₽      │ │  8 750.00 ₽      │ │  85.9 %          │ │  12.3 %          │
│  провайдер, мес  │ │  монеты × цена   │ │  gross           │ │  без AI          │
└──────────────────┘ └──────────────────┘ └──────────────────┘ └──────────────────┘
```

### Table 1 — Daily Cost Breakdown

Колонки: `Дата` | `Вызовы` | `Фолбэк` | `Токены` | `Расходы USD` | `Расходы RUB` | `Выручка RUB` | `Маржа %`

### Table 2 — По модели

Колонки: `Модель` | `Вызовы` | `Input tokens` | `Output tokens` | `Cached tokens` | `Расходы USD` | `Расходы RUB`

### Table 3 — По action type

Колонки: `Action type` | `Вызовы` | `% успех` | `Avg токены` | `Avg расход RUB` | `Итого расход RUB` | `Итого выручка RUB`

### Table 4 — По фиче

Колонки: `Feature` | `Вызовы` | `Токены` | `Расходы RUB` | `Выручка RUB` | `Маржа %`

### Примечание

Курс и внутренняя цена монеты отображаются в заголовке секции:
`Курс: 90 RUB/USD · Монета: 5.00 RUB`  
Настройка через env vars, не через UI (UI для rate config — AI-FINANCE-6+ или отдельная задача).

---

## 7. CSV Экспорт (AI-FINANCE-6)

**Endpoint:** `GET /api/admin/ai/finance/export`

**Query params:**
```
?from=YYYY-MM-DD        required
&to=YYYY-MM-DD          required
&format=csv             optional, default csv
&groupBy=none           optional: none|day|model|actionType|feature
```

**CSV-колонки (raw / groupBy=none):**

```
createdAt, userId, feature, model, provider, actionType,
callStatus, success, inputTokens, outputTokens, cachedInputTokens,
tokensUsed, durationMs, creditsSpent,
costUsd, costRub, revenueRub, marginRub
```

Где `costUsd`, `costRub`, `revenueRub`, `marginRub` — computed fields (не хранятся в БД).

**Auth:** Admin JWT только. Endpoint под `requireAdmin` middleware.

**Content-Type:** `text/csv; charset=utf-8`  
**Content-Disposition:** `attachment; filename="ai-finance-2026-05.csv"`

---

## 8. Планировщик тестов (AI-FINANCE-4)

| Тип | Что тестируем |
|---|---|
| Unit | `computeProviderCost(model, inputTok, outputTok)` — корректный USD для каждой модели |
| Unit | `computeProviderCost` — неизвестная модель → fallback + estimatedPrice flag |
| Unit | Агрегация: `aggregateFinanceReport(rows, opts)` — суммы, маржа, fallback rate |
| Unit | Агрегация: период без строк → нулевые значения, не NaN, не деление на 0 |
| Unit | `buildCsvRow()` — форматирование, спецсимволы, None → 0 |
| Integration | `GET /api/admin/ai/finance/export` — 401 без admin token |
| Integration | `GET /api/admin/ai/finance/export` — 400 без from/to |
| Integration | `GET /api/admin/ai/finance/export` — 200 с корректным CSV header |
| Source-scan | `logAiCall` передаёт `durationMs` и `callStatus` |

---

## 9. Риски и открытые вопросы

| Риск | Оценка | Митигация |
|---|---|---|
| Anthropic меняет цены | Средний | Прайс-лист в одном файле, обновляется вручную; admin видит `estimatedPrice` флаг |
| Курс USD/RUB волатилен | Средний | `EXCHANGE_RATE_USD_TO_RUB` env; обновляется оператором |
| `durationMs` NULL на старых строках | Низкий | Запросы AVG исключают NULL; UI показывает "н/д" для старых строк |
| Большой объём строк (> 1M) | Низкий на старте | Prisma raw-запрос с GROUP BY, индекс `createdAt`; pagination в таблицах |
| Coin internal price не соответствует реальному | Средний | Env var; документировать что это «условная выручка», не реальная |

**Открытые вопросы:**
- Нужен ли realtime dashboard или batch (hourly/daily) — решить в AI-FINANCE-4
- Cached token discount (10%) — включить в AI-FINANCE-3 v2 или отдельная задача?
- Нужна ли per-user cost breakdown для admin user detail page?

---

## 10. Реализационный roadmap

| BL | Код | Что | Зависит от | Приоритет |
|---|---|---|---|---|
| BL-057 | AI-FINANCE-1 | **Этот документ** (архитектура) | — | P1 |
| BL-058 | AI-FINANCE-2 | Аддитивная миграция `durationMs + callStatus` в AiUsageLedger; обновить `logAiCall` | AI-FINANCE-1 ✅ | P1 |
| BL-059 | AI-FINANCE-3 | `aiProviderCost.service.ts` — статический прайс-лист + `computeProviderCost()` | AI-FINANCE-2 | P1 |
| BL-060 | AI-FINANCE-4 | `aiFinanceReport.service.ts` — агрегация + Admin endpoints | AI-FINANCE-3 | P1 |
| BL-061 | AI-FINANCE-5 | Admin UI: «AI Финансы» вкладка (KPI + 4 таблицы) | AI-FINANCE-4 | P2 |
| BL-062 | AI-FINANCE-6 | CSV export endpoint | AI-FINANCE-4 | P2 |

**Зависимости:** MODEL-ROUTER-1 ✅ → AI-FINANCE-1 ✅ → AI-FINANCE-2 → AI-FINANCE-3 → AI-FINANCE-4 → AI-FINANCE-5 / AI-FINANCE-6

---

## 11. Связанные документы

- `pricing-ai-credits-architecture.md` — тарифы, цены монет, маржинальная математика
- `ai-usage-credits-architecture.md` — AiUsageLedger, ai-credits.service.ts
- `ai-admin-control-center-architecture.md` — ADMIN-AI-2 (AI admin dashboard)
- `aiModelRouter.service.ts` — resolveModel, configSource, model per plan
