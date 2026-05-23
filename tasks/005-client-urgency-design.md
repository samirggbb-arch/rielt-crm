# Task 005: Client Urgency Statuses — Design

**Тип:** design-only (без изменений runtime кода)  
**Дата создания:** 2026-05-21  
**BL-ссылка:** BL-005  
**Статус:** design ready  
**Следующий шаг:** создать task 005a (backend) и 005b (frontend) на основе этого файла

---

## 1. Цель

Убедиться, что urgency-статусы клиентов (Hot / Warm / Cold) работают корректно: отображаются в списке, фильтруются, редактируются, используются в уведомлениях и не конфликтуют с lifecycle-статусом «Закрыт».

---

## 2. Бизнес-ценность

Агент по аренде работает с 20–50 клиентами одновременно. Urgency-статус — главный инструмент приоритизации:
- **Hot** → созвониться сегодня
- **Warm** → отработать в течение 3 дней
- **Cold** → есть в базе, не срочно

Scheduler уже отправляет Telegram-напоминание за Hot-клиентами без контакта 3+ дней.  
Matching-алгоритм уже фильтрует клиентов по `status IN (Hot, Warm)`.  
Если статус сломан или отображается неверно — агент теряет приоритеты и получает мусорные уведомления.

---

## 3. Текущее состояние (ключевое открытие)

**Поле `status` уже существует в схеме и частично работает.** BL-005 создавался до аудита кода.

### Что работает

| Компонент | Статус |
|---|---|
| `Client.status String @default("Warm")` в schema.prisma | Есть |
| Backend: фильтрация по status в `listClients` | Есть |
| Backend: create/update принимают status | Есть |
| Frontend: цветные badge в списке (rose/amber/slate) | Есть |
| Frontend: фильтр-чипы (Все / Hot / Warm / Cold / Closed) | Есть |
| Frontend: select в форме создания/редактирования | Есть |
| Scheduler: `status: 'Hot'` в no-contact уведомлении | Есть |
| Scheduler: `status: { in: ['Hot', 'Warm'] }` в matching | Есть |
| Zod-валидация на фронте: `z.enum(['Hot','Warm','Cold','Closed'])` | Есть |

### Что сломано или проблематично

| Проблема | Файл | Строка | Серьёзность |
|---|---|---|---|
| `STATUS_LABELS`, `STATUS_TONE`, `STATUS_DOT` не содержат ключ `Closed` | `ClientsListPage.tsx` | 18–34 | Визуальный баг: badge Closed клиента рендерится с `undefined` классом |
| `clientSubtitle()` возвращает хардкод-фейк на основе status | `ClientsListPage.tsx` | 114–118 | Вводит в заблуждение, не несёт данных |
| `status` — тип `String` в Prisma, не enum | `schema.prisma` | 53 | Нет DB-уровня валидации |
| `Closed` в том же поле что Hot/Warm/Cold — семантический конфликт | schema + frontend | — | Архитектурный запах (urgency vs lifecycle) |
| Backend Zod-валидация не проверяет enum значения status при update | `clients.service.ts` | 169–214 | Можно записать произвольную строку |

---

## 4. Файлы для изучения перед реализацией

```
backend/prisma/schema.prisma                          — текущее поле status в модели Client
backend/src/services/clients.service.ts               — create, update, list логика
backend/src/controllers/clients.controller.ts         — Zod-валидация, validateClientListQuery
backend/src/scheduler.ts                              — использование status в cron-задачах
backend/src/services/telegram.service.ts              — noContactNotification принимает client

frontend/src/features/clients/pages/ClientsListPage.tsx   — badge, filter chips, clientSubtitle
frontend/src/features/clients/pages/ClientEditPage.tsx    — отображение статуса при редакции
frontend/src/features/clients/components/ClientForm.tsx   — select и Zod-схема
frontend/src/api/clients.ts                               — типы Client, ClientStatus
```

---

## 5. Ожидаемое изменение модели данных

### Минимальный вариант (рекомендован)

Поле `status` остаётся одним полем. Исправляется только его использование.

```
До:   status  String  @default("Warm")   ← свободная строка
После: status  String  @default("Warm")  ← без изменения схемы (миграция не нужна)
```

Валидация значений переносится на уровень backend Zod-схемы.  
Допустимые значения: `Hot | Warm | Cold | Closed`  
Дефолт: `Warm`  
Миграция: **не требуется** (тип не меняется, значения уже хранятся корректно).

### Расширенный вариант (для будущего рассмотрения)

Разделить urgency и lifecycle в разные поля:

```prisma
status    String  @default("active")   // lifecycle: active | closed
urgency   String  @default("Warm")     // urgency: Hot | Warm | Cold
```

Плюс: семантически чисто.  
Минус: миграция с преобразованием данных, изменение API, все существующие клиенты требуют backfill.  
**Решение о расширенном варианте — отдельный ADR. В задачу 005a/005b не включать.**

---

## 6. Влияние на backend

### Что нужно изменить

| Файл | Изменение |
|---|---|
| `clients.service.ts` | Добавить Zod-валидацию status при updateClient: `z.enum(['Hot','Warm','Cold','Closed']).optional()` |
| `clients.service.ts` | Убедиться что `where: { id, userId }` есть в update (issue C1 из аудита 2026-05-21) |
| `clients.controller.ts` | Проверить validateClientListQuery — принимает ли `Closed` как допустимый filter |

### Что не нужно трогать

- `scheduler.ts` — логика использует `status: 'Hot'` корректно, менять не нужно
- `telegram.service.ts` — интерфейс `noContactNotification` не зависит от типа status
- Маршруты — без изменений

---

## 7. Влияние на frontend

### Что нужно исправить

| Файл | Строки | Изменение |
|---|---|---|
| `ClientsListPage.tsx` | 18–34 | Добавить `Closed` в `STATUS_LABELS`, `STATUS_TONE`, `STATUS_DOT` |
| `ClientsListPage.tsx` | 114–118 | Удалить fake `clientSubtitle` логику на основе status, заменить на реальные данные или убрать |
| `ClientEditPage.tsx` | 15–23 | Аналогично добавить `Closed` в локальные maps если они там неполные |

### Что не нужно трогать

- `ClientForm.tsx` — Zod-схема и select уже корректны (`z.enum(['Hot','Warm','Cold','Closed'])`)
- Логика фильтрации — filter chips уже работают
- API-вызовы — без изменений

---

## 8. Влияние на Telegram / уведомления

Изменений в логике уведомлений **не требуется**.

| Место | Текущее поведение | Нужно менять? |
|---|---|---|
| `scheduler.ts` no-contact cron | `status: 'Hot'` → корректно | Нет |
| `scheduler.ts` matching cron | `status: { in: ['Hot','Warm'] }` → корректно | Нет |
| `telegram.service.ts` noContactNotification | Принимает `{ fullName, phone }` — не зависит от status | Нет |

**Риск:** если в будущем добавляется `urgency` как отдельное поле, scheduler потребует обновления.  
Пока это не входит в скоуп — документируется как будущий риск.

---

## 9. Риски миграции

**При минимальном варианте (рекомендован) — миграция НЕ нужна.**

Поле `status String` остаётся без изменения. Все существующие значения (`Hot`, `Warm`, `Cold`) валидны.

### Единственный риск

Если в БД есть записи с `status` = произвольная строка (например, `"active"`, `"new"`, `"lead"`) — они не будут соответствовать новому Zod-enum. Проверить до реализации:

```sql
SELECT DISTINCT status FROM clients;
```

Если найдены нестандартные значения — нужен backfill до добавления Zod-enum.

---

## 10. Стратегия дефолтных значений

| Ситуация | Значение |
|---|---|
| Новый клиент создан без status | `Warm` (уже настроен в schema и в ClientForm) |
| Существующие клиенты в БД | Уже имеют `Warm` по умолчанию или один из Hot/Warm/Cold |
| Клиент перешёл в закрытую сделку | `Closed` — выставляется вручную агентом |
| Клиент из Telegram (`/add_client`) | `Warm` — дефолт, агент вручную повышает до Hot |

---

## 11. Разрешённый скоуп реализации

Задача 005a (backend):
- [ ] Добавить Zod-enum валидацию status в `updateClient`
- [ ] Проверить и исправить IDOR: `where: { id, userId }` в update/delete (issue C1)
- [ ] Проверить `validateClientListQuery` — корректно ли принимает все 4 значения

Задача 005b (frontend):
- [ ] Добавить `Closed` в `STATUS_LABELS`, `STATUS_TONE`, `STATUS_DOT`
- [ ] Убрать fake `clientSubtitle` логику или заменить реальной
- [ ] Убедиться что badge Closed рендерится без `undefined` класса

---

## 12. Запрещённый скоуп реализации

- **Не добавлять поле `urgency`** — это отдельный ADR, не часть этой задачи
- **Не менять тип поля `status`** на Prisma-enum — требует миграции, риск данных
- **Не переименовывать `status`** в `urgency` в схеме или API
- **Не трогать scheduler** — текущая логика корректна
- **Не трогать `telegram.service.ts`** — нет необходимости
- **Не добавлять новые статусы** кроме существующих четырёх
- **Не рефакторить `ClientForm`** — компонент уже правильный

---

## 13. Критерии приёмки

- [ ] Badge клиента со статусом `Closed` отображается без пустого класса
- [ ] Фильтр «Закрыт» в списке клиентов показывает правильное число
- [ ] Создание клиента: дефолтный статус `Warm`
- [ ] Редактирование клиента: смена статуса сохраняется в БД
- [ ] `PATCH /api/clients/:id` с невалидным status (например `"lead"`) возвращает 400
- [ ] Scheduler no-contact: Hot-клиент без контакта 3+ дней → Telegram-уведомление
- [ ] Scheduler matching: Warm- и Hot-клиенты участвуют в matching
- [ ] Нет TypeScript-ошибок после изменений

---

## 14. Чек-лист ручного тестирования

**Список клиентов:**
- [ ] Открыть `/app/clients` → все клиенты отображаются с цветными badge
- [ ] Клиент с status=Closed → badge есть, нет `undefined` в class
- [ ] Фильтр «Горячий» → только Hot клиенты
- [ ] Фильтр «Закрыт» → только Closed клиенты
- [ ] Фильтр «Все» → все клиенты без фильтра

**Создание клиента:**
- [ ] Открыть форму создания → status select показывает Hot/Warm/Cold/Closed
- [ ] Оставить дефолт → status = Warm после сохранения

**Редактирование:**
- [ ] Открыть клиента → сменить Hot на Cold → сохранить → обновить страницу → статус Cold
- [ ] Попытаться отправить невалидный status через Postman → 400

**Уведомления (если есть Telegram):**
- [ ] Установить дату обновления Hot-клиента > 3 дней назад → запустить cron вручную → уведомление приходит

---

## 15. Чек-лист автотестов

> Автотесты в проекте пока не настроены. Это шаблон для будущего покрытия.

```
GET /api/clients?status=Hot
  → 200, все клиенты в ответе имеют status: 'Hot'

GET /api/clients?status=InvalidValue
  → 400 (когда Zod-валидация добавлена)

PATCH /api/clients/:id  { status: 'Cold' }
  → 200, клиент обновлён

PATCH /api/clients/:id  { status: 'unknown' }
  → 400

PATCH /api/clients/:id  — чужой id (другой userId)
  → 404 (IDOR защита)
```

---

## 16. Чек-лист безопасности и изоляции

Проверить при реализации задач 005a и 005b:

- [ ] `updateClient` использует `where: { id, userId }` — нельзя обновить чужого клиента
- [ ] `deleteClient` использует `where: { id, userId }` — нельзя удалить чужого клиента
- [ ] Zod-enum на status в updateClient — нельзя записать произвольную строку
- [ ] API не возвращает клиентов других пользователей при фильтре по status
- [ ] `listClients` фильтрует по `userId` — нет IDOR в list

---

## 17. Рекомендуемый порядок реализации

### Шаг 1 — Проверка данных (до кода)

```sql
-- Запустить в production БД
SELECT DISTINCT status, COUNT(*) FROM clients GROUP BY status;
```

Ожидаемый результат: только `Hot`, `Warm`, `Cold`, `Closed`.  
Если есть другие значения — сначала backfill, потом Zod.

### Шаг 2 — Backend (задача 005a)

1. Добавить Zod-enum в `validateUpdateClient` в `clients.service.ts`
2. Исправить IDOR в update/delete (добавить `userId` в `where`)
3. Проверить `validateClientListQuery` — enum или optional string?

### Шаг 3 — Frontend (задача 005b)

1. Добавить `Closed` в `STATUS_LABELS`, `STATUS_TONE`, `STATUS_DOT`
2. Убрать `clientSubtitle` фейковую логику
3. Прогнать `npm run build --workspace frontend` — 0 ошибок

### Шаг 4 — Smoke-тест

Пройти чек-лист раздела 14.

### Шаг 5 — Pre-main checklist

Пройти `ai-workspace/security/pre-main-security-checklist.md` перед merge в main.

---

## 18. Готовый промпт для Claude Code — реализация backend (005a)

```
Прочитай перед началом:
1. AGENTS.md
2. ai-workspace/agent-operating-manual.md
3. ai-workspace/agent-training/current-architecture-snapshot.md
4. ai-workspace/decisions/architecture-decisions.md
5. ai-workspace/agent-training/common-mistakes.md
6. tasks/005-client-urgency-design.md (этот файл — раздел 6, 11, 16)

Задача 005a — Backend: исправить изоляцию и добавить валидацию статуса клиента.

Разрешено менять:
- backend/src/services/clients.service.ts
- backend/src/controllers/clients.controller.ts

Запрещено:
- backend/prisma/schema.prisma
- frontend/
- package.json
- все остальные файлы

Что сделать:
1. В updateClient: добавить Zod-валидацию status как z.enum(['Hot','Warm','Cold','Closed']).optional()
2. В updateClient и deleteClient: убедиться что where содержит { id, userId } (не только { id })
3. В validateClientListQuery: убедиться что status-параметр принимает только допустимые значения

Покажи план (список файлов + что меняешь) до того как напишешь код.
Не меняй схему, не добавляй миграции, не трогай scheduler.
```

---

## 19. Готовый промпт для Codex/GPT — QA после реализации

```
Ты — senior backend engineer. Я дам тебе git diff после реализации задачи 005a
(изоляция данных и валидация status в clients service).

Что проверять:
1. IDOR: в updateClient и deleteClient есть where: { id, userId }?
2. Zod-enum: status принимает только Hot|Warm|Cold|Closed? Невалидные значения → 400?
3. listClients: фильтрует по userId? Нельзя получить чужих клиентов через status-фильтр?
4. Нет сайд-эффектов: не затронуты scheduler, telegram.service, frontend?
5. TypeScript: нет новых any, нет игнорируемых ошибок?

Формат: список найденных проблем. Если проблем нет — "All clear".

Diff:
[вставь git diff main...dev]
```

---

## Связанные документы

- [BL-005 в backlog](../ai-workspace/tasks-drafts/backlog.md)
- [ADR-001 — Prisma data layer](../ai-workspace/decisions/architecture-decisions.md)
- [Аудит изоляции 2026-05-21](../ai-workspace/audits/AUDIT_REPORT_2026-05-21_DEV.md) — issue C1
- [common-mistakes.md — кейс 5](../ai-workspace/agent-training/common-mistakes.md)
- [pre-main-security-checklist.md](../ai-workspace/security/pre-main-security-checklist.md)
