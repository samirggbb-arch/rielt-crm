import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Backend contract hardening tests (BACKEND-CONTRACT-HARDENING-1 — audit R5)
//
// Backend has 3 active validation patterns (per
// `ai-workspace/architecture/comisio-backend-architecture.md` Section 6):
//
//   A. Route-level `validate(Schema)` middleware (auth, tasks)
//   B. Controller-level `validateXxxBody/Query()` (clients, deals, properties)
//   C. Controller-level `schema.safeParse()` helper (admin)
//
// All three are working и locked tests-ами на entity level. Этот блок не
// мигрирует existing code (broad refactor запрещён) — он фиксирует discipline
// для будущих endpoints:
//
//   - Каждый mutating route (POST/PUT/PATCH/DELETE) либо имеет validation
//     (через A/B/C) либо в documented exception list с reason
//   - Controllers НЕ доверяют userId/ownerId из request body или params
//   - Routes НЕ владеют бизнес-логикой (Prisma в routes запрещён)
//   - Только whitelisted controllers (`tasks`, `auth`) используют Prisma
//     напрямую (legitimate exceptions — задокументированы)
//   - Global error handler никогда не leak stack trace в client response
//   - CRM core entity schemas присутствуют в `validators/schemas.ts`
//
// PINNED DEFERRED (P3, fail-when-regressed):
//   - `PUT /api/settings/notifications` без schema validation (F1)
//   - `dealsController.updateShowing` inline-only single-field check (F2)
//   - F3 (`tasks.controller.ts` direct prisma.* calls) — **RESOLVED in
//     TASKS-SERVICE-EXTRACT-1 / BL-189**: tasks logic moved to
//     `services/tasks.service.ts`; controller is thin. The "PINNED F3"
//     test below is inverted to assert the new clean state.
//
// Source-scan based. Никакой DB / network / mocks.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkTs(full, out)
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full)
  }
  return out
}

// ── A. Mutating-route coverage ───────────────────────────────────────────────

// Documented exceptions: handlers/routes которые либо id-only mutations
// (DELETE/PATCH без body), либо stub endpoints, либо self-authenticated
// public webhooks с inline guards уже covered отдельными тестами.
//
// Каждая запись содержит: route file + method+path pattern + reason.
const MUTATION_EXCEPTIONS: Array<{ file: string; pattern: RegExp; reason: string }> = [
  // id-only mutations (no body) — нечего валидировать
  { file: 'clients.routes.ts', pattern: /router\.delete\(\s*['"]\/:id['"]/, reason: 'DELETE /:id — id only, нет body' },
  { file: 'deals.routes.ts', pattern: /router\.delete\(\s*['"]\/:id['"]/, reason: 'DELETE /:id — id only' },
  { file: 'deals.routes.ts', pattern: /router\.patch\(\s*['"]\/:id\/tasks\/:taskId\/complete['"]/, reason: 'PATCH complete-task — id only mutation' },
  { file: 'properties.routes.ts', pattern: /router\.delete\(\s*['"]\/:id['"]/, reason: 'DELETE /:id — id only' },
  { file: 'properties.routes.ts', pattern: /router\.delete\(\s*['"]\/:id\/photos\/:photoId['"]/, reason: 'DELETE photo — id only' },
  { file: 'properties.routes.ts', pattern: /router\.post\(\s*['"]\/import['"]/, reason: 'POST /import — stub endpoint (returns 202 + info, no body parsing)' },
  { file: 'settings.routes.ts', pattern: /router\.delete\(\s*['"]\/team\/:id['"]/, reason: 'DELETE team member — id only' },
  { file: 'settings.routes.ts', pattern: /router\.delete\(\s*['"]\/api-keys\/:id['"]/, reason: 'DELETE api key — id only' },
  // settings inline checks (covered by SETTINGS-CONTRACT-1):
  { file: 'settings.routes.ts', pattern: /router\.put\(\s*['"]\/profile['"]/, reason: 'PUT /profile — inline firstName validation в controller, covered by settings.contract.test.ts' },
  { file: 'settings.routes.ts', pattern: /router\.put\(\s*['"]\/modules['"]/, reason: 'PUT /modules — inline 8-key whitelist в controller, covered by settings.contract.test.ts' },
  { file: 'settings.routes.ts', pattern: /router\.patch\(\s*['"]\/team\/:id['"]/, reason: 'PATCH team role — inline role enum check, covered by settings.contract.test.ts' },
  { file: 'settings.routes.ts', pattern: /router\.post\(\s*['"]\/api-keys['"]/, reason: 'POST api-keys — name defaults to "Production" если missing/non-string, covered by settings.contract.test.ts' },
  // PINNED: settings notifications — F1 gap, не валидируется (см. test ниже)
  { file: 'settings.routes.ts', pattern: /router\.put\(\s*['"]\/notifications['"]/, reason: 'PUT /notifications — F1 PINNED DEFERRED (no schema; future SETTINGS-NOTIFICATIONS-SCHEMA-1)' },
  // auth flows (validate middleware применён к login/signup/forgot/reset/change-password; logout + telegram-miniapp special):
  { file: 'auth.routes.ts', pattern: /router\.post\(\s*['"]\/logout['"]/, reason: 'POST /logout — clears cookie, no body' },
  { file: 'auth.routes.ts', pattern: /router\.post\(\s*['"]\/telegram-miniapp['"]/, reason: 'POST /telegram-miniapp — initData verified through verifyTelegramInitData (covered by telegram-backend.contract.test.ts + telegramInitData.test.ts)' },
  { file: 'auth.routes.ts', pattern: /router\.post\(\s*['"]\/resend-verification['"]/, reason: 'POST /resend-verification — no body (server resends from req.userId via authMiddleware); rate-limited + per-user cooldown, covered by auth-email-verification.test.ts (AUTH-EMAIL-VERIFICATION-1)' },
  // telegram bot routes (self-auth via x-telegram-bot-secret + inline required-field checks):
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/link-token['"]/, reason: 'POST /link-token — no body needed (server generates token from req.userId)' },
  { file: 'telegram.routes.ts', pattern: /router\.delete\(\s*['"]\/connection['"]/, reason: 'DELETE /connection — no body' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/link['"]/, reason: 'POST /bot/link — self-auth + inline required-fields, covered by telegram-backend.contract.test.ts' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/leads['"]/, reason: 'POST /bot/leads — self-auth + inline checks' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/showings['"]/, reason: 'POST /bot/showings — self-auth + inline' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/tasks['"]/, reason: 'POST /bot/tasks — self-auth (hasBotAccess) + inline required-fields (chatId, title); rules-based, no provider, covered by telegram-text-to-task.contract.test.ts (TELEGRAM-TEXT-TO-TASK-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/notes['"]/, reason: 'POST /bot/notes — self-auth (hasBotAccess) + inline required-fields (chatId, entityType, entityId, noteText) + entityType allowlist; ownership-checked in service, rules-based no provider, covered by telegram-add-note.contract.test.ts (TELEGRAM-ADD-NOTE-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/clients\/update['"]/, reason: 'POST /bot/clients/update — self-auth (hasBotAccess) + inline required-fields (chatId, clientId, updates) + status allowlist; ownership-checked in service, safe structured fields only (phone/budget/status) + appended note, rules-based no provider, covered by telegram-update-client.contract.test.ts (TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/deals\/update['"]/, reason: 'POST /bot/deals/update — self-auth (hasBotAccess) + inline required-fields (chatId, dealId + one of budget/noteAppend/refuse); ownership-checked in service (fetchDeal filters by userId), safe whitelist only (budget column / appended note / validated rent reject), rules-based no provider, covered by telegram-deal-update.contract.test.ts (AI-DEAL-UPDATE-FLOW-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/drafts['"]/, reason: 'POST /bot/drafts — self-auth (hasBotAccess) + inline required-fields (chatId, draftId, intent, payload, expiresAt) + intent allowlist; durable draft persistence, chatId-scoped, no provider/ledger, covered by telegram-draft-persistence.contract.test.ts (TELEGRAM-DRAFT-PERSISTENCE-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/drafts\/:draftId\/confirm['"]/, reason: 'POST /bot/drafts/:draftId/confirm — self-auth (hasBotAccess) + inline chatId; atomic exactly-once pending→confirmed claim then dispatch to existing services, chatId-scoped ownership, no provider/ledger, covered by telegram-draft-persistence.contract.test.ts (TELEGRAM-DRAFT-PERSISTENCE-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/drafts\/:draftId\/cancel['"]/, reason: 'POST /bot/drafts/:draftId/cancel — self-auth (hasBotAccess) + inline chatId; pending→cancelled, chatId-scoped ownership, no provider/ledger, covered by telegram-draft-persistence.contract.test.ts (TELEGRAM-DRAFT-PERSISTENCE-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/drafts\/:draftId\/events['"]/, reason: 'POST /bot/drafts/:draftId/events — self-auth (hasBotAccess) + inline required-fields (chatId, eventType) + eventType allowlist; append-only audit, chatId-scoped, secret-safe, no provider/ledger, covered by telegram-draft-audit.contract.test.ts (TELEGRAM-DRAFT-AUDIT-FOUNDATION-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/inbox-events['"]/, reason: 'POST /bot/inbox-events — self-auth (hasBotAccess) + inline required-fields (chatId, eventType); userId resolved from chatId server-side (body userId ignored), text/error sanitized, append-only, no provider/ledger, covered by telegram-inbox-event-log.contract.test.ts (TELEGRAM-INBOX-EVENT-LOG-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/runtime-lease\/acquire['"]/, reason: 'POST /bot/runtime-lease/acquire — self-auth (hasBotAccess) + inline required-fields (leaseKey, environment, holderId); atomic race-safe lease, no secrets stored, no provider/ledger, covered by telegram-runtime-lease.contract.test.ts (TELEGRAM-RUNTIME-LEASE-LOCK-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/runtime-lease\/renew['"]/, reason: 'POST /bot/runtime-lease/renew — self-auth + inline required-fields (leaseKey, holderId); holder-scoped renew, covered by telegram-runtime-lease.contract.test.ts (TELEGRAM-RUNTIME-LEASE-LOCK-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/runtime-lease\/release['"]/, reason: 'POST /bot/runtime-lease/release — self-auth + inline required-fields (leaseKey, holderId); holder-scoped release, covered by telegram-runtime-lease.contract.test.ts (TELEGRAM-RUNTIME-LEASE-LOCK-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/outbox['"]/, reason: 'POST /bot/outbox — self-auth (hasBotAccess) + inline required-fields (chatId, messageType); durable outbound state, userId resolved server-side, secret-safe payload/textPreview, no provider/ledger, covered by telegram-outbox.contract.test.ts (TELEGRAM-OUTBOX-RETRY-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/outbox\/:id\/sending['"]/, reason: 'POST /bot/outbox/:id/sending — self-auth + inline chatId; status transition only, chatId-scoped, covered by telegram-outbox.contract.test.ts (TELEGRAM-OUTBOX-RETRY-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/outbox\/:id\/sent['"]/, reason: 'POST /bot/outbox/:id/sent — self-auth + inline chatId; status transition only, chatId-scoped, covered by telegram-outbox.contract.test.ts (TELEGRAM-OUTBOX-RETRY-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/outbox\/:id\/retry['"]/, reason: 'POST /bot/outbox/:id/retry — self-auth + inline chatId; bounded backoff retry-schedule, chatId-scoped, covered by telegram-outbox.contract.test.ts (TELEGRAM-OUTBOX-RETRY-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/outbox\/:id\/failed['"]/, reason: 'POST /bot/outbox/:id/failed — self-auth + inline chatId; terminal failure transition, chatId-scoped, covered by telegram-outbox.contract.test.ts (TELEGRAM-OUTBOX-RETRY-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/rent-action['"]/, reason: 'POST /bot/rent-action — self-auth + BOT_RENT_ACTIONS closed enum, covered by telegram-backend.contract.test.ts' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/rent-stage['"]/, reason: 'POST /bot/rent-stage — self-auth + inline stage="call" check' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/parse-lead['"]/, reason: 'POST /bot/parse-lead — self-auth + inline required-fields' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/classify-intent['"]/, reason: 'POST /bot/classify-intent — self-auth (hasBotAccess) + inline required-fields (chatId, text); draft-only AI intent classifier, NEVER writes to CRM, reuses lead_parsing billing (no new operationType/migration), covered by telegram-intent-classify.contract.test.ts (TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/enrich-lead['"]/, reason: 'POST /bot/enrich-lead — self-auth (hasBotAccess) + inline required-field (chatId); AI lead-draft enrichment, analysis ONLY (NEVER writes to CRM), reuses lead_parsing billing (no new operationType/migration), covered by telegram-enrich.contract.test.ts (AI-DRAFT-ENRICHMENT-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/assistant['"]/, reason: 'POST /bot/assistant — self-auth (hasBotAccess) + inline required-fields (chatId, kind); AI assistant answers, analysis ONLY (NEVER writes to CRM), reuses lead_parsing billing (no new operationType/migration), covered by telegram-assistant.contract.test.ts (TELEGRAM-AI-ASSISTANT-MVP-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/parsed-leads['"]/, reason: 'POST /bot/parsed-leads — self-auth + inline required-fields' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/parsed-properties['"]/, reason: 'POST /bot/parsed-properties — self-auth (hasBotAccess) + inline required-fields (chatId, draft); userId resolved server-side from chatId (body userId ignored), unbound chat → not_linked (no write), maps to canonical create-body + reuses validateCreatePropertyBody/createProperty (no schema/migration), covered by telegram-property.contract.test.ts (TELEGRAM-PROPERTY-CREATE-CONFIRM-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/parse-property['"]/, reason: 'POST /bot/parse-property — self-auth (hasBotAccess) + inline required-fields (chatId, rawText); AI parse of an unclear property message, analysis ONLY (NEVER writes to CRM), userId resolved server-side from chatId, reuses lead_parsing billing (no new operationType/migration), covered by telegram-property-parse.contract.test.ts (TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/bot\/transcribe-voice['"]/, reason: 'POST /bot/transcribe-voice — self-auth (hasBotAccess) + inline required-fields (chatId, audioBase64) + duration/size guards; preview-only voice transcription, NEVER writes to CRM, records usage in ai_usage_ledger (recordVoiceTranscriptionUsage), covered by telegram-voice-endpoint.test.ts (VOICE-AI-USAGE-LEDGER-1)' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/webhook['"]/, reason: 'POST /webhook — self-auth via x-telegram-bot-api-secret-token, body is Telegram update spec (no Zod schema), covered by telegram-backend.contract.test.ts' },
  { file: 'telegram.routes.ts', pattern: /router\.post\(\s*['"]\/webhook\/test['"]/, reason: 'POST /webhook/test — dev-only echo endpoint, NODE_ENV !== "production" guard' },
  // avito routes (auth + inline checks + webhook secret):
  { file: 'avito.routes.ts', pattern: /router\.delete\(\s*['"]\/account['"]/, reason: 'DELETE /account — no body' },
  { file: 'avito.routes.ts', pattern: /router\.post\(\s*['"]\/import-items['"]/, reason: 'POST /import-items — no body (server fetches from Avito API)' },
  { file: 'avito.routes.ts', pattern: /router\.post\(\s*['"]\/properties\/:propertyId\/publish['"]/, reason: 'POST publish — no body needed' },
  { file: 'avito.routes.ts', pattern: /router\.post\(\s*['"]\/properties\/:propertyId\/sync-price['"]/, reason: 'POST sync-price — no body needed' },
  { file: 'avito.routes.ts', pattern: /router\.post\(\s*['"]\/incoming-message['"]/, reason: 'POST /incoming-message — webhook self-auth via x-avito-secret + inline required-fields, covered by avito.contract.test.ts' },
  // admin DELETE/unblock-ai routes (no body):
  { file: 'admin.routes.ts', pattern: /router\.delete\(\s*['"]\/access\/:id['"]/, reason: 'DELETE access — id only' },
  { file: 'admin.routes.ts', pattern: /router\.delete\(\s*['"]\/users\/:id\/plan['"]/, reason: 'DELETE plan — id only' },
  { file: 'admin.routes.ts', pattern: /router\.post\(\s*['"]\/users\/:id\/unblock-ai['"]/, reason: 'POST unblock-ai — no body (toggle action)' },
  // deals showing update — F2 PINNED inline-only check (covered by separate test):
  { file: 'deals.routes.ts', pattern: /router\.patch\(\s*['"]\/:id\/showings\/:showingId['"]/, reason: 'PATCH showing result — F2 PINNED DEFERRED (inline-only single-field check; future DEALS-SHOWING-SCHEMA-1)' },
  // tasks DELETE — id only (CRM core):
  { file: 'tasks.routes.ts', pattern: /router\.delete\(\s*['"]\/:id['"]/, reason: 'DELETE task — id only (ownership check via tasks.service.deleteTask findFirst, BL-189)' },
  // AI job API (BL-198d) — ai.routes.ts maps (by entity name) to ai.controller.ts
  // (balance only); the /jobs mutations are validated in the separate
  // ai-jobs.controller.ts, which the entity→controller mapper does not auto-detect:
  { file: 'ai.routes.ts', pattern: /router\.post\(\s*['"]\/jobs['"]/, reason: 'POST /jobs — validated via validateCreateAiJobBody in ai-jobs.controller.ts (BL-198d), gated by requireAiRuntimeEnabled; covered by ai-jobs.validator.test.ts + ai-jobs.contract.test.ts' },
  { file: 'ai.routes.ts', pattern: /router\.delete\(\s*['"]\/jobs\/:id['"]/, reason: 'DELETE /jobs/:id — id-only cancel request, no body; ownership enforced in adapter, gated by requireAiRuntimeEnabled (BL-198d)' },
]

const ROUTE_FILES = walkTs(path.join(BACKEND_ROOT, 'src/routes'))

test('mutating-route coverage: каждая POST/PUT/PATCH/DELETE route либо validation pattern (A/B/C) либо documented exception', () => {
  // Каждый route file имеет соответствующий controller file. Validation
  // pattern может быть в любом из трёх мест:
  //   A. Route-level `validate(Schema)` middleware в route file (auth, tasks)
  //   B. Controller-level `validateXxxBody/Query()` calls (clients, deals, properties)
  //   C. Controller-level `safeParse(...)` / `parseBody(...)` (admin)
  // Для конкретного handler-а мы не делаем точечный mapping — вместо этого
  // проверяем что либо (a) inline в route, либо (b/c) handler-controller
  // содержит >=1 validation call (т.е. сам entity layer не unvalidated целиком).
  // Routes без body (id-only mutations, stubs, public webhooks с inline
  // required-fields) — в documented exception list с rationale.
  const offenders: string[] = []
  for (const filePath of ROUTE_FILES) {
    const filename = path.basename(filePath)
    const entity = filename.replace('.routes.ts', '')
    const src = fs.readFileSync(filePath, 'utf8')
    const controllerPath = path.join(BACKEND_ROOT, 'src/controllers', `${entity}.controller.ts`)
    const controllerSrc = fs.existsSync(controllerPath) ? fs.readFileSync(controllerPath, 'utf8') : ''
    // Pattern C: controller имеет safeParse OR parseBody helper использование
    const controllerUsesPatternC = /\.safeParse\(/.test(controllerSrc) || /parseBody\s*\(/.test(controllerSrc)
    // Pattern B: controller имеет validateXxxBody/Query/etc. calls (helper из entity validator)
    const controllerUsesPatternB = /validate[A-Z]\w*\(\s*req\./.test(controllerSrc)

    const routeRe = /router\.(post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"][^)]*\)/g
    const matches = [...src.matchAll(routeRe)]
    for (const match of matches) {
      const wholeMatch = match[0]
      // Pattern A: route-level validate() middleware inline
      const hasValidateMiddleware = /,\s*validate\(/.test(wholeMatch)
      // Exception list?
      const exception = MUTATION_EXCEPTIONS.find((ex) => ex.file === filename && ex.pattern.test(wholeMatch))
      // Pass if: A inline OR (B/C present in controller AND route not in exception list — but
      // still pattern B/C means entity-wide validation exists). Routes that don't fit
      // А/B/C должны быть exception (id-only / no-body / inline guard / webhook).
      const validated = hasValidateMiddleware || controllerUsesPatternB || controllerUsesPatternC
      if (!validated && !exception) {
        offenders.push(`${filename}: ${wholeMatch.slice(0, 120)}`)
      }
    }
  }
  assert.equal(
    offenders.length,
    0,
    `Mutating routes без validation pattern и без documented exception:\n${offenders.join('\n')}\n\n` +
      'Pass criteria: route inline validate() (A), OR controller имеет validateXxx/safeParse calls (B/C), OR exception в MUTATION_EXCEPTIONS list с rationale.',
  )
})

test('mutating-route exception list: все documented exceptions имеют reason field', () => {
  for (const ex of MUTATION_EXCEPTIONS) {
    assert.ok(ex.reason && ex.reason.length > 10, `Exception ${ex.file}/${ex.pattern} должна иметь рационально-длинный reason`)
  }
  // Sanity: exception list не пустая
  assert.ok(MUTATION_EXCEPTIONS.length >= 20, `MUTATION_EXCEPTIONS должна содержать ≥20 записей; найдено ${MUTATION_EXCEPTIONS.length}`)
})

test('mutating-route catalog: общий счёт POST/PUT/PATCH/DELETE в route files ≥ 50 (sanity check)', () => {
  // Защита от случайного удаления routes: общий count должен оставаться
  // в expected range. При значительном изменении (например, новый route group)
  // — обнови ожидание.
  let total = 0
  for (const filePath of ROUTE_FILES) {
    const src = fs.readFileSync(filePath, 'utf8')
    const matches = src.match(/router\.(post|put|patch|delete)\s*\(/g) ?? []
    total += matches.length
  }
  assert.ok(total >= 50, `Backend должен иметь ≥50 mutating routes (sanity); найдено ${total}`)
})

// ── B. Anti-pattern guards ───────────────────────────────────────────────────

test('controllers НЕ trust req.body.userId / req.body.user_id / req.body.ownerId / req.params.userId', () => {
  // Owner identity всегда должен браться из req.userId (set by authMiddleware
  // через verifyToken), либо derived server-side (например, через
  // findSettingsByChatId для telegram bot routes).
  const offenders: string[] = []
  const controllerFiles = walkTs(path.join(BACKEND_ROOT, 'src/controllers'))
  for (const filePath of controllerFiles) {
    const src = fs.readFileSync(filePath, 'utf8')
    const trustPatterns = [
      /req\.body\??\.userId\b/g,
      /req\.body\??\.user_id\b/g,
      /req\.body\??\.ownerId\b/g,
      /req\.body\??\.owner_id\b/g,
      /req\.params\??\.userId\b/g,
      /req\.params\??\.user_id\b/g,
    ]
    for (const re of trustPatterns) {
      const matches = src.match(re) ?? []
      if (matches.length) {
        offenders.push(`${path.relative(BACKEND_ROOT, filePath)}: ${matches.join(', ')}`)
      }
    }
  }
  assert.equal(
    offenders.length,
    0,
    `Controllers никогда не должны брать userId/ownerId из body или params — только req.userId из authMiddleware:\n${offenders.join('\n')}`,
  )
})

test('global error handler: НЕ возвращает err.stack в client response (стек только в logger)', () => {
  // GLOBAL-ERROR-MIDDLEWARE-1 / BL-192 moved the inline `app.use((err: Error, ...))`
  // catch-all from app.ts into the named middleware
  // `backend/src/middleware/error.middleware.ts`. The semantic invariant
  // ("must not leak stack into response") is unchanged — just scan the new
  // file instead of app.ts.
  const handler = readBackend('src/middleware/error.middleware.ts')
  // logger.error may include err.stack (server-side log, OK)
  assert.ok(/logger\.error\(/.test(handler), 'errorMiddleware должен logger.error для server-side audit')
  // res.json / res.send / res.status.json / respondError(…) НЕ должен содержать stack или err.*
  const responseCalls = [...handler.matchAll(/(?:res\.(?:status\(\s*\d+\s*\)\.)?(?:json|send)|respondError|respondValidationError)\(([^)]*)\)/g)]
  for (const call of responseCalls) {
    const body = call[1]
    assert.ok(
      !/\bstack\b/.test(body),
      `Global error response не должен содержать stack: ${body.slice(0, 200)}`,
    )
    assert.ok(
      !/err\.(message|name|stack)/.test(body),
      `Global error response не должен содержать err.* (используй generic message): ${body.slice(0, 200)}`,
    )
  }
  // Положительная: должен returns generic 500 message
  assert.ok(
    /['"]Внутренняя ошибка сервера['"]/.test(handler),
    'Global error middleware должен возвращать generic "Внутренняя ошибка сервера" client-у',
  )
})

test('routes/* НЕ импортируют prisma напрямую (бизнес-логика не в route файлах)', () => {
  const offenders: string[] = []
  for (const filePath of ROUTE_FILES) {
    const src = fs.readFileSync(filePath, 'utf8')
    if (/import\s+(?:\w+|\{[^}]*\})\s+from\s+['"][^'"]*prisma/.test(src) || /from\s+['"]\.\.\/utils\/prisma['"]/.test(src)) {
      offenders.push(path.relative(BACKEND_ROOT, filePath))
    }
  }
  assert.equal(
    offenders.length,
    0,
    `Route files не должны импортировать prisma напрямую (бизнес-логика → services):\n${offenders.join('\n')}`,
  )
})

test('controllers/* импортируют prisma напрямую ТОЛЬКО в whitelisted exception files (auth)', () => {
  // tasks.controller был в allowlist до BL-189 — теперь логика мигрирована
  // в `services/tasks.service.ts` и tasks.controller больше не импортирует
  // prisma. auth.controller остаётся allowlisted (telegramMiniAppAuth
  // lookup `prisma.userSettings.findFirst` — legitimate auth-flow access).
  // Другие controllers должны делегировать в services.
  const ALLOWED_DIRECT_PRISMA = new Set(['auth.controller.ts'])
  const offenders: string[] = []
  const controllerFiles = walkTs(path.join(BACKEND_ROOT, 'src/controllers'))
  for (const filePath of controllerFiles) {
    const filename = path.basename(filePath)
    const src = fs.readFileSync(filePath, 'utf8')
    const hasPrismaImport = /import\s+(?:\w+|\{[^}]*\})\s+from\s+['"][^'"]*\/prisma['"]/.test(src) || /from\s+['"]\.\.\/utils\/prisma['"]/.test(src)
    if (hasPrismaImport && !ALLOWED_DIRECT_PRISMA.has(filename)) {
      offenders.push(`${filename}: imports prisma напрямую (не whitelisted)`)
    }
  }
  assert.equal(
    offenders.length,
    0,
    `Только whitelisted controllers (${[...ALLOWED_DIRECT_PRISMA].join(', ')}) могут импортировать prisma напрямую. Найдены новые offenders:\n${offenders.join('\n')}`,
  )
})

// ── C. Schema completeness ───────────────────────────────────────────────────

test('validators/schemas.ts: содержит CRM core schemas (auth + tasks)', () => {
  const src = readBackend('src/validators/schemas.ts')
  const expectedSchemas = [
    'LoginSchema',
    'RegisterSchema',
    'ForgotPasswordSchema',
    'ResetPasswordSchema',
    'ChangePasswordSchema',
    'CreateTaskSchema',
    'UpdateTaskSchema',
    'CreateClientSchema',
    'UpdateClientSchema',
    'CreateDealSchema',
    'UpdateDealSchema',
    'CreatePropertySchema',
    'UpdatePropertySchema',
  ]
  for (const schemaName of expectedSchemas) {
    // Schema может быть defined как `z.object(...)`, либо derived через
    // `OtherSchema.partial()` / `.refine(...)`. Просто проверяем наличие export.
    assert.ok(
      new RegExp(`export\\s+const\\s+${schemaName}\\s*=`).test(src),
      `schemas.ts должен экспортировать ${schemaName} (Zod schema для CRM core entity)`,
    )
  }
  // validate() helper тоже должен быть exported
  assert.ok(
    /export\s+function\s+validate\s*\(/.test(src),
    'schemas.ts должен экспортировать validate() helper для route-level middleware',
  )
})

test('entity validators (clients/deals/properties/admin) импортированы хотя бы одним controller', () => {
  const validatorFiles = ['clients.validator.ts', 'deals.validator.ts', 'properties.validator.ts', 'admin.validator.ts']
  for (const validator of validatorFiles) {
    const entity = validator.replace('.validator.ts', '')
    const controllerSrc = readBackend(`src/controllers/${entity}.controller.ts`)
    assert.ok(
      new RegExp(`from\\s+['"]\\.\\./validators/${entity}\\.validator['"]`).test(controllerSrc),
      `${entity}.controller.ts должен импортировать validator из validators/${validator}`,
    )
  }
})

// ── D. PINNED deferred (fail-when-regressed) ────────────────────────────────

test('PINNED — F1: settings PUT /notifications всё ещё без schema validation (future SETTINGS-NOTIFICATIONS-SCHEMA-1)', () => {
  // Acceptance: гарантирует что текущий gap не исчез незаметно partial-fix.
  // После SETTINGS-NOTIFICATIONS-SCHEMA-1: обнови этот тест.
  const ctrl = readBackend('src/controllers/settings.controller.ts')
  const fn = ctrl.match(/export\s+async\s+function\s+updateNotifications[\s\S]*?\n\}/)
  assert.ok(fn, 'updateNotifications controller должен существовать')
  const fnSrc = fn![0]
  // PINNED: payload передаётся напрямую в service без validation
  assert.ok(
    /settingsService\.updateNotifications\(\s*req\.userId!\s*,\s*req\.body\s*\)/.test(fnSrc),
    'PINNED F1: updateNotifications всё ещё передаёт req.body напрямую без Zod schema (deferred). После fix — обнови тест.',
  )
})

test('PINNED — F2: dealsController.updateShowing всё ещё inline-only single-field check (future DEALS-SHOWING-SCHEMA-1)', () => {
  const ctrl = readBackend('src/controllers/deals.controller.ts')
  const fn = ctrl.match(/export\s+async\s+function\s+updateShowing[\s\S]*?\n\}/)
  assert.ok(fn, 'updateShowing controller должен существовать')
  const fnSrc = fn![0]
  // PINNED: только inline check для result field; нет import validator
  assert.ok(
    /const\s*\{\s*result\s*\}\s*=\s*req\.body/.test(fnSrc),
    'PINNED F2: updateShowing использует inline destructure { result } = req.body (deferred full-shape Zod schema). После fix — обнови тест.',
  )
  // Validator для updateShowing не существует
  const dealsValidator = readBackend('src/validators/deals.validator.ts')
  assert.ok(
    !/validateUpdateShowingBody|UpdateShowingSchema/.test(dealsValidator),
    'PINNED F2: deals.validator.ts ПОКА не имеет validateUpdateShowingBody. После fix — обнови тест.',
  )
})

test('RESOLVED — F3: tasks.controller.ts больше НЕ содержит direct prisma.* calls (TASKS-SERVICE-EXTRACT-1 / BL-189)', () => {
  // Previously pinned as known tech debt (F3). After BL-189 tasks logic
  // moved to `services/tasks.service.ts` и контроллер стал thin.
  // Этот тест теперь pin-ит обратное: controller must be clean.
  // Если кто-то снова добавит прямой prisma в tasks.controller — тест
  // упадёт и заставит делегировать в service вместо.
  const src = readBackend('src/controllers/tasks.controller.ts')
  const prismaCalls = src.match(/prisma\.\w+\.(findFirst|findMany|create|update|delete)\s*\(/g) ?? []
  assert.equal(
    prismaCalls.length,
    0,
    `RESOLVED F3: tasks.controller.ts должен иметь 0 direct prisma.* calls после BL-189 (extracted в tasks.service). Найдено ${prismaCalls.length}: ${prismaCalls.slice(0, 5).join(', ')}. Если нужен прямой prisma — добавь функцию в tasks.service вместо.`,
  )
  // Дополнительно: import тоже должен быть убран.
  assert.ok(
    !/from\s+['"]\.\.\/utils\/prisma['"]/.test(src),
    'RESOLVED F3: tasks.controller.ts больше не должен импортировать prisma из utils/prisma',
  )
})

test('PINNED — canonical pattern doc reference: backend-architecture.md содержит правило про validate() preference для новых endpoints', () => {
  const handbook = fs.readFileSync(
    path.join(BACKEND_ROOT, '..', 'ai-workspace', 'architecture', 'comisio-backend-architecture.md'),
    'utf8',
  )
  // Защищает что architecture rules не удалят правило "prefer route-level validate()"
  assert.ok(
    /preferred|preferred rule|для нового entity/i.test(handbook),
    'backend-architecture.md должен содержать canonical validation rule (Section 6) для новых endpoints',
  )
  assert.ok(
    /validate\(\)\s+middleware|route-level/i.test(handbook),
    'backend-architecture.md должен упоминать route-level validate() middleware preference',
  )
})
