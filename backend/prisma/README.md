# Правила работы с базой данных

## ❌ НИКОГДА не делай

```bash
prisma db push          # Удаляет таблицы без возможности отката!
npm run db:push         # Заблокировано — выдаст ошибку
```

`prisma db push` **перезаписывает схему напрямую**, может удалить колонки
и таблицы без предупреждения. Запрещён на любом окружении.

## ✅ Локальная разработка

```bash
# Создать новую миграцию после изменения schema.prisma:
cd backend
npm run db:migrate -- --name описание_изменения

# Примеры:
npm run db:migrate -- --name add_telegram_chat_id
npm run db:migrate -- --name add_deal_priority_field
npm run db:migrate -- --name create_notifications_table
```

## ✅ Продакшн

Миграции применяются **автоматически** при каждом деплое через Dockerfile:

```dockerfile
CMD ["sh", "-c", "prisma migrate deploy && node dist/app.js"]
```

`prisma migrate deploy` применяет только новые pending-миграции,
никогда не удаляет существующие данные.

## Структура миграций

```
prisma/migrations/
├── 20260513152904_init/
│   └── migration.sql          ← начальная схема (users, clients, auth)
├── 20260514092508_add_deals_properties_settings/
│   └── migration.sql          ← сделки, объекты, настройки, задачи
└── migration_lock.toml        ← фиксирует провайдер (postgresql)
```

## Если нужно добавить колонку

1. Отредактируй `schema.prisma`
2. Запусти `npm run db:migrate -- --name add_<column_name>`
3. Закоммить и `migration.sql` и изменённый `schema.prisma`
4. На проде — применится автоматически при следующем деплое
