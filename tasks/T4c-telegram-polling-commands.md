# Task T4c: Telegram Polling Commands — /mydeals, /stats, /add_client

**Тип:** implementation  
**Дата создания:** 2026-05-22  
**Приоритет:** P0  
**Статус:** ready for implementation  
**ADR:** ADR-009 — `ai-workspace/decisions/telegram-delivery-mode.md`  
**Аудит:** `ai-workspace/audits/telegram-t4-e2e-audit.md`

---

## 1. Цель

Добавить команды `/mydeals`, `/stats`, `/add_client` в `telegram-bot/src/bot.js` по паттерну существующих команд (`/today`, `/rent`).  
Создать отсутствующий backend endpoint `GET /api/telegram/bot/stats`.  
Пометить `handleBotWebhook()` в backend как deprecated для командной доставки.

---

## 2. Бизнес-ценность

`/mydeals`, `/stats`, `/add_client` — три команды которые формируют Telegram как операционный слой Comisio:

| Команда | Ценность для риэлтора |
|---|---|
| `/mydeals` | Мгновенный обзор активных сделок без открытия CRM |
| `/stats` | Быстрая сводка за месяц: сколько закрыл, сколько новых клиентов |
| `/add_client` | Добавить горячего клиента одной строкой прямо из чата |

Без этих команд wow moment («горячий лид за 30 секунд») невозможен через Telegram.

---

## 3. Контекст ADR-009

ADR-009 принят 2026-05-22. Полный документ: `ai-workspace/decisions/telegram-delivery-mode.md`.

**Ключевые решения:**
- Long polling (`bot.js`) — единственный механизм обработки команд для MVP
- Backend `handleBotWebhook()` — заморожен для команд, но не удалять
- `sendTelegramMessage()` и push-уведомления в backend — не трогать
- Бот не обращается к БД напрямую — только через backend API

**Почему не webhook:** polling уже работает в production; webhook требует domain/SSL/Coolify настройки и переписывания state management; объём работы несоразмерен для MVP.

---

## 4. Разрешённый скоуп

| Файл | Что изменить |
|---|---|
| `telegram-bot/src/bot.js` | Добавить обработчики `/mydeals`, `/stats`, `/add_client` в `handleMessage()` |
| `backend/src/routes/telegram.routes.ts` | Добавить `router.get('/bot/stats', ...)` |
| `backend/src/controllers/telegram.controller.ts` | Добавить `botStats` handler |
| `backend/src/services/telegram.service.ts` | Добавить `getStatsForChat(chatId)` функцию + добавить `// DEPRECATED` комментарий к `handleBotWebhook` |

---

## 5. Запрещённый скоуп

- **`backend/prisma/schema.prisma`** — не менять; не создавать миграции
- **`frontend/`** — не трогать
- **`package.json`** любого workspace — не менять
- **`telegram-bot/src/bot.js`** — не рефакторить существующие команды (`/lead`, `/today`, `/rent`, `/cancel`)
- **`handleBotWebhook()`** — не удалять, только добавить `// DEPRECATED` комментарий
- **`sendTelegramMessage()`**, push-функции (`newClientNotification` и др.) — не трогать
- **Регистрация webhook** у Telegram — не выполнять
- **Переименование** `bot.js` или любых переменных/типов — не делать
- **Не добавлять зависимости** (npm install)

---

## 6. Файлы для изучения перед реализацией

```
telegram-bot/src/bot.js                              — паттерн команд: crm(), send(), stageLabels, handleMessage()
backend/src/routes/telegram.routes.ts               — список существующих bot-endpoints
backend/src/controllers/telegram.controller.ts      — паттерн handler: hasBotAccess, botToday, botRentDeals
backend/src/services/telegram.service.ts            — listActiveRentDealsForChat, getTodayForChat, handleBotWebhook
ai-workspace/decisions/telegram-delivery-mode.md   — ADR-009
ai-workspace/audits/telegram-t4-e2e-audit.md       — детальный анализ команд и рисков
```

---

## 7. Ожидаемые изменённые файлы

| Файл | Тип изменения | Обязательно? |
|---|---|---|
| `telegram-bot/src/bot.js` | Добавление 3 команд в `handleMessage()` | Да |
| `backend/src/routes/telegram.routes.ts` | Добавление `GET /bot/stats` | Да |
| `backend/src/controllers/telegram.controller.ts` | Добавление `botStats` handler | Да |
| `backend/src/services/telegram.service.ts` | Добавление `getStatsForChat()` + DEPRECATED комментарий | Да |

---

## 8. Требования к реализации

### 8.1 — `telegram-bot/src/bot.js`: команда `/mydeals`

**Добавить в `handleMessage()` после блока `/rent`:**

```javascript
if (text === '/mydeals') {
  try {
    const deals = await crm(`/telegram/bot/rent-deals?chatId=${encodeURIComponent(chatId)}`)
    if (!deals.length) {
      await send(chatId, 'Активных сделок нет.\n\nДобавьте лида через /lead.')
      return
    }
    const lines = deals
      .slice(0, 5)
      .map((d, i) => `${i + 1}. <b>${d.clientName}</b> · ${stageLabels[d.pipelineStage] || d.pipelineStage}`)
    const suffix = deals.length > 5 ? `\n\n...и ещё ${deals.length - 5}` : ''
    await send(chatId, `<b>Активные сделки (${deals.length}):</b>\n\n${lines.join('\n')}${suffix}`)
  } catch (err) {
    console.error('[/mydeals] error:', err.message)
    await send(chatId, 'Не удалось загрузить сделки. Проверьте подключение Telegram в настройках CRM.')
  }
  return
}
```

**Почему `crm()` а не прямой Prisma:** бот не имеет доступа к БД — ADR-009.  
**Endpoint:** `GET /api/telegram/bot/rent-deals?chatId=` уже существует.

---

### 8.2 — `telegram-bot/src/bot.js`: команда `/stats`

**Добавить в `handleMessage()` после блока `/mydeals`:**

```javascript
if (text === '/stats') {
  try {
    const stats = await crm(`/telegram/bot/stats?chatId=${encodeURIComponent(chatId)}`)
    const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(new Date())
    await send(
      chatId,
      `<b>Статистика за ${month}:</b>\n\n🏠 Новых сделок: <b>${stats.dealsCount}</b>\n✅ Закрытых: <b>${stats.closedCount}</b>\n👤 Новых клиентов: <b>${stats.clientsCount}</b>`,
    )
  } catch (err) {
    console.error('[/stats] error:', err.message)
    await send(chatId, 'Не удалось загрузить статистику. Проверьте подключение Telegram в настройках CRM.')
  }
  return
}
```

**Endpoint:** `GET /api/telegram/bot/stats?chatId=` — нужно создать (см. 8.3–8.5).

---

### 8.3 — `backend/src/routes/telegram.routes.ts`: добавить endpoint

**Добавить строку после `router.get('/bot/today', ...)`:**

```typescript
router.get('/bot/stats', telegramController.botStats)
```

---

### 8.4 — `backend/src/controllers/telegram.controller.ts`: добавить handler

**Добавить `botStats` рядом с `botToday`:**

```typescript
export async function botStats(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const chatId = req.query['chatId']
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramService.getStatsForChat(String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}
```

---

### 8.5 — `backend/src/services/telegram.service.ts`: добавить `getStatsForChat`

**Добавить после `getTodayForChat`:**

```typescript
export async function getStatsForChat(chatId: string) {
  const settings = await findSettingsByChatId(chatId)
  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  const [dealsCount, closedCount, clientsCount] = await Promise.all([
    prisma.deal.count({ where: { userId: settings.userId, createdAt: { gte: startOfMonth } } }),
    prisma.deal.count({ where: { userId: settings.userId, closedAt: { gte: startOfMonth } } }),
    prisma.client.count({ where: { userId: settings.userId, createdAt: { gte: startOfMonth } } }),
  ])

  return { dealsCount, closedCount, clientsCount }
}
```

**Примечание:** `closedAt` — поле добавленное в задаче M4. Если сделки закрывались без записи `closedAt`, `closedCount` будет 0 — это допустимо.

---

### 8.6 — `telegram-bot/src/bot.js`: команда `/add_client`

**Добавить в `handleMessage()` после блока `/stats`:**

```javascript
if (text.startsWith('/add_client')) {
  try {
    const args = text.slice('/add_client'.length).trim()
    const parts = args.split(/\s+/)
    if (parts.length < 2) {
      await send(chatId, '❌ Формат: /add_client Имя Фамилия +79001234567\n\nПример: /add_client Иван Петров +79001234567')
      return
    }
    const phone = parts[parts.length - 1]
    const fullName = parts.slice(0, parts.length - 1).join(' ')
    const result = await crm('/telegram/bot/leads', {
      method: 'POST',
      body: JSON.stringify({
        chatId,
        fullName,
        phone,
        budget: null,
        area: null,
        moveInDate: null,
        residents: null,
        pets: null,
        notes: null,
      }),
    })
    await send(
      chatId,
      `✅ Клиент добавлен.\n\n<b>${result.client.fullName}</b>\nСтатус: Горячий 🔥\nИщем подходящие объекты...`,
      dealKeyboard(result.deal.id),
    )
  } catch (err) {
    console.error('[/add_client] error:', err.message)
    if (err.message.includes('PHONE_INVALID') || err.message.includes('phone')) {
      await send(chatId, '❌ Неверный формат телефона.\n\nФормат: /add_client Имя +79001234567')
    } else if (err.message.includes('TELEGRAM_NOT_LINKED')) {
      await send(chatId, '❌ Telegram не привязан к CRM. Используйте /start для подключения.')
    } else {
      await send(chatId, '❌ Не удалось добавить клиента. Проверьте формат: /add_client Имя +79001234567')
    }
  }
  return
}
```

**Почему через `crm('/telegram/bot/leads')`:** endpoint уже существует; `createLeadFromTelegram()` создаёт клиента и сделку через `clientsService.createClient` — правильный service layer с `newClientNotification`.  
**Отличие от `handleBotWebhook`:** там `/add_client` вызывал `prisma.client.create` напрямую — это было нарушением. Этот путь правильный.

---

### 8.7 — `telegram-bot/src/bot.js`: обновить `/help` и дефолтный текст

Найти дефолтный `send` в конце `handleMessage()` и добавить новые команды:

```javascript
// Было:
await send(chatId, 'Команды:\n/lead - добавить арендного лида\n/rent - активные арендаторы\n/today - задачи и показы на сегодня\n/cancel - сбросить ввод')

// Стало:
await send(chatId, [
  'Команды:',
  '/lead — добавить лида (пошагово)',
  '/add_client Имя +79001234567 — быстро добавить клиента',
  '/mydeals — активные сделки',
  '/rent — арендаторы с действиями',
  '/today — задачи и показы на сегодня',
  '/stats — статистика за месяц',
  '/cancel — сбросить ввод',
].join('\n'))
```

---

### 8.8 — `backend/src/services/telegram.service.ts`: пометить handleBotWebhook deprecated

Добавить комментарий перед функцией:

```typescript
/**
 * @deprecated ADR-009 (2026-05-22): commands moved to polling bot.js.
 * This handler is frozen — do not add new commands here.
 * Push notifications (sendTelegramMessage) remain active.
 */
export async function handleBotWebhook(update: Record<string, unknown>) {
```

**Не удалять функцию** — endpoint сохраняется для возможного будущего webhook-режима.

---

## 9. Чек-лист безопасности

Проверить при code review:

- [ ] `/mydeals` вызывает `crm('/telegram/bot/rent-deals?chatId=...')` — не Prisma напрямую
- [ ] `/stats` вызывает `crm('/telegram/bot/stats?chatId=...')` — не Prisma напрямую
- [ ] `/add_client` вызывает `crm('/telegram/bot/leads', { method: 'POST', ... })` — не Prisma напрямую
- [ ] `botStats` handler вызывает `hasBotAccess(req)` перед обработкой
- [ ] `getStatsForChat` вызывает `findSettingsByChatId(chatId)` — userId isolation через chatId→settings
- [ ] `crm()` helper в bot.js всегда добавляет `x-telegram-bot-secret` заголовок
- [ ] Ошибки в bot.js командах логируются через `console.error('[/command] error:', err.message)` — нет пустых `catch {}`
- [ ] Response shape `getStatsForChat` не ломает существующие клиенты
- [ ] `handleBotWebhook` помечен `@deprecated`, не удалён
- [ ] Существующие команды `/lead`, `/today`, `/rent` не изменены

---

## 10. Чек-лист E2E тестирования

**Предусловия:**
- `telegram-bot/src/bot.js` запущен (polling)
- Backend запущен
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `CRM_API_URL` заданы в telegram-bot env
- Пользователь прошёл `/start RIELT-XXXXXX` — chatId привязан
- Webhook у Telegram **НЕ зарегистрирован** (или удалён)

**Тесты:**

| # | Команда | Предусловие | Ожидаемый ответ | Где проверить |
|---|---|---|---|---|
| 1 | `/mydeals` | Нет активных сделок | «Активных сделок нет. Добавьте лида через /lead.» | Telegram |
| 2 | `/mydeals` | Есть 2 rent-сделки | Нумерованный список с именами клиентов и стадиями | Telegram |
| 3 | `/mydeals` | chatId не привязан | «Не удалось загрузить сделки. Проверьте подключение...» | Telegram |
| 4 | `/stats` | Любые данные | «Статистика за {месяц}: 🏠 N ✅ M 👤 K» | Telegram |
| 5 | `/stats` | chatId не привязан | «Не удалось загрузить статистику...» | Telegram |
| 6 | `/add_client Иван Петров +79001234567` | chatId привязан | «✅ Клиент добавлен. Иван Петров Статус: Горячий 🔥» + inline keyboard | Telegram |
| 7 | `/add_client Иван 8-900-123` | chatId привязан | «❌ Неверный формат телефона...» | Telegram |
| 8 | `/add_client Иван` | chatId привязан | «❌ Формат: /add_client Имя Фамилия +79001234567...» | Telegram |
| 9 | `/add_client Мария +79991112233` | chatId привязан | Клиент создан; появился в `/app/clients` | CRM |
| 10 | `/lead` после T4c | chatId привязан | Пошаговый wizard работает как прежде | Telegram |
| 11 | `/today` после T4c | chatId привязан | Задачи и показы как прежде | Telegram |
| 12 | `/rent` после T4c | chatId привязан | Список арендаторов с кнопками как прежде | Telegram |

**Регрессия (обязательно):**
- [ ] `/lead` — пошаговый ввод не сломан
- [ ] `/today` — список задач/показов работает
- [ ] `/rent` — список с inline-клавиатурой работает
- [ ] `/cancel` — сбрасывает состояние

---

## 11. Команды для запуска после реализации

```bash
# 1. Backend TypeScript build
npm run build --workspace backend
# Ожидание: exit 0

# 2. Backend тесты
npm test --workspace backend
# Ожидание: все зелёные

# 3. Запустить backend
npm run dev --workspace backend

# 4. Запустить polling bot (отдельный терминал)
cd telegram-bot && node src/bot.js
# Ожидание: 'Telegram bot polling started'

# 5. Проверить что webhook не зарегистрирован
curl "https://api.telegram.org/bot{TOKEN}/getWebhookInfo"
# Ожидание: url = "" или null

# 6. (Если webhook активен — удалить)
curl -X POST "https://api.telegram.org/bot{TOKEN}/deleteWebhook"
```

---

## 12. Готовый промпт для Claude Code — реализация

```
Прочитай перед началом работы (в этом порядке):
1. AGENTS.md
2. ai-workspace/agent-start-protocol.md
3. ai-workspace/agent-training/current-architecture-snapshot.md
4. ai-workspace/decisions/architecture-decisions.md — особенно ADR-009
5. ai-workspace/decisions/telegram-delivery-mode.md — полностью
6. ai-workspace/agent-training/common-mistakes.md
7. tasks/T4c-telegram-polling-commands.md — полностью

Затем прочитай:
- telegram-bot/src/bot.js — весь файл
- backend/src/routes/telegram.routes.ts
- backend/src/controllers/telegram.controller.ts
- backend/src/services/telegram.service.ts — весь файл

Задача T4c: добавить команды /mydeals, /stats, /add_client в telegram-bot/src/bot.js.
Создать GET /api/telegram/bot/stats?chatId= endpoint в backend.
Пометить handleBotWebhook как deprecated.

Разрешено менять:
- telegram-bot/src/bot.js
- backend/src/routes/telegram.routes.ts
- backend/src/controllers/telegram.controller.ts
- backend/src/services/telegram.service.ts

Запрещено:
- backend/prisma/schema.prisma
- frontend/
- package.json
- env файлы
- рефакторинг существующих команд /lead, /today, /rent

Правила:
1. Бот вызывает только crm() helper — никакого прямого Prisma/DB доступа
2. Все bot-endpoints требуют hasBotAccess(req)
3. Ошибки логировать: console.error('[/command] error:', err.message)
4. Не трогать существующие команды
5. handleBotWebhook — только добавить DEPRECATED комментарий, не удалять

Покажи план (список изменений с конкретными строками/функциями) до того как начнёшь редактировать.
После изменений запусти: npm run build --workspace backend
```

---

## 13. Готовый промпт для Codex/GPT — QA после реализации

```
Ты — senior backend/node engineer. Я дам тебе git diff после реализации T4c
(добавление /mydeals, /stats, /add_client в Telegram polling bot).

Что проверять:

1. bot.js команды:
   - /mydeals, /stats, /add_client вызывают crm() helper, не Prisma напрямую?
   - crm() добавляет x-telegram-bot-secret заголовок?
   - catch блоки логируют ошибку через console.error?
   - Существующие /lead, /today, /rent, /cancel не изменены?

2. Backend endpoint GET /bot/stats:
   - hasBotAccess(req) вызывается первым?
   - chatId проверяется на наличие?
   - Вызывает telegramService.getStatsForChat?

3. getStatsForChat():
   - Вызывает findSettingsByChatId(chatId) — userId isolation?
   - Использует prisma.deal.count и prisma.client.count с where: { userId }?
   - Возвращает { dealsCount, closedCount, clientsCount }?

4. handleBotWebhook:
   - Помечен @deprecated комментарием?
   - Не удалён?

5. TypeScript:
   - Нет новых any без обоснования?
   - backend build проходит без ошибок?

6. Регрессия:
   - Не изменены функции: handleLeadStep, handleToday, handleRentList?

Формат: список найденных проблем. Если проблем нет — "All clear".

Diff:
[вставь git diff]
```

---

## 14. Definition of Done

Все пункты обязательны перед закрытием:

**Код:**
- [ ] `/mydeals` добавлен в `bot.js::handleMessage()` — вызывает `crm('/telegram/bot/rent-deals')`
- [ ] `/stats` добавлен в `bot.js::handleMessage()` — вызывает `crm('/telegram/bot/stats')`
- [ ] `/add_client` добавлен в `bot.js::handleMessage()` — вызывает `crm('/telegram/bot/leads')`
- [ ] `GET /api/telegram/bot/stats` route добавлен
- [ ] `botStats` controller handler добавлен с `hasBotAccess` проверкой
- [ ] `getStatsForChat()` добавлен в telegram.service.ts с userId isolation
- [ ] `handleBotWebhook` помечен `@deprecated`
- [ ] Существующие команды `/lead`, `/today`, `/rent`, `/cancel` не изменены
- [ ] Нет пустых `catch {}` — все ошибки логируются

**Сборка:**
- [ ] `npm run build --workspace backend` — exit 0
- [ ] `npm test --workspace backend` — все зелёные

**E2E:**
- [ ] Тесты 1–9 из раздела 10 пройдены вручную
- [ ] Регрессия: `/lead`, `/today`, `/rent` работают как прежде

**Безопасность:**
- [ ] Code review по чек-листу раздела 9
- [ ] `npm audit --omit=dev` — 0 new vulnerabilities
- [ ] Pre-main security checklist пройден перед merge

**После закрытия задачи:**
- Перейти к **T4d** (cleanup `handleBotWebhook` — отдельная задача)
- Перейти к **T4e** (E2E верификация в staging/production)

---

## Связанные документы

- [ADR-009: telegram-delivery-mode.md](../ai-workspace/decisions/telegram-delivery-mode.md)
- [T4 E2E Audit](../ai-workspace/audits/telegram-t4-e2e-audit.md)
- [architecture-decisions.md](../ai-workspace/decisions/architecture-decisions.md)
- [common-mistakes.md](../ai-workspace/agent-training/common-mistakes.md)
- [pre-main-security-checklist.md](../ai-workspace/security/pre-main-security-checklist.md)
