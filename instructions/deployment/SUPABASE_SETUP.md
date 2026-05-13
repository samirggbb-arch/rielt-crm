# Supabase Setup

Этот файл фиксирует, как подключить проект к реальному Supabase-проекту и какие команды использовать дальше.

## Что уже подготовлено

- локальный `supabase/config.toml`
- migration: [20260506150000_crm_foundation.sql](./supabase/migrations/20260506150000_crm_foundation.sql)
- env templates:
  - [backend/.env.example](./backend/.env.example)
  - [frontend/.env.example](./frontend/.env.example)

## Что нужно от тебя

1. Создать новый проект в Supabase UI.
2. Получить:
   - `Project URL`
   - `anon public key`
   - `service_role key`
   - `project ref`
3. Создать `Personal Access Token`:
   - Supabase Dashboard
   - `Account Settings -> Access Tokens`

## Команды привязки

В корне проекта:

```bash
export SUPABASE_ACCESS_TOKEN=YOUR_ACCESS_TOKEN
supabase login --token "$SUPABASE_ACCESS_TOKEN"
supabase link --project-ref YOUR_PROJECT_REF
```

## Заполнение env

`backend/.env`

```bash
PORT=5001
FRONTEND_URL=http://127.0.0.1:3000
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
JWT_SECRET=change-me
```

`frontend/.env`

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_API_URL=http://127.0.0.1:5001/api
```

## Применение схемы

После link:

```bash
supabase db push
```

Если нужен reset локального контейнера:

```bash
supabase db reset
```

## Что развернется

- `profiles`
- `clients`
- `properties`
- `property_photos`
- `deals`
- `tasks`
- `notifications`
- `api_keys`
- RLS для всех пользовательских таблиц
- buckets:
  - `avatars`
  - `property-photos`

## Модель auth

- frontend использует `Supabase Auth`
- backend принимает bearer token от Supabase session
- backend верифицирует пользователя через Supabase
- CRUD и аналитика ходят в Postgres через Supabase clients

## Что делать после подключения

1. `supabase db push`
2. `npm run build` в `frontend`
3. `npm run build` в `backend`
4. запустить frontend и backend
5. зарегистрировать первого пользователя через `/auth/signup`

## Важно

- `service_role key` только для backend
- `anon key` можно использовать во frontend
- `SUPABASE_ACCESS_TOKEN` не коммитится
- buckets и RLS уже описаны в migration
