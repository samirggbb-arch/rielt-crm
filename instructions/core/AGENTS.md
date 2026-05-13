# RieltCRM — Codex Agent Prompt

## Контекст проекта

Ты работаешь над **RieltCRM** — SaaS CRM для частных арендных риэлторов.

**Стек:**
- Frontend: Next.js (React) + TypeScript + Tailwind CSS
- Backend/DB: Supabase (PostgreSQL + Auth + Storage + Edge Functions)
- Telegram Bot: python-telegram-bot (бот запущен, базовые команды работают)
- AI: Anthropic Claude API (claude-haiku-4-5 для парсинга/матчинга, claude-sonnet-4-6 для автоответов)
- Голос: OpenAI Whisper API (транскрипция голосовых)
- Деплой: Vercel (фронт) + Railway/Render (бот)

---

## Что уже работает (не трогать без необходимости)

### Backend / Supabase
- Supabase Auth — авторизация, профили пользователей
- Таблицы: `clients`, `deals`, `properties`, `deal_tasks`, `deal_viewings`, `deal_history`, `settings`, `telegram_bindings`, `admin_users`
- Migrations применены
- CRUD для клиентов, сделок, объектов — полностью работает
- Экспорт CSV из сделок

### Сделки
- Канбан с drag-and-drop
- Арендная воронка: `Показ → Думает → Документы → Договор → Заселён`
- Быстрые действия: депозит, договор, заселён, отказ
- Задачи и показы внутри сделки
- История действий

### Telegram Bot
- `/start <код>` — привязка аккаунта (CRM user_id → TG chat_id)
- `/lead` — создаёт клиента + арендную сделку + задачу
- `/today` — задачи и показы на сегодня
- Генерация кода привязки в настройках CRM

### Настройки / Админка
- Профиль, уведомления, модули CRM, команда, API-ключи
- Тарифы (частично)
- Админ-панель: доступ по ролям, управление пользователями

---

## Что нужно реализовать (приоритет сверху вниз)

### ПРИОРИТЕТ 1 — Критично для первых продаж

#### 1.1 Авто-напоминание за 30 минут до показа (Telegram)

Создай Supabase Edge Function с cron-триггером каждые 5 минут.

Логика:
```
- Выбрать все показы из deal_viewings где:
  - viewing_at BETWEEN now() + 25 min AND now() + 35 min
  - reminder_sent = false
- Для каждого показа:
  - Найти telegram chat_id из telegram_bindings по user_id риэлтора
  - Отправить сообщение через Telegram Bot API:
    "🔔 Показ через 30 минут\n\n{deal_title}\nКлиент: {client_name}\nАдрес: {property_address}\nВремя: {viewing_at_formatted}"
  - Добавить inline кнопки: [✅ Еду] [❌ Перенести]
  - Установить reminder_sent = true
```

Добавь колонку `reminder_sent BOOLEAN DEFAULT false` в `deal_viewings` если её нет.

---

#### 1.2 Сценарий после показа в боте (inline кнопки)

После завершения показа (viewing_at прошло 30 минут назад, статус не обновлён) бот пишет:

```
"Как прошёл показ?
{deal_title} с {client_name}

Выберите результат:"
```

Inline кнопки:
- `[👍 Думает]` → обновить этап сделки на `thinking`
- `[📄 Договор]` → обновить этап на `contract`  
- `[❌ Отказ]` → обновить этап на `rejected`, спросить причину
- `[📅 Перенести показ]` → попросить новую дату

Callback handler должен:
1. Получить deal_id из callback_data
2. Вызвать API endpoint `PATCH /api/deals/{id}/stage`
3. Добавить запись в `deal_history`
4. Ответить подтверждением

---

#### 1.3 Дашборд на реальных данных

Подключить все KPI-карточки к реальным запросам Supabase:

```typescript
// Метрики за текущий месяц
const metrics = {
  commission_month: sum(deals.commission) WHERE closed_at >= start_of_month AND stage = 'settled',
  viewings_week: count(deal_viewings) WHERE viewing_at >= start_of_week,
  active_deals: count(deals) WHERE stage NOT IN ('settled', 'rejected'),
  deals_in_thinking: count(deals) WHERE stage = 'thinking',
  cold_deals: count(deals) WHERE updated_at < now() - interval '5 days' AND stage NOT IN ('settled', 'rejected')
}
```

График: сделки по месяцам за последние 6 месяцев (count + sum commission).

---

#### 1.4 Индикатор «застрявшей» сделки на канбан-карточке

На карточке сделки показывать красную точку `🔴` если `updated_at < now() - interval '5 days'` и сделка активна.

Tooltip: "Без движения X дней"

---

### ПРИОРИТЕТ 2 — Умные AI-фичи

#### 2.1 AI-парсинг сообщения клиента (Telegram)

Когда риэлтор пишет боту свободным текстом (не командой), например:
```
"Иван ищет 2к Митино до 45к, въезд с сентября, с котом"
```

Вызвать Claude Haiku API с промтом:
```
Извлеки из текста данные клиента и верни ТОЛЬКО JSON без markdown:
{
  "name": "имя или null",
  "budget_max": число или null,
  "district": "район или null", 
  "rooms": число или null,
  "move_date": "YYYY-MM-DD или null",
  "pets": true/false,
  "notes": "остальные детали"
}
```

Показать риэлтору карточку подтверждения с inline кнопками `[✅ Сохранить] [✏️ Изменить]`.

При подтверждении — создать клиента в Supabase + создать арендную сделку с этапом `viewing`.

**Лимиты:** проверять таблицу `user_ai_usage` перед вызовом API (см. раздел "Система лимитов").

---

#### 2.2 Матчинг клиент ↔ объект

При создании нового объекта (`POST /api/properties`) запускать фоновую задачу:

```
- Найти всех активных клиентов пользователя где:
  - budget_max >= property.price * 0.9
  - district совпадает или похож (fuzzy match)
  - rooms совпадает с property.rooms (если указано)
  - stage сделки NOT IN ('settled', 'rejected')
- Если найдено 1+ клиентов:
  - Отправить в TG: "🔗 Новый объект подходит {N} клиентам:\n
    • {client_name} — бюджет {budget}, район {district}\n
    ..."
  - Добавить кнопки: [Посмотреть клиентов]
```

Использовать Claude Haiku для fuzzy-матчинга районов (Митино ≈ СЗАО, Зеленоград и т.д.)

---

#### 2.3 Follow-up напоминание (клиент молчит N дней)

Supabase Edge Function, cron раз в день в 10:00:

```
- Найти сделки где:
  - stage = 'thinking'
  - updated_at < now() - interval '3 days'
  - follow_up_sent_at IS NULL или follow_up_sent_at < now() - interval '7 days'
- Отправить в TG:
  "⏰ {client_name} молчит {N} дней
   Сделка: {deal_title}
   
   Хочешь напомнить о себе?"
- Кнопки: [💬 Написать в TG] [📞 Позвонить] [😴 Не беспокоить]
- Обновить follow_up_sent_at = now()
```

---

### ПРИОРИТЕТ 3 — Система лимитов AI

#### 3.1 Таблица учёта использования

```sql
CREATE TABLE IF NOT EXISTS user_ai_usage (
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  period  DATE NOT NULL DEFAULT date_trunc('month', now())::date,
  parsing_count      INTEGER DEFAULT 0,
  autoresponse_count INTEGER DEFAULT 0,
  voice_minutes      NUMERIC(8,2) DEFAULT 0,
  updated_at         TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, period)
);
```

#### 3.2 Middleware для проверки лимитов

```typescript
// lib/ai-limits.ts

const LIMITS = {
  starter: { parsing: 0,   autoresponse: 0,   voice_minutes: 0  },
  pro:     { parsing: 200, autoresponse: 0,   voice_minutes: 60 },
  pro_ai:  { parsing: 999, autoresponse: 150, voice_minutes: 180 }
} as const

export async function checkAiLimit(
  supabase: SupabaseClient,
  userId: string,
  type: 'parsing' | 'autoresponse' | 'voice_minutes',
  amount = 1
): Promise<{ allowed: boolean; remaining: number; plan: string }> {
  
  // 1. Получить план пользователя
  const { data: sub } = await supabase
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .single()
  
  const plan = sub?.plan ?? 'starter'
  const limit = LIMITS[plan][type]
  
  // 2. Получить текущий расход
  const period = new Date().toISOString().slice(0, 7) + '-01'
  const { data: usage } = await supabase
    .from('user_ai_usage')
    .select(type)
    .eq('user_id', userId)
    .eq('period', period)
    .single()
  
  const current = usage?.[type] ?? 0
  const remaining = Math.max(0, limit - current)
  
  if (remaining < amount) {
    return { allowed: false, remaining, plan }
  }
  
  // 3. Инкрементировать счётчик атомарно
  await supabase.rpc('increment_ai_usage', {
    p_user_id: userId,
    p_period: period,
    p_type: type,
    p_amount: amount
  })
  
  return { allowed: true, remaining: remaining - amount, plan }
}
```

```sql
-- Supabase function для атомарного инкремента
CREATE OR REPLACE FUNCTION increment_ai_usage(
  p_user_id UUID, p_period DATE, p_type TEXT, p_amount NUMERIC
) RETURNS void AS $$
BEGIN
  INSERT INTO user_ai_usage (user_id, period)
  VALUES (p_user_id, p_period)
  ON CONFLICT (user_id, period) DO NOTHING;
  
  EXECUTE format(
    'UPDATE user_ai_usage SET %I = %I + $1, updated_at = now() WHERE user_id = $2 AND period = $3',
    p_type, p_type
  ) USING p_amount, p_user_id, p_period;
END;
$$ LANGUAGE plpgsql;
```

#### 3.3 Предупреждение при 80% лимита

После каждого AI-вызова проверять: если использовано ≥ 80% лимита — отправить в TG:
```
"⚠️ Вы использовали {current}/{limit} AI-парсингов в этом месяце.
Осталось {remaining}. Перейти на Pro+AI?"
```

#### 3.4 Graceful degradation при превышении лимита

Никогда не терять данные пользователя. При исчерпании лимита:
- Сообщение сохранить в CRM как `raw_text` без AI-разбора
- Отправить уведомление с кнопкой апгрейда
- НЕ возвращать ошибку 500 — всегда 200 с флагом `ai_skipped: true`

---

### ПРИОРИТЕТ 4 — Остальное (после первых продаж)

#### 4.1 Голосовые сообщения → текст → парсинг

```python
# В боте: обработчик voice/audio сообщений
async def handle_voice(update, context):
    # 1. Скачать файл из TG
    voice = update.message.voice
    file = await context.bot.get_file(voice.file_id)
    
    # 2. Проверить лимит минут
    minutes = voice.duration / 60
    limit_check = check_ai_limit(user_id, 'voice_minutes', minutes)
    if not limit_check.allowed:
        await update.message.reply_text("⚠️ Лимит голосовых минут исчерпан...")
        return
    
    # 3. Транскрибировать через Whisper
    transcript = openai.audio.transcriptions.create(
        model="whisper-1",
        file=audio_bytes,
        language="ru"
    )
    
    # 4. Передать текст в AI-парсинг клиента
    await parse_client_from_text(update, transcript.text, user_id)
```

#### 4.2 Импорт клиентов из CSV

Endpoint `POST /api/clients/import`:
- Принять CSV файл
- Парсить колонки: имя, телефон, email, бюджет, район (fuzzy matching)
- Показать превью первых 5 строк с предложением маппинга колонок
- Создать клиентов пачками по 50

#### 4.3 Базовый календарь показов

Страница `/calendar` — список показов на текущую и следующую неделю, сгруппированных по дням. Уже есть таблица `deal_viewings`, нужен только UI.

#### 4.4 Повторная аренда — напоминание

Cron раз в день: найти сделки со stage='settled' где `contract_end_date` через 30 дней. Отправить в TG напоминание.

---

## Архитектурные требования

### Безопасность
- Все API endpoints проверяют Supabase JWT токен
- Row Level Security включён на всех таблицах (пользователь видит только свои данные)
- Каждая новая таблица в `public` schema в migration обязана сразу иметь явные grants:
  `grant select on public.<table> to anon;`
  `grant select, insert, update, delete on public.<table> to authenticated;`
  `grant select, insert, update, delete on public.<table> to service_role;`
  `alter table public.<table> enable row level security;`
- AI API ключи хранятся в env переменных, никогда в коде
- Rate limiting: не более 1 AI-вызова в 30 секунд с одного user_id
- Жёсткий дневной потолок: 50 AI-вызовов в день на аккаунт

### Telegram Bot
- Все callback handlers оборачивать в try/except
- При ошибке API — логировать, отправлять пользователю friendly message
- Никогда не прерывать основной поток из-за ошибки уведомления

### Claude API — оптимизация стоимости
- Парсинг текста, матчинг, follow-up → **claude-haiku-4-5** ($1/$5 per MTok)
- AI-автоответы клиентам → **claude-sonnet-4-6** ($3/$15 per MTok)
- Кешировать system prompt через `cache_control: {"type": "ephemeral"}` — экономия 90% на input токенах
- Для матчинга использовать Batch API когда возможно (скидка 50%)
- max_tokens не более 300 для парсинга, не более 500 для автоответов

### Ответы бота
- Всегда на русском языке
- Короткие и конкретные — не более 5 строк
- Inline кнопки где возможно (меньше печатать на телефоне)
- Emoji для визуального разделения блоков

---

## Структура файлов (ожидаемая)

```
/
├── app/                          # Next.js App Router
│   ├── (dashboard)/
│   │   ├── dashboard/page.tsx    # ← подключить реальные данные
│   │   ├── deals/page.tsx        # ← добавить индикатор застрявших
│   │   └── calendar/page.tsx     # ← создать
│   └── api/
│       ├── deals/[id]/stage/     # ← endpoint для обновления этапа из бота
│       └── clients/import/       # ← endpoint для CSV импорта
├── lib/
│   ├── ai-limits.ts              # ← создать (система лимитов)
│   ├── claude.ts                 # ← создать (обёртки для API)
│   └── telegram.ts               # ← расширить
├── supabase/
│   ├── migrations/
│   │   └── add_ai_usage.sql      # ← создать
│   └── functions/
│       ├── send-reminders/       # ← создать (cron напоминания)
│       └── send-followups/       # ← создать (cron follow-up)
└── bot/
    ├── handlers/
    │   ├── text_handler.py       # ← AI-парсинг свободного текста
    │   ├── voice_handler.py      # ← Whisper транскрипция
    │   └── callback_handler.py   # ← кнопки после показа
    └── services/
        └── ai_limits.py          # ← проверка лимитов из бота
```

---

## Переменные окружения (добавить если нет)

```env
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...           # для Whisper
TELEGRAM_BOT_TOKEN=...
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...   # для Edge Functions и бота (полный доступ)
SUPABASE_ANON_KEY=...           # для фронтенда
```

---

## Порядок работы для агента

1. Начни с `1.1` — Edge Function для напоминаний. Это самая быстрая win для пользователя.
2. Затем `1.2` — кнопки после показа. Endpoint уже есть, нужен только handler в боте.
3. Затем `3.1–3.3` — система лимитов. Это защита от убытков, должна быть до запуска AI-фич.
4. Затем `2.1` — AI-парсинг текста. Самая wow-фича, после лимитов.
5. `1.3`, `1.4` — дашборд и индикатор. Параллельно или после.

**При каждом изменении:**
- Не ломать существующий функционал
- Добавлять типы TypeScript для новых данных
- Писать migration файл для изменений схемы БД
- Логировать AI-вызовы (model, tokens_used, duration_ms) в отдельную таблицу `ai_call_logs`

---

## Бизнес-контекст (для принятия решений)

- Целевая аудитория: частные арендные риэлторы, работают в одиночку
- Главная боль: теряют клиентов пока заняты (на показе, за рулём)
- Ключевая метрика продукта: "ни один лид не потерян пока риэлтор занят"
- Тарифы: Starter (бесплатно), Pro (1 490 ₽/мес), Pro+AI (2 290 ₽/мес)
- AI-себестоимость: ~$0.17–0.53 на пользователя в месяц — маржа огромная
- Никогда не терять данные пользователя из-за AI-ошибки или превышения лимита
