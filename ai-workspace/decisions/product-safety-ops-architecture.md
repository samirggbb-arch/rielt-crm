# SEC-OPS-1: Product Safety, Abuse, Billing, and Operations Architecture

**Статус:** done — документ создан 2026-05-25  
**Тип:** architecture  
**Применимость:** backend, frontend, Telegram bot, Supabase, admin panel  
**Зависимости:** AI-ARCH-1, ADMIN-AI-1

---

## 1. Что уже защищено (аудит существующего)

### 1.1 Реализовано в production

| Компонент | Файл | Статус |
|---|---|---|
| JWT HS256 / Supabase auth | `auth.middleware.ts`, `jwt.ts` | ✅ работает |
| HTTP security headers | `app.ts` — helmet (CSP, HSTS, X-Frame) | ✅ работает |
| CORS whitelist | `app.ts` — allowedOrigins | ✅ работает |
| Global rate limit | `app.ts` — express-rate-limit (все роуты) | ✅ работает |
| Auth-specific rate limit | `app.ts` — authLimiter | ✅ работает |
| Upload rate limit | `app.ts` — uploadLimiter | ✅ работает |
| Trust proxy / real IP | `app.set('trust proxy', 1)` | ✅ работает |
| Data scoping (userId) | Все Prisma models — `@@index([userId])` | ✅ работает |
| Cascade delete | User → Client, Deal, Property, DealTask | ✅ работает |
| Telegram initData HMAC | `telegramInitData.ts` — timingSafeEqual | ✅ работает |
| API key hashing | `settings.service.ts` — SHA-256 + `rlt_live_` prefix | ✅ работает |
| Telegram link token | `TelegramLinkToken` — crypto.randomBytes(3) | ✅ работает |
| Winston logging | `logger.ts` — file + console, JSON format | ✅ работает |
| Production env validation | `validateProductionEnv()` | ✅ работает |
| Admin email gate | `ADMIN_EMAILS` env + `checkAdminAccess` | ✅ работает (basic) |
| AI rate limit (30s) | `ai-limits.service.ts` | ✅ работает |
| AI daily cap (50/day) | `ai-limits.service.ts` | ✅ работает |

### 1.2 Спроектировано, не реализовано

| Компонент | Документ | Статус |
|---|---|---|
| AI credits ledger | AI-ARCH-1 | 📋 planned (AI-LIMITS-1) |
| Admin audit log | ADMIN-AI-1 | 📋 planned (ADMIN-AI-2) |
| AI action configs (kill switch) | ADMIN-AI-1 | 📋 planned (ADMIN-AI-4) |
| AI risk scoring + auto-block | ADMIN-AI-1 | 📋 planned (ADMIN-AI-5) |
| Admin roles в БД | ADMIN-AI-1 | 📋 planned |
| Billing ledger / payment safety | — | ❌ не спроектировано |
| Feature flags | — | ❌ не спроектировано |
| Referral coins safety | — | ❌ не спроектировано |
| Secrets/logging policy | — | ❌ не формализовано |
| Operational dashboard | — | ❌ не спроектировано |

### 1.3 Пробелы (gaps)

| Пробел | Риск | Приоритет |
|---|---|---|
| Нет единого audit log для всех действий | Нет следа ручных изменений | P1 |
| Нет feature flags — нельзя отключить функцию без деплоя | Требует деплой для любого kill switch | P1 |
| Нет защиты от referral abuse (кольцевые схемы) | Бесплатные кредиты через само-реферал | P1 |
| Нет billing ledger — нельзя безопасно отменять платежи | Потеря финансовых данных | P1 |
| Нет формального logging policy — риск логирования секретов | Утечка JWT/initData | P1 |
| Admin roles только в env, не в БД | Нельзя управлять без деплоя | P2 |
| Нет мониторинга системных событий (job failures, API errors) | Слепые зоны в production | P2 |
| Нет Telegram spam detection | Массовые /lead вызовы через бот | P2 |

---

## 2. Цели безопасности продукта

### 2.1 Принципы

```
1. Ownership scoping:    Каждый объект принадлежит userId. Кросс-userId доступ — 403.
2. Immutable history:    Финансовые записи и audit log не удаляются и не редактируются.
3. Defense in depth:     Rate limit + auth + scope check + audit — все слои одновременно.
4. Least privilege:      Роль получает минимально необходимый доступ.
5. No silent operations: Каждое изменение оставляет след в audit log.
6. Safe by default:      Новая функция выключена до явного включения (feature flag).
7. Fail closed:          При сбое провайдера/БД — fallback, не пропуск авторизации.
8. Secrets never logged: Токены, initData, payment data, media — никогда в логах.
```

### 2.2 Модели угроз

| Угроза | Вектор | Текущая защита | Необходимо |
|---|---|---|---|
| Несанкционированный доступ к данным | API без auth | JWT + authMiddleware | Достаточно |
| IDOR (доступ к чужим объектам) | Подстановка чужого ID | `userId` scope в запросах | Проверка во всех сервисах |
| AI abuse (массовые вызовы) | Bot API flooding | Rate limit 30s + 50/day | Risk scoring + auto-block |
| Referral самореферал | Регистрация через свой код | — | Referral validation rules |
| Payment fraud | Фиктивные webhook | HMAC webhook verify | Billing ledger + reversal |
| Telegram identity spoofing | Поддельный chatId | HMAC initData verify | Периодическая re-verify |
| Admin privilege escalation | Прямой DB запрос | ADMIN_EMAILS gate | Roles в БД + audit |
| Секреты в логах | console.log(req.body) | — | Logging policy + scrubber |
| Telegram spam | Многократный /lead | AI rate limit | Bot-level spam filter |
| Media upload abuse | Огромные файлы | Upload rate limit | Size + MIME validation |

---

## 3. Иммутабельный Audit Log

### 3.1 Принципы

- **Одна таблица — все события**: `platform_audit_log` в Supabase
- **Только INSERT**: нет UPDATE, нет DELETE — Row Level Security
- **Обязательные поля**: actor, action, target, reason (для write-операций)
- **Полезная нагрузка**: `{ before, after }` для изменений; не хранить secrets
- **Поиск**: индексы по actor, target, action, timestamp
- **Retention**: минимум 2 года; auto-archive старше 2 лет в cold storage

### 3.2 Таблица `platform_audit_log`

```sql
CREATE TABLE platform_audit_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Кто совершил действие
  actor_type   TEXT NOT NULL,  -- 'user' | 'admin' | 'system' | 'telegram_bot' | 'webhook'
  actor_id     TEXT,           -- userId / adminId / 'system' / null
  actor_email  TEXT,           -- snapshot email на момент действия
  actor_ip     TEXT,           -- IP адрес (null для системных событий)

  -- Что произошло
  action       TEXT NOT NULL,  -- см. таксономию ниже
  category     TEXT NOT NULL,  -- 'auth' | 'billing' | 'ai' | 'admin' | 'data' | 'system' | 'security'

  -- На что направлено действие
  target_type  TEXT,           -- 'user' | 'deal' | 'client' | 'payment' | 'ai_credit' | 'feature_flag' | ...
  target_id    TEXT,           -- id объекта

  -- Детали
  payload      JSONB,          -- { before, after, amount, reason, ... } — без secrets
  reason       TEXT,           -- обязательно для admin write-операций
  result       TEXT NOT NULL DEFAULT 'success',  -- 'success' | 'failure' | 'blocked'
  error_code   TEXT,           -- если result = 'failure'

  -- Контекст
  request_id   TEXT,           -- trace ID для корреляции с application logs
  user_agent   TEXT,
  created_at   TIMESTAMPTZ DEFAULT now()
);

-- Индексы
CREATE INDEX idx_audit_actor    ON platform_audit_log (actor_id, created_at DESC);
CREATE INDEX idx_audit_target   ON platform_audit_log (target_type, target_id, created_at DESC);
CREATE INDEX idx_audit_category ON platform_audit_log (category, created_at DESC);
CREATE INDEX idx_audit_action   ON platform_audit_log (action, created_at DESC);
CREATE INDEX idx_audit_result   ON platform_audit_log (result) WHERE result != 'success';

-- RLS: только INSERT и SELECT
ALTER TABLE platform_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_insert ON platform_audit_log FOR INSERT WITH CHECK (true);
CREATE POLICY audit_select ON platform_audit_log FOR SELECT USING (true);
-- НЕТ DELETE, НЕТ UPDATE policy → любая попытка вернёт ошибку
```

### 3.3 Таксономия событий

```
category: auth
  user.login            user.logout           user.register
  user.password_reset   token.refresh         token.revoked
  miniapp.auth          api_key.created       api_key.revoked
  telegram.linked       telegram.unlinked

category: billing
  payment.initiated     payment.confirmed     payment.failed
  payment.refunded      subscription.created  subscription.upgraded
  subscription.downgraded subscription.cancelled subscription.expired
  credit.granted        credit.purchased      credit.expired
  credit.refunded       credit.revoked (admin)

category: ai
  ai.call.success       ai.call.failure       ai.call.fallback
  ai.call.blocked       ai.credits.reserved   ai.credits.committed
  ai.credits.refunded   ai.rate_limited       ai.daily_limited

category: admin
  admin.credits.granted  admin.credits.revoked   admin.user.blocked
  admin.user.unblocked   admin.action_config.updated admin.model_config.updated
  admin.kill_switch.on   admin.kill_switch.off   admin.role.granted
  admin.role.revoked     admin.note.added        admin.override.set

category: data
  client.created        client.updated        client.deleted
  deal.created          deal.stage_changed    deal.closed
  deal.deleted          property.created      property.deleted

category: security
  auth.failed           rate_limit.hit        idor.attempt
  suspicious.activity   ip.blocked            telegram.invalid_initdata
  webhook.invalid_signature webhook.replay_detected

category: system
  job.started           job.completed         job.failed
  provider.disabled     provider.enabled      feature_flag.changed
  deployment.started    health.degraded
```

### 3.4 Backend сервис: `auditLog.service.ts`

```typescript
interface AuditEntry {
  actorType: 'user' | 'admin' | 'system' | 'telegram_bot' | 'webhook'
  actorId?: string
  actorEmail?: string
  actorIp?: string
  action: string
  category: string
  targetType?: string
  targetId?: string
  payload?: Record<string, unknown>  // НИКОГДА не включать secrets
  reason?: string
  result?: 'success' | 'failure' | 'blocked'
  errorCode?: string
  requestId?: string
}

export async function writeAudit(entry: AuditEntry): Promise<void>
// → INSERT INTO platform_audit_log
// → Не выбрасывать исключение если Supabase недоступен — fire and forget
// → При недоступности: fallback в winston logger с prefix [AUDIT]

export async function queryAuditLog(params: {
  actorId?: string; targetId?: string; category?: string
  action?: string; from?: Date; to?: Date; result?: string
  limit?: number; offset?: number
}): Promise<AuditEntry[]>
// → SELECT с фильтрами

export function auditMiddleware(action: string, category: string) {
  // Express middleware: автоматически логирует результат запроса
  // payload: { method, path, statusCode }
  // Не логирует request body (secrets protection)
}
```

**Правило:** `writeAudit` — fire-and-forget. Если Supabase недоступен, запись уходит в winston `[AUDIT]` — не блокирует основной поток.

---

## 4. Feature Flags и Kill Switches

### 4.1 Концепция

Feature flags позволяют включать/отключать функции без деплоя. Существуют два уровня:

```
Global flags:          Применяются ко всем пользователям
Per-plan flags:        Применяются к тарифу (free/pro/business)
Per-user flags:        Персональные overrides (через ai_user_overrides)
Emergency switches:    Немедленное отключение всей функциональности
```

### 4.2 Таблица `feature_flags`

```sql
CREATE TABLE feature_flags (
  flag_key      TEXT PRIMARY KEY,  -- 'ai_parsing', 'screenshot_upload', 'referral', 'mini_app', ...
  display_name  TEXT NOT NULL,
  enabled_global BOOL NOT NULL DEFAULT true,
  enabled_free   BOOL NOT NULL DEFAULT false,
  enabled_pro    BOOL NOT NULL DEFAULT true,
  enabled_business BOOL NOT NULL DEFAULT true,
  rollout_pct   INT  NOT NULL DEFAULT 100,  -- 0–100; для постепенного rollout
  kill_switch   BOOL NOT NULL DEFAULT false, -- true = отключено глобально немедленно
  kill_reason   TEXT,
  kill_at       TIMESTAMPTZ,
  kill_by       TEXT,
  metadata      JSONB,
  updated_at    TIMESTAMPTZ DEFAULT now(),
  updated_by    TEXT
);

INSERT INTO feature_flags (flag_key, display_name, enabled_global, enabled_free, enabled_pro) VALUES
  ('ai_text_parsing',      'AI парсинг текста',        true,  false, true),
  ('ai_screenshot_parse',  'AI парсинг скриншотов',    false, false, false),
  ('ai_voice_parse',       'AI парсинг голоса',        false, false, false),
  ('telegram_bot',         'Telegram бот',             true,  true,  true),
  ('telegram_mini_app',    'Telegram Mini App',        true,  true,  true),
  ('referral_program',     'Реферальная программа',    false, false, false),
  ('credit_topup',         'Пополнение AI кредитов',   false, false, true),
  ('ai_recommendations',   'AI рекомендации /today',   false, false, true),
  ('object_matching',      'Матчинг объектов',         false, false, false),
  ('message_draft',        'Черновик сообщения',       false, false, false);
```

### 4.3 Backend: `featureFlags.service.ts`

```typescript
export async function isFeatureEnabled(
  flagKey: string,
  context: { userId: string; plan: string }
): Promise<boolean>
// 1. Проверить kill_switch — если true → false немедленно
// 2. Проверить global enabled — если false → false
// 3. Проверить per-plan enabled (enabled_free/pro/business)
// 4. Проверить rollout_pct — детерминированный hash(userId + flagKey) % 100
// 5. Проверить ai_user_overrides (персональные overrides)
// → Кэш TTL 30 сек (не ходить в Supabase на каждый запрос)

export async function setKillSwitch(
  flagKey: string,
  enabled: boolean,
  reason: string,
  adminId: string
): Promise<void>
// → UPDATE feature_flags SET kill_switch = !enabled, kill_reason, kill_at, kill_by
// → writeAudit({ action: 'admin.kill_switch.on/off', ... })
// → Инвалидировать кэш

export async function listFeatureFlags(): Promise<FeatureFlag[]>
// → READ-ONLY для admin dashboard
```

### 4.4 Иерархия kill switches

```
Level 0 — Global system kill switch
  → feature_flags WHERE flag_key = 'ALL' → kill_switch = true
  → Отключает всё, кроме auth и health endpoint

Level 1 — Provider kill switch
  → ai_provider_status.global_ai_enabled = false
  → Все AI вызовы → fallback (0 кредитов)

Level 2 — Action type kill switch
  → ai_action_configs.enabled = false
  → Конкретный AI action → fallback

Level 3 — Feature flag kill switch
  → feature_flags.kill_switch = true
  → Конкретная фича → disabled для всех

Level 4 — Per-user block
  → ai_user_overrides.ai_blocked = true
  → Конкретный пользователь → blocked
```

---

## 5. Abuse / Risk Scoring

### 5.1 Единая модель рисков

Risk score: **0–100** на пользователя. Пересчитывается каждые 15 минут фоновым job-ом.

**Пороги:**
- 0–40: норма
- 41–60: monitoring (логировать)
- 61–79: flagged (уведомить admin)
- 80–100: auto-block

```sql
-- Расширение ai_user_overrides из ADMIN-AI-1
-- (уже содержит risk_score + risk_flags)
-- Добавить глобальный risk_category:
ALTER TABLE ai_user_overrides ADD COLUMN IF NOT EXISTS
  risk_category TEXT DEFAULT 'ok'
  -- 'ok' | 'monitoring' | 'flagged' | 'auto_blocked' | 'manual_blocked'
```

### 5.2 AI Abuse

| Сигнал | Вес | Источник |
|---|---|---|
| > 50 AI вызовов/день | +40 | `ai_call_logs` daily count |
| > 10 AI вызовов/60 сек | +50 | `ai_call_logs` recent |
| > 30 подряд идущих ошибок | +30 | `ai_call_logs` success streak |
| Стоимость > $5 за один вызов | +20 | `ai_usage_ledger` cost_usd |
| Стоимость > $20 за сутки | +30 | `ai_usage_ledger` daily sum |
| 3+ разных chatId на один userId | +25 | `user_settings.telegramChatId` history |
| Повторные вызовы с одинаковым текстом | +15 | hash(input_text) duplicates |

### 5.3 Referral Abuse

| Сигнал | Вес | Проверка |
|---|---|---|
| Самореферал (свой же referral code) | блокировка | userId == referrer.userId |
| Цикличная схема (A→B→A) | +60 | graph cycle detection в referral chain |
| IP совпадает с referrer | +30 | registration IP == referrer last_ip |
| Регистрация < 1 мин после клика | +25 | signup_at - referral_click_at < 60 сек |
| > 10 рефералов за 24 часа от одного | +40 | referral_events count |
| Одинаковый device fingerprint | +45 | browser fingerprint hash |

### 5.4 Payment Abuse

| Сигнал | Вес | Источник |
|---|---|---|
| > 3 failed payments за 24 часа | +35 | `payment_events` failure count |
| Chargeback / dispute | +70 | YooKassa webhook event |
| Несоответствие суммы webhook | блокировка | amount != expected |
| Replay атака (повторный webhook) | блокировка | `payment_events.external_id` unique |
| IP из blacklist | +50 | `ip_blocklist` таблица |

### 5.5 Telegram Spam

| Сигнал | Вес | Источник |
|---|---|---|
| > 20 команд/минуту с одного chatId | +40 | `telegram_rate_log` |
| > 5 /lead попыток за 60 сек | +30 | `/lead` command count |
| Нелинкованный chatId повторно пытается AI | +20 | `isChatLinked` repeated failures |
| Массовая рассылка /start после блокировки | +50 | restart after blocked |

### 5.6 Media Upload Abuse

| Сигнал | Вес | Проверка |
|---|---|---|
| Файл > 10 MB | reject | перед API вызовом |
| MIME не в whitelist | reject | `image/*`, `audio/ogg`, `application/pdf` |
| > 5 медиа-загрузок/минуту | +30 | rate per userId |
| Файл после компрессии всё равно > 5 MB | reject | post-compress check |

### 5.7 Risk Score Job

```typescript
// Запускается каждые 15 минут через scheduler
export async function recalculateRiskScores(): Promise<void> {
  // 1. SELECT active users с вызовами за последние 24 часа
  // 2. Для каждого пересчитать score по всем сигналам
  // 3. Обновить ai_user_overrides.risk_score
  // 4. Если score ≥ 80 && не заблокирован → auto-block + writeAudit
  // 5. Если score снизился < 40 && auto_blocked → notify admin (не авторазблокировать)
}
```

**Правило:** авторазблокировка — только вручную admin. Автоблокировка → уведомление admin → ручное решение.

---

## 6. Billing Safety

### 6.1 Принципы

- **Иммутабельный payment ledger**: платёжные записи только INSERT, нет DELETE/UPDATE
- **Idempotency key**: каждый платёж имеет уникальный `idempotency_key` — повторный вызов возвращает тот же результат
- **Webhook replay protection**: `external_payment_id` уникален — дубли игнорируются
- **Grace period**: при истечении подписки — 3 дня grace period с ограниченным доступом
- **Reversal через запись**: возврат = новая запись типа `refund`, не удаление
- **Subscription state history**: каждая смена плана = новая строка в history

### 6.2 Таблица `payment_events` (Supabase)

```sql
CREATE TABLE payment_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           TEXT NOT NULL,
  event_type        TEXT NOT NULL,
  -- 'payment.initiated' | 'payment.confirmed' | 'payment.failed'
  -- 'payment.refunded' | 'chargeback' | 'subscription.renewed' | 'subscription.cancelled'

  -- Суммы
  amount_rub        INT,             -- в копейках (RUB × 100)
  currency          TEXT DEFAULT 'RUB',

  -- Провайдер
  provider          TEXT NOT NULL DEFAULT 'yookassa',  -- 'yookassa' | 'manual'
  external_id       TEXT UNIQUE,    -- YooKassa payment ID — UNIQUE предотвращает replay
  idempotency_key   TEXT UNIQUE,    -- наш внутренний ключ идемпотентности

  -- Что покупается
  product_type      TEXT NOT NULL,  -- 'subscription' | 'ai_credits' | 'referral_reward'
  product_code      TEXT,           -- 'pro_monthly' | 'pack_50' | 'pack_200' | ...
  credits_granted   INT,            -- если product_type = 'ai_credits'

  -- Статус
  status            TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'confirmed' | 'failed' | 'refunded' | 'disputed'
  failure_reason    TEXT,

  -- Webhook / Source
  webhook_payload   JSONB,          -- raw webhook (без credentials)
  webhook_received_at TIMESTAMPTZ,
  source_ip         TEXT,

  -- Audit
  processed_by      TEXT DEFAULT 'system',  -- 'system' | adminId
  note              TEXT,
  created_at        TIMESTAMPTZ DEFAULT now()
);

-- Индексы
CREATE INDEX idx_payment_user      ON payment_events (user_id, created_at DESC);
CREATE INDEX idx_payment_type      ON payment_events (event_type, created_at DESC);
CREATE INDEX idx_payment_status    ON payment_events (status) WHERE status != 'confirmed';
CREATE INDEX idx_payment_provider  ON payment_events (provider, external_id);

-- RLS: только INSERT и SELECT
CREATE POLICY payment_insert ON payment_events FOR INSERT WITH CHECK (true);
CREATE POLICY payment_select ON payment_events FOR SELECT USING (true);
```

### 6.3 Таблица `subscription_history` (Supabase)

```sql
CREATE TABLE subscription_history (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      TEXT NOT NULL,
  plan_from    TEXT,           -- null при первой подписке
  plan_to      TEXT NOT NULL,  -- 'free' | 'pro' | 'business'
  change_type  TEXT NOT NULL,  -- 'upgrade' | 'downgrade' | 'renewal' | 'cancellation' | 'admin_change' | 'grace'
  reason       TEXT,
  payment_event_id UUID,       -- ссылка на payment_events
  changed_by   TEXT DEFAULT 'system',  -- 'system' | adminId
  effective_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ,   -- когда заканчивается подписка
  grace_until  TIMESTAMPTZ,   -- grace period end
  created_at   TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_sub_history_user ON subscription_history (user_id, effective_at DESC);
```

### 6.4 Grace Period

```
Событие              Действие
────────────────     ───────────────────────────────────────────────
subscription.expired  → plan = 'free', grace_until = now() + 3 days
                      → AI кредиты заморожены (не сбрасываются)
                      → пользователь видит баннер: "Подписка истекла. 3 дня до отключения AI."
                      → уведомление в Telegram: "Ваш Pro план истёк..."

grace period end      → AI credits = 0, paid_credits остаются (не теряются)
                      → Telegram бот: AI недоступен, предложение пополнить

renewal during grace  → всё восстанавливается без потерь
```

### 6.5 Webhook Safety

```typescript
// Проверка YooKassa webhook
export function verifyYooKassaWebhook(
  rawBody: Buffer,
  signatureHeader: string
): boolean {
  // HMAC-SHA256(rawBody, YOOKASSA_WEBHOOK_SECRET)
  // timingSafeEqual для защиты от timing attacks
}

// Idempotency: дублированный external_id → return existing result
export async function processPaymentWebhook(event: YooKassaEvent): Promise<'processed' | 'duplicate' | 'invalid'>
// 1. Verify signature
// 2. Check external_id uniqueness → если дубль → return 'duplicate'
// 3. INSERT payment_events
// 4. Trigger business logic (grant credits, update subscription)
// 5. writeAudit
```

---

## 7. Ownership / Security Requirements

### 7.1 userId Scope — правило "каждый объект имеет владельца"

**Правило:** каждый Prisma-запрос на чтение/изменение пользовательских данных **обязан** включать `where: { userId }`.

```typescript
// ✅ Правильно
const deal = await prisma.deal.findUnique({
  where: { id: dealId, userId: req.userId }  // userId ОБЯЗАТЕЛЕН
})

// ❌ Неправильно (IDOR уязвимость)
const deal = await prisma.deal.findUnique({
  where: { id: dealId }  // не проверяет владельца
})
```

**Текущее состояние:** реализовано в большинстве сервисов, но нет систематической проверки. Нужен lint rule или service-level guard.

**Решение:** добавить `scopedPrisma(userId)` wrapper — Prisma extension, которая автоматически добавляет `userId` к каждому запросу на уровне middleware.

### 7.2 Admin Route Protection

**Текущее:** `checkAdminAccess(userId)` — проверяет `ADMIN_EMAILS`. Достаточно для MVP.

**Необходимо (ADMIN-AI-3+):**

```typescript
// adminMiddleware.ts
export async function requireAdmin(req, res, next) {
  const isAdmin = await checkAdminAccess(req.userId, req.userEmail)
  if (!isAdmin) {
    await writeAudit({ action: 'security.unauthorized_admin_access', result: 'blocked', ... })
    return res.status(403).json({ error: 'Forbidden' })
  }
  next()
}

export function requireRole(...roles: AdminRole[]) {
  return async (req, res, next) => {
    const userRole = await getAdminRole(req.userId)
    if (!roles.includes(userRole)) {
      return res.status(403).json({ error: 'Insufficient permissions' })
    }
    next()
  }
}
```

### 7.3 Telegram ChatId / UserId Mapping Protection

**Правила:**
- `telegramChatId` → `userId` mapping хранится в `user_settings` (Prisma)
- Один `userId` — один `telegramChatId` (unique constraint в schema)
- Смена `telegramChatId` требует нового link token + аудит записи
- `isChatLinked` кэшируется не более 60 секунд (invalidate при unlink)
- При `unlink` — удалить old chatId → writeAudit → notify user

### 7.4 Mini App initData Verification

**Уже реализовано:** `verifyTelegramInitData` с HMAC-SHA256 + `timingSafeEqual` + 24h expiry.

**Дополнительно необходимо:**

```typescript
// Добавить в verifyTelegramInitData:
// 1. Проверка что user.id из initData совпадает с userId из БД
// 2. Логировать failed attempts: writeAudit({ action: 'security.miniapp_invalid_initdata' })
// 3. Rate limit: max 10 failed initData/IP/hour → IP block

// Replay protection:
// auth_date уже проверяется (24h). Добавить jitter: ±5 минут не считать подозрительным.
// Нет необходимости хранить использованные initData (24h TTL достаточен).
```

---

## 8. Secrets / Logging Policy

### 8.1 Что НИКОГДА не попадает в логи

```
ЗАПРЕЩЕНО в winston logs / console / Sentry / любых external log sinks:
────────────────────────────────────────────────────────────────────────
✗ JWT токены (req.headers.authorization, cookie.token)
✗ Telegram initData (raw строка)
✗ TELEGRAM_BOT_TOKEN (env variable value)
✗ JWT_SECRET (env variable value)
✗ ANTHROPIC_API_KEY (env variable value)
✗ SUPABASE_SERVICE_ROLE_KEY (env variable value)
✗ DATABASE_URL с паролем
✗ YooKassa webhook secret
✗ Пароли пользователей (даже хэши)
✗ Base64 изображений (media payload)
✗ Транскрипции голосовых (STT output — только метаданные)
✗ Содержимое AI промптов (только action type + duration)
✗ Данные банковских карт
✗ Payment provider raw response с полными card details
```

### 8.2 Что БЕЗОПАСНО логировать

```
РАЗРЕШЕНО:
──────────────────────────────────────────────────────────────────────
✓ userId (не email, не PII если не нужно)
✓ requestId / traceId
✓ HTTP метод + path (без query params с secrets)
✓ HTTP статус код
✓ duration_ms
✓ action type для AI (не сам prompt)
✓ Telegram chatId (это публичный идентификатор)
✓ file MIME type + size (не содержимое)
✓ feature flag key (не значение для конкретного юзера)
✓ payment event type (не сумму в деталях в application logs)
✓ Error message (без stack trace с secrets)
✓ Audit entries (через writeAudit, не через logger напрямую)
```

### 8.3 Log Scrubber (будущий)

```typescript
// Middleware: автоматически маскировать чувствительные поля
const SENSITIVE_KEYS = ['token', 'password', 'secret', 'initData', 'authorization', 'key', 'apiKey']

function scrubSensitive(obj: unknown): unknown {
  if (typeof obj !== 'object' || obj === null) return obj
  return Object.fromEntries(
    Object.entries(obj as Record<string, unknown>).map(([k, v]) => [
      k,
      SENSITIVE_KEYS.some(s => k.toLowerCase().includes(s)) ? '[REDACTED]' : scrubSensitive(v)
    ])
  )
}
```

### 8.4 Environment Variables — классификация

| Переменная | Чувствительность | В логах | В error responses |
|---|---|---|---|
| `JWT_SECRET` | Критично | Никогда | Никогда |
| `ANTHROPIC_API_KEY` | Критично | Никогда | Никогда |
| `TELEGRAM_BOT_TOKEN` | Критично | Никогда | Никогда |
| `DATABASE_URL` | Критично | Никогда | Никогда |
| `SUPABASE_SERVICE_ROLE_KEY` | Критично | Никогда | Никогда |
| `YOOKASSA_WEBHOOK_SECRET` | Критично | Никогда | Никогда |
| `FRONTEND_URL` | Публично | OK | OK |
| `PORT`, `HOST` | Публично | OK | OK |
| `NODE_ENV` | Публично | OK | OK |
| `ADMIN_EMAILS` | Внутренне | Никогда | Никогда |

---

## 9. Admin Roles Model

### 9.1 Роли и полномочия

| Роль | auth | billing | ai_credits | ai_config | kill_switch | audit_log | data |
|---|---|---|---|---|---|---|---|
| `owner` | ✅ full | ✅ full | ✅ full | ✅ full | ✅ full | ✅ full | ✅ full |
| `admin` | ✅ read | ✅ read | ✅ grant/revoke | ✅ read | ❌ | ✅ read | ✅ read |
| `finance` | ❌ | ✅ full | ✅ read only | ❌ | ❌ | ✅ billing only | ❌ |
| `support` | ❌ | ❌ | ✅ read ledger | ❌ | ❌ | ✅ user only | ✅ read |
| `developer` | ✅ read | ❌ | ✅ read | ✅ read | ❌ | ✅ system only | ❌ |

### 9.2 Таблица `admin_roles` (Supabase)

```sql
CREATE TABLE admin_roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     TEXT NOT NULL UNIQUE,  -- ссылка на Prisma User.id
  email       TEXT NOT NULL,         -- snapshot
  role        TEXT NOT NULL,         -- 'owner' | 'admin' | 'finance' | 'support' | 'developer'
  granted_by  TEXT,                  -- admin user_id who granted
  granted_at  TIMESTAMPTZ DEFAULT now(),
  revoked_at  TIMESTAMPTZ,           -- null = активен
  is_active   BOOL GENERATED ALWAYS AS (revoked_at IS NULL) STORED,
  notes       TEXT
);

CREATE INDEX idx_admin_roles_active ON admin_roles (user_id) WHERE revoked_at IS NULL;
```

**Backward compatibility:** `ADMIN_EMAILS` env продолжает работать для `owner` роли. Если userId найден в `admin_roles` — используется роль из БД. Если нет — проверяется env.

### 9.3 Права на конкретные admin API routes

```
GET  /api/admin/ai/overview          → owner, admin, finance, developer
GET  /api/admin/ai/users             → owner, admin
GET  /api/admin/ai/users/:id/ledger  → owner, admin, support
POST /api/admin/ai/users/:id/grant   → owner, admin
POST /api/admin/ai/users/:id/revoke  → owner, admin
POST /api/admin/ai/users/:id/block   → owner, admin
PATCH /api/admin/ai/actions/:type    → owner только
POST /api/admin/ai/kill-switch       → owner только
GET  /api/admin/ai/margin            → owner, finance
GET  /api/admin/audit-log            → owner, admin (filtered by role)
```

---

## 10. Operational Dashboards

### 10.1 Секции admin dashboard (дополнение к AI секциям из ADMIN-AI-1)

**10.1.1 System Health** (`/admin/ops/health`)

| Метрика | Источник | Порог тревоги |
|---|---|---|
| API response time P95 | application metrics | > 2000 мс |
| API error rate 5xx | application logs | > 1% |
| Supabase connection status | health check | degraded |
| Prisma query time P95 | Prisma metrics | > 500 мс |
| Telegram bot polling status | bot heartbeat | > 60 сек без poll |
| AI provider status | `ai_provider_status` | disabled |
| Background jobs status | scheduler heartbeat | job failed |
| Last successful deployment | git tag / Coolify | > 7 дней |

**10.1.2 Billing Events** (`/admin/ops/billing`)

- Последние 50 payment events (все типы)
- Failed payments (status = 'failed') за последние 24 часа
- Disputed/chargeback за всё время
- Revenue за текущий месяц по product_type
- Subscription distribution (free/pro/business count)

**10.1.3 Security Events** (`/admin/ops/security`)

- `platform_audit_log` WHERE category = 'security'
- Rate limit hits за 24 часа
- Failed auth attempts (auth.failed) за 24 часа
- Flagged users (risk_score > 60)
- Auto-blocked users за последние 7 дней
- Webhook signature failures за 24 часа

**10.1.4 Failed Jobs** (`/admin/ops/jobs`)

- Background jobs из `platform_audit_log` WHERE action LIKE 'job.%'
- Scheduler history: last run, status, duration
- Auto-emails pending/failed
- AI risk recalculation last run

### 10.2 Alerting (будущее — за рамками MVP)

| Условие | Канал | Приоритет |
|---|---|---|
| AI margin < 70% | Telegram → owner | 🔴 Критично |
| Auto-block > 5 users/hour | Telegram → owner | 🔴 Критично |
| Payment failure > 20% за час | Telegram → owner | 🔴 Критично |
| API 5xx rate > 5% | Telegram → developer | 🔴 Критично |
| Kill switch активирован | Telegram → all admins | 🔴 Критично |
| New chargeback | Email → owner | 🟡 Важно |
| Risk score > 60 (new user) | Admin panel badge | 🟡 Важно |

---

## 11. Data Model — итоговая сводка

### 11.1 Supabase таблицы (все по SEC-OPS)

| Таблица | Назначение | Из документа |
|---|---|---|
| `platform_audit_log` | Иммутабельный аудит всех событий | SEC-AUDIT-1 (этот) |
| `feature_flags` | Feature flags + kill switches | SEC-FLAGS-1 (этот) |
| `admin_roles` | Роли администраторов в БД | ADMIN-AI-3 |
| `payment_events` | Иммутабельный платёжный ledger | BILLING-LEDGER-1 (этот) |
| `subscription_history` | История смен плана | BILLING-LEDGER-1 (этот) |
| `ai_credit_accounts` | AI credit balance | AI-LIMITS-1 |
| `ai_usage_ledger` | AI операции | AI-LIMITS-1 |
| `ai_action_configs` | Action configs + kill switches | ADMIN-AI-4 |
| `ai_provider_configs` | Provider cost rates | ADMIN-AI-4 |
| `ai_provider_status` | Global AI kill switch | ADMIN-AI-5 |
| `ai_user_overrides` | Персональные overrides + risk | ADMIN-AI-3 |
| `subscriptions` | Текущий план (существует) | AI-ARCH-1 |
| `user_ai_usage` | Monthly counters (существует) | AI-ARCH-1 |
| `ai_call_logs` | Per-call logs (существует) | AI-ARCH-1 |
| `ai_credit_purchases` | Credit package purchases | AI-LIMITS-1 |
| `plan_entitlements` | Plan credit quotas | AI-LIMITS-1 |
| `ai_risk_thresholds` | Configurable risk thresholds | ADMIN-AI-5 |

### 11.2 Backend Services (новые файлы)

```
backend/src/services/
├── auditLog.service.ts          📋 SEC-AUDIT-1 — writeAudit, queryAuditLog
├── featureFlags.service.ts      📋 SEC-FLAGS-1 — isFeatureEnabled, setKillSwitch
├── riskScoring.service.ts       📋 SEC-RISK-1  — recalculateRiskScores, getRiskProfile
├── billingLedger.service.ts     📋 BILLING-LEDGER-1 — processPaymentWebhook, refundPayment
└── adminOps.service.ts          📋 ADMIN-OPS-1 — system health, ops dashboard
```

---

## 12. Фазы реализации

| Код | Задача | Тип | Приоритет | Зависимости |
|---|---|---|---|---|
| **SEC-OPS-1** | Этот документ — архитектура | architecture | P0 | — |
| **SEC-AUDIT-1** | `platform_audit_log` + `auditLog.service.ts` | implementation | P1 | SEC-OPS-1 |
| **SEC-FLAGS-1** | `feature_flags` + `featureFlags.service.ts` | implementation | P1 | SEC-OPS-1 |
| **AI-LIMITS-1** | AI ledger + credits backend | implementation | P1 | AI-ARCH-1 |
| **ADMIN-AI-2** | Read-only AI admin dashboard | implementation | P1 | AI-LIMITS-1 |
| **ADMIN-AI-3** | Credit adjustments + block | implementation | P1 | ADMIN-AI-2 |
| **SEC-RISK-1** | Risk scoring across all abuse types | implementation | P2 | SEC-AUDIT-1, AI-LIMITS-1 |
| **BILLING-LEDGER-1** | Payment ledger + webhook safety | implementation | P2 | SEC-AUDIT-1 |
| **ADMIN-AI-4** | Action/model config management | implementation | P2 | ADMIN-AI-3 |
| **ADMIN-AI-5** | Kill switches + abuse monitoring | implementation | P2 | SEC-RISK-1 |
| **BILLING-1** | Credit top-ups + YooKassa | implementation | P2 | BILLING-LEDGER-1 |
| **ADMIN-OPS-1** | Owner ops dashboard | implementation | P2 | SEC-AUDIT-1, BILLING-LEDGER-1 |

**Критический путь:**
```
SEC-AUDIT-1 → SEC-FLAGS-1 → SEC-RISK-1
AI-LIMITS-1 → ADMIN-AI-2 → ADMIN-AI-3 → ADMIN-AI-4 → ADMIN-AI-5
BILLING-LEDGER-1 → BILLING-1
                 → ADMIN-OPS-1
```

**Что делать сейчас (exact next task):**

**AI-LIMITS-1** — единственная задача которую можно начать немедленно. Она разблокирует:
- ADMIN-AI-2 (dashboard получает реальные данные из ledger)
- SEC-AUDIT-1 (можно начать параллельно — не зависит от AI-LIMITS-1)

**Рекомендуемый порядок первых 3 задач:**
1. `SEC-AUDIT-1` — создать `platform_audit_log` + `auditLog.service.ts` (2–3 часа, только Supabase + один файл)
2. `AI-LIMITS-1` — Supabase ledger + `ai-credits.service.ts`
3. `SEC-FLAGS-1` — `feature_flags` + `featureFlags.service.ts`

---

## 13. Риски и открытые вопросы

### 13.1 Риски

| Риск | Вероятность | Митигация |
|---|---|---|
| Audit log переполняется в Supabase (storage cost) | Средняя | TTL archive > 2 лет; не логировать verbose debug events |
| `writeAudit` блокирует основной поток при Supabase latency | Средняя | Fire-and-forget с fallback в winston |
| Feature flag кэш (30 сек) даёт window for abuse после kill switch | Низкая | Kill switch инвалидирует кэш немедленно; nonce в ответе |
| Risk score ложная блокировка легитимного пользователя | Средняя | Score 80 только для auto-block; admin уведомление → ручное решение |
| Referral graph cycle detection дорого для больших графов | Низкая | Depth limit = 3 уровня; BFS с TTL |
| Payment webhook replay через разные IP | Средняя | `external_id` UNIQUE + HMAC verify — достаточно |
| Log scrubber ломает structured logging | Низкая | Scrubber только для HTTP body, не для typed log fields |
| Secrets в переменных окружения leaked через /api/health | Средняя | Health endpoint возвращает только статус, не env values |
| Admin bypass через direct Supabase access | Низкая | Supabase RLS; SUPABASE_SERVICE_ROLE_KEY только у backend |
| Grace period позволяет злоупотреблять AI бесплатно | Низкая | AI credits = 0 после grace; paid_credits заморожены |

### 13.2 Открытые вопросы

1. **Нужен ли GDPR compliance (право на забвение) при иммутабельном audit log?** — Предложение: хранить userId как hash в audit log + маппинг; при удалении аккаунта удалять маппинг (audit log остаётся анонимизированным).
2. **Как обрабатывать billing disputes (chargeback)?** — Предложение: `payment_events.status = 'disputed'`; заморозить AI credits до решения; уведомить admin.
3. **Feature flags для A/B тестирования?** — Предложение: `rollout_pct` уже заложен; deterministic hash(userId + flagKey) — достаточно для MVP.
4. **Где хранить IP blocklist?** — Предложение: `ip_blocklist` таблица в Supabase; Cloudflare WAF как основной уровень.
5. **Нужен ли Sentry для error tracking?** — Предложение: да, ADMIN-OPS-1 phase. Фильтровать sensitive fields через beforeSend hook.
6. **Как тестировать audit log в staging?** — Предложение: отдельная Supabase таблица `platform_audit_log_staging`; env var `AUDIT_TABLE_SUFFIX`.

---

## Связанные документы

- [ai-usage-credits-architecture.md](ai-usage-credits-architecture.md) — AI credits, plans, ledger
- [ai-admin-control-center-architecture.md](ai-admin-control-center-architecture.md) — admin AI dashboard
- [architecture-decisions.md](architecture-decisions.md) — ADR log
- [backlog.md](../tasks-drafts/backlog.md) — BL-048..052
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — порядок выполнения
