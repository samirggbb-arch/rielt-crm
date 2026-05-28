# RU Core + EU AI Gateway — Comprehensive Architecture Decision

**Документ:** INFRA-EU-AI-GATEWAY-v2  
**Статус:** 📋 active — 2026-05-27  
**Тип:** infrastructure architecture + security hardening + migration plan  
**Причина:** Anthropic API returns 403 from RU/Timeweb outbound IP; EU Amsterdam VPS returns 200 OK  
**Предыдущая версия:** superseded (BL-068, 2026-05-27)  
**Связанные BL:** BL-067 ✅ → BL-068 ✅ → BL-069 ✅ → BL-070 ✅ → BL-072 → BL-071 → BL-073..BL-078

---

## 1. Подтверждённая проблема

```
RU/Timeweb → POST api.anthropic.com/v1/messages → 403 "Request not allowed"
EU/Amsterdam → POST api.anthropic.com/v1/messages → 200 OK (claude-sonnet-4-6, usage returned)
```

**Подтверждено:** 2026-05-27. Причина — geo/IP блокировка Anthropic для российских outbound IP.  
Ключ валиден. Credits есть. Модель доступна. Cloudflare не меняет backend outbound IP.  
Миграция всего CRM на EU невозможна по требованиям 152-ФЗ / корпоративной политике хранения данных.

---

## 2. Почему не переносить весь CRM на EU

| Причина | Детали |
|---|---|
| 152-ФЗ | Персональные данные российских клиентов должны первично обрабатываться на серверах РФ |
| Данные бизнеса | Клиенты, сделки, задачи, показы, Telegram chatId — данные агентства на RU серверах |
| Comisio Coins | Ledger, баланс, транзакции, аудит — источник правды в Postgres RU |
| Telegram bot | Long polling нельзя держать в нескольких датацентрах без coordination |
| Admin и управление | UI, пользователи, права, billing — всё в RU core |
| Стоимость/сложность | Перенос БД + всей инфраструктуры не оправдан ради одного провайдера |

**Вывод:** EU gateway — только stateless AI-egress. Все данные остаются на RU core.

---

## 3. Целевая архитектура

```
Telegram/User
     │
     ▼
Cloudflare (CDN + DDoS — не меняет backend outbound IP)
     │
     ▼
┌─────────────────────────────────────────┐
│         RU CORE (Timeweb/Coolify)       │
│                                         │
│  PostgreSQL ◄── AiUsageLedger           │
│              ◄── AiCreditAccount        │
│              ◄── PlatformAuditLog       │
│              ◄── Clients/Deals/Tasks    │
│                                         │
│  Backend (Node.js)                      │
│  ├── resolveModel()   [model choice]    │
│  ├── checkAiBalance() [before call]     │
│  ├── parseLeadText()  [AI request]      │
│  │   └── buildGatewayRequest()          │
│  │       ├── HMAC-SHA256 signature      │
│  │       └── fetch → EU Gateway ──────►│──────┐
│  ├── spendAiCredits() [after success]   │      │
│  └── fallbackParse()  [if gateway fail] │      │
│                                         │      │
│  Telegram Bot (long polling)            │      │
└─────────────────────────────────────────┘      │
                                                  ▼
                                    ┌─────────────────────────────┐
                                    │    EU AI GATEWAY            │
                                    │    (Amsterdam VPS)          │
                                    │                             │
                                    │  Node.js / Fastify          │
                                    │  Stateless — no DB          │
                                    │                             │
                                    │  1. verify HMAC+timestamp   │
                                    │  2. reject stale requests   │
                                    │  3. strip gateway headers   │
                                    │  4. add x-api-key           │
                                    │  5. forward to Anthropic    │
                                    │  6. return response as-is   │
                                    │                             │
                                    │  ANTHROPIC_API_KEY: here    │
                                    │  (NOT on RU core)           │
                                    │                             │
                                    └───────────┬─────────────────┘
                                                │
                                                ▼
                                    api.anthropic.com (EU-allowed)
```

---

## 4. Разделение ответственности

### RU Core — единственный источник правды

| Что | Где |
|---|---|
| PostgreSQL: clients, deals, tasks, showings | RU only |
| AiCreditAccount, AiUsageLedger | RU only |
| PlatformAuditLog | RU only |
| Telegram chatId → userId mapping | RU only |
| JWT / session / cookies | RU only |
| Comisio Coins: check / spend / grant | RU backend only |
| Model routing: resolveModel() | RU backend only |
| Fallback parser (local heuristic) | RU backend only |
| Admin UI, admin API, billing | RU only |
| AI_PROVIDER_MODE decision | RU backend env |

### EU Gateway — только AI-egress

| Что делает | Что НЕ делает |
|---|---|
| Принимает HTTPS от RU backend | Не хранит данные |
| Верифицирует HMAC + timestamp | Не логирует тело запроса/ответа |
| Пересылает к Anthropic с ключом | Не знает о userId/chatId/сделках |
| Возвращает ответ Anthropic as-is | Не обращается к БД |
| Rate limiting per window | Не кеширует промпты |
| GET /health | Не хранит ANTHROPIC_API_KEY в логах |
| Sanitized error logging | Не имеет admin UI |

---

## 5. Env vars — полный список

### EU Gateway (Amsterdam VPS)

```bash
# Secrets — только в Coolify env / systemd env, никогда в репозитории
ANTHROPIC_API_KEY=sk-ant-...           # только здесь, не на RU core
GATEWAY_SHARED_SECRET=<hex-32+>       # одинаковое на обеих сторонах

# Конфигурация
NODE_ENV=production
PORT=8787                              # внутренний порт (Caddy/Nginx терминируют TLS)
LOG_LEVEL=info
REQUEST_TIMEOUT_MS=15000              # timeout к Anthropic
MAX_BODY_BYTES=65536                  # 64KB — защита от oversized запросов
RATE_LIMIT_PER_MINUTE=60             # per IP/window
TIMESTAMP_TOLERANCE_SEC=300          # anti-replay: отклонять старше 5 минут

# Опционально
ALLOWED_BACKEND_IPS=                 # IP whitelist (пусто = отключено; "IP1,IP2" = включено)
```

### RU Backend (Coolify RU)

```bash
# Режим AI провайдера — главный switch
# gateway  = использовать EU gateway (production default)
# direct   = прямой вызов api.anthropic.com (transitional/staging только)
# fallback = только local fallback parser, 0 Coins (emergency kill switch)
AI_PROVIDER_MODE=gateway

# Gateway connection (если AI_PROVIDER_MODE=gateway)
AI_GATEWAY_URL=https://ai-gateway.evometr.ru   # staging
# AI_GATEWAY_URL=https://ai-gateway.comisio.ru  # production — меняется через env, не код
AI_GATEWAY_SHARED_SECRET=<same hex-32+>
AI_GATEWAY_TIMEOUT_MS=15000

# Transitional: держать пока gateway не верифицирован (если AI_PROVIDER_MODE=direct)
# ANTHROPIC_API_KEY=<убрать после верификации gateway в prod>

# Model routing
CLAUDE_PARSING_MODEL=claude-sonnet-4-6
# CLAUDE_BUSINESS_PARSING_MODEL=    # override для business plan

# Домены — все env-driven, никогда не hardcode
FRONTEND_URL=https://staging.evometr.ru
CORS_ALLOWED_ORIGINS=https://staging.evometr.ru
TELEGRAM_MINI_APP_URL=https://staging.evometr.ru/tg/auth
```

### Переключение staging → production (только env, не код)

```bash
# Production env (Comisio) — только эти переменные меняются:
AI_GATEWAY_URL=https://ai-gateway.comisio.ru   # или ai.comisio.ru
FRONTEND_URL=https://app.comisio.ru            # или crm.comisio.ru
CORS_ALLOWED_ORIGINS=https://app.comisio.ru
TELEGRAM_MINI_APP_URL=https://app.comisio.ru/tg/auth
```

**Hard rule:** Никакие URL или домены не должны быть hardcoded в runtime коде.  
CSP `connect-src` должен читать из `CORS_ALLOWED_ORIGINS` или аналогичного env var.

---

## 6. DNS / Domain plan

### Staging (evometr.ru)

| Subdomain | Назначение | DNS | TLS |
|---|---|---|---|
| `staging.evometr.ru` | CRM app + backend | A → Timeweb VPS | Caddy/Coolify |
| `ai-gateway.evometr.ru` | EU AI Gateway | A → Amsterdam VPS IPv4 | Caddy auto Let's Encrypt |

**Cloudflare proxy для gateway на staging:** DNS-only (grey cloud) recommended initially — easier debugging. After health is stable, можно включить Cloudflare proxy (orange cloud) для DDoS защиты.

### Production (comisio.ru)

| Subdomain | Назначение | DNS | TLS |
|---|---|---|---|
| `app.comisio.ru` | CRM app | A → Timeweb / Coolify frontend | Caddy/Coolify |
| `api.comisio.ru` | Backend API (если разделить) | A → Timeweb / Coolify backend | Caddy/Coolify |
| `ai-gateway.comisio.ru` | EU AI Gateway | A → Amsterdam VPS | Caddy auto |

**Альтернативный вариант:** `ai.comisio.ru` — короче, удобнее как субдомен.  
Выбор между `ai-gateway.comisio.ru` и `ai.comisio.ru` — по усмотрению перед запуском prod.

### Правила DNS/domain migration

1. Смена домена gateway = DNS A-record + `AI_GATEWAY_URL` env → restart backend. Код не меняется.
2. Старый staging DNS можно оставить активным пока prod стабилен.
3. Не reuse staging secrets в prod — новый `GATEWAY_SHARED_SECRET` для prod gateway.
4. Telegram BotFather menu button URL нужно обновить при смене `TELEGRAM_MINI_APP_URL`.

---

## 7. Gateway MVP варианты

### BL-068a (✅ DONE) — Anthropic-compatible proxy

```
POST /anthropic/v1/messages
x-gateway-timestamp: <unix-seconds>
x-gateway-signature: <hmac-sha256-hex>
Content-Type: application/json
anthropic-version: 2023-06-01
anthropic-beta: prompt-caching-2024-07-31

{тело — идентично Anthropic /v1/messages}
```

Gateway strip-and-forward:
1. Verify timestamp freshness (±5 min)
2. Verify HMAC signature
3. Strip `x-gateway-timestamp`, `x-gateway-signature`
4. Add `x-api-key: ANTHROPIC_API_KEY`
5. Forward to `api.anthropic.com/v1/messages`
6. Return response as-is

**Pros:** минимальные изменения в RU backend, прямой Anthropic-совместимый контракт  
**Cons:** raw prompt text goes to EU, harder to add redaction, provider-specific interface  
**Status:** реализован (eu-gateway/). **Требует:** SEC-GATEWAY-1 (timestamp anti-replay, body size, logs audit)

### BL-073 — Structured endpoint /ai/lead-parse (future)

```
POST /ai/lead-parse
x-gateway-timestamp: <unix-seconds>
x-gateway-signature: <hmac-sha256-hex>
Content-Type: application/json

{
  "requestId": "uuid",
  "model": "claude-sonnet-4-6",
  "maxTokens": 300,
  "systemPrompt": "Извлеки данные клиента...",
  "text": "<possibly redacted lead text>"
}

← 200 {
  "requestId": "uuid",
  "content": "...",
  "model": "claude-sonnet-4-6",
  "inputTokens": 120,
  "outputTokens": 45,
  "durationMs": 850,
  "provider": "anthropic"
}
```

**Pros:** provider-agnostic, easier redaction, easier AI Finance, requestId correlation  
**Cons:** requires RU backend change, gateway needs provider-specific adaptation  
**Status:** 📋 planned — BL-073. Зависит от: BL-068a working in production + AI-REDACTION-1

---

## 8. Service-to-service security — SEC-GATEWAY-1 (BL-072)

### 8.1 HMAC-SHA256 + Timestamp anti-replay

```
x-gateway-timestamp: 1748380000          (Unix seconds, UTC)
x-gateway-signature: <hex>

signature = HMAC-SHA256(
  key    = GATEWAY_SHARED_SECRET,
  message = timestamp + "." + rawBodyString
)
```

**Важно:** сообщение для HMAC включает timestamp — это связывает подпись с моментом времени.  
Replay attack с перехваченным запросом не пройдёт если timestamp стал stale.

Правила верификации на gateway:
1. `x-gateway-timestamp` должен быть present
2. `|now - timestamp| <= TIMESTAMP_TOLERANCE_SEC` (default 300 = 5 мин)
3. `x-gateway-signature` должен быть present
4. `timingSafeEqual(expectedSig, receivedSig)` — против timing attacks
5. Длина hex-строк должна совпадать перед `timingSafeEqual`

Правила на RU backend:
```typescript
const timestamp = Math.floor(Date.now() / 1000).toString()
const message = timestamp + '.' + rawBodyStr
const sig = createHmac('sha256', gatewaySecret).update(message).digest('hex')
// headers:
'x-gateway-timestamp': timestamp,
'x-gateway-signature': sig,
```

### 8.2 Transport security

- HTTPS only — HTTP redirect 301 или reject
- TLS cert: Let's Encrypt via Caddy (auto-renewal)
- Если gateway за nginx: TLS terminates на nginx, HTTP внутри

### 8.3 IP allowlist (defence in depth — опционально)

```bash
# Gateway env — если задан, принимать только эти IP
ALLOWED_BACKEND_IPS=185.x.x.x,185.y.y.y   # Timeweb RU outbound IPs
```

HMAC остаётся основной защитой. IP allowlist — дополнительный слой.  
Важно: Timeweb может менять outbound IP → обновлять allowlist при смене.

### 8.4 Rate limiting

```
RATE_LIMIT_PER_MINUTE=60     # per IP, per minute window
→ 429 Too Many Requests если превышено
→ RU backend catch → fallback parse, 0 Coins
```

### 8.5 Max body size

```
MAX_BODY_BYTES=65536          # 64KB
→ 413 Request Entity Too Large если превышено
→ RU backend catch → fallback
```

### 8.6 Что никогда не логируется на gateway

| Данные | Почему |
|---|---|
| Тело запроса (`rawBody`) | Содержит текст лида с PII (телефон, имя, бюджет) |
| Тело ответа Anthropic | Содержит распарсенные персональные данные |
| `ANTHROPIC_API_KEY` | Очевидно |
| `GATEWAY_SHARED_SECRET` | Очевидно |
| `x-api-key` header | Синоним ANTHROPIC_API_KEY |
| Stack traces с body content | Могут утечь данные через error objects |

Логировать можно:
- `timestamp, method, path, status, latencyMs, ip, requestId`
- `errorCategory: "upstream_timeout" | "upstream_error" | "signature_invalid" | "stale_timestamp" | "rate_limited"`

### 8.7 Timeout chain

```
Anthropic SLA     : ~10 секунд p95
Gateway → Anthropic: REQUEST_TIMEOUT_MS=15000 (AbortSignal)
RU backend → Gateway: AI_GATEWAY_TIMEOUT_MS=15000 (AbortSignal)
Полный timeout chain: ~20 секунд (оба слоя независимы)
```

Если gateway не отвечает за `AI_GATEWAY_TIMEOUT_MS` → RU backend: catch → fallbackParse → 0 Coins.

### 8.8 Sanitized errors

Gateway возвращает клиенту только:
```json
{ "error": "Gateway authentication failed" }    // 401
{ "error": "Request timestamp too old or missing" }  // 401
{ "error": "Rate limit exceeded" }               // 429
{ "error": "Request too large" }                 // 413
{ "error": "Upstream error" }                    // 502
```

Никогда не включать в error body: stack traces, upstream error details с API ключами, body content.

---

## 9. Интеграция в RU backend

### 9.1 AI_PROVIDER_MODE — главный switch

```typescript
// claude.service.ts / provider client — логика выбора пути
const mode = process.env.AI_PROVIDER_MODE ?? 'fallback'

if (mode === 'gateway') {
  // использовать AI_GATEWAY_URL + HMAC + timestamp
  const gatewayUrl = process.env.AI_GATEWAY_URL
  const secret = process.env.AI_GATEWAY_SHARED_SECRET
  if (!gatewayUrl || !secret) return fallback()
  return callGateway(bodyStr, gatewayUrl, secret)
}

if (mode === 'direct') {
  // использовать ANTHROPIC_API_KEY напрямую (только transitional)
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fallback()
  return callAnthropicDirect(bodyStr, apiKey)
}

// mode === 'fallback' или неизвестный
return fallback()
```

**Важно:** `AI_PROVIDER_MODE=direct` только для transitional периода, пока gateway не верифицирован.  
В production: `AI_PROVIDER_MODE=gateway`. Kill switch: `AI_PROVIDER_MODE=fallback`.

### 9.2 Gateway request building

```typescript
// В SEC-GATEWAY-1 — обновить существующий код
const timestamp = Math.floor(Date.now() / 1000).toString()
const message = timestamp + '.' + bodyStr
const sig = createHmac('sha256', secret).update(message).digest('hex')

const response = await fetch(`${gatewayUrl}/anthropic/v1/messages`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-gateway-timestamp': timestamp,
    'x-gateway-signature': sig,
    'anthropic-version': '2023-06-01',
    'anthropic-beta': 'prompt-caching-2024-07-31',
  },
  body: bodyStr,
  signal: AbortSignal.timeout(Number(process.env.AI_GATEWAY_TIMEOUT_MS ?? 15000)),
})
```

### 9.3 Критические инварианты (не нарушать)

| Инвариант | Правило |
|---|---|
| Model router | `resolveModel()` остаётся на RU backend — gateway не знает о routing |
| actionType | Всегда `lead_parsing` |
| Fallback → 0 Coins | `spendAiCredits` только если `aiUsed === true` |
| Provider success → 1 Coin | `spendAiCredits({ actionType: 'lead_parsing' })` только после 200 от gateway |
| No silent lead creation | Lead создаётся только при явном подтверждении |
| No JWT to gateway | Gateway не должен получать Comisio JWT |
| No chatId in body | Telegram chatId не включается в тело запроса к gateway если не нужен |

---

## 10. Privacy / Redaction roadmap

### MVP (текущее состояние)

| Данные | Идут в EU? | Обработка |
|---|---|---|
| Текст лида (имя, телефон, бюджет) | ✅ да | PII в тексте лида отправляется на EU gateway, затем Anthropic |
| userId | ❌ нет | Используется только в RU backend |
| Telegram chatId | ❌ нет | Не включается в gateway запрос |
| JWT / сессия | ❌ нет | Не передаётся |
| Системный промпт CRM | ✅ да | Содержит структуру задачи — не чувствительный |
| ANTHROPIC_API_KEY | ❌ нет | Только на EU gateway |

**⚠️ Правовая заметка:** Отправка персональных данных (ФИО, телефон) через EU gateway к Anthropic = трансграничная передача персональных данных. По 152-ФЗ это может требовать согласия субъекта или договора об обработке данных (DPA). MVP без редакции допустим на этапе staging и первых клиентов, но требует правовой оценки до широкого production.

### AI-REDACTION-1 (BL-071) — следующая фаза

```
RU backend:
1. Запустить local extractor: phone_regex + name_heuristic → {phone: "+79001234567", name: "Иван"}
2. Заменить в тексте: "+79001234567" → "PHONE_1", "Иван" → "NAME_1"
3. Отправить redacted text на EU gateway → Anthropic
4. Получить parsed JSON: {phone: "PHONE_1", name: "NAME_1", ...}
5. Подставить реальные значения обратно из step 1 результата
```

После AI-REDACTION-1: EU gateway получает минимизированный текст без PII.  
Это также уменьшает токен-стоимость если Personal Data in prompt is replaced by short placeholders.

### SEC-LEGAL-1 (BL-078) — правовой checklist

До широкого production использования, необходима правовая оценка:
- Трансграничная передача ПД при AI парсинге (152-ФЗ + GDPR)
- DPA с Anthropic (они предоставляют Enterprise DPA)
- Consent или legitimate basis для AI обработки текстов клиентов

---

## 11. Deployment checklist — EU Gateway на Amsterdam VPS

```
Подготовка сервера:
[ ] 1.  Ubuntu 22.04 LTS, минимум 1 CPU / 1GB RAM / 20GB disk
[ ] 2.  Публичный IPv4 (не NAT)
[ ] 3.  SSH key-only access (password auth отключен): PasswordAuthentication no
[ ] 4.  Firewall: 22/tcp (admin IPs only), 80/tcp, 443/tcp public, остальное deny
[ ] 5.  Docker установлен: docker --version
[ ] 6.  Caddy установлен (или Nginx): caddy version

DNS:
[ ] 7.  A-запись ai-gateway.evometr.ru → Amsterdam VPS IPv4
[ ] 8.  TTL ≤ 300 sec для staging (быстрее rollback)
[ ] 9.  Проверить propagation: dig ai-gateway.evometr.ru

Деплой gateway:
[ ] 10. Склонировать eu-gateway/ на VPS
[ ] 11. Создать .env (не .env.example) с реальными значениями
[ ] 12. Сгенерировать shared secret: openssl rand -hex 32
[ ] 13. docker build -t eu-ai-gateway eu-gateway/
[ ] 14. docker run -d --name eu-ai-gateway \
         --env-file eu-gateway/.env \
         -p 127.0.0.1:8787:3100 \  # только localhost, Caddy проксирует
         --restart unless-stopped \
         eu-ai-gateway

Caddy/TLS:
[ ] 15. Caddyfile: ai-gateway.evometr.ru { reverse_proxy localhost:8787 }
[ ] 16. caddy run --config /etc/caddy/Caddyfile → проверить Let's Encrypt получен
[ ] 17. curl https://ai-gateway.evometr.ru/health → {"status":"ok","ts":"..."}

Smoke tests gateway:
[ ] 18. Без подписи: curl -X POST .../anthropic/v1/messages → 401
[ ] 19. Неверная подпись: curl -H "x-gateway-signature: deadbeef" ... → 401
[ ] 20. Stale timestamp: timestamp=1000 → 401 "timestamp too old"
[ ] 21. Верная подпись, test API key → Anthropic 401 "invalid x-api-key" (gateway 401-proxy = ок)
[ ] 22. Верная подпись, реальный API key → Anthropic 200 (убедиться в логах нет тела)

RU Backend (Coolify):
[ ] 23. Добавить env: AI_PROVIDER_MODE=gateway
[ ] 24. Добавить env: AI_GATEWAY_URL=https://ai-gateway.evometr.ru
[ ] 25. Добавить env: AI_GATEWAY_SHARED_SECRET=<same as gateway>
[ ] 26. Добавить env: AI_GATEWAY_TIMEOUT_MS=15000
[ ] 27. Redeploy RU backend
[ ] 28. Run smoke-check suite: все 5 endpoints ✅

E2E Telegram test:
[ ] 29. /ai_balance в Telegram → записать баланс N
[ ] 30. Отправить тестовый лид в бот (имя, телефон, бюджет)
[ ] 31. Ожидать ответ: "🤖 Распознано AI: ..."
[ ] 32. /ai_balance → должно быть N-1
[ ] 33. Проверить AiUsageLedger (через admin или SQL):
         type=usage, actionType=lead_parsing, creditsDelta=-1, provider/model/tokens присутствуют
[ ] 34. Проверить что gateway логи не содержат тело запроса/ответа

Финализация:
[ ] 35. Удалить ANTHROPIC_API_KEY из Coolify RU env (после верификации step 33)
[ ] 36. Повторить smoke-check: все 5 endpoints ✅
[ ] 37. Повторить E2E Telegram test
```

---

## 12. Rollback plan

| Сценарий | Действие | Время | UX |
|---|---|---|---|
| Gateway недоступен | RU backend catch → fallbackParse | <1 sec | "📝 Черновик по шаблону", 0 Coins |
| Gateway timeout (>15s) | AbortSignal → catch → fallback | 15 sec | "📝 Черновик по шаблону", 0 Coins |
| Gateway 5xx | catch → fallback | <1 sec | "📝 Черновик по шаблону", 0 Coins |
| HMAC bug (signature mismatch) | Gateway 401 → catch → fallback | <1 sec | "📝 Черновик по шаблону", 0 Coins |
| Anthropic geo blocks EU too | Gateway 403 → catch → fallback | <1 sec | "📝 Черновик по шаблону", 0 Coins |
| Полный rollback на fallback | `AI_PROVIDER_MODE=fallback` в Coolify | 1 min deploy | Всегда fallback, 0 Coins |
| Полный rollback на direct | `AI_PROVIDER_MODE=direct` + вернуть `ANTHROPIC_API_KEY` | 2 min deploy | Прямой Anthropic (если IP снова работает) |

**Важно:** Gateway stateless → при rollback нет потери CRM данных.

---

## 13. Production Migration: evometr.ru → comisio.ru

### 13.1 Checklist миграции

```
DNS:
[ ] 1.  Зарегистрировать/настроить comisio.ru зону в Cloudflare
[ ] 2.  Добавить A-запись app.comisio.ru → Timeweb VPS IP
[ ] 3.  Добавить A-запись ai-gateway.comisio.ru → Amsterdam VPS IP
[ ] 4.  TTL=60 sec на первую неделю после переключения

EU Gateway (prod):
[ ] 5.  Сгенерировать НОВЫЙ GATEWAY_SHARED_SECRET для production (не reuse staging secret)
[ ] 6.  Обновить Caddyfile на Amsterdam VPS: добавить ai-gateway.comisio.ru
[ ] 7.  Получить Let's Encrypt cert для нового домена
[ ] 8.  curl https://ai-gateway.comisio.ru/health → 200

RU Backend — Coolify env update:
[ ] 9.  AI_GATEWAY_URL=https://ai-gateway.comisio.ru
[ ] 10. AI_GATEWAY_SHARED_SECRET=<новый production secret>
[ ] 11. FRONTEND_URL=https://app.comisio.ru
[ ] 12. CORS_ALLOWED_ORIGINS=https://app.comisio.ru
[ ] 13. TELEGRAM_MINI_APP_URL=https://app.comisio.ru/tg/auth

Coolify — Frontend env / доменное имя:
[ ] 14. Добавить production domain app.comisio.ru в Coolify frontend service
[ ] 15. Проверить CSP connect-src включает app.comisio.ru и ai-gateway.comisio.ru (если фронтенд напрямую)
[ ] 16. Обновить Telegram BotFather: menu button URL → https://app.comisio.ru/tg/auth

Верификация:
[ ] 17. Redeploy RU backend с новыми env
[ ] 18. smoke-check против https://app.comisio.ru → все endpoints ✅
[ ] 19. /tg/auth → Mini App открывается на comisio.ru
[ ] 20. /ai_balance → Comisio Coins отображаются
[ ] 21. E2E AI Telegram test: лид → "🤖 Распознано AI" → /ai_balance -1
[ ] 22. AiUsageLedger верифицирован

Финализация:
[ ] 23. Оставить staging.evometr.ru активным ещё 2-4 недели (blue/green)
[ ] 24. Не reuse staging secrets в prod
[ ] 25. Документировать production env var checklist (без значений) в DEPLOYMENT.md
```

### 13.2 Правило env-only migration

Смена domain не должна требовать изменения кода — только:
- DNS A-records → IP
- Coolify env vars → новые значения
- Backend redeploy (restart, не rebuild)

Если обнаружены hardcoded URLs в коде — исправить до production migration.

---

## 14. Security Levels

### Level 1 — MVP required ✅ / 🔄 (частично реализовано)

| Требование | Статус |
|---|---|
| HTTPS only | ✅ Caddy TLS |
| HMAC-SHA256 request signature | ✅ реализовано (BL-069) |
| x-gateway-timestamp anti-replay | ❌ нужно в SEC-GATEWAY-1 |
| Reject stale timestamps (>5 min) | ❌ нужно в SEC-GATEWAY-1 |
| Shared secret только в env | ✅ |
| Нет логирования тела запроса | ✅ logger.ts (не логирует body) |
| Нет логирования ANTHROPIC_API_KEY | ✅ |
| Нет БД в gateway | ✅ |
| Нет persistent storage промптов | ✅ |
| Timeout + sanitized errors | ✅ частично (timeout есть, sanitized errors частично) |
| Rate limiting | ✅ basic token bucket (BL-069) |
| Max body size | ❌ нужно в SEC-GATEWAY-1 |
| Healthcheck endpoint | ✅ GET /health |
| Fallback если gateway fail | ✅ catch → fallbackParse → 0 Coins |
| 0 Coins на fallback | ✅ aiUsed=false |
| 1 Coin на provider success | ✅ spendAiCredits после aiUsed=true |

**Gap to close:** SEC-GATEWAY-1 (BL-072) закрывает timestamp anti-replay + max body size + sanitized errors audit.

### Level 2 — Первые платящие клиенты

| Требование | BL |
|---|---|
| IP allowlist (Timeweb outbound IP) | BL-074 / SEC-GATEWAY-2 |
| Local PII extraction/redaction перед gateway | BL-071 / AI-REDACTION-1 |
| Structured /ai/lead-parse endpoint | BL-073 |
| requestId correlation только (no userId в gateway) | BL-073 |
| Metadata-only logs (no content) | ✅ частично |
| PlatformAuditLog для gateway/provider failures | BL-072 |
| Раздельные staging/prod secrets | ✅ checklist выше |
| Max output tokens и body size | BL-072 |
| Provider cost anomaly alerts | BL-077 / SEC-OBS-1 |
| Правовая оценка трансграничной передачи ПД | BL-078 / SEC-LEGAL-1 |
| Firewall + SSH hardening на EU VPS | BL-074 / SEC-GATEWAY-2 |

### Level 3 — Mature production

| Требование | BL |
|---|---|
| mTLS research/implementation | BL-075 / SEC-GATEWAY-3 |
| Secret rotation runbook | BL-076 / SEC-SECRETS-1 |
| SSH keys only + non-root service user | BL-074 |
| Automatic security updates | BL-074 |
| Uptime monitoring (healthcheck alerting) | BL-077 |
| Spend-limit alerts | BL-077 |
| No debug mode / no stack traces to client | BL-072 |
| Log scrubber для API keys/phone/email/names | BL-072 |
| Dependency audit in CI | BL-074 |
| Docker pinned base images | BL-074 |
| Incident response checklist | BL-076 |
| Legal/privacy review for cross-border AI | BL-078 |

---

## 15. Production Readiness Gate

**Перед маркировкой EU AI Gateway как production-ready, требуется:**

```
SEC-GATEWAY-1:
[ ] 1.  SEC-GATEWAY-1 (BL-072) реализован и merged
[ ] 2.  Gateway отклоняет запросы без x-gateway-signature → 401
[ ] 3.  Gateway отклоняет запросы без x-gateway-timestamp → 401
[ ] 4.  Gateway отклоняет stale timestamp (>5 min) → 401
[ ] 5.  Gateway принимает верно подписанный запрос с актуальным timestamp → 200 проксируется
[ ] 6.  Verified: gateway не логирует тело запроса
[ ] 7.  Verified: ANTHROPIC_API_KEY не появляется в логах
[ ] 8.  Gateway возвращает sanitized errors (нет stack traces, нет body content в errors)
[ ] 9.  Max body size работает: 65KB+ запрос → 413

Fallback/Coins:
[ ] 10. Fallback path спендит 0 Coins — верифицировано AiUsageLedger
[ ] 11. Successful provider call спендит ровно 1 Coin — верифицировано AiUsageLedger
[ ] 12. Rate limit поведение верифицировано (60+ req/min → 429 → fallback в RU, 0 Coins)
[ ] 13. Timeout поведение верифицировано (задержать upstream → timeout → fallback → 0 Coins)

Secrets & infra:
[ ] 14. Staging и prod secrets разделены (разные GATEWAY_SHARED_SECRET)
[ ] 15. Rollback/fallback проверен: AI_PROVIDER_MODE=fallback → 0 Coins, fallback UX
[ ] 16. ANTHROPIC_API_KEY удалён из RU Coolify env

Privacy:
[ ] 17. AI-REDACTION-1 (BL-071) реализован ИЛИ риск трансграничной передачи ПД
        явно задокументирован и принят ответственным лицом

Ops:
[ ] 18. No debug mode in production (NODE_ENV=production)
[ ] 19. Нет stack traces возвращаемых клиенту
[ ] 20. Gateway healthcheck мониторится (Coolify healthcheck / uptime monitor)
```

---

## 16. Risk Register

| ID | Риск | Вероятность | Влияние | Митигация |
|---|---|---|---|---|
| R01 | EU gateway недоступен (VPS down) | Средняя | High | fallbackParse → 0 Coins; monitoring alert |
| R02 | Anthropic блокирует EU IP тоже | Низкая | High | Fallback; рассмотреть альтернативный EU VPS или Cloudflare Workers |
| R03 | GATEWAY_SHARED_SECRET утечка | Очень низкая | Critical | Ротация секрета; IP allowlist; audit access to Coolify |
| R04 | ANTHROPIC_API_KEY утечка (с EU VPS) | Очень низкая | Critical | SSH key-only; non-root service; revoke+rotate в Anthropic Console |
| R05 | Replay attack через перехват запроса | Низкая | High | Timestamp anti-replay (SEC-GATEWAY-1) |
| R06 | PII/ПД клиентов в логах EU VPS | Средняя | High | No body logging policy; log audit (SEC-GATEWAY-1) |
| R07 | Нарушение 152-ФЗ через трансграничную передачу | Средняя | Critical | AI-REDACTION-1 + SEC-LEGAL-1; правовая оценка |
| R08 | Spend spike / abuse (неавторизованные запросы) | Низкая | Medium | HMAC auth; rate limit; spend alerts (SEC-OBS-1) |
| R09 | Timeweb меняет outbound IP | Средняя | Low | IP allowlist обновляется; HMAC остаётся основной защитой |
| R10 | Hardcoded domain в коде блокирует migration | Средняя | Medium | Audit runtime code на hardcoded URLs перед prod migration |

---

## 17. Реализационный roadmap

| BL | Код | Что | Зависит от | Приоритет | Статус |
|---|---|---|---|---|---|
| BL-067 | INFRA-AI-TUNNEL-PROOF | Диагностика 403 через EU SSH туннель | — | P0 | ✅ done |
| BL-068 | INFRA-EU-AI-GATEWAY | Архитектура RU Core + EU Gateway | BL-067 ✅ | P0 | ✅ done |
| BL-069 | AI-GATEWAY-1 | EU gateway сервис: Fastify + HMAC + TLS | BL-068 ✅ | P0 | ✅ done |
| BL-070 | AI-GATEWAY-2 | RU backend wiring: claude.service.ts | BL-069 ✅ | P0 | ✅ done |
| **BL-072** | **SEC-GATEWAY-1** | **MVP security: timestamp anti-replay + max body + sanitized errors + log audit** | BL-069 ✅ | **P0** | ⬜ todo |
| BL-071 | AI-REDACTION-1 | PII redaction перед EU gateway | BL-070 ✅ | P1 | ⬜ todo |
| BL-073 | AI-GATEWAY-STRUCTURED | Structured /ai/lead-parse endpoint | BL-072 + BL-071 | P2 | ⬜ todo |
| BL-074 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening | BL-072 | P1 | ⬜ todo |
| BL-075 | SEC-GATEWAY-3 | mTLS research / stronger service-to-service auth | BL-074 | P3 | ⬜ todo |
| BL-076 | SEC-SECRETS-1 | Secret rotation runbook + separated staging/prod docs | BL-074 | P1 | ⬜ todo |
| BL-077 | SEC-OBS-1 | Monitoring, uptime alerts, provider spend anomaly detection | BL-072 | P1 | ⬜ todo |
| BL-078 | SEC-LEGAL-1 | AI/privacy/cross-border data legal review checklist | BL-071 | P1 | ⬜ todo |

**Next P0 task:** SEC-GATEWAY-1 (BL-072) — добавить timestamp anti-replay в eu-gateway + update RU backend signing

---

## 18. Следующие исполняемые промпты

### Промпт для SEC-GATEWAY-1 (BL-072) — MVP security hardening

```
Implement SEC-GATEWAY-1 (BL-072): EU AI Gateway security hardening.
Architecture: ru-core-eu-ai-gateway-architecture.md sections 8, 14.

Changes in eu-gateway/src/:
- index.ts: add x-gateway-timestamp verification
  - read timestamp from header
  - check |now - timestamp| <= TIMESTAMP_TOLERANCE_SEC (default 300)
  - reject with 401 "Request timestamp too old or missing" if stale
  - add max body size check: reject >MAX_BODY_BYTES with 413
  - verify sanitized errors only (no stack traces in responses)
- hmac.ts: update verifySignature signature to include timestamp:
  message = timestamp + "." + rawBody
  HMAC-SHA256(GATEWAY_SHARED_SECRET, message)

Changes in backend/src/services/claude.service.ts:
- update gateway request to include x-gateway-timestamp header
- update HMAC computation: message = timestamp + "." + bodyStr

Changes in eu-gateway/.env.example:
- add TIMESTAMP_TOLERANCE_SEC=300
- add MAX_BODY_BYTES=65536

Write unit tests for:
- timestamp freshness check (fresh, stale, missing)
- HMAC with timestamp included in message
- max body size rejection

Do not modify Prisma schema. Do not commit or push.
```

### Промпт для BL-074 / SEC-GATEWAY-2 — Infra hardening (после SEC-GATEWAY-1)

```
Create SEC-GATEWAY-2 (BL-074): EU gateway server hardening checklist and docs.
Docs only — no runtime code changes.

Create ai-workspace/decisions/eu-gateway-server-hardening.md with:
1. SSH hardening steps: key-only auth, PasswordAuthentication no, non-root user
2. UFW firewall rules: allow 22 from admin IPs only, allow 80/443 public
3. Docker run flags: --read-only where possible, --cap-drop ALL
4. ALLOWED_BACKEND_IPS implementation in gateway (env-driven, disabled by default)
5. Dependency audit: npm audit --audit-level moderate
6. Docker base image pinning strategy
7. System update policy (unattended-upgrades)
8. Steps to verify no debug mode / no stack traces return to client
9. Checklist items for Level 2 security (Section 14 of gateway arch doc)
```

---

## 19. Связанные документы

- `infra-ai-tunnel-proof.md` — доказательство RU IP блокировки ✅
- `ai-finance-reporting-architecture.md` — AI cost reporting (зависит от рабочего gateway)
- `admin-integrations-architecture.md` — integration test через gateway
- `aiModelRouter.service.ts` — resolveModel; выбор модели остаётся на RU backend
- `claude.service.ts` — единственная точка изменения для gateway wiring (BL-070 ✅)
- `eu-gateway/src/index.ts` — реализация gateway (BL-069 ✅, требует SEC-GATEWAY-1)
