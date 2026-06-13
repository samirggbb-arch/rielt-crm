import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — contract tests for the backend AI intent
// classifier behind the bot's draft-only fallback.
//
// Two layers, matching this repo's conventions:
//   1. PURE unit tests of validateIntentResponse (server-side re-validation — the raw
//      model JSON is never trusted).
//   2. Source-scan contract tests (no test DB / no Prisma mock / no network) locking
//      the auth gate, the 3-state coin policy (reused `lead_parsing` operationType — NO
//      new operationType / NO migration), and the never-write invariant.
// ─────────────────────────────────────────────────────────────────────────────

import {
  validateIntentResponse,
  classifyTelegramIntent,
  UNKNOWN_CLASSIFICATION,
  SUPPORTED_INTENTS,
} from '../src/services/telegram-intent.service'

const BACKEND_ROOT = path.join(__dirname, '..')
const REPO_ROOT = path.join(BACKEND_ROOT, '..')
const readSrc = (rel: string) => fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, 'telegram-bot', rel), 'utf8')

function validJson(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    intent: 'create_lead',
    confidence: 0.9,
    language: 'ru',
    entities: { clientName: 'Артур', phone: '+79991112233', budget: 70000, rooms: 2, dealType: 'rent' },
    missingFields: [],
    summary: 'Лид аренда',
    safety: { shouldCreateDraft: true, requiresConfirmation: true },
    ...overrides,
  })
}

// ── 1. validateIntentResponse (pure) ────────────────────────────────────────────

test('validateIntentResponse: accepts strict valid JSON (happy path)', () => {
  const r = validateIntentResponse(validJson())
  assert.ok(r)
  assert.equal(r!.intent, 'create_lead')
  assert.equal(r!.confidence, 0.9)
  assert.equal(r!.entities.clientName, 'Артур')
  assert.equal(r!.entities.phone, '+79991112233')
  assert.equal(r!.safety.requiresConfirmation, true)
})

test('validateIntentResponse: tolerates a ```json fenced code block', () => {
  const r = validateIntentResponse('```json\n' + validJson() + '\n```')
  assert.ok(r)
  assert.equal(r!.intent, 'create_lead')
})

test('validateIntentResponse: malformed JSON → null (caller will not charge)', () => {
  assert.equal(validateIntentResponse('not json at all'), null)
  assert.equal(validateIntentResponse('{ "intent": '), null)
  assert.equal(validateIntentResponse('[]'), null)
})

test('validateIntentResponse: unknown intent value is coerced to "unknown"', () => {
  const r = validateIntentResponse(validJson({ intent: 'delete_all' }))
  assert.equal(r!.intent, 'unknown')
})

test('validateIntentResponse: ALWAYS forces safety.requiresConfirmation = true', () => {
  const r = validateIntentResponse(validJson({ safety: { shouldCreateDraft: true, requiresConfirmation: false } }))
  assert.equal(r!.safety.requiresConfirmation, true)
  const r2 = validateIntentResponse(validJson({ safety: { shouldCreateDraft: true } }))
  assert.equal(r2!.safety.requiresConfirmation, true)
})

test('validateIntentResponse: clamps confidence into [0,1] and sanitizes entity types', () => {
  const r = validateIntentResponse(validJson({ confidence: 5, entities: { clientName: 'A', phone: 12345, budget: 'lots' } }))
  assert.equal(r!.confidence, 1)
  assert.equal(r!.entities.clientName, 'A')
  assert.equal(r!.entities.phone, undefined) // non-string dropped
  assert.equal(r!.entities.budget, undefined) // non-number dropped
})

test('UNKNOWN_CLASSIFICATION is a safe, draft-blocking default', () => {
  assert.equal(UNKNOWN_CLASSIFICATION.intent, 'unknown')
  assert.equal(UNKNOWN_CLASSIFICATION.safety.shouldCreateDraft, false)
  assert.equal(UNKNOWN_CLASSIFICATION.safety.requiresConfirmation, true)
})

test('classifyTelegramIntent returns aiUsed=false (no charge) when no provider is configured', async () => {
  const prevUrl = process.env.AI_GATEWAY_URL
  const prevKey = process.env.ANTHROPIC_API_KEY
  delete process.env.AI_GATEWAY_URL
  delete process.env.ANTHROPIC_API_KEY
  try {
    const r = await classifyTelegramIntent('user-1', 'Артур хочет снять 2к, +79991112233')
    assert.equal(r.aiUsed, false)
    assert.equal(r.parsed.intent, 'unknown')
  } finally {
    if (prevUrl !== undefined) process.env.AI_GATEWAY_URL = prevUrl
    if (prevKey !== undefined) process.env.ANTHROPIC_API_KEY = prevKey
  }
})

test('SUPPORTED_INTENTS matches the bot module schema', () => {
  const botSrc = readBot('src/aiIntentFallback.js')
  for (const intent of SUPPORTED_INTENTS) {
    assert.ok(botSrc.includes(`'${intent}'`), `bot module must know intent ${intent}`)
  }
})

// ── 2. source-scan contract ──────────────────────────────────────────────────────

test('route POST /bot/classify-intent is wired', () => {
  const routes = readSrc('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\(\s*['"]\/bot\/classify-intent['"],\s*telegramController\.botClassifyIntent\)/.test(routes))
})

test('botClassifyIntent is bot-secret guarded (hasBotAccess first) + validates body', () => {
  const ctrl = readSrc('src/controllers/telegram.controller.ts')
  const fn = ctrl.slice(ctrl.indexOf('export async function botClassifyIntent'))
  const body = fn.slice(0, fn.indexOf('\nexport async function ', 1))
  assert.ok(/if \(!hasBotAccess\(req\)\) return botUnauthorized\(res\)/.test(body), 'must guard with hasBotAccess first')
  assert.ok(/chatId and text are required/.test(body), 'must validate chatId+text')
  assert.ok(/classifyIntentFromTelegram/.test(body), 'delegates to the service')
})

test('classifyIntentFromTelegram checks balance BEFORE the provider and reuses lead_parsing', () => {
  const svc = readSrc('src/services/telegram.service.ts')
  const fn = svc.slice(svc.indexOf('export async function classifyIntentFromTelegram'))
  const body = fn.slice(0, fn.indexOf('\nexport async function ', 1))
  const balanceIdx = body.indexOf('checkAiBalance')
  const classifyIdx = body.indexOf('classifyTelegramIntent')
  assert.ok(balanceIdx > 0 && classifyIdx > 0 && balanceIdx < classifyIdx, 'balance check precedes the provider call')
  assert.ok(/checkAiBalance\(settings\.userId, 'lead_parsing'\)/.test(body), 'reuses the lead_parsing operationType')
  assert.ok(/aiSkipped:\s*true\b/.test(body), 'returns aiSkipped on insufficient credits')
})

test('classifyIntentFromTelegram spends a coin ONLY when aiUsed (3-state coin policy)', () => {
  const svc = readSrc('src/services/telegram.service.ts')
  const fn = svc.slice(svc.indexOf('export async function classifyIntentFromTelegram'))
  const body = fn.slice(0, fn.indexOf('\nexport async function ', 1))
  assert.ok(/if \(result\.aiUsed\) \{[\s\S]*?spendAiCredits\(settings\.userId, 'lead_parsing'/.test(body), 'spend guarded by if (result.aiUsed)')
  assert.ok(/relatedEntityType:\s*'telegram_intent_classification'/.test(body), 'ledger row tagged with the feature (no new operationType)')
})

test('classifier uses the existing EU-gateway transport + feature label; no new env', () => {
  const svc = readSrc('src/services/telegram-intent.service.ts')
  assert.ok(/requestClaudeJson\(/.test(svc), 'reuses requestClaudeJson (EU-gateway/HMAC transport)')
  assert.ok(/feature:\s*'telegram_intent_classification'/.test(svc), 'marks the feature label')
  assert.ok(/actionType:\s*'lead_parsing'/.test(svc), 'routes/charges via lead_parsing')
  assert.ok(!/process\.env\.[A-Z_]*INTENT/.test(svc), 'introduces no new intent-specific env var')
})

test('NO new Prisma operationType enum / migration was introduced for intent classification', () => {
  // No migration directory should mention intent classification.
  const migDir = path.join(BACKEND_ROOT, 'prisma', 'migrations')
  const hits: string[] = []
  if (fs.existsSync(migDir)) {
    for (const d of fs.readdirSync(migDir)) {
      const f = path.join(migDir, d, 'migration.sql')
      if (fs.existsSync(f) && /intent_classification/i.test(fs.readFileSync(f, 'utf8'))) hits.push(d)
    }
  }
  assert.equal(hits.length, 0, `no migration may add an intent_classification type (found: ${hits.join(', ')})`)
})

test('the classify route NEVER writes to the CRM (draft/clarification only)', () => {
  const svc = readSrc('src/services/telegram-intent.service.ts')
  assert.ok(!/prisma\.\w+\.(create|update|delete|upsert)/.test(svc), 'classifier service must not touch prisma writes')
})
