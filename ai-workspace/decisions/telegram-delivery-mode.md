# ADR-009: Telegram Delivery Mode — Long Polling vs Webhook

**Дата:** 2026-05-22  
**Статус:** accepted  
**Контекст:** T4 audit — `ai-workspace/audits/telegram-t4-e2e-audit.md`  
**Связанный ADR:** [architecture-decisions.md — ADR-009](architecture-decisions.md)

---

## 1. Текущая проблема

Аудит T4 обнаружил два независимых механизма доставки Telegram-обновлений в одном проекте:

### Механизм A — Long polling (`telegram-bot/src/bot.js`)

- Отдельный Node.js процесс
- Вызывает Telegram `getUpdates` в бесконечном цикле
- Обрабатывает команды: `/start`, `/lead`, `/today`, `/rent`, `/cancel`
- Общается с backend через HTTP: `POST /api/telegram/bot/*` с заголовком `x-telegram-bot-secret`
- Поддерживает интерактивные multi-step флоу (wizard создания лида)
- Поддерживает inline keyboard callbacks

### Механизм B — Backend webhook (`backend/src/services/telegram.service.ts::handleBotWebhook`)

- Встроен в основной backend Express-процесс
- Получает обновления через `POST /api/telegram/webhook`
- Обрабатывает команды: `/start`, `/mydeals`, `/stats`, `/add_client`, `/help`
- Вызывает Prisma и сервисы напрямую (не через HTTP API)
- Не поддерживает callback queries, не поддерживает multi-step state

### Конфликт

**Telegram не доставляет одно обновление в оба механизма:**
- Если активен webhook — `getUpdates` в `bot.js` получает ошибку о конфликте
- Если запущен polling — webhook перестаёт получать обновления

При одновременном запуске обоих: `/mydeals` обрабатывает `bot.js` (возвращает дефолтный текст), webhook не достигается. Пользователь видит некорректный ответ.

**Команды T4 (`/mydeals`, `/stats`, `/add_client`) существуют только в Механизме B** — они недоступны пользователям пока используется polling.

---

## 2. Рассмотренные варианты

### Вариант 1 — Long polling как основной (Механизм A)

Оставить `bot.js` как единственную точку входа. Добавить T4-команды (`/mydeals`, `/stats`, `/add_client`) в `bot.js`. Отключить или заморозить `handleBotWebhook()` в backend.

**Плюсы:**
- `bot.js` уже существует и работает в production
- Polling работает без настройки webhook/domain/SSL
- Проще отладка: process stdout виден напрямую
- Нет риска Coolify/NGINX/domain mis-configuration
- Inline keyboards и multi-step state уже реализованы
- Telegram bot остаётся thin client — данные только через backend API
- При рестарте backend bot продолжает работать независимо

**Минусы:**
- Дублирование: команды нужно добавлять в `bot.js`, а не в один файл
- `bot.js` — JavaScript, а не TypeScript (нет type safety)
- Polling создаёт постоянное соединение с Telegram (minor cost)
- Latency: polling раз в 30 секунд timeout, фактически near-realtime

### Вариант 2 — Backend webhook как основной (Механизм B)

Отключить `bot.js`. Сделать `handleBotWebhook()` полноценным обработчиком всех команд.

**Плюсы:**
- Все команды в одном месте (TypeScript)
- Webhook — industry standard, рекомендован Telegram для production
- Нет отдельного процесса — проще Docker image

**Минусы:**
- Требует публичный HTTPS URL для webhook registration (нет для localhost без ngrok)
- Coolify + NGINX + domain должны быть настроены до тестирования
- `handleBotWebhook` сейчас вызывает `prisma.client.create` напрямую — нарушение архитектуры (бот должен идти через API)
- Нет поддержки callback queries и multi-step state (нужно переписывать)
- Если backend падает — бот полностью недоступен
- Значительно больше работы для MVP

### Вариант 3 — Гибридный режим

Обе системы работают, но обрабатывают разные типы обновлений: `bot.js` — messages, webhook — только system notifications (cron push).

**Плюсы:** разделение ответственности на бумаге.

**Минусы:**
- Telegram не поддерживает маршрутизацию между polling и webhook
- Невозможно реализовать без серьёзного Telegram API хакинга
- **Неприменим.** Отклонён.

---

## 3. Решение для MVP

**Принято: Вариант 1 — Long polling через `telegram-bot/src/bot.js` как единственный механизм доставки команд.**

Webhook endpoint (`POST /api/telegram/webhook`) остаётся в backend но используется только для system-initiated push-уведомлений (cron-задания, dealClosed, newClient) через `sendTelegramMessage()` — не для входящих команд пользователя.

---

## 4. Почему

| Критерий | Polling (выбрано) | Webhook |
|---|---|---|
| Работает без domain/SSL настройки | ✅ Да | ❌ Нет |
| Уже работает в production | ✅ Да | ⚠️ Частично |
| Поддерживает callback queries | ✅ Да | ❌ Нужна доработка |
| Поддерживает multi-step state | ✅ Да | ❌ Нужна доработка |
| Бот не обращается к БД напрямую | ✅ Да (через API) | ❌ Сейчас нарушено |
| Риск при деплое | Низкий | Средний |
| Объём работы для T4 | Малый (добавить 3 команды) | Большой (переписать) |

**Ключевой аргумент:** `bot.js` уже используется в production. Добавление 3 команд (`/mydeals`, `/stats`, `/add_client`) — минимальное изменение с предсказуемым результатом. Переход на webhook потребовал бы переписывания state management, callback query support и решения infrastructure проблем — несоразмерно для MVP.

**Принцип из product-vision-comisio.md:** «Не строить то что не нужно первым 10 клиентам.» Webhook может быть правильным решением позже — сейчас polling достаточен.

---

## 5. Последствия

### Что это означает для кода

| Компонент | Последствие |
|---|---|
| `telegram-bot/src/bot.js` | Единственная точка обработки команд. Добавить `/mydeals`, `/stats`, `/add_client`. |
| `backend/src/services/telegram.service.ts::handleBotWebhook` | Заморозить как dead code или удалить в отдельной задаче. Не развивать. |
| `backend/src/routes/telegram.routes.ts` | `POST /webhook` endpoint остаётся — может понадобиться для будущего webhook-режима |
| `backend/src/services/telegram.service.ts` (notifications) | Остаётся активным: `sendTelegramMessage`, `newClientNotification`, `dealClosedNotification` и др. |
| Cron scheduler | Без изменений — push-уведомления через `sendTelegramMessage` работают независимо от polling/webhook |

### Что это означает для деплоя

- `telegram-bot` процесс должен быть запущен в production (уже так)
- Webhook НЕ регистрируется у Telegram для production
- Если webhook был зарегистрирован ранее — удалить: `DELETE https://api.telegram.org/bot{TOKEN}/deleteWebhook`
- `CRM_API_URL` в telegram-bot env должен указывать на backend

### Что это означает для будущего

Переход на webhook возможен после MVP когда:
- Есть стабильный production domain (comisio.ru)
- Coolify настроен с HTTPS
- Есть ресурсы переписать state management в webhook-compatible формат
- Принят отдельный ADR об этом переходе

---

## 6. Имплементационные следствия для T4

### Что нужно сделать (T4c)

Добавить в `telegram-bot/src/bot.js` три команды вызывающие backend API:

**`/mydeals`** → `GET /api/telegram/bot/rent-deals?chatId={chatId}`  
**`/stats`** → новый endpoint нужен или использовать существующий analytics  
**`/add_client {Имя} {телефон}`** → `POST /api/telegram/bot/leads`

### Mapping команд на backend endpoints

| Команда | Backend endpoint | Метод |
|---|---|---|
| `/mydeals` | `GET /api/telegram/bot/rent-deals?chatId=` | уже есть |
| `/stats` | Нужен новый `GET /api/telegram/bot/stats?chatId=` | **нет** |
| `/add_client` | `POST /api/telegram/bot/leads` | уже есть |
| `/help` | Локальный текст в bot.js | не нужен endpoint |

> **`/stats` endpoint отсутствует** в `telegram.routes.ts` — нужно создать.  
> Логика аналогична `handleBotWebhook /stats`: 3 count-запроса через Prisma.

### Паттерн для новых команд в bot.js

```javascript
// Пример для /mydeals — добавить в handleMessage():
if (text === '/mydeals') {
  const deals = await crm(`/telegram/bot/rent-deals?chatId=${encodeURIComponent(chatId)}`)
  if (!deals.length) {
    await send(chatId, 'Активных сделок нет.')
    return
  }
  const lines = deals.slice(0, 5).map((d, i) => `${i + 1}. ${d.clientName} · ${stageLabels[d.pipelineStage] || d.pipelineStage}`)
  await send(chatId, `<b>Активные сделки:</b>\n\n${lines.join('\n')}`)
  return
}
```

### Что делать с `handleBotWebhook` в backend

- Не удалять в T4 — отдельная задача
- Добавить комментарий `// DEPRECATED: commands moved to polling bot.js per ADR-009`
- Не развивать, не добавлять новые команды

### T4d — Фикс /add_client IDOR в webhook handler

Если `/add_client` в `handleBotWebhook` остаётся (до удаления):
- Сейчас вызывает `prisma.client.create` напрямую — нарушает архитектуру
- В bot.js новая реализация должна вызывать `POST /api/telegram/bot/leads` — правильно
- `newClientNotification` сработает через `clients.controller.ts` → `createClient`

### T4e — E2E верификация

После T4c: проверить все 3 команды через реальный Telegram с запущенным polling bot.js.  
Использовать чек-лист из `ai-workspace/audits/telegram-t4-e2e-audit.md` тесты 3–9.

---

## 7. Что нельзя делать

- **Не регистрировать webhook** пока `bot.js` в polling режиме — конфликт
- **Не добавлять новые команды** в `handleBotWebhook` — он заморожен
- **Не давать `bot.js` прямой доступ к БД** — только через backend API
- **Не хранить бизнес-состояние** в `leadStates`/`showingStates` In-memory Map если это должно переживать рестарт (допустимо для MVP)
- **Не создавать третий механизм** доставки (socket.io, etc.) без ADR
- **Не удалять `POST /webhook` endpoint** из backend — он может понадобиться для будущего webhook-режима

---

## 8. Правила безопасности

Эти правила действуют независимо от выбранного delivery mode:

### Бот не обращается к БД напрямую

```
✅ Правильно:
bot.js → crm('/telegram/bot/leads', { method: 'POST', body: ... })
  → backend /api/telegram/bot/leads
  → telegramController.botCreateLead
  → telegramService.createLeadFromTelegram
  → clientsService.createClient
  → prisma.client.create

❌ Нарушение (ADR-009):
bot.js → prisma.client.create(...)  // прямой DB доступ из бота
```

### Все bot-endpoints требуют secret заголовок

```typescript
// В backend для /bot/* endpoints:
function hasBotAccess(req: Request) {
  const secret = process.env.TELEGRAM_BOT_SECRET
  return Boolean(secret && req.headers['x-telegram-bot-secret'] === secret)
}
// Если secret не задан → 401 всегда
```

```javascript
// В bot.js для каждого CRM-запроса:
headers: {
  'Content-Type': 'application/json',
  'x-telegram-bot-secret': botSecret,  // всегда
}
```

### TELEGRAM_BOT_SECRET обязателен

- `bot.js` завершается при старте если не задан (`process.exit(1)`)
- Backend bot-endpoints возвращают 401 если не задан
- Значение должно быть случайной строкой ≥32 символов

### chatId связывает пользователя

- `bot.js` передаёт `chatId` в каждый запрос к backend
- Backend ищет `UserSettings.telegramChatId === chatId` для авторизации действия
- Нет chatId в `UserSettings` → `TELEGRAM_NOT_LINKED` → 400

---

## 9. Follow-up задачи

| Код | Задача | Тип | Приоритет | Зависит от |
|---|---|---|---|---|
| **T4c** | Добавить `/mydeals`, `/stats`, `/add_client` в `bot.js`; создать `GET /bot/stats` endpoint | implementation | P0 | ADR-009 (этот документ) |
| **T4d** | Пометить `handleBotWebhook` как deprecated; исправить direct prisma.client.create если остаётся | cleanup | P1 | T4c |
| **T4e** | E2E manual verification всех 3 команд через реальный Telegram | test | P0 | T4c |
| **T4-future** | Переход на webhook-режим для production; отдельный ADR | design-only | Later | comisio.ru domain, Coolify HTTPS |

### T4c — конкретный скоуп

**Разрешено менять:**
- `telegram-bot/src/bot.js` — добавить 3 команды в `handleMessage()`
- `backend/src/controllers/telegram.controller.ts` — добавить `botStats` handler
- `backend/src/services/telegram.service.ts` — добавить `getStatsForChat()`
- `backend/src/routes/telegram.routes.ts` — добавить `GET /bot/stats`

**Запрещено:**
- `backend/prisma/schema.prisma`
- `frontend/`
- `package.json`
- Любые env файлы

---

## Связанные документы

- [ADR в architecture-decisions.md](architecture-decisions.md) — краткая запись ADR-009
- [T4 E2E Audit](../audits/telegram-t4-e2e-audit.md) — детальный анализ кода
- [product-vision-comisio.md](product-vision-comisio.md) — Telegram-first стратегия
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — T4 в execution plan
- [common-mistakes.md](../agent-training/common-mistakes.md) — middleware ordering, Prisma/Supabase
