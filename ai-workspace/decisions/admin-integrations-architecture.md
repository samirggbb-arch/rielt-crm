# Admin Integrations — Architecture Decision

**Документ:** ADMIN-INTEGRATIONS-ARCH-1  
**Статус:** ✅ architecture complete — 2026-05-27  
**Тип:** architecture-only (runtime code не меняется на этом этапе)  
**Связанные BL:** BL-063 (это) → BL-064 (MVP) → BL-065 (encrypted secrets) → BL-066 (RBAC dep)

---

## 1. Цель

Дать администратору Comisio единое место для:
- Просмотра статуса всех платформенных интеграций (Anthropic, Telegram, email, payment)
- Проверки наличия env vars без их раскрытия
- "Test connection" — проверить что интеграция реально работает
- (Будущее) безопасного обновления API-ключей из UI без деплоя

Текущее состояние: все ключи живут в Coolify env. Нет единой страницы статуса.

---

## 2. Типы интеграций

### 2.1 Платформенные интеграции (admin-managed)

Управляются на уровне платформы — общие для всех пользователей.

| Интеграция | Category | Env vars | Статус MVP | Примечание |
|---|---|---|---|---|
| **Anthropic** | ai | `ANTHROPIC_API_KEY`, `CLAUDE_PARSING_MODEL`, `CLAUDE_BUSINESS_PARSING_MODEL` | ✅ реализовано | Единственный AI-провайдер сейчас |
| **OpenAI** | ai | `OPENAI_API_KEY` | planned | Не используется, будет добавлен |
| **Telegram Bot** | messaging | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `TELEGRAM_BOT_USERNAME` | ✅ реализовано | Отдельный polling-контейнер |
| **Email / SMTP** | messaging | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | ✅ настроен | Сброс пароля и уведомления |
| **YooKassa** | payments | `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY` | planned | Зависит от BILLING-CREDITS-1 |
| **Avito webhook** | channels | `AVITO_WEBHOOK_SECRET` | later | Только secret, не OAuth |
| **Supabase** | infrastructure | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | legacy | Используется для `logAiCall` и частично auth |

### 2.2 Пользовательские интеграции (user-managed)

Управляются каждым пользователем CRM. Не входят в ADMIN-INTEGRATIONS.

| Интеграция | Механизм | Статус |
|---|---|---|
| Telegram linking | `/start` flow → `TelegramSettings.chatId` | ✅ реализовано |
| WhatsApp Business | Будущее — per-user OAuth | later |
| Avito per-user | Будущее — per-user OAuth/token | later |
| Google Calendar | Будущее — OAuth | later |

---

## 3. MVP — ADMIN-INTEGRATIONS-1: Read-only status page

### 3.1 Принципы

- **Никогда не раскрывать** полные значения секретных env vars
- **Маскировать** только если маска не позволяет восстановить ключ (правило ниже)
- **Статус** = присутствие необходимых переменных (без сетевого вызова)
- **Test connection** = реальный сетевой вызов — отдельное действие пользователя
- **Только чтение** — редактирование ключей из UI заблокировано до ADMIN-RBAC-1

### 3.2 Правила маскирования

| Тип | Правило | Пример |
|---|---|---|
| Anthropic API key (`sk-ant-...`) | Первые 6 символов + `...` + последние 4 | `sk-ant-...WXYZ` |
| OpenAI API key (`sk-...`) | Первые 6 + `...` + последние 4 | `sk-pro-...WXYZ` |
| Telegram Bot Token (format: `{id}:{secret}`) | **Никогда** не показывать никакую часть | `•••` |
| YooKassa secret key | Никогда | `•••` |
| SMTP password | Никогда | `•••` |
| YooKassa shop_id | Показать полностью (не секрет) | `123456` |
| Telegram bot username | Показать полностью | `@ComisioBot` |
| SMTP host + from | Показать полностью | `smtp.mailtrap.io · noreply@rieltcrm.ru` |
| CLAUDE_PARSING_MODEL | Показать полностью (не секрет) | `claude-sonnet-4-6` |

**Правило безопасности:** маска безопасна если последние 4 символа составляют < 0.001% вероятность угадать ключ (применимо к ключам длиной ≥ 15 символов).

### 3.3 Статусы интеграций

```
'connected'    — все необходимые env vars присутствуют; последний тест (если был) прошёл
'missing'      — одна или более обязательных переменных отсутствуют
'partial'      — часть переменных присутствует (напр. SMTP_HOST есть, SMTP_PASS нет)
'error'        — тест завершился ошибкой (последний known state)
'unconfigured' — интеграция не реализована или не применима в этой среде
```

### 3.4 API эндпоинт — статус

**`GET /api/admin/integrations/status`**  
Auth: `isAdminMiddleware`  
Ответ: не кешируется (читает env при каждом запросе; env меняется только при деплое)

```typescript
interface IntegrationCard {
  provider: string                         // 'anthropic' | 'telegram' | 'smtp' | ...
  displayName: string                      // 'Anthropic' | 'Telegram Bot' | ...
  category: 'ai' | 'payments' | 'messaging' | 'infrastructure'
  status: 'connected' | 'missing' | 'partial' | 'error' | 'unconfigured'
  keyPresent: boolean                      // хотя бы один обязательный ключ присутствует
  maskedKey?: string                       // только если безопасно показать
  extraInfo?: Record<string, string>       // безопасные метаданные
  testAvailable: boolean                   // можно ли вызвать /test
  lastTestedAt?: string                    // ISO — из runtime кеша (не персистируется в MVP)
  lastTestStatus?: 'ok' | 'error'
  lastTestError?: string                   // sanitized: нет значений ключей
}

interface IntegrationsStatusResponse {
  integrations: IntegrationCard[]
  checkedAt: string                        // ISO timestamp
}
```

**Пример ответа:**
```json
{
  "integrations": [
    {
      "provider": "anthropic",
      "displayName": "Anthropic",
      "category": "ai",
      "status": "connected",
      "keyPresent": true,
      "maskedKey": "sk-ant-...WXYZ",
      "extraInfo": {
        "model": "claude-sonnet-4-6",
        "businessModel": "claude-opus-4-7"
      },
      "testAvailable": true,
      "lastTestedAt": null,
      "lastTestStatus": null
    },
    {
      "provider": "telegram",
      "displayName": "Telegram Bot",
      "category": "messaging",
      "status": "connected",
      "keyPresent": true,
      "maskedKey": null,
      "extraInfo": {
        "username": "@ComisioBot",
        "deliveryMode": "polling"
      },
      "testAvailable": true,
      "lastTestedAt": null,
      "lastTestStatus": null
    }
  ],
  "checkedAt": "2026-05-27T18:00:00.000Z"
}
```

### 3.5 API эндпоинт — test connection

**`POST /api/admin/integrations/:provider/test`**  
Auth: `isAdminMiddleware`  
Rate limit: 1 вызов/провайдер/минуту (in-memory, не Redis в MVP)  
Audit: каждый вызов пишет в `PlatformAuditLog`

```typescript
interface TestResult {
  provider: string
  status: 'ok' | 'error' | 'unavailable'
  testedAt: string
  latencyMs?: number
  info?: Record<string, string>    // безопасные данные: username, botId, etc.
  error?: string                   // sanitized — никаких значений ключей в тексте
}
```

**Реализации тестов:**

| Provider | Тест | Что возвращаем |
|---|---|---|
| `anthropic` | `GET https://api.anthropic.com/v1/models` с `x-api-key` header | latencyMs, error category |
| `telegram` | Telegram Bot API `getMe` | botUsername, botId (не токен) |
| `smtp` | `nodemailer transporter.verify()` | ok / error |
| `openai` | `GET https://api.openai.com/v1/models` | latencyMs |
| `yookassa` | N/A — не реализован | `status: 'unavailable'` |

**Sanitization ошибок:**
```typescript
function sanitizeTestError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  // Remove anything that looks like a key/token/secret
  return msg
    .replace(/sk-[A-Za-z0-9\-_]{8,}/g, '***')
    .replace(/[A-Za-z0-9]{20,}/g, '***')   // long alphanumeric strings
    .slice(0, 200)
}
```

**Правила ответа теста:**
- Никогда не включать raw provider response body
- Никогда не логировать полный response headers (могут содержать key-revealing info)
- `info` содержит только публичные данные (username, latency, bot id)
- `error` проходит sanitization

### 3.6 Runtime кеш тестов

```typescript
// in-memory, не персистируется между перезапусками
const testCache = new Map<string, {
  status: 'ok' | 'error'
  testedAt: string
  error?: string
}>()

// Rate limit cache
const rateLimitCache = new Map<string, number>() // provider → last call timestamp
```

Без Redis в MVP — кеш живёт в памяти процесса. При перезапуске backend lastTestedAt = null.

---

## 4. Admin UI — ADMIN-INTEGRATIONS-1 (frontend)

### 4.1 Новая секция в AdminPage.tsx

```typescript
type Section = 'overview' | 'tenants' | 'users' | 'access' | 'billing' | 'support' | 'integrations'
```

Nav label: `Интеграции`

### 4.2 Структура страницы

```
/admin → Интеграции
┌─────────────────────────────────────────────────────────┐
│  Интеграции · обновлено 18:00:00                [↻ Обновить]
│                                                         │
│  AI Провайдеры                                          │
│  ┌─────────────────────────────────────────────────┐    │
│  │ ● Anthropic          connected                  │    │
│  │   Ключ:  sk-ant-...WXYZ                        │    │
│  │   Модель: claude-sonnet-4-6                     │    │
│  │   Business: claude-opus-4-7                     │    │
│  │                      [Проверить соединение]     │    │
│  ├─────────────────────────────────────────────────┤    │
│  │ ○ OpenAI             не настроен                │    │
│  └─────────────────────────────────────────────────┘    │
│                                                         │
│  Оплата                                                 │
│  ┌─────────────────────────────────────────────────┐    │
│  │ ○ YooKassa           не настроен (planned)      │    │
│  └─────────────────────────────────────────────────┘    │
│                                                         │
│  Сообщения                                              │
│  ┌─────────────────────────────────────────────────┐    │
│  │ ● Telegram Bot       connected                  │    │
│  │   Бот: @ComisioBot · polling                   │    │
│  │                      [Проверить соединение]     │    │
│  ├─────────────────────────────────────────────────┤    │
│  │ ● Email / SMTP       настроен                   │    │
│  │   smtp.mailtrap.io:587 · noreply@rieltcrm.ru   │    │
│  │                      [Проверить соединение]     │    │
│  └─────────────────────────────────────────────────┘    │
│                                                         │
│  Инфраструктура                                         │
│  ┌─────────────────────────────────────────────────┐    │
│  │ ● База данных (Prisma)  ok                      │    │
│  │ ● JWT Secret            ok (≥32 chars)          │    │
│  │ ○ Supabase              настроен (legacy)       │    │
│  └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

### 4.3 Статус-индикаторы

| Статус | Цвет | Символ |
|---|---|---|
| `connected` / ok | `text-green-600` | `●` |
| `missing` / не настроен | `text-slate-400` | `○` |
| `partial` | `text-yellow-500` | `◐` |
| `error` | `text-red-500` | `●` |
| `unconfigured` (planned) | `text-slate-300` | `○` |

### 4.4 "Test connection" кнопка

- Disabled если `testAvailable: false`
- Loading state на время запроса
- После теста: зелёный `✓ OK · {latency}ms` или красный `✗ {sanitizedError}`
- Результат виден до следующего refresh страницы (нет persistence)

---

## 5. Будущее — ADMIN-INTEGRATIONS-2: Encrypted secret storage

### 5.1 Зависимость: ADMIN-RBAC-1

Редактирование ключей из UI **не реализуется** до появления роли с гранулярным доступом.  
Текущий `isAdminMiddleware` слишком широк: все, кто в ADMIN_EMAILS, получат доступ к редактированию секретов.

ADMIN-RBAC-1 требования:
- Роль `owner` — может редактировать интеграции + все admin операции
- Роль `admin` — только чтение интеграций
- До RBAC: `POST /api/admin/integrations/:provider/secret` возвращает `501 Not Implemented`

### 5.2 Новая Prisma-модель

```prisma
model IntegrationSecret {
  id           String   @id @default(cuid())
  provider     String   @unique
  encryptedKey String              // AES-256-GCM: base64(IV:ciphertext:authTag)
  keyHint      String?             // 'sk-ant-...WXYZ' — вычислен при записи, хранится отдельно
  category     String
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  updatedBy    String?             // userId последнего обновления
}
```

### 5.3 Ключ шифрования

- Env var: `INTEGRATION_SECRETS_ENCRYPTION_KEY` — 32 байта, base64-encoded
- Алгоритм: AES-256-GCM (встроен в Node.js crypto)
- IV: 16 байт random per write, хранится как часть `encryptedKey` (IV + ciphertext + authTag, все base64)
- Никогда не хранить IV фиксированным

### 5.4 API для будущего редактирования

```
PUT /api/admin/integrations/:provider/secret   — обновить ключ (owner only, после RBAC)
DELETE /api/admin/integrations/:provider/secret — удалить ключ (owner only)
```

Каждая операция:
1. Проверяет роль `owner` (ADMIN-RBAC-1)
2. Шифрует новое значение
3. Пишет в `IntegrationSecret`
4. Вычисляет `keyHint` (маску) и сохраняет отдельно
5. Пишет в `PlatformAuditLog` (eventType: `admin.integration.secret.update`)
6. **Никогда не возвращает plaintext в ответе**

### 5.5 Read path (после ADMIN-INTEGRATIONS-2)

```
GET /api/admin/integrations/status  — проверяет: DB секрет существует || env var присутствует
                                      возвращает maskedKey из keyHint, не plaintext
```

Источники ключа (приоритет, highest → lowest):
1. `IntegrationSecret` table (encrypted, UI-managed)
2. env var (Coolify-managed, read-only в UI)

---

## 6. Безопасность — полные правила

### 6.1 Что никогда не делаем

- Никогда не логировать значения env vars с ключами
- Никогда не возвращать полное значение секрета в API-ответе
- Никогда не включать сырые provider response bodies в ответ теста (могут отражать ключ в error)
- Никогда не хранить IV фиксированным (ADMIN-INTEGRATIONS-2)
- Никогда не давать доступ на редактирование до ADMIN-RBAC-1
- Никогда не кешировать расшифрованные ключи в Redis или памяти процесса

### 6.2 Rate limiting

```
POST /api/admin/integrations/:provider/test:
  — 1 вызов / провайдер / минуту (in-memory в MVP)
  — 429 Too Many Requests если превышено
  — Включает попытки с ошибкой (rate limit не сбрасывается на ошибке)
```

### 6.3 Audit log для тестов

Каждый вызов `POST .../test` пишет в `PlatformAuditLog`:
```typescript
{
  eventType: 'admin.integration.test',
  category: 'admin',
  actorUserId: req.userId,
  entityType: 'integration',
  entityId: provider,
  metadata: {
    status: result.status,    // 'ok' | 'error'
    latencyMs: result.latencyMs,
    // no secrets, no raw provider response
  }
}
```

### 6.4 Sanitization pipeline для ошибок теста

```
rawError → strip long alphanumeric strings (>20 chars) → strip patterns matching sk-/key-/token= → truncate to 200 chars
```

---

## 7. Реализационный roadmap

| BL | Код | Что | Зависит от | Приоритет |
|---|---|---|---|---|
| BL-063 | ADMIN-INTEGRATIONS-ARCH-1 | **Этот документ** | — | P1 |
| BL-064 | ADMIN-INTEGRATIONS-1 | Read-only status page + /test endpoint + admin UI section | BL-063 ✅ | P1 |
| BL-066 | ADMIN-RBAC-1 | Role-based access: owner / admin / support roles | BL-064 | P1 |
| BL-065 | ADMIN-INTEGRATIONS-2 | Encrypted IntegrationSecret table + UI editing | BL-066 | P2 |

**Порядок:** ADMIN-INTEGRATIONS-ARCH-1 ✅ → ADMIN-INTEGRATIONS-1 → ADMIN-RBAC-1 → ADMIN-INTEGRATIONS-2

---

## 8. ADMIN-INTEGRATIONS-1 — детальный scope для реализации

### Backend (новые файлы)

```
backend/src/services/integrationStatus.service.ts
  — buildIntegrationStatus(): IntegrationCard[]
  — testIntegration(provider): TestResult
  — in-memory rate limit + test cache

backend/src/controllers/admin.integrations.controller.ts
  — getIntegrationsStatus(req, res)
  — testIntegration(req, res)
```

### Routes (в admin.routes.ts)

```typescript
router.get('/integrations/status', isAdminMiddleware, adminIntegrationsCtrl.getStatus)
router.post('/integrations/:provider/test', isAdminMiddleware, adminIntegrationsCtrl.test)
```

### Frontend

```
frontend/src/features/admin/AdminPage.tsx
  — добавить 'integrations' в Section type + sectionLabels + nav + render
  
frontend/src/features/admin/IntegrationsSection.tsx  (новый компонент)
  — GET /api/admin/integrations/status
  — POST .../test per card
  — category groups (AI / Payments / Messaging / Infrastructure)
  — IntegrationCard component
```

### Tests

| Тест | Что проверяем |
|---|---|
| Unit: `buildIntegrationStatus()` | Anthropic present → connected; missing → missing; masked key shape |
| Unit: `maskApiKey()` | Корректная маска для разных длин; короткий ключ → `•••` |
| Unit: `sanitizeTestError()` | Паттерны sk- и long strings удаляются |
| Unit: Rate limiter | 2-й вызов в ту же минуту → 429 |
| Integration: `GET /api/admin/integrations/status` | 401 без auth; 200 + cards массив с auth |
| Integration: `POST /api/admin/integrations/unknown/test` | 400 Unknown provider |
| Integration: `POST .../test` (rate limit) | 2-й вызов → 429 |

---

## 9. Открытые вопросы

| Вопрос | Рекомендация |
|---|---|
| Anthropic test — вызывать `/v1/models` или `/v1/messages` с минимальным prompt? | `/v1/models` — не тратит токены/деньги |
| Показывать ли lastTestedAt после перезапуска backend? | Нет — при null показываем "Не проверялось" |
| Нужен ли redis/persistent кеш для test results в MVP? | Нет — in-memory достаточно для MVP |
| Сколько символов маски показывать? | Первые 6 + `...` + последние 4; минимум 15 символов key length для маски |

---

## 10. Связанные документы

- `ai-finance-reporting-architecture.md` — AI cost reporting (использует те же admin endpoints паттерны)
- `ai-admin-control-center-architecture.md` — ADMIN-AI-2 (читает AI usage, та же auth)
- `admin-billing-plan-management-architecture.md` — ADMIN-PLAN-1 (существующие admin endpoints)
- `product-safety-ops-architecture.md` — SEC-OPS-1 (PlatformAuditLog, используется для тестов)
