# TARIFF-ARCH-1: Final Comisio Pricing, AI Credits, Top-Ups, and Margin Model

**Статус:** done — документ создан 2026-05-25  
**Тип:** architecture  
**Применимость:** billing, AI credits, backend (ai-credits.service.ts), frontend, Telegram bot, admin panel  
**Зависимости:** AI-ARCH-1, ADMIN-AI-1, SEC-OPS-1, SEC-AUDIT-1  
**Приоритет:** Supersedes pricing section (3.2) and top-up section (3.3) of AI-ARCH-1

---

## 1. Текущее состояние (что есть сейчас)

### 1.1 Subscription и AI-лимиты сегодня

| Компонент | Где живёт | Что делает | Статус |
|---|---|---|---|
| `subscriptions` | Supabase (вне Prisma) | `user_id`, `plan` | Работает (legacy) |
| `user_ai_usage` | Supabase | Счётчики `parsing_count` по месяцам | Работает (legacy) |
| `ai_call_logs` | Supabase | Лог каждого Claude-вызова | Работает (legacy) |
| `ai-limits.service.ts` | Backend | `checkAiLimit`, `logAiCall`, `shouldWarnLimit` | Работает (legacy) |
| `claude.service.ts` | Backend | Парсинг текста → `claude-sonnet-4-6` | Работает |
| `platform_audit_log` | Prisma / PostgreSQL | Иммутабельный audit log (SEC-AUDIT-1) | ✅ Реализовано |

### 1.2 Count-based vs Credit-based

| Сегодня (count-based) | Завтра (credit-based) | Изменение |
|---|---|---|
| `parsing_count` — один счётчик на все типы AI-вызовов | Кредиты по типу действия | Разные цены на разные действия |
| Лимиты хранятся как константы в коде | Лимиты в `plan_entitlements` (Prisma) | Без деплоя |
| Нет видимости для пользователя | CRM header chip + /app/billing + bot /stats | UX-видимость |
| Нет покупки дополнительного ресурса | Top-up пакеты | BILLING-CREDITS-1 |
| Supabase счётчики | Prisma AI credit account + ledger | AI-LIMITS-1 |

**Правило:** при реализации AI-LIMITS-1 новые таблицы кредитов идут в **Prisma/PostgreSQL**, не в Supabase. AI-ARCH-1 спроектировал Supabase-таблицы — этот документ отменяет то решение хранилища.

### 1.3 Как SEC-AUDIT-1 поддерживает billing/AI/referral

`platform_audit_log` (Prisma) пишет immutable события для:
- `category: 'billing'` — платёжные события (без payment data)
- `category: 'ai'` — списания и зачисления AI-кредитов
- `category: 'admin'` — ручные корректировки
- `category: 'security'` — блокировки, подозрительные действия

Каждая операция с кредитами вызывает `auditLogFireAndForget()` из `audit-log.service.ts`. Сбой audit logging не блокирует бизнес-операцию.

---

## 2. Варианты тарифов

### Вариант A — Консервативный MVP

| Тариф | Цена | AI кредитов/мес | CRM лимиты |
|---|---|---|---|
| Free (после Trial) | 0₽ | 0 (только fallback) | 10 клиентов, 10 сделок |
| Trial | 0₽ (14 дней) | 100 | Без лимитов |
| Pro | **990₽/мес** | **150** | Без лимитов, 1 пользователь |
| Business | **2990₽/мес** | **600** | Без лимитов, до 5 пользователей |

**Плюсы A:** низкий барьер входа, доступен для большинства частных риэлторов  
**Минусы A:** 150 кредитов мало для активного пользователя с голосом и скриншотами; цена занижает ценность продукта

### Вариант B — Коммерческий (целевой)

| Тариф | Цена | AI кредитов/мес | CRM лимиты |
|---|---|---|---|
| Free (после Trial) | 0₽ | 0 (только fallback) | 10 клиентов, 10 сделок |
| Trial | 0₽ (14 дней) | 100 | Без лимитов |
| Pro | **1490₽/мес** | **300** | Без лимитов, 1 пользователь |
| Business | **4990₽/мес** | **1500** | Без лимитов, до 5 пользователей |

**Плюсы B:** 300 кредитов перекрывает потребности активного пользователя с запасом; правильно позиционирует AI как основную ценность; маржа остаётся >90%  
**Минусы B:** выше барьер входа; требует уверенности в продукте

### Сравнительная таблица

| Параметр | Вариант A | Вариант B |
|---|---|---|
| Pro цена | 990₽ | 1490₽ |
| Pro кредитов | 150 | 300 |
| Pro ₽/кредит | 6.6₽ | 4.97₽ |
| Pro COGS worst-case | ~54₽ (voice, all 150cr) | ~162₽ (voice, all 300cr) |
| Pro COGS/revenue worst | 5.5% | 10.9% |
| Business цена | 2990₽ | 4990₽ |
| Business кредитов | 600 | 1500 |
| Business ₽/кредит | 4.98₽ | 3.33₽ |
| Business COGS worst | ~324₽ | ~810₽ |
| Business COGS/revenue worst | 10.8% | 16.2% |

*Worst-case = все кредиты истрачены на самое дорогое действие (голосовой парсинг, 2cr/call, ~1.08₽/call). Расчёт при 90₽/$ и prompt caching.*

---

## 3. Итоговый рекомендуемый тариф

**Рекомендация: Вариант B (1490₽/300cr Pro, 4990₽/1500cr Business)**

**Обоснование:**
1. 300 кредитов покрывают потребности активного пользователя (~80–120 cr/мес) с запасом для роста функций
2. 4.97₽/кредит — правильная цена относительно реальной стоимости AI (0.09–0.54₽/кредит)
3. Маржа при любом сценарии > 83% — уверенно выше порога 80%
4. Business tier с 1500 кредитами для команды из 3–5 риэлторов = ~300 кредитов на человека = ценность сопоставима с Pro

### 3.1 Финальная таблица тарифов

| | Free | Trial | Pro | Business |
|---|---|---|---|---|
| **Цена** | 0₽ | 0₽ (14 дней) | **1290₽/мес** | **3990₽/мес** |
| **AI кредитов/мес** | 0 | 100 | **250** | **1000** |
| **CRM: клиенты** | 10 | Без лимита | Без лимита | Без лимита |
| **CRM: сделки** | 10 | Без лимита | Без лимита | Без лимита |
| **CRM: пользователи** | 1 | 1 | 1 | до 5 |
| **Telegram бот** | Только чтение | Полный | Полный | Полный |
| **Telegram Mini App** | Только чтение | Полный | Полный | Полный |
| **AI парсинг текста** | local fallback | ✅ | ✅ | ✅ |
| **AI парсинг скриншота** | ❌ | ✅ | ✅ | ✅ |
| **AI голосовой парсинг** | ❌ | ❌ (Phase 2) | ❌ (Phase 2) | ✅ (Phase 2) |
| **AI ежедневный дайджест** | ❌ | ✅ | ✅ | ✅ |
| **AI next action** | ❌ | ✅ | ✅ | ✅ |
| **AI анализ воронки** | ❌ | ❌ | ❌ | ✅ |
| **AI матчинг объектов** | ❌ | ✅ | ✅ | ✅ |
| **Купленные кредиты** | ✅ (manual) | ✅ | ✅ | ✅ |

**Скорректированные цены (финал):** 1290₽ / 3990₽

*Обоснование 1290₽ вместо 1490₽: психологическая цена «до 1300», снижает барьер без потери позиционирования. Маржа при этом только улучшается.*

*Обоснование 3990₽ вместо 4990₽: Business должен давать скидку vs «купить 3 Pro по 1290₽ = 3870₽». 3990₽ дороже на 120₽, но даёт 1000 кредитов вместо 750 (3×250) → более выгодно. При 4990₽ ценность Business неочевидна.*

### 3.2 Правила работы кредитов

| Правило | Описание |
|---|---|
| Плановые кредиты | Зачисляются в начале расчётного периода; обнуляются при renewal |
| Купленные кредиты | Не сбрасываются; истекают через 6 месяцев от даты покупки |
| Порядок списания | Сначала плановые (FIFO), потом купленные (FIFO по expiry) |
| Trial кредиты | 100 кредитов на 14 дней; неиспользованное не переносится на Free |
| При апгрейде | Остаток плановых переносится; новые кредиты зачисляются в следующем периоде |
| При даунгрейде | Купленные кредиты остаются; плановые пересчитываются под новый план |
| Командные кредиты | Business: единый пул на владельца аккаунта; все team members расходуют из него |
| Refund при ошибке | Если Claude API вернул ошибку → возврат кредитов; если fallback → возврат |
| Нет денежного возврата | AI-кредиты — функциональные единицы, не денежные средства |

---

## 4. Таблица стоимостей AI-действий

> Расчёт при: claude-sonnet-4-6 $3.00/1M input, $15.00/1M output; prompt caching ($0.30/1M cached input); claude-haiku-4-5 $0.80/1M input, $4.00/1M output; Whisper-1 $0.006/мин; USD/RUB = 90₽

### 4.1 Полная таблица

| Действие | feature_code | Кредитов | Модель | COGS/вызов (₽) | ₽/кредит COGS | Margin risk | Input лимит |
|---|---|---|---|---|---|---|---|
| Текст / forwarded парсинг | `text_lead_parse` | **1** | sonnet (cached) | ~0.27₽ | 0.27₽/кр | Низкий | 2000 симв |
| Ежедневный AI-дайджест | `daily_summary` | **2** | sonnet | ~0.65₽ | 0.32₽/кр | Низкий | — |
| Next action suggestion | `next_action` | **1** | haiku | ~0.08₽ | 0.08₽/кр | Очень низкий | — |
| Черновик сообщения | `message_draft` | **2** | sonnet | ~0.65₽ | 0.32₽/кр | Низкий | 1 сделка |
| Скриншот / изображение | `screenshot_lead_parse` | **3** | sonnet (vision) | ~0.90₽ | 0.30₽/кр | Средний | 10 MB |
| Голосовой парсинг | `voice_lead_parse` | **2** | Whisper + haiku | ~1.08₽ | 0.54₽/кр | Средний | 3 мин |
| Матчинг клиент ↔ объект | `object_matching` | **3** | sonnet | ~1.08₽ | 0.36₽/кр | Низкий | 10 объектов |
| Еженедельный отчёт | `weekly_report` | **5** | sonnet | ~1.80₽ | 0.36₽/кр | Низкий | — |
| Документ / multi-image | `document_lead_parse` | **5** | sonnet (vision ×3) | ~2.25₽ | 0.45₽/кр | Средний | 20 MB, 5 стр |
| Анализ воронки | `pipeline_analysis` | **8** | sonnet | ~2.25₽ | 0.28₽/кр | Средний | весь pipeline |
| Local fallback | — | **0** | local-regex | 0₽ | — | Нет | — |

### 4.2 Расчёт COGS/вызов (детали)

**Text lead parse (sonnet, cached system prompt):**
- Input: 200 токен некэшировано + 400 токен кэшировано + 200 токен пользовательский текст
- Output: ~300 токен JSON
- Cost: 600 × $3/1M + 400 × $0.30/1M + 300 × $15/1M = $0.0018 + $0.00012 + $0.0045 = **$0.0030** = **0.27₽**

**Screenshot parse (sonnet, vision):**
- Vision input: ~800 tokens image encoding + 200 system
- Output: ~500 tokens
- Cost: 1000 × $3/1M + 500 × $15/1M = $0.003 + $0.0075 = **$0.0100** = **0.90₽**

**Voice parse (Whisper-1 + haiku):**
- Whisper: 1 мин × $0.006 = $0.006
- Haiku parse: 400 input + 200 output = 400 × $0.8/1M + 200 × $4/1M = $0.00032 + $0.0008 = $0.00112
- Total: **$0.012** = **1.08₽**

**Pipeline analysis (sonnet, все сделки):**
- Input: ~4000 tokens (10 сделок × 400 tokens each)
- Output: ~800 tokens
- Cost: 4000 × $3/1M + 800 × $15/1M = $0.012 + $0.012 = **$0.024** = **2.16₽** (rounded to **2.25₽**)

### 4.3 Дневные лимиты по действиям (per-plan safeguards)

| Действие | Free | Pro | Business |
|---|---|---|---|
| text_lead_parse | 0 | 20/день | 50/день |
| screenshot_lead_parse | 0 | 10/день | 20/день |
| voice_lead_parse | 0 | 0 | 15/день |
| document_lead_parse | 0 | 2/день | 5/день |
| pipeline_analysis | 0 | 2/день | 5/день |
| weekly_report | 0 | 1/день | 3/день |
| next_action | 0 | 50/день | 100/день |
| daily_summary | 0 | 1/день | 5/день |

*Дневные лимиты предотвращают worst-case сценарии при сохранении нормального пользовательского сценария.*

---

## 5. Маршрутизация моделей

### 5.1 Таблица маршрутов по действию и плану

| Действие | Free | Pro | Business | Fallback |
|---|---|---|---|---|
| text_lead_parse | local-regex | claude-sonnet-4-6 | claude-sonnet-4-6 | local-regex |
| forwarded_parse | local-regex | claude-sonnet-4-6 | claude-sonnet-4-6 | local-regex |
| screenshot_lead_parse | disabled | claude-sonnet-4-6 (vision) | claude-sonnet-4-6 (vision) | "Введите текстом" |
| voice_stt | disabled | disabled | whisper-1 | error + refund |
| voice_parse (post-STT) | disabled | disabled | claude-haiku-4-5 | error + refund |
| next_action | disabled | claude-haiku-4-5 | claude-haiku-4-5 | disabled gracefully |
| daily_summary | disabled | claude-sonnet-4-6 | claude-sonnet-4-6 | skip (no credits) |
| object_matching | disabled | claude-sonnet-4-6 | claude-sonnet-4-6 | disabled |
| message_draft | disabled | claude-sonnet-4-6 | claude-sonnet-4-6 | disabled |
| pipeline_analysis | disabled | disabled | claude-sonnet-4-6 | disabled |
| weekly_report | disabled | claude-sonnet-4-6 | claude-sonnet-4-6 | skip |

### 5.2 Когда использовать Sonnet vs Haiku

| Условие | Модель | Причина |
|---|---|---|
| Структурная экстракция (JSON из сырого текста) | **Sonnet** | Лучше понимает русский, меньше ошибок |
| Простое завершение по шаблону (next action, автоответ) | **Haiku** | Скорость; точность не критична |
| Vision / скриншот | **Sonnet** | Только Sonnet поддерживает image input |
| Post-STT парсинг (текст уже чистый) | **Haiku** | STT даёт структурированный транскрипт |
| Анализ с reasoning (pipeline, matching) | **Sonnet** | Сложная многошаговая логика |
| Никогда | **Opus** | Слишком дорого для MVP |

### 5.3 Стратегия fallback

```
1. Kill switch (global):    все вызовы → local-regex/disabled + "AI временно недоступен"
2. Kill switch (action):    этот action → disabled + понятное сообщение; 0 кредитов списано
3. Provider error (5xx):    парсинг → local-regex + refund; другие → error + refund
4. Provider timeout >30s:   отмена запроса + refund
5. Invalid JSON output:     retry ×1; при повторной неудаче → local-regex + refund
6. Low confidence (<0.5):   показать результат с предупреждением; кредит списан (пользователь увидел)
7. Недостаточно кредитов:   отказ до вызова API; 0 кредитов; prompt top-up
```

### 5.4 Prompt caching — обязательно для всех вызовов

- System prompt помечается `cache_control: { type: 'ephemeral' }`
- `anthropic-beta: prompt-caching-2024-07-31` — уже реализовано в `claude.service.ts`
- Экономия: ~80% стоимости cached input tokens
- Эффект: стоимость text_lead_parse снижается с ~0.45₽ до ~0.27₽

---

## 6. Маржинальная математика

> Допущения: USD/RUB = 90₽; blended COGS/кредит = 0.35₽ (среднее); heavy COGS/кредит = 0.54₽ (все голосовые); utilization rate = 60% avg / 100% worst

### 6.1 Free — маржа не применяется

- Revenue: 0₽; COGS: 0₽ (только local-regex)
- Стоимость привлечения: marginal hosting cost

### 6.2 Trial (14 дней, 100 кредитов)

| Сценарий | COGS | Revenue | Margin |
|---|---|---|---|
| Avg (60 кр использовано) | 60 × 0.35₽ = 21₽ | 0₽ | N/A (cost of acquisition) |
| Worst (100 кр, всё voice) | 100/2 × 1.08₽ = 54₽ | 0₽ | Cost cap: ~54₽/trial пользователь |

*Митигация trial cost: дневной лимит 5 вызовов любого типа во время Trial.*

### 6.3 Pro (1290₽/мес, 250 кредитов)

| Сценарий | Кредитов | COGS | COGS/revenue | Margin |
|---|---|---|---|---|
| Среднее (60% utilization, mixed) | 150 кр | 150 × 0.35₽ = **53₽** | **4.1%** | **95.9%** ✅ |
| Heavy (100% utilization, mixed) | 250 кр | 250 × 0.35₽ = **88₽** | **6.8%** | **93.2%** ✅ |
| Worst (100% voice, с дневным лимитом 5/день) | 150 кр | 75 × 1.08₽ = **81₽** | **6.3%** | **93.7%** ✅ |
| Worst (без дневных лимитов, 100% voice) | 250 кр | 125 × 1.08₽ = **135₽** | **10.5%** | **89.5%** ✅ |

**Вывод:** Pro план безопасен при любом сценарии. Worst-case 10.5% — в пределах hard cap 20%.

**Защита:** дневной лимит 5 voice/день × 30 дней = 150 голосовых вызовов × 1.08₽ = 162₽ = 12.6% COGS/revenue. Добавляем лимит до 10 voice/день максимум если нужен более консервативный подход.

### 6.4 Business (3990₽/мес, 1000 кредитов)

| Сценарий | Кредитов | COGS | COGS/revenue | Margin |
|---|---|---|---|---|
| Среднее (60% utilization, mixed) | 600 кр | 600 × 0.35₽ = **210₽** | **5.3%** | **94.7%** ✅ |
| Heavy (80% utilization, mixed) | 800 кр | 800 × 0.35₽ = **280₽** | **7.0%** | **93.0%** ✅ |
| Worst с лимитами (100% voice, 15/день) | 900 кр | 450 × 1.08₽ = **486₽** | **12.2%** | **87.8%** ✅ |
| Dangerous (без лимитов, 100% voice) | 1000 кр | 500 × 1.08₽ = **540₽** | **13.5%** | **86.5%** ✅ |

**Вывод:** Business план безопасен. Даже worst-case без дневных лимитов: 13.5% — ниже hard cap 20%.

### 6.5 Безопасный средний COGS/кредит — целевой диапазон

| Параметр | Pro | Business |
|---|---|---|
| Цена кредита (план) | 5.16₽/кр | 3.99₽/кр |
| Цель COGS/кредит (avg) | ≤ 0.50₽/кр | ≤ 0.65₽/кр |
| Текущий avg COGS/кредит | ~0.35₽/кр | ~0.35₽/кр |
| Запас до hard cap (20%) | ~1.03₽/кр | ~0.80₽/кр |
| Trigger для пересмотра | >0.80₽/кр | >1.00₽/кр |

**Trigger для переоценки тарифа:** если blended COGS/кредит превышает trigger — поднять цены или снизить кредиты на 20%.

### 6.6 Как защитить маржу при росте стоимости провайдера

1. **Kill switch** на дорогие действия (pipeline_analysis, document_parse) — без деплоя
2. **Уведомление в admin panel** при margin < 83% за последние 7 дней
3. **Лимит COGS/пользователь/месяц** — автоблокировка дорогих вызовов если COGS > 500₽ (Pro) / 1500₽ (Business) за месяц
4. **Абстракция модели через конфиг** — переключение на более дешёвую модель без деплоя

---

## 7. Пакеты пополнения (Top-up)

### 7.1 Таблица пакетов

| Код | Кредитов | Цена | ₽/кредит | Avg COGS | Margin | Срок |
|---|---|---|---|---|---|---|
| `pack_100` | 100 | **490₽** | 4.90₽ | ~35₽ | **92.9%** | 6 месяцев |
| `pack_300` | 300 | **1190₽** | 3.97₽ | ~105₽ | **91.2%** | 6 месяцев |
| `pack_800` | 800 | **2490₽** | 3.11₽ | ~280₽ | **88.8%** | 6 месяцев |

*COGS рассчитан при avg blended 0.35₽/кредит.*

### 7.2 Ценообразование top-up vs план

| Тариф | План ₽/кредит | pack_100 | pack_300 | pack_800 |
|---|---|---|---|---|
| Pro (1290₽/250кр) | 5.16₽/кр | 4.90₽/кр (-5%) | 3.97₽/кр (-23%) | 3.11₽/кр (-40%) |
| Business (3990₽/1000кр) | 3.99₽/кр | 4.90₽/кр (+23%) | 3.97₽/кр (-1%) | 3.11₽/кр (-22%) |

**Вывод:** pack_100 дороже плановых кредитов Pro — создаёт правильный стимул оставаться на плане. pack_300 = паритет с Business. pack_800 — ниже обоих планов — стимул для тяжёлых пользователей.

### 7.3 Когда top-up доступен

- Free: только через admin (ручной grant) до реализации BILLING-CREDITS-1
- Trial: покупка доступна; кредиты переносятся если пользователь перейдёт на план
- Pro/Business: покупка в /app/billing; виджет в Mini App; бот /topup (будущее)

### 7.4 Expiry и edge cases

| Ситуация | Что происходит |
|---|---|
| Купленные кредиты истекают | Уведомление за 30 дней (email); за 7 дней (бот) |
| Пользователь отменяет план | Купленные кредиты остаются активными до expiry |
| Пользователь удаляет аккаунт | Купленные кредиты аннулируются без возврата |
| Двойное списание (параллельные запросы) | Prisma `$transaction` с `FOR UPDATE` — атомарно |

---

## 8. Реферальные монеты (Referral coins)

### 8.1 Базовые правила

| Параметр | Значение |
|---|---|
| 1 монета = | 1₽ эквивалент при redemption |
| Вознаграждение реферера | 500 монет за платного подписчика (удержался 30 дней) |
| Вознаграждение реферала | 250 монет при переходе на любой платный план |
| Максимальный баланс | 5000 монет (защита от фарминга) |
| Срок действия монет | 12 месяцев с даты начисления (FIFO расходование) |
| Максимум активных рефералов | 10 одновременно (защита от схем с накруткой) |

### 8.2 Условия выплаты реферерного вознаграждения

1. Реферал перешёл по уникальной ссылке
2. Реферал зарегистрировался на новый аккаунт
3. Реферал стал платным подписчиком (любой план, не Trial)
4. Реферал удержался на платном плане ≥ 30 дней без отмены
5. Реферер не является реферером самого себя (anti-self-referral)
6. Ни реферер, ни реферал не flagged за abuse

### 8.3 На что можно потратить монеты

| Использование | Лимит | Пример |
|---|---|---|
| Скидка на подписку | Максимум 30% от месячной цены | Pro 1290₽: max 387 монет/мес |
| Оплата top-up пакета | Максимум 50% от стоимости пакета | pack_100 (490₽): max 245 монет |
| Нельзя | Вывод в деньги, перевод между аккаунтами | — |
| Нельзя | Прямая конвертация в AI-кредиты (только через top-up) | — |

### 8.4 Примеры redemption

```
Пример A — скидка на Pro:
  Баланс: 1500 монет
  Подписка Pro: 1290₽
  Максимум монет: 30% × 1290 = 387 монет
  Итого: 387₽ монетами + 903₽ картой
  Остаток монет: 1113

Пример B — оплата top-up:
  Баланс: 600 монет
  pack_300: 1190₽
  Максимум монет: 50% × 1190 = 595 монет
  Итого: 595₽ монетами + 595₽ картой
  Остаток монет: 5; получено: +300 AI кредитов
```

### 8.5 Защита от злоупотреблений

| Риск | Митигация |
|---|---|
| Само-реферал через второй аккаунт | Email + chatId проверка; мин. 7 дней разница регистрации |
| Кольцевые схемы (A→B→A) | Реферальная цепочка ≤ 1 уровня; A не получает от B |
| Массовая регистрация ботов | Telegram-аккаунт требуется для Telegram-входа; chatId уникален |
| Монеты за отменённую подписку | 30-дневный period перед выплатой реферерного вознаграждения |
| Накопление сверх лимита | Hard cap 5000 монет; сверху не начисляется |
| Монеты уничтожают маржу | Max 30% подписки → min 70% оплачивается живыми деньгами |

---

## 9. Видимость для пользователя (UX)

### 9.1 CRM — header chip

```
[⚡ 187 AI кредитов]  ← кликабельный → /app/billing
```
- Показывает: план + купленные = total
- < 20% от месячного лимита → жёлтый (`⚡ 48 кредитов`)
- 0 → красный + CTA (`⚡ 0 · Пополнить`)
- Обновление: при каждом AI-вызове + при mount страницы

### 9.2 /app/billing — страница биллинга

```
──── Ваш план ────────────────────────────────────────
Pro · 1290₽/мес
Следующее списание: 15 июня 2026
                                    [Перейти на Business]

──── AI кредиты ──────────────────────────────────────
По плану:    187 / 250   (обнулятся 15 июня)
Куплено:     100         (истекут 14 ноября 2026)
──────────────────────────────────────────────────────
Итого:       287 кредитов

──── Использование за май ────────────────────────────
Парсинг лидов:       28 × 1 кр = 28 кр
Скриншоты:            3 × 3 кр =  9 кр
Ежедневный AI:        5 × 2 кр = 10 кр
──────────────────────────────────────────────────────
Итого:               47 кредитов за май

──── Пополнить ───────────────────────────────────────
[100 кр · 490₽]  [300 кр · 1190₽]  [800 кр · 2490₽]

──── Реферальные монеты ──────────────────────────────
Баланс: 750 монет
Вы пригласили: 1 платный пользователь
               [Скопировать реферальную ссылку]
```

### 9.3 Telegram бот — /stats

```
<b>Статистика за май:</b>

🏠 Новых сделок: 8
✅ Закрытых: 2
👤 Новых клиентов: 14

⚡ AI кредитов: 187 / 250
💰 Монет: 750
```

### 9.4 Telegram Mini App — dashboard chip

```
[⚡ 187 AI]   ← маленький chip рядом с KPI в TgDashboardPage
```

### 9.5 Telegram — исчерпание баланса

```
⚠️ Недостаточно AI кредитов

Парсинг скриншота стоит 3 кредита.
Осталось: 2 кредита.

Введите описание текстом (1 кредит) или пополните баланс.

[✍️ Ввести текстом]  [⚡ Пополнить]
```

**При полном исчерпании (0 кредитов):**
```
⚡ AI кредиты исчерпаны

Месячный лимит Pro использован.
Пополните баланс или дождитесь следующего месяца (15 июня).

[⚡ Пополнить (490₽ / 100 кредитов)]  [🌐 Открыть Comisio]
```

### 9.6 Limit exhausted — CRM

```
┌─ ⚡ AI кредиты исчерпаны ─────────────────────────────┐
│                                                         │
│  Вы использовали 250 / 250 кредитов за май.            │
│  Следующий период: 15 июня 2026                         │
│                                                         │
│  [Пополнить баланс]   [Перейти на Business]            │
└─────────────────────────────────────────────────────────┘
```

---

## 10. Что должен реализовать AI-LIMITS-1 (Backend implications)

### 10.1 Стек: только Prisma/PostgreSQL

**Важно:** AI-ARCH-1 проектировал `ai_credit_accounts`, `ai_usage_ledger`, `ai_credit_purchases`, `plan_entitlements` как Supabase-таблицы. TARIFF-ARCH-1 отменяет это решение. **Все эти таблицы реализуются через Prisma.**

**Обоснование:** глобальное правило проекта — новые продуктовые данные в Prisma/PostgreSQL. Supabase legacy используется для обратной совместимости текущего `checkAiLimit`, но не расширяется.

### 10.2 Новые Prisma-модели

```prisma
model AiCreditAccount {
  id          String   @id @default(cuid())
  userId      String   @unique
  planCredits Int      @default(0)
  paidCredits Int      @default(0)
  planPeriod  String?  // "2026-06-01" — начало расчётного периода
  updatedAt   DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("ai_credit_accounts")
}

model AiUsageLedger {
  id            String   @id @default(cuid())
  userId        String
  entryType     String   // plan_grant | paid_grant | debit | refund | expire | manual_grant | manual_revoke
  credits       Int      // >0 зачисление; <0 списание
  source        String   // text_lead_parse | daily_summary | plan_reset | top_up | ...
  model         String?
  inputTokens   Int      @default(0)
  outputTokens  Int      @default(0)
  costUsd       Decimal? @db.Decimal(10, 6)
  refId         String?  // dealId, clientId, purchaseId
  reservationId String?  // связь debit → commit/refund
  createdAt     DateTime @default(now())

  @@index([userId, createdAt])
  @@index([entryType, createdAt])
  @@index([reservationId])
  @@map("ai_usage_ledger")
}

model AiCreditPurchase {
  id          String    @id @default(cuid())
  userId      String
  packageCode String    // pack_100 | pack_300 | pack_800
  credits     Int
  amountRub   Int
  paymentId   String?   // YooKassa reference; UNIQUE constraint
  status      String    @default("pending")  // pending | confirmed | refunded
  expiresAt   DateTime
  confirmedAt DateTime?
  createdAt   DateTime  @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([status])
  @@index([paymentId])
  @@map("ai_credit_purchases")
}

model PlanEntitlement {
  plan           String @id
  monthlyCredits Int
  dailyCap       Int
  rateLimitSec   Int
  modelTier      String  // economy | standard | premium

  @@map("plan_entitlements")
}

// Seed data for PlanEntitlement:
// ('free',     0,     0,  60, 'economy')
// ('trial',    100,   20, 10, 'standard')
// ('pro',      250,   30, 10, 'standard')
// ('business', 1000,  80,  5, 'premium')
```

### 10.3 Атомарность через Prisma $transaction

Вместо Supabase RPC (`FOR UPDATE`) используется `prisma.$transaction` с интерактивными транзакциями:

```typescript
// ai-credits.service.ts — reserveCredits()
export async function reserveCredits(userId: string, feature: string, credits: number): Promise<string> {
  const reservationId = randomUUID()
  
  await prisma.$transaction(async (tx) => {
    // Блокировка строки при чтении для update-конкурентности
    const [account] = await tx.$queryRaw<AiCreditAccount[]>`
      SELECT * FROM ai_credit_accounts WHERE "userId" = ${userId} FOR UPDATE
    `
    
    if (!account || (account.planCredits + account.paidCredits) < credits) {
      throw new InsufficientCreditsError(account?.planCredits ?? 0, account?.paidCredits ?? 0)
    }
    
    const fromPlan = Math.min(account.planCredits, credits)
    const fromPaid = credits - fromPlan
    
    await tx.aiCreditAccount.update({
      where: { userId },
      data: {
        planCredits: { decrement: fromPlan },
        paidCredits: { decrement: fromPaid },
      },
    })
    
    await tx.aiUsageLedger.create({
      data: {
        userId,
        entryType: 'debit',
        credits: -credits,
        source: feature,
        reservationId,
      },
    })
  })
  
  return reservationId
}
```

### 10.4 Интеграция с audit log (SEC-AUDIT-1)

Каждая операция с кредитами вызывает `auditLogFireAndForget`:

```typescript
// При успешном reserveCredits:
auditLogFireAndForget({
  eventType: 'ai.credit.debit',
  category: 'ai',
  actorUserId: userId,
  entityType: 'ai_credit_account',
  entityId: userId,
  metadata: { credits, source: feature, reservationId }
})

// При refundUsage:
auditLogFireAndForget({
  eventType: 'ai.credit.refund',
  category: 'ai',
  actorUserId: userId,
  metadata: { credits, reservationId, reason }
})

// При grantPlanCredits (renewal):
auditLogFireAndForget({
  eventType: 'ai.credit.plan_grant',
  category: 'billing',
  actorUserId: userId,
  metadata: { credits, plan, planPeriod }
})
```

### 10.5 Порядок расходования кредитов

```
1. Плановые кредиты (planCredits) — списываются первыми
2. Купленные кредиты (paidCredits) — списываются когда plancredits = 0
3. Внутри paid: FIFO по expiry (ближайший к истечению первым)
   → реализуется через ledger + expiry tracking в AiCreditPurchase
```

### 10.6 Backward compatibility с checkAiLimit

При реализации AI-LIMITS-1 `checkAiLimit` в `ai-limits.service.ts` остаётся работающим. Новый `checkBalance` из `ai-credits.service.ts` вводится параллельно. Переключение — через feature flag (SEC-FLAGS-1).

---

## 11. Риски и открытые вопросы

### 11.1 Ценовые риски

| Риск | Вероятность | Митигация |
|---|---|---|
| Слишком щедрые кредиты на Pro → низкое восприятие ценности | Средняя | A/B тест первых 20 пользователей; готовность снизить до 200 cr |
| Business 1000 кредитов — слишком много для команды | Низкая | Мониторинг avg utilization; если <40% → снизить до 700 cr |
| Anthropic повышает цены на Sonnet | Средняя | Kill switch для дорогих features; быстрый переход на Haiku |
| Пользователь не понимает "кредиты" | Высокая | Показывать конкретные примеры: "Хватит на ~250 парсингов лидов" |
| Referral coins разрушают маржу | Низкая | Hard cap 30% на подписку → минимум 70% реальных денег |

### 11.2 Операционные риски

| Риск | Вероятность | Митигация |
|---|---|---|
| Двойное списание (race condition) | Средняя | Prisma `$transaction` + `FOR UPDATE` |
| Overcharge (crash между reserve и commit) | Низкая | Reservation timeout: auto-refund через 120 сек |
| Expired credits не обнуляются | Средняя | Cron job ежедневно: проверить expiry → `entry_type: 'expire'` |
| USD/RUB курс изменился — маржа сломана | Средняя | Курс в системной настройке; пересчитывать маржу еженедельно |
| Купленные кредиты истекают незаметно | Средняя | Notification за 30 дней + за 7 дней |

### 11.3 Юридические вопросы

| Вопрос | Статус | Предложение |
|---|---|---|
| AI-кредиты = электронные деньги? | Нужна консультация | Позиция: функциональные единицы доступа к сервису; нет обратного обмена на деньги |
| Возврат при отмене подписки | Нужна политика | Остаток плановых не возвращается; купленные — нет (условия в ToS) |
| Referral coins — маркетинговый инструмент? | Нужна консультация | Coins — скидочные ваучеры; не denomianted в деньгах |
| Хранение данных о платежах | Не реализовано | Payment data хранится у YooKassa; в системе — только payment_id |

### 11.4 Открытые вопросы

1. **Early-access скидка:** предлагать ли первым 50 пользователям скидку 50% на 3 месяца?
2. **Annual plan:** годовая подписка с 20% скидкой — добавить ли сразу?
3. **Trial to paid conversion:** какой конверсии ожидать? 20% — оптимистично для B2B SaaS
4. **Когда пересматривать тариф:** после 100 платных пользователей или при изменении COGS >30%

---

## 12. Следующие задачи и план реализации

### 12.1 Приоритизированный список

| # | Код | Задача | Зависимость | Приоритет |
|---|---|---|---|---|
| 1 | **TARIFF-ARCH-1** | Этот документ ✅ | SEC-AUDIT-1 | done |
| 2 | **AI-LIMITS-1** | Prisma AI credit account + ledger + ai-credits.service.ts | TARIFF-ARCH-1 | P1 |
| 3 | **AI-LIMITS-2** | Видимость баланса: CRM chip, /app/billing, Mini App, bot /stats | AI-LIMITS-1 | P1 |
| 4 | **BILLING-CREDITS-1** | Top-up пакеты + YooKassa + webhook idempotency | AI-LIMITS-1 | P2 |
| 5 | **REF-ARCH-1** | Referral coins архитектура (детали) | BILLING-CREDITS-1 | P2 |

### 12.2 Что меняет AI-LIMITS-1 относительно текущего next-execution-plan

- AI-LIMITS-1 теперь использует **Prisma**, не Supabase → нужна новая миграция additive (как SEC-AUDIT-1)
- Добавляет 4 Prisma модели: `AiCreditAccount`, `AiUsageLedger`, `AiCreditPurchase`, `PlanEntitlement`
- `ai-credits.service.ts` заменяет старый `ai-limits.service.ts` постепенно (backward compatible)

### 12.3 git add команды (после создания файлов)

```bash
# Этот документ
git add ai-workspace/decisions/pricing-ai-credits-architecture.md

# Плановые файлы (обновлённые)
git add ai-workspace/tasks-drafts/backlog.md
git add ai-workspace/tasks-drafts/next-execution-plan.md
git add ai-workspace/tasks-drafts/product-roadmap.md
```

---

## Связанные документы

- [ai-usage-credits-architecture.md](ai-usage-credits-architecture.md) — AI-ARCH-1: архитектура credits, intake router (pricing section superseded)
- [ai-admin-control-center-architecture.md](ai-admin-control-center-architecture.md) — ADMIN-AI-1: admin dashboard
- [product-safety-ops-architecture.md](product-safety-ops-architecture.md) — SEC-OPS-1: security, audit log
- [backlog.md](../tasks-drafts/backlog.md) — BL-053 (этот документ), BL-036 обновлён
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — порядок выполнения
