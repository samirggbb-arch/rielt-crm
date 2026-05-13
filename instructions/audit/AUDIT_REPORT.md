# Аудит кода — BieltCRM MVP
> Дата: 2026-05-12 | Охват: весь исходный код backend + frontend

---

## ЧАСТЬ 1 — ЧТО РЕАЛИЗОВАНО (статус по фичам)

| Модуль / фича | Статус | Примечание |
|---|---|---|
| Вход / регистрация / сброс пароля | ✅ Готово | |
| Дашборд (KPI, графики, сделки, задачи) | ✅ Готово | данные реальные |
| Список клиентов (поиск, сортировка, пагинация) | ⚠️ Частично | пагинация сломана |
| Создание клиента | ⚠️ Частично | поля `clientType`, `leadSource`, `utm` молча теряются |
| Редактирование/просмотр клиента | ⚠️ Частично | комментарии — хак через поле notes |
| Kanban сделок (аренда) | ✅ Готово | |
| Kanban сделок (продажа/покупка/коммерция) | ⚠️ Частично | колонки отображаются неверно |
| Создание сделки (модалка) | ✅ Готово | |
| Редактирование сделки | ⚠️ Частично | вкладка «Документы» — заглушка |
| Список объектов | ⚠️ Частично | фейковые имена агентов, фейковое кол-во фото |
| Создание объекта (модалка) | ✅ Готово | |
| Редактирование объекта | ⚠️ Частично | вкладка «История» — заглушка |
| Загрузка фото (Supabase Storage) | ⚠️ Частично | удалённые фото не удаляются из Storage |
| Задачи | ✅ Готово | |
| Календарь (месяц / неделя) | ⚠️ Частично | нет обработки ошибок, Google Sync — заглушка |
| Настройки (профиль, безопасность, уведомления, модули, команда, API-ключи) | ⚠️ Частично | биллинг — фейк, смена пароля без проверки текущего |
| Админ-панель (обзор, тенанты, пользователи, доступ) | ⚠️ Частично | вкладки «Биллинг» и «Поддержка» — заглушки |
| Интеграция Telegram | ✅ Готово | |
| AI-помощник (парсинг лидов из Telegram) | ⚠️ Частично | неверное имя модели Claude, кэш-заголовок не отправляется |
| Страница «Отчёты» | ❌ Заглушка | все цифры хардкод (142,8 млн ₽, 28% и т.д.) |
| Страница «Помощь» | ❌ Заглушка | хардкод (12 гайдов, 28 FAQ) |
| Страница «Уведомления» | ❌ Заглушка | хардкод (5 новых, 1 критичное, 14 сегодня) |
| Глобальный поиск | ❌ Не работает | переходит в список клиентов, поиска нет |
| Мобильная вёрстка | ❌ Сломано | сайдбар скрывается без замены |
| Тёмная тема | ❌ Не работает | тоггл есть, CSS-переменных нет |
| Синхронизация с Google Calendar | ❌ Заглушка | кнопка отключена |
| Импорт CSV (клиенты / объекты) | ❌ Не работает | кнопки без обработчиков |
| Загрузка документов (сделки) | ❌ Заглушка | явная надпись «Заглушка документов» |

---

## ЧАСТЬ 2 — КРИТИЧЕСКИЕ ПРОБЛЕМЫ (CRITICAL)

### 🔴 БЕЗОПАСНОСТЬ

#### [CRIT-1] Реальные секреты в репозитории (`backend/.env`)
Файл `.env` с боевыми данными лежит в проекте:
- Supabase URL + anon key + **service-role key** (полный обход RLS)
- `JWT_SECRET=change-me` — дефолтный, из `.env.example`, не менялся
- `TELEGRAM_BOT_SECRET` — боевой 48-символьный токен
- `AUTH_DEBUG=true` — логирует JWT-превью в stdout

**Что сделать:** немедленно ротировать service-role key, JWT_SECRET и Telegram bot secret в Supabase/сервере. Добавить `.env` в `.gitignore`.

#### [CRIT-2] Поддельные JWT-токены (`backend/src/utils/jwt.ts:3`)
```ts
const SECRET = process.env.JWT_SECRET || 'change_me_in_production'
```
Если `JWT_SECRET` не задан — используется публично известный фоллбэк. Любой желающий может подделать JWT для любого userId.

**Что сделать:** заменить фоллбэк на `throw new Error('JWT_SECRET is required')` и падать при старте.

#### [CRIT-3] Telegram-бот: все endpoints открыты (`backend/src/routes/telegram.routes.ts:11-22`)
`/api/telegram/bot/*` (включая `botCreateLead`, `botRentAction`) не требуют `authMiddleware`. Проверяется только заголовок `x-telegram-bot-secret`, который лежит в открытом `.env`. Любой, у кого есть доступ к файлу, может создавать сделки/клиентов от имени любого пользователя.

#### [CRIT-4] JWT хранится в `localStorage` (`frontend/src/store/authStore.ts`)
Zustand persist сохраняет access token в `localStorage` — уязвим к XSS. Любой скрипт на странице может его прочитать.

**Рекомендация:** использовать `sessionStorage` или `httpOnly` cookie.

#### [CRIT-5] `getAuthenticatedSupabase()` создаёт новый клиент на каждый вызов (`frontend/src/lib/supabase.ts:20-26`)
Задачи, календарь, форма сделки, фото и настройки создают новый Supabase-клиент при каждом запросе. Утечка соединений, memory leak при нормальном использовании.

**Что сделать:** сделать один синглтон-клиент, обновлять сессию через `supabase.auth.setSession()`.

---

### 🔴 ФУНКЦИОНАЛЬНЫЕ БАГИ

#### [CRIT-6] Prod-код всегда работает с dev-базой (`backend/src/utils/prisma.ts:5-8`)
```ts
const dbAbsPath = path.resolve(__dirname, '../../dev.db')
```
`DATABASE_URL` из окружения не используется в рантайме. В production приложение подключается к SQLite-файлу из dev-окружения. Весь Prisma-путь фактически нерабочий.

#### [CRIT-7] Неверное имя модели Claude (`backend/src/services/claude.service.ts:3`)
Код использует `claude-haiku-4-5` — такой модели не существует. Все вызовы ИИ получают 404/400 от API и падают в `fallbackParse` (regex-парсинг). Парсинг лидов через AI **не работает**.

**Что сделать:** заменить на `claude-haiku-4-5-20251001`.

#### [CRIT-8] `PrivateRoute` редиректит до восстановления сессии (`frontend/src/router/index.tsx`)
При жёстком обновлении страницы `token` в Zustand равен `null` на ~100мс, пока `getSession()` не завершился. Пользователя выбрасывает на `/auth/login`. Нужен флаг `loading` в authStore, блокирующий редирект до завершения инициализации.

#### [CRIT-9] Пагинация клиентов сломана (`frontend/src/features/clients/pages/ClientsListPage.tsx:521-525`)
Кнопка страницы `1` всегда имеет класс `active`. Даже на странице 5 — первая кнопка остаётся выделенной как активная.

#### [CRIT-10] Prisma-схема не описывает production-данные (`backend/prisma/schema.prisma`)
Схема содержит только `User`, `PasswordResetToken`, `Client`. Все остальные таблицы (deals, properties, profiles, settings, и т.д.) существуют только в Supabase-миграциях. Prisma — это артефакт раннего прототипа без реального использования в prod.

#### [CRIT-11] Смена пароля не требует текущего пароля (`frontend/src/features/settings/SettingsPage.tsx:266`)
```ts
authApi.resetPassword({ newPassword: passwords.next })
// passwords.current собирается в форме, но не передаётся на сервер
```
Любой залогиненный пользователь меняет пароль без подтверждения старого.

#### [CRIT-12] Сервис сделок работает только с Supabase (`backend/src/services/deals.service.ts`)
В отличие от clients.service и analytics.service, deals.service не имеет Prisma-fallback. В локальном/offline режиме все endpoints сделок возвращают 500.

---

## ЧАСТЬ 3 — ПРЕДУПРЕЖДЕНИЯ (WARN)

### Backend

| # | Файл | Проблема |
|---|---|---|
| W-1 | `app.ts:53` | `setInterval(() => undefined, 60_000)` — бессмысленный интервал, мешает graceful shutdown |
| W-2 | `app.ts:21` | CORS разрешает только один origin — при любой ошибке в `FRONTEND_URL` весь frontend ломается |
| W-3 | `app.ts` | Нет глобального error middleware — unhandled rejection крашит процесс |
| W-4 | `auth.middleware.ts:6` | `req.userId` типизирован как `string \| undefined`, но везде использется с `!` — при пропущенном middleware → runtime crash |
| W-5 | `jwt.ts:10` | `jwt.verify` без `{ algorithms: ['HS256'] }` — теоретически принимает `alg: none` в старых версиях |
| W-6 | `telegram.controller.ts:85-87` | Телефон не валидируется при создании лида через бот — обходит `PHONE_RE` validator |
| W-7 | `telegram.controller.ts:204` | `botParseLead` возвращает HTTP 200 при ошибке с `{ aiSkipped: true }` — маскирует ошибки |
| W-8 | `telegram.service.ts:511` | `listActiveRentDeals` загружает ВСЕ сделки пользователя, фильтрует в JS |
| W-9 | `deals.service.ts` | После каждого create/update вызывается `getDeal()` — 4 доп. Supabase-запроса на каждую операцию |
| W-10 | `deals.service.ts:592` | `exportDealsCsv` загружает все сделки в память без лимита |
| W-11 | `deals.service.ts:418` | `performRentAction` с неизвестным action делает пустой UPDATE — сделка не меняется, активность пишется |
| W-12 | `clients.service.ts:71` | `ilike` с `%${search}%` — значение `search` с символами `,`, `.`, `%` может ломать PostgREST-синтаксис |
| W-13 | `clients.service.ts:218` | Prisma `updateClient` — WHERE только по `id` без `userId`; ownership-check и update не атомарны |
| W-14 | `properties.service.ts:190-192` | `updateProperty` сначала удаляет все фото, затем сохраняет новые — не атомарно; при ошибке сохранения фото теряются |
| W-15 | `properties.service.ts:205` | `deletePhoto` не проверяет, удалилась ли строка — возвращает `{ success: true }` при любом результате |
| W-16 | `settings.service.ts:77` | Дефолты содержат `active_until: '2025-06-10'` (уже истёк) и `card_last_four: '4832'` — фейк в prod |
| W-17 | `settings.controller.ts:41` | `req.body` передаётся в `updateNotifications` без валидации — можно перезаписать `notification_prefs` произвольным JSON |
| W-18 | `settings.service.ts:357` | `revokeApiKey` не проверяет, принадлежит ли ключ пользователю — возвращает success при 0 affected rows |
| W-19 | `admin.service.ts:165` | `mapAdminUser` делает 4 Supabase-запроса на пользователя × 12 пользователей = 48 запросов параллельно при загрузке admin overview |
| W-20 | `admin.service.ts:94` | `checkAdminAccess` дёргает Supabase Auth на каждый запрос к admin-endpoint, включая poll при загрузке меню |
| W-21 | `analytics.service.ts:185-191` | Prisma try/catch блок ничего не делает — мёртвый код |
| W-22 | `analytics.service.ts:66` | Все сделки загружаются в память для подсчёта KPI — нет SQL-агрегации |
| W-23 | `ai-limits.service.ts:33-88` | Race condition: check и increment не атомарны; два параллельных запроса могут оба пройти лимит |
| W-24 | `ai-limits.service.ts:92` | `logAiCall` молча игнорирует ошибки insert |
| W-25 | `claude.service.ts:81` | `cache_control: { type: 'ephemeral' }` задан, но заголовок `anthropic-beta: prompt-caching-2024-07-31` не отправляется — кэш не работает |
| W-26 | `claude.service.ts:29` | Логика умножения бюджета сломана: `< 1000 ? × 1000 : × 1` — `"до 999"` → 999 000 руб, `"до 1500"` → 1 500 руб |
| W-27 | `email.ts` | `sendPasswordResetEmail` — мёртвый код в Supabase-деплое; transporter создаётся при старте без нужды |
| W-28 | `admin.service.ts:184` | Пользователи `gmail.com` объединяются в один тенант — логический баг группировки |

### Frontend

| # | Файл | Проблема |
|---|---|---|
| W-29 | `router/index.tsx` | `/app/clients/:id` зарегистрирован дважды (конфликт с `/app/dashboard/clients/:id`) |
| W-30 | `router/index.tsx` | Нет 404-роута — опечатка в URL рендерит пустую страницу |
| W-31 | `store/authStore.ts` | `logout()` не вызывает `authApi.logout()` — Supabase-сессия может зависнуть |
| W-32 | `api/tasks.ts:80` | `getAll` не фильтрует по `user_id` в запросе — полагается исключительно на RLS |
| W-33 | `api/tasks.ts` | `create` использует `useAuthStore.getState().user?.id` — при cold start `userId = undefined`, `user_id` вставляется как `null` |
| W-34 | `api/errors.ts` | Сообщение «Запусти проект из корня командой npm run dev» попадает к end-user в prod |
| W-35 | `DashboardPage.tsx:443` | Задачи с названием ≤ 2 символа (`OK`, `QA`) молча скрываются |
| W-36 | `DashboardPage.tsx:601-603` | `loadDashboard()` вызывается дважды после создания сделки — два параллельных fetch |
| W-37 | `DashboardPage.tsx:455-456` | `activeTasks`/`overdueTasks` пересчитываются при каждом рендере без `useMemo` |
| W-38 | `AppSectionPage.tsx` | Reports/Help/Notifications показывают хардкоднутые цифры как реальные |
| W-39 | `ClientsListPage.tsx:208` | `activeDealsCount = Math.min(24, clients.filter(...).length \|\| 24)` — без клиентов показывает `24` как реальное число |
| W-40 | `ClientsListPage.tsx` | `statusCounts` считает только текущую страницу — при пагинации счётчики меняются |
| W-41 | `ClientsListPage.tsx:275-286` | Кнопки «Импорт CSV» и «Экспорт» не имеют `onClick` — мёртвые кнопки |
| W-42 | `ClientsListPage.tsx:340` | Кнопка «Фильтры» без `onClick` — мёртвая |
| W-43 | `ClientsListPage.tsx:94-118` | `sourceFor`, `clientSubtitle` — выводят сфабрикованные данные (роль «Юр. лицо · инвест» и т.д.) |
| W-44 | `ClientNewPage.tsx:155-162` | Поля `clientType`, `leadSource`, `utm` собраны в форме, но не включены в payload API |
| W-45 | `ClientEditPage.tsx:121` | Загружаются ВСЕ сделки пользователя для фильтрации по клиенту на frontend |
| W-46 | `ClientEditPage.tsx:252` | Dropdown меню не закрывается при клике вне — нет click-outside |
| W-47 | `ClientForm.tsx` | Компонент существует, но нигде не используется — мёртвый код |
| W-48 | `DealsKanbanPage.tsx:714` | Для продажа/покупка/коммерция несколько pipeline-стадий попадают в одну колонку — логика `byStage` неверна |
| W-49 | `DealsKanbanPage.tsx:648` | При ошибке удаления сделки используется `alert()` — нарушение UI-паттерна |
| W-50 | `DealsKanbanPage.tsx:822-834` | Фильтры «Агент/Период/Клиент» и колокол — мёртвые кнопки |
| W-51 | `DealsKanbanPage.tsx:605` | `pipelineFilter` по умолчанию `'rent'` — Kanban пустой для пользователей только с продажами |
| W-52 | `DealForm.tsx:63-88` | Форма сделки обращается напрямую к Supabase, минуя REST API — разные паттерны доступа к данным |
| W-53 | `DealEditPage.tsx:239-271` | Полный re-fetch сделки после каждого добавления задачи/показа — лишние запросы, мерцание |
| W-54 | `DealEditPage.tsx:524-530` | Вкладка «Документы» — явная заглушка «Заглушка документов» в prod |
| W-55 | `DealEditPage.tsx:287` | `runRentAction('reject')` использует `window.prompt()` — нарушение UI-паттерна |
| W-56 | `DealEditPage.tsx:80` / `DealsKanbanPage.tsx:77` | `statusFromStage` продублирован в двух файлах — надо вынести в utils |
| W-57 | `PropertiesListPage.tsx:218` | `photoCount \|\| Math.max(5, (index+2)*3)` — при отсутствии фото показывает фейковые числа (6, 9, 12...) |
| W-58 | `PropertiesListPage.tsx:253-259` | Имена агентов `'Мария К.'`, `'Илья П.'`, `'Виктор Т.'` — фейк по `index % 3` |
| W-59 | `PropertiesListPage.tsx:730-735`, `751` | Фильтры «Тип», «Комнат», «Площадь», «Сортировка» — мёртвые кнопки |
| W-60 | `PropertyNewPage.tsx` | Страница существует, но не доступна из навигации — мёртвый роут |
| W-61 | `PropertyEditPage.tsx:138` | Смена статуса делает полный `updateProperty` вместо PATCH одного поля |
| W-62 | `PropertyEditPage.tsx:365` | Вкладка «История» — две хардкоднутые записи с комментарием «будет позже» |
| W-63 | `PhotoUpload.tsx` | `removePhoto` удаляет только из UI, но не из Supabase Storage — файлы накапливаются |
| W-64 | `PhotoUpload.tsx` | 20 файлов в цикле `for await` — нет лимита параллельности, нет прогресса |
| W-65 | `CalendarPage.tsx:55` | `Promise.all` без try/catch — при ошибке загрузка зависает навсегда |
| W-66 | `CalendarPage.tsx:118` | `monday` пересоздаётся при каждом рендере → `loadEvents` пересоздаётся → лишние запросы |
| W-67 | `CalendarPage.tsx` | Прямые Supabase-запросы в компоненте — нет типизации, нет обработки ошибок |
| W-68 | `CreateEventModal.tsx` | Задача создаётся напрямую в Supabase без связи с `client_id` / `deal_id` |
| W-69 | `SettingsPage.tsx:254` | Валидация нового пароля не требует uppercase + цифру (как в Register) — несогласованная политика |
| W-70 | `SettingsPage.tsx:213` | `uploadAvatar` сохраняет весь `profileForm` включая несохранённые поля — побочный эффект |
| W-71 | `SettingsPage.tsx:523` | Фейковая история платежей: дата `'10 мая 2025'` хардкодом |
| W-72 | `AdminPage.tsx` | `/admin` защищён только `PrivateRoute` (любой залогиненный пользователь видит оболочку) — нет frontend-guard на admin-role |
| W-73 | `AdminPage.tsx:303` | `failedPaymentsStub = Math.round(summary.usersCount / 3)` — фейковая метрика в бейдже |
| W-74 | `AdminPage.tsx:355` | Поиск в admin — поле без `onChange`, мёртвый UI |
| W-75 | `DashboardLayout.tsx:101` | Badge задач хардкодом `'7'` в конфиге navItems — виден как `7` при ошибке загрузки |
| W-76 | `DashboardLayout.tsx:403-414` | Ссылка «Тариф и оплата» ведёт на `/app/settings` вместо `/app/settings?tab=billing` |
| W-77 | `DashboardLayout.tsx:366-377` | Глобальный поиск переходит в список клиентов — не настоящий поиск |
| W-78 | `DashboardLayout.tsx:248` | При каждом обновлении страницы: 3 API-вызова (deals count, tasks count, admin check, settings) |
| W-79 | `DashboardLayout.tsx` | Нет мобильного сайдбара — приложение неюзабельно на мобильных |
| W-80 | `ForgotPasswordPage.tsx:23` | `onSubmit` без try/catch — при ошибке API таймер всё равно запускается, письмо не отправлено |
| W-81 | `ForgotPasswordPage.tsx:39` + `ResetPasswordPage.tsx` | Имя бренда `BieltCRM` вместо `RieltCRM` |
| W-82 | `Input.tsx` / `Select.tsx` | `label` без `htmlFor` — клик по лейблу не фокусирует поле |
| W-83 | `PasswordStrengthBar.tsx` | Текст `'Weak'`, `'Good'`, `'Strong'` по-английски в русском UI |
| W-84 | `ThemeSwitcher.tsx` | `data-theme` применяется, но CSS-переменные темной темы не определены — тёмная тема визуально не работает |
| W-85 | `KpiCard.tsx` | Компонент нигде не используется — мёртвый код |
| W-86 | `types/deal.ts` + `types/task.ts` | `DealTaskPriority: 'normal'` vs `TaskPriority: 'medium'` — разные енумы для одного понятия |
| W-87 | `tailwind.config.js` | Цвета (`#2D5BFF`, `#0B1020`) прописаны напрямую в компонентах, минуя Tailwind-токены |

---

## ЧАСТЬ 4 — МЁРТВЫЙ КОД

| Файл / элемент | Описание |
|---|---|
| `backend/src/utils/email.ts` | `sendPasswordResetEmail` не вызывается в Supabase-деплое; nodemailer запускается без нужды |
| `backend/src/services/analytics.service.ts:185-191` | Prisma try/catch ничего не делает |
| `backend/src/services/deals.service.ts:306-329` | `legacyPayload` fallback — создаёт неполные записи сделок, никогда не должен успешно срабатывать |
| `backend/prisma/seed.js` | Дублирует `seed.ts`; canonical версия неясна |
| `frontend/src/components/ui/KpiCard.tsx` | Компонент не используется нигде |
| `frontend/src/features/clients/components/ClientForm.tsx` | Не используется ни в `ClientNewPage`, ни в `ClientEditPage` |
| `frontend/src/features/deals/pages/DealNewPage.tsx` + `DealForm.tsx` | Не доступны из навигации; создание через `CreateDealModal` |
| `frontend/src/features/properties/pages/PropertyNewPage.tsx` | Не доступна из навигации; создание через `CreatePropertyModal` |
| `backend/src/utils/supabase.ts` | `getEnvConfig()` пересоздаётся на каждый вызов, хотя клиенты кэшированы |

---

## ЧАСТЬ 5 — ПРИОРИТИЗИРОВАННЫЙ ПЛАН ИСПРАВЛЕНИЙ

### Немедленно (блокируют безопасность/данные)
1. Ротировать Supabase service-role key, JWT_SECRET, Telegram bot secret
2. Убрать `AUTH_DEBUG=true` из prod `.env`
3. Исправить JWT fallback — fail-fast при старте
4. Исправить имя модели Claude: `claude-haiku-4-5` → `claude-haiku-4-5-20251001`
5. Добавить `authMiddleware` на `/api/telegram/bot/*` endpoints

### Высокий приоритет (ломают UX)
6. Исправить `getAuthenticatedSupabase()` — сделать синглтон
7. Добавить флаг `loading` в `authStore` — убрать flash-redirect при refresh
8. Исправить активную кнопку пагинации клиентов (всегда page 1)
9. Добавить try/catch в `CalendarPage.loadEvents`
10. Добавить проверку текущего пароля в `SettingsPage.changePassword`

### Средний приоритет (качество данных и UI)
11. Убрать фейковые данные из `AppSectionPage` (Reports/Help/Notifications)
12. Убрать фейковые имена агентов и фейковые счётчики фото в Properties
13. Исправить `byStage` для pipeline продажа/покупка/коммерция
14. Подключить обработчики к мёртвым кнопкам (Import, Export, Filters)
15. Перенести `statusFromStage` в общий utils

### Низкий приоритет (технический долг)
16. Включить `cache_control` хедер для Anthropic API
17. Добавить атомарный DELETE+INSERT для фото объекта
18. Починить удаление файлов из Supabase Storage при `removePhoto`
19. Убрать `setInterval(() => undefined, 60_000)` из `app.ts`
20. Добавить 404-роут в React Router
21. Перевести `PasswordStrengthBar` на русский
22. Добавить CSS-переменные для тёмной темы
23. Удалить мёртвый код (KpiCard, ClientForm, DealNewPage, PropertyNewPage, legacyPayload)
