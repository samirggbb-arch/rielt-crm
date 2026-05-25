# ADMIN-AI-1: AI Admin Control Center — Architecture

**Статус:** done — документ создан 2026-05-25  
**Тип:** architecture  
**Применимость:** backend admin API, frontend AdminPage.tsx, Supabase  
**Зависимости:** AI-ARCH-1 (credits architecture), AI-LIMITS-1 (ledger)

---

## 1. Контекст и цели

### 1.1 Что уже есть

| Компонент | Файл | Состояние |
|---|---|---|
| Admin panel UI | `frontend/src/features/admin/AdminPage.tsx` | Работает: overview, tenants, users, access, billing (заглушка), support (заглушка) |
| Admin service | `backend/src/services/admin.service.ts` | `checkAdminAccess`, `getAdminOverview` — реальные данные |
| Admin routes | `backend/src/routes/admin.routes.ts` | `GET /admin/overview`, `GET /admin/access`, `POST/DELETE /admin/access` |
| Admin roles | `admin.service.ts` types | `superadmin`, `admin`, `support`, `finance` — определены, не в БД |
| AI limits | `ai-limits.service.ts` | `checkAiLimit`, `logAiCall`, `shouldWarnLimit` — работает |
| AI credits | `ai-usage-credits-architecture.md` | Спроектировано, не реализовано |
| AI call logs | `ai_call_logs` (Supabase) | Пишется сейчас |
| Billing admin | AdminPage.tsx section | Заглушка — "пока нет таблицы payments/subscriptions" |

### 1.2 Что требуется владельцу/CEO

Владелец продукта должен видеть и контролировать AI-слой без изменения кода:

- Сколько AI-кредитов потребляет каждый пользователь
- Во сколько реально обходится каждый AI-вызов (провайдерская стоимость)
- Какова AI gross margin (выручка с AI-пакетов минус себестоимость API)
- Кто злоупотребляет (много вызовов, высокий failrate, попытки обхода)
- Управлять кредитами пользователей (зачислить, списать, заблокировать)
- Изменять стоимость AI-действий без деплоя
- Переключать модели без деплоя
- Отключать дорогие AI-функции (kill switch) немедленно
- Видеть аудит всех ручных изменений

---

## 2. Структура Admin AI Control Center

### 2.1 Новый раздел в AdminPage.tsx

Добавляется секция `'ai'` в существующий сайдбар AdminPage:

```
Платформа
  ├─ Обзор
  ├─ Тенанты / Агентства
  ├─ Пользователи
  ├─ Доступ к панели
  └─ Биллинг

AI Control                     ← новая группа
  ├─ AI Обзор                  /admin/ai
  ├─ Использование по юзерам   /admin/ai/users
  ├─ Ledger транзакций         /admin/ai/ledger
  ├─ Типы действий / Стоимость /admin/ai/actions
  ├─ Маршрутизация моделей     /admin/ai/models
  ├─ Мониторинг провайдеров    /admin/ai/providers
  ├─ Риск / Злоупотребления    /admin/ai/abuse
  ├─ Ручные корректировки      /admin/ai/adjustments
  └─ Kill Switches             /admin/ai/switches

Поддержка
  └─ Тикеты поддержки
```

### 2.2 Секция 1 — AI Обзор (dashboard)

**Назначение:** главный экран с ключевыми метриками за выбранный период.

**KPI-карточки:**

| KPI | Данные | Источник |
|---|---|---|
| AI вызовы за период | count | `ai_call_logs` |
| AI кредиты списаны | sum credits | `ai_usage_ledger` |
| Себестоимость AI (USD / ₽) | sum cost_usd | `ai_usage_ledger` |
| AI выручка (кредиты × цена) | calculated | `ai_credit_purchases` |
| AI Gross Margin % | (revenue - cogs) / revenue | calculated |
| Fallback rate % | calls where aiUsed=false / total | `ai_call_logs` |
| Уникальных AI-юзеров | distinct user_id | `ai_call_logs` |
| Топ-1 дорогой action type | max avg cost_usd | `ai_usage_ledger` |

**Предупреждения (warning badges):**

```
🔴 AI Margin < 70%    → немедленная проверка pricing
🟡 AI Margin 70–80%   → требует внимания
🟡 Fallback rate > 30% → много ошибок провайдера
🔴 Provider error rate > 10% → нестабильность API
🔴 Kill switch активен → напоминание что отключено
🔴 Пользователь с > 50 вызовов/день → риск злоупотребления
```

**Фильтры:** дата (сегодня, 7д, 30д, произвольный диапазон), план пользователя, action type.

**Графики:**
- AI вызовы/день (линейный, тренд)
- Себестоимость vs выручка (stacked bar по дням)
- Топ-5 action types по стоимости (pie)
- Топ-10 юзеров по расходу кредитов (horizontal bar)

---

### 2.3 Секция 2 — Использование по юзерам

**Назначение:** таблица всех пользователей с AI-метриками за период.

**Поля:**

| Колонка | Значение |
|---|---|
| Пользователь | email + fullName |
| Тариф | Free / Pro / Business |
| Вызовов за период | count из `ai_call_logs` |
| Кредитов списано | sum credits из ledger |
| Кредитов куплено | sum из `ai_credit_purchases` |
| Баланс сейчас | plan_credits + paid_credits |
| Себестоимость (USD) | sum cost_usd из ledger |
| Средняя стоимость/вызов | cost_usd / calls |
| Fallback rate | calls without AI / total |
| Последний вызов | max created_at из `ai_call_logs` |
| Статус | OK / At risk / Blocked |

**Фильтры:** дата, тариф, action type, статус.

**Действия из строки:**
- `[Просмотр ledger]` → переход в Секцию 3 с фильтром по userId
- `[Корректировка]` → открыть форму Секции 8
- `[Заблокировать AI]` → быстрое действие с обязательным reason
- `[Сбросить лимит]` → обнулить счётчик `user_ai_usage` за текущий период

**Risk indicators (автоматически):**
- 🔴 > 50 вызовов/день — возможное злоупотребление
- 🟡 Fallback rate > 50% — много ошибок или плохое качество ввода
- 🔴 `ai_blocked = true` — заблокирован вручную
- 🟡 Баланс < 10% от месячного лимита — скоро закончится

---

### 2.4 Секция 3 — Ledger транзакций

**Назначение:** полная история операций с AI-кредитами (неизменяемый лог).

**Поля:**

| Колонка | Значение |
|---|---|
| Время | created_at |
| Пользователь | user_id → email |
| Тип | plan_grant / paid_grant / debit / refund / expire / manual_grant / manual_revoke |
| Действие | source (lead_parsing, voice_lead_parse, ...) |
| Кредиты | credits (+ зачисление, − списание) |
| Модель | claude-sonnet-4-6 / local-fallback / null |
| Токены | input_tokens + output_tokens |
| Стоимость | cost_usd |
| Причина | reason (для manual_grant / manual_revoke) |
| Admin | admin_user_id (для ручных операций) |
| Ref | ref_id (dealId / clientId) |

**Фильтры:** userId, дата, тип операции, action type, модель, admin.

**Действия:** только просмотр — ledger неизменяем. Исправления только через reversal-записи (refund / manual_grant).

**Safety:** нет кнопки DELETE. Нет кнопки EDIT. Только INSERT через сервис с аудит-логом.

---

### 2.5 Секция 4 — Типы действий / Стоимость кредитов

**Назначение:** управление стоимостью каждого AI-действия без деплоя.

**Поля в таблице:**

| Колонка | Значение |
|---|---|
| Action Type | `text_lead_parse`, `screenshot_lead_parse`, `voice_lead_parse`, ... |
| Кредитов (текущее) | из `ai_action_configs` |
| Модель | текущая модель для этого типа |
| Статус | enabled / disabled |
| Вызовов за 30д | count из `ai_call_logs` |
| Средняя стоимость USD | avg cost_usd за 30д |
| Margin % | (credits × credit_price_rub − cost_usd × usd_rate) / revenue |
| Изменено | admin_user_id + timestamp |

**Действия:**

| Действие | Доступ | Подтверждение |
|---|---|---|
| Изменить кол-во кредитов | owner | Диалог + reason обязателен |
| Изменить модель | owner | Диалог + reason обязателен |
| Отключить действие | owner | Диалог + "Пользователи получат сообщение: ..." |
| Включить действие | owner | Диалог |

**Правило:** изменение стоимости действия применяется только к будущим вызовам. Исторические транзакции остаются с прежней стоимостью.

---

### 2.6 Секция 5 — Маршрутизация моделей

**Назначение:** управление тем, какая модель используется для каждого action type и тарифа.

**Поля:**

```
┌────────────────────┬────────────────────┬──────────────────────┬───────────────┐
│ Action Type        │ Free               │ Pro                  │ Business      │
├────────────────────┼────────────────────┼──────────────────────┼───────────────┤
│ text_lead_parse    │ local-fallback     │ claude-sonnet-4-6    │ claude-sonnet │
│ screenshot_parse   │ disabled           │ claude-sonnet-4-6    │ claude-sonnet │
│ voice_parse        │ disabled           │ disabled             │ claude-sonnet │
│ next_action        │ disabled           │ claude-haiku-4-5     │ claude-haiku  │
│ object_matching    │ disabled           │ claude-sonnet-4-6    │ claude-sonnet │
│ message_draft      │ disabled           │ claude-sonnet-4-6    │ claude-sonnet │
│ pipeline_analysis  │ disabled           │ disabled             │ claude-sonnet │
└────────────────────┴────────────────────┴──────────────────────┴───────────────┘
```

**Действия:**
- Изменить модель для [action × plan] → немедленно применяется к новым вызовам
- Переключить тариф на local-fallback (для снижения расходов) без деплоя

**Safety:** изменение модели не влияет на обрабатываемые в данный момент запросы. Все изменения пишутся в `admin_audit_log`.

---

### 2.7 Секция 6 — Мониторинг провайдеров

**Назначение:** видеть состояние и реальную стоимость AI-провайдеров.

**Провайдеры в системе:**

| Провайдер | Использование | Статус |
|---|---|---|
| Anthropic Claude | text/screenshot/voice parse, recommendations | active |
| STT (будущий) | voice transcription | planned |
| Vision (в Claude) | screenshot OCR | в Claude |

**Метрики по провайдеру:**

| Метрика | Значение |
|---|---|
| Всего вызовов за период | count из `ai_call_logs` |
| Успешных | success=true |
| Ошибок | success=false |
| Error rate % | errors / total |
| Средняя задержка (мс) | avg duration_ms |
| P95 задержка | percentile из duration_ms |
| Токены использовано | sum input_tokens + output_tokens |
| Себестоимость USD | sum cost_usd |
| Текущий тариф | из конфига ($/1M input, $/1M output) |

**Настройки тарифа провайдера:**

```
┌──────────────────────────────────────────────────────────────────┐
│ Anthropic Claude — Ставки                                        │
│                                                                  │
│ claude-sonnet-4-6   Input:  $3.00 / 1M tokens  [✎ изменить]    │
│                     Output: $15.00 / 1M tokens  [✎ изменить]   │
│                     Кэш:    $0.30 / 1M tokens   [✎ изменить]   │
│                                                                  │
│ claude-haiku-4-5    Input:  $0.80 / 1M tokens   [✎ изменить]   │
│                     Output: $4.00 / 1M tokens   [✎ изменить]   │
└──────────────────────────────────────────────────────────────────┘
```

Эти ставки используются для расчёта `cost_usd` в ledger и margin report.

**Kill switch:**
- `[⛔ Отключить провайдера глобально]` → устанавливает `ai_provider_status.enabled = false` → все вызовы падают в fallback, пользователи получают понятное сообщение, кредиты не списываются.

---

### 2.8 Секция 7 — Риск / Злоупотребления

**Назначение:** автоматическое выявление подозрительных паттернов.

**Таблица риск-пользователей:**

| Поле | Значение |
|---|---|
| Пользователь | email |
| Risk score | 0–100 (автоматический) |
| Причина | > 50 calls/day / high_cost / repeated_failures |
| Calls сегодня | count за сегодня |
| Calls за 30д | count за 30д |
| Стоимость за 30д | sum cost_usd |
| Failrate | % ошибок от всех вызовов |
| Статус | monitoring / flagged / blocked |

**Автоматические триггеры (пороги, настраиваемые через `ai_risk_thresholds`):**

| Триггер | Порог MVP | Risk score += |
|---|---|---|
| > 50 вызовов за 24 часа | 50 | +40 |
| > 30 ошибок подряд | 30 | +30 |
| > 10 вызовов за 60 секунд | 10 | +50 |
| cost_usd > $5 за один вызов | $5 | +20 |
| cost_usd > $20 за сутки | $20 | +30 |
| Разные chatId, одинаковый userId | 3+ chatId | +25 |

**Risk score ≥ 80 → автоматическая временная блокировка AI (24 часа) + уведомление admin.**

**Действия:**
- `[Заблокировать AI]` → permanent AI block (with reason)
- `[Снять блокировку]` → unblock (with reason)
- `[Добавить примечание]` → внутренняя заметка
- `[Просмотр ledger]` → ledger юзера
- `[Сбросить риск]` → обнулить risk score с обоснованием

---

### 2.9 Секция 8 — Ручные корректировки

**Назначение:** ручное управление балансом кредитов с обязательным аудитом.

**Форма ручной корректировки:**

```
┌─ Корректировка AI кредитов ──────────────────────────────────┐
│                                                                │
│  Пользователь:  [search by email]                            │
│  Тип:           [• Зачислить  ○ Списать  ○ Заблокировать]    │
│  Кредитов:      [___]                                         │
│  Причина:       [________________________] * обязательно      │
│  Источник:      [• plan_grant  ○ paid_grant  ○ bonus]         │
│                                                                │
│  Предпросмотр:                                                 │
│    Текущий баланс: 45 кр → После: 95 кр (+50)                │
│                                                                │
│  [Применить]   [Отмена]                                        │
└────────────────────────────────────────────────────────────────┘
```

**Доступные действия:**

| Действие | Описание | Запись в ledger |
|---|---|---|
| Зачислить кредиты | `+N` credits, source: manual_grant | `entry_type: 'manual_grant'` |
| Списать кредиты | `−N` credits, source: manual_revoke | `entry_type: 'manual_revoke'` |
| Заблокировать AI | флаг `ai_user_overrides.ai_blocked = true` | `admin_audit_log` |
| Снять блокировку | флаг `ai_user_overrides.ai_blocked = false` | `admin_audit_log` |
| Установить персональный лимит | override monthly_limit | `ai_user_overrides` |
| Сбросить usage счётчик | обнулить `user_ai_usage.parsing_count` | `admin_audit_log` |
| Добавить примечание | internal note к аккаунту | `ai_user_overrides.admin_notes` |

**Safety правила:**
- Reason обязателен для любой операции (мин. 10 символов)
- Превышение +500 кр за один раз → дополнительное подтверждение
- Нет silent balance edit — всё через ledger INSERT
- Нет DELETE ledger записей — только reversal entries

---

### 2.10 Секция 9 — Kill Switches

**Назначение:** мгновенное отключение дорогих AI-функций без деплоя.

```
┌─ Kill Switches ────────────────────────────────────────────────┐
│                                                                  │
│  🟢 AI парсинг (текст)        text_lead_parse    [Отключить]   │
│  🟢 AI парсинг (forwarded)    forwarded_parse     [Отключить]  │
│  🔴 AI парсинг (скриншот)     screenshot_parse    [ОТКЛЮЧЕНО]  │
│     Отключено: 2026-05-25 · Причина: Excessive cost            │
│     [Включить]                                                   │
│  🟢 AI парсинг (голос)        voice_parse        [Отключить]   │
│  🟢 Next action               next_action        [Отключить]   │
│  🟢 Анализ воронки            pipeline_analysis  [Отключить]   │
│  🔴 Весь AI (глобально)       ALL                [ОТКЛЮЧЕНО]   │
│                                                                  │
│  ⚠️ Глобальный kill switch отключает ВСЕ AI-вызовы.            │
│    Пользователи видят: "AI временно недоступен"                  │
│                                                                  │
│  [🚨 Экстренно отключить весь AI]                               │
└──────────────────────────────────────────────────────────────────┘
```

**При отключении action type:**
1. `ai_action_configs.enabled = false` — запись в Supabase
2. Новые вызовы этого типа немедленно возвращают fallback (без Claude API)
3. Кредиты не списываются
4. Пользователь получает: "Эта AI-функция временно недоступна"
5. `admin_audit_log` пишется с reason

**Глобальный kill switch:**
1. `ai_provider_status.global_ai_enabled = false`
2. Все AI-вызовы → fallback
3. Telegram бот: "AI-функции временно недоступны. Используйте ручной ввод."

---

## 3. Метрики системы

### 3.1 Бизнес-метрики

| Метрика | Формула | Цель |
|---|---|---|
| AI Gross Revenue | сумма выплаченных кредит-пакетов в ₽ | рост |
| AI COGS | sum(cost_usd) × USD/RUB курс | снижение |
| AI Gross Margin % | (revenue − cogs) / revenue × 100 | ≥ 80% |
| Revenue per AI call | revenue / total_calls | рост |
| Cost per AI call | COGS / total_calls | снижение |
| Credits consumed / granted | utilization rate | 70–90% оптимально |
| Avg credits per user/month | total debit / unique users | мониторинг |

### 3.2 Операционные метрики

| Метрика | Источник |
|---|---|
| Total AI calls | `ai_call_logs` count |
| Successful calls | `ai_call_logs` where success=true |
| Failed calls | success=false |
| Fallback rate | aiUsed=false / total |
| Avg latency ms | avg(duration_ms) |
| P95 latency ms | percentile(duration_ms, 0.95) |
| Token efficiency | output_tokens / input_tokens ratio |
| Cache hit rate | cache_read_tokens / input_tokens (из Anthropic metrics) |

### 3.3 Метрики по срезам

- По **action type**: calls, cost, margin, error rate
- По **model**: calls, avg_tokens, avg_cost, avg_latency
- По **plan** (Free/Pro/Business): calls, cost, avg_balance
- По **пользователю**: calls, cost, balance, risk_score
- По **дате**: daily trend для всех выше

---

## 4. Модель данных (Supabase — вне Prisma)

### 4.1 `ai_action_configs` — конфигурация action types

```sql
CREATE TABLE ai_action_configs (
  action_type     TEXT PRIMARY KEY,  -- 'text_lead_parse', 'screenshot_lead_parse', ...
  display_name    TEXT NOT NULL,
  credits         INT  NOT NULL DEFAULT 1,
  enabled         BOOL NOT NULL DEFAULT true,
  model_free      TEXT DEFAULT 'local-fallback',
  model_pro       TEXT DEFAULT 'claude-sonnet-4-6',
  model_business  TEXT DEFAULT 'claude-sonnet-4-6',
  max_tokens      INT  DEFAULT 300,
  description     TEXT,
  updated_at      TIMESTAMPTZ DEFAULT now(),
  updated_by      TEXT    -- admin user_id
);

-- Начальные данные
INSERT INTO ai_action_configs VALUES
  ('text_lead_parse',       'Парсинг текста',      1, true,  'local-fallback', 'claude-sonnet-4-6', 'claude-sonnet-4-6', 300, null),
  ('forwarded_parse',       'Forwarded message',   1, true,  'local-fallback', 'claude-sonnet-4-6', 'claude-sonnet-4-6', 300, null),
  ('screenshot_lead_parse', 'Парсинг скриншота',   3, false, 'disabled',       'claude-sonnet-4-6', 'claude-sonnet-4-6', 500, null),
  ('voice_lead_parse',      'Голосовой парсинг',   2, false, 'disabled',       'disabled',          'claude-sonnet-4-6', 400, null),
  ('document_lead_parse',   'Документ/multi-img',  5, false, 'disabled',       'disabled',          'claude-sonnet-4-6', 800, null),
  ('next_action',           'Следующее действие',  1, true,  'disabled',       'claude-haiku-4-5',  'claude-haiku-4-5', 200, null),
  ('object_matching',       'Матчинг объектов',    3, false, 'disabled',       'claude-sonnet-4-6', 'claude-sonnet-4-6', 500, null),
  ('message_draft',         'Черновик сообщения',  2, false, 'disabled',       'claude-sonnet-4-6', 'claude-sonnet-4-6', 400, null),
  ('pipeline_analysis',     'Анализ воронки',      5, false, 'disabled',       'disabled',          'claude-sonnet-4-6', 800, null),
  ('daily_summary',         'Ежедневный дайджест', 2, true,  'disabled',       'claude-sonnet-4-6', 'claude-sonnet-4-6', 500, null);
```

### 4.2 `ai_provider_configs` — стоимость провайдеров

```sql
CREATE TABLE ai_provider_configs (
  model             TEXT PRIMARY KEY,
  provider          TEXT NOT NULL DEFAULT 'anthropic',
  input_cost_per_1m NUMERIC(10,4) NOT NULL,  -- USD per 1M input tokens
  output_cost_per_1m NUMERIC(10,4) NOT NULL,
  cache_cost_per_1m  NUMERIC(10,4) DEFAULT 0,
  enabled           BOOL NOT NULL DEFAULT true,
  notes             TEXT,
  updated_at        TIMESTAMPTZ DEFAULT now(),
  updated_by        TEXT
);

INSERT INTO ai_provider_configs VALUES
  ('claude-sonnet-4-6',      'anthropic', 3.00,  15.00, 0.30, true, null),
  ('claude-haiku-4-5-20251001', 'anthropic', 0.80, 4.00, 0.08, true, null),
  ('local-fallback',         'local',     0.00,  0.00,  0.00, true, 'No API cost');
```

### 4.3 `ai_provider_status` — kill switches

```sql
CREATE TABLE ai_provider_status (
  id               TEXT PRIMARY KEY DEFAULT 'global',  -- единственная строка
  global_ai_enabled BOOL NOT NULL DEFAULT true,
  disabled_reason  TEXT,
  disabled_at      TIMESTAMPTZ,
  disabled_by      TEXT,
  updated_at       TIMESTAMPTZ DEFAULT now()
);

INSERT INTO ai_provider_status (id, global_ai_enabled) VALUES ('global', true);
```

### 4.4 `ai_user_overrides` — персональные настройки пользователей

```sql
CREATE TABLE ai_user_overrides (
  user_id           TEXT PRIMARY KEY,  -- ссылка на Prisma User.id
  ai_blocked        BOOL NOT NULL DEFAULT false,
  blocked_reason    TEXT,
  blocked_at        TIMESTAMPTZ,
  blocked_by        TEXT,              -- admin user_id
  monthly_limit_override INT,         -- null = использовать план; число = персональный лимит
  daily_limit_override   INT,
  rate_limit_sec_override INT,
  admin_notes       TEXT,             -- внутренние заметки
  risk_score        INT  NOT NULL DEFAULT 0,
  risk_flags        TEXT[],           -- массив: ['high_call_volume', 'repeated_failures']
  risk_updated_at   TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ DEFAULT now(),
  updated_by        TEXT
);

CREATE INDEX idx_ai_user_overrides_blocked ON ai_user_overrides (ai_blocked) WHERE ai_blocked = true;
CREATE INDEX idx_ai_user_overrides_risk ON ai_user_overrides (risk_score) WHERE risk_score > 50;
```

### 4.5 `admin_audit_log` — аудит всех ручных действий

```sql
CREATE TABLE admin_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    TEXT NOT NULL,   -- admin user_id
  admin_email TEXT NOT NULL,
  action      TEXT NOT NULL,   -- 'grant_credits' | 'revoke_credits' | 'block_ai' | 'unblock_ai' |
                               -- 'update_action_cost' | 'update_action_model' | 'disable_action' |
                               -- 'enable_action' | 'disable_provider' | 'enable_provider' |
                               -- 'set_user_override' | 'reset_risk_score' | 'add_note'
  target_type TEXT NOT NULL,   -- 'user' | 'action_type' | 'provider' | 'system'
  target_id   TEXT,            -- user_id / action_type / provider_model / null
  payload     JSONB NOT NULL,  -- { before: {...}, after: {...}, amount, reason, ... }
  reason      TEXT NOT NULL,   -- обязательно для всех операций
  ip_address  TEXT,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_admin_audit_log_admin ON admin_audit_log (admin_id, created_at DESC);
CREATE INDEX idx_admin_audit_log_target ON admin_audit_log (target_type, target_id, created_at DESC);
CREATE INDEX idx_admin_audit_log_action ON admin_audit_log (action, created_at DESC);
```

**Safety:** нет DELETE, нет UPDATE на `admin_audit_log`. Только INSERT через сервис.

### 4.6 `ai_risk_thresholds` — настраиваемые пороги риска

```sql
CREATE TABLE ai_risk_thresholds (
  threshold_key   TEXT PRIMARY KEY,
  value           NUMERIC NOT NULL,
  risk_score_delta INT NOT NULL,
  description     TEXT,
  updated_at      TIMESTAMPTZ DEFAULT now(),
  updated_by      TEXT
);

INSERT INTO ai_risk_thresholds VALUES
  ('max_calls_per_day',        50,  40, 'Вызовов за 24 часа'),
  ('max_consecutive_failures', 30,  30, 'Подряд идущих ошибок'),
  ('max_calls_per_60s',        10,  50, 'Вызовов за 60 секунд'),
  ('max_cost_per_call_usd',     5,  20, 'Стоимость одного вызова USD'),
  ('max_cost_per_day_usd',     20,  30, 'Стоимость за сутки USD'),
  ('auto_block_risk_score',    80,   0, 'Порог автоматической блокировки');
```

---

## 5. Backend: архитектура сервисов

### 5.1 Новые файлы

```
backend/src/services/
├── admin.service.ts                 ✅ существует
├── adminAiDashboard.service.ts      📋 ADMIN-AI-2 — read-only обзор
├── aiActionConfig.service.ts        📋 ADMIN-AI-4 — управление action types
├── aiModelRouter.service.ts         📋 ADMIN-AI-4 — маршрутизация моделей
├── aiCreditAdjustment.service.ts    📋 ADMIN-AI-3 — ручные корректировки
└── aiProviderMonitor.service.ts     📋 ADMIN-AI-2 — мониторинг провайдеров

backend/src/routes/
├── admin.routes.ts                  ✅ существует (GET /admin/overview, /access)
└── adminAi.routes.ts                📋 ADMIN-AI-2 — новые AI admin routes
```

### 5.2 `adminAiDashboard.service.ts`

```typescript
// Главный обзор
export async function getAiOverview(params: {
  from: Date; to: Date; plan?: string; actionType?: string
}): Promise<AiOverview>
// → query ai_call_logs + ai_usage_ledger; group by day/action/model
// → рассчитать margin: (credits × credit_price) - cost_usd × exchange_rate

// Список пользователей с AI-метриками
export async function listUserAiUsage(params: {
  from: Date; to: Date; plan?: string; riskOnly?: boolean; limit: number; offset: number
}): Promise<UserAiUsageSummary[]>
// → JOIN ai_call_logs + ai_usage_ledger + subscriptions + ai_user_overrides

// Ledger юзера
export async function getUserAiLedger(userId: string, params: {
  from: Date; to: Date; entryType?: string; actionType?: string; limit: number
}): Promise<LedgerEntry[]>
// → SELECT * FROM ai_usage_ledger WHERE user_id = $1 + filters

// Отчёт по марже
export async function getAiMarginReport(params: {
  from: Date; to: Date; groupBy: 'day' | 'week' | 'month' | 'action_type' | 'plan'
}): Promise<MarginReportRow[]>
// → GROUP BY выбранное измерение; расчёт margin %
```

### 5.3 `aiCreditAdjustment.service.ts`

```typescript
// Зачислить кредиты
export async function grantCredits(input: {
  userId: string; amount: number; source: 'manual_grant' | 'bonus' | 'refund_manual'
  reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → CHECK amount > 0, reason.length >= 10
// → UPSERT ai_credit_accounts: plan_credits += amount
// → INSERT ai_usage_ledger: { entry_type: 'manual_grant', credits: +amount, ... }
// → INSERT admin_audit_log

// Списать кредиты
export async function revokeCredits(input: {
  userId: string; amount: number; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → Проверить что баланс ≥ amount; если нет → error с текущим балансом
// → UPSERT ai_credit_accounts: plan_credits = max(0, plan_credits - amount)
// → INSERT ai_usage_ledger: { entry_type: 'manual_revoke', credits: -amount, ... }
// → INSERT admin_audit_log

// Заблокировать AI для пользователя
export async function blockUserAi(input: {
  userId: string; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPSERT ai_user_overrides: { ai_blocked: true, blocked_reason, blocked_at, blocked_by }
// → INSERT admin_audit_log

// Снять блокировку AI
export async function unblockUserAi(input: {
  userId: string; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_user_overrides: { ai_blocked: false }
// → INSERT admin_audit_log

// Установить персональный лимит
export async function setUserAiOverride(input: {
  userId: string
  monthlyLimitOverride?: number | null
  dailyLimitOverride?: number | null
  rateLimitSecOverride?: number | null
  adminNotes?: string
  reason: string
  adminId: string
  adminEmail: string
}): Promise<void>
// → UPSERT ai_user_overrides
// → INSERT admin_audit_log с { before: current_overrides, after: new_overrides }
```

### 5.4 `aiActionConfig.service.ts`

```typescript
// Список всех action configs
export async function listActionConfigs(): Promise<AiActionConfig[]>
// → SELECT * FROM ai_action_configs ORDER BY action_type

// Обновить стоимость (кредиты)
export async function updateActionCost(input: {
  actionType: string; credits: number; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_action_configs SET credits = $1, updated_at, updated_by WHERE action_type = $2
// → INSERT admin_audit_log

// Обновить модель для плана
export async function updateActionModel(input: {
  actionType: string; plan: 'free' | 'pro' | 'business'; model: string
  reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_action_configs SET model_{plan} = $1 WHERE action_type = $2
// → INSERT admin_audit_log

// Отключить / включить action type
export async function setActionEnabled(input: {
  actionType: string; enabled: boolean; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_action_configs SET enabled = $1 WHERE action_type = $2
// → INSERT admin_audit_log

// Глобальный kill switch
export async function setGlobalAiEnabled(input: {
  enabled: boolean; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_provider_status SET global_ai_enabled = $1, disabled_reason, disabled_at
// → INSERT admin_audit_log { target_type: 'system', action: 'global_kill_switch' }
```

### 5.5 `aiProviderMonitor.service.ts`

```typescript
// Метрики провайдера за период
export async function getProviderMetrics(params: {
  provider?: string; model?: string; from: Date; to: Date
}): Promise<ProviderMetrics>
// → GROUP ai_call_logs + ai_usage_ledger по model

// Обновить ставку провайдера
export async function updateProviderCost(input: {
  model: string; inputCostPer1m: number; outputCostPer1m: number; cacheCostPer1m: number
  reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_provider_configs; INSERT admin_audit_log

// Отключить провайдера / модель
export async function setProviderEnabled(input: {
  model: string; enabled: boolean; reason: string; adminId: string; adminEmail: string
}): Promise<void>
// → UPDATE ai_provider_configs SET enabled = $1
// → INSERT admin_audit_log

// Отчёт по margin
export async function getAiMarginReport(...)
```

### 5.6 Новые admin routes (`adminAi.routes.ts`)

```
GET    /api/admin/ai/overview              → getAiOverview
GET    /api/admin/ai/users                 → listUserAiUsage
GET    /api/admin/ai/users/:userId/ledger  → getUserAiLedger
GET    /api/admin/ai/margin                → getAiMarginReport
GET    /api/admin/ai/actions               → listActionConfigs
PATCH  /api/admin/ai/actions/:type/cost    → updateActionCost
PATCH  /api/admin/ai/actions/:type/model   → updateActionModel
PATCH  /api/admin/ai/actions/:type/enabled → setActionEnabled
GET    /api/admin/ai/providers             → getProviderMetrics
PATCH  /api/admin/ai/providers/:model/cost → updateProviderCost
PATCH  /api/admin/ai/providers/:model/enabled → setProviderEnabled
GET    /api/admin/ai/abuse                 → listRiskUsers
POST   /api/admin/ai/users/:userId/grant   → grantCredits
POST   /api/admin/ai/users/:userId/revoke  → revokeCredits
POST   /api/admin/ai/users/:userId/block   → blockUserAi
POST   /api/admin/ai/users/:userId/unblock → unblockUserAi
PATCH  /api/admin/ai/users/:userId/override → setUserAiOverride
POST   /api/admin/ai/kill-switch           → setGlobalAiEnabled
GET    /api/admin/ai/audit-log             → listAdminAuditLog
```

Все роуты защищены `authMiddleware` + `adminMiddleware` (только `superadmin` или `admin`).

---

## 6. Права доступа и безопасность

### 6.1 Роли (расширение существующих)

| Роль | Что может делать |
|---|---|
| `superadmin` | Всё, включая kill switches, обновление ставок провайдеров |
| `admin` | Корректировки кредитов, блокировка пользователей, просмотр метрик |
| `finance` | Только просмотр: margin, costs, revenue; нет write-операций |
| `support` | Только просмотр ledger конкретного пользователя; нет write |

**MVP:** только `superadmin`. Роли `admin`, `finance`, `support` — планируются в ADMIN-AI-5.

### 6.2 Правила безопасности

- **Reason обязателен** для каждой write-операции (мин. 10 символов, max 500)
- **Лимит корректировки** за один раз: max +1000 кр для `admin`; без лимита для `superadmin`
- **Двойное подтверждение** для: global kill switch, блокировка AI > 100 пользователей
- **Audit log неизменяем**: нет UPDATE, нет DELETE на `admin_audit_log`
- **Ledger неизменяем**: исправления только reversal entries (refund/manual_grant)
- **IP logging**: каждое действие логирует IP администратора
- **No silent operations**: любое изменение баланса или лимита видно в ledger и audit

### 6.3 Интеграция с `checkAiLimit`

После реализации `ai_user_overrides`, `checkAiLimit` / `checkBalance` должен:
1. Проверить `ai_user_overrides.ai_blocked` — если true → немедленно reject
2. Проверить `ai_user_overrides.monthly_limit_override` — если задан → использовать вместо планового
3. Проверить `ai_provider_status.global_ai_enabled` — если false → fallback без API
4. Проверить `ai_action_configs.enabled` для данного actionType — если false → fallback

---

## 7. UX: что видит пользователь (интеграция с admin-настройками)

### 7.1 Эффект admin-действий на user UI

| Admin действие | Что видит пользователь |
|---|---|
| `blockUserAi` | При попытке AI: "AI временно недоступен для вашего аккаунта. Обратитесь в поддержку." |
| `disableActionType('screenshot_lead_parse')` | При отправке скриншота: "Парсинг скриншотов временно недоступен. Введите текстом." |
| `setGlobalAiEnabled(false)` | Все AI: "AI-функции временно на обслуживании. Используйте ручной ввод." |
| `grantCredits` | Баланс в header и /stats обновляется — пользователь видит новый баланс |
| `setUserAiOverride(monthlyLimitOverride: 0)` | Пользователь не видит изменений UI — просто исчерпание лимита при первой попытке |

### 7.2 Что пользователь видит в CRM/боте (AI-LIMITS-2, BL-037)

```
CRM Header:     [⚡ 87 AI кредитов]  ← клик → /app/settings/billing
Telegram /stats: ⚡ AI кредитов: 87 / 100
Mini App chip:  [⚡ 87 AI]
```

При исчерпании:
```
⚠️ AI кредиты исчерпаны
Месячный лимит использован. Пополнить или дождаться следующего месяца.
[⚡ Пополнить в Comisio]
```

---

## 8. Метрика AI Gross Margin — расчёт

### 8.1 Формула

```
AI Gross Revenue (₽) = Σ(ai_credit_purchases.amount_rub WHERE status = 'confirmed')
AI COGS (₽) = Σ(ai_usage_ledger.cost_usd) × USD_RUB_RATE
AI Gross Margin % = (Revenue − COGS) / Revenue × 100
```

### 8.2 Целевое значение и пороги

| Margin | Оценка | Действие |
|---|---|---|
| ≥ 80% | ✅ Отлично | Нет |
| 70–79% | 🟡 Внимание | Проверить дорогие action types |
| 60–69% | 🔴 Плохо | Поднять цены на кредиты или снизить лимиты |
| < 60% | 🚨 Критично | Kill switch на дорогие фичи + срочный пересмотр pricing |

### 8.3 USD/RUB курс

Хранится в `ai_provider_configs` или системной настройке. Обновляется вручную или через публичный API (опционально в будущем).

---

## 9. Фазы реализации

| Код | Задача | Тип | Зависимости | Когда |
|---|---|---|---|---|
| ADMIN-AI-1 | Этот документ — архитектура | architecture | AI-ARCH-1 | ✅ done |
| AI-LIMITS-1 | Ledger + ai_credit_accounts | implementation | AI-ARCH-1 | Следующим |
| ADMIN-AI-2 | Read-only AI admin dashboard | implementation | AI-LIMITS-1 | После AI-LIMITS-1 |
| ADMIN-AI-3 | Ручные корректировки кредитов + блокировка | implementation | ADMIN-AI-2 | После ADMIN-AI-2 |
| ADMIN-AI-4 | Action/model config management | implementation | ADMIN-AI-3 | После ADMIN-AI-3 |
| ADMIN-AI-5 | Kill switches + abuse monitoring | implementation | ADMIN-AI-4 | После ADMIN-AI-4 |
| BILLING-1 | Credit top-ups + YooKassa | implementation | AI-LIMITS-1 | Параллельно ADMIN-AI-3 |
| REF-1 | Referral coins integration | implementation | BILLING-1 | После BILLING-1 |

**Полный порядок критического пути:**
```
AI-LIMITS-1 → AI-LIMITS-2 → AI-INTAKE-1 → ADMIN-AI-2 → ADMIN-AI-3 → ADMIN-AI-4 → ADMIN-AI-5
                                                       ↗ BILLING-1 (параллельно)
```

---

## 10. Риски и открытые вопросы

### 10.1 Риски

| Риск | Вероятность | Митигация |
|---|---|---|
| Случайное зачисление большого кол-ва кредитов | Средняя | Лимит +1000 за раз; двойное подтверждение; audit log |
| Злоупотребляющий пользователь исчерпывает API бюджет | Средняя | Risk score автоблокировка ≥ 80; дневной hard cap |
| Margin < 60% из-за роста стоимости Sonnet | Низкая | Kill switch на дорогие действия; немедленный downgrade к haiku |
| Неверная маршрутизация модели приводит к unexpected costs | Средняя | Audit log; margin monitor badge в realtime |
| Admin делает ошибку (списывает вместо зачисления) | Низкая | Preview изменения перед применением; easy reversal через grant |
| Audit log integrity нарушена (удаление строк) | Очень низкая | RLS Supabase: только INSERT, SELECT; нет DELETE |
| Юридические вопросы: AI кредиты = деньги? | Средняя | Кредиты — функциональные единицы, не деньги; нет возврата в ₽; условия в ToS |
| Диспуты в поддержке: "мне списали кредиты несправедливо" | Средняя | Ledger с причиной каждого списания; прозрачная история для пользователя |
| STT/Vision провайдер даёт другие ставки — margin сломана | Средняя | `ai_provider_configs` обновляется вручную; margin report покажет аномалию |
| rate_limited users злятся и уходят | Низкая | Понятные сообщения; easy top-up |

### 10.2 Открытые вопросы

1. **Нужен ли real-time margin dashboard или достаточно daily snapshot?** — Предложение: daily snapshot для MVP; real-time позже через Supabase Realtime.
2. **Как хранить USD/RUB курс?** — Предложение: `system_configs` таблица с ручным обновлением; автоматический фид ЦБ РФ в будущем.
3. **Что происходит если `ai_action_configs` нет в БД для нового action type?** — Предложение: fallback на дефолтные константы из кода; ошибка не должна блокировать вызов.
4. **Referral coins: как интегрировать с AI кредитами?** — Предложение: referral coins конвертируются в `paid_credits` при redemption; REF-1 спроектировать отдельно.
5. **Нужен ли export данных admin (CSV)?** — Предложение: добавить в ADMIN-AI-5, не блокирует MVP.
6. **Кто видит `cost_usd` — только superadmin или все admin?** — Предложение: `finance` и `superadmin`; обычные `admin` видят credits, не USD.

---

## Связанные документы

- [ai-usage-credits-architecture.md](ai-usage-credits-architecture.md) — AI credits, plans, ledger
- [architecture-decisions.md](architecture-decisions.md) — ADR log
- [backlog.md](../tasks-drafts/backlog.md) — BL-043..BL-047
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — порядок выполнения
