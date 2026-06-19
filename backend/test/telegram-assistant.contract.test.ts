import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

import { validateAssistantResponse, buildAssistantUserPrompt, ASSISTANT_KINDS } from '../src/services/telegram-assistant.service'

// TELEGRAM-AI-ASSISTANT-MVP-1 — backend assistant route: strict server-side validation, compact
// prompt, bot-secret guarded route, ledger via the EXISTING lead_parsing operationType (no new
// operationType / no migration), analysis only (no CRM write).

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

test('validateAssistantResponse coerces shape; safe empty defaults; null on non-JSON', () => {
  const a = validateAssistantResponse(JSON.stringify({
    title: 'Сегодня', summary: 'Сводка', priorities: ['Позвонить Алине', 2], risks: ['Руслан давно без контакта'],
    suggestedMessages: { soft: 'Здравствуйте', sales: 'Давайте сравним', short: 'Когда удобно?' },
    nextActions: ['написать'], recommendation: 'Начните с просроченных',
  }))
  assert.ok(a)
  assert.deepEqual(a!.priorities, ['Позвонить Алине']) // non-strings dropped
  assert.equal(a!.suggestedMessages.short, 'Когда удобно?')

  const empty = validateAssistantResponse(JSON.stringify({ title: 'x' }))
  assert.ok(empty && Array.isArray(empty.priorities) && empty.priorities.length === 0)
  assert.deepEqual(empty!.suggestedMessages, { soft: '', sales: '', short: '' }) // safe defaults

  assert.equal(validateAssistantResponse('not json'), null) // → aiUsed=false (no charge)
})

test('prompt is compact + does not leak: bounded context, all 4 kinds supported', () => {
  for (const kind of ASSISTANT_KINDS) {
    const p = buildAssistantUserPrompt(kind, { question: 'q', today: { overdueTasks: [] }, objectionText: 'дорого' })
    assert.ok(p.includes(`Тип запроса: ${kind}`))
    assert.ok(p.length < 5000, 'prompt bounded for cost')
  }
})

// ── source-scan contracts: route / controller / service safety ──────────────────────────
test('route: bot-secret-guarded POST /bot/assistant registered', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  assert.ok(/router\.post\('\/bot\/assistant',\s*telegramController\.botAssistant\)/.test(routes), 'assistant route present')
})

test('controller: botAssistant guarded, requires chatId+kind, degrades safely, no CRM write', () => {
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  const block = ctrl.match(/export async function botAssistant\([\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'handler present')
  assert.ok(/hasBotAccess\(req\)/.test(block), 'bot-secret guard')
  assert.ok(/chatId and kind are required/.test(block), 'requires chatId + kind')
  assert.ok(/ok: false[\s\S]*?answer: null/.test(block), 'degrades to an honest failure (no fake answer)')
})

test('service: assistant wrapper validates kind, charges ONLY on aiUsed via lead_parsing; analysis only', () => {
  const svc = readBack('src/services/telegram.service.ts')
  const block = svc.match(/export async function assistantFromTelegram[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'assistantFromTelegram present')
  assert.ok(/findSettingsByChatId\(chatId\)/.test(block), 'resolves chatId→userId server-side')
  assert.ok(/checkAiBalance\(settings\.userId, 'lead_parsing'\)/.test(block), 'balance-gated on lead_parsing')
  assert.ok(/if \(!result\.aiUsed[\s\S]*?return \{ ok: false[\s\S]*?\}/.test(block), 'no charge when the provider did not run')
  assert.ok(/spendAiCredits\(settings\.userId, 'lead_parsing'/.test(block), 'charges via existing lead_parsing operationType')
  assert.ok(!/\.(create|update|delete|upsert)\(/.test(block), 'no CRM write')
})

test('assistant service uses the EXISTING transport + no new operationType / no voice', () => {
  const asst = readBack('src/services/telegram-assistant.service.ts')
  assert.ok(/requestClaudeJson\(/.test(asst), 'reuses the existing EU-gateway transport')
  assert.ok(/actionType: 'lead_parsing'/.test(asst), 'reuses lead_parsing (no new operationType)')
  assert.ok(!/openai|whisper/i.test(asst), 'no OpenAI/voice transport')
})

test('no migration / schema change shipped with the assistant', () => {
  const schema = readBack('prisma/schema.prisma')
  assert.ok(!/telegram_ai_assistant/.test(schema), 'no new enum/value added to schema for the assistant')
})

// DEBUG-AI-ENRICHMENT-UNAVAILABLE-STAGING-1 — the assistant JSON also exceeds the 300-token default.
test('fix: assistant requests a larger output budget than the lead_parse default (300)', () => {
  const svc = readBack('src/services/telegram-assistant.service.ts')
  const m = svc.match(/requestClaudeJson\(\{[\s\S]*?maxTokens:\s*(\d+)/)
  assert.ok(m && Number(m[1]) >= 700, `assistant maxTokens (${m && m[1]}) comfortably exceeds 300`)
})
