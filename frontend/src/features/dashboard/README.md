# Dashboard

Файлы:

- [DashboardPage.tsx](./DashboardPage.tsx)
- [DashboardLayout.tsx](../../components/layout/DashboardLayout.tsx)

## Что это

Экран `/app/dashboard` - продуктовый дашборд RieltCRM, перенесенный из standalone HTML-макета `RieltCRM Dashboard.html` в React/Vite frontend.

Сейчас экран работает как frontend presentation layer:

- sidebar и topbar находятся в `DashboardLayout`;
- KPI, график выручки, воронка, задачи и таблица сделок находятся в `DashboardPage`;
- данные упакованы в typed-массивы внутри feature;
- внешний HTML/CSS не подключается напрямую;
- стили собраны на TailwindCSS и существующих font utilities;
- вкладки и CTA теперь подключены к защищенным route внутри `/app`.

## Состав экрана

1. `DashboardLayout`
   Общий защищенный shell приложения: навигация, поиск, уведомления, профиль, logout.

2. `DashboardPage`
   Контент дашборда: заголовок периода, фильтры, KPI, revenue chart, funnel, tasks, recent deals.

3. `PrivateRoute`
   Защита маршрута в [router/index.tsx](../../router/index.tsx): без token пользователь уходит на `/auth/login`.

## Схема защиты

```text
Пользователь
  |
  v
/auth/login
  |
  | успешный логин
  v
authStore.token
  |
  v
PrivateRoute
  |
  | token есть
  v
/app/dashboard -> DashboardLayout -> DashboardPage
  |
  | API-запросы
  v
axios interceptor -> Authorization: Bearer <token>
  |
  | 401
  v
logout -> /auth/login
```

## Что защищено

- Все routes внутри `/app` закрыты через `PrivateRoute`.
- Навигационные разделы `dashboard`, `deals`, `clients`, `properties`, `calendar`, `tasks`, `reports`, `integrations`, `settings`, `help`, `notifications` работают внутри общего protected shell.
- API-клиент добавляет `Authorization: Bearer <token>` в [api/axios.ts](../../api/axios.ts).
- При `401` frontend сбрасывает auth state и возвращает пользователя на login.
- Logout в topbar вызывает `authStore.logout()` и переводит на `/auth/login`.

## Что кликабельно

- sidebar-вкладки;
- кнопки topbar: поиск, помощь, уведомления, профиль, logout;
- CTA в dashboard: период, экспорт, новая сделка, подробно, все задачи, все статусы, открыть все сделки;
- карточки задач и строки последних сделок.

## Что важно не хранить на frontend

- Секреты API, ключи интеграций, SMTP/Telegram tokens.
- Полные права пользователя и ACL как единственный источник правды.
- Проверки владения клиентами, сделками и объектами.

Frontend может скрывать элементы UI по роли, но backend обязан повторно проверять доступ к данным.

## Данные

Текущие данные в `DashboardPage.tsx` статические:

- `kpis`
- `funnel`
- `tasks`
- `recentDeals`

Когда backend будет готов, их лучше заменить на отдельные endpoints:

- `GET /api/analytics/dashboard`
- `GET /api/tasks/today`
- `GET /api/deals/recent`

Формат ответа стоит держать близким к текущим typed-моделям в файле, чтобы не переписывать UI.

## Проверка

```bash
cd frontend
npm run build
npm run dev
```

Маршрут:

```text
http://localhost:5173/app/dashboard
```

Для открытия route нужен token в `authStore`; иначе приложение отправит на `/auth/login`.
