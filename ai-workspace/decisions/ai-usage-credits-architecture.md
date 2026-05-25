# AI-ARCH-1: AI Usage, Credits, and Limits — Architecture

**Статус:** done — документ создан 2026-05-25  
**Тип:** architecture  
**Автор:** AI architecture session (AI-ARCH-1)  
**Применимость:** backend, frontend, Telegram bot, Telegram Mini App

---

## 1. Текущее состояние (что уже есть)

### 1.1 Что работает

| Компонент | Файл | Что делает |
|---|---|---|
| `ai-limits.service.ts` | `backend/src/services/` | checkAiLimit, logAiCall, shouldWarnLimit |
| `claude.service.ts` | `backend/src/services/` | parseLeadText, fallbackParse, Anthropic API call |
| `telegram.service.ts` | `backend/src/services/` | parseLeadTextFromTelegram, checkAiLimit вызов |
| `bot.js` | `telegram-bot/src/` | handleFreeTextLead, aiLeadStates, confirm → save |

### 1.2 Supabase-таблицы (существуют, вне Prisma-схемы)

| Таблица | Структура | Назначение |
|---|---|---|
| `subscriptions` | `user_id`, `plan` | Текущий план пользователя |
| `user_ai_usage` | `user_id`, `period`, `parsing_count`, `autoresponse_count`, `voice_minutes` | Счётчики использования по месяцам |
| `ai_call_logs` | `user_id`, `feature`, `model`, `tokens_used`, `duration_ms`, `success`, `error`, `created_at` | Лог каждого вызова AI |

### 1.3 Текущие планы и лимиты

```
Plan       parsing  autoresponse  voice_minutes
starter       0          0              0
pro         200          0             60
pro_ai      999        150            180
```

### 1.4 Текущие механизмы контроля

- **30-секундный rate limit**: одновременно один AI-вызов на пользователя
- **50 вызовов/день** — жёсткий дневной лимит
- **Месячные счётчики** — `increment_ai_usage` через Supabase RPC
- **Тип метрики**: счётчик звонков (не кредиты, не токены)

### 1.5 Что отсутствует

- ❌ Нет видимости для пользователя (баланс, остаток)
- ❌ Нет механизма покупки дополнительного AI-ресурса
- ❌ Нет разделения по типу AI-действия (парсинг ≠ рекомендация)
- ❌ Нет refund при ошибке провайдера
- ❌ Нет стоимостного учёта в рублях (только токены)
- ❌ Нет поддержки будущих AI-функций (рекомендации, матчинг, черновик)
- ❌ Нет `Subscription` модели в Prisma (subscription data только в Supabase)
- ❌ Нет защиты от двойного списания при параллельных запросах

---

## 2. Архитектурные решения (слой данных)

### 2.1 Две базы данных — чёткое разделение ответственности

```
Prisma / PostgreSQL             Supabase
─────────────────────           ──────────────────────
CRM-данные:                     Платформа / Биллинг:
- User                          - subscriptions
- Client                        - user_ai_usage  (→ заменить на ledger)
- Deal                          - ai_call_logs   (оставить)
- Property                      - ai_credit_accounts  (НОВОЕ)
- DealTask                      - ai_usage_ledger     (НОВОЕ)
- DealShowing                   - ai_credit_purchases (НОВОЕ)
- UserSettings                  - plan_entitlements   (НОВОЕ)
```

**Правило:** не смешивать слои. Biллинг/AI-лимиты — Supabase. CRM-данные — Prisma.  
**Причина:** Supabase RPC даёт атомарные операции инкремента; PostgreSQL row-level security для billing; отдельный бэкап-ритм.

### 2.2 Новые Supabase-таблицы (проектирование, не реализация)

```sql
-- Текущий AI-баланс пользователя (сводный счёт)
CREATE TABLE ai_credit_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         TEXT NOT NULL UNIQUE,   -- ссылка на Prisma User.id
  plan_credits    INT  NOT NULL DEFAULT 0, -- сбрасывается ежемесячно
  paid_credits    INT  NOT NULL DEFAULT 0, -- не сбрасывается, убывает
  plan_period     TEXT,                    -- "2026-05-01" — текущий расчётный месяц
  updated_at      TIMESTAMPTZ DEFAULT now()
);

-- Полный журнал операций с кредитами (двойная запись)
CREATE TABLE ai_usage_ledger (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        TEXT NOT NULL,
  entry_type     TEXT NOT NULL,  -- 'plan_grant' | 'paid_grant' | 'debit' | 'refund' | 'expire'
  credits        INT  NOT NULL,  -- положительное = зачисление, отрицательное = списание
  source         TEXT NOT NULL,  -- 'plan_reset' | 'top_up' | 'lead_parsing' | 'daily_summary' | ...
  model          TEXT,           -- 'claude-sonnet-4-6' | 'local-fallback' | null
  input_tokens   INT  DEFAULT 0,
  output_tokens  INT  DEFAULT 0,
  cost_usd       NUMERIC(10,6),  -- реальная стоимость API-вызова для администратора
  ref_id         TEXT,           -- dealId, clientId или другой контекст
  reservation_id UUID,           -- связь reserve → commit/refund
  created_at     TIMESTAMPTZ DEFAULT now()
);

-- Покупки кредитных пакетов
CREATE TABLE ai_credit_purchases (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      TEXT NOT NULL,
  package_code TEXT NOT NULL,  -- 'pack_50' | 'pack_200' | 'pack_500'
  credits      INT  NOT NULL,
  amount_rub   INT  NOT NULL,
  payment_id   TEXT,           -- YooKassa/ЮKassa payment reference
  status       TEXT DEFAULT 'pending',  -- pending | confirmed | refunded
  expires_at   TIMESTAMPTZ NOT NULL,    -- +6 месяцев от confirmed_at
  confirmed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT now()
);

-- Entitlements по плану (справочник, не запись пользователя)
CREATE TABLE plan_entitlements (
  plan           TEXT NOT NULL,
  monthly_credits INT NOT NULL,
  daily_cap      INT NOT NULL,
  rate_limit_sec INT NOT NULL,   -- минимум секунд между вызовами
  model_tier     TEXT NOT NULL,  -- 'economy' | 'standard' | 'premium'
  PRIMARY KEY (plan)
);

INSERT INTO plan_entitlements VALUES
  ('free',     0,   0,  30, 'economy'),
  ('pro',      100, 10, 10, 'standard'),
  ('business', 500, 50,  5, 'premium');
```

---

## 3. Продуктовая модель

### 3.1 Пользовательская терминология

| Внутри системы | Пользователю видно | Причина |
|---|---|---|
| LLM input tokens | никогда | Путает, слишком технично |
| LLM output tokens | никогда | То же |
| `credit` (1 единица = 1 действие) | **AI кредит** | Понятно, предсказуемо |
| `cost_usd` | никогда (только admin) | Не релевантно для пользователя |

**Правило:** пользователь видит только "AI кредиты". Токены — внутренняя метрика для контроля расходов администратором.

### 3.2 Тарифные планы

| Тариф | AI кредитов/мес | Дневной лимит | Rate limit | Модель | Цена |
|---|---|---|---|---|---|
| Free | 0 | 0 | — | fallback только | Бесплатно |
| Pro | 100 кредитов | 10/день | 10 сек | standard (sonnet) | ~990₽/мес |
| Business | 500 кредитов | 50/день | 5 сек | premium (sonnet) | ~2990₽/мес |

**Плановые кредиты:** сбрасываются в начале расчётного периода (дата старта подписки).  
**Купленные кредиты:** не сбрасываются, истекают через 6 месяцев с даты подтверждения покупки.  
**Порядок списания:** сначала плановые, потом купленные (по возрасту, FIFO).

### 3.3 Пакеты пополнения

| Код | Кредитов | Цена | Срок действия |
|---|---|---|---|
| `pack_50` | 50 кредитов | 199₽ | 6 месяцев |
| `pack_200` | 200 кредитов | 599₽ | 6 месяцев |
| `pack_500` | 500 кредитов | 1 199₽ | 6 месяцев |

Пополнение доступно на любом плане. На Free — только ручной ввод через admin (автопополнение — после реализации BILLING-1).

---

## 4. Стоимость AI-действий (кредиты)

| Действие | Код фичи | Кредитов | Модель | Комментарий |
|---|---|---|---|---|
| Парсинг лида | `lead_parsing` | 1 | sonnet | Основная фича |
| Ежедневный AI-дайджест | `daily_summary` | 2 | sonnet | /today + рекомендации |
| Предложение следующего действия | `next_action` | 1 | haiku | Быстро, точность не критична |
| Матчинг клиент ↔ объект | `object_matching` | 3 | sonnet | Сложный промпт, несколько объектов |
| Черновик сообщения | `message_draft` | 2 | sonnet | Учитывает историю сделки |
| Анализ воронки | `pipeline_analysis` | 5 | sonnet | Полный анализ всех сделок |
| AI-автоответ | `autoresponse` | 2 | haiku | Быстрый ответ клиенту |
| Local fallback | — | **0** | local-regex | Не тратит кредиты |

**Правило:** если API-вызов завершился успехом и результат передан пользователю — кредит списан.  
**Правило:** fallback (local-regex без Claude) — кредиты не тратятся.  
**Правило:** ошибка Claude API (500, timeout, invalid JSON) — refund.  
**Правило:** пользователь отменил действие до сохранения — refund. (Реализуется в будущем через reservation pattern.)

---

## 5. Backend: архитектура сервиса

### 5.1 `ai-credits.service.ts` (будущий файл)

```typescript
// Интерфейсы
interface CreditCheckResult {
  allowed: boolean
  planBalance: number
  paidBalance: number
  totalBalance: number
  plan: string
  reason?: 'no_balance' | 'daily_cap' | 'rate_limited'
}

interface ReservationResult {
  reservationId: string
  creditsReserved: number
  source: 'plan' | 'paid'
}

interface UsageSummary {
  plan: string
  planCreditsTotal: number
  planCreditsUsed: number
  planCreditsRemaining: number
  paidCreditsRemaining: number
  planPeriod: string          // "Май 2026"
  usageByFeature: Record<string, number>  // за текущий месяц
  recentLedger: LedgerEntry[]             // последние 10 записей
}

// Функции
export async function checkBalance(userId: string, feature: string): Promise<CreditCheckResult>
// → читает ai_credit_accounts + plan_entitlements
// → проверяет rate limit и дневной лимит через ai_call_logs
// → возвращает состояние без мутации

export async function reserveCredits(userId: string, feature: string): Promise<ReservationResult>
// → checkBalance; если allowed = false → выбросить InsufficientCreditsError
// → атомарный DECREMENT через Supabase RPC: plan_credits сначала, paid_credits если не хватает
// → INSERT ai_usage_ledger { type: 'debit', reservation_id, ... }
// → возвращает reservationId для последующего commit/refund

export async function commitUsage(
  reservationId: string,
  input: { model: string; inputTokens: number; outputTokens: number; costUsd: number; refId?: string }
): Promise<void>
// → UPDATE ai_usage_ledger SET model, tokens, cost_usd WHERE reservation_id
// → INSERT ai_call_logs (существующий механизм логирования)

export async function refundUsage(reservationId: string, reason: string): Promise<void>
// → читает запись из ledger по reservation_id
// → атомарный INCREMENT credits обратно через Supabase RPC
// → INSERT ai_usage_ledger { type: 'refund', credits: +N, ref_id: reason }

export async function getUsageSummary(userId: string): Promise<UsageSummary>
// → ai_credit_accounts + plan_entitlements JOIN + ledger GROUP BY feature

export async function grantPlanCredits(userId: string, plan: string): Promise<void>
// → вызывается при старте подписки или ежемесячном renewal
// → SET plan_credits = entitlement.monthly_credits, plan_period = current_month
// → INSERT ledger { type: 'plan_grant' }

export async function confirmCreditPurchase(purchaseId: string): Promise<void>
// → UPDATE ai_credit_purchases SET status = 'confirmed', confirmed_at = now(), expires_at = now() + 6 months
// → INCREMENT ai_credit_accounts.paid_credits
// → INSERT ledger { type: 'paid_grant' }
```

### 5.2 Типичный паттерн вызова AI

```typescript
// В любом сервисе, использующем Claude:

export async function someAiFeature(userId: string, input: ...) {
  // 1. Резервируем кредит до вызова API
  const reservation = await reserveCredits(userId, 'lead_parsing')

  const started = Date.now()
  try {
    // 2. Вызов Claude API
    const result = await callClaudeApi(input)

    // 3. Фиксируем использование с реальными метриками
    await commitUsage(reservation.reservationId, {
      model: PARSING_MODEL,
      inputTokens: result.usage.input_tokens,
      outputTokens: result.usage.output_tokens,
      costUsd: calcCost(result.usage),
    })

    return { data: result.data, aiUsed: true }
  } catch (err) {
    // 4. Возврат кредита при ошибке провайдера
    await refundUsage(reservation.reservationId, 'claude_api_error')
    // 5. Graceful degradation — fallback без Claude
    return { data: fallback(input), aiUsed: false }
  }
}
```

### 5.3 Атомарность через Supabase RPC

Чтобы избежать двойного списания при параллельных запросах, все операции с балансом — через RPC:

```sql
-- Supabase RPC: атомарное списание
CREATE OR REPLACE FUNCTION reserve_ai_credits(
  p_user_id TEXT,
  p_credits INT,
  p_feature TEXT,
  p_reservation_id UUID
) RETURNS JSONB AS $$
DECLARE
  v_plan_bal INT;
  v_paid_bal INT;
  v_from_plan INT;
  v_from_paid INT;
BEGIN
  -- Блокируем строку для UPDATE
  SELECT plan_credits, paid_credits INTO v_plan_bal, v_paid_bal
  FROM ai_credit_accounts WHERE user_id = p_user_id FOR UPDATE;

  IF (v_plan_bal + v_paid_bal) < p_credits THEN
    RETURN '{"ok": false, "reason": "insufficient"}'::JSONB;
  END IF;

  -- Списываем из плановых первыми
  v_from_plan := LEAST(v_plan_bal, p_credits);
  v_from_paid := p_credits - v_from_plan;

  UPDATE ai_credit_accounts
  SET plan_credits = plan_credits - v_from_plan,
      paid_credits = paid_credits - v_from_paid,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- Лог
  INSERT INTO ai_usage_ledger (user_id, entry_type, credits, source, reservation_id)
  VALUES (p_user_id, 'debit', -p_credits, p_feature, p_reservation_id);

  RETURN json_build_object('ok', true, 'from_plan', v_from_plan, 'from_paid', v_from_paid)::JSONB;
END;
$$ LANGUAGE plpgsql;
```

---

## 6. Правила списания

| Ситуация | Действие |
|---|---|
| Claude API ответил, результат показан пользователю | Списать кредит (`commit`) |
| Claude API ошибка (5xx, timeout) | Refund кредит |
| Claude вернул невалидный JSON → fallback | Refund кредит (пользователь получил деградированный результат) |
| ANTHROPIC_API_KEY отсутствует → local fallback | Кредит не тратится вообще |
| Пользователь нажал "Изменить" до сохранения лида | Refund кредит |
| Пользователь нажал "Сохранить" → успех | Кредит уже committed |
| Rate limit (30 сек между вызовами) | Отказ без резервирования |
| Дневной лимит исчерпан | Отказ без резервирования |
| Месячный баланс = 0 | Отказ без резервирования; предложить пополнить |
| Параллельные запросы (два вкладки) | RPC атомарен — только один пройдёт |

---

## 7. Маршрутизация моделей

| Тариф | Скорость/Точность | Модель | Комментарий |
|---|---|---|---|
| Free | — | `local-fallback` | Только regex |
| Pro | standard | `claude-sonnet-4-6` | Единая модель для простоты |
| Business | premium | `claude-sonnet-4-6` | То же, но выше лимиты |

**Правило на сейчас:** один тип модели для всех платных планов — `claude-sonnet-4-6`.  
**В будущем (AI-FEATURES-2+):** haiku для быстрых next_action, sonnet для анализа воронки.  
**Правило:** модель определяется в `plan_entitlements.model_tier`, не в коде бизнес-логики.

---

## 8. Видимость для пользователя (UX)

### 8.1 CRM — header/chip

```
[⚡ 87 AI кредитов]   ← кликабельный, открывает /app/settings/billing
```
- Показывает суммарный баланс (план + купленные)
- При < 20% — жёлтый индикатор
- При 0 — красный + CTA "Пополнить"

### 8.2 /app/settings/billing (или /app/billing)

```
──── Ваш план ────────────────────────────────
Pro · 990₽/мес
Следующее списание: 15 июня 2026

──── AI кредиты ────────────────────────────
По плану:       72 / 100  (обнулятся 15 июня)
Куплено:        50        (истекут 14 ноября 2026)
──────────────────────────────────────────
Итого:         122 кредита

──── Использование за май ─────────────────
Парсинг лидов:      18 × 1 кр = 18 кр
Ежедневный AI:       5 × 2 кр = 10 кр
──────────────────────────────────────────
Итого:              28 кредитов

──── Пополнить ────────────────────────────
[50 кр · 199₽]  [200 кр · 599₽]  [500 кр · 1 199₽]
```

### 8.3 Telegram /stats — добавить строку

```
<b>Статистика за май:</b>

🏠 Новых сделок: 8
✅ Закрытых: 2
👤 Новых клиентов: 14

⚡ AI кредитов: 72 / 100
```

### 8.4 Telegram Mini App — dashboard chip

```
[⚡ 72 AI]    ← маленький chip в TgDashboardPage рядом с KPI
```

### 8.5 Telegram — исчерпание баланса

```
⚠️ AI кредиты исчерпаны

Месячный лимит по плану Pro использован.
Пополните баланс или дождитесь следующего месяца.

[⚡ Пополнить в Comisio]
```

---

## 9. Контроль затрат и безопасность

### 9.1 Ограничения

| Параметр | Значение | Уровень |
|---|---|---|
| Rate limit (между вызовами) | 10 сек (Pro), 5 сек (Business) | Per-user |
| Дневной лимит | 10 (Pro), 50 (Business) | Per-user |
| Месячный лимит | 100 (Pro), 500 (Business) | Per-user |
| Абсолютный daily hard cap | 50 звонков | Любой план (существует) |
| max_tokens в запросе | 300 (парсинг), 500 (рекомендации) | Per-feature |

### 9.2 Логирование для администратора

В `ai_usage_ledger.cost_usd` фиксируется реальная стоимость каждого вызова на основе:
```
claude-sonnet-4-6 input:  $3.00 / 1M tokens
claude-sonnet-4-6 output: $15.00 / 1M tokens
```

В admin-панели: сводка расходов по пользователям, по фичам, по периодам.

### 9.3 cache_control (уже реализовано)

System prompt с `cache_control: { type: 'ephemeral' }` + `anthropic-beta: prompt-caching-2024-07-31` уже отправляется. Это снижает стоимость повторных вызовов с одним system prompt на ~90% input tokens.

---

## 10. Фазы реализации

| Код | Задача | Тип | Приоритет | Зависимости |
|---|---|---|---|---|
| **AI-ARCH-1** | Этот документ — архитектура AI credits | architecture | P0 | — |
| **AI-PARSE-1** | BL-018a+b: Lead parsing hardening | implementation | P1 | AI-ARCH-1 |
| **AI-LIMITS-1** | Новая модель учёта: ledger + ai_credit_accounts в Supabase | implementation | P1 | AI-ARCH-1 |
| **AI-LIMITS-2** | Видимость баланса: CRM header chip + /stats + Mini App | implementation | P1 | AI-LIMITS-1 |
| **AI-ACTIONS-1** | /today AI-рекомендации (stuck deals, next action) | implementation | P2 | AI-PARSE-1 |
| **BILLING-1** | Credit top-up: пакеты + YooKassa webhook + страница | implementation | P2 | AI-LIMITS-1 |
| **AI-FEATURES-1** | Next action suggestion в карточке сделки | implementation | P2 | AI-LIMITS-1 |
| **AI-FEATURES-2** | Object/client matching | implementation | P3 | AI-FEATURES-1 |
| **AI-FEATURES-3** | Message draft generation | implementation | P3 | AI-FEATURES-1 |

**Рекомендуемый порядок первых шагов:**
1. `AI-PARSE-1` — quickwin, только меняет 2 файла, видимый результат
2. `AI-LIMITS-1` — создаёт фундамент для всего остального
3. `AI-LIMITS-2` — видимость для пользователя, повышает доверие к продукту

---

## 11. Риски и открытые вопросы

| Риск | Вероятность | Митигация |
|---|---|---|
| Двойное списание (parallel requests) | Средняя | Суpabase RPC с `FOR UPDATE` — атомарно |
| Overcharging: crash между reserve и commit | Низкая | Reservation timeout: auto-refund после 60 сек |
| Stale balance в UI | Средняя | Invalidate кэш после каждой операции; refetch на mount |
| Пользователь запутается "кредиты vs токены" | Высокая | Никогда не показывать токены в UI |
| Купленные кредиты истекают незаметно | Средняя | Email за 30 дней до expiry; показывать в UI |
| Стоимость Sonnet растёт | Низкая | Абстракция модели через `plan_entitlements.model_tier` |
| Месячный reset ≠ дата подписки | Средняя | `plan_period` хранится в аккаунте, не вычисляется |
| Злоупотребление: многократные вызовы без сохранения | Средняя | Rate limit 10 сек; refund только при provider error, не при отмене пользователем |
| Нет Prisma-модели для subscriptions | Высокая | Принято решение: subscription/billing в Supabase, CRM в Prisma |

### Открытые вопросы

1. **Что происходит с купленными кредитами при даунгрейде плана?** — Предложение: остаются, не сбрасываются.
2. **Нужен ли trial для Free плана?** — Предложение: 5 кредитов при регистрации (bonus grant).
3. **Как обрабатывать team members?** — Предложение: credits принадлежат owner-аккаунту; все team members расходуют из одного пула.
4. **Как нумеровать AI-версии функций в changelog?** — Предложение: не нумеровать для пользователей; только в internal logs.

---

## 12. Что делать СЕЙЧАС (до реализации AI-LIMITS-1)

Пока `ai_credit_accounts` и `ai_usage_ledger` не созданы, работает текущая система:
- `user_ai_usage` (Supabase) — счётчики по плану
- `ai_call_logs` (Supabase) — лог вызовов
- `checkAiLimit` в `ai-limits.service.ts` — функция остаётся

**Не ломать** текущую систему при реализации AI-PARSE-1. AI-PARSE-1 работает поверх существующего `checkAiLimit`.

**При реализации AI-LIMITS-1:** мигрировать `checkAiLimit` → `checkBalance`/`reserveCredits` поэтапно, сохраняя backward compatibility через 2-недельный период.

---

## Связанные документы

- [product-vision-comisio.md](product-vision-comisio.md) — AI-first CRM vision
- [architecture-decisions.md](architecture-decisions.md) — ADR log (ADR-001..ADR-011)
- [backlog.md](../tasks-drafts/backlog.md) — BL-018, BL-013
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — порядок выполнения
