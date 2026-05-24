# Аудит проекта RieltCRM MVP

Дата: 2026-05-21  
Ветка: `dev`  
Режим: анализ без исправлений кода

## Краткий итог

Проект уже имеет неплохую базовую дисциплину: backend закрывает основные CRM-роуты через `authMiddleware`, JWT-секрет обязателен, cookies `httpOnly`, Prisma type-check проходит, production `.env` с секретами не закоммичены, `npm audit --omit=dev` не нашел известных production-уязвимостей.

Главные риски сейчас:

1. Возможная межпользовательская утечка через `clientId` / `propertyId` при создании и обновлении сделок.
2. Telegram webhook может принять запрос без секрета, если `TELEGRAM_BOT_SECRET` не задан.
3. Supabase legacy-миграции массово выдают `grant select ... to anon` на чувствительные таблицы.
4. Смена пароля из настроек фронта фактически не соответствует backend API.
5. Frontend lint сейчас красный: 20 errors, 7 warnings.

## Проверки

Выполнено:

- `git status --short --branch`: ветка `dev`, рабочее дерево уже было грязным до аудита.
- `npx tsc --noEmit --project backend/tsconfig.json`: OK.
- `npx tsc --noEmit --project frontend/tsconfig.app.json`: OK.
- `npm run lint --workspace frontend`: FAIL, 20 errors / 7 warnings.
- `npm audit --omit=dev`: OK, `found 0 vulnerabilities`.
- Проверка tracked env-файлов: реальные `.env` не tracked; tracked только `.env.example`, `frontend/.env.production`.

Не выполнялось:

- Интеграционные тесты API: в проекте нет выделенных test scripts.
- E2E/UI-тесты: Playwright/Cypress не настроены.
- Реальные проверки Avito/Telegram внешних API: требуют боевых интеграций и сетевых сценариев.

## Состояние git до аудита

До создания этого файла уже были:

- modified: `instructions/prompts/db_migration_prisma.md`
- untracked: `AUDIT_REPORT.md`
- untracked: `Rieltcrm ui fixes prompt.md`

Я не менял эти файлы.

## Критичные и высокие риски

### 1. Сделку можно связать с чужим клиентом или объектом

Файл: `backend/src/services/deals.service.ts`

В `createDeal` и `updateDeal` значения `input.clientId` и `input.propertyId` напрямую пишутся в сделку:

- `clientId: input.clientId || null`
- `propertyId: input.propertyId || null`
- при update аналогично через `data['clientId']`, `data['propertyId']`

При этом перед записью нет проверки, что указанные `clientId` и `propertyId` принадлежат текущему `userId`. Если пользователь узнает/подберет ID чужого клиента или объекта, он может привязать его к своей сделке. После этого `getDeal` возвращает `client` и `property` через include, то есть появляется риск утечки чужих контактов и данных объекта.

Риск: высокий.  
Рекомендация: перед create/update проверять `client.findFirst({ id, userId })` и `property.findFirst({ id, userId })`; при несовпадении возвращать 404/400. Желательно покрыть тестом на cross-user attach.

### 2. Telegram webhook открыт, если секрет не задан

Файл: `backend/src/controllers/telegram.controller.ts`

`botWebhook` проверяет секрет только если он существует:

```ts
const secret = process.env.TELEGRAM_BOT_SECRET
if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
  res.status(401).end()
  return
}
```

Если переменная окружения пуста или не передана в production, endpoint `/api/telegram/webhook` отвечает `200` и запускает обработку webhook без авторизации.

Риск: высокий.  
Рекомендация: в production требовать наличие `TELEGRAM_BOT_SECRET` на старте приложения; в webhook возвращать 503/401, если секрет не настроен.

### 3. Supabase legacy grants дают `select` анонимам на чувствительные таблицы

Файл: `supabase/migrations/20260513082000_public_table_grants.sql`

Миграция выдает `grant select on ... to anon` для `profiles`, `clients`, `deals`, `api_keys`, `telegram_link_tokens`, `subscriptions`, `ai_call_logs` и других таблиц. RLS-политики в других миграциях в основном ограничивают доступ `to authenticated`, поэтому anon без policy обычно не увидит строки, но сама модель прав слишком широкая и хрупкая: любое добавление anon policy, view/function или ошибка RLS может открыть данные.

Риск: высокий для legacy Supabase-контура.  
Рекомендация: убрать anon grants со всех приватных CRM-таблиц. Оставлять публичным только то, что реально нужно для публичного feed/storage. Для Avito feed использовать service-role backend или отдельную минимальную public view.

### 4. Форма смены пароля не соответствует backend API

Файлы:

- `frontend/src/features/settings/SettingsPage.tsx`
- `frontend/src/api/auth.ts`
- `backend/src/controllers/auth.controller.ts`
- `backend/src/services/auth.service.ts`

Фронт в настройках отправляет:

```ts
authApi.resetPassword({ currentPassword, newPassword })
```

Backend `/api/auth/reset-password` ожидает `{ token, newPassword }`, не требует авторизации и ищет `PasswordResetToken`. В результате смена пароля из личного кабинета не должна работать корректно: `currentPassword` игнорируется, `token` отсутствует.

Риск: высокий как функциональный дефект безопасности.  
Рекомендация: разделить API:

- `POST /api/auth/reset-password` для публичного reset по token.
- `POST /api/auth/change-password` под `authMiddleware`, с проверкой текущего пароля.

### 5. Frontend lint не проходит

Команда: `npm run lint --workspace frontend`

Результат: 20 errors, 7 warnings.

Основные группы:

- `react-hooks/set-state-in-effect` во многих страницах.
- `react-hooks/immutability` в `PropertiesListPage.tsx`.
- `@typescript-eslint/no-explicit-any` в `RevenueChart.tsx`.
- `@typescript-eslint/no-unused-vars` в `DealsKanbanPage.tsx`.
- `react-refresh/only-export-components` в `EmptyState.tsx`.

Риск: средний. TypeScript проходит, но CI с lint будет красным, а часть правил указывает на реальные проблемы с React 19/Compiler-совместимостью.

## Средние риски

### 6. Нет единой runtime validation для части auth/settings endpoints

`/auth/forgot-password` и `/auth/reset-password` не используют Zod middleware, хотя login/signup валидируются. Settings endpoints валидируются вручную и частично.

Риск: средний.  
Рекомендация: добавить Zod-схемы для forgot/reset/change-password/settings payloads.

### 7. Admin check логирует список админских email

Файл: `backend/src/services/admin.service.ts`

`logger.info('[ADMIN CHECK]', { userId, userEmail, userEmailLower, adminEmails, isAdmin })` пишет в логи и email пользователя, и полный список `ADMIN_EMAILS`.

Риск: средний.  
Рекомендация: логировать только `userId` и `isAdmin`, список админов не писать.

### 8. ApiKey в Prisma-контуре хранится открытым текстом

В Supabase-контуре ключ хешируется SHA-256, а в Prisma schema есть `ApiKey.key String @unique`, и `settings.service.ts` сохраняет raw token.

Риск: средний.  
Рекомендация: унифицировать с Supabase-подходом: хранить `keyHash` + `lastFour`, raw token показывать только один раз при создании.

### 9. Auth state фронта не восстанавливает пользователя с сервера

`authStore` хранит только `user` в `sessionStorage`, а `App.tsx` просто ставит `initialized=true`. При наличии валидной httpOnly cookie, но пустом sessionStorage, `/app/*` отправит пользователя на login без попытки `/auth/me`.

Риск: средний/UX.  
Рекомендация: на старте приложения вызвать `/auth/me`; если cookie валидна, заполнить `user`.

### 10. Avito-сервис завязан на legacy Supabase, хотя комментарии говорят о переходе на Prisma

`backend/src/utils/supabase.ts` сообщает, что Supabase phasing out и сервисы должны падать на Prisma, но `avito.service.ts` полностью требует `supabase()`.

Риск: средний.  
Рекомендация: либо явно оставить Avito как Supabase-only модуль, либо перенести таблицы Avito в Prisma schema и убрать расхождение архитектуры.

## Понятность и поддерживаемость

Сильные стороны:

- Четкое разделение `routes -> controllers -> services`.
- В новых Prisma-модулях есть user scoping по основным list/get/delete операциям.
- Миграции Prisma присутствуют и последовательны.
- `db:push` заблокирован по умолчанию, есть guard.
- Dockerfile собирает frontend/backend в multi-stage образ.

Проблемы:

- В проекте одновременно живут две модели БД: Supabase/Postgres public schema и Prisma schema с другими именами полей (`profiles` vs `users`, `full_name` vs `fullName`, `amount` vs `budget`). Это повышает риск багов и усложняет onboarding.
- Часть старых документов и audit-файлов противоречит текущему состоянию: например, старый отчет говорит про localStorage token, а текущий auth уже cookie + sessionStorage user.
- Некоторые modules выглядят как заглушки (`settings` plan hardcoded, admin grant/revoke stub).
- Нет tests как обязательного safety net.

## Безопасность: что уже хорошо

- JWT secret обязателен, фоллбэка `change_me` в текущем коде нет.
- Auth cookie `httpOnly`; в production `secure`.
- CORS whitelist есть, credentials включены осознанно.
- Global rate limit и отдельный auth limiter есть.
- `npm audit --omit=dev` не нашел production-уязвимостей.
- Реальные `.env` не tracked в git.
- `backend/.env.example` явно предупреждает не коммитить `.env`.

## Рекомендованный порядок работ

1. Закрыть cross-user attach в `deals.service.ts`.
2. Сделать `TELEGRAM_BOT_SECRET` обязательным для production и webhook.
3. Исправить change-password flow: отдельный защищенный endpoint.
4. Убрать anon grants в Supabase legacy migrations или добавить отдельную hardening migration.
5. Убрать логирование `ADMIN_EMAILS`.
6. Привести API keys к hash-only хранению.
7. Добавить backend tests минимум на auth, deal ownership, Telegram/Avito auth.
8. Починить frontend lint или осознанно ослабить React Compiler правила, если они сейчас преждевременны.
9. Принять архитектурное решение: Prisma-only или Supabase+Prisma hybrid с четкими границами.

## Минимальный набор тестов, которого не хватает

- `POST /api/deals`: нельзя создать сделку с чужим `clientId`.
- `PUT /api/deals/:id`: нельзя заменить `clientId`/`propertyId` на чужие.
- `/api/telegram/webhook`: без секрета в production не принимает запрос.
- `/api/telegram/bot/*`: без `x-telegram-bot-secret` всегда 401.
- `/api/auth/change-password`: требует текущий пароль и меняет пароль только текущего пользователя.
- `/api/settings/api-keys`: raw key не сохраняется в БД.
- Frontend smoke: refresh `/app/dashboard` с валидной cookie восстанавливает `/auth/me`.

