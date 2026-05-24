# Telegram T4 — E2E Audit & Test Plan

**Дата:** 2026-05-22  
**Тип:** audit-only, без изменений кода  
**Статус:** ready for E2E testing (с оговорками — см. раздел 6)  
**Связанная задача:** T4 в `ai-workspace/tasks-drafts/next-execution-plan.md`

---

## Ключевое открытие перед тестированием

**В проекте существуют ДВА независимых бот-систем:**

| Система | Файл | Механизм | Команды |
|---|---|---|---|
| **Polling bot** | `telegram-bot/src/bot.js` | Long polling (getUpdates) | `/start`, `/lead`, `/today`, `/rent`, `/cancel` |
| **Webhook handler** | `backend/src/services/telegram.service.ts::handleBotWebhook` | Webhook `POST /api/telegram/webhook` | `/start`, `/mydeals`, `/stats`, `/add_client`, `/help` |

**T4 команды (`/mydeals`, `/stats`, `/add_client`) реализованы только в webhook-обработчике.**  
В `bot.js` этих команд нет — если бот работает в режиме polling, эти команды вернут дефолтный текст.

> **Критично:** Telegram не позволяет одновременно использовать polling и webhook для одного токена.  
> При регистрации webhook — polling (`getUpdates`) перестаёт работать и наоборот.  
> Для E2E теста T4 — бот должен работать **только в режиме webhook**, не через `bot.js`.

---

## 1. Где реализована каждая команда

### `/mydeals`

**Файл:** `backend/src/services/telegram.service.ts`, строки 516–528

```
handleBotWebhook(update)
  → text === '/mydeals'
  → listActiveRentDealsForChat(chatId)
    → findSettingsByChatId(chatId)        ← ищет UserSettings по telegramChatId
    → dealsService.listDeals(userId)       ← Prisma + Supabase ветки
    → filter: dealType=rent, stage≠move_in/rejected, .slice(0,10)
  → sendTelegramMessage(chatId, ...)      ← текстовый список, топ 5
```

### `/stats`

**Файл:** `backend/src/services/telegram.service.ts`, строки 531–551

```
handleBotWebhook(update)
  → text === '/stats'
  → findSettingsByChatId(chatId)
  → prisma.deal.count({ userId, createdAt >= startOfMonth })
  → prisma.deal.count({ userId, closedAt >= startOfMonth })
  → prisma.client.count({ userId, createdAt >= startOfMonth })
  → sendTelegramMessage(chatId, текст статистики)
```

### `/add_client`

**Файл:** `backend/src/services/telegram.service.ts`, строки 554–589

```
handleBotWebhook(update)
  → text.startsWith('/add_client')
  → findSettingsByChatId(chatId)
  → parse args: last token = phone, rest = fullName
  → TELEGRAM_PHONE_RE.test(phone)        ← валидация формата
  → prisma.client.create({               ← ПРЯМОЙ вызов Prisma (не через clientsService!)
      userId, fullName, phone,
      email: 'telegram-{ts}@rieltcrm.local',
      status: 'Hot',
      notes: 'Добавлен через Telegram-бот'
    })
  → sendTelegramMessage(chatId, 'Клиент добавлен...')
```

---

## 2. Полный флоу каждой команды

### Входная точка для всех команд

```
Пользователь → Telegram API
  → Telegram сервер → POST /api/telegram/webhook (backend)
  → telegramWebhookAuthorized(req)       ← проверяет x-telegram-bot-api-secret-token
  → res.sendStatus(200)                   ← 200 немедленно
  → telegramService.handleBotWebhook(body)
  → match text → вызов нужного пути
```

### `/mydeals` — полный флоу

```
Telegram user: /mydeals
  ↓
POST /api/telegram/webhook
  ↓ telegramWebhookAuthorized: x-telegram-bot-api-secret-token === TELEGRAM_BOT_SECRET
  ↓ res.sendStatus(200)
  ↓ handleBotWebhook({ message: { chat: {id}, text: '/mydeals' } })
  ↓ listActiveRentDealsForChat(chatId)
  ↓   findSettingsByChatId(chatId)
  ↓     prisma.userSettings.findFirst({ where: { telegramChatId: chatId } })
  ↓     → throws TELEGRAM_NOT_LINKED если не найден
  ↓   dealsService.listDeals(userId)
  ↓     фильтр: dealType='rent', stage≠'move_in','rejected'
  ↓     .slice(0, 10)
  ↓ .slice(0, 5) → форматированный список
  ↓ sendTelegramMessage(chatId, '📋 Ваши активные сделки:\n1. ...')
  ↓   fetch https://api.telegram.org/bot{TOKEN}/sendMessage
  ↓
Пользователь видит список сделок в Telegram
```

### `/stats` — полный флоу

```
Telegram user: /stats
  ↓
POST /api/telegram/webhook → authorized → handleBotWebhook
  ↓ findSettingsByChatId(chatId)
  ↓ startOfMonth = new Date(year, month, 1)
  ↓ [параллельно]
    prisma.deal.count({ userId, createdAt >= startOfMonth })
    prisma.deal.count({ userId, closedAt >= startOfMonth })   ← ⚠️ closedAt может быть null
    prisma.client.count({ userId, createdAt >= startOfMonth })
  ↓ sendTelegramMessage(chatId, '📊 Статистика за {month}:\n...')
  ↓
Пользователь видит статистику за текущий месяц
```

### `/add_client` — полный флоу

```
Telegram user: /add_client Иван Петров +79001234567
  ↓
POST /api/telegram/webhook → authorized → handleBotWebhook
  ↓ findSettingsByChatId(chatId)
  ↓ args = 'Иван Петров +79001234567', parts = ['Иван', 'Петров', '+79001234567']
  ↓ phone = parts.at(-1) = '+79001234567'
  ↓ fullName = 'Иван Петров'
  ↓ TELEGRAM_PHONE_RE.test(phone)  ✅ или ❌
  ↓ prisma.client.create({ userId, fullName, phone, email, status:'Hot', notes })
  ↓ sendTelegramMessage(chatId, '✅ Клиент Иван Петров добавлен. Статус: Горячий 🔥')
  ↓
Клиент создан в БД, пользователь видит подтверждение
```

---

## 3. Переменные окружения

### Backend (`backend/.env`)

| Переменная | Назначение | Обязательна для T4 |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Токен бота (BotFather). Нужен для `sendTelegramMessage` | **Да** |
| `TELEGRAM_BOT_SECRET` | Секрет для аутентификации webhook (любая строка). Должен совпадать с заголовком от Telegram | **Да** |
| `TELEGRAM_BOT_USERNAME` | Имя бота без @. Нужно для `getConnectionStatus` и `createLinkToken` ответа | Желательно |

### Telegram-bot (`telegram-bot/.env`)

| Переменная | Назначение | Нужна для T4 |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Тот же токен | Только если polling |
| `TELEGRAM_BOT_SECRET` | Тот же секрет | Только если polling |
| `CRM_API_URL` | URL backend API (default: `http://127.0.0.1:5001/api`) | Только если polling |

> **Для T4 webhook-тестирования `telegram-bot/src/bot.js` должен быть остановлен.**

---

## 4. Аутентификация и безопасность

### Как бот аутентифицируется к backend

**Для webhook (T4):**
```
Telegram → POST /api/telegram/webhook
  Header: x-telegram-bot-api-secret-token: {TELEGRAM_BOT_SECRET}

telegramWebhookAuthorized():
  secret = process.env.TELEGRAM_BOT_SECRET?.trim()
  if (!secret) return false           ← безопасно: без secret → всегда 401
  return header === secret
```

**Для bot-endpoints (`/bot/*`):**
```
bot.js → POST /api/telegram/bot/link
  Header: x-telegram-bot-secret: {TELEGRAM_BOT_SECRET}

hasBotAccess():
  return Boolean(secret && header === secret)  ← безопасно: без secret → false
```

> **Вывод:** оба механизма безопасны. Если `TELEGRAM_BOT_SECRET` не задан → всегда отказ.

### Как chatId привязывается к пользователю

```
1. Пользователь открывает Settings → Telegram
2. POST /api/telegram/link-token → createLinkToken(userId)
   → создаёт TelegramLinkToken { token: 'RIELT-XXXXXX', expiresAt: now+10min }
   → возвращает command: '/start RIELT-XXXXXX'
3. Пользователь отправляет '/start RIELT-XXXXXX' боту
4. handleBotWebhook → text.startsWith('/start')
   → linkChatByToken(token, { chatId, ... })
   → prisma.$transaction:
     UserSettings.upsert({ userId, telegramChatId: chatId })
     TelegramLinkToken.update({ usedAt: new Date() })
5. sendTelegramMessage: '✅ Telegram успешно подключён'
```

### Что происходит если chatId не привязан

| Команда | Поведение |
|---|---|
| `/mydeals` | `catch {}` → sendTelegramMessage: «Telegram не привязан» (ошибка не логируется) |
| `/stats` | Аналогично |
| `/add_client` | `catch` проверяет `msg === 'TELEGRAM_NOT_LINKED'` → специфичное сообщение |
| `/start` без токена | Инструкция как подключиться |

### Что может вернуть 401/403

| Сценарий | Ответ |
|---|---|
| `TELEGRAM_BOT_SECRET` не задан в backend | `401 { error: 'Unauthorized' }` (немедленно) |
| Заголовок `x-telegram-bot-api-secret-token` не совпадает | `401 { error: 'Unauthorized' }` |
| Bot-endpoints: `x-telegram-bot-secret` не совпадает | `401 { error: 'Telegram bot is not authorized' }` |

---

## 5. E2E Test Checklist

### Предусловия

- [ ] Backend запущен: `npm run dev --workspace backend`
- [ ] `backend/.env` содержит: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `TELEGRAM_BOT_USERNAME`
- [ ] Webhook зарегистрирован у Telegram (см. команду ниже)
- [ ] `telegram-bot/src/bot.js` (polling) **остановлен** — иначе команды конфликтуют
- [ ] У тестируемого пользователя есть аккаунт в CRM
- [ ] Telegram подключён через Settings (chatId записан в `UserSettings.telegramChatId`)

**Зарегистрировать webhook (curl):**
```bash
curl -X POST "https://api.telegram.org/bot{BOT_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-domain.com/api/telegram/webhook",
    "secret_token": "{TELEGRAM_BOT_SECRET}",
    "allowed_updates": ["message", "callback_query"]
  }'
# Ответ: {"ok":true,"result":true,"description":"Webhook was set"}
```

**Проверить webhook:**
```bash
curl "https://api.telegram.org/bot{BOT_TOKEN}/getWebhookInfo"
```

**Для локального тестирования — ngrok:**
```bash
ngrok http 5001
# Затем использовать https URL от ngrok как webhook URL
```

### Тестовые данные

| Данные | Что нужно |
|---|---|
| Telegram аккаунт | Реальный аккаунт, не бот |
| CRM пользователь | Зарегистрированный, с привязанным chatId |
| Активные сделки | Хотя бы 1 сделка типа `rent` со stage ≠ `move_in`/`rejected` (для `/mydeals`) |
| Статистика | Не нужны специальные данные — месяц может быть нулевой |

### Тест 1 — Telegram не привязан (негативный)

```
Шаг 1: Убедиться что UserSettings.telegramChatId = null для тестового userId
Шаг 2: Отправить боту: /mydeals
Ожидание: бот отвечает '❌ Telegram не привязан к CRM...'
```

### Тест 2 — Привязка через /start

```
Шаг 1: В CRM Settings → Notifications → Telegram → нажать "Подключить"
Шаг 2: Получить токен вида RIELT-XXXXXX
Шаг 3: Отправить боту: /start RIELT-XXXXXX
Ожидание: бот отвечает '✅ Telegram успешно подключён к RieltCRM!'
Проверить в БД: SELECT telegramChatId FROM user_settings WHERE user_id = '{userId}'
  → должно содержать реальный chatId
Проверить в CRM Settings: статус Telegram = 'Подключено'
```

### Тест 3 — /mydeals (нет сделок)

```
Предусловие: chatId привязан, нет активных rent-сделок
Сообщение: /mydeals
Ожидание: бот отвечает '📋 Активных сделок нет.'
```

### Тест 4 — /mydeals (есть сделки)

```
Предусловие: chatId привязан, есть 1+ активная rent-сделка
Сообщение: /mydeals
Ожидание: бот отвечает '📋 Ваши активные сделки:\n1. {title} — {stage} ({clientName})\n...'
Проверить: список содержит только rent-сделки (не buy/sell), не move_in, не rejected
```

### Тест 5 — /stats

```
Предусловие: chatId привязан
Сообщение: /stats
Ожидание: бот отвечает '📊 Статистика за {month}:\n🏠 Новых сделок: N\n✅ Закрытых: M\n👤 Новых клиентов: K'
Проверить:
  - Месяц соответствует текущему (ru-RU локаль)
  - Числа реальные (могут быть 0 — нормально)
  - closedAt: если сделки закрывались через CRM — число M > 0
```

### Тест 6 — /add_client (валидный формат)

```
Предусловие: chatId привязан
Сообщение: /add_client Иван Петров +79001234567
Ожидание: бот отвечает '✅ Клиент Иван Петров добавлен.\nСтатус: Горячий 🔥\nИщем подходящие объекты...'
Проверить в CRM:
  - Клиент 'Иван Петров' появился в списке
  - status = 'Hot'
  - notes = 'Добавлен через Telegram-бот'
  - email = 'telegram-{ts}@rieltcrm.local'
Проверить в БД: SELECT * FROM clients WHERE full_name = 'Иван Петров' AND user_id = '{userId}'
```

### Тест 7 — /add_client (невалидный телефон)

```
Сообщение: /add_client Иван Петров 8-900-123-45-67
Ожидание: бот отвечает '❌ Телефон должен быть в формате +7 (999) 999-99-99\nПример: /add_client Иван Петров +79001234567'
Проверить: клиент НЕ создан в БД
```

### Тест 8 — /add_client (неполный формат)

```
Сообщение: /add_client Иван
Ожидание: бот отвечает '❌ Формат: /add_client Имя Фамилия +79001234567'
```

### Тест 9 — /help

```
Сообщение: /help
Ожидание: бот отвечает список команд с описанием
Проверить: упомянуты /mydeals, /stats, /add_client
```

### Тест 10 — /start с истёкшим токеном

```
Шаг 1: Создать токен, подождать 11 минут (или вручную поменять expiresAt в БД)
Шаг 2: Отправить /start {истёкший_токен}
Ожидание: '⏰ Код привязки истёк. Создайте новый в настройках CRM.'
```

### Где проверять результаты

| Тест | Где проверить |
|---|---|
| Привязка chatId | БД: `SELECT telegram_chat_id FROM user_settings WHERE user_id = '{id}'` |
| Создание клиента | CRM `/app/clients` или БД: `SELECT * FROM clients WHERE notes LIKE '%Telegram%'` |
| Backend логи | `stdout` backend процесса или winston logs |
| Webhook статус | `curl .../getWebhookInfo` |

### Логи для инспекции

```bash
# Backend stdout при входящем webhook:
# '[TG WEBHOOK] received: {...}' — если логирование добавлено
# '[TG WEBHOOK] unauthorized request' — если secret не совпадает

# Если логов нет от webhook — проверить:
# 1. Webhook зарегистрирован?
# 2. URL доступен снаружи?
# 3. TELEGRAM_BOT_SECRET в backend совпадает с registered secret?
```

---

## 6. Список рисков

### R1 — Конфликт polling и webhook (КРИТИЧЕСКИЙ)

**Описание:** `telegram-bot/src/bot.js` работает в режиме long polling. Если он запущен параллельно с webhook-режимом, Telegram не доставляет одни и те же обновления в обе системы — они конкурируют.  
**Симптом:** `/mydeals` возвращает дефолтный текст вместо списка сделок (polling bot отвечает раньше).  
**Проверка:** `getWebhookInfo` — если `url` заполнен, webhook активен. Если polling bot запущен при активном webhook → `getUpdates` вернёт ошибку о конфликте.  
**Действие:** для E2E T4 — остановить `telegram-bot/src/bot.js` процесс перед тестированием.

### R2 — `/add_client` обходит service layer

**Описание:** команда вызывает `prisma.client.create` напрямую, не через `clientsService.createClient`.  
**Следствие 1:** `newClientNotification` НЕ срабатывает (нет Telegram-уведомления о новом клиенте).  
**Следствие 2:** service-level Zod-валидация не применяется (но есть regex-проверка телефона).  
**Следствие 3:** будущие изменения в `clientsService.createClient` (например, F1 — новые поля модели) не затронут бот-команду автоматически.  
**Критичность:** medium. Функционально работает, но архитектурно расходится с остальным кодом.

### R3 — Secret mismatch (webhook)

**Описание:** если `TELEGRAM_BOT_SECRET` в backend не совпадает со значением при регистрации webhook.  
**Симптом:** все входящие webhook POST отвечают 401, бот молчит.  
**Диагностика:** `getWebhookInfo` — проверить поле `has_custom_certificate`.  
**Действие:** пересоздать webhook с правильным `secret_token`.

### R4 — Polling duplicates

**Описание:** если polling bot (`bot.js`) перезапускается, он начинает с `offset=0` — обработает все старые обновления повторно.  
**Симптом:** дубликаты клиентов в БД, повторные уведомления.  
**Актуально только для `bot.js`, не для webhook-системы T4.**

### R5 — chatId не привязан

**Описание:** пользователь не прошёл flow `/start [token]`.  
**Симптом:** `/mydeals` и `/stats` возвращают generic «Telegram не привязан» без логирования причины.  
**Риск:** ошибка `findSettingsByChatId` в `catch {}` блоке не логируется → сложнее диагностировать.

### R6 — UserSettings отсутствует

**Описание:** у пользователя нет записи в `user_settings` (нормально для новых).  
**Симптом:** `getConnectionStatus` возвращает `{ connected: false }` — правильно.  
**Действие:** создаётся при первом успешном `/start [token]`.

### R7 — Телефон в `/add_client` — ambiguous formats

**Описание:** error message показывает `+79001234567`, что технически проходит regex.  
Но формат `/add_client Иван +7(900)123-45-67` тоже должен проходить (скобки опциональны в regex).  
**Риск:** пользователь может попробовать форматы которые не проходят: `8-900-123-45-67` (без +7), `79001234567` (без +).  
**Действие:** проверить несколько форматов в тесте 7.

### R8 — `/stats` и closedAt: null

**Описание:** `prisma.deal.count({ where: { closedAt: { gte: startOfMonth } } })` — если сделки закрывались через `patchDealStatus` без установки `closedAt`, счётчик будет 0 даже при закрытых сделках.  
**Диагностика:** `SELECT closed_at FROM deals WHERE status = 'closed' LIMIT 5` — есть ли не-null значения?  
**Критичность:** low — счётчик просто будет некорректен, ничего не сломается.

### R9 — URL mismatch (production vs local)

**Описание:** webhook зарегистрирован на `https://rielt-crm.ru/api/telegram/webhook`, но тестируется на localhost.  
**Следствие:** Telegram отправляет на production, не на local instance.  
**Действие:** для локального теста — использовать ngrok и перерегистрировать webhook.

---

## 7. Рекомендуемый порядок фиксов при провале тестов

| # | Если не работает | Проверить первым | Вероятный фикс |
|---|---|---|---|
| 1 | Бот не отвечает вообще | `getWebhookInfo` — url заполнен? | Зарегистрировать webhook |
| 2 | Бот не отвечает на /mydeals, но отвечает «Команды:...» | polling bot запущен? | Остановить `bot.js` |
| 3 | Бот отвечает 401 в логах backend | TELEGRAM_BOT_SECRET совпадает с registered secret? | Пересоздать webhook |
| 4 | «Telegram не привязан» на всех командах | chatId в UserSettings? | Пройти /start flow |
| 5 | /add_client создаёт дубликаты | polling bot параллельно? | Остановить bot.js |
| 6 | /stats показывает 0 закрытых сделок при наличии | closedAt заполнен в deal? | R8 — данные или код |
| 7 | /mydeals пустой при наличии сделок | dealType='rent' и stage не move_in/rejected? | Проверить данные сделок |

---

## 8. Готовый промпт для T4b — fix-only задача (не запускать сейчас)

```
Прочитай перед началом:
1. AGENTS.md
2. ai-workspace/agent-start-protocol.md
3. ai-workspace/agent-training/current-architecture-snapshot.md
4. ai-workspace/decisions/architecture-decisions.md
5. ai-workspace/agent-training/common-mistakes.md
6. ai-workspace/audits/telegram-t4-e2e-audit.md — полностью

Задача T4b: исправить баги найденные в T4 E2E тестировании.

Предварительный список известных проблем:
1. /add_client обходит clientsService.createClient — нет newClientNotification
2. catch {} в /mydeals и /stats не логирует ошибку — добавить logger.warn
3. [добавить баги найденные при реальном тестировании]

Разрешено менять:
- backend/src/services/telegram.service.ts

Запрещено:
- backend/prisma/schema.prisma
- telegram-bot/src/bot.js
- frontend/
- package.json

Для каждого фикса:
1. Покажи конкретную строку до/после
2. Объясни почему это фикс, не рефакторинг
3. Подтверди что response shape не изменился
4. Предложи smoke-тест для проверки

Не менять ничего до подтверждения плана.
```

---

## Итог: можно ли идти на E2E тест

| Условие | Статус |
|---|---|
| Команды `/mydeals`, `/stats`, `/add_client` реализованы | ✅ Да — `telegram.service.ts` строки 516–598 |
| Webhook endpoint защищён | ✅ Да — `telegramWebhookAuthorized` возвращает false без secret |
| chatId isolation | ✅ Да — `findSettingsByChatId` привязывает по chatId к userId |
| Polling bot конфликтует с webhook | ⚠️ Да — нужно остановить `bot.js` перед тестом |
| `/add_client` обходит сервисный слой | ⚠️ Известная проблема — функционально работает, но без notification |
| Ошибки в `/mydeals`/`/stats` не логируются | ⚠️ Отладка затруднена |
| Webhook нужно зарегистрировать | ⏳ Требует ручного действия |

**Вывод:** E2E тестирование **можно начинать**, если:
1. Polling bot (`bot.js`) остановлен
2. Webhook зарегистрирован с правильным secret
3. Тестовый пользователь прошёл link-token flow

Фиксы (R2, R5-логирование) — в отдельной задаче T4b **после** прохождения тестов.

---

## Инспектированные файлы

- `telegram-bot/src/bot.js` — весь файл
- `backend/src/services/telegram.service.ts` — весь файл
- `backend/src/controllers/telegram.controller.ts` — весь файл
- `backend/src/routes/telegram.routes.ts` — весь файл
- `backend/src/app.ts` — middleware order и регистрация routes
- `backend/.env.example` — переменные Telegram
