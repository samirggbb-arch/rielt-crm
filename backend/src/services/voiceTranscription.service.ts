import { PrismaClient } from '@prisma/client'
import { recordVoiceTranscriptionUsage } from './ai-credits.service'
import { computeVoiceTranscriptionCost } from './aiProviderCost.service'

// VOICE-AI-USAGE-LEDGER-1 — backend-owned voice transcription. The Telegram bot POSTs the
// downloaded audio here (bot-authed) instead of calling OpenAI directly, so the provider key
// lives in the BACKEND and every attempt is recorded in ai_usage_ledger (visible in admin AI
// finance). This mirrors the existing convention "the bot makes no direct LLM calls".
//
// SAFETY: never logs/returns the API key, never logs raw audio, never logs the raw transcript
// (only its length). Failures return a safe reason; the caller maps it to a friendly reply.

const prisma = new PrismaClient()

const OPENAI_URL = 'https://api.openai.com/v1/audio/transcriptions'
const DEFAULT_MODEL = process.env.AI_WHISPER_MODEL || 'whisper-1'

export class TranscriptionUnconfiguredError extends Error {
  constructor() {
    super('voice transcription provider not configured (OPENAI_API_KEY missing)')
    this.name = 'TranscriptionUnconfiguredError'
  }
}

export interface TranscribeProviderResult {
  text: string
  model: string
}

// Default provider: OpenAI Whisper. Injectable fetch for tests. Key only in the Authorization
// header — never logged or returned. Throws on unconfigured / non-2xx (safe message only).
export async function transcribeAudioOpenAI(
  input: { buffer: Buffer; mimeType?: string; fileName?: string },
  deps: { apiKey?: string; model?: string; fetchImpl?: typeof fetch } = {},
): Promise<TranscribeProviderResult> {
  const apiKey = deps.apiKey ?? process.env.OPENAI_API_KEY
  if (!apiKey) throw new TranscriptionUnconfiguredError()
  const model = deps.model ?? DEFAULT_MODEL
  const doFetch = deps.fetchImpl ?? fetch

  const form = new FormData()
  // Buffer → Uint8Array view so it satisfies BlobPart across TS lib versions.
  const blob = new Blob([new Uint8Array(input.buffer)], { type: input.mimeType || 'audio/ogg' })
  form.append('file', blob, input.fileName || 'voice.ogg')
  form.append('model', model)

  const res = await doFetch(OPENAI_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })
  if (!res.ok) {
    let code = ''
    try {
      const j = (await res.json()) as { error?: { code?: string } }
      code = j?.error?.code ?? ''
    } catch {
      /* ignore */
    }
    const err = new Error(`transcription_http_${res.status}${code ? '_' + code : ''}`)
    throw err
  }
  const data = (await res.json()) as { text?: string }
  return { text: typeof data.text === 'string' ? data.text : '', model }
}

export interface TranscribeForTelegramInput {
  chatId: string
  audioBuffer: Buffer
  mimeType?: string
  durationSec?: number
  telegramMessageId?: string | number
}

export type TranscribeForTelegramResult =
  | { ok: true; text: string; provider: string; model: string; billed: boolean }
  | { ok: false; reason: string; billed: boolean }

interface OrchestratorDeps {
  transcribe?: (input: { buffer: Buffer; mimeType?: string; fileName?: string }) => Promise<TranscribeProviderResult>
  resolveUserId?: (chatId: string) => Promise<string | null>
  recordUsage?: typeof recordVoiceTranscriptionUsage
  computeCost?: typeof computeVoiceTranscriptionCost
  now?: () => number
}

async function defaultResolveUserId(chatId: string): Promise<string | null> {
  const settings = await prisma.userSettings.findFirst({
    where: { telegramChatId: chatId },
    select: { userId: true },
  })
  return settings?.userId ?? null
}

// Orchestrate: resolve app user → transcribe → record ledger (success or failure) → return a
// safe result. Recording is best-effort and only when the chat is linked to an app user.
export async function transcribeVoiceForTelegram(
  input: TranscribeForTelegramInput,
  deps: OrchestratorDeps = {},
): Promise<TranscribeForTelegramResult> {
  const transcribe = deps.transcribe ?? ((i) => transcribeAudioOpenAI(i))
  const resolveUserId = deps.resolveUserId ?? defaultResolveUserId
  const recordUsage = deps.recordUsage ?? recordVoiceTranscriptionUsage
  const computeCost = deps.computeCost ?? computeVoiceTranscriptionCost
  const now = deps.now ?? (() => Date.now())

  const durationSec = Number(input.durationSec) || 0
  const audioBytes = input.audioBuffer ? input.audioBuffer.length : 0
  const userId = await resolveUserId(String(input.chatId))

  const started = now()
  let result: TranscribeProviderResult
  try {
    result = await transcribe({ buffer: input.audioBuffer, mimeType: input.mimeType, fileName: 'voice.ogg' })
  } catch (err) {
    const durationMs = now() - started
    const reason = (err as Error)?.message || 'transcription_error'
    if (userId) {
      await recordUsage({
        userId,
        callStatus: 'error',
        provider: 'openai',
        model: DEFAULT_MODEL,
        durationMs,
        audioBytes,
        errorClass: reason,
        telegramMessageId: input.telegramMessageId,
      })
    }
    return { ok: false, reason, billed: !!userId }
  }

  const durationMs = now() - started
  const text = (result.text || '').trim()
  const cost = computeCost(durationSec, result.model)

  if (!text) {
    if (userId) {
      await recordUsage({
        userId,
        callStatus: 'error',
        provider: 'openai',
        model: result.model,
        durationMs,
        audioBytes,
        errorClass: 'empty_transcript',
        telegramMessageId: input.telegramMessageId,
      })
    }
    return { ok: false, reason: 'empty_transcript', billed: !!userId }
  }

  if (userId) {
    await recordUsage({
      userId,
      callStatus: 'success',
      provider: 'openai',
      model: result.model,
      durationMs,
      audioBytes,
      transcriptChars: text.length, // length only — never the transcript content
      providerCostUsd: cost.costUsd,
      providerCostRub: cost.costRub,
      costEstimated: cost.isEstimated,
      telegramMessageId: input.telegramMessageId,
    })
  }

  return { ok: true, text, provider: 'openai', model: result.model, billed: !!userId }
}
