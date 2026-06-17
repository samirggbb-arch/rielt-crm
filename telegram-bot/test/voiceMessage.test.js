'use strict'

// VOICE-MESSAGE-INGESTION-1 — tests for the voice-note orchestrator. Telegram API + the
// transcription provider are mocked; no real network. Asserts ingestion behaviour, safety
// (no token/URL logged), and that NO CRM write/draft/parser path is touched.

const assert = require('node:assert/strict')
const { test } = require('node:test')
const {
  handleVoiceMessage,
  isVoiceMessage,
  isOtherAudio,
  MSG,
} = require('../src/voiceMessage')

function voiceMsg(over = {}) {
  return {
    message_id: 42,
    chat: { id: 12345 },
    from: { id: 777 },
    voice: { file_id: 'VOICE_FILE_ID', duration: 8, file_size: 4096, mime_type: 'audio/ogg', ...(over.voice || {}) },
    ...over,
  }
}

function harness(over = {}) {
  const sent = []
  const actions = []
  const logs = []
  const deps = {
    tg: async (method, payload) => { actions.push({ method, payload }); return {} },
    send: async (chatId, text) => { sent.push({ chatId, text }); return { message_id: 1 } },
    downloadFile: over.downloadFile || (async (fileId) => {
      assert.equal(fileId, 'VOICE_FILE_ID', 'download receives the voice file_id')
      return { buffer: Buffer.from('fake-ogg-bytes'), sizeBytes: 14 }
    }),
    transcribe: over.transcribe || (async () => ({ ok: true, text: 'позвонить Ивану завтра в 10', provider: 'mock', latencyMs: 5 })),
    log: (event, fields) => logs.push({ event, fields }),
    environment: 'prod',
    ...over.depsOverride,
  }
  return { deps, sent, actions, logs }
}

test('voice message is detected; non-voice / other-audio classification', () => {
  assert.equal(isVoiceMessage(voiceMsg()), true)
  assert.equal(isVoiceMessage({ chat: { id: 1 }, text: 'привет' }), false)
  assert.equal(isOtherAudio({ chat: { id: 1 }, audio: { file_id: 'A' } }), true)
  assert.equal(isOtherAudio({ chat: { id: 1 }, video_note: { file_id: 'V' } }), true)
  assert.equal(isOtherAudio(voiceMsg()), false, 'a voice note is not "other audio"')
  assert.equal(isOtherAudio({ chat: { id: 1 }, text: 'привет' }), false)
})

test('successful transcription replies with the recognized text (preview only)', async () => {
  const { deps, sent, logs } = harness()
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'ok')
  assert.equal(sent[0].text, MSG.listening, 'first reply is the listening ack')
  const reply = sent[1].text
  assert.ok(reply.includes('Я распознал:'), 'reply shows recognized header')
  assert.ok(reply.includes('позвонить Ивану завтра в 10'), 'reply contains the transcript')
  assert.ok(reply.includes('Следующим шагом подключим создание черновиков'), 'reply states preview-only')
  // success log records LENGTH only, never the transcript content
  const ok = logs.find((l) => l.event === 'voice_transcription_succeeded')
  assert.ok(ok && ok.fields.transcriptChars > 0)
  assert.ok(!JSON.stringify(logs).includes('позвонить Ивану'), 'raw transcript is never logged')
})

test('too-long voice is rejected before any download', async () => {
  let downloaded = false
  const { deps, sent } = harness({ downloadFile: async () => { downloaded = true; return { buffer: Buffer.from('x') } } })
  const res = await handleVoiceMessage(voiceMsg({ voice: { file_id: 'VOICE_FILE_ID', duration: 120 } }), deps)
  assert.equal(res.outcome, 'too_long')
  assert.equal(sent[0].text, MSG.tooLong)
  assert.equal(downloaded, false, 'no download attempted for an over-limit voice')
})

test('transcription failure replies with the safe error message', async () => {
  const { deps, sent, logs } = harness({ transcribe: async () => ({ ok: false, reason: 'transcription_http_500', provider: 'openai:whisper-1', latencyMs: 9 }) })
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'transcription_failed')
  assert.equal(sent[sent.length - 1].text, MSG.failed)
  assert.ok(logs.some((l) => l.event === 'voice_transcription_failed' && l.fields.reason === 'transcription_http_500'))
})

test('empty/invalid downloaded file is handled gracefully', async () => {
  const { deps, sent, logs } = harness({ downloadFile: async () => ({ buffer: Buffer.alloc(0), sizeBytes: 0 }) })
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'download_failed')
  assert.equal(sent[sent.length - 1].text, MSG.failed)
  assert.ok(logs.some((l) => l.event === 'voice_transcription_failed' && l.fields.reason === 'download_failed'))
})

test('Telegram file URL / bot token are NEVER logged or replied', async () => {
  // downloadFile would internally build https://api.telegram.org/file/bot<token>/...; if the
  // orchestrator ever surfaced that, it would leak the token. It must not.
  const { deps, sent, logs } = harness({
    downloadFile: async () => { throw new Error('download_http_403 https://api.telegram.org/file/bot123456:SECRET/voice.ogg') },
  })
  await handleVoiceMessage(voiceMsg(), deps)
  const blob = JSON.stringify(logs) + JSON.stringify(sent)
  assert.ok(!/api\.telegram\.org\/file/.test(blob), 'file URL never appears in logs/replies')
  assert.ok(!/bot\d+:[A-Za-z0-9_-]+/.test(blob), 'no bot token pattern in logs/replies')
  assert.ok(!/SECRET/.test(blob), 'redacted reason hides the token body')
})

test('no CRM write / draft / parser path is invoked', async () => {
  // The orchestrator is given NO crm/draft/intent deps. Guard against accidental wiring by
  // passing spies that must never be called, and asserting only voice replies were sent.
  const forbidden = []
  const trap = (name) => (...args) => { forbidden.push({ name, args }); throw new Error(`forbidden ${name} called`) }
  const { deps, sent } = harness({
    depsOverride: { crm: trap('crm'), classifyIntent: trap('classifyIntent'), createDraft: trap('createDraft') },
  })
  const res = await handleVoiceMessage(voiceMsg(), deps)
  assert.equal(res.outcome, 'ok')
  assert.equal(forbidden.length, 0, 'no CRM/draft/intent dependency was called')
  // only Telegram replies happened: listening + recognized
  assert.equal(sent.length, 2)
})

test('no temp files are used (in-memory buffer) → nothing to clean up', async () => {
  // The orchestrator only ever receives a Buffer from downloadFile and passes it to
  // transcribe; it never references a filesystem path. Assert transcribe got a Buffer.
  let received = null
  const { deps } = harness({ transcribe: async (input) => { received = input; return { ok: true, text: 'ок', provider: 'mock', latencyMs: 1 } } })
  await handleVoiceMessage(voiceMsg(), deps)
  assert.ok(Buffer.isBuffer(received.buffer), 'transcribe receives an in-memory Buffer (no temp file path)')
  assert.equal(received.fileName, 'voice.ogg')
})
