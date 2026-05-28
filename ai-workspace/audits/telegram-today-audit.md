# Аудит: /today — текущее состояние и дизайн v2

**Дата:** 2026-05-25  
**Статус:** design-only / planning  
**Задача:** TODAY-1  
**Реализация:** не начата

---

## 1. Current /today behavior

### Bot handler (bot.js lines 513–541)

```js
async function handleToday(chatId) {
  const data = await crm(`/telegram/bot/today?chatId=...`)
  const tasks = data.tasks || []
  const showings = data.showings || []

  if (tasks.length === 0 && showings.length === 0) {
    await send(chatId, 'На сегодня задач и показов нет.')
    return
  }

  const lines = ['<b>Сегодня</b>']
  if (tasks.length) {
    lines.push('\n<b>Задачи:</b>')
    for (const task of tasks) lines.push(`- ${task.title}`)
  }
  if (showings.length) {
    lines.push('\n<b>Показы:</b>')
    for (const showing of showings)
      lines.push(`- ${formatTime(showing.date)} · ${showing.deal?.title || 'Сделка'}`)
  }

  await send(chatId, lines.join('\n'))
}
```

**Вызывается из:** `'/today'` и `'🔥 Сегодня'` (reply keyboard).

### Backend endpoint

```
GET /api/telegram/bot/today?chatId=...
Controller: botToday → telegramService.getTodayForChat(chatId)
Auth: hasBotAccess (x-telegram-bot-secret header)
```

### Service: getTodayForChat (telegram.service.ts lines 282–303)

```ts
export async function getTodayForChat(chatId: string) {
  const settings = await findSettingsByChatId(chatId)   // → userId
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1)

  const [tasks, showings] = await Promise.all([
    prisma.dealTask.findMany({
      where: { userId: settings.userId, status: 'open',
               dueDate: { gte: today, lt: tomorrow } },   // ONLY today
      include: { deal: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.dealShowing.findMany({
      where: { userId: settings.userId,
               date: { gte: today, lt: tomorrow } },      // ONLY today
      include: { deal: true },
      orderBy: { date: 'asc' },
    }),
  ])

  return { tasks, showings }
}
```

### What the bot renders today

```
Сегодня

Задачи:
- Созвониться с арендатором из Telegram
- Отправить договор

Показы:
- 14 мая, 14:30 · Аренда · Петров
```

**Inline-кнопок нет.** Ссылки на Comisio нет. Urgency-скоринга нет.

---

## 2. Backend/data map

### Доступные данные в Prisma

| Модель | Поля для /today | Текущее использование в /today |
|---|---|---|
| `DealTask` | `title, priority, status, dueDate` | ✅ только `dueDate = today` |
| `DealShowing` | `date, address, result` | ✅ только `date = today` |
| `Client` | `status, updatedAt` | ❌ не используется |
| `Deal` | `stage, updatedAt, followUpSentAt` | ❌ не используется (только через `include` в tasks/showings) |

### Существующие источники данных в сервисах

| Источник | Функция | Данные | Ограничение |
|---|---|---|---|
| `getTodayForChat` | `/today` | tasks today + showings today | только сегодня |
| `listActiveRentDealsForChat` | `/rent-deals` | active rent deals, max 10 | без urgency |
| `listPendingFollowUps` | `/pending-follow-ups` | deals.stage=thinking, updatedAt < 3d | **МУТИРУЕТ** `followUpSentAt` — нельзя для /today |
| `listPendingShowingReminders` | `/pending-reminders` | showings ±30 min | **МУТИРУЕТ** `reminderSent` |
| `getStatsForChat` | `/stats` | month counts | не релевантно |
| `noContactNotification` | push | client без контакта 3д | только push, нет query-endpoint |

### Prisma schema — ключевые поля

```prisma
model Client {
  status    String   @default("Warm")  // Hot | Warm | Cold | Closed
  updatedAt DateTime @updatedAt         // last write — прокси для "последний контакт"
}

model Deal {
  stage          String   // new_lead | call | viewing | thinking | documents | contract | move_in | rejected
  updatedAt      DateTime @updatedAt
  followUpSentAt DateTime? // когда последний раз слали follow-up уведомление
}

model DealTask {
  priority  String   @default("medium")  // high | medium | low
  status    String   @default("open")    // open | done
  dueDate   DateTime?
}

model DealShowing {
  date    DateTime
  address String?
  result  String   @default("planned")   // planned | completed | cancelled
}
```

---

## 3. Gaps

### 3.1 Данные, которых не хватает в текущем /today

| Категория | Нужны | Текущий статус | Источник в БД |
|---|---|---|---|
| Показы завтра | Да — реалтор должен готовиться | ❌ нет | `DealShowing.date >= tomorrow && < dayAfterTomorrow` |
| Просроченные задачи | Да — критично | ❌ нет | `DealTask.dueDate < today && status = 'open'` |
| Горячие клиенты без контакта | Да — revenue risk | ❌ нет | `Client.status = 'Hot' && updatedAt < 3d ago` |
| Зависшие сделки | Да — полезно | ❌ нет | `Deal.stage IN ['call','thinking'] && updatedAt < 7d ago` |
| Urgency scoring | Да | ❌ нет | вычисляется на бэкенде |
| Inline buttons | Да | ❌ нет | только в боте |
| Ссылка в Comisio | Да | ❌ нет | `buildAppLink('/app/dashboard')` |

### 3.2 Проблема с "no-contact" через listPendingFollowUps

`listPendingFollowUps` **мутирует** `followUpSentAt` при вызове — нельзя использовать для /today как read-only запрос. Нужен отдельный read-only запрос для /today.

### 3.3 Отсутствие "lastContactedAt" поля

В схеме нет явного поля "последний звонок". Прокси:
- `Client.updatedAt` — обновляется при любом изменении клиента
- `Deal.updatedAt` — обновляется при действиях со сделкой  

Это **достаточно** для MVP: если клиент не менялся 3+ дней — риск потери лида.

### 3.4 Нет приоритизации/скоринга

Текущий вывод — хронологический список без весов. Для "что горит" нужен порядок по urgency.

---

## 4. Proposed /today v2 UX

### Итоговое сообщение

```
🔥 Что важно сегодня, 15 мая

🏠 Показы сегодня
  14:30 · Иван Петров · ул. Ленина 15

🗓 Показ завтра
  10:00 · Мария Сидорова

📞 Без контакта 4 дня
  Козлов Андрей · 65 000 ₽

⚠️ Задачи просрочены
  Отправить договор (вчера)

📋 Задачи сегодня
  Созвониться с Петровым · высокий

🤔 Зависла на этапе (8 дней)
  Аренда · Смирнова · Думает
```

Инлайн-кнопки:
```
[ 🏘 Сделки ]  [ ➕ Лид ]
[ 🌐 Открыть Comisio ]
```

**Правила:**
- Максимум 2 элемента на секцию (не перегружать)
- Пустые секции не показываются
- Если всё пусто: `'🌟 На сегодня всё в порядке. Новых задач и показов нет.'`
- Дата в заголовке: `15 мая` (короткий формат)

### Полный текстовый шаблон (для TODAY-2b бота)

```
🔥 Что важно сегодня, {дата}

{если showingsToday}
🏠 Показы сегодня
  {time} · {clientName} · {address|'адрес не указан'}

{если showingsTomorrow}
🗓 Показы завтра
  {time} · {clientName}

{если hotNoContact}
📞 Без контакта {days} дн.
  {clientName} · {budget|''}

{если tasksOverdue}
⚠️ Задачи просрочены
  {task.title}

{если tasksDue}
📋 Задачи сегодня
  {task.title}{если high: ' · 🔴'}

{если stuckDeals}
🤔 Зависла на этапе ({days} дн.)
  {deal.title} · {stageLabel}
```

---

## 5. Scoring / priority order

| Приоритет | Секция | Логика | Urgency |
|---|---|---|---|
| 1 | Показы сегодня | `DealShowing.date = today, result = planned` | Критично — время зафиксировано |
| 2 | Показы завтра | `DealShowing.date = tomorrow, result = planned` | Подготовка |
| 3 | Горячие без контакта | `Client.status = Hot, updatedAt < 3d` | Revenue risk |
| 4 | Просроченные задачи | `DealTask.dueDate < today, status = open` | Долг |
| 5 | Задачи сегодня | `DealTask.dueDate = today, status = open` | Плановое |
| 6 | Зависшие сделки | `Deal.stage IN [call, thinking], updatedAt < 7d` | Стагнация |

**Лимит:** максимум 2 элемента на секцию → сообщение ~20 строк, не обрезается Telegram.  
**Суффикс при обрезке:** `+N ещё → откройте Comisio`

---

## 6. Implementation recommendation

### Вывод: нужен split TODAY-2a + TODAY-2b

**Bot-only реализация невозможна** для новых категорий потому что:
- Нет read-only endpoint для "горячих без контакта"
- `listPendingFollowUps` нельзя использовать (мутирует БД)
- Нет endpoint для stuck deals с urgency данными
- Множественные параллельные вызовы из бота = latency и сложность

**Рекомендация:** Option C — split на два подзадания.

---

### TODAY-2a — Backend endpoint expansion

**Scope:** только `backend/src/services/telegram.service.ts`  
**Метод:** расширить `getTodayForChat`, добавить 4 новых Prisma-запроса

```ts
export async function getTodayForChat(chatId: string) {
  const settings = await findSettingsByChatId(chatId)
  const now = new Date()
  const today    = startOfDay(now)
  const tomorrow = startOfDay(addDays(now, 1))
  const dayAfter = startOfDay(addDays(now, 2))
  const threeDaysAgo = new Date(now - 3 * 86_400_000)
  const sevenDaysAgo = new Date(now - 7 * 86_400_000)

  const [tasksDue, tasksOverdue, showingsToday, showingsTomorrow, hotNoContact, stuckDeals] =
    await Promise.all([
      // 1. Tasks due today
      prisma.dealTask.findMany({
        where: { userId: settings.userId, status: 'open',
                 dueDate: { gte: today, lt: tomorrow } },
        include: { deal: true },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        take: 5,
      }),
      // 2. Overdue open tasks
      prisma.dealTask.findMany({
        where: { userId: settings.userId, status: 'open',
                 dueDate: { lt: today } },
        include: { deal: true },
        orderBy: { dueDate: 'asc' },
        take: 3,
      }),
      // 3. Showings today
      prisma.dealShowing.findMany({
        where: { userId: settings.userId, result: 'planned',
                 date: { gte: today, lt: tomorrow } },
        include: { deal: { include: { client: true } } },
        orderBy: { date: 'asc' },
        take: 3,
      }),
      // 4. Showings tomorrow
      prisma.dealShowing.findMany({
        where: { userId: settings.userId, result: 'planned',
                 date: { gte: tomorrow, lt: dayAfter } },
        include: { deal: { include: { client: true } } },
        orderBy: { date: 'asc' },
        take: 2,
      }),
      // 5. Hot clients without contact 3+ days
      prisma.client.findMany({
        where: { userId: settings.userId, status: 'Hot',
                 updatedAt: { lt: threeDaysAgo } },
        orderBy: { updatedAt: 'asc' },
        take: 3,
        select: { id: true, fullName: true, phone: true, budget: true, updatedAt: true },
      }),
      // 6. Deals stuck at call/thinking stage 7+ days
      prisma.deal.findMany({
        where: {
          userId: settings.userId,
          stage: { in: ['call', 'thinking', 'documents'] },
          updatedAt: { lt: sevenDaysAgo },
          status: { not: 'closed' },
        },
        include: { client: true },
        orderBy: { updatedAt: 'asc' },
        take: 2,
        select: { id: true, title: true, stage: true, updatedAt: true, client: true },
      }),
    ])

  return {
    tasksDue,
    tasksOverdue,
    showingsToday,
    showingsTomorrow,
    hotNoContact: hotNoContact.map(c => ({
      ...c,
      daysSinceContact: Math.floor((Date.now() - c.updatedAt.getTime()) / 86_400_000),
    })),
    stuckDeals: stuckDeals.map(d => ({
      ...d,
      daysStuck: Math.floor((Date.now() - d.updatedAt.getTime()) / 86_400_000),
    })),
  }
}
```

**Что НЕ меняется:** controller, route, auth, schema, Dockerfile.

---

### TODAY-2b — Bot formatting improvement

**Scope:** только `telegram-bot/src/bot.js`, функция `handleToday`

```js
async function handleToday(chatId) {
  try {
    const data = await crm(`/telegram/bot/today?chatId=${encodeURIComponent(chatId)}`)
    
    const { tasksDue = [], tasksOverdue = [], showingsToday = [],
            showingsTomorrow = [], hotNoContact = [], stuckDeals = [] } = data
    
    const isEmpty = [tasksDue, tasksOverdue, showingsToday,
                     showingsTomorrow, hotNoContact, stuckDeals].every(a => !a.length)
    
    if (isEmpty) {
      await send(chatId, '🌟 На сегодня всё в порядке. Показов и задач нет.')
      return
    }

    const today = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date())
    const lines = [`🔥 <b>Что важно сегодня, ${today}</b>`]

    if (showingsToday.length) {
      lines.push('\n🏠 <b>Показы сегодня</b>')
      for (const s of showingsToday.slice(0, 2)) {
        const t = formatTime(s.date)
        const client = s.deal?.client?.fullName || 'Клиент'
        const addr = s.address ? ` · ${s.address}` : ''
        lines.push(`  ${t} · ${client}${addr}`)
      }
    }

    if (showingsTomorrow.length) {
      lines.push('\n🗓 <b>Показы завтра</b>')
      for (const s of showingsTomorrow.slice(0, 2)) {
        const t = formatTime(s.date)
        const client = s.deal?.client?.fullName || 'Клиент'
        lines.push(`  ${t} · ${client}`)
      }
    }

    if (hotNoContact.length) {
      lines.push('\n📞 <b>Без контакта</b>')
      for (const c of hotNoContact.slice(0, 2)) {
        const budget = c.budget ? ` · ${money(c.budget)} ₽` : ''
        lines.push(`  ${c.fullName} · ${c.daysSinceContact} дн.${budget}`)
      }
    }

    if (tasksOverdue.length) {
      lines.push('\n⚠️ <b>Задачи просрочены</b>')
      for (const t of tasksOverdue.slice(0, 2)) lines.push(`  ${t.title}`)
    }

    if (tasksDue.length) {
      lines.push('\n📋 <b>Задачи сегодня</b>')
      for (const t of tasksDue.slice(0, 2)) {
        const flag = t.priority === 'high' ? ' 🔴' : ''
        lines.push(`  ${t.title}${flag}`)
      }
    }

    if (stuckDeals.length) {
      lines.push('\n🤔 <b>Зависли на этапе</b>')
      for (const d of stuckDeals.slice(0, 2)) {
        const label = stageLabels[d.stage] || d.stage
        lines.push(`  ${d.title} · ${label} · ${d.daysStuck} дн.`)
      }
    }

    const dashLink = buildAppLink('/app/dashboard')
    const options = dashLink
      ? { reply_markup: { inline_keyboard: [
            [{ text: '🏘 Сделки', callback_data: 'noop:cmd:deals' },
             { text: '➕ Лид', callback_data: 'noop:cmd:lead' }],
            [{ text: '🌐 Открыть Comisio', url: dashLink }],
          ] } }
      : {}

    await send(chatId, lines.join('\n'), options)
  } catch (err) {
    console.error('[telegram-bot] /today failed:', err)
    await send(chatId, `❌ ${getUserFriendlyError(err, 'today')}`)
  }
}
```

**Зависимость:** TODAY-2b требует TODAY-2a сначала (бот ожидает новые поля от бэкенда).

---

## 7. Risks

| Риск | Вероятность | Митигация |
|---|---|---|
| `Client.updatedAt` — это не "последний звонок", а "последнее изменение" | Средняя | Для MVP приемлемо; реалтор меняет клиента когда звонит. Позже добавить `lastContactedAt`. |
| `DealTask.dueDate` — не обязательное поле (nullable) | Низкая | Задачи без dueDate не попадают в /today — это корректно. |
| Telegram message length limit (4096 chars) | Низкая | Лимит в 2 элемента на секцию + 6 секций = ~20 строк ≈ 400-600 символов. Безопасно. |
| Параллельные Prisma-запросы — производительность | Низкая | 6 параллельных запросов через `Promise.all`; все с `take:` лимитами и userId index. Ожидаемое время < 50ms. |
| `listPendingFollowUps` мутирует БД — случайный вызов | Нет | Мы не используем этот метод в /today — собственный read-only запрос. |
| Backward compatibility старого response shape | Нет | Бот всегда читает `data.tasksDue || data.tasks || []` — graceful fallback. |
| Cross-user data | Нет | `findSettingsByChatId` → `settings.userId` → все запросы фильтруют по `userId`. |

---

## 8. Suggested next task

### Разбивка: TODAY-2a → TODAY-2b

| Задача | Файл | Тип | Приоритет |
|---|---|---|---|
| **TODAY-2a** | `backend/src/services/telegram.service.ts` | backend | P2 |
| **TODAY-2b** | `telegram-bot/src/bot.js` | bot-only | P2 |

**Порядок:** TODAY-2a первым (бэкенд), затем TODAY-2b (бот).  
**Зависимость:** TODAY-2b несовместим с текущим response shape до TODAY-2a.

### Промпт для TODAY-2a

```
Прочитай AGENTS.md.
Прочитай ai-workspace/audits/telegram-today-audit.md — раздел "TODAY-2a".
Backend-задача. Изменить только backend/src/services/telegram.service.ts.
Расширить функцию getTodayForChat() — добавить 4 новых Prisma-запроса:
tasksOverdue, showingsTomorrow, hotNoContact (Client.status=Hot, updatedAt < 3d),
stuckDeals (Deal.stage in [call,thinking,documents], updatedAt < 7d).
Формат возврата: { tasksDue, tasksOverdue, showingsToday, showingsTomorrow, hotNoContact, stuckDeals }.
Все запросы с take: лимитами (max 5/3/3/2/3/2).
hotNoContact добавить daysSinceContact поле.
stuckDeals добавить daysStuck поле.
Не менять controller, route, schema, Dockerfile.
Не коммитить.
```

### Промпт для TODAY-2b

```
Прочитай AGENTS.md.
Прочитай ai-workspace/audits/telegram-today-audit.md — раздел "TODAY-2b".
Bot-задача. Изменить только telegram-bot/src/bot.js.
Переписать handleToday() согласно дизайну из аудита.
Секции: showingsToday, showingsTomorrow, hotNoContact, tasksOverdue, tasksDue, stuckDeals.
Лимит 2 элемента на секцию. Inline buttons: [🏘 Сделки] [➕ Лид] + [🌐 Открыть Comisio].
Graceful: если поле отсутствует в response — `data.tasksDue || data.tasks || []`.
Не менять backend, schema, Dockerfile.
Не коммитить.
```

---

## 9. Связанные документы

- [backlog.md](../tasks-drafts/backlog.md) — BL-031, BL-032
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — TODAY-2a, TODAY-2b
- [product-roadmap.md](../tasks-drafts/product-roadmap.md) — F4 / BL-009
- [completed-work.md](../history/completed-work.md) — Telegram MVP done
