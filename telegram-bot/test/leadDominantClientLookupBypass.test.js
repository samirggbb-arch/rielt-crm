'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// LEAD-DOMINANT-CLIENT-LOOKUP-BYPASS-1 — a lead-dominant free-text message must not be hijacked
// by the generic client lookup/search handlers (note/showing/deal_update/update_client), which
// would otherwise use the raw message as a client search query ("Не нашёл клиента «…»"). It must
// route to lead intake / AI lead_parse instead. Explicit lookup/update commands still work.

const { runTextPipeline } = require('../src/textRouter')
const { isLeadDominant } = require('../src/textToTask')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

// Mirror of the explicit lookup/update command guard wired in bot.js (kept in sync by the
// source-scan test below, which asserts the same literal exists in bot.js).
const EXPLICIT_CLIENT_CMD_RE =
  /(?<![\p{L}])(?:найд\p{L}*|покаж\p{L}*|показать|откр\p{L}*|что\s+по(?![\p{L}])|обнов\p{L}*|измен\p{L}*|поменя\p{L}*)(?![\p{L}])/iu
const shouldBypass = (t) => isLeadDominant(t) && !EXPLICIT_CLIENT_CMD_RE.test(t)

const OBSERVED =
  'Мне переслали очень кривое сообщение от клиента: "алин вроде хочет взять что-то для жизни не студию, ' +
  'чтобы рядом были нормальные школы и метро, деньги где-то восемь плюс-минус, номер 79991234567, ' +
  'говорит лучше центр или около, но точно не окраина". Добавь её как потенциального покупателя и потом напомни связаться.'
const CASE_3_LEAD =
  'Разбери как лида: девушка Алина, телефон 79991234567, пишет сумбурно — хочет не однушку и не студию, ' +
  'бюджет примерно 8, район ближе к центру, цель купить для себя, надо внести в базу и не потерять.'
const LOOKUP_CMD = 'найди клиента Алина'
const UPDATE_CMD = 'обнови клиента Алина телефон 79991234567, бюджет 8 млн'
const CLEAN_LEAD = 'Создай клиента Алина, хочет 2-комнатную до 8 млн, телефон +79991234567, район центр'

// Build a pipeline that mirrors bot.js: task, lead, then the four lookup handlers wrapped in the
// lead-dominant bypass guard, then the AI fallback. The handlers are stubs that record calls.
function buildPipeline(text, { leadOwns = false } = {}) {
  const calls = []
  const guarded = (name, fn) => () => (shouldBypass(text) ? false : fn(name))
  const det = (name) => () => {
    calls.push(name)
    return name === 'lead' ? leadOwns : false
  }
  const lookup = (name) => guarded(name, (n) => {
    calls.push(n)
    return false // lookup handlers "decline" (e.g. no client found) in these scenarios
  })
  return runTextPipeline({
    deterministic: [
      { name: 'task', run: det('task') },
      { name: 'lead', run: det('lead') },
      { name: 'note', run: lookup('note') },
      { name: 'showing', run: lookup('showing') },
      { name: 'deal_update', run: lookup('deal_update') },
      { name: 'update_client', run: lookup('update_client') },
    ],
    aiFallback: () => {
      calls.push('ai_fallback')
      return true
    },
  }).then((routed) => ({ routed, calls }))
}

// ── Acceptance 1 & 2: observed message bypasses lookup → AI fallback ─────────────────────
test('AC1/AC2: observed lead-dominant message bypasses client lookup and reaches AI fallback', async () => {
  const { routed, calls } = await buildPipeline(OBSERVED)
  assert.equal(routed.owner, 'ai_fallback') // → 🧠 ИИ-анализ / lead clarification, NOT "Не нашёл клиента"
  // the lookup handlers must NOT have been invoked
  assert.ok(!calls.includes('note'), 'note (the original culprit) must be bypassed')
  assert.ok(!calls.includes('showing'))
  assert.ok(!calls.includes('deal_update'))
  assert.ok(!calls.includes('update_client'))
})

test('AC3: "Разбери как лида …" is lead-dominant → lookup bypassed (lead/AI owns it)', async () => {
  assert.equal(shouldBypass(CASE_3_LEAD), true)
  // when the deterministic lead owner can parse it (name+phone), it owns the message directly
  const { routed, calls } = await buildPipeline(CASE_3_LEAD, { leadOwns: true })
  assert.equal(routed.owner, 'lead')
  assert.ok(!calls.includes('note') && !calls.includes('update_client'))
})

// ── Acceptance 4: explicit lookup command still routes to client search ──────────────────
test('AC4: "найди клиента Алина" is NOT bypassed → client lookup handler runs', async () => {
  assert.equal(shouldBypass(LOOKUP_CMD), false)
  const { calls } = await buildPipeline(LOOKUP_CMD)
  assert.ok(calls.includes('note'), 'lookup handlers run for explicit lookup commands')
})

test('explicit update command with phone+budget is preserved (not bypassed)', () => {
  assert.equal(shouldBypass(UPDATE_CMD), false)
})

// ── Acceptance 5: clean lead is owned by the fast lead parser (bypass irrelevant) ────────
test('AC5: clean lead is owned by the deterministic lead handler (⚡), lookup never reached', async () => {
  const { routed, calls } = await buildPipeline(CLEAN_LEAD, { leadOwns: true })
  assert.equal(routed.owner, 'lead')
  assert.ok(!calls.includes('note'))
})

// ── bot.js wiring source-scan (mirrors the repo's bot.js test convention) ────────────────
test('bot.js wires the lead-dominant bypass into the four lookup handlers only', () => {
  assert.ok(/const\s+bypassClientLookup\s*=\s*isLeadDominant\(text\)\s*&&\s*!EXPLICIT_CLIENT_CMD_RE\.test\(text\)/.test(BOT_SRC),
    'bypassClientLookup = isLeadDominant(text) && !EXPLICIT_CLIENT_CMD_RE.test(text)')
  assert.ok(BOT_SRC.includes('EXPLICIT_CLIENT_CMD_RE'), 'explicit-command guard present')
  // the four lookup handlers are guarded; task and lead are NOT
  for (const h of ['maybeHandleTextToNote', 'maybeHandleTextToShowing', 'maybeHandleTextToDealUpdate', 'maybeHandleTextToClientUpdate']) {
    assert.ok(new RegExp(`guarded\\(\\(\\)\\s*=>\\s*${h}\\(`).test(BOT_SRC), `${h} is wrapped in guarded()`)
  }
  assert.ok(/name:\s*'task',\s*run:\s*\(\)\s*=>\s*maybeHandleTextToTask\(/.test(BOT_SRC), 'task is NOT guarded')
  assert.ok(/name:\s*'lead',\s*run:\s*\(\)\s*=>\s*maybeHandleTextToLead\(/.test(BOT_SRC), 'lead is NOT guarded')
})

test('the test mirror of EXPLICIT_CLIENT_CMD_RE matches the literal in bot.js (no drift)', () => {
  assert.ok(BOT_SRC.includes(EXPLICIT_CLIENT_CMD_RE.source), 'bot.js contains the same command-guard regex source')
})
