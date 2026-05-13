# Dashboard Interactions Spec

Файл-основа для дальнейшей реализации поведения всех кнопок, вкладок и интерактивных элементов dashboard.

Связанные файлы:

- [DashboardLayout.tsx](../../components/layout/DashboardLayout.tsx)
- [DashboardPage.tsx](./DashboardPage.tsx)
- [router/index.tsx](../../router/index.tsx)
- [README.md](./README.md)

## Цель

Этот документ фиксирует:

- что делает каждый интерактивный элемент;
- куда он ведет;
- какие данные ему нужны;
- какие проверки и валидации должны быть до выполнения действия;
- где действие должно обрабатываться: frontend, backend или оба слоя.

## Общие правила

1. Все действия внутри `/app/*` выполняются только при наличии `authStore.token`.
2. Frontend не считается источником истины по доступам.
3. Любое действие, меняющее данные, должно повторно валидироваться на backend.
4. Если backend отвечает `401`, пользователь выходит из сессии и уходит на `/auth/login`.
5. Если действие зависит от сущности, которой нет или к которой нет доступа, backend должен вернуть `404` или `403`, а frontend должен показать понятное состояние ошибки.

## Слои ответственности

### Frontend

- доступность кнопки;
- базовая валидация формы;
- disabled/loading/error state;
- подтверждение опасных действий;
- навигация;
- optimistic UI только там, где это безопасно.

### Backend

- проверка токена;
- проверка роли и прав;
- проверка существования сущности;
- проверка бизнес-ограничений;
- запись аудита для критичных действий.

## Sidebar

### `Дашборд`

- Тип: навигация
- Откуда: sidebar
- Куда: `/app/dashboard`
- Зависимости: авторизация
- Frontend-проверки:
  - token существует
- Backend-проверки:
  - нет, если данные на странице статические;
  - при подключении analytics endpoint нужна проверка токена

### `Сделки`

- Тип: навигация
- Куда: `/app/deals`
- Данные:
  - список сделок
  - фильтры
  - воронка
- Нужные API:
  - `GET /api/deals`
  - `GET /api/deals/funnel`
- Проверки:
  - token
  - право на просмотр сделок

### `Клиенты`

- Тип: навигация
- Куда: `/app/dashboard/clients`
- Нужные API:
  - `GET /api/clients`
- Проверки:
  - token
  - право `clients:read`

### `Объекты`

- Тип: навигация
- Куда: `/app/properties`
- Нужные API:
  - `GET /api/properties`
- Проверки:
  - token
  - право `properties:read`

### `Календарь`

- Тип: навигация
- Куда: `/app/calendar`
- Нужные API:
  - `GET /api/calendar/events`
- Проверки:
  - token
  - право `calendar:read`

### `Задачи`

- Тип: навигация
- Куда: `/app/tasks`
- Нужные API:
  - `GET /api/tasks`
- Проверки:
  - token
  - право `tasks:read`

### `Отчёты`

- Тип: навигация
- Куда: `/app/reports`
- Нужные API:
  - `GET /api/reports/summary`
  - `GET /api/reports/revenue`
- Проверки:
  - token
  - право `reports:read`

### `Интеграции`

- Тип: навигация
- Куда: `/app/integrations`
- Нужные API:
  - `GET /api/integrations`
- Проверки:
  - token
  - право `integrations:read`

### `Настройки`

- Тип: навигация
- Куда: `/app/settings`
- Нужные API:
  - `GET /api/me`
  - `GET /api/settings`
- Проверки:
  - token
  - право `settings:read`

## Topbar

### Поиск

- Тип: action/navigation
- Текущее поведение: переход в клиентов
- Целевое поведение:
  - открыть global search overlay или перейти на страницу результатов
- Возможный route:
  - `/app/search`
- Нужные API:
  - `GET /api/search?q=...`
- Frontend-валидация:
  - trim строки
  - минимальная длина запроса `>= 2`
  - debounce `250-400ms`
- Backend-валидация:
  - лимит длины запроса
  - ограничение по доступным сущностям
  - rate limit

### Помощь

- Тип: навигация
- Куда: `/app/help`
- Проверки:
  - token

### Уведомления

- Тип: навигация
- Куда: `/app/notifications`
- Нужные API:
  - `GET /api/notifications`
  - `PATCH /api/notifications/:id/read`
- Проверки:
  - token
  - читать только свои уведомления

### Профиль

- Тип: навигация
- Куда: `/app/settings`
- Нужные API:
  - `GET /api/me`

### `Выйти`

- Тип: action
- Текущее поведение:
  - `authStore.logout()`
  - redirect на `/auth/login`
- Целевое расширение:
  - инвалидировать refresh token на backend, если он появится
- Нужные API:
  - `POST /api/auth/logout`
- Frontend-валидация:
  - кнопка всегда доступна авторизованному пользователю
- Backend-валидация:
  - токен валиден

## Header Controls Dashboard

### Сегмент периода `Сегодня / Неделя / Месяц / Квартал / Год`

- Тип: фильтр
- Влияет на:
  - KPI
  - revenue chart
  - funnel
  - tasks summary
- Состояние:
  - локальный state + query params в будущем
- Рекомендуемый query:
  - `?range=day|week|month|quarter|year`
- Нужные API:
  - `GET /api/analytics/dashboard?range=month`
- Frontend-валидация:
  - только допустимые enum-значения
- Backend-валидация:
  - enum range
  - доступ к аналитике

### Кнопка даты `01 - 31 мая`

- Тип: фильтр
- Целевое поведение:
  - открыть date range picker
- Влияет на:
  - chart
  - KPI
  - export
- Нужные API:
  - тот же analytics endpoint с `dateFrom` и `dateTo`
- Frontend-валидация:
  - `dateFrom <= dateTo`
  - диапазон не пустой
  - максимальный допустимый период, например `365 дней`
- Backend-валидация:
  - дата валидна
  - диапазон в допустимых границах

### `Экспорт`

- Тип: action
- Куда: сейчас `/app/reports`
- Целевое поведение:
  - экспорт PDF/XLSX/CSV
- Нужные API:
  - `POST /api/reports/export`
- Payload:
  - `range`
  - `dateFrom`
  - `dateTo`
  - `format`
  - `filters`
- Frontend-валидация:
  - выбран формат
  - диапазон валиден
  - кнопка disabled во время загрузки
- Backend-валидация:
  - право `reports:export`
  - лимиты размера выгрузки
  - аудит операции

### `Новая сделка`

- Тип: action/navigation
- Куда: сейчас `/app/deals`
- Целевое поведение:
  - открыть форму создания сделки
- Целевой route:
  - `/app/deals/new`
- Нужные API:
  - `POST /api/deals`
- Поля формы:
  - клиент
  - объект
  - сумма
  - этап
  - ответственный
- Frontend-валидация:
  - обязательные поля заполнены
  - сумма > 0
  - этап входит в допустимый список
- Backend-валидация:
  - право `deals:create`
  - клиент и объект существуют
  - ответственный допустим для текущего пользователя

## Revenue Panel

### Сегмент `День / Нед / Мес`

- Тип: фильтр
- Влияет на:
  - агрегацию revenue chart
- Нужные API:
  - `GET /api/reports/revenue?groupBy=month`
- Frontend-валидация:
  - только enum `day|week|month`
- Backend-валидация:
  - корректность `groupBy`

### `Подробно`

- Тип: навигация
- Куда: `/app/reports`
- Поведение:
  - открыть страницу развернутой аналитики
- Проверки:
  - token
  - `reports:read`

## Tasks Panel

### `Все задачи`

- Тип: навигация
- Куда: `/app/tasks`
- Проверки:
  - token
  - `tasks:read`

### Карточка задачи

- Тип: навигация/action
- Текущее поведение: переход в `/app/tasks`
- Целевое поведение:
  - открыть details drawer или страницу задачи
- Целевой route:
  - `/app/tasks/:id`
- Нужные API:
  - `GET /api/tasks/:id`
  - `PATCH /api/tasks/:id`
- Frontend-валидация:
  - id существует в current list
- Backend-валидация:
  - задача принадлежит доступной области данных

### Чекбокс задачи

- Тип: mutation
- Целевое поведение:
  - смена статуса `done / open`
- Нужные API:
  - `PATCH /api/tasks/:id/status`
- Frontend-валидация:
  - disabled во время запроса
- Backend-валидация:
  - допустимый переход статуса
  - право `tasks:update`

## Recent Deals Panel

### `Все статусы`

- Тип: фильтр
- Целевое поведение:
  - dropdown статусов
- Значения:
  - `all`
  - `inquiry`
  - `viewing`
  - `offer`
  - `closed`
- Нужные API:
  - `GET /api/deals?status=offer`
- Frontend-валидация:
  - только допустимые enum

### `К сделкам`

- Тип: навигация
- Куда: `/app/deals`

### `Открыть все сделки`

- Тип: навигация
- Куда: `/app/deals`

### Строка сделки

- Тип: навигация
- Целевое поведение:
  - открыть карточку сделки
- Целевой route:
  - `/app/deals/:id`
- Нужные API:
  - `GET /api/deals/:id`
- Backend-валидация:
  - право `deals:read`
  - доступ к конкретной сделке

## Клиенты

### `+ Добавить клиента`

- Тип: navigation/form
- Route:
  - `/app/dashboard/clients/new`
- API:
  - `POST /api/clients`
- Frontend-валидация:
  - `fullName` обязателен
  - `phone` обязателен
  - `email` опционален, но если заполнен, должен быть валидным
- Backend-валидация:
  - право `clients:create`
  - уникальность, если требуется по бизнес-правилам

### `Изменить`

- Тип: navigation/form
- Route:
  - `/app/dashboard/clients/:id`
- API:
  - `GET /api/clients/:id`
  - `PATCH /api/clients/:id`

### `Удалить`

- Тип: destructive action
- API:
  - `DELETE /api/clients/:id`
- Frontend-валидация:
  - confirm dialog
  - disabled во время запроса
- Backend-валидация:
  - право `clients:delete`
  - клиент не связан с запрещающими удаление сущностями, если это правило есть

## Минимальная матрица прав

```text
dashboard:read
clients:read
clients:create
clients:update
clients:delete
deals:read
deals:create
deals:update
tasks:read
tasks:update
reports:read
reports:export
settings:read
integrations:read
notifications:read
```

## Ошибки и состояния

### Обязательно в UI

- `loading`
- `empty`
- `error`
- `forbidden`
- `not found`
- `success`

### Минимальные правила

- mutation-кнопки блокируются на время запроса;
- повторный submit запрещен, пока первый запрос не завершен;
- destructive actions всегда требуют подтверждения;
- ошибки backend показываются рядом с действием, а не теряются в консоли.

## Порядок реализации

1. Довести route и страницы `deals`, `tasks`, `reports`, `properties`.
2. Вынести карту интеракций в typed config при необходимости.
3. Подключить реальные analytics endpoints для dashboard.
4. Сделать global search.
5. Подключить export.
6. Подключить детальные формы `deal create/edit` и `task details`.

## Что использовать как source of truth

- Поведение доступа: [README.md](./README.md)
- Реальные route: [router/index.tsx](../../router/index.tsx)
- Shell и topbar: [DashboardLayout.tsx](../../components/layout/DashboardLayout.tsx)
- Кнопки и панели dashboard: [DashboardPage.tsx](./DashboardPage.tsx)
