import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 — source-scan contracts proving the
// inbound text pipeline routes through ONE single-owner runner: the first
// deterministic handler that returns true terminates the pipeline, and the AI
// intake runs ONLY as the pipeline's fallback (never alongside a deterministic
// owner). Pure module; no provider/ledger/env change.

const REPO = path.join(__dirname, '..', '..')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')

test('a pure single-owner router module exists with the documented contract', () => {
  const src = readBot('src/textRouter.js')
  assert.ok(/function runTextPipeline/.test(src), 'runTextPipeline present')
  assert.ok(/module\.exports = \{ runTextPipeline \}/.test(src), 'runTextPipeline exported')
  // AI fallback runs only after the deterministic loop (no early aiFallback call).
  const loopIdx = src.indexOf('for (const handler of deterministic)')
  const aiIdx = src.indexOf('aiFallback()')
  assert.ok(loopIdx > 0 && aiIdx > loopIdx, 'aiFallback is invoked AFTER the deterministic loop')
  // A thrown handler terminates without AI (defensive single-owner).
  assert.ok(/return \{ handled: true, owner: handler\.name, errored: true \}/.test(src), 'a thrown handler terminates the pipeline (no AI double-response)')
  // Pure: no network/provider in the router.
  assert.ok(!/\bfetch\s*\(/.test(src) && !/anthropic|claude|spendAiCredits|aiUsageLedger/i.test(src), 'router is pure (no network/provider/ledger)')
})

test('bot.js routes inbound text through runTextPipeline (single owner) with AI as fallback only', () => {
  const src = readBot('src/bot.js')
  assert.ok(/const \{ runTextPipeline \} = require\('\.\/textRouter'\)/.test(src), 'bot.js imports the router')
  assert.ok(/await runTextPipeline\(\{/.test(src), 'handleMessage calls runTextPipeline')
  // VOICE-TO-CRM-DRAFT-ACTION-1 added a SECOND, voice-scoped runTextPipeline (voice_task/
  // voice_lead) earlier in the file — anchor this contract to the TEXT pipeline: the call AT/
  // AFTER multi-intent detection, and extract its deterministic array from the slice after it.
  const multiIdx = src.indexOf('detectMultiIntentSegments(text)')
  const pipelineIdx = src.indexOf('await runTextPipeline({', multiIdx)
  const det = src.slice(pipelineIdx).match(/deterministic:\s*\[[\s\S]*?\]/)?.[0] ?? ''
  assert.ok(det.length > 0, 'deterministic array present')
  const order = ['task', 'lead', 'note', 'showing', 'update_client']
  let last = -1
  for (const name of order) {
    const i = det.indexOf(`name: '${name}'`)
    assert.ok(i > last, `deterministic handler '${name}' present and in order`)
    last = i
  }
  for (const fn of ['maybeHandleTextToTask', 'maybeHandleTextToLead', 'maybeHandleTextToNote', 'maybeHandleTextToShowing', 'maybeHandleTextToClientUpdate']) {
    assert.ok(det.includes(fn), `${fn} wired into the deterministic pipeline`)
  }
  // AI intake is ONLY the fallback (not in the deterministic array).
  assert.ok(!det.includes('handleIntakeLead'), 'handleIntakeLead is NOT a deterministic handler')
  assert.ok(/aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(src), 'handleIntakeLead wired as the AI fallback')
  // AI-MULTI-INTENT-DRAFTS-1 — the multi-intent pre-dispatch runs BEFORE the single-owner
  // pipeline and FALLS BACK to it (additive; single-intent path unchanged).
  assert.ok(multiIdx > 0 && multiIdx < pipelineIdx, 'multi-intent detection runs before the single-owner pipeline')
  const multiBlock = src.match(/const multiActions = detectMultiIntentSegments[\s\S]*?await runTextPipeline\(\{/)?.[0] ?? ''
  assert.ok(/if \(multiActions\) \{/.test(multiBlock), 'multi path only fires when ≥2 distinct actions detected (else single-owner)')
  for (const fn of ['maybeHandleTextToTask', 'maybeHandleTextToLead', 'maybeHandleTextToShowing']) {
    assert.ok(multiBlock.includes(fn), `multi path reuses ${fn} per segment (no duplicated parser logic)`)
  }
  assert.ok(!/\/telegram\/bot\/(leads|tasks|showings)/.test(multiBlock), 'multi path never writes directly — handlers stay confirm-gated')
  // After the pipeline: terminate if handled (the handled branch records the inbox
  // event then returns), else the generic unsupported fallback.
  assert.ok(/if \(routed\.handled\) \{/.test(src), 'pipeline result terminates handleMessage when handled')
  const routedIdx = src.indexOf('if (routed.handled) {')
  const unsupportedIdx = src.indexOf('await send(chatId, UNSUPPORTED_FALLBACK_TEXT')
  assert.ok(routedIdx > 0 && unsupportedIdx > routedIdx, 'generic fallback only after the pipeline declined')
})

test('no legacy inline `if (await maybeHandleTextToX(...)) return` chain remains (single source of routing)', () => {
  const src = readBot('src/bot.js')
  // The old per-handler early-return chain must be gone — routing is centralized.
  for (const fn of ['maybeHandleTextToLead', 'maybeHandleTextToNote', 'maybeHandleTextToShowing', 'maybeHandleTextToClientUpdate']) {
    assert.ok(!new RegExp(`if \\(await ${fn}\\(message, chatId, text\\)\\) return`).test(src), `no legacy inline early-return for ${fn}`)
  }
})
