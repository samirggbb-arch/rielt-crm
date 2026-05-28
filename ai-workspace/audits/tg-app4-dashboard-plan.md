# TG-APP-4: Mini App Dashboard — Implementation Plan

**Дата:** 2026-05-25  
**Статус:** plan ready — implementation not started  
**Зависимости:** TG-APP-3 ✅ (HMAC auth), TG-APP-5 ✅ (bot buttons)  
**Scope:** `frontend/src/features/telegram/` только

---

## 1. Текущее состояние /tg/dashboard

### TgDashboardPage.tsx — pure shell

```
- Нет API-вызовов
- Нет реальных данных
- 4 статических Link-карточки:
    "Что важно сегодня" → /app/dashboard   ← ❌ переходит в DashboardLayout (не Telegram UX)
    "Сделки"           → /app/deals        ← ❌ DashboardLayout
    "Добавить клиента" → /app/dashboard/clients/new  ← ❌ DashboardLayout
    "Статистика"       → /app/dashboard    ← ❌ дублирует первую
- Footer: "Mini App Shell — TG-APP-2." — устарело
```

### TgDealPage.tsx — pure placeholder
```
- Принимает useParams<{ id }>()
- Показывает заглушку "подключится в TG-APP-3"
- Единственная ссылка: /app/deals/:id (открывает DashboardLayout)
```

### TgClientPage.tsx — pure placeholder
```
- Аналог TgDealPage, заглушка, ссылка на /app/clients/:id
```

---

## 2. Карта доступных API

Все эндпоинты защищены через httpOnly cookie `token`, установленный TgAuthPage после HMAC-верификации.
Axios-клиент (`api`) отправляет `withCredentials: true` — куки идут автоматически.

| API | Эндпоинт | Возвращает | Нужно для |
|---|---|---|---|
| `analyticsApi.getAll()` | `GET /api/analytics` | `{ kpi: { activeDeals, commissionMonth, viewingsWeek, ... }, revenueChart, funnel }` | Блок статистики |
| `dealsApi.getAll()` | `GET /api/deals` | `Deal[]` с `client`, `tasks[]`, `showings[]`, `pipelineStage`, `updatedAt` | Активные сделки, показы сегодня |
| `tasksApi.getAll()` | `GET /api/tasks` | `Task[]` с `dueAt`, `status`, `priority`, `title` | Задачи на сегодня |
| `dealsApi.getById(id)` | `GET /api/deals/:id` | Полный `Deal` | TgDealPage — карточка сделки |

**Не нужны для MVP dashboard:**
- `clientsApi` — клиентов можно получить из deals.client
- `telegramApi` — уже прошли auth
- `propertiesApi` — не нужно на главном экране

**Вывод: новый backend-эндпоинт НЕ нужен.**  
Три параллельных вызова — `analyticsApi.getAll()` + `dealsApi.getAll()` + `tasksApi.getAll()` — покрывают все данные. Точно такой же паттерн использует `DashboardPage.tsx` (PWA).

---

## 3. Логика фильтрации на клиенте

### Активные сделки
```typescript
const INACTIVE_STAGES = new Set(['closed', 'cancelled', 'move_in', 'rejected'])
const activeDeals = deals
  .filter(d => !INACTIVE_STAGES.has(d.pipelineStage))
  .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  .slice(0, 4)
```

### Задачи на сегодня / просроченные
```typescript
const todayStr = new Date().toDateString()
const todayTasks = tasks
  .filter(t => t.status !== 'done' && t.status !== 'cancelled')
  .filter(t => !t.dueAt || new Date(t.dueAt).toDateString() === todayStr || new Date(t.dueAt) < new Date())
  .sort((a, b) => {
    if (!a.dueAt && !b.dueAt) return 0
    if (!a.dueAt) return 1
    if (!b.dueAt) return -1
    return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  })
  .slice(0, 3)
```

### Показы сегодня
```typescript
const todayShowings = deals.flatMap(d =>
  d.showings.filter(s =>
    s.result === 'planned' && new Date(s.scheduledAt).toDateString() === new Date().toDateString()
  ).map(s => ({ ...s, dealTitle: d.title, clientName: d.client?.fullName ?? '' }))
)
```

### Метки стадий (из DealsKanbanPage.tsx, уже есть в кодовой базе)
```typescript
const STAGE_LABELS: Record<string, string> = {
  new_lead: 'Новый лид', call: 'Созвон', viewing: 'Показ', thinking: 'Думает',
  documents: 'Документы', contract: 'Договор', move_in: 'Заселён',
  inquiry: 'Запрос', offer: 'Предложение', closed: 'Закрыта',
  cancelled: 'Отменена', rejected: 'Отказ',
}
```

---

## 4. Предлагаемый MVP layout /tg/dashboard

```
┌──────────────────────────────────────────────┐
│  [Comisio logo]                              │
│  Привет, {user.fullName | 'риэлтор'}!        │
│  {понедельник, 25 мая}                       │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  🔥 СЕГОДНЯ                                  │
│  {N} задач на сегодня · {M} показов          │
│  ─────────────────────────────────────────   │
│  ☑ [Task 1 title]  overdue? → красный        │
│  ☑ [Task 2 title]                            │
│  ☑ [Task 3 title]                            │
│  + Показы сегодня (если есть):               │
│    🏠 {dealTitle} — {time}                   │
│  (empty: "Нет задач на сегодня ✅")          │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  🏘 АКТИВНЫЕ СДЕЛКИ ({count})                │
│  ─────────────────────────────────────────   │
│  [Deal 1] {client.fullName}        [Созвон →]│
│  [Deal 2] {client.fullName}        [Показ  →]│
│  [Deal 3] {client.fullName}        [Думает →]│
│  [Deal 4] {client.fullName}      [Документы→]│
│  (каждая строка — Link to /tg/deals/:id)     │
│  "Все сделки →" → /app/deals                 │
│  (empty: "Нет активных сделок")              │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  📊 СТАТИСТИКА                               │
│  Активных сделок: {N}                        │
│  Комиссия месяца: {₽ formatMoney}            │
│  Показов недели: {N}                         │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  [+ Добавить клиента]   → /app/.../new       │
│  [🌐 Полная версия]     → /app/dashboard     │
└──────────────────────────────────────────────┘
```

---

## 5. Предлагаемый MVP layout /tg/deals/:id

```
← Назад   [deal.title]
           [{pipelineStage label}]

┌──────────────────────────────────────────────┐
│  👤 КЛИЕНТ                                   │
│  {client.fullName}                           │
│  📞 {client.phone}  [tel: ссылка]            │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  💰 СДЕЛКА                                   │
│  {formatMoney(deal.amount)}                  │
│  Тип: {dealType label}                       │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  📋 БЛИЖАЙШАЯ ЗАДАЧА                         │
│  {first open task by dueDate}                │
│  (empty: "Нет открытых задач")               │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│  🏠 СЛЕДУЮЩИЙ ПОКАЗ                          │
│  {first planned showing date+time}           │
│  (empty: "Нет запланированных показов")      │
└──────────────────────────────────────────────┘

[Открыть полную карточку →]   /app/deals/:id
```

---

## 6. Состояния загрузки / ошибки / пустые

### Загрузка (loading)
```tsx
// Skeleton-shimmer — 3 блока-заглушки с animate-pulse
<div className="h-24 rounded-2xl animate-pulse" style={{ background: 'var(--bg-secondary)' }} />
```
Не использовать spinning-wheel — он подходит для auth-loading, не для data-loading.

### Ошибка (error)
```tsx
// Inline card с кнопкой retry
<div className="rounded-2xl border px-4 py-4" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}>
  <p>Не удалось загрузить данные</p>
  <button onClick={reload}>Попробовать снова</button>
</div>
```
Показывать только если все 3 запроса упали (отдельный partially-failed state не нужен для MVP).

### Пустые состояния
- Нет задач: "Нет задач на сегодня ✅" (зелёный акцент)
- Нет сделок: "Нет активных сделок — создайте в полной версии" + Link
- Нет показов: не рендерить секцию показов вообще

---

## 7. Безопасность и данные — подтверждение

| Допущение | Статус |
|---|---|
| Данные приходят через `api` (axios, `withCredentials`) | ✅ — jwt cookie установлен TgAuthPage |
| Прямого доверия к Telegram-клиенту нет | ✅ — HMAC уже проверен в TgAuthPage на бэкенде |
| Изоляция пользователей | ✅ — backend фильтрует `where: { userId: req.userId! }` на всех эндпоинтах |
| initData нигде не хранится после auth | ✅ — TgAuthPage не кладёт его в state/localStorage |
| Cross-user утечка невозможна | ✅ — JWT → userId → Prisma-фильтр |

### Риск: 401 → редирект `/auth/login` в Mini App
Axios-интерцептор делает `window.location.href = '/auth/login'` при 401. В Mini App это рушит UX.  
**Оценка:** Куки живут 7 дней. Сессия Mini App — минуты. Вероятность 401 во время активной сессии крайне мала.  
**Решение для MVP:** не менять интерцептор. Если пользователь получает 401 — видит страницу `/auth/login`, закрывает Mini App, переоткрывает — TgAuthPage re-run HMAC, новый cookie. Это нормальный recovery path.  
**Будущее улучшение (не MVP):** добавить `STATUS_CHECK_URLS.push('/analytics', '/deals', '/tasks')` для `/tg/*` роутов — но это изменение `axios.ts`, вне TG-APP-4 scope.

---

## 8. Рекомендация: Option A — frontend-only

**Выбор: A — только frontend, существующие API**

Обоснование:
- DashboardPage.tsx уже делает 3 параллельных вызова (`analyticsApi + dealsApi + tasksApi`) и вычисляет на клиенте всё что нужно
- Данных в ответе deals достаточно: каждый Deal уже включает `tasks[]` и `showings[]`
- Никакого нового endpoint не нужно
- Риск не вводить изменения в backend (соответствует constraint)
- Время реализации: 1-2 сессии

---

## 9. Точные файлы для изменения

| Файл | Изменение |
|---|---|
| `frontend/src/features/telegram/TgDashboardPage.tsx` | Полная перепись: 3 параллельных API-вызова + реальные секции |
| `frontend/src/features/telegram/TgDealPage.tsx` | Добавить `dealsApi.getById(id)` + render клиент/стадия/задача/показ |
| `frontend/src/features/telegram/TgClientPage.tsx` | Оставить как есть — карточка клиента вне scope MVP |

**Не трогать:**
- `TelegramLayout.tsx` — устраивает
- `TgAuthPage.tsx` — auth работает
- `TgNotLinkedPage.tsx` — OK
- `router/index.tsx` — роуты уже правильные
- `api/*.ts` — все клиенты уже есть
- Backend — ничего не меняем

---

## 10. Риски

| Риск | Вероятность | Влияние | Митигация |
|---|---|---|---|
| 401 → `/auth/login` redirect в Mini App | Низкая (cookie 7d) | Высокое (ломает UX) | Принять для MVP; 7d TTL достаточен |
| Большой payload `dealsApi.getAll()` (100+ deals) | Средняя | Средняя (медленно) | `slice(0, 4)` client-side; нет takeLimit в endpoint |
| `sessionStorage` сбрасывается при закрытии Mini App | Высокая | Низкая | TgAuthPage всегда первый → `setAuth()` снова |
| `window.Telegram.WebApp.BackButton` не работает на iOS | Неизвестна | Низкая | Использовать `<Link to="/tg/dashboard">` как fallback |
| Отсутствие `tg.ready()` / `tg.expand()` на dashboard | — | — | `tg.ready()` уже вызван в TgAuthPage; повторный вызов безвреден |

---

## 11. Следующий промпт (исполнительный)

```
Реализовать TG-APP-4: заменить shell /tg/dashboard и /tg/deals/:id на реальные данные.

Прочитай:
- ai-workspace/audits/tg-app4-dashboard-plan.md (этот файл — полный план)
- frontend/src/features/telegram/TgDashboardPage.tsx (текущий shell)
- frontend/src/features/telegram/TgDealPage.tsx (текущий placeholder)
- frontend/src/features/dashboard/DashboardPage.tsx (образец паттерна Promise.allSettled)
- frontend/src/api/analytics.ts, deals.ts, tasks.ts (готовые клиенты)
- frontend/src/types/deal.ts, task.ts, analytics.ts (типы)

TgDashboardPage.tsx — что делать:
1. Promise.allSettled([analyticsApi.getAll(), dealsApi.getAll(), tasksApi.getAll()])
2. Секция "Сегодня": задачи (dueAt = today || overdue, status != done/cancelled), показы (result='planned', today)
3. Секция "Активные сделки": filter !['closed','cancelled','move_in','rejected'].includes(pipelineStage), slice(0,4), каждая → Link to /tg/deals/:id
4. Секция "Статистика": kpi.activeDeals, kpi.commissionMonth (formatMoney), kpi.viewingsWeek
5. Кнопки: "Добавить клиента" → /app/dashboard/clients/new, "Полная версия" → /app/dashboard
6. Greeting: useAuthStore (s) => s.user — показать fullName, дату
7. Loading: animate-pulse skeleton; Error: inline card + reload; Empty: inline текст
8. Удалить устаревший footer "Mini App Shell — TG-APP-2"

TgDealPage.tsx — что делать:
1. dealsApi.getById(id) — один вызов
2. Показать: client.fullName + phone (tel: link), pipelineStage label, amount (formatMoney)
3. Ближайшая задача: первая task с status='open' по dueDate
4. Следующий показ: первый showing с result='planned' по scheduledAt
5. CTA кнопка: "Открыть полную карточку" → /app/deals/:id (оставить)
6. Loading/error/not-found состояния

Запрещено:
- не менять backend
- не менять schema
- не менять telegram-bot
- не менять TelegramLayout, TgAuthPage, TgNotLinkedPage, TgClientPage
- не менять package.json, env, Dockerfile
- не добавлять зависимости
- не коммитить
- не хранить initData
- не логировать секреты
```

---

## 12. Обновление tracking docs после реализации

После выполнения промпта из секции 11:

- `backlog.md`: BL-029 → `✔️ done`
- `product-roadmap.md`: TG-APP-4 → `done`
- `next-execution-plan.md`: TG-APP-4 → ✅ done; новый #1 = TODAY-2a
- `completed-work.md`: добавить раздел TG-APP-4
