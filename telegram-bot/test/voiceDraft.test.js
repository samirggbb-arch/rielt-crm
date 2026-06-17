'use strict'

// VOICE-TO-CRM-DRAFT-ACTION-1 — recognized voice text → CRM DRAFT proposal (confirm-gated).
// The voice path reuses the SAME deterministic parsers + durable draft + confirmation flow as
// typed text, so a CRM write only ever happens on explicit user confirmation. These tests cover
// the orchestrator branching, the deterministic extraction, and a source-scan contract proving
// the voice draft pipeline never writes directly.

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { handleVoiceMessage } = require('../src/voiceMessage')
const { parseTextToTask } = require('../src/textToTask')
const { parseLeadText } = require('../src/textToLead')

function voiceMsg() {
  return {
    message_id: 42,
    chat: { id: 12345 },
    from: { id: 777 },
    voice: { file_id: 'VID', duration: 8, file_size: 4096, mime_type: 'audio/ogg' },
  }
}

function harness(onTranscript) {
  const sent = []
  const logs = []
  const deps = {
    tg: async () => ({}),
    send: async (chatId, text) => { sent.push(text); return { message_id: 1 } },
    downloadFile: async () => ({ buffer: Buffer.from('audio'), sizeBytes: 5 }),
    transcribe: async () => ({ ok: true, text: 'Создай задачу позвонить Алине завтра', provider: 'backend', latencyMs: 5 }),
    log: (event, fields) => logs.push({ event, fields }),
    environment: 'prod',
    onTranscript,
  }
  return { deps, sent, logs }
}

// ── A. orchestrator branching ────────────────────────────────────────────────

test('drafted (task/lead) → shows the draft (no plain "Я распознал" preview)', async () => {
  const { deps, sent, logs } = harness(async () => 'task_draft')
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'draft')
  assert.equal(res.draft, 'task_draft')
  assert.ok(!sent.some((t) => t.includes('Я распознал:')), 'no recognized-text preview when a draft is proposed')
  assert.ok(logs.some((l) => l.event === 'voice_draft_started'))
  assert.ok(logs.some((l) => l.event === 'voice_draft_pending_created' && l.fields.draftType === 'task_draft'))
})

test('low-confidence (fallback) → no draft, logs voice_draft_low_confidence', async () => {
  const { deps, sent, logs } = harness(async () => 'fallback')
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.draft, 'fallback')
  assert.ok(!sent.some((t) => t.includes('Я распознал:')), 'no plain preview; fallback is sent by the pipeline')
  assert.ok(logs.some((l) => l.event === 'voice_draft_low_confidence'))
})

test('draft pipeline error → keeps the transcription value (plain preview) + logs voice_draft_error', async () => {
  const { deps, sent, logs } = harness(async () => { throw new Error('pipeline boom') })
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'preview_after_draft_error')
  assert.ok(sent.some((t) => t.includes('Я распознал:')), 'falls back to the recognized-text preview')
  assert.ok(logs.some((l) => l.event === 'voice_draft_error'))
  // never leaks the transcript content into logs
  assert.ok(!JSON.stringify(logs).includes('позвонить Алине'))
})

test('no onTranscript wired (legacy) → plain recognized-text preview (backward compatible)', async () => {
  const { deps, sent } = harness(undefined)
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'ok')
  assert.ok(sent.some((t) => t.includes('Я распознал:')))
})

// ── B. deterministic extraction (the real parsers the voice path reuses) ─────

test('voice text → create_task draft extraction', () => {
  const t = parseTextToTask('Создай задачу позвонить Алине завтра')
  assert.ok(t && t.ok)
  assert.equal(t.intentType, 'create_task')
  assert.equal(t.title, 'позвонить Алине')
})

test('voice text → create_client (parse_lead) draft extraction', () => {
  const l = parseLeadText('Добавь клиента Алину, ищет двушку до 8 млн в центре')
  assert.ok(l && l.ok)
  assert.equal(l.intentType, 'parse_lead')
  assert.ok(l.fullName, 'name extracted')
  assert.equal(l.budget, 8000000)
  assert.equal(l.rooms, 2)
})

test('low-confidence text → both parsers decline → safe fallback path', () => {
  const chatter = 'Привет как дела сегодня хорошо'
  assert.equal(parseTextToTask(chatter), null)
  assert.equal(parseLeadText(chatter), null)
})

// ── C. source-scan contract: voice draft pipeline never writes directly ──────

test('bot.js runVoiceDraftPipeline routes via task+lead draft handlers + safe fallback (no direct write)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  assert.ok(/async function runVoiceDraftPipeline\(/.test(src), 'runVoiceDraftPipeline exists')
  const body = src.slice(src.indexOf('async function runVoiceDraftPipeline('))
  const fn = body.slice(0, body.indexOf('\n}\n') + 2)
  assert.ok(/runTextPipeline\(/.test(fn), 'reuses runTextPipeline')
  assert.ok(/maybeHandleTextToTask\(/.test(fn) && /maybeHandleTextToLead\(/.test(fn), 'only task + lead handlers (v1 scope)')
  assert.ok(/aiFallback/.test(fn) && /не уверен, какое CRM-действие/.test(fn), 'safe fallback message present')
  // The draft pipeline must NOT call a CRM write endpoint directly — writes happen only via the
  // existing confirm flow (draft:confirm → backend confirmBotDraft).
  assert.ok(!/\/telegram\/bot\/leads|\/telegram\/bot\/tasks/.test(fn), 'no direct CRM write in the voice draft pipeline')
  // The voice handler wires onTranscript to the draft pipeline.
  assert.ok(/onTranscript:\s*\(msg, recognizedText\) => runVoiceDraftPipeline\(/.test(src), 'voice handler wires onTranscript')
})
