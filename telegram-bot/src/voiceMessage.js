'use strict'

// VOICE-MESSAGE-INGESTION-1 — Telegram voice-note ingestion (v1): detect → download →
// transcribe → reply with the recognized text. v1 is INTENTIONALLY limited: NO CRM intent
// classifier, NO deterministic parser, NO draft creation, NO CRM write/confirmation. It only
// previews the recognized text back to the user.
//
// Pure + dependency-injected (tg / send / downloadFile / transcribe / log) so it is unit-
// testable with mocks. SAFETY: this module never sees the bot token or the Telegram file URL
// (downloadFile owns those), and never logs raw audio or the raw transcript (only its length).

const DEFAULT_MAX_DURATION_SEC = 60
const DEFAULT_MAX_FILE_BYTES = 20 * 1024 * 1024 // 20 MB

const MSG = {
  listening: 'Слушаю голосовое…',
  tooLong: 'Голосовое слишком длинное. Пока поддерживаю до 60 секунд.',
  failed: 'Не смог распознать голосовое. Попробуйте записать короче и чётче или отправьте текстом.',
  unsupported: 'Пока поддерживаю только голосовые сообщения (voice note). Запишите голосовое или отправьте текстом.',
  recognized(text) {
    return `Я распознал:\n\n${text}\n\nПока я только распознаю голосовые. Следующим шагом подключим создание черновиков CRM-действий.`
  },
}

function isVoiceMessage(message) {
  return !!(message && message.voice && message.voice.file_id)
}

// Other audio/video types are out of scope for v1 — politely steer to a voice note.
function isOtherAudio(message) {
  return !!(message && !isVoiceMessage(message) && (message.audio || message.video_note || message.video))
}

// Strip anything token/URL-like from a reason so a log line can never leak a secret.
function safeReason(err) {
  const m = (err && err.message) || 'error'
  return String(m).replace(/https?:\/\/\S+/gi, '[url]').replace(/bot\d+:[A-Za-z0-9_-]+/gi, '[token]').slice(0, 80)
}

async function handleVoiceMessage(message, deps) {
  const { tg, send, downloadFile, transcribe, log = () => {}, environment = null, onTranscript = null } = deps
  const maxDurationSec = deps.maxDurationSec || DEFAULT_MAX_DURATION_SEC
  const maxFileBytes = deps.maxFileBytes || DEFAULT_MAX_FILE_BYTES

  const chatId = String(message.chat.id)
  const userId = message.from && message.from.id != null ? String(message.from.id) : null
  const voice = message.voice
  const durationSec = Number(voice.duration) || 0
  const declaredSize = Number(voice.file_size) || 0
  const mimeType = voice.mime_type || 'audio/ogg'

  log('voice_received', { environment, userId, durationSec, fileSize: declaredSize })

  // Duration guard — cheap, before any download.
  if (durationSec > maxDurationSec) {
    await send(chatId, MSG.tooLong)
    log('voice_rejected', { environment, userId, reason: 'too_long', durationSec })
    return { handled: true, outcome: 'too_long' }
  }
  // Declared-size guard (Telegram includes file_size on voice notes).
  if (declaredSize && declaredSize > maxFileBytes) {
    await send(chatId, MSG.failed)
    log('voice_rejected', { environment, userId, reason: 'too_large', fileSize: declaredSize })
    return { handled: true, outcome: 'too_large' }
  }

  // Ack + typing indicator (best-effort; a failed action must not abort ingestion).
  await send(chatId, MSG.listening)
  try { await tg('sendChatAction', { chat_id: chatId, action: 'typing' }) } catch { /* non-critical */ }

  // Download — token/URL live inside downloadFile and are never surfaced here.
  log('voice_download_started', { environment, userId })
  let buffer
  try {
    const dl = await downloadFile(voice.file_id)
    buffer = dl && dl.buffer
    const sizeBytes = (buffer && buffer.length) || 0
    if (!sizeBytes) throw new Error('empty_file')
    if (sizeBytes > maxFileBytes) {
      await send(chatId, MSG.failed)
      log('voice_rejected', { environment, userId, reason: 'too_large_actual', fileSize: sizeBytes })
      return { handled: true, outcome: 'too_large' }
    }
    log('voice_download_succeeded', { environment, userId, fileSize: sizeBytes })
  } catch (err) {
    await send(chatId, MSG.failed)
    log('voice_transcription_failed', { environment, userId, reason: 'download_failed', detail: safeReason(err) })
    return { handled: true, outcome: 'download_failed' }
  }

  // Transcribe (in-memory buffer; no temp files → nothing to clean up).
  log('voice_transcription_started', { environment, userId, durationSec })
  const result = await transcribe({
    buffer,
    mimeType,
    durationSec,
    chatId, // backend resolves the app user from chatId to record ledger usage
    userId,
    telegramMessageId: message.message_id,
    fileName: 'voice.ogg',
  })

  if (!result || !result.ok) {
    await send(chatId, MSG.failed)
    log('voice_transcription_failed', {
      environment, userId,
      reason: (result && result.reason) || 'unknown',
      provider: result && result.provider,
      latencyMs: result && result.latencyMs,
    })
    return { handled: true, outcome: 'transcription_failed', reason: (result && result.reason) || 'unknown' }
  }

  // SUCCESS — log only the transcript LENGTH (never the content; it may contain PII).
  log('voice_transcription_succeeded', {
    environment, userId,
    provider: result.provider,
    latencyMs: result.latencyMs,
    transcriptChars: result.text.length,
  })

  // VOICE-TO-CRM-DRAFT-ACTION-1 — hand the recognized text to the CRM draft pipeline (the SAME
  // deterministic parsers + durable draft + confirmation used for typed text, so a CRM write
  // only ever happens on explicit user confirmation). If no draft handler is wired (legacy) or
  // it errors, fall back to the plain recognized-text preview so transcription value is kept.
  if (typeof onTranscript === 'function') {
    log('voice_draft_started', { environment, userId, transcriptChars: result.text.length })
    try {
      const outcome = await onTranscript(message, result.text)
      if (outcome === 'fallback') {
        log('voice_draft_low_confidence', { environment, userId, transcriptChars: result.text.length })
      } else {
        log('voice_draft_pending_created', { environment, userId, draftType: outcome })
      }
      return { handled: true, outcome: 'draft', draft: outcome, text: result.text }
    } catch (err) {
      log('voice_draft_error', { environment, userId, detail: safeReason(err) })
      await send(chatId, MSG.recognized(result.text)) // keep the transcription value
      return { handled: true, outcome: 'preview_after_draft_error', text: result.text }
    }
  }

  await send(chatId, MSG.recognized(result.text))
  return { handled: true, outcome: 'ok', text: result.text }
}

module.exports = {
  handleVoiceMessage,
  isVoiceMessage,
  isOtherAudio,
  MSG,
  DEFAULT_MAX_DURATION_SEC,
  DEFAULT_MAX_FILE_BYTES,
}
