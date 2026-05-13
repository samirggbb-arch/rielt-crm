# Avito Integration

Инструкция по интеграции Авито в раздел `Объекты` RieltCRM.

## Назначение

Этот документ описывает:

- что уже реализовано в коде;
- какие таблицы и endpoints используются;
- как работать с интеграцией локально;
- что ещё нужно доделать для реального production-подключения Авито.

## Что уже реализовано

### Backend

Добавлен отдельный модуль `avito`:

- `backend/src/services/avito.service.ts`
- `backend/src/controllers/avito.controller.ts`
- `backend/src/routes/avito.routes.ts`

Подключён в:

- `backend/src/app.ts`

### Supabase

Добавлена миграция:

- `supabase/migrations/20260513113000_avito_integration_foundation.sql`

Она создаёт таблицы:

- `avito_accounts`
- `avito_publications`
- `avito_item_stats_daily`
- `avito_conversations`
- `avito_messages`

### Frontend

Добавлены:

- `frontend/src/api/avito.ts`
- `frontend/src/types/avito.ts`

Обновлены страницы:

- `frontend/src/features/properties/pages/PropertiesListPage.tsx`
- `frontend/src/features/properties/pages/PropertyEditPage.tsx`

## Что умеет текущая версия

### 1. Импорт объектов с Авито -> CRM

Endpoint:

- `POST /api/avito/import-items`

Логика:

- берёт access token из `avito_accounts`;
- вызывает `GET /core/v1/items`;
- нормализует объявления;
- создаёт или обновляет объекты в `properties`;
- сохраняет публикацию в `avito_publications`;
- подтягивает внешние фото в `property_photos`.

UI:

- кнопка `Импорт с Авито` в списке объектов;
- такая же кнопка есть в карточке объекта.

### 2. Публикация объектов из CRM -> Авито

Endpoints:

- `POST /api/avito/properties/:propertyId/publish`
- `GET /api/avito/feed/:token.xml`

Логика:

- для аккаунта создаётся `feed_token`;
- backend генерирует XML feed по URL вида:
  - `/api/avito/feed/:token.xml`
- при публикации backend вызывает Avito autoload API с этим feed URL;
- статус фиксируется в `avito_publications`.

### 3. Обновление цены

Endpoint:

- `POST /api/avito/properties/:propertyId/sync-price`

Логика:

- находит `avito_publications.external_item_id`;
- отправляет цену объекта в Avito;
- обновляет `last_price_sync_at`.

### 4. Статистика по объекту

Endpoint:

- `GET /api/avito/properties/:propertyId/stats?days=7`
- `GET /api/avito/properties/:propertyId/stats?days=30`

Логика:

- вызывает Avito stats API;
- сохраняет снимок в `avito_item_stats_daily`;
- возвращает summary для UI.

UI:

- в карточке объекта есть блок `Авито`;
- можно загрузить статистику за `7` или `30` дней.

### 5. Входящие сообщения Авито -> CRM

Endpoint:

- `POST /api/avito/incoming-message`

Авторизация:

- заголовок `x-avito-webhook-secret`

Логика:

- находит аккаунт по `avito_user_id`;
- создаёт или обновляет диалог в `avito_conversations`;
- сохраняет сообщение в `avito_messages`;
- автоматически создаёт клиента в `clients`, если его ещё нет.

Это уже покрывает основу сценария:

- пришло сообщение с Авито;
- в CRM появился клиент;
- диалог и сообщение сохранены в базе.

## Маршруты API

### Защищённые

- `GET /api/avito/account`
- `PUT /api/avito/account`
- `POST /api/avito/import-items`
- `GET /api/avito/properties/:propertyId/publication`
- `POST /api/avito/properties/:propertyId/publish`
- `POST /api/avito/properties/:propertyId/sync-price`
- `GET /api/avito/properties/:propertyId/stats`

### Публичные / интеграционные

- `GET /api/avito/feed/:token.xml`
- `POST /api/avito/incoming-message`

## Что нужно указать в env

### Backend

Минимум:

```env
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
JWT_SECRET=
PUBLIC_API_BASE_URL=http://127.0.0.1:5001
AVITO_WEBHOOK_SECRET=some-long-random-secret
```

### Что хранится в базе

В `avito_accounts` сейчас сохраняются:

- `avito_user_id`
- `client_id`
- `client_secret`
- `access_token`
- `refresh_token`
- `token_expires_at`

Важно:

- сейчас credentials сохраняются в таблице, чтобы можно было быстро отлаживать локально;
- для production лучше вынести чувствительные токены в Vault или зашифрованное хранилище.

## Как тестировать локально

### 1. Применить миграции

```bash
supabase db push
```

### 2. Запустить проект

```bash
npm run dev
```

### 3. Открыть объекты

Раздел:

- `/app/properties`

Карточка объекта:

- `/app/properties/:id`

### 4. Заполнить настройки Авито

В карточке объекта, в блоке `Авито`, заполнить:

- `Avito User ID`
- `Название профиля`
- `Client ID`
- `Client Secret`
- `Access token`

И нажать:

- `Сохранить аккаунт`

### 5. Протестировать импорт

Нажать:

- `Импорт с Авито`

Ожидаемое поведение:

- объявления подтянутся в `properties`;
- публикации запишутся в `avito_publications`;
- фото попадут в `property_photos`.

### 6. Протестировать входящее сообщение

Пример запроса:

```bash
curl -X POST http://127.0.0.1:5001/api/avito/incoming-message \
  -H "Content-Type: application/json" \
  -H "x-avito-webhook-secret: some-long-random-secret" \
  --data '{
    "avitoUserId": "123456",
    "chatId": "chat-001",
    "messageId": "msg-001",
    "propertyExternalId": "987654321",
    "customerId": "cust-001",
    "customerName": "Иван",
    "customerPhone": "+7 (999) 111-22-33",
    "text": "Здравствуйте, объект ещё актуален?",
    "sentAt": "2026-05-13T09:30:00+03:00"
  }'
```

Ожидаемое поведение:

- создастся или обновится запись в `avito_conversations`;
- создастся запись в `avito_messages`;
- если клиента не было, он появится в `clients`.

## Ограничения текущей версии

### 1. Реальный Avito API ещё нужно откалибровать

В коде уже заложены вызовы:

- `core/v1/items`
- `autoload`
- `update_price`
- `stats`

Но точный shape некоторых payload Avito нужно проверить на реальном аккаунте.

### 2. XML feed пока MVP-уровня

XML уже генерируется, но для production нужно:

- уточнить полный формат полей по недвижимости;
- добавить больше атрибутов объявления;
- проверить требования Avito к изображениям и категориям.

### 3. Telegram ещё не связан с Avito-сообщениями до конца

Сейчас есть backend ingest и авто-создание клиента.

Следующий этап:

- отправка нового Avito-сообщения в Telegram-бот;
- inline-кнопки:
  - `Добавить в CRM`
  - `Ответить`
  - `Спам`
- сохранение исходящего ответа обратно в `avito_messages`.

### 4. PDF-предложение ещё не начато

Для этой части лучше делать отдельный модуль:

- выбор 3-5 объектов;
- серверная генерация PDF;
- шаблон презентации с фото, ценой, адресом, описанием.

## Следующие шаги

Рекомендуемый порядок:

1. Подключить реальный Avito account и проверить `import-items`.
2. Проверить `publish` и feed URL на тестовом объявлении.
3. Подключить реальный webhook/polling входящих сообщений.
4. Довести Telegram-уведомления и ответы.
5. После этого делать PDF-предложения.

## Где смотреть код

### Backend

- `backend/src/services/avito.service.ts`
- `backend/src/controllers/avito.controller.ts`
- `backend/src/routes/avito.routes.ts`

### Frontend

- `frontend/src/api/avito.ts`
- `frontend/src/types/avito.ts`
- `frontend/src/features/properties/pages/PropertiesListPage.tsx`
- `frontend/src/features/properties/pages/PropertyEditPage.tsx`

### База

- `supabase/migrations/20260513113000_avito_integration_foundation.sql`
