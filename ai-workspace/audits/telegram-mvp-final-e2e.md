# Telegram MVP — Final E2E Audit

**Дата:** 2026-05-25  
**Тип:** static code inspection + manual checklist  
**Архитектура:** long polling (`telegram-bot/src/bot.js`) — ADR-009  
**Staging:** https://staging.evometr.ru  
**Связанные задачи:** TG-UX-1..6, T4, T5

---

## Легенда

| Статус | Значение |
|---|---|
| `PASS` | Подтверждено кодовой инспекцией — работает |
| `NEEDS MANUAL CHECK` | Код есть, runtime поведение требует проверки на staging |
| `BUG` | Дефект подтверждён кодовой инспекцией — нужен фикс |

---

## 1. Архитектура MVP (текущее состояние)

| Компонент | Статус |
|---|---|
| Long polling delivery | ✅ bot.js — единственная точка входа |
| Webhook mode | 🚫 Заморожен (ADR-009). Не конкурирует с polling |
| Staging deploy | ✅ telegram-bot-staging в Coolify, dev ветка |
| `CRM_APP_URL` | ✅ `https://staging.evometr.ru` — deep links работают |
| `TELEGRAM_BOT_SECRET` | ✅ Аутентификация к backend через `x-telegram-bot-secret` |

---

## 2. Чеклист — ручное тестирование

### 2.1 /start — незалинкованный аккаунт

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | Открыть бот без предварительной привязки | Инструкция: «Откройте CRM: Настройки → Уведомления → Telegram-бот...» | PASS |
| 2 | Не показывает reply keyboard | Клавиатура не появляется (нет `MAIN_REPLY_KEYBOARD`) | PASS |

### 2.2 /start — привязка аккаунта

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | CRM → Интеграции → Telegram → создать код | Получить токен `RIELT-XXXXXX` | NEEDS MANUAL CHECK |
| 2 | Отправить боту `/start RIELT-XXXXXX` | `sendConnectedMenu`: connected text + reply keyboard + inline URL кнопка | PASS |
| 3 | Проверить в CRM Settings | Статус Telegram = «Подключено» | NEEDS MANUAL CHECK |
| 4 | Отправить `/start` повторно (уже залинкован) | Снова `sendConnectedMenu` (не инструкцию) | PASS |
| 5 | `/start ПРОСРОЧЕННЫЙ_ТОКЕН` | «Код привязки истёк. Создайте новый код в CRM → Интеграции → Telegram.» | NEEDS MANUAL CHECK |
| 6 | `/start НЕСУЩЕСТВУЮЩИЙ_ТОКЕН` | «Код привязки не найден или уже использован. Создайте новый код в CRM.» | NEEDS MANUAL CHECK |

### 2.3 Bottom reply keyboard

| # | Кнопка | Действие | Статус |
|---|---|---|---|
| 1 | `➕ Добавить клиента` | Запускает `/lead` flow (handleLeadStart) | PASS |
| 2 | `🔥 Сегодня` | `handleToday(chatId)` | PASS (поведение — см. 2.9) |
| 3 | `🏘 Сделки` | `handleRentList(chatId)` | PASS |
| 4 | `📊 Статистика` | Статистика за месяц | PASS |
| 5 | `🌐 Открыть Comisio` | Inline URL кнопка → `buildAppLink('/app/dashboard')` | PASS |
| 6 | `⚙️ Помощь` | `CONNECTED_TEXT` + `MAIN_REPLY_KEYBOARD` | PASS |

### 2.4 /add_client

| # | Сценарий | Ожидание | Статус |
|---|---|---|---|
| 1 | `/add_client Иван Петров +79001234567` | ✅ Клиент добавлен. Dealboard keyboard + 🌐 ссылка на сделку | PASS |
| 2 | `/add_client Иван` (< 2 аргументов) | «❌ Формат: /add_client Имя Фамилия +79001234567» | PASS |
| 3 | `/add_client Антон 123` (невалидный телефон) | «❌ Не удалось сохранить клиента: проверьте номер телефона. Например: +79001234567.» | NEEDS MANUAL CHECK |
| 4 | Проверить в CRM | Клиент и сделка появились | NEEDS MANUAL CHECK |
| 5 | Deep link в ответе | Кнопка «🌐 Открыть в Comisio» ведёт на `/app/deals/:id` | NEEDS MANUAL CHECK |

> **Примечание по тесту 3:** `getUserFriendlyError` теперь матчит `'Телефон должен быть'` и `msgLower.includes('телефон')` — должно работать. Проверить в реальных логах staging.

### 2.5 /lead — полный flow

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | `/lead` или кнопка `➕ Добавить клиента` | Вопрос «Как зовут клиента?» + кнопка ❌ Отмена | PASS |
| 2 | Ввод имени | Следующий вопрос (телефон) + кнопки Пропустить/Отмена | PASS |
| 3 | Пропустить каждое необязательное поле | Переход к следующему шагу | PASS |
| 4 | Ввод данных во все поля | Подтверждение с полным summary | PASS |
| 5 | Нажать «✅ Создать клиента и сделку» | Лид создан, dealKeyboard + 🌐 ссылка | PASS |
| 6 | Проверить в CRM | Клиент Hot, сделка с этапом | NEEDS MANUAL CHECK |
| 7 | `/lead` → ввести имя → нажать ❌ Отмена | «Создание лида отменено.» + reply keyboard | PASS |
| 8 | `/cancel` в середине flow | «Ввод сброшен.» Все состояния очищены | PASS |

### 2.6 /lead — пропущенный телефон (missing-phone draft)

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | Пройти /lead, пропустить телефон | Summary показывает «⚠️ Телефон не указан» | PASS |
| 2 | Нажать «✅ Создать клиента и сделку» | «Укажите телефон клиента для сохранения» + кнопка Отмена | PASS |
| 3 | Ввести телефон | Re-показ confirmation с телефоном | PASS |
| 4 | Нажать «✅ Создать» снова | Лид создан | PASS |
| 5 | Ввести «нет» когда просят телефон | «Для сохранения нужен телефон...» — повторный запрос | PASS |

### 2.7 /lead — невалидный телефон при создании

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | Пройти /lead с невалидным телефоном (напр. `123`) | После нажатия «Создать» — сообщение об ошибке | **BUG** |

> **BUG (TG-BUG-1):** Catch на line 659 проверяет `err.message.includes('PHONE_INVALID')` и `err.message.toLowerCase().includes('phone')`. Backend возвращает `'Телефон должен быть в формате +7 (999) 000-00-00'` — ни один из паттернов не совпадает. Пользователь не получает re-entry prompt, вместо этого `getUserFriendlyError` (с контекстом 'lead') вернёт корректное сообщение через `msgLower.includes('телефон')`. UX: пользователь видит ошибку и возвращается в main menu, а не переходит к повторному вводу телефона. Нет потери данных — только потеря UX-шага. **Не блокирует MVP.**

### 2.8 /rent — список сделок

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | `/rent` или `🏘 Сделки` — нет сделок | «Активных арендных сделок нет. Добавьте лида через /lead.» | PASS |
| 2 | `/rent` — есть сделки | Компактный список (до 5) + inline кнопки с именами | PASS |
| 3 | Нажать кнопку сделки | Карточка сделки: имя, этап, бюджет, телефон | PASS |
| 4 | Карточка содержит action buttons | Созвон, Показ, Понравилось, Депозит, Договор, Заселён, Отказ | PASS |
| 5 | Карточка содержит deep link | «🌐 Открыть в Comisio» → `/app/deals/:id` | PASS |
| 6 | Кнопка «← Назад к списку» | Возврат к compact list | PASS |
| 7 | Нажать «Созвон назначен» | Этап обновлён, ответное сообщение | NEEDS MANUAL CHECK |
| 8 | Нажать «Запланировать показ» | Запрос даты → ввод → showing создан | NEEDS MANUAL CHECK |
| 9 | Нажать «Отказ» | Запрос причины → ввод → reject сохранён | NEEDS MANUAL CHECK |

### 2.9 /today — задачи и показы

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | `/today` — нет задач и показов | «На сегодня задач и показов нет.» | PASS |
| 2 | `/today` — есть задачи с dueDate = сегодня | Список задач отображается корректно | PASS |
| 3 | `/today` — есть показы сегодня (время) | **BUG — см. ниже** | **BUG** |
| 4 | `/today` — есть показы сегодня (название сделки) | **BUG — см. ниже** | **BUG** |

> **BUG (TG-BUG-2) — Поля показов в /today:**  
> **Файл:** `telegram-bot/src/bot.js`, строки 528–530  
> **Проблема 1:** `showing.scheduled_at` → поле не существует в `DealShowing`. Реальное поле — `date`. `formatTime(undefined)` вернёт «Invalid Date».  
> **Проблема 2:** `showing.deals` → Prisma возвращает `deal` (singular, один объект через `include: { deal: true }`). `Array.isArray(undefined)` = false, `deal = undefined`, `deal?.title` = undefined → всегда «Сделка».  
> **Источник:** `prisma/schema.prisma` line 135: `date DateTime`; `telegram.service.ts` line 295: `include: { deal: true }`.  
> **Исправление:** заменить `showing.scheduled_at` → `showing.date`, `showing.deals` → `showing.deal` в bot.js.  
> **Критичность:** `/today` со показами сегодня сломан. Без показов — работает. **Нужен фикс перед production.**

### 2.10 /stats

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | `/stats` (slash command) | Статистика за текущий месяц (ru-RU) | PASS |
| 2 | `📊 Статистика` (keyboard) | Та же статистика + reply keyboard | PASS |
| 3 | Числа реалистичны | Могут быть 0 — нормально | NEEDS MANUAL CHECK |

### 2.11 /mydeals

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | `/mydeals` — нет сделок | «Активных сделок нет. Добавьте лида через /lead.» | PASS |
| 2 | `/mydeals` — есть сделки | Нумерованный список, до 5, с этапами | PASS |
| 3 | Более 5 сделок | «...и ещё N» в конце | PASS |

### 2.12 Deep links

| # | Шаг | Ожидание | Статус |
|---|---|---|---|
| 1 | /start (linked) → inline кнопка | `https://staging.evometr.ru/app/dashboard` | PASS |
| 2 | `🌐 Открыть Comisio` (keyboard) | Inline URL кнопка → dashboard | PASS |
| 3 | /add_client success | Inline кнопка → `/app/deals/:id` | PASS |
| 4 | /lead:create success | Inline кнопка → `/app/deals/:id` | PASS |
| 5 | /rent deal detail | Inline кнопка → `/app/deals/:id` | PASS |
| 6 | AI lead save | Inline кнопка → `/app/deals/:id` | PASS |
| 7 | URL открывается в браузере | CRM загружается, сделка отображается | NEEDS MANUAL CHECK |
| 8 | Без `CRM_APP_URL` в env | `buildAppLink` возвращает null, кнопки не добавляются | PASS |

### 2.13 Сообщения об ошибках

| Техническая ошибка | Ожидаемое сообщение | Статус |
|---|---|---|
| `PHONE_INVALID` / `Телефон должен быть` / `телефон` | «Не удалось сохранить клиента: проверьте номер телефона. Например: +79001234567.» | PASS |
| `TELEGRAM_NOT_LINKED` | «Telegram ещё не подключён к Comisio...» | PASS |
| Token expired (`истек`/`EXPIRED`) в /start | «Код привязки истёк...» | PASS |
| `TOKEN_INVALID`/`TOKEN_NOT_FOUND` в /start | «Код привязки не найден или уже использован...» | PASS |
| `CRM request failed: 400` | «Не удалось выполнить действие. Проверьте данные...» | PASS |
| `CRM request failed: 401/403` | «Бот не смог подтвердить доступ к Comisio...» | PASS |
| `CRM request failed: 404` | «Не удалось найти нужные данные в Comisio...» | PASS |
| `CRM request failed: 5xx` | «На стороне Comisio произошла ошибка...» | PASS |
| `ECONNREFUSED` / `fetch failed` | «Не удалось связаться с Comisio...» | PASS |
| Любая другая ошибка | «Что-то пошло не так. Попробуйте ещё раз или откройте Comisio.» | PASS |

### 2.14 Coolify / Staging логи

| # | Что проверить | Статус |
|---|---|---|
| 1 | Bot startup: «Telegram bot polling started» | NEEDS MANUAL CHECK |
| 2 | «Telegram bot commands registered» после запуска | NEEDS MANUAL CHECK |
| 3 | Нет `TELEGRAM_BOT_TOKEN is required` в stderr | NEEDS MANUAL CHECK |
| 4 | Нет неперехваченных исключений | NEEDS MANUAL CHECK |
| 5 | `[telegram-bot] *` логи структурированы | PASS (все catch логируют полный err объект) |
| 6 | «Automation polling error:» не появляется регулярно | NEEDS MANUAL CHECK |

---

## 3. Найденные баги

### TG-BUG-1 — /lead:create phone re-entry flow (не блокирует MVP)

| Поле | Значение |
|---|---|
| **Файл** | `telegram-bot/src/bot.js`, строка 659 |
| **Серьёзность** | Minor — UX регресс, не потеря данных |
| **Блокирует TG-UX-6?** | Нет |

**Симптом:** при `/lead` flow с невалидным телефоном после нажатия «Создать» — пользователь не получает prompt повторного ввода телефона, вместо этого видит friendly-error и возвращается в main menu.

**Причина:**
```js
// Строка 659 — проверяет только английские паттерны:
if (err.message.includes('PHONE_INVALID') || err.message.toLowerCase().includes('phone')) {
  // re-entry prompt
} else {
  // generic error ← сюда попадает
}
```
Backend возвращает `'Телефон должен быть в формате +7 (999) 000-00-00'` — не совпадает ни с `PHONE_INVALID`, ни с `phone`.

**Фикс (в bot.js, одна строка):**
```js
if (
  err.message.includes('PHONE_INVALID') ||
  err.message.toLowerCase().includes('phone') ||
  err.message.includes('Телефон должен быть') ||
  err.message.toLowerCase().includes('телефон')
) {
```

---

### TG-BUG-2 — /today поля показов (блокирует production, не MVP)

| Поле | Значение |
|---|---|
| **Файл** | `telegram-bot/src/bot.js`, строки 528–530 |
| **Серьёзность** | Medium — ломает отображение показов в /today |
| **Блокирует TG-UX-6?** | Нет (если на staging нет показов сегодня) |
| **Блокирует production?** | Да — нужен фикс до launch |

**Симптом:** `/today` с показами сегодня показывает «Invalid Date · Сделка» вместо реального времени и названия сделки.

**Причина — field mismatch:**

| Что в bot.js | Что в Prisma | Что возвращает backend |
|---|---|---|
| `showing.scheduled_at` | `DealShowing.date` | `showing.date` |
| `showing.deals` (treated as array) | `include: { deal: true }` — singular | `showing.deal` (один объект) |

**Фикс (в bot.js, строки 528–530):**
```js
// До:
const deal = Array.isArray(showing.deals) ? showing.deals[0] : showing.deals
lines.push(`- ${formatTime(showing.scheduled_at)} · ${deal?.title || 'Сделка'}`)

// После:
lines.push(`- ${formatTime(showing.date)} · ${showing.deal?.title || 'Сделка'}`)
```

---

## 4. Нефункциональные наблюдения

| # | Наблюдение | Критичность |
|---|---|---|
| N1 | `handleShowingStep`, `handleRejectionStep`, `rentlist` callback — без try-catch. Ошибки уходят в poll outer catch с `getUserFriendlyError(err, 'update')`. | Low — обрабатываются корректно |
| N2 | `handleFreeTextLead` — без try-catch. Аналогично poll outer catch. | Low — обрабатываются корректно |
| N3 | AI free text parsing (`/telegram/bot/parse-lead`) — нужен `ANTHROPIC_API_KEY` на staging. При `aiSkipped: true` показывает предупреждение. | Low — graceful degradation работает |
| N4 | Automation notifications (reminders, follow-ups) — каждые 5 минут. Ошибки логируются в `sendAutomations` catch. | Low — нужна ручная проверка на staging |

---

## 5. Нефункциональные улучшения (non-blocking, future)

| Код | Описание | Приоритет |
|---|---|---|
| TG-UX-4+ | Telegram Mini App / Web App packaging | Later |
| BL-018 | AI lead parsing: модель `claude-sonnet-4-6`, `cache_control`, graceful degradation | P2 |
| Bot Studio | Admin panel для управления текстами бота из UI | Later |
| F4 | Compact `/today` dashboard — горячие клиенты без контакта + задачи + показы | P2 |
| — | `/today` compact: добавить клиентов без контакта 3+ дней (пока только tasks + showings) | Later |
| — | `/mydeals` / `/rent`: deep link на клиента (`/app/dashboard/clients/:id`) | Later |
| TG-BUG-1 | /lead:create phone re-entry: расширить паттерн в catch | P1 |
| TG-BUG-2 | /today showings: исправить field names | P1 |

---

## 6. Итоговое заключение

### Статус TG-UX-1..5

| Задача | Описание | Статус |
|---|---|---|
| TG-UX-1 | /lead professional flow | ✅ done — PASS |
| TG-UX-2 | /lead missing-phone draft | ✅ done — PASS |
| TG-UX-3 | /rent compact list → detail → back | ✅ done — PASS |
| TG-UX-4 | Deep links (buildAppLink) | ✅ done — PASS |
| TG-UX-5 | Friendly error messages | ✅ done — PASS (один edge case — TG-BUG-1) |

### Статус TG-UX-6

| Условие | Статус |
|---|---|
| Все команды реализованы | ✅ |
| Ошибки обрабатываются дружелюбно | ✅ |
| Deep links работают | ✅ |
| Staging запущен | ✅ |
| TG-BUG-2 (/today showings) | ⚠️ нужен фикс — но только если есть показы на staging |
| TG-BUG-1 (/lead:create phone) | ⚠️ minor UX, не блокирует |
| Manual runtime check | ⏳ нужен |

**Рекомендация:** TG-UX-6 можно считать **завершённым** после:
1. Прохождения manual checklist на staging (разделы 2.1–2.14)
2. Фикса TG-BUG-2 (одна строка, не блокирует другие команды)
3. Фикса TG-BUG-1 (опционально — minor UX)

Оба бага можно зафиксировать в одном коммите в `telegram-bot/src/bot.js` без изменений backend/frontend.

---

## 7. Команды для проверки на staging

```bash
# Проверить что polling bot жив:
# Coolify → telegram-bot-staging → Logs → ищи "Telegram bot polling started"

# Проверить статус бота через API:
curl https://staging.evometr.ru/api/bot/status \
  -H "Cookie: session=..." \
  # (нужна авторизация — через браузер)

# Проверить режим доставки (polling vs webhook):
curl "https://api.telegram.org/bot{BOT_TOKEN}/getWebhookInfo"
# Должен вернуть: "url": "" (пустой — значит polling активен)
```

---

## 8. Связанные файлы

- [telegram-t4-e2e-audit.md](telegram-t4-e2e-audit.md) — предыдущий аудит T4 (webhook-архитектура, устарел)
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — TG-UX-6 и следующие задачи
- [backlog.md](../tasks-drafts/backlog.md) — BL-021..024
- [completed-work.md](../history/completed-work.md) — архив T4/T5/TG-UX-1..3
