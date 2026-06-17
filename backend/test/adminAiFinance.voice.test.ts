import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildWhere } from '../src/services/adminAiFinance.service'

// VOICE-AI-USAGE-LEDGER-1 — voice transcription rows must appear in admin AI finance. The
// recorder writes type:'usage' with actionType:'voice_transcription'; admin buildWhere filters
// ONLY on type:'usage' (no actionType/source whitelist), so voice rows are included by default.
// Lock that so a future filter change can't silently hide voice spend.

test('admin buildWhere includes voice_transcription usage rows (no actionType/source exclusion)', () => {
  const where = buildWhere({}) as Record<string, unknown>
  assert.equal(where.type, 'usage', 'only constrains type=usage')
  assert.equal('actionType' in where, false, 'no actionType filter → voice_transcription not excluded')
  assert.equal('relatedEntityType' in where, false, 'no source filter → telegram_voice not excluded')
  // A voice row { type:'usage', actionType:'voice_transcription' } satisfies this where.
})

test('admin buildWhere still honours optional model/status filters without excluding voice', () => {
  const where = buildWhere({ status: 'success' }) as Record<string, unknown>
  assert.equal(where.type, 'usage')
  assert.equal(where.callStatus, 'success')
  assert.equal('actionType' in where, false)
})
