import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1 — source-scan contracts: the reusable
// ambiguity module is pure (no provider/ledger), entity-agnostic, namespaced,
// never silently links, and the text-to-task flow uses it (old task-specific
// keyboard/callback removed).

const REPO = path.join(__dirname, '..', '..')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')
const MODULE = 'src/ambiguousLinking.js'
const BOT = 'src/bot.js'
const BANNED = ['anthropic', 'openai', 'claude', 'requestClaude', 'aiUsageLedger', 'spendAiCredits']

test('ambiguousLinking module is pure — no network / provider / ledger', () => {
  const src = readBot(MODULE)
  assert.ok(/module\.exports\s*=/.test(src), 'exports a surface')
  assert.ok(!/\bfetch\s*\(/.test(src), 'no network')
  assert.ok(!/require\(['"](?:axios|node-fetch)['"]\)/.test(src), 'no http client')
  for (const b of BANNED) assert.ok(!new RegExp(b, 'i').test(src), `must not reference ${b}`)
})

test('callbacks are namespaced (link), action-allowlisted, 64-byte guarded', () => {
  const src = readBot(MODULE)
  assert.ok(/LINK_CALLBACK_NS\s*=\s*'link'/.test(src), "namespace is 'link'")
  assert.ok(/LINK_CALLBACK_ACTIONS\s*=\s*\[\s*'select',\s*'none',\s*'cancel'\s*\]/.test(src), 'action allowlist')
  assert.ok(/Buffer\.byteLength\([^)]*\)\s*>\s*64/.test(src), 'enforces 64-byte callback limit')
  assert.ok(/function parseLinkCallback/.test(src) && /return null/.test(src), 'safe parse rejects malformed data')
})

test('entity-agnostic: ENTITY_LINK_FIELDS covers client + future property/deal/lead', () => {
  const src = readBot(MODULE)
  for (const e of ['client', 'property', 'deal', 'lead']) {
    assert.ok(new RegExp(`\\b${e}:\\s*\\{`).test(src), `ENTITY_LINK_FIELDS has ${e}`)
  }
  assert.ok(/clientId/.test(src) && /propertyId/.test(src), 'maps entity → payload id fields')
})

test('no silent link: selection is validated before mutating the draft', () => {
  const src = readBot(MODULE)
  assert.ok(/function validateAmbiguitySelection/.test(src), 'has a validator')
  assert.ok(/function applyAmbiguousSelection/.test(src), 'has an apply step')
  assert.ok(/unknown_candidate/.test(src), 'rejects an unknown candidate id')
  // Apply must bail out when validation fails (no field write on invalid).
  assert.ok(/const v = validateAmbiguitySelection\(draft, selection\)\s*\n\s*if \(!v\.ok\) return \{ ok: false/.test(src), 'apply returns early on invalid selection')
})

test('candidate labels are privacy-safe (masked phone; never raw phone field)', () => {
  const src = readBot(MODULE)
  assert.ok(/phoneMasked/.test(src), 'uses the masked phone')
  assert.ok(!/raw\.phone\b/.test(src), 'never reads a raw phone field')
})

test('bot.js uses the reusable foundation (require + link branch + ambiguity guard)', () => {
  const src = readBot(BOT)
  assert.ok(/require\(['"]\.\/ambiguousLinking['"]\)/.test(src), 'bot requires the module')
  assert.ok(/if \(type === 'link'\)/.test(src), 'reusable link callback branch present')
  assert.ok(/applyAmbiguousSelection\(draft, \{/.test(src), 'selection routed through the module')
  assert.ok(/buildAmbiguousLinkingState\(\{/.test(src), 'text-to-task builds ambiguity via the module')
  // Confirm is blocked while ambiguity is unresolved (no write).
  assert.ok(/hasPendingAmbiguity\(pending\)/.test(src), 'confirm guarded by hasPendingAmbiguity')
})

test('old task-specific ambiguity wiring is gone (refactored, not duplicated)', () => {
  const src = readBot(BOT)
  assert.ok(!/chooseClientKeyboard/.test(src), 'task-specific keyboard removed')
  assert.ok(!/type === 'task'/.test(src), 'task-specific callback branch removed')
  assert.ok(!/payload\._candidates/.test(src), 'ad-hoc _candidates field removed')
})
