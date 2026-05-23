Нужно полностью мигрировать бэкенд с Supabase на Prisma.

ТЕКУЩЕЕ СОСТОЯНИЕ:
- В schema.prisma есть только: User, PasswordResetToken, Client
- deals.service.ts — Supabase-only, падает с SUPABASE_NOT_CONFIGURED
- properties.service.ts — Supabase-only, падает с SUPABASE_NOT_CONFIGURED  
- settings.service.ts — частично работает на Prisma
- analytics.service.ts — возвращает нули без Supabase

ЗАДАЧА 1 — Добавить модели в backend/prisma/schema.prisma:

Deal:
  id String @id @default(cuid())
  title String
  status String @default("Запрос")
  stage String @default("new")
  budget Float?
  commission Float?
  notes String?
  userId String
  clientId String?
  propertyId String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  tasks DealTask[]
  activities DealActivity[]
  showings DealShowing[]
  @@map("deals")

DealTask:
  id String @id @default(cuid())
  title String
  completed Boolean @default(false)
  dueDate DateTime?
  dealId String
  userId String
  createdAt DateTime @default(now())
  deal Deal @relation(fields: [dealId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id])
  @@map("deal_tasks")

DealActivity:
  id String @id @default(cuid())
  type String
  description String
  dealId String
  userId String
  createdAt DateTime @default(now())
  deal Deal @relation(fields: [dealId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id])
  @@map("deal_activities")

DealShowing:
  id String @id @default(cuid())
  date DateTime
  address String?
  notes String?
  dealId String
  userId String
  createdAt DateTime @default(now())
  deal Deal @relation(fields: [dealId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id])
  @@map("deal_showings")

Property:
  id String @id @default(cuid())
  title String
  type String
  address String
  price Float?
  area Float?
  rooms Int?
  floor Int?
  totalFloors Int?
  description String?
  status String @default("active")
  userId String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  photos PropertyPhoto[]
  deals Deal[]
  @@map("properties")

PropertyPhoto:
  id String @id @default(cuid())
  url String
  propertyId String
  createdAt DateTime @default(now())
  property Property @relation(fields: [propertyId], references: [id], onDelete: Cascade)
  @@map("property_photos")

UserSettings:
  id String @id @default(cuid())
  userId String @unique
  notifications Json?
  modules Json?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@map("user_settings")

ApiKey:
  id String @id @default(cuid())
  name String
  key String @unique
  userId String
  createdAt DateTime @default(now())
  expiresAt DateTime?
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@map("api_keys")

TeamMember:
  id String @id @default(cuid())
  email String
  role String @default("agent")
  ownerId String
  createdAt DateTime @default(now())
  owner User @relation(fields: [ownerId], references: [id], onDelete: Cascade)
  @@map("team_members")

Также добавь связи в модель User:
  deals Deal[]
  properties Property[]
  settings UserSettings?
  apiKeys ApiKey[]
  teamMembers TeamMember[]
  dealTasks DealTask[]
  dealActivities DealActivity[]
  dealShowings DealShowing[]

Также добавь связь clientId в Deal → Client (опциональная)
Также добавь связь propertyId в Deal → Property (опциональная)

ЗАДАЧА 2 — Переписать deals.service.ts полностью на Prisma:
Реализовать все методы используя prisma из backend/src/utils/prisma.ts:
- getAll(userId) — все сделки пользователя
- getById(id, userId) — одна сделка
- create(userId, data) — создать сделку
- update(id, userId, data) — обновить
- delete(id, userId) — удалить
- updateStatus(id, userId, status) — сменить статус
- updateStage(id, userId, stage) — сменить этап
- getTasks(dealId, userId) — задачи сделки
- createTask(dealId, userId, data) — создать задачу
- updateTask(taskId, userId, data) — обновить задачу
- deleteTask(taskId, userId) — удалить задачу

ЗАДАЧА 3 — Переписать properties.service.ts полностью на Prisma:
Реализовать все методы:
- getAll(userId) — все объекты
- getById(id, userId) — один объект
- create(userId, data) — создать
- update(id, userId, data) — обновить
- delete(id, userId) — удалить

ЗАДАЧА 4 — Обновить settings.service.ts:
Добавить реализацию на Prisma для:
- updateNotifications(userId, data) — сохранять в UserSettings
- updateModules(userId, data) — сохранять в UserSettings
- createApiKey(userId, data) — создавать ApiKey
- revokeApiKey(userId, keyId) — удалять ApiKey

ЗАДАЧА 5 — Добавить роут /api/tasks в app.ts:
Фронтенд обращается на /api/tasks — этого роута нет.
Создать backend/src/routes/tasks.routes.ts и
backend/src/controllers/tasks.controller.ts:
- GET /api/tasks — все задачи пользователя (из DealTask)
- POST /api/tasks — создать задачу
- PATCH /api/tasks/:id — обновить задачу
- DELETE /api/tasks/:id — удалить задачу

Добавить в app.ts:
import tasksRoutes from './routes/tasks.routes'
app.use('/api/tasks', tasksRoutes)

ЗАДАЧА 6 — Создать новую миграцию:
После всех изменений выполнить:
cd backend
DATABASE_URL="postgresql://rielt_user:devpassword@localhost:5432/rielt_crm" \
  npx prisma migrate dev --name add_deals_properties_settings

ВАЖНО:
- Использовать только prisma из backend/src/utils/prisma.ts
- Не использовать Supabase нигде
- Все методы должны фильтровать по userId для безопасности
- Обработка ошибок через try/catch
- После всех изменений закоммитить и запушить в main

Выполни все задачи по порядку.