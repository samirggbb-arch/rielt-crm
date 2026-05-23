# Task 005a: Client Status Backend Hardening

**Тип:** implementation — backend only  
**Дата создания:** 2026-05-21  
**Родительская задача:** `tasks/005-client-urgency-design.md` (BL-005)  
**Статус:** ready for implementation  
**Следующий шаг после этой задачи:** `tasks/005b-client-status-frontend-badges.md`

---

## 1. Цель

Устранить IDOR-уязвимость в Prisma-ветке `clients.service.ts`:  
в операциях `update` и `delete` WHERE-условие содержит только `{ id }`, без `userId`.  
Это создаёт race condition и нарушает принцип write-isolation по владельцу.

---

## 2. Бизнес-ценность

Без `userId` в WHERE-условии записи:
- Между check (findFirst) и write (update/delete) другой запрос теоретически может изменить владельца записи — write пройдёт по старому id
- Defense-in-depth нарушен: вся защита держится на одной проверке перед записью
- Несимметрично с Supabase-веткой, которая уже делает `.eq('user_id', userId)` на самом write

Риск в текущем MVP невысокий (нет shared ownership), но паттерн неверный и должен быть исправлен до масштабирования.

---

## 3. Текущее состояние — конкретные строки

### `backend/src/services/clients.service.ts`

**`updateClient` — Prisma-ветка (строки 207–218)**

```typescript
// строки 207-208: проверка владельца — ПРАВИЛЬНО
const existing = await prisma.client.findFirst({ where: { id, userId } })
if (!existing) throw new Error('NOT_FOUND')

// строки 210-218: запись — ПРОБЛЕМА (userId нет в where)
const updates: Prisma.ClientUpdateInput = {}
if ('fullName' in data) updates.fullName = data.fullName
if ('phone' in data) updates.phone = data.phone
if ('email' in data) updates.email = data.email
if ('status' in data) updates.status = data.status
if ('budget' in data) updates.budget = data.budget
if ('notes' in data) updates.notes = data.notes

return prisma.client.update({ where: { id }, data: updates })
//                              ^^^^^^^^^^^^ userId отсутствует
```

**`deleteClient` — Prisma-ветка (строки 236–238)**

```typescript
// строка 236-237: проверка владельца — ПРАВИЛЬНО
const existing = await prisma.client.findFirst({ where: { id, userId } })
if (!existing) throw new Error('NOT_FOUND')

// строка 238: запись — ПРОБЛЕМА (userId нет в where)
await prisma.client.delete({ where: { id } })
//                            ^^^^^^^^^^^^^ userId отсутствует
```

**Supabase-ветка — уже корректна (для справки)**

```typescript
// updateClient Supabase (строки 195-201): уже правильно
await supabaseAdmin.from('clients').update(updates)
  .eq('id', id)
  .eq('user_id', userId)   // ← userId есть в write

// deleteClient Supabase (строки 228-231): уже правильно
await supabaseAdmin.from('clients').delete()
  .eq('id', id)
  .eq('user_id', userId)   // ← userId есть в write
```

### Что с валидацией статуса

**`backend/src/validators/clients.validator.ts` — статус уже валидируется корректно.**

```typescript
// строки 23, 58-63: уже есть
const VALID_STATUSES: ClientStatus[] = ['Hot', 'Warm', 'Cold', 'Closed']

function normalizeStatus(value: unknown): ClientStatus {
  if (typeof value !== 'string' || !VALID_STATUSES.includes(value as ClientStatus)) {
    throw new Error('STATUS_INVALID')
  }
  return value as ClientStatus
}

// validateCreateClientBody (строка 98): уже использует normalizeStatus
// validateUpdateClientBody (строка 125): уже использует normalizeStatus
```

**Вывод:** `STATUS_INVALID` error уже выбрасывается при невалидном статусе.  
**Делать с валидацией статуса ничего не нужно.**

---

## 4. Разрешённый скоуп

- [ ] `backend/src/services/clients.service.ts` — исправить `where` в `update` и `delete`
- [ ] `backend/test/clients.service.test.ts` — создать, если тестов нет (Node test runner уже настроен)

---

## 5. Запрещённый скоуп

- **`backend/prisma/schema.prisma`** — не менять
- **`backend/prisma/migrations/`** — не создавать
- **`backend/src/validators/clients.validator.ts`** — не трогать (валидация уже корректна)
- **`backend/src/controllers/clients.controller.ts`** — не трогать (интерфейс не меняется)
- **`frontend/`** — не трогать (это задача 005b)
- **`package.json`** — не менять
- **Суть ответа API** — `shape` ответа не меняется, клиент не должен заметить разницы
- **`status` → `urgency`** — не переименовывать

---

## 6. Файлы для изучения перед реализацией

```
backend/src/services/clients.service.ts          — строки 207-218 и 236-238 (IDOR fix)
backend/src/validators/clients.validator.ts      — убедиться что normalizeStatus вызывается
backend/src/controllers/clients.controller.ts   — убедиться в обработке NOT_FOUND (строки 79, 95-97)
backend/test/ai-limits.service.test.ts           — образец стиля тестов для этого проекта
```

---

## 7. Требования к реализации

### Изменение 1 — `updateClient` Prisma-ветка

**Было (строка 218):**
```typescript
return prisma.client.update({ where: { id }, data: updates })
```

**Должно быть:**
```typescript
return prisma.client.update({ where: { id, userId }, data: updates })
```

Предшествующий `findFirst` можно оставить как есть — он остаётся полезным для раннего возврата `NOT_FOUND` до построения `updates` объекта.  
Если оставить только write с `{ id, userId }` без предварительного `findFirst`, нужно поймать `PrismaClientKnownRequestError` (code `P2025`) и перебросить его как `Error('NOT_FOUND')`.

> **Рекомендация:** оставить `findFirst` + добавить `userId` в `where` write — минимальное изменение, нет новых зависимостей.

### Изменение 2 — `deleteClient` Prisma-ветка

**Было (строка 238):**
```typescript
await prisma.client.delete({ where: { id } })
```

**Должно быть:**
```typescript
await prisma.client.delete({ where: { id, userId } })
```

Аналогично — `findFirst` перед этим можно оставить.

### Итог изменений

Всего меняется **2 строки** в одном файле. Объём минимальный. Behaviour не меняется для корректных запросов. Для некорректных (чужой id) — поведение ровно такое же: `NOT_FOUND` → контроллер → 404.

---

## 8. Критерии приёмки

- [ ] `prisma.client.update` в Prisma-ветке `updateClient` использует `where: { id, userId }`
- [ ] `prisma.client.delete` в Prisma-ветке `deleteClient` использует `where: { id, userId }`
- [ ] `PATCH /api/clients/:id` с `userId` другого пользователя возвращает 404
- [ ] `DELETE /api/clients/:id` с `userId` другого пользователя возвращает 404
- [ ] `PATCH /api/clients/:id` с `status: "unknown"` возвращает 400
- [ ] `PATCH /api/clients/:id` с валидными данными обновляет корректно (200)
- [ ] `npm run build --workspace backend` проходит без ошибок
- [ ] TypeScript: нет новых ошибок после изменения

---

## 9. Чек-лист безопасности

Проверить при code review:

- [ ] `where: { id, userId }` есть в **обоих** write-операциях (update и delete)
- [ ] Supabase-ветка не тронута (она уже корректна)
- [ ] `normalizeStatus` по-прежнему вызывается в обоих validators (create + update)
- [ ] Контроллер по-прежнему возвращает 404 при `NOT_FOUND` из сервиса
- [ ] Никакие данные чужих пользователей не попадают в ответ
- [ ] Форма ответа не изменилась (`shape` ответа идентичен до и после)

---

## 10. Чек-лист ручного тестирования

Запустить сервер: `npm run dev --workspace backend`

**Позитивный путь:**
- [ ] `PATCH /api/clients/:id` — свой клиент — возвращает 200 и обновлённый объект
- [ ] `PATCH /api/clients/:id` с `status: "Cold"` — статус обновился в БД
- [ ] `DELETE /api/clients/:id` — свой клиент — возвращает `{ success: true }`

**Негативный путь (через Postman или curl):**
- [ ] `PATCH /api/clients/:id` с чужим `id` (другой userId) → 404 `Client not found`
- [ ] `DELETE /api/clients/:id` с чужим `id` → 404 `Client not found`
- [ ] `PATCH /api/clients/:id` с `{ "status": "lead" }` → 400 `Некорректный статус`
- [ ] `PATCH /api/clients/:id` с `{}` (пустое тело) → 400 `Нет данных для обновления`

---

## 11. Чек-лист автотестов

Тест-инфраструктура: `node --test -r ts-node/register "test/**/*.test.ts"`  
Образец: `backend/test/ai-limits.service.test.ts` — стиль `node:test` + `assert/strict` + fake dependencies.

**Создать `backend/test/clients.service.test.ts`:**

```typescript
// Тест 1: updateClient с правильным userId — успех
// Тест 2: updateClient с чужим userId — Error('NOT_FOUND')
// Тест 3: deleteClient с правильным userId — успех
// Тест 4: deleteClient с чужим userId — Error('NOT_FOUND')
// Тест 5: validateUpdateClientBody с status: 'Unknown' — Error('STATUS_INVALID')
// Тест 6: validateUpdateClientBody с status: 'Hot' — успех
// Тест 7: validateUpdateClientBody с {} — Error('PAYLOAD_EMPTY')
```

> Используй fake Prisma client аналогично fake Supabase в `ai-limits.service.test.ts`.  
> Не требует реальной БД — тесты должны работать без подключения к PostgreSQL.

---

## 12. Команды для запуска после реализации

```bash
# 1. TypeScript build (обязательно — не --noEmit)
npm run build --workspace backend

# 2. Тесты
npm test --workspace backend

# 3. Линтер (если есть)
npm run lint --workspace backend 2>/dev/null || echo "no lint script"

# 4. Проверить что БД не изменялась
git diff backend/prisma/schema.prisma
# Ожидание: нет изменений
```

---

## 13. Готовый промпт для Claude Code — реализация

```
Прочитай перед началом работы (в этом порядке):
1. AGENTS.md
2. ai-workspace/agent-operating-manual.md
3. ai-workspace/agent-training/current-architecture-snapshot.md
4. ai-workspace/decisions/architecture-decisions.md
5. ai-workspace/agent-training/common-mistakes.md
6. tasks/005-client-urgency-design.md — раздел 3 (текущее состояние)
7. tasks/005a-client-status-backend-hardening.md — полностью

Затем прочитай:
- backend/src/services/clients.service.ts
- backend/src/validators/clients.validator.ts
- backend/src/controllers/clients.controller.ts
- backend/test/ai-limits.service.test.ts (образец тестов)

Задача 005a: исправить write-isolation в clients.service.ts.

Разрешено менять:
- backend/src/services/clients.service.ts — только строки updateClient и deleteClient Prisma-ветки
- backend/test/clients.service.test.ts — создать (файла нет)

Запрещено:
- backend/prisma/schema.prisma
- backend/src/validators/clients.validator.ts (валидация уже корректна)
- backend/src/controllers/clients.controller.ts
- frontend/ (любые файлы)
- package.json

Конкретные изменения:
1. clients.service.ts строка 218: изменить where: { id } на where: { id, userId }
2. clients.service.ts строка 238: изменить where: { id } на where: { id, userId }
3. Создать backend/test/clients.service.test.ts с тестами из задачи (раздел 11)

Покажи план (конкретные строки до/после) до того как начнёшь редактировать.
После изменений запусти: npm run build --workspace backend
```

---

## 14. Готовый промпт для Codex/GPT — QA

```
Ты — senior backend engineer. Я дам тебе git diff задачи 005a
(write-isolation в clients.service.ts).

Что проверять:
1. IDOR fix: в prisma.client.update есть where: { id, userId }?
2. IDOR fix: в prisma.client.delete есть where: { id, userId }?
3. Supabase-ветка не тронута? (она уже правильная)
4. Валидатор не изменён? (normalizeStatus должен остаться нетронутым)
5. Контроллер не изменён? (интерфейс не должен меняться)
6. TypeScript: нет новых any, нет type assertions без проверки?
7. Тесты: покрывают cross-user сценарий (чужой userId → NOT_FOUND)?
8. Schema.prisma: нет изменений?
9. Нет лишних изменений в несвязанных файлах?

Формат ответа: список найденных проблем с номером строки.
Если проблем нет — "All clear".

Diff:
[вставь git diff main...dev]
```

---

## 15. Definition of Done

Все пункты обязательны перед закрытием задачи:

- [ ] `clients.service.ts:218` — `where: { id, userId }` в `prisma.client.update`
- [ ] `clients.service.ts:238` — `where: { id, userId }` в `prisma.client.delete`
- [ ] `npm run build --workspace backend` — exit 0
- [ ] `npm test --workspace backend` — все тесты зелёные
- [ ] `git diff backend/prisma/schema.prisma` — пусто (schema не изменена)
- [ ] Code review по чек-листу раздела 9
- [ ] `tasks/005a-client-status-backend-hardening.md` статус → `done`
- [ ] BL-005 в backlog → статус `in progress` (до завершения 005b)

После этого: перейти к `tasks/005b-client-status-frontend-badges.md`.

---

## Связанные документы

- [tasks/005-client-urgency-design.md](005-client-urgency-design.md) — родительский design-файл
- [AUDIT_REPORT_2026-05-21_DEV.md](../ai-workspace/audits/AUDIT_REPORT_2026-05-21_DEV.md) — issue C1 (IDOR)
- [common-mistakes.md — кейс 5](../ai-workspace/agent-training/common-mistakes.md) — git add .
- [pre-main-security-checklist.md — блок 4.2](../ai-workspace/security/pre-main-security-checklist.md) — IDOR чек
