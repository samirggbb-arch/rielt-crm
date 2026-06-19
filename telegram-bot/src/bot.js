require('dotenv').config()

const token = process.env.TELEGRAM_BOT_TOKEN
const crmApiUrl = process.env.CRM_API_URL || 'http://127.0.0.1:5001/api'
const botSecret = process.env.TELEGRAM_BOT_SECRET

if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is required')
  process.exit(1)
}

if (!botSecret) {
  console.error('TELEGRAM_BOT_SECRET is required')
  process.exit(1)
}

const telegramApi = `https://api.telegram.org/bot${token}`

function getAppUrl() {
  if (process.env.CRM_APP_URL) return process.env.CRM_APP_URL
  if (process.env.CRM_API_URL) return process.env.CRM_API_URL.replace(/\/api\/?$/, '')
  return null
}

function buildAppLink(path) {
  const base = getAppUrl()
  if (!base) return null
  return base.replace(/\/$/, '') + '/' + path.replace(/^\//, '')
}

function buildMiniAppLink() {
  return buildAppLink('/tg/auth')
}

function isPhoneError(err) {
  const msg = err.message || ''
  const msgLower = msg.toLowerCase()
  return (
    msg.includes('PHONE_INVALID') ||
    msgLower.includes('phone') ||
    msg.includes('Телефон должен быть') ||
    msg.includes('формате +7') ||
    msg.includes('номер телефона') ||
    msgLower.includes('телефон')
  )
}

function getUserFriendlyError(err, context) {
  const msg = err.message || ''

  if (isPhoneError(err)) {
    return 'Не удалось сохранить клиента: проверьте номер телефона. Например: +79001234567.'
  }

  // Not linked to CRM
  if (msg.includes('TELEGRAM_NOT_LINKED')) {
    return 'Telegram ещё не подключён к Comisio. Откройте CRM → Интеграции → Telegram и создайте код привязки.'
  }

  // Token errors — only meaningful in /start context
  if (context === 'start') {
    if (msg.includes('EXPIRED') || msg.includes('истек')) {
      return 'Код привязки истёк. Создайте новый код в CRM → Интеграции → Telegram.'
    }
    if (msg.includes('TOKEN_INVALID') || msg.includes('TOKEN_NOT_FOUND') || msg.includes('использован') || msg.includes('не найден')) {
      return 'Код привязки не найден или уже использован. Создайте новый код в CRM.'
    }
  }

  // HTTP status codes from CRM
  if (msg.includes('CRM request failed: 400')) {
    return 'Не удалось выполнить действие. Проверьте данные и попробуйте ещё раз.'
  }
  if (msg.includes('CRM request failed: 401') || msg.includes('CRM request failed: 403')) {
    return 'Бот не смог подтвердить доступ к Comisio. Проверьте подключение Telegram в CRM.'
  }
  if (msg.includes('CRM request failed: 404')) {
    return 'Не удалось найти нужные данные в Comisio. Возможно, они были удалены или ещё не созданы.'
  }
  if (msg.includes('CRM request failed: 5')) {
    return 'На стороне Comisio произошла ошибка. Попробуйте ещё раз через минуту.'
  }

  // Network / connectivity errors
  if (msg.includes('fetch failed') || msg.includes('ECONNREFUSED') || msg.includes('ENOTFOUND')) {
    return 'Не удалось связаться с Comisio. Проверьте доступность сервиса и попробуйте позже.'
  }

  return 'Что-то пошло не так. Попробуйте ещё раз или откройте Comisio.'
}

async function registerBotCommands() {
  try {
    await fetch(`${telegramApi}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [
          { command: 'start', description: 'Главное меню и подключение' },
          { command: 'add_client', description: 'Добавить клиента' },
          { command: 'lead', description: 'Добавить лида пошагово' },
          { command: 'today', description: 'Что важно сегодня' },
          { command: 'mydeals', description: 'Мои сделки' },
          { command: 'rent', description: 'Активные арендаторы' },
          { command: 'stats', description: 'Статистика за месяц' },
          { command: 'ai_balance', description: 'Баланс Comisio Coins' },
          { command: 'cancel', description: 'Отменить текущее действие' },
        ],
      }),
    })
    console.log('Telegram bot commands registered')
  } catch (err) {
    console.error('Failed to register Telegram commands:', err.message)
  }
}

async function configureBotMenuButton() {
  const miniAppUrl = buildMiniAppLink()
  if (!miniAppUrl) {
    console.warn('[telegram-bot] CRM_APP_URL not set — skipping menu button configuration')
    return
  }
  try {
    await fetch(`${telegramApi}/setChatMenuButton`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        menu_button: {
          type: 'web_app',
          text: 'Comisio',
          web_app: { url: miniAppUrl },
        },
      }),
    })
    console.log(`[telegram-bot] Menu button configured → ${miniAppUrl}`)
  } catch (err) {
    console.error('[telegram-bot] Failed to configure menu button:', err.message)
  }
}
const leadStates = new Map()
const showingStates = new Map()
const aiLeadStates = new Map()
// LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — chatId → key of the active low-confidence AI lead draft, so a
// follow-up message (phone/name/district/term) patches THAT draft instead of starting a new flow.
const activeLeadDraftByChat = new Map()
const rejectionStates = new Map()
const aiInputStates = new Set()

// TELEGRAM-DRAFT-ACTION-FLOW-1 — reusable draft/confirmation foundation.
// In-memory store + intent registry (matches the bot's existing in-memory session
// model). Only the NO-OP test intent is registered now; real intents (create_task,
// add_note, parse_lead, …) plug into the same registry in later tasks.
const {
  createDraftStore,
  createIntentRegistry,
  registerTestNoopIntent,
  createDraftAction,
  renderDraftPreview,
  draftConfirmKeyboard,
  parseDraftCallback,
  handleDraftConfirm,
  handleDraftCancel,
  handleDraftEdit,
  TEST_NOOP_INTENT,
  DRAFT_STATUS,
} = require('./draftActions')
const draftStore = createDraftStore()
const draftRegistry = registerTestNoopIntent(createIntentRegistry())

// TELEGRAM-TEXT-TO-TASK-1 — first real intent: rules-based text → task draft →
// confirm → CRM write (via the bot's chatId-resolving /bot/tasks endpoint).
// Deterministic parsing only — NO provider/LLM/tokens.
const { parseTextToTask, isLeadDominant } = require('./textToTask')
const { buildCreateTaskIntent } = require('./taskIntent')
draftRegistry.register('create_task', buildCreateTaskIntent())

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — deterministic inbound-lead intent: rules-based
// text → parse_lead draft → confirm → CRM write (reusing the existing bot-secret
// /telegram/bot/leads endpoint). Deterministic parsing only — NO provider/LLM/tokens/ledger.
const { parseLeadText } = require('./textToLead')
// TELEGRAM-PARSE-FORWARDED-LEAD-1 — deterministic cleaner/classifier for messy
// forwarded/copied lead text (WhatsApp paste, Avito/Cian/Domclick request, TG forward).
const { parseForwardedLead } = require('./forwardedLeadParser')
const { buildCreateLeadIntent } = require('./leadIntent')
draftRegistry.register('parse_lead', buildCreateLeadIntent())
// AI-FALLBACK-LEAD-DEDUPE-1 — shared lead-dedupe search (deterministic flow + AI fallback).
const { resolveLeadDupeCandidates } = require('./leadDedupe')

// TELEGRAM-ADD-NOTE-1 — deterministic note intent: rules-based text → add_note draft
// → confirm → CRM write (appends to the owned client's notes via the bot-secret
// /telegram/bot/notes endpoint). Deterministic only — NO provider/LLM/tokens/ledger.
const { parseNoteText } = require('./textToNote')
const { buildAddNoteIntent } = require('./noteIntent')
draftRegistry.register('add_note', buildAddNoteIntent())

// TELEGRAM-CREATE-SHOWING-1 — deterministic showing intent: rules-based text →
// create_showing draft → confirm → CRM write (schedules a showing on the resolved
// OWNED deal via the existing bot-secret /telegram/bot/showings endpoint).
// Deterministic only — NO provider/LLM/tokens/ledger.
const { parseShowingText } = require('./textToShowing')
const { buildCreateShowingIntent } = require('./showingIntent')
draftRegistry.register('create_showing', buildCreateShowingIntent())

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — deterministic client-update intent: rules-based
// text → update_client draft → confirm → CRM write (safe structured fields + appended
// note on the resolved OWNED client via the bot-secret /telegram/bot/clients/update
// endpoint). Deterministic only — NO provider/LLM/tokens/ledger.
const { parseClientUpdateText } = require('./textToClientUpdate')
const { buildUpdateClientIntent } = require('./clientUpdateIntent')
draftRegistry.register('update_client', buildUpdateClientIntent())

// AI-DEAL-UPDATE-FLOW-1 — deterministic deal-update intent: rules-based text →
// deal_update draft → confirm → safe CRM write (budget / appended note / rent reject
// on the resolved OWNED deal via the bot-secret /telegram/bot/deals/update endpoint).
// Deterministic only — NO provider/LLM/tokens/ledger.
const { parseDealUpdateText } = require('./textToDealUpdate')
const { buildDealUpdateIntent } = require('./dealUpdateIntent')
draftRegistry.register('deal_update', buildDealUpdateIntent())

// TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 — pure single-owner text pipeline runner.
const { runTextPipeline } = require('./textRouter')

// AI-MULTI-INTENT-DRAFTS-1 — pure multi-action detector (segments → distinct high-conf intents).
const { detectMultiIntentSegments } = require('./multiIntent')

// PROPERTY-CREATE-DRAFT-1 — ADDITIVE property/object create draft (deterministic parse → confirm-
// gated draft). No bot-side property-create endpoint exists yet, so confirm returns an honest
// "подключим следующим шагом" message — never a fake creation. Does not touch lead/task/note flows.
const { parsePropertyText, looksLikePropertyForAi, parsePriceCorrection } = require('./textToProperty')
const {
  parsePropertyCallback,
  propertyDraftKeyboard,
  renderPropertyCard,
  messageFromPropertyCreateOutcome,
  messageFromPropertyParseOutcome,
  applyRentSanity,
  convertDraftToSale,
  patchDraftPrice,
  confirmRentPrice,
  rentSanityKeyboard,
} = require('./propertyDraft')
const propertyDraftStates = new Map() // key → { chatId, parsed }
const propertyCreateInFlight = new Set() // keys with an in-flight create (anti double-tap double-write)
// TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — chat → key of a property draft awaiting rent-price
// clarification; and chat → key of a draft whose price the user is being asked to re-enter.
const activePropertyDraftByChat = new Map()
const pendingPropertyPriceByChat = new Map()

// PROPERTY-MATCHING-FOR-CLIENT-1 — ADDITIVE "подбери объекты клиенту" intent. The bot has no
// property-list / client-preference read endpoint, so the live flow finds the client (honest
// not-found / multiple-choose) and then honestly reports "objects unavailable" — never fakes a
// match. The deterministic ranking engine in propertyMatching.js is ready for when an endpoint lands.
const { parseMatchIntent, rankPropertiesForClient, renderMatchCard, MATCH_COPY } = require('./propertyMatching')

// AI-DRAFT-ENRICHMENT-1 — real AI enrichment for an existing lead draft (behind "🧠 Улучшить ИИ").
// The bot POSTs compact draft fields to the backend /bot/enrich-lead route (provider runs + ledgers
// via lead_parsing); this module only builds the request + renders the card. No CRM write here.
const { buildEnrichRequest, messageFromEnrichOutcome, ENRICH_COPY } = require('./aiDraftEnrichment')

// TELEGRAM-AI-ASSISTANT-MVP-1 — ADDITIVE text assistant intent (daily priorities / risk / client
// status / reply coach). DETERMINISTIC over existing read endpoints (today + client context); NO
// CRM write. Real AI answers (reply-coach) need a backend assistant route (not built yet) — until
// then the label is "📋 Ассистент" (NOT a fake "🧠"), and reply-coach reports honestly.
const {
  parseAssistantQuestion,
  renderDailyCard,
  renderRiskCard,
  renderClientStatusCard,
  renderAssistantAnswer,
  ASSIST_COPY,
} = require('./aiAssistant')

// LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — deterministically patch an ACTIVE low-confidence AI lead
// draft when the user sends missing details (phone/name/district/term/budget/format) instead of
// abandoning it to a generic clarification. No AI call, no CRM write (still confirm-gated).
const {
  extractFollowupFields,
  hasAnyFollowupField,
  applyFollowupToPayload,
  renderFollowupCard,
  followupMissingPrompt,
} = require('./leadDraftFollowup')

// LEAD-DOMINANT-CLIENT-LOOKUP-BYPASS-1 — explicit client lookup/update commands. When present,
// the message is a deliberate lookup/update (not a lead capture) and must NOT be bypassed even
// if it is lead-dominant (e.g. "обнови клиента Алина телефон …, бюджет …"). Matches:
// найди / покажи / показать / открой / что по / обнови / измени / поменяй (+ Cyrillic suffixes).
const EXPLICIT_CLIENT_CMD_RE =
  /(?<![\p{L}])(?:найд\p{L}*|покаж\p{L}*|показать|откр\p{L}*|что\s+по(?![\p{L}])|обнов\p{L}*|измен\p{L}*|поменя\p{L}*)(?![\p{L}])/iu

// AI-CONTEXT-MEMORY-1 — pure same-message context-reference detector ("ему", "по нему", …).
const { hasContextReference } = require('./contextMemory')

// TELEGRAM-AI-INTENT-FALLBACK-1 / -CLASSIFY-BACKEND-1 — draft-only AI fallback: the
// classifier runs in the backend (balance-gated); the bot only renders a confirm-gated
// draft or a clarification. NEVER a direct CRM write. `crm` is hoisted (declared below).
const { runAiIntentFallback } = require('./aiIntentFallback')
const { createIntentClassifier } = require('./aiIntentClient')
const classifyIntent = createIntentClassifier({ crm })

// TELEGRAM-DRAFT-PERSISTENCE-1 — durable Draft Action store (Postgres via backend).
// The in-memory draftStore above is now only a write-through cache / ambiguity
// working copy; confirm/cancel resolve against the backend so they survive restarts.
const { createDraftClient } = require('./draftClient')
const draftClient = createDraftClient(crm)

// TELEGRAM-INBOX-EVENT-LOG-1 — durable per-user log of inbound activity + routing
// result. `currentRoute` is set by the owning handler within a single (sequential)
// message; recordInbox posts best-effort and NEVER breaks the user flow.
// TELEGRAM-OUTBOX-RETRY-1 — durable outbound outbox + bounded retry (bot-managed send).
const { createOutboxClient } = require('./outboxClient')
const { classifyOutboundError, previewOf, buildSendBody } = require('./outboxPolicy')
const outboxClient = createOutboxClient(crm)

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — DB-backed single-active-runtime lease: acquire before
// polling, renew while active, release on shutdown. A second runtime cannot start
// polling for the same bot/env while a live runtime holds the lease (complements the
// reactive 409 guard). Enabled for staging/prod (or forced via TELEGRAM_RUNTIME_LEASE);
// disabled for local/dev by default so dev/tests aren't blocked by backend availability.
const { createLeaseClient } = require('./leaseClient')
const { createLeaseRecovery } = require('./leaseRecovery')
// VOICE-MESSAGE-INGESTION-1 — voice-note ingestion (transcribe + preview only; no CRM writes).
const { handleVoiceMessage, isVoiceMessage, isOtherAudio, MSG: VOICE_MSG } = require('./voiceMessage')
const { transcribeVoiceMessage } = require('./voiceTranscription')
const leaseClient = createLeaseClient(crm)
const LEASE_TTL_SECONDS = 90
const LEASE_RENEW_MS = 30 * 1000
const leaseHolderId = require('crypto').randomBytes(12).toString('hex')
const leaseHolderStartedAt = new Date().toISOString()
let leaseKey = null
let leaseTimer = null
let leaseLost = false
// TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — remembered for lease re-acquisition during recovery.
let currentBotUsername = null
let shuttingDown = false

const { buildInboxEvent } = require('./inboxLogger')
let currentRoute = null
async function recordInbox(input) {
  try {
    const payload = buildInboxEvent(input)
    if (!payload.chatId) return
    await crm('/telegram/bot/inbox-events', { method: 'POST', body: JSON.stringify(payload) })
  } catch (err) {
    console.error('[telegram-bot] inbox-event log failed:', err.message) // best-effort: never throw
  }
}

// TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1 — runtime self-identification + guard against
// running in staging/prod mode OUTSIDE the managed Docker container (a manual poller
// alongside the container → TELEGRAM_409 + duplicate replies).
const { inspectRuntime, evaluateGuard, formatRuntimeLine } = require('./runtimeGuard')

// LOCAL-DEV-TELEGRAM-ENV-1 — refuse to start a LOCAL/DEV run pointed at a prod/staging
// backend (or with the lease/token misconfigured). Runs BEFORE any backend contact.
const { evaluateLocalConfig } = require('./localConfigGuard')

// TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1 — reusable choose-flow for linking an
// ambiguous entity (client today; property/deal/lead later) to a Draft Action.
// Pure/rules-based: no provider, no tokens, no ledger; no silent wrong link.
const {
  buildAmbiguousLinkingState,
  attachAmbiguity,
  hasPendingAmbiguity,
  renderAmbiguousLinkingMessage,
  buildAmbiguousLinkingKeyboard,
  parseLinkCallback,
  applyAmbiguousSelection,
} = require('./ambiguousLinking')

// TELEGRAM-RUNTIME-RELIABILITY-1 — in-memory health/diagnostics + non-silent
// fallbacks. No secrets, no provider, no token spend.
const { createRuntimeHealth } = require('./runtimeHealth')
// INFRA-BOT-CI-CD-HARDENING-1 — build provenance surfaced in /health + startup logs.
const { getBuildInfo } = require('./buildInfo')
const buildInfo = getBuildInfo()
const health = createRuntimeHealth({
  meta: {
    serviceName: buildInfo.serviceName,
    role: buildInfo.role,
    gitSha: buildInfo.gitSha,
    buildTime: buildInfo.buildTime,
    imageVersion: buildInfo.imageVersion,
  },
})
// chatId → draftId of a draft awaiting an ambiguity selection (state-aware fallback).
const pendingAmbiguityByChat = new Map()

// TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1 — when a clarification flow is active and
// the user sends a NEW actionable request, ask replace/continue instead of replying
// "Не понял дату" repeatedly. Conflict state is in-memory (MVP; durable is a future task).
const {
  shouldAskReplacePendingFlow,
  reminderForPendingFlow,
  replacePromptText,
  parsePendingCallback,
  buildReplacePendingKeyboard,
  createConflictStore,
  // PENDING-ACTION-NEW-MESSAGE-UX-1
  detectNewActionableIntent,
  pendingActionChoicePrompt,
  buildPendingActionChoiceKeyboard,
} = require('./pendingFlowGuard')
const pendingConflicts = createConflictStore()
let lastLoggedPollErrorCode = null
// TELEGRAM-DUPLICATE-POLLING-GUARD-1 — once a TELEGRAM_409 (another consumer on the
// same bot token) is seen, polling stops for this runtime and these guard the loop
// + the automation push interval so the degraded runtime never sends duplicate msgs.
let pollingStopped = false
let automationTimer = null
let outboxTimer = null // TELEGRAM-OUTBOX-RETRY-1 — retry worker interval

// Non-silent fallback for free text / non-text the bot can't act on (fires only
// after existing command/session/text-to-task/lead-intake handlers decline).
const UNSUPPORTED_FALLBACK_TEXT = [
  'Я получил сообщение, но пока не понял действие.',
  '',
  'Умею:',
  '• создать задачу: «завтра в 12 позвонить Анне»',
  '• добавить клиента через кнопку «Добавить клиента»',
  '• показать сделки / статистику (/today, /stats)',
].join('\n')
// Shown when the bot is waiting for a button/selection and the user types text.
const STATE_AWAIT_TEXT = 'Сейчас я жду выбор по предыдущему действию. Нажмите кнопку ниже или отмените действие.'

const stageLabels = {
  new_lead: 'Новый лид',
  call: 'Созвон',
  viewing: 'Показ',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселен',
  rejected: 'Отказ',
}

const leadSteps = [
  { key: 'fullName', question: 'Как зовут клиента?', required: true },
  { key: 'phone', question: 'Телефон клиента?\n\nМожно пропустить, если пока нет.', required: false },
  { key: 'budget', question: 'Бюджет клиента? Например: <code>45000</code>', required: false },
  { key: 'area', question: 'Район или локация? Можно указать несколько.', required: false },
  { key: 'residents', question: 'Кто будет жить? Например: один человек, пара, семья.', required: false },
  { key: 'pets', question: 'Есть ли животные?', required: false },
  { key: 'moveInDate', question: 'Желаемая дата заезда?', required: false },
  { key: 'notes', question: 'Комментарий или важные детали?', required: false },
]

const leadConfirmStates = new Map()
const leadPhoneStates = new Map()

async function tg(method, payload) {
  // TELEGRAM-RUNTIME-RELIABILITY-1: record Telegram API health (no secrets stored).
  let res
  try {
    res = await fetch(`${telegramApi}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch (err) {
    health.recordTelegramApiError(err)
    if (method === 'sendMessage') health.recordSendError(err)
    throw err
  }
  const data = await res.json()
  if (!data.ok) {
    const err = new Error(data.description || `Telegram ${method} failed`)
    // TELEGRAM-OUTBOX-RETRY-1 — surface the Telegram error code/HTTP status for outbound
    // error classification (transient vs permanent). No token/secret is attached.
    err.statusCode = typeof data.error_code === 'number' ? data.error_code : res.status
    health.recordTelegramApiError(err)
    if (method === 'sendMessage') health.recordSendError(err)
    throw err
  }
  health.recordTelegramApiOk()
  if (method === 'sendMessage') health.recordSendOk()
  return data.result
}

async function crm(path, options = {}) {
  // TELEGRAM-RUNTIME-RELIABILITY-1: record backend reachability (no secrets stored).
  let res
  try {
    res = await fetch(`${crmApiUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-secret': botSecret,
        ...(options.headers || {}),
      },
    })
  } catch (err) {
    health.recordBackendError(err)
    throw err
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `CRM request failed: ${res.status}`)
    err.status = res.status // AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — let callers map 404/401/5xx
    health.recordBackendError(err)
    throw err
  }
  health.recordBackendOk()
  return data
}

function textOf(message) {
  return (message.text || '').trim()
}

function chatIdOf(update) {
  return String(update.message?.chat?.id || update.callback_query?.message?.chat?.id || '')
}

function userFromMessage(message) {
  const from = message.from || {}
  return {
    username: from.username || null,
    firstName: from.first_name || null,
    lastName: from.last_name || null,
  }
}

function money(value) {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Number(value || 0))
}

function formatTime(value) {
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' }).format(new Date(value))
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function normalizeEmpty(value) {
  return value.toLowerCase() === 'нет' ? '' : value
}

function normalizeSkip(value) {
  const lower = value.toLowerCase().trim()
  if (lower === 'нет' || lower === 'пропустить' || lower === '-' || lower === '/пропустить' || lower === 'нет.' || lower === '') return null
  return value.trim() || null
}

function buildLeadSummary(data) {
  const lines = [
    '<b>Проверьте лида:</b>',
    '',
    `👤 Имя: ${data.fullName || '—'}`,
    `📱 Телефон: ${data.phone || '—'}`,
    `💰 Бюджет: ${data.budget ? `${money(data.budget)} ₽/мес` : '—'}`,
    `📍 Локация: ${data.area || '—'}`,
    `🏠 Жильцы: ${data.residents || '—'}`,
    `🐾 Животные: ${data.pets || '—'}`,
    `📅 Заезд: ${data.moveInDate || '—'}`,
    `💬 Комментарий: ${data.notes || '—'}`,
  ]
  if (!data.phone) {
    lines.push('')
    lines.push('⚠️ Телефон не указан. Для сохранения потребуется номер.')
  }
  return lines.join('\n')
}

async function askLeadStep(chatId, state) {
  const step = leadSteps[state.step]
  const inlineButtons = step.required
    ? [[{ text: '❌ Отмена', callback_data: 'lead:cancel' }]]
    : [[{ text: 'Пропустить →', callback_data: 'lead:skip' }, { text: '❌ Отмена', callback_data: 'lead:cancel' }]]
  leadStates.set(chatId, state)
  await send(chatId, step.question, { reply_markup: { inline_keyboard: inlineButtons } })
}

async function showLeadConfirmation(chatId, data) {
  leadConfirmStates.set(chatId, data)
  await send(chatId, `${buildLeadSummary(data)}\n\n<b>Что сделать?</b>`, {
    reply_markup: {
      inline_keyboard: [
        [{ text: '✅ Создать клиента и сделку', callback_data: 'lead:create' }],
        [{ text: '❌ Отмена', callback_data: 'lead:cancel' }],
      ],
    },
  })
}

function keyboard(rows) {
  return { reply_markup: { inline_keyboard: rows } }
}

function dealKeyboard(dealId, appLink) {
  const rows = [
    [{ text: 'Созвон назначен', callback_data: `stage:${dealId}:call` }, { text: 'Запланировать показ', callback_data: `showing:${dealId}` }],
    [{ text: 'Понравилось', callback_data: `rent:${dealId}:showing_liked` }, { text: 'Готов к депозиту', callback_data: `rent:${dealId}:ready_deposit` }],
    [{ text: 'В договор', callback_data: `rent:${dealId}:to_contract` }, { text: 'Заселен', callback_data: `rent:${dealId}:move_in` }],
    [{ text: 'Отказ', callback_data: `rent:${dealId}:reject` }],
  ]
  if (appLink) rows.push([{ text: '🌐 Открыть в Comisio', url: appLink }])
  return keyboard(rows)
}

function postShowingKeyboard(dealId) {
  return keyboard([
    [{ text: '👍 Думает', callback_data: `post:${dealId}:thinking` }, { text: '📄 Договор', callback_data: `post:${dealId}:contract` }],
    [{ text: '❌ Отказ', callback_data: `post:${dealId}:rejected` }, { text: '📅 Перенести показ', callback_data: `post:${dealId}:reschedule` }],
  ])
}

function reminderKeyboard(dealId) {
  return keyboard([
    [{ text: '✅ Еду', callback_data: `reminder:${dealId}:drive` }, { text: '❌ Перенести', callback_data: `post:${dealId}:reschedule` }],
  ])
}

function aiConfirmKeyboard(key) {
  return keyboard([
    [{ text: '✅ Сохранить', callback_data: `ai:${key}:save` }, { text: '✏️ Изменить', callback_data: `ai:${key}:edit` }],
  ])
}

// AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — buttons for the rich "🧠 ИИ-анализ" partial-lead draft.
// ✅ saves the (confirm-gated) lead, ✏️ opens manual edit, ❌ cancels. The suggested follow-up
// task is shown as a RECOMMENDATION in the card text only — never silently written.
function aiLeadDraftKeyboard(key) {
  // AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — lead-specific buttons incl. "🧠 Улучшить ИИ".
  return keyboard([
    [{ text: '✅ Создать лида', callback_data: `ai:${key}:save` }],
    [{ text: '🧠 Улучшить ИИ', callback_data: `ai:${key}:enrich` }],
    [{ text: '✏️ Изменить', callback_data: `ai:${key}:edit` }, { text: '❌ Отмена', callback_data: `ai:${key}:cancel` }],
  ])
}

const MAIN_REPLY_KEYBOARD = {
  reply_markup: {
    keyboard: [
      [{ text: '➕ Добавить клиента' }, { text: '🔥 Сегодня' }],
      [{ text: '🏘 Сделки' }, { text: '📊 Статистика' }],
      [{ text: '🌐 Открыть Comisio' }, { text: '⚙️ Помощь' }],
    ],
    resize_keyboard: true,
  },
}

const CONNECTED_TEXT = [
  '✅ Telegram привязан к Comisio.',
  '',
  'Вы можете быстро работать с лидами и сделками прямо из Telegram:',
  '',
  '➕ Добавить клиента',
  '🔥 Посмотреть задачи на сегодня',
  '🏘 Открыть активные сделки',
  '📊 Посмотреть статистику',
  '',
  'Для полного интерфейса откройте Comisio.',
].join('\n')

// TELEGRAM-OUTBOX-RETRY-1 — durable outbound send. Creates an outbox record, sends,
// and records sent / schedules-retry (transient) / fails (permanent). On a transient
// failure the retry worker resends later from the durable record. If the outbox infra
// itself is unavailable, we FALL BACK to a direct send so a user reply is never lost
// (outbox is reliability/observability, not primary product logic). Preserves the
// previous contract: returns the Telegram result, throws on send failure.
async function sendWithOutbox(chatId, text, extra = {}, meta = {}) {
  const { method, body } = buildSendBody(chatId, text, extra)
  let outboxId = null
  try {
    const rec = await outboxClient.create({
      chatId: String(chatId),
      messageType: meta.messageType || 'text_message',
      textPreview: previewOf(text),
      payload: { method, body },
      relatedDraftId: meta.relatedDraftId || null,
      handler: meta.handler || null,
    })
    outboxId = rec && rec.id
    if (outboxId) await outboxClient.markSending(outboxId, chatId)
  } catch (err) {
    console.error('[telegram-bot] outbox unavailable, sending directly:', err.message) // fallback — never lose the reply
    return tg(method, body)
  }
  try {
    const result = await tg(method, body)
    try { await outboxClient.markSent(outboxId, chatId, result && result.message_id) } catch { /* state update best-effort */ }
    return result
  } catch (err) {
    const cls = classifyOutboundError(err)
    try {
      if (cls.kind === 'transient') await outboxClient.scheduleRetry(outboxId, chatId, { errorCode: cls.code, errorMessage: err.message })
      else await outboxClient.markFailed(outboxId, chatId, { errorCode: cls.code, errorMessage: err.message })
    } catch { /* state update best-effort */ }
    throw err
  }
}

async function send(chatId, text, extra = {}) {
  return sendWithOutbox(chatId, text, extra)
}

// VOICE-MESSAGE-INGESTION-1 — download a Telegram file as an in-memory Buffer. The file URL
// contains the bot token, so it is NEVER logged and never included in a thrown error. Returns
// { buffer, sizeBytes, filePath }. Caller (voiceMessage) only ever sees the buffer.
async function downloadTelegramFile(fileId) {
  const info = await tg('getFile', { file_id: fileId }) // { file_path, file_size, ... }
  if (!info || !info.file_path) throw new Error('getfile_no_path')
  const url = `https://api.telegram.org/file/bot${token}/${info.file_path}`
  let res
  try {
    res = await fetch(url)
  } catch {
    throw new Error('download_fetch_failed') // never attach url/token
  }
  if (!res.ok) throw new Error(`download_http_${res.status}`)
  const arrayBuf = await res.arrayBuffer()
  return { buffer: Buffer.from(arrayBuf), sizeBytes: arrayBuf.byteLength, filePath: info.file_path }
}

// VOICE-MESSAGE-INGESTION-1 — structured, secret-free voice logs. The caller only passes safe
// fields (env, userId, duration, size, provider, latency, transcriptChars) — never token, file
// URL, raw audio, or raw transcript.
function voiceLog(event, fields) {
  try {
    console.log(`[telegram-bot] ${event} ${JSON.stringify(fields || {})}`)
  } catch {
    console.log(`[telegram-bot] ${event}`)
  }
}

// VOICE-TO-CRM-DRAFT-ACTION-1 — turn recognized voice text into a CRM DRAFT proposal using the
// SAME deterministic parsers + durable draft + Да/Изменить/Отмена confirmation as typed text.
// A CRM write therefore happens ONLY on explicit user confirmation (existing confirmBotDraft
// path) — never from voice/AI output directly. Scoped to the two safest v1 actions: create_task
// and create_client (parse_lead). Anything else / low confidence → safe fallback (no write).
// Returns 'task_draft' | 'lead_draft' | 'fallback'.
async function runVoiceDraftPipeline(message, chatId, text) {
  // Distinct owner names ('voice_*') so this voice pipeline never collides with the single
  // text-router lead/task owners (each remains a single entry in the deterministic text router).
  const routed = await runTextPipeline({
    deterministic: [
      { name: 'voice_task', run: () => maybeHandleTextToTask(message, chatId, text) },
      { name: 'voice_lead', run: () => maybeHandleTextToLead(message, chatId, text) },
    ],
    // No confident create_task / create_client → safe fallback (NO CRM write).
    aiFallback: async () => {
      await send(
        chatId,
        'Я распознал текст, но не уверен, какое CRM-действие подготовить:\n\n' +
          text +
          '\n\nМожете сказать проще: например, «создай клиента…» или «создай задачу…»',
      )
      return true
    },
    onError: (owner, err) => console.error(`[telegram-bot] voice draft handler "${owner}" failed:`, err && err.message),
  })
  return routed.owner === 'voice_task' ? 'task_draft' : routed.owner === 'voice_lead' ? 'lead_draft' : 'fallback'
}

const COMMAND_MENU = [
  '/add_client Имя +79001234567 — добавить клиента',
  '/today — что важно сегодня',
  '/mydeals — мои сделки',
  '/rent — арендаторы с действиями',
  '/stats — статистика за месяц',
  '/lead — добавить лида пошагово',
].join('\n')

async function sendConnectedMenu(chatId) {
  await send(chatId, CONNECTED_TEXT, MAIN_REPLY_KEYBOARD)
  const dashLink = buildAppLink('/app/dashboard')
  const miniAppLink = buildMiniAppLink()
  if (miniAppLink || dashLink) {
    const buttons = []
    if (miniAppLink) buttons.push([{ text: '📱 Открыть Mini App', web_app: { url: miniAppLink } }])
    if (dashLink) buttons.push([{ text: '🌐 Открыть полную версию', url: dashLink }])
    await send(chatId, 'Открыть Comisio:', { reply_markup: { inline_keyboard: buttons } })
  }
}

async function handleAiBalance(chatId) {
  try {
    const data = await crm(`/telegram/bot/ai-balance?chatId=${encodeURIComponent(chatId)}`)
    if (data.isAiBlocked) {
      await send(chatId, '🔴 <b>Comisio Coins</b>\n\nAI временно отключён для аккаунта.')
      return
    }
    const lines = [
      '🪙 <b>Comisio Coins</b>',
      '',
      `Осталось: <b>${data.monthlyRemaining}</b>`,
      `В тарифе: <b>${data.monthlyUsed} / ${data.monthlyLimit}</b>`,
    ]
    if (data.purchasedBalance > 0) {
      lines.push(`Купленные: <b>${data.purchasedBalance}</b>`)
    }
    if (data.resetInDays > 0) {
      lines.push(`Обновятся: через ${data.resetInDays} дн.`)
    }
    // AI-HINTS-1: policy reminder. Mirrors the 3-state invariant locked by the
    // 1G.5/1G.6 backend tests — copy-only, no behaviour change here.
    lines.push('')
    lines.push('<i>AI Coin списывается только при успешном распознавании. Если AI не смог разобрать текст, списания не будет.</i>')
    await send(chatId, lines.join('\n'))
  } catch (err) {
    // messageForError on the backend translates TELEGRAM_NOT_LINKED to Russian before returning,
    // so we must check for both the raw code and the translated string.
    if (err.message && (err.message.includes('TELEGRAM_NOT_LINKED') || err.message.includes('не привязан'))) {
      await send(chatId, '❌ Telegram ещё не привязан к Comisio. Используйте /start для подключения.')
    } else {
      console.error('[telegram-bot] /ai_balance failed:', err)
      await send(chatId, 'Баланс Comisio Coins временно недоступен. Попробуйте позже.')
    }
  }
}

async function isChatLinked(chatId) {
  try {
    const result = await crm(`/telegram/bot/status?chatId=${encodeURIComponent(chatId)}`)
    return result.linked === true
  } catch (err) {
    console.error('[/start] status check failed:', err.message)
    return false
  }
}

async function handleStart(message) {
  const chatId = String(message.chat.id)
  const parts = textOf(message).split(/\s+/)
  const linkToken = parts[1]

  if (!linkToken) {
    const linked = await isChatLinked(chatId)
    if (linked) {
      await sendConnectedMenu(chatId)
    } else {
      await send(chatId, 'Откройте CRM: <b>Настройки → Уведомления → Telegram-бот</b>, создайте код и отправьте команду вида:\n\n<code>/start RIELT-XXXXXX</code>')
    }
    return
  }

  try {
    await crm('/telegram/bot/link', {
      method: 'POST',
      body: JSON.stringify({
        token: linkToken,
        chatId,
        ...userFromMessage(message),
      }),
    })
    await sendConnectedMenu(chatId)
  } catch (err) {
    console.error('[telegram-bot] start failed:', err)
    await send(chatId, `❌ ${getUserFriendlyError(err, 'start')}`)
  }
}

async function handleLeadStart(chatId) {
  showingStates.delete(chatId)
  rejectionStates.delete(chatId)
  leadConfirmStates.delete(chatId)
  aiInputStates.delete(chatId)
  await send(chatId, '➕ <b>Добавить лида</b>\n\nВыберите способ:', {
    reply_markup: {
      inline_keyboard: [
        [{ text: '📝 По шагам', callback_data: 'lead:mode:manual' }],
        [{ text: '🤖 Вставить описание (AI)', callback_data: 'lead:mode:ai' }],
      ],
    },
  })
}

async function handleLeadStep(message) {
  const chatId = String(message.chat.id)
  const state = leadStates.get(chatId)
  if (!state) return false

  const step = leadSteps[state.step]
  const rawValue = textOf(message)

  const value = step.required ? (rawValue.trim() || null) : normalizeSkip(rawValue)

  if (step.required && !value) {
    await send(chatId, `Это поле обязательно. ${step.question}`, {
      reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'lead:cancel' }]] },
    })
    return true
  }

  state.data[step.key] = value
  state.step++

  if (state.step < leadSteps.length) {
    await askLeadStep(chatId, state)
    return true
  }

  leadStates.delete(chatId)
  await showLeadConfirmation(chatId, state.data)
  return true
}

function parseShowingDate(input) {
  const value = input.trim()
  const isoLike = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/)
  if (isoLike) return `${isoLike[1]}-${isoLike[2]}-${isoLike[3]}T${isoLike[4]}:${isoLike[5]}:00+03:00`

  const ruLike = value.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\s+(\d{1,2}):(\d{2})$/)
  if (ruLike) {
    const year = ruLike[3] || String(new Date().getFullYear())
    const day = ruLike[1].padStart(2, '0')
    const month = ruLike[2].padStart(2, '0')
    const hour = ruLike[4].padStart(2, '0')
    return `${year}-${month}-${day}T${hour}:${ruLike[5]}:00+03:00`
  }

  const parsed = new Date(value)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  return null
}

async function handleShowingStep(message) {
  const chatId = String(message.chat.id)
  const state = showingStates.get(chatId)
  if (!state) return false

  const scheduledAt = parseShowingDate(textOf(message))
  if (!scheduledAt) {
    await send(chatId, 'Не понял дату. Напишите, например: <code>15.05 19:30</code> или <code>2026-05-15 19:30</code>.')
    return true
  }

  showingStates.delete(chatId)
  const deal = await crm('/telegram/bot/showings', {
    method: 'POST',
    body: JSON.stringify({
      chatId,
      dealId: state.dealId,
      scheduledAt,
      notes: 'Показ запланирован из Telegram',
    }),
  })

  await send(chatId, `Показ запланирован.\n\nСделка: <b>${deal.title}</b>\nЭтап: <b>${stageLabels[deal.pipelineStage] || deal.pipelineStage}</b>`, dealKeyboard(deal.id, buildAppLink(`/app/deals/${deal.id}`)))
  return true
}

async function handleRejectionStep(message) {
  const chatId = String(message.chat.id)
  const state = rejectionStates.get(chatId)
  if (!state) return false

  rejectionStates.delete(chatId)
  const reason = textOf(message).slice(0, 500) || 'Причина не указана'
  const deal = await crm('/telegram/bot/rent-action', {
    method: 'POST',
    body: JSON.stringify({ chatId, dealId: state.dealId, action: 'reject', reason }),
  })
  await send(chatId, `Отказ сохранен.\n\n<b>${deal.title}</b>\nПричина: ${reason}`)
  return true
}

function countLeadFields(parsed) {
  return [parsed.name, parsed.phone, parsed.budget_max, parsed.district, parsed.rooms, parsed.move_date, parsed.pets]
    .filter(Boolean).length
}

function buildLeadCardLines(parsed, { isFallback = false, sourceLabel = null, isLowData = false } = {}) {
  const lines = []
  lines.push(isFallback ? '📝 <b>Черновик по шаблону</b>' : '🤖 <b>Распознано AI</b>')
  if (sourceLabel) lines.push(`<i>${sourceLabel}</i>`)
  if (isFallback) lines.push('<i>AI сейчас недоступен, поэтому я распознал только очевидные поля. Coin не списан — проверьте перед сохранением.</i>')
  lines.push('')
  lines.push(`Имя: ${parsed.name || 'не найдено'}`)
  lines.push(`Телефон: ${parsed.phone || 'не найден'}`)
  lines.push(`Бюджет: ${parsed.budget_max ? `${money(parsed.budget_max)} руб.` : 'не найден'}`)
  lines.push(`Район: ${parsed.district || 'не найден'}`)
  lines.push(`Комнат: ${parsed.rooms || 'не указано'}`)
  lines.push(`Заезд: ${parsed.move_date || 'не указан'}`)
  lines.push(`Животные: ${parsed.pets ? 'да' : 'нет'}`)
  if (isLowData) lines.push('\n⚠️ Данных мало — лучше нажать «Изменить».')
  return lines.join('\n')
}

async function handleFreeTextLead(message) {
  const chatId = String(message.chat.id)
  const rawText = textOf(message)
  if (!rawText || rawText.startsWith('/')) return false

  const result = await crm('/telegram/bot/parse-lead', {
    method: 'POST',
    body: JSON.stringify({ chatId, text: rawText }),
  })

  if (result.aiSkipped) {
    aiInputStates.delete(chatId)
    await send(chatId, '🪙 Недостаточно Comisio Coins для AI-парсинга.\nПополните баланс или создайте лида вручную: /lead')
    return true
  }

  aiInputStates.delete(chatId)
  const key = `${Date.now()}`
  aiLeadStates.set(key, { chatId, rawText, parsed: result.parsed })
  const parsed = result.parsed || {}
  const isFallback = !result.aiUsed
  const isLowData = isFallback && countLeadFields(parsed) < 2
  await send(chatId, buildLeadCardLines(parsed, { isFallback, isLowData }), aiConfirmKeyboard(key))

  return true
}

function detectForwardedSource(message) {
  const isForwarded = !!(
    message.forward_from ||
    message.forward_sender_name ||
    message.forward_origin ||
    message.forward_from_chat ||
    message.forward_date
  )

  if (!isForwarded) return { source: 'direct_text', sourceMeta: undefined }

  const sourceMeta = {}
  if (message.forward_from) {
    sourceMeta.forwardFromUserId = message.forward_from.id
    if (message.forward_from.username) sourceMeta.forwardFromUserName = message.forward_from.username
  }
  if (message.forward_sender_name) {
    sourceMeta.forwardSenderName = message.forward_sender_name
  }
  if (message.forward_origin) {
    sourceMeta.forwardOriginType = message.forward_origin.type
    if (message.forward_origin.sender_user_name) {
      sourceMeta.forwardFromUserName = sourceMeta.forwardFromUserName || message.forward_origin.sender_user_name
    }
  }
  if (message.forward_from_chat) {
    sourceMeta.forwardFromChatId = message.forward_from_chat.id
    if (message.forward_from_chat.title) sourceMeta.forwardFromChatTitle = message.forward_from_chat.title
  }

  return { source: 'forwarded_text', sourceMeta: Object.keys(sourceMeta).length ? sourceMeta : undefined }
}

async function handleIntakeLead(message) {
  const chatId = String(message.chat.id)
  const rawText = (message.text || '').trim()
  if (!rawText || rawText.startsWith('/')) return false
  currentRoute = { routeResult: 'ai_fallback_used' } // TELEGRAM-INBOX-EVENT-LOG-1 (AI fallback owns this message)

  const { sourceMeta } = detectForwardedSource(message)

  // TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — ask the backend to classify (balance-gated;
  // the provider runs in the backend, never here).
  const { aiSkipped, classification } = await classifyIntent(chatId, rawText)
  if (aiSkipped) {
    await send(chatId, '🪙 Недостаточно Comisio Coins для AI-парсинга.\nПополните баланс или создайте лида вручную: /lead')
    return true
  }

  // Draft-only AI fallback: the module can ONLY produce a confirm-gated draft or a
  // clarification — it never writes to the CRM. The lead draft reuses the existing
  // aiLeadStates + aiConfirmKeyboard confirm card (save → /telegram/bot/parsed-leads).
  return runAiIntentFallback({
    text: rawText,
    classify: async () => classification,
    handlers: {
      createLeadDraft: async (payload, { intro }) => {
        // AI-FALLBACK-LEAD-DEDUPE-1 — run the SAME dedupe as the deterministic lead flow
        // BEFORE any new-client write. The AI fallback only reaches here with name+phone
        // (hasLeadRequiredFields), so search existing clients first (phone → name).
        const dupeCandidates = await resolveLeadDupeCandidates({ crm, chatId, phone: payload.phone, fullName: payload.name })
        if (dupeCandidates.length >= 1) {
          // Existing client(s) → route into the SHARED confirm-gated parse_lead draft so a
          // SINGLE match attaches a follow-up (no duplicate) and MULTIPLE asks ambiguity —
          // identical to the deterministic flow. Never writes before confirmation.
          const parsedLead = {
            fullName: payload.name,
            phone: payload.phone,
            intent: payload.dealType || null,
            intentLabel: null,
            budget: payload.budget_max ?? null,
            budgetLabel: payload.budgetRaw || null,
            propertyType: null,
            rooms: payload.rooms ?? null,
            area: null,
            notes: payload.comment || null,
            rawText,
            source: payload.source || 'telegram_ai_fallback',
            sourceLabel: payload.sourceLabel || 'AI fallback',
            sourceTextPreview: payload.sourceTextPreview || null,
            confidence: typeof payload.confidence === 'number' ? payload.confidence : 0.6,
            missingFields: [],
          }
          currentRoute = { routeResult: 'draft_created' }
          await sendParseLeadDraft(message, chatId, parsedLead, dupeCandidates, { parserSource: 'ai' })
          return
        }
        // No existing client → preserve the current AI fallback new-lead card (no regression).
        const key = `${Date.now()}`
        const parsed = { ...payload, sourceMeta }
        aiLeadStates.set(key, { chatId, rawText, parsed })
        currentRoute = { routeResult: 'draft_created', draftId: key }
        const isLowData = countLeadFields(parsed) < 2
        const card = buildLeadCardLines(parsed, { sourceLabel: payload.sourceLabel || 'AI fallback', isLowData })
        await send(chatId, `${intro}\n\n${card}`, aiConfirmKeyboard(key))
      },
      // AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — a useful partial lead (enough commercial signals, but
      // not a clean name+phone): show the rich "🧠 ИИ-анализ" card + confirm-gated buttons. The
      // card text IS the message; the payload is already in the canonical lead shape, so confirm
      // (✅ Создать лида) reuses the SAME /telegram/bot/parsed-leads save path. NO write here.
      createPartialLeadDraft: async (payload, { card }) => {
        const key = `${Date.now()}`
        // AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — preserve the AI origin so a follow-up never
        // downgrades the card to ⚡; the typo path also carries lowConfidence:true.
        const parsed = { ...payload, sourceMeta, parserSource: 'ai' }
        // LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — mark this as a low-confidence draft and remember it per
        // chat so a follow-up message patches it (instead of a generic re-clarification).
        aiLeadStates.set(key, { chatId, rawText, parsed, lowconf: true })
        activeLeadDraftByChat.set(chatId, key)
        currentRoute = { routeResult: 'draft_created', draftId: key }
        await send(chatId, card, aiLeadDraftKeyboard(key))
      },
      sendClarification: async (text) => {
        currentRoute = { routeResult: 'clarification_sent' }
        await send(chatId, text)
      },
    },
  })
}

async function handleToday(chatId) {
  try {
    const data = await crm(`/telegram/bot/today?chatId=${encodeURIComponent(chatId)}`)
    const {
      showingsToday = [],
      showingsTomorrow = [],
      overdueTasks = [],
      tasksToday = [],
      staleDeals = [],
      stuckDeals = [],
    } = data

    const appLink = buildAppLink('/app/dashboard')
    const miniAppLink = buildMiniAppLink()
    const navButtons = []
    if (appLink) navButtons.push([{ text: '🌐 Открыть Comisio', url: appLink }])
    if (miniAppLink) navButtons.push([{ text: '📱 Mini App', web_app: { url: miniAppLink } }])
    const navMarkup = navButtons.length ? { reply_markup: { inline_keyboard: navButtons } } : {}

    const isEmpty =
      showingsToday.length === 0 &&
      showingsTomorrow.length === 0 &&
      overdueTasks.length === 0 &&
      tasksToday.length === 0 &&
      staleDeals.length === 0 &&
      stuckDeals.length === 0

    if (isEmpty) {
      await send(chatId, '✅ <b>Всё спокойно</b>\n\nНа сегодня задач, показов и горящих дел нет.\n\nДобавить лида: /lead', navMarkup)
      return
    }

    const lines = ['🔥 <b>Что горит сегодня</b>']

    if (showingsToday.length) {
      lines.push('\n🏠 <b>Показы сегодня</b>')
      showingsToday.slice(0, 3).forEach(s => {
        const who = s.clientName || s.dealTitle || 'Клиент'
        const where = s.address ? ` · ${s.address}` : ''
        lines.push(`• ${formatTime(s.scheduledAt)} · ${who}${where}`)
      })
      if (showingsToday.length > 3) lines.push(`  …ещё ${showingsToday.length - 3}`)
    }

    if (showingsTomorrow.length) {
      lines.push('\n🗓 <b>Показы завтра</b>')
      showingsTomorrow.slice(0, 3).forEach(s => {
        const who = s.clientName || s.dealTitle || 'Клиент'
        const where = s.address ? ` · ${s.address}` : ''
        lines.push(`• ${formatTime(s.scheduledAt)} · ${who}${where}`)
      })
      if (showingsTomorrow.length > 3) lines.push(`  …ещё ${showingsTomorrow.length - 3}`)
    }

    if (overdueTasks.length) {
      lines.push('\n⚠️ <b>Просроченные задачи</b>')
      overdueTasks.slice(0, 3).forEach(t => {
        const deal = t.dealTitle ? ` [${t.dealTitle}]` : ''
        const age = t.daysOverdue > 0 ? ` — ${t.daysOverdue} дн.` : ''
        lines.push(`• ${t.title}${deal}${age}`)
      })
      if (overdueTasks.length > 3) lines.push(`  …ещё ${overdueTasks.length - 3}`)
    }

    if (tasksToday.length) {
      lines.push('\n📋 <b>Задачи сегодня</b>')
      tasksToday.slice(0, 3).forEach(t => {
        const deal = t.dealTitle ? ` [${t.dealTitle}]` : ''
        lines.push(`• ${t.title}${deal}`)
      })
      if (tasksToday.length > 3) lines.push(`  …ещё ${tasksToday.length - 3}`)
    }

    if (staleDeals.length) {
      lines.push('\n📞 <b>Без контакта 3+ дней</b>')
      staleDeals.slice(0, 3).forEach(d => {
        const who = d.clientName || d.dealTitle
        const stage = stageLabels[d.stage] || d.stage
        lines.push(`• ${who} · ${stage} · ${d.daysSinceUpdate} дн.`)
      })
      if (staleDeals.length > 3) lines.push(`  …ещё ${staleDeals.length - 3}`)
    }

    if (stuckDeals.length) {
      lines.push('\n🤔 <b>Зависшие сделки 7+ дней</b>')
      stuckDeals.slice(0, 3).forEach(d => {
        const who = d.clientName || d.dealTitle
        const stage = stageLabels[d.stage] || d.stage
        lines.push(`• ${who} · ${stage} · ${d.daysSinceUpdate} дн.`)
      })
      if (stuckDeals.length > 3) lines.push(`  …ещё ${stuckDeals.length - 3}`)
    }

    await send(chatId, lines.join('\n'), navMarkup)
  } catch (err) {
    console.error('[telegram-bot] /today failed:', err)
    await send(chatId, `❌ ${getUserFriendlyError(err, 'today')}`)
  }
}

async function handleRentList(chatId) {
  try {
    const deals = await crm(`/telegram/bot/rent-deals?chatId=${encodeURIComponent(chatId)}`)
    if (!deals.length) {
      await send(chatId, 'Активных арендных сделок нет. Добавьте лида через /lead.')
      return
    }

    const visible = deals.slice(0, 5)
    const rest = deals.length - visible.length

    const lines = [`🏘 <b>Активные арендаторы: ${deals.length}</b>`, '']
    visible.forEach((deal, i) => {
      const budget = deal.amount ? `${money(deal.amount)} ₽` : 'бюджет не указан'
      lines.push(`${i + 1}. ${deal.clientName} · ${stageLabels[deal.pipelineStage] || deal.pipelineStage} · ${budget}`)
    })
    if (rest > 0) lines.push(`\n…и ещё ${rest}`)
    lines.push('\n<b>Выберите сделку:</b>')

    const buttons = visible.map((deal, i) => [
      { text: `${i + 1}. ${(deal.clientName || 'Клиент').split(' ')[0]}`, callback_data: `rentlist:${deal.id}` },
    ])

    await send(chatId, lines.join('\n'), { reply_markup: { inline_keyboard: buttons } })
  } catch (err) {
    console.error('[telegram-bot] /rent failed:', err)
    await send(chatId, `❌ ${getUserFriendlyError(err, 'rent')}`)
  }
}

function dealDetailKeyboard(dealId) {
  const link = buildAppLink(`/app/deals/${dealId}`)
  const rows = [
    [{ text: 'Созвон назначен', callback_data: `stage:${dealId}:call` }, { text: 'Запланировать показ', callback_data: `showing:${dealId}` }],
    [{ text: 'Понравилось', callback_data: `rent:${dealId}:showing_liked` }, { text: 'Готов к депозиту', callback_data: `rent:${dealId}:ready_deposit` }],
    [{ text: 'В договор', callback_data: `rent:${dealId}:to_contract` }, { text: 'Заселён', callback_data: `rent:${dealId}:move_in` }],
    [{ text: 'Отказ', callback_data: `rent:${dealId}:reject` }],
  ]
  if (link) rows.push([{ text: '🌐 Открыть в Comisio', url: link }])
  rows.push([{ text: '← Назад к списку', callback_data: 'rentback:list' }])
  return keyboard(rows)
}

async function handleCallback(callback) {
  const chatId = String(callback.message.chat.id)
  const data = callback.data || ''
  const [type, dealId] = data.split(':')

  // TELEGRAM-DRAFT-ACTION-FLOW-1 + TELEGRAM-DRAFT-PERSISTENCE-1 — confirm/edit/cancel
  // for an action draft. Namespaced `draft:<action>:<draftId>`; safe-parsed. The
  // CRM write happens server-side: confirm is an ATOMIC exactly-once claim on the
  // DURABLE store (backend), so a double-tap / Telegram retry / post-restart button
  // never double-writes. Cancel transitions pending→cancelled durably. Edit is a
  // placeholder. An old in-memory id from before persistence resolves to a safe
  // "not found / expired" message.
  if (type === 'draft') {
    const parsed = parseDraftCallback(data)
    if (!parsed) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Некорректное действие.' })
      return
    }
    // Ambiguity guard: a pre-resolution (in-memory, not yet persisted) draft must
    // resolve its entity link before any confirm.
    if (parsed.action === 'confirm') {
      const pending = draftStore.get(parsed.draftId)
      if (pending && pending.status === DRAFT_STATUS.AWAITING && hasPendingAmbiguity(pending)) {
        const state = pending.payload._ambiguity
        await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Сначала выберите вариант.' })
        await send(chatId, renderAmbiguousLinkingMessage(state), buildAmbiguousLinkingKeyboard({ draftId: pending.id, state }))
        return
      }
    }
    let message
    try {
      if (parsed.action === 'confirm') {
        const res = await draftClient.confirm(parsed.draftId, chatId) // atomic exactly-once + server-side execute
        message = (res && res.message) || 'Готово.'
      } else if (parsed.action === 'cancel') {
        const res = await draftClient.cancel(parsed.draftId, chatId)
        message = (res && res.message) || 'Черновик отменён.'
      } else if (parsed.action === 'enrich') {
        // AI-DRAFT-ENRICHMENT-1 — REAL AI enrichment of the existing lead draft. Sends ONLY compact
        // draft fields to the backend /bot/enrich-lead route (provider runs + ledgers via
        // lead_parsing); analysis ONLY — the draft stays intact and confirm-gated, no CRM write.
        // Provider/backend failure → honest "unavailable" message (never a fake 🧠 card).
        const enrichDraft = draftStore.get(parsed.draftId)
        if (!enrichDraft) {
          message = ENRICH_COPY.draftGone
        } else {
          // AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — capture the error so 404/401/5xx/network
          // map to distinct copy. The draft is never overwritten; its confirm buttons stay above.
          let enrichResp = null
          let enrichErr = null
          try {
            enrichResp = await crm('/telegram/bot/enrich-lead', {
              method: 'POST',
              body: JSON.stringify({ chatId, draft: buildEnrichRequest(enrichDraft.payload) }),
            })
          } catch (err) {
            console.error('[telegram-bot] draft enrich failed:', err.message)
            enrichErr = err
          }
          message = messageFromEnrichOutcome(enrichResp, enrichErr)
        }
      } else {
        message = handleDraftEdit(draftStore, parsed.draftId).message // edit placeholder (no write)
      }
    } catch (err) {
      console.error('[telegram-bot] draft action failed:', err.message)
      message = 'Черновик не найден или устарел. Отправьте запрос заново.'
    }
    await tg('answerCallbackQuery', { callback_query_id: callback.id })
    await send(chatId, message)
    // TELEGRAM-INBOX-EVENT-LOG-1 — log the draft callback outcome (best-effort).
    await recordInbox({ callback, handler: `callback_${parsed.action}`, routeResult: 'crm_write_requested', draftId: parsed.draftId })
    return
  }

  // TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1 — resolve a pending-flow conflict:
  // `pending:replace_confirm|replace_continue|replace_cancel:<conflictId>`.
  if (type === 'pending') {
    const parsed = parsePendingCallback(data)
    if (!parsed) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Некорректное действие.' })
      return
    }
    const conflict = pendingConflicts.get(parsed.conflictId)
    if (!conflict) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      await send(chatId, 'Действие устарело. Отправьте запрос заново.')
      return
    }
    pendingConflicts.remove(conflict.id)
    if (parsed.action === 'replace_confirm') {
      // Cancel the old pending flow, then re-run the stored new message through the
      // normal single-owner router (no old flow remains → no duplicate handling).
      // PENDING-ACTION-NEW-MESSAGE-UX-1 — also cancel a pending ambiguity draft so "process new"
      // truly clears the old action (no orphaned confirmable draft, no duplicate entity).
      const oldAmbiguityDraftId = pendingAmbiguityByChat.get(chatId)
      if (oldAmbiguityDraftId) handleDraftCancel(draftStore, oldAmbiguityDraftId)
      // LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — also drop an active low-confidence lead draft so the new
      // message is parsed fresh (no patch into the old draft, no orphaned confirmable card).
      const oldLeadKey = activeLeadDraftByChat.get(chatId)
      if (oldLeadKey) { aiLeadStates.delete(oldLeadKey); activeLeadDraftByChat.delete(chatId) }
      clearAllPendingFlows(chatId)
      pendingAmbiguityByChat.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      await handleMessage({ chat: { id: Number(chatId) || chatId }, from: callback.from, text: conflict.originalText })
      return
    }
    if (parsed.action === 'replace_continue') {
      // Keep the old pending action; remind what input is expected. For a pending ambiguity draft,
      // re-show its choose keyboard so the user can finish it with the existing buttons.
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      const keepDraftId = pendingAmbiguityByChat.get(chatId)
      const keepDraft = keepDraftId ? draftStore.get(keepDraftId) : null
      if (keepDraft && keepDraft.status === DRAFT_STATUS.AWAITING && hasPendingAmbiguity(keepDraft)) {
        const state = keepDraft.payload._ambiguity
        await send(chatId, `${reminderForPendingFlow(conflict.pendingType)}\n\n${renderAmbiguousLinkingMessage(state)}`, buildAmbiguousLinkingKeyboard({ draftId: keepDraft.id, state }))
      } else {
        await send(chatId, reminderForPendingFlow(conflict.pendingType))
      }
      return
    }
    // replace_cancel — keep the pending action, do NOT process the new text.
    await tg('answerCallbackQuery', { callback_query_id: callback.id })
    await send(chatId, 'Хорошо, оставил прошлое действие без изменений.')
    return
  }

  // PROPERTY-CREATE-DRAFT-1 — property draft confirm/edit/cancel: `prop:create|edit|cancel:<key>`.
  // create is HONEST: there is no bot-side property-create endpoint yet, so it never fakes a write.
  if (type === 'prop') {
    const parsedCb = parsePropertyCallback(data)
    if (!parsedCb) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Некорректное действие.' })
      return
    }
    const state = propertyDraftStates.get(parsedCb.key)
    if (!state || state.chatId !== chatId) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Черновик устарел.' })
      await send(chatId, 'Черновик объекта устарел. Отправьте запрос заново.')
      return
    }
    if (parsedCb.action === 'edit') {
      propertyDraftStates.delete(parsedCb.key)
      if (activePropertyDraftByChat.get(chatId) === parsedCb.key) activePropertyDraftByChat.delete(chatId)
      pendingPropertyPriceByChat.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      await send(chatId, 'Отправьте исправленный текст объекта, например: «Добавь объект: 2к, 64 м2, 8.4 млн, центр, 9 этаж».')
      return
    }
    if (parsedCb.action === 'cancel') {
      propertyDraftStates.delete(parsedCb.key)
      if (activePropertyDraftByChat.get(chatId) === parsedCb.key) activePropertyDraftByChat.delete(chatId)
      pendingPropertyPriceByChat.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Отменено' })
      await send(chatId, 'Черновик объекта отменён. Ничего не сохранено.')
      return
    }
    // TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — resolve a suspicious rent price (no CRM write, no AI).
    if (parsedCb.action === 'rentok') {
      state.parsed = confirmRentPrice(state.parsed)
      propertyDraftStates.set(parsedCb.key, state)
      if (activePropertyDraftByChat.get(chatId) === parsedCb.key) activePropertyDraftByChat.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Цена подтверждена' })
      await send(chatId, renderPropertyCard(state.parsed), propertyDraftKeyboard(parsedCb.key))
      return
    }
    if (parsedCb.action === 'tosale') {
      state.parsed = convertDraftToSale(state.parsed)
      propertyDraftStates.set(parsedCb.key, state)
      if (activePropertyDraftByChat.get(chatId) === parsedCb.key) activePropertyDraftByChat.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Изменено на продажу' })
      await send(chatId, renderPropertyCard(state.parsed), propertyDraftKeyboard(parsedCb.key))
      return
    }
    if (parsedCb.action === 'fixprice') {
      pendingPropertyPriceByChat.set(chatId, parsedCb.key)
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      await send(chatId, 'Отправьте новую цену, например: «120к в месяц» или «12 млн».')
      return
    }
    // create — TELEGRAM-PROPERTY-CREATE-CONFIRM-1: real CRM write, ONLY on this explicit tap. The
    // backend resolves the owner from chatId (userId in the payload would be ignored).
    // TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — a suspicious rent price must be acknowledged first:
    // intercept create and re-show the warning instead of writing.
    if (state.parsed.rentPriceNeedsConfirmation && !state.parsed.rentPriceConfirmed) {
      activePropertyDraftByChat.set(chatId, parsedCb.key)
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Сначала проверьте цену аренды' })
      await send(chatId, renderPropertyCard(state.parsed), rentSanityKeyboard(parsedCb.key))
      return
    }
    if (propertyCreateInFlight.has(parsedCb.key)) {
      // Anti double-tap: a create for this draft is already running → no second write.
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Уже создаётся…' })
      return
    }
    propertyCreateInFlight.add(parsedCb.key)
    await tg('answerCallbackQuery', { callback_query_id: callback.id })
    let resp = null
    let createErr = null
    try {
      resp = await crm('/telegram/bot/parsed-properties', {
        method: 'POST',
        body: JSON.stringify({ chatId, draftId: parsedCb.key, draft: state.parsed, rawText: state.parsed.rawText }),
      })
    } catch (err) {
      createErr = err
    } finally {
      propertyCreateInFlight.delete(parsedCb.key)
    }
    // Consume the draft ONLY on a real success; keep it on any failure so the user can fix & retry.
    if (resp && resp.ok === true) {
      propertyDraftStates.delete(parsedCb.key)
      if (activePropertyDraftByChat.get(chatId) === parsedCb.key) activePropertyDraftByChat.delete(chatId)
    }
    await send(chatId, messageFromPropertyCreateOutcome(resp, createErr))
    return
  }

  // TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1 — resolve an ambiguous entity link
  // for ANY draft: `link:select|none|cancel:<draftId>:<entityType>[:<candidateId>]`.
  // Sets the chosen entity on the draft (no silent link), then shows the normal
  // confirm keyboard. cancel = cancel the whole draft (safer/consistent).
  if (type === 'link') {
    const sel = parseLinkCallback(data)
    if (!sel) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Некорректное действие.' })
      return
    }
    const draft = draftStore.get(sel.draftId)
    if (!draft || draft.status !== DRAFT_STATUS.AWAITING) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Черновик устарел. Отправьте запрос заново.' })
      return
    }
    if (sel.action === 'cancel') {
      handleDraftCancel(draftStore, sel.draftId)
      pendingAmbiguityByChat.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      await send(chatId, 'Черновик отменён.')
      return
    }
    const res = applyAmbiguousSelection(draft, {
      entityType: sel.entityType,
      selectedId: sel.action === 'none' ? 'none' : sel.candidateId,
    })
    if (!res.ok) {
      // Invalid candidate / stale ambiguity → re-render the choose prompt if still pending.
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Выберите вариант из списка.' })
      if (hasPendingAmbiguity(draft)) {
        const state = draft.payload._ambiguity
        await send(chatId, renderAmbiguousLinkingMessage(state), buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }))
      }
      return
    }
    pendingAmbiguityByChat.delete(chatId) // ambiguity resolved
    await tg('answerCallbackQuery', { callback_query_id: callback.id })
    // TELEGRAM-DRAFT-PERSISTENCE-1 — entity now resolved → persist the durable draft + show confirm.
    await sendDurableDraftConfirm(chatId, draft)
    return
  }

  if (type === 'lead') {
    if (dealId === 'mode') {
      const value = data.split(':')[2]
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      if (value === 'manual') {
        await askLeadStep(chatId, { step: 0, data: {} })
      } else if (value === 'ai') {
        aiInputStates.add(chatId)
        await send(chatId, '🤖 <b>AI-парсинг</b>\n\nВставьте описание клиента — бюджет, район, комнаты, даты, пожелания.\n\nОтправьте /cancel чтобы выйти.')
      }
      return
    }

    if (dealId === 'skip') {
      const state = leadStates.get(chatId)
      if (!state) {
        await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Сессия устарела. Начните заново с /lead.' })
        return
      }
      state.data[leadSteps[state.step].key] = null
      state.step++
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Пропущено' })
      if (state.step < leadSteps.length) {
        await askLeadStep(chatId, state)
      } else {
        leadStates.delete(chatId)
        await showLeadConfirmation(chatId, state.data)
      }
      return
    }

    if (dealId === 'cancel') {
      leadStates.delete(chatId)
      leadConfirmStates.delete(chatId)
      leadPhoneStates.delete(chatId)
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Отменено' })
      await send(chatId, 'Создание лида отменено.', MAIN_REPLY_KEYBOARD)
      return
    }

    if (dealId === 'create') {
      const pendingData = leadConfirmStates.get(chatId)
      if (!pendingData) {
        await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Сессия устарела. Начните заново с /lead.' })
        return
      }

      if (!pendingData.phone) {
        leadConfirmStates.delete(chatId)
        leadPhoneStates.set(chatId, pendingData)
        await tg('answerCallbackQuery', { callback_query_id: callback.id, text: '' })
        await send(chatId, 'Укажите телефон клиента для сохранения:\n\nФормат: <code>+79001234567</code>', {
          reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'lead:cancel' }]] },
        })
        return
      }

      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Создаю...' })
      try {
        const rawBudget = pendingData.budget
        const budget = rawBudget ? Number(String(rawBudget).replace(/\s/g, '').replace(',', '.')) : null
        const result = await crm('/telegram/bot/leads', {
          method: 'POST',
          body: JSON.stringify({
            chatId,
            fullName: pendingData.fullName,
            phone: pendingData.phone,
            budget: budget && !Number.isNaN(budget) ? budget : null,
            area: pendingData.area || null,
            residents: pendingData.residents || null,
            pets: pendingData.pets || null,
            moveInDate: pendingData.moveInDate || null,
            notes: pendingData.notes || null,
          }),
        })
        leadConfirmStates.delete(chatId)
        await send(
          chatId,
          `✅ Лид создан!\n\n<b>${result.client.fullName}</b>\nСтатус: Горячий 🔥\nБюджет: ${result.deal.amount ? `${money(result.deal.amount)} ₽/мес` : '—'}\nЭтап: ${stageLabels[result.deal.pipelineStage] || result.deal.pipelineStage}`,
          dealKeyboard(result.deal.id, buildAppLink(`/app/deals/${result.deal.id}`)),
        )
      } catch (err) {
        console.error('[telegram-bot] lead:create failed:', err)
        if (isPhoneError(err)) {
          const draft = leadConfirmStates.get(chatId)
          leadConfirmStates.delete(chatId)
          leadPhoneStates.set(chatId, draft || pendingData)
          await send(chatId, '❌ Неверный формат телефона.\n\nВведите номер ещё раз:', {
            reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'lead:cancel' }]] },
          })
        } else {
          leadConfirmStates.delete(chatId)
          await send(chatId, `❌ ${getUserFriendlyError(err, 'lead')}`, MAIN_REPLY_KEYBOARD)
        }
      }
      return
    }

    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: '' })
    return
  }

  if (type === 'rentlist' && dealId) {
    const deals = await crm(`/telegram/bot/rent-deals?chatId=${encodeURIComponent(chatId)}`)
    const deal = deals.find(d => String(d.id) === String(dealId))
    if (!deal) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Сделка не найдена' })
      return
    }
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: '' })
    const lines = [
      `<b>${deal.clientName}</b>`,
      `Этап: ${stageLabels[deal.pipelineStage] || deal.pipelineStage}`,
      `Бюджет: ${deal.amount ? `${money(deal.amount)} ₽` : 'не указан'}`,
      deal.clientPhone ? `Телефон: ${deal.clientPhone}` : null,
      deal.nextAction ? `Следующее действие: ${deal.nextAction}` : null,
    ].filter(Boolean)
    await send(chatId, lines.join('\n'), dealDetailKeyboard(deal.id))
    return
  }

  if (type === 'rentback') {
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: '' })
    await handleRentList(chatId)
    return
  }

  // restore value for existing handlers that use it
  const value = data.split(':')[2]

  if (type === 'showing' && dealId) {
    showingStates.set(chatId, { dealId })
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Введите дату показа' })
    await send(chatId, 'Когда показать объект? Напишите дату и время, например:\n<code>15.05 19:30</code>')
    return
  }

  if (type === 'reminder' && dealId && value === 'drive') {
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Отметил' })
    await send(chatId, 'Принято. Удачного показа.')
    return
  }

  if (type === 'post' && dealId && value === 'reschedule') {
    showingStates.set(chatId, { dealId })
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Введите новую дату' })
    await send(chatId, 'Напишите новую дату и время показа:\n<code>15.05 19:30</code>')
    return
  }

  if (type === 'post' && dealId && value === 'rejected') {
    rejectionStates.set(chatId, { dealId })
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Укажите причину' })
    await send(chatId, 'Почему клиент отказался? Напишите коротко.')
    return
  }

  if (type === 'post' && dealId && (value === 'thinking' || value === 'contract')) {
    const action = value === 'thinking' ? 'showing_liked' : 'to_contract'
    const deal = await crm('/telegram/bot/rent-action', {
      method: 'POST',
      body: JSON.stringify({ chatId, dealId, action }),
    })
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Этап обновлен' })
    await send(chatId, `Готово.\n\n<b>${deal.title}</b>\nЭтап: <b>${stageLabels[deal.pipelineStage] || deal.pipelineStage}</b>`, dealKeyboard(deal.id, buildAppLink(`/app/deals/${deal.id}`)))
    return
  }

  if (type === 'ai' && dealId && value) {
    const state = aiLeadStates.get(dealId)
    if (!state || state.chatId !== chatId) {
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Карточка устарела' })
      return
    }

    // AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — "🧠 Улучшить ИИ" on a (low-confidence) AI lead
    // draft. Real enrichment via the backend route (analysis only; backend ledgers). The draft and
    // its buttons are KEPT regardless of outcome; failures map to distinguishable copy, never a fake card.
    if (value === 'enrich') {
      let enrichResp = null
      let enrichErr = null
      try {
        enrichResp = await crm('/telegram/bot/enrich-lead', {
          method: 'POST',
          body: JSON.stringify({ chatId, draft: buildEnrichRequest(state.parsed) }),
        })
      } catch (err) {
        console.error('[telegram-bot] ai-draft enrich failed:', err.message)
        enrichErr = err
      }
      await tg('answerCallbackQuery', { callback_query_id: callback.id })
      await send(chatId, messageFromEnrichOutcome(enrichResp, enrichErr)) // draft kept; no overwrite
      return
    }

    if (value === 'edit') {
      aiLeadStates.delete(dealId)
      if (activeLeadDraftByChat.get(chatId) === dealId) activeLeadDraftByChat.delete(chatId) // LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Открыл ручной ввод' })
      await handleLeadStart(chatId)
      return
    }

    // AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — ❌ Отмена on the partial-lead card: drop the draft, no write.
    if (value === 'cancel') {
      aiLeadStates.delete(dealId)
      if (activeLeadDraftByChat.get(chatId) === dealId) activeLeadDraftByChat.delete(chatId) // LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Отменено' })
      await send(chatId, 'Черновик отменён. Ничего не сохранено.')
      return
    }

    if (value === 'save') {
      const result = await crm('/telegram/bot/parsed-leads', {
        method: 'POST',
        body: JSON.stringify(state),
      })
      aiLeadStates.delete(dealId)
      if (activeLeadDraftByChat.get(chatId) === dealId) activeLeadDraftByChat.delete(chatId) // LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1
      await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Лид сохранен' })
      const savedPhone = state.parsed?.phone
      const phoneNote = savedPhone ? `\nТелефон: <b>${savedPhone}</b>` : '\n⚠️ Телефон не найден — добавьте в CRM.'
      await send(
        chatId,
        `Лид создан в CRM.\n\n<b>${result.client.fullName}</b>\nБюджет: <b>${money(result.deal.amount)} руб.</b>${phoneNote}`,
        dealKeyboard(result.deal.id, buildAppLink(`/app/deals/${result.deal.id}`)),
      )
      return
    }
  }

  if (type === 'stage' && dealId && value === 'call') {
    const deal = await crm('/telegram/bot/rent-stage', {
      method: 'POST',
      body: JSON.stringify({ chatId, dealId, stage: 'call' }),
    })
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Этап обновлен' })
    await send(chatId, `Сделка переведена в созвон.\n\n<b>${deal.title}</b>`, dealKeyboard(deal.id, buildAppLink(`/app/deals/${deal.id}`)))
    return
  }

  if (type === 'rent' && dealId && value) {
    const deal = await crm('/telegram/bot/rent-action', {
      method: 'POST',
      body: JSON.stringify({ chatId, dealId, action: value }),
    })
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Сделка обновлена' })
    await send(chatId, `Готово.\n\n<b>${deal.title}</b>\nЭтап: <b>${stageLabels[deal.pipelineStage] || deal.pipelineStage}</b>`, dealKeyboard(deal.id, buildAppLink(`/app/deals/${deal.id}`)))
    return
  }

  if (type === 'noop') {
    const noopText = { call: 'Созвон можно отметить через карточку сделки.', tg: 'Откройте чат клиента или карточку в Comisio.', sleep: 'Ок, действие пропущено.' }[value] || 'Ок, принято.'
    await tg('answerCallbackQuery', { callback_query_id: callback.id, text: noopText })
    return
  }

  await tg('answerCallbackQuery', { callback_query_id: callback.id, text: 'Неизвестное действие' })
}

// TELEGRAM-DRAFT-PERSISTENCE-1 — persist a confirm-ready draft to the durable store
// (Postgres via backend) BEFORE showing the confirm button, then render the preview +
// confirm keyboard. The button's draftId resolves against the backend, so confirm/
// cancel survive a bot restart. The in-memory `draftStore` remains only a cache.
async function sendDurableDraftConfirm(chatId, draft) {
  try {
    await draftClient.persist({
      chatId: String(chatId),
      draftId: draft.id,
      intent: draft.intentType,
      payload: draft.payload || {},
      expiresAt: new Date(draft.expiresAt).toISOString(),
      sourceMessageId: draft.sourceMessageId != null ? String(draft.sourceMessageId) : null,
    })
  } catch (err) {
    console.error('[telegram-bot] draft persist failed:', err.message)
    await send(chatId, 'Не удалось подготовить черновик. Попробуйте ещё раз.')
    return
  }
  // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — offer "🧠 Улучшить ИИ" only on fast-parsed
  // (deterministic) drafts; AI-produced drafts are already analysed.
  const showEnrich = !!(draft.payload && draft.payload.parserSource === 'deterministic')
  await send(chatId, renderDraftPreview(draft, draftRegistry), draftConfirmKeyboard(draft.id, { showEnrich }))
  currentRoute = { routeResult: 'draft_created', draftId: draft.id } // TELEGRAM-INBOX-EVENT-LOG-1
  // TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — record preview_sent (best-effort; never breaks the flow).
  try { await draftClient.markPreviewSent(draft.id, chatId) } catch (err) { console.error('[telegram-bot] preview_sent audit failed:', err.message) }
}

// AI-CONTEXT-MEMORY-1 — resolve a SAME-MESSAGE client context from a multi-intent
// message so a follow-up task segment with a pronoun ("позвони ему") can inherit the
// client (and its sole active deal) established by the lead segment. SAFE & deterministic:
//   • only an EXISTING client is returned (we search the safe endpoints — never invent an id);
//   • a single confident match is required (phone first, then name) — 0 or >1 → null;
//   • a deal is attached only when the client has EXACTLY one active deal.
// No provider call, no ledger, no write. Returns { clientId, clientName, dealId, dealLabel }
// or null. Explicit names in the task segment still win (the task handler resolves its own
// client first and only falls back to this context when it found none + saw a pronoun).
async function resolveSameMessageContext(chatId, multiActions) {
  if (!Array.isArray(multiActions)) return null
  const leadAction = multiActions.find((a) => a.intent === 'lead')
  if (!leadAction) return null
  const lead = parseLeadText(leadAction.segment)
  if (!lead || !lead.fullName || !lead.phone) return null

  // Existing-client lookup (phone first, then name) — single confident match only.
  let candidates = []
  try {
    const byPhone = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(lead.phone)}`)
    candidates = Array.isArray(byPhone.clients) ? byPhone.clients : []
    if (candidates.length === 0) {
      const byName = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(lead.fullName)}`)
      candidates = Array.isArray(byName.clients) ? byName.clients : []
    }
  } catch (err) {
    console.error('[telegram-bot] context client search failed:', err.message)
    return null
  }
  if (candidates.length !== 1) return null // 0 → not an existing client; >1 → ambiguous (never guess)

  const clientId = candidates[0].id
  const clientName = candidates[0].fullName

  // Attach the SOLE active deal (reuse the safe search; 0 or >1 → client only, never guess).
  let dealId = null
  let dealLabel = null
  try {
    const res = await crm(`/telegram/bot/deals/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(clientName)}`)
    const deals = Array.isArray(res.deals) ? res.deals : []
    if (deals.length === 1) {
      dealId = deals[0].id
      dealLabel = deals[0].label
    }
  } catch (err) {
    console.error('[telegram-bot] context deal search failed:', err.message)
  }

  return { clientId, clientName, dealId, dealLabel }
}

// PROPERTY-CREATE-DRAFT-1 — detect an explicit "add object/property" message and send a confirm-
// gated property draft. Deterministic only — NO provider call, NO CRM write. Returns true if it
// handled the message; false → let other handlers run. The actual CRM create is NOT wired (no
// bot-side endpoint), so confirm replies honestly (see the `prop:` callback) — never a fake write.
// TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — store a (deterministic OR AI) draft and present it. A
// suspicious rent price → ⚠️ warning card + sanity keyboard (create is gated until resolved); a
// normal draft → the usual card + confirm keyboard. Both parse paths funnel through here so the
// sanity guard is applied uniformly. Never writes to CRM.
async function presentPropertyDraft(chatId, draft) {
  const parsed = applyRentSanity(draft)
  const key = `${Date.now()}`
  propertyDraftStates.set(key, { chatId, parsed })
  currentRoute = { routeResult: 'draft_created', draftId: key }
  if (parsed.rentPriceNeedsConfirmation && !parsed.rentPriceConfirmed) {
    activePropertyDraftByChat.set(chatId, key) // enables text clarification ("это продажа" / "120к" / "да")
    await send(chatId, renderPropertyCard(parsed), rentSanityKeyboard(key))
  } else {
    await send(chatId, renderPropertyCard(parsed), propertyDraftKeyboard(key))
  }
  return true
}

async function maybeHandleTextToProperty(message, chatId, text) {
  // Deterministic first — clear "add object" text → ⚡ Быстрый разбор объекта (FREE, no AI/no coin).
  const parsed = parsePropertyText(text)
  if (parsed) return presentPropertyDraft(chatId, parsed)
  // TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — typo/unclear but property-like → AI fallback.
  // The backend charges 1 Coin ONLY on a useful AI parse; failures never fake a 🧠 draft.
  if (!looksLikePropertyForAi(text)) return false
  currentRoute = { routeResult: 'handled' }
  let resp = null
  let parseErr = null
  try {
    resp = await crm('/telegram/bot/parse-property', { method: 'POST', body: JSON.stringify({ chatId, rawText: text }) })
  } catch (err) {
    parseErr = err
  }
  if (resp && resp.ok === true && resp.draft) {
    // resp.draft.parserSource === 'ai' → renderPropertyCard shows "🧠 ИИ-анализ объекта"; the rent
    // sanity guard applies to AI drafts too.
    return presentPropertyDraft(chatId, resp.draft)
  }
  // Honest failure — no fake 🧠, no draft, no coin (backend already declined to charge).
  await send(chatId, messageFromPropertyParseOutcome(resp, parseErr))
  return true
}

// PROPERTY-MATCHING-FOR-CLIENT-1 — detect a "подбери объекты клиенту" request, resolve the target
// client (reusing the safe /bot/clients/search), and report matches. Deterministic, NO CRM write.
// Returns true if it handled the message; false → let other handlers run. Property data is not yet
// exposed to the bot, so once a client is resolved we report objects-unavailable HONESTLY.
async function maybeHandleTextToPropertyMatch(message, chatId, text) {
  const intent = parseMatchIntent(text)
  if (!intent) return false
  currentRoute = { routeResult: 'handled' }
  if (!intent.clientQuery) {
    await send(chatId, MATCH_COPY.needClient)
    return true
  }
  let candidates = []
  try {
    const res = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(intent.clientStem || intent.clientQuery)}`)
    candidates = Array.isArray(res.clients) ? res.clients : []
  } catch (err) {
    console.error('[telegram-bot] property-match client search failed:', err.message)
    candidates = []
  }
  if (candidates.length === 0) {
    await send(chatId, MATCH_COPY.notFound(intent.clientQuery)) // never invents a client
    return true
  }
  if (candidates.length > 1) {
    const names = candidates.slice(0, 6).map((c) => c.fullName).filter(Boolean)
    await send(chatId, MATCH_COPY.chooseClient(intent.clientQuery, names)) // ask to choose, no random pick
    return true
  }
  // Exactly one client → load compact matching data via the READ-ONLY bot endpoints
  // (BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1) and rank with the deterministic engine. Any
  // 404/empty/error degrades gracefully to the honest "objects unavailable" fallback — NEVER a
  // fabricated match, NEVER a CRM write.
  const client = candidates[0]
  let ctx = null
  try {
    const r = await crm(`/telegram/bot/clients/${encodeURIComponent(client.id)}/context?chatId=${encodeURIComponent(chatId)}`)
    ctx = (r && r.context) || null
  } catch (err) {
    console.error('[telegram-bot] property-match client context failed:', err.message)
  }
  let properties = []
  try {
    const r = await crm(`/telegram/bot/properties/search?chatId=${encodeURIComponent(chatId)}&limit=30`)
    properties = Array.isArray(r && r.properties) ? r.properties : []
  } catch (err) {
    console.error('[telegram-bot] property-match property search failed:', err.message)
  }
  if (!properties.length) {
    await send(chatId, MATCH_COPY.propertiesUnavailable(client.fullName)) // honest, no fabrication
    return true
  }
  const matchClient = {
    fullName: (ctx && ctx.fullName) || client.fullName,
    dealType: (ctx && ctx.dealType) || null,
    budget: ctx && ctx.budget != null ? ctx.budget : null,
    rooms: ctx && ctx.rooms != null ? ctx.rooms : null,
    propertyType: (ctx && ctx.propertyType) || null,
    district: (ctx && ctx.district) || null,
    prefs: Array.isArray(ctx && ctx.prefs) ? ctx.prefs : [],
    avoidFormats: Array.isArray(ctx && ctx.avoidFormats) ? ctx.avoidFormats : [],
  }
  // Preferences are sparse in the schema (budget/dealType only today) → flag the matching as
  // preliminary and tell the realtor what to clarify.
  const weakPreferences = !(matchClient.rooms != null || matchClient.district || matchClient.prefs.length)
  const ranked = rankPropertiesForClient(matchClient, properties, { limit: 3 })
  await send(chatId, renderMatchCard(matchClient.fullName, ranked, { aiUsed: false, weakPreferences }))
  return true
}

// TELEGRAM-AI-ASSISTANT-MVP-1 — answer realtor questions (daily priorities / risk / client status /
// reply coach). Deterministic over existing read endpoints; NO CRM write. Returns true if handled,
// false → let other handlers run. reply-coach needs a backend AI route (not built) → honest message.
async function maybeHandleAssistant(message, chatId, text) {
  const q = parseAssistantQuestion(text)
  if (!q) return false
  currentRoute = { routeResult: 'handled' }

  // Call the backend AI assistant route (provider runs + ledgers via lead_parsing). Returns the
  // rendered 🧠 card on success, null on credits/provider failure (caller falls back honestly).
  // `context` is the COMPACT deterministic CRM snapshot — no raw/unrelated data, no secrets.
  const askAssistant = async (kind, context) => {
    let resp = null
    try {
      resp = await crm('/telegram/bot/assistant', { method: 'POST', body: JSON.stringify({ chatId, kind, context }) })
    } catch (err) {
      console.error('[telegram-bot] assistant route failed:', err.message)
      return { credits: false, card: null }
    }
    if (resp && resp.aiSkipped) return { credits: true, card: null }
    if (resp && resp.ok && resp.answer) {
      const card = renderAssistantAnswer(resp.answer) // '' when the AI answer has no usable content
      return { credits: false, card: card || null }
    }
    return { credits: false, card: null }
  }

  if (q.kind === 'reply_coach') {
    const { credits, card } = await askAssistant('reply_coach', { question: text, objectionText: text })
    if (credits) await send(chatId, ASSIST_COPY.insufficientCredits)
    else if (card) await send(chatId, card) // 🧠 soft / sales / short variants
    else await send(chatId, ASSIST_COPY.replyCoachUnavailable) // no deterministic fallback → honest
    return true
  }

  if (q.kind === 'client_status') {
    if (!q.clientQuery) {
      await send(chatId, ASSIST_COPY.needClientName)
      return true
    }
    let candidates = []
    try {
      const res = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(q.clientStem || q.clientQuery)}`)
      candidates = Array.isArray(res.clients) ? res.clients : []
    } catch (err) {
      console.error('[telegram-bot] assistant client search failed:', err.message)
    }
    if (candidates.length === 0) {
      await send(chatId, ASSIST_COPY.clientNotFound(q.clientQuery)) // never invents a client; no AI call
      return true
    }
    if (candidates.length > 1) {
      await send(chatId, ASSIST_COPY.chooseClient(q.clientQuery, candidates.slice(0, 6).map((c) => c.fullName).filter(Boolean)))
      return true
    }
    const client = candidates[0]
    let ctx = null
    try {
      const res = await crm(`/telegram/bot/clients/${encodeURIComponent(client.id)}/context?chatId=${encodeURIComponent(chatId)}`)
      ctx = (res && res.context) || null
    } catch (err) {
      console.error('[telegram-bot] assistant client context failed:', err.message)
    }
    // AI answer grounded ONLY in the found client context; fall back to the deterministic 📋 summary.
    const { credits, card } = await askAssistant('client_status', { question: text, client: ctx })
    if (credits) await send(chatId, ASSIST_COPY.insufficientCredits)
    else if (card) await send(chatId, card)
    else await send(chatId, renderClientStatusCard(client.fullName, ctx)) // honest deterministic fallback (real fields only)
    return true
  }

  // daily | risk → load the compact /bot/today dashboard (read-only) and ground the AI answer in it.
  let today = null
  try {
    today = await crm(`/telegram/bot/today?chatId=${encodeURIComponent(chatId)}`)
  } catch (err) {
    console.error('[telegram-bot] assistant today load failed:', err.message)
  }
  if (!today) {
    await send(chatId, ASSIST_COPY.contextUnavailable) // honest when CRM context is unavailable
    return true
  }
  const { credits, card } = await askAssistant(q.kind, { question: text, today })
  if (credits) await send(chatId, ASSIST_COPY.insufficientCredits)
  else if (card) await send(chatId, card) // 🧠 grounded priorities/risks/actions
  else await send(chatId, q.kind === 'risk' ? renderRiskCard(today) : renderDailyCard(today)) // 📋 deterministic fallback
  return true
}

// TELEGRAM-TEXT-TO-TASK-1 — detect a task message, link a client (safely), and
// send a confirm-before-save draft. Returns true if it handled the message.
// Deterministic only — NO provider call. Returns false → let other handlers run.
async function maybeHandleTextToTask(message, chatId, text, context = null) {
  const parsed = parseTextToTask(text)
  if (!parsed) return false
  if (parsed.needsClarification) {
    await send(chatId, parsed.message)
    return true
  }

  // Best-effort client linking via the safe search endpoint (no silent wrong link).
  let clientId = null
  let clientName = null
  let candidates = []
  if (parsed.clientNameGuess) {
    try {
      const res = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(parsed.clientNameGuess)}`)
      candidates = Array.isArray(res.clients) ? res.clients : []
    } catch (err) {
      console.error('[telegram-bot] client search failed:', err.message)
      candidates = []
    }
    if (candidates.length === 1) {
      clientId = candidates[0].id
      clientName = candidates[0].fullName
    }
  }

  // AI-CONTEXT-MEMORY-1 — if this segment resolved no client of its own BUT carries a
  // context reference ("позвони ему") and a fresh same-message client context exists,
  // inherit it (existing client only). Never overrides an explicitly-named / own-resolved
  // client, and never invents a clientId. The inherited deal is reused directly (below).
  let dealId = null
  let dealLabel = null
  if (!clientId && context && context.clientId && hasContextReference(text)) {
    clientId = context.clientId
    clientName = context.clientName
    dealId = context.dealId || null
    dealLabel = context.dealLabel || null
  }

  // AI-TASK-LINK-TO-DEAL-CLIENT-1 — once a client is confidently linked, attach their
  // SOLE active deal too (reuse the safe /deals/search). 0 or >1 active deals → client
  // only (NEVER guess a deal). Search-by-name returns the user's active rent deals.
  if (clientId && !dealId) {
    try {
      const res = await crm(`/telegram/bot/deals/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(clientName || parsed.clientNameGuess)}`)
      const deals = Array.isArray(res.deals) ? res.deals : []
      if (deals.length === 1) {
        dealId = deals[0].id
        dealLabel = deals[0].label || null
      }
    } catch (err) {
      console.error('[telegram-bot] task deal search failed:', err.message)
    }
  }

  const draft = createDraftAction(draftStore, draftRegistry, {
    chatId,
    intentType: 'create_task',
    payload: {
      title: parsed.title,
      dueAt: parsed.dueAt,
      dateLabel: parsed.dateLabel,
      timeLabel: parsed.timeLabel,
      clientId,
      clientName,
      dealId,
      dealLabel,
      propertyHint: parsed.propertyHint,
      description: parsed.propertyHint ? `Контекст: ${parsed.propertyHint}` : null,
      rawText: parsed.rawText,
      // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — deterministic task parse → ⚡ label + enrich button.
      parserSource: 'deterministic',
    },
    sourceMessageId: message.message_id || null,
    confidence: parsed.confidence === 'high' ? 0.9 : 0.6,
    missingFields: parsed.missingFields,
  })

  // Ambiguous: several clients matched the name → ask via the reusable
  // ambiguous-linking foundation, NEVER silently link.
  if (parsed.clientNameGuess && candidates.length > 1) {
    const state = buildAmbiguousLinkingState({
      entityType: 'client',
      query: parsed.clientNameGuess,
      candidates,
      allowNone: true,
    })
    attachAmbiguity(draft, state)
    pendingAmbiguityByChat.set(chatId, draft.id) // state-aware fallback pointer
    await send(
      chatId,
      `${renderDraftPreview(draft, draftRegistry)}\n\n${renderAmbiguousLinkingMessage(state)}`,
      buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }),
    )
    return true
  }

  await sendDurableDraftConfirm(chatId, draft)
  return true
}

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — detect an inbound-lead message and send a
// confirm-before-save draft. Returns true if it handled the message. Deterministic
// only — NO provider call, NO Coin/ledger spend. We auto-create a confirm-draft
// ONLY when both a name and a phone were parsed (the existing /telegram/bot/leads
// endpoint requires them); weaker/ambiguous leads return false so the existing AI
// intake (handleIntakeLead) handles them unchanged.
async function maybeHandleTextToLead(message, chatId, text) {
  // TELEGRAM-PARSE-FORWARDED-LEAD-1 — try the forwarded/copied cleaner first (it cleans
  // noisy source text, classifies the source, then reuses the same deterministic
  // parseLeadText). For a clean message this returns the same fields + a source label;
  // fall back to the plain parser if cleaning over-stripped. Single owner → one draft.
  const parsed = parseForwardedLead(text, message) || parseLeadText(text)
  if (!parsed) return false
  if (!parsed.fullName || !parsed.phone) return false

  // AI-LEAD-DEDUPE-1 / AI-FALLBACK-LEAD-DEDUPE-1 — don't create a duplicate. Search
  // existing clients (phone first, then name) via the SHARED dedupe used by both the
  // deterministic and AI-fallback lead paths, then build the confirm-gated draft.
  const dupeCandidates = await resolveLeadDupeCandidates({ crm, chatId, phone: parsed.phone, fullName: parsed.fullName })
  return sendParseLeadDraft(message, chatId, parsed, dupeCandidates)
}

// AI-LEAD-DEDUPE-1 / AI-FALLBACK-LEAD-DEDUPE-1 — SHARED confirm-gated parse_lead draft
// builder used by the deterministic lead flow AND the AI fallback lead flow, so both
// dedupe identically. A confident SINGLE match links the existing client (confirmation
// attaches a follow-up instead of a duplicate); MULTIPLE → reusable client ambiguity
// (allowNone → user can still create a brand-new lead); NONE → a plain new-lead draft.
// `clientId`/`clientName` align with the ambiguousLinking 'client' field, so a chosen
// candidate lands here too. `parsedLead` carries the canonical lead fields from either
// the deterministic parser or the AI fallback mapping.
async function sendParseLeadDraft(message, chatId, parsedLead, dupeCandidates, opts = {}) {
  // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — 'deterministic' (default) vs 'ai' (AI classify
  // fallback). Drives the visible label + the "🧠 Улучшить ИИ" button.
  const parserSource = opts.parserSource === 'ai' ? 'ai' : 'deterministic'
  const candidates = Array.isArray(dupeCandidates) ? dupeCandidates : []
  const clientId = candidates.length === 1 ? candidates[0].id : null
  const clientName = candidates.length === 1 ? candidates[0].fullName : null
  const confidence =
    parsedLead.confidence === 'high'
      ? 0.9
      : typeof parsedLead.confidence === 'number'
        ? parsedLead.confidence
        : 0.6

  const draft = createDraftAction(draftStore, draftRegistry, {
    chatId,
    intentType: 'parse_lead',
    payload: {
      fullName: parsedLead.fullName,
      phone: parsedLead.phone,
      // AI-LEAD-DEDUPE-1 — when set, confirmation attaches to this existing client (no duplicate).
      clientId,
      clientName,
      intent: parsedLead.intent ?? null,
      intentLabel: parsedLead.intentLabel ?? null,
      budget: parsedLead.budget ?? null,
      budgetLabel: parsedLead.budgetLabel ?? null,
      propertyType: parsedLead.propertyType ?? null,
      rooms: parsedLead.rooms ?? null,
      area: parsedLead.area ?? null,
      notes: parsedLead.notes ?? null,
      rawText: parsedLead.rawText ?? null,
      // lead provenance (deterministic forwarded source OR AI fallback; no secrets)
      source: parsedLead.source || null,
      sourceLabel: parsedLead.sourceLabel || null,
      sourceTextPreview: parsedLead.sourceTextPreview || null,
      // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — processing label + enrich-button gating.
      parserSource,
    },
    sourceMessageId: message.message_id || null,
    confidence,
    missingFields: parsedLead.missingFields || [],
  })

  // AI-LEAD-DEDUPE-1 — several clients matched → ask which one (reusable ambiguity
  // foundation, allowNone → user can still create a brand-new lead). Never silently dupe.
  if (candidates.length > 1) {
    const state = buildAmbiguousLinkingState({
      entityType: 'client',
      query: parsedLead.fullName,
      candidates,
      allowNone: true,
    })
    attachAmbiguity(draft, state)
    pendingAmbiguityByChat.set(chatId, draft.id)
    await send(
      chatId,
      `${renderDraftPreview(draft, draftRegistry)}\n\n${renderAmbiguousLinkingMessage(state)}`,
      buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }),
    )
    return true
  }

  await sendDurableDraftConfirm(chatId, draft)
  return true
}

// TELEGRAM-ADD-NOTE-1 — detect a note message, resolve the target client (safely,
// via the existing search + ambiguity foundation), and send a confirm-before-save
// draft. Returns true if it handled the message. Deterministic only — NO provider
// call, NO Coin/ledger spend. MVP links CLIENT notes; property/deal/unknown targets
// get a clarification (never a silent write). Returns false → let other handlers run.
const NOTE_CLARIFY_TEXT =
  'Не разобрал заметку. Пример: «заметка по Анне: хочет новостройку» или «запиши по Ивану, что перезвонить после обеда».'

async function maybeHandleTextToNote(message, chatId, text) {
  const parsed = parseNoteText(text)
  if (!parsed) return false

  if (!parsed.noteText) {
    await send(chatId, NOTE_CLARIFY_TEXT)
    return true
  }
  // MVP: the bot links CLIENT notes only. property/deal/unknown → clarify (no write).
  if (parsed.entityType !== 'client' || !parsed.targetQuery) {
    if (parsed.entityType === 'property' || parsed.entityType === 'deal') {
      await send(chatId, 'Пока умею добавлять заметки только по клиенту. Пример: «заметка по Анне: ...». Для объектов и сделок добавьте заметку в CRM.')
    } else {
      await send(chatId, NOTE_CLARIFY_TEXT)
    }
    return true
  }

  // Resolve the target client via the safe search endpoint (no silent wrong link).
  let candidates = []
  try {
    const res = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(parsed.targetQuery)}`)
    candidates = Array.isArray(res.clients) ? res.clients : []
  } catch (err) {
    console.error('[telegram-bot] note client search failed:', err.message)
    candidates = []
  }
  if (candidates.length === 0) {
    await send(chatId, `Не нашёл клиента «${parsed.targetQuery}». Уточните имя или добавьте клиента: /lead`)
    return true
  }

  const draft = createDraftAction(draftStore, draftRegistry, {
    chatId,
    intentType: 'add_note',
    payload: {
      entityType: 'client',
      clientId: candidates.length === 1 ? candidates[0].id : null,
      clientName: candidates.length === 1 ? candidates[0].fullName : null,
      noteText: parsed.noteText,
      rawText: parsed.rawText,
      targetQuery: parsed.targetQuery,
    },
    sourceMessageId: message.message_id || null,
    confidence: parsed.confidence,
    missingFields: parsed.missingFields,
  })

  // Several clients matched → ask via the reusable ambiguity foundation (a note
  // MUST attach to a client, so "Без привязки" is disabled).
  if (candidates.length > 1) {
    const state = buildAmbiguousLinkingState({
      entityType: 'client',
      query: parsed.targetQuery,
      candidates,
      allowNone: false,
    })
    attachAmbiguity(draft, state)
    pendingAmbiguityByChat.set(chatId, draft.id)
    await send(
      chatId,
      `${renderDraftPreview(draft, draftRegistry)}\n\n${renderAmbiguousLinkingMessage(state)}`,
      buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }),
    )
    return true
  }

  await sendDurableDraftConfirm(chatId, draft)
  return true
}

// TELEGRAM-CREATE-SHOWING-1 — detect a showing message, resolve the target deal
// (by client name, via the existing search + ambiguity foundation), and send a
// confirm-before-save draft. Returns true if it handled the message. Deterministic
// only — NO provider call, NO Coin/ledger spend. The showing attaches to a DEAL
// (data model), so we resolve a deal; missing date/time/deal → clarification
// (never a silent write). Returns false → let other handlers run.
// TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1 — specific clarifications. The live bug: short
// showing phrases ("Начать показ Артему", "Показ Антону завтра") failed with a generic
// parse-failure reply even though the intent was obvious. Now: once the showing intent
// is recognized we ask SPECIFICALLY for what's missing (client, then date/time) and —
// when the deal is unambiguous — reuse the existing showing-date pending flow.
const SHOWING_CLIENT_CLARIFY_TEXT =
  'Кому показываем объект? Укажите клиента, например: «показ Анне завтра в 15:00».'
const SHOWING_DATETIME_CLARIFY_TEXT =
  'Когда показать объект? Напишите дату и время, например: <code>15.05 19:30</code>.'

async function maybeHandleTextToShowing(message, chatId, text) {
  const parsed = parseShowingText(text)
  if (!parsed) return false

  // Intent recognized. Missing client → ask for the client specifically (not a generic fail).
  if (!parsed.clientQuery) {
    await send(chatId, SHOWING_CLIENT_CLARIFY_TEXT)
    return true
  }

  // Resolve the deal by client name (showings attach to a deal). No silent link.
  let candidates = []
  try {
    const res = await crm(`/telegram/bot/deals/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(parsed.clientQuery)}`)
    candidates = Array.isArray(res.deals) ? res.deals : []
  } catch (err) {
    console.error('[telegram-bot] showing deal search failed:', err.message)
    candidates = []
  }
  if (candidates.length === 0) {
    await send(chatId, `Не нашёл активную сделку по «${parsed.clientQuery}». Создайте сделку или лида (/lead), затем повторите.`)
    return true
  }

  // Intent + client known, but date/time incomplete → ask the SPECIFIC date/time question.
  // When the deal is unambiguous, reuse the existing showing-date pending flow so the next
  // message (a date/time) completes the showing via handleShowingStep.
  if (!parsed.dueAt) {
    if (candidates.length === 1) {
      showingStates.set(chatId, { dealId: candidates[0].id })
      await send(chatId, SHOWING_DATETIME_CLARIFY_TEXT)
      return true
    }
    // Multiple deals + missing date/time — acknowledge the intent and ask for date/time
    // together with the client so the next attempt resolves both.
    await send(chatId, SHOWING_DATETIME_CLARIFY_TEXT)
    return true
  }

  const draft = createDraftAction(draftStore, draftRegistry, {
    chatId,
    intentType: 'create_showing',
    payload: {
      dealId: candidates.length === 1 ? candidates[0].id : null,
      dealName: candidates.length === 1 ? candidates[0].label : null,
      scheduledAt: parsed.dueAt,
      dateText: parsed.dateText,
      timeText: parsed.timeText,
      clientQuery: parsed.clientQuery,
      propertyQuery: parsed.propertyQuery,
      comment: parsed.comment,
      rawText: parsed.rawText,
    },
    sourceMessageId: message.message_id || null,
    confidence: parsed.confidence,
    missingFields: parsed.missingFields,
  })

  // Several deals matched the client → reusable ambiguity choose (a showing MUST
  // attach to a deal, so "Без привязки" is disabled).
  if (candidates.length > 1) {
    const state = buildAmbiguousLinkingState({
      entityType: 'deal',
      query: parsed.clientQuery,
      candidates,
      allowNone: false,
    })
    attachAmbiguity(draft, state)
    pendingAmbiguityByChat.set(chatId, draft.id)
    await send(
      chatId,
      `${renderDraftPreview(draft, draftRegistry)}\n\n${renderAmbiguousLinkingMessage(state)}`,
      buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }),
    )
    return true
  }

  await sendDurableDraftConfirm(chatId, draft)
  return true
}

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — detect a client-update message, resolve the
// target client (safely, via the existing search + ambiguity foundation), and send
// a confirm-before-save draft. Returns true if it handled the message. Deterministic
// only — NO provider call, NO Coin/ledger spend. Requires an explicit update marker
// AND a resolvable client; missing target/update body → clarification (never a silent
// write). Returns false → let other handlers run.
const CLIENT_UPDATE_CLARIFY_TEXT =
  'Не разобрал, что обновить. Пример: «у Анны бюджет теперь 8 млн» или «по Ивану измени статус на горячий».'

async function maybeHandleTextToClientUpdate(message, chatId, text) {
  const parsed = parseClientUpdateText(text)
  if (!parsed) return false

  if (parsed.missingFields.includes('update') || !parsed.clientQuery) {
    await send(chatId, CLIENT_UPDATE_CLARIFY_TEXT)
    return true
  }

  // Resolve the target client via the safe search endpoint (stemmed query handles
  // Russian case forms like "у Анны" / "обнови Анну"). No silent wrong link.
  let candidates = []
  try {
    const res = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(parsed.clientStem || parsed.clientQuery)}`)
    candidates = Array.isArray(res.clients) ? res.clients : []
  } catch (err) {
    console.error('[telegram-bot] client-update search failed:', err.message)
    candidates = []
  }
  if (candidates.length === 0) {
    await send(chatId, `Не нашёл клиента «${parsed.clientQuery}». Уточните имя или добавьте клиента: /lead`)
    return true
  }

  const draft = createDraftAction(draftStore, draftRegistry, {
    chatId,
    intentType: 'update_client',
    payload: {
      clientId: candidates.length === 1 ? candidates[0].id : null,
      clientName: candidates.length === 1 ? candidates[0].fullName : null,
      clientQuery: parsed.clientQuery,
      updates: parsed.updates,
      rawText: parsed.rawText,
    },
    sourceMessageId: message.message_id || null,
    confidence: parsed.confidence,
    missingFields: parsed.missingFields,
  })

  if (candidates.length > 1) {
    const state = buildAmbiguousLinkingState({
      entityType: 'client',
      query: parsed.clientQuery,
      candidates,
      allowNone: false,
    })
    attachAmbiguity(draft, state)
    pendingAmbiguityByChat.set(chatId, draft.id)
    await send(
      chatId,
      `${renderDraftPreview(draft, draftRegistry)}\n\n${renderAmbiguousLinkingMessage(state)}`,
      buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }),
    )
    return true
  }

  await sendDurableDraftConfirm(chatId, draft)
  return true
}

// AI-DEAL-UPDATE-FLOW-1 — detect a message about an EXISTING deal changing (budget /
// narrowed preference / district / refusal), resolve the client + their sole active
// deal (safely, via the existing search + ambiguity foundation), and send a confirm-
// before-write draft. Deterministic only — NO provider/LLM/tokens/ledger. Returns
// false → let other handlers run (it sits just before update_client in the pipeline).
const DEAL_UPDATE_CLARIFY_TEXT =
  'Не понял, что обновить по сделке. Примеры: «Тимур поднял бюджет до 90к», «по Тимуру отказ», «Тимур хочет только Чистопольскую».'

async function maybeHandleTextToDealUpdate(message, chatId, text) {
  const parsed = parseDealUpdateText(text)
  if (!parsed) return false

  if (parsed.missingFields.includes('update') || !parsed.clientQuery) {
    await send(chatId, DEAL_UPDATE_CLARIFY_TEXT)
    return true
  }

  // Resolve the target client (stemmed query handles Russian case forms like "по Тимуру").
  let clients = []
  try {
    const res = await crm(`/telegram/bot/clients/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(parsed.clientStem || parsed.clientQuery)}`)
    clients = Array.isArray(res.clients) ? res.clients : []
  } catch (err) {
    console.error('[telegram-bot] deal-update client search failed:', err.message)
    clients = []
  }
  if (clients.length === 0) {
    await send(chatId, `Не нашёл клиента «${parsed.clientQuery}». Уточните имя или добавьте клиента: /lead`)
    return true
  }
  if (clients.length > 1) {
    // Several clients → ask which one (no silent pick, no write); deal is resolved after.
    await send(chatId, `Несколько клиентов «${parsed.clientQuery}». Уточните, по кому сделка, и повторите.`)
    return true
  }

  const client = clients[0]

  // Resolve the client's ACTIVE deal via the safe search (sole match → link; >1 → ask; 0 → clarify).
  let deals = []
  try {
    const res = await crm(`/telegram/bot/deals/search?chatId=${encodeURIComponent(chatId)}&q=${encodeURIComponent(client.fullName || parsed.clientQuery)}`)
    deals = Array.isArray(res.deals) ? res.deals : []
  } catch (err) {
    console.error('[telegram-bot] deal-update deal search failed:', err.message)
    deals = []
  }
  if (deals.length === 0) {
    await send(chatId, `У клиента «${client.fullName}» нет активной сделки в работе. Обновите её в CRM или создайте сделку.`)
    return true
  }

  const draft = createDraftAction(draftStore, draftRegistry, {
    chatId,
    intentType: 'deal_update',
    payload: {
      clientId: client.id,
      clientName: client.fullName,
      clientQuery: parsed.clientQuery,
      dealId: deals.length === 1 ? deals[0].id : null,
      dealLabel: deals.length === 1 ? deals[0].label : null,
      operations: parsed.operations,
      rawText: parsed.rawText,
    },
    sourceMessageId: message.message_id || null,
    confidence: parsed.confidence,
    missingFields: deals.length === 1 ? [] : ['deal'],
  })

  // Several active deals → ask which one via the reusable ambiguity foundation (a deal
  // MUST be chosen, so "Без привязки" is disabled). Never silently pick a deal.
  if (deals.length > 1) {
    const state = buildAmbiguousLinkingState({
      entityType: 'deal',
      query: client.fullName || parsed.clientQuery,
      candidates: deals,
      allowNone: false,
    })
    attachAmbiguity(draft, state)
    pendingAmbiguityByChat.set(chatId, draft.id)
    await send(
      chatId,
      `${renderDraftPreview(draft, draftRegistry)}\n\n${renderAmbiguousLinkingMessage(state)}`,
      buildAmbiguousLinkingKeyboard({ draftId: draft.id, state }),
    )
    return true
  }

  await sendDurableDraftConfirm(chatId, draft)
  return true
}

// TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1 — the active conversational clarification
// flow for this chat (only flows with a strict expected input are guarded; the showing
// date flow is the observed-bug case). Loose flows (multi-step lead, rejection reason,
// AI free-text) keep their existing behavior.
function getActivePendingFlow(chatId) {
  if (showingStates.has(chatId)) return { type: 'showing' }
  return null
}
// A message is a valid clarification for the pending flow → keep the flow, no prompt.
function isClarificationForPending(text, type) {
  if (type === 'showing') return !!parseShowingDate(text)
  return true // unknown flow → never treat a message as a conflicting new intent
}
function clearAllPendingFlows(chatId) {
  leadStates.delete(chatId)
  leadConfirmStates.delete(chatId)
  leadPhoneStates.delete(chatId)
  showingStates.delete(chatId)
  rejectionStates.delete(chatId)
  aiInputStates.delete(chatId)
  pendingPropertyPriceByChat.delete(chatId) // TELEGRAM-PROPERTY-PRICE-FIX-FOLLOWUP-1
  activePropertyDraftByChat.delete(chatId)
}

async function handleMessage(message) {
  const chatId = String(message.chat.id)
  const text = textOf(message)

  if (text === '/cancel') {
    clearAllPendingFlows(chatId)
    await send(chatId, 'Ввод сброшен.', MAIN_REPLY_KEYBOARD)
    return
  }

  // VOICE-MESSAGE-INGESTION-1 — voice notes: download → transcribe → reply recognized text.
  // v1 is preview ONLY (no intent classifier, parser, draft, or CRM write). Other audio/video
  // types are politely steered to a voice note. Text/'/start'/Mini App paths are unchanged.
  if (isVoiceMessage(message)) {
    await handleVoiceMessage(message, {
      tg,
      send,
      downloadFile: downloadTelegramFile,
      // VOICE-AI-USAGE-LEDGER-1 — route transcription through the backend (records usage in
      // ai_usage_ledger). Bot no longer needs OPENAI_API_KEY for normal operation.
      transcribe: (input) => transcribeVoiceMessage(input, { crm }),
      // VOICE-TO-CRM-DRAFT-ACTION-1 — recognized text → CRM draft proposal (confirm-gated write).
      onTranscript: (msg, recognizedText) => runVoiceDraftPipeline(msg, chatId, recognizedText),
      log: voiceLog,
      environment: inspectRuntime(process.env, {}).env,
    })
    return
  }
  if (isOtherAudio(message)) {
    await send(chatId, VOICE_MSG.unsupported)
    return
  }

  // TELEGRAM-PROPERTY-PRICE-FIX-FOLLOWUP-1 — after "✏️ Исправить цену", the NEXT message is the new
  // price for the active property draft. Intercept it FIRST (before lead/task/AI fallback) so a
  // price-only message ("120 000") never leaks to the generic AI fallback. Local patch only: no AI,
  // no Coin, no CRM write. Preserves the draft's parser source (⚡ deterministic / 🧠 AI).
  const pendingPriceKey = pendingPropertyPriceByChat.get(chatId)
  if (pendingPriceKey) {
    const pState = propertyDraftStates.get(pendingPriceKey)
    if (pState && pState.chatId === chatId) {
      const corrected = parsePriceCorrection(text, pState.parsed.dealType)
      if (corrected != null) {
        pendingPropertyPriceByChat.delete(chatId)
        pState.parsed = patchDraftPrice(pState.parsed, corrected)
        propertyDraftStates.set(pendingPriceKey, pState)
        currentRoute = { routeResult: 'draft_updated', draftId: pendingPriceKey }
        const risky = pState.parsed.rentPriceNeedsConfirmation && !pState.parsed.rentPriceConfirmed
        if (risky) activePropertyDraftByChat.set(chatId, pendingPriceKey)
        else if (activePropertyDraftByChat.get(chatId) === pendingPriceKey) activePropertyDraftByChat.delete(chatId)
        await send(chatId, `Цена обновлена: ${pState.parsed.priceLabel}`)
        await send(chatId, renderPropertyCard(pState.parsed), risky ? rentSanityKeyboard(pendingPriceKey) : propertyDraftKeyboard(pendingPriceKey))
        return
      }
      // couldn't read a price → stay in correction mode, ask again (no fallthrough to AI)
      await send(chatId, 'Не понял цену. Отправьте, например: «120 000», «120к» или «12 млн».')
      return
    }
    pendingPropertyPriceByChat.delete(chatId) // stale draft → leave correction mode
  }

  // TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1 — if a clarification flow is active and
  // the user sent a NEW actionable request (deterministic) instead of the expected
  // answer, ask replace/continue instead of looping "Не понял дату". Runs BEFORE the
  // pending-flow branches consume the message; valid clarifications fall through.
  const pendingFlow = getActivePendingFlow(chatId)
  if (pendingFlow && shouldAskReplacePendingFlow(text, pendingFlow, isClarificationForPending)) {
    const conflict = pendingConflicts.set({ chatId, pendingType: pendingFlow.type, originalText: text })
    await send(chatId, replacePromptText(pendingFlow.type), buildReplacePendingKeyboard(conflict.id))
    return
  }

  if (leadPhoneStates.has(chatId)) {
    const draft = leadPhoneStates.get(chatId)
    if (normalizeSkip(text) === null) {
      await send(chatId, 'Для сохранения нужен телефон. Укажите номер или создайте лида через CRM.', {
        reply_markup: { inline_keyboard: [[{ text: '❌ Отмена', callback_data: 'lead:cancel' }]] },
      })
      return
    }
    leadPhoneStates.delete(chatId)
    draft.phone = text.trim()
    await showLeadConfirmation(chatId, draft)
    return
  }

  if (leadStates.has(chatId)) {
    await handleLeadStep(message)
    return
  }

  if (showingStates.has(chatId)) {
    await handleShowingStep(message)
    return
  }

  if (rejectionStates.has(chatId)) {
    await handleRejectionStep(message)
    return
  }

  if (aiInputStates.has(chatId)) {
    if (!text || text.startsWith('/')) {
      aiInputStates.delete(chatId)
    } else {
      await handleFreeTextLead(message)
      return
    }
  }

  // TELEGRAM-DRAFT-ACTION-FLOW-1 — dev-only demo of the draft/confirm flow.
  // Creates a NO-OP test draft (no CRM write on confirm). NOT a marketed feature;
  // hidden from the command menu and disabled in production.
  if (text === '/draft_test_task') {
    if (process.env.NODE_ENV === 'production') {
      await send(chatId, 'Команда недоступна.')
      return
    }
    const draft = createDraftAction(draftStore, draftRegistry, {
      chatId,
      intentType: TEST_NOOP_INTENT,
      payload: { note: 'demo' },
    })
    await sendDurableDraftConfirm(chatId, draft) // durable path (backend test_noop → no-op execute)
    return
  }

  if (text.startsWith('/start')) return handleStart(message)
  if (text === '/lead') return handleLeadStart(chatId)
  if (text === '/today') return handleToday(chatId)
  if (text === '/rent') return handleRentList(chatId)
  if (text === '/ai_balance') return handleAiBalance(chatId)

  if (text === '/unlink') {
    await send(
      chatId,
      'Отключение Telegram выполняется в CRM: Настройки → Интеграции → Telegram. Я не буду обрабатывать эту команду как заявку.',
    )
    return
  }
  if (text === '/help') {
    await send(chatId, `${CONNECTED_TEXT}\n\n<b>Команды:</b>\n${COMMAND_MENU}`, MAIN_REPLY_KEYBOARD)
    return
  }

  if (text === '➕ Добавить клиента') return handleLeadStart(chatId)
  if (text === '🔥 Сегодня') return handleToday(chatId)
  if (text === '🏘 Сделки') return handleRentList(chatId)

  if (text === '📊 Статистика') {
    try {
      const stats = await crm(`/telegram/bot/stats?chatId=${encodeURIComponent(chatId)}`)
      const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(new Date())
      await send(
        chatId,
        `<b>Статистика за ${month}:</b>\n\n🏠 Новых сделок: <b>${stats.dealsCount}</b>\n✅ Закрытых: <b>${stats.closedCount}</b>\n👤 Новых клиентов: <b>${stats.clientsCount}</b>`,
        MAIN_REPLY_KEYBOARD,
      )
    } catch (err) {
      console.error('[telegram-bot] /stats failed:', err)
      await send(chatId, `❌ ${getUserFriendlyError(err, 'stats')}`)
    }
    return
  }

  if (text === '🌐 Открыть Comisio') {
    const dashLink = buildAppLink('/app/dashboard')
    const miniAppLink = buildMiniAppLink()
    if (miniAppLink || dashLink) {
      const buttons = []
      if (miniAppLink) buttons.push([{ text: '📱 Открыть Mini App', web_app: { url: miniAppLink } }])
      if (dashLink) buttons.push([{ text: '🌐 Открыть полную версию', url: dashLink }])
      await send(chatId, 'Открыть Comisio:', { reply_markup: { inline_keyboard: buttons } })
    } else {
      await send(chatId, 'Ссылка на Comisio пока не настроена.')
    }
    return
  }

  if (text === '⚙️ Помощь') {
    await send(chatId, CONNECTED_TEXT, MAIN_REPLY_KEYBOARD)
    return
  }

  if (text === '/mydeals') {
    try {
      const deals = await crm(`/telegram/bot/rent-deals?chatId=${encodeURIComponent(chatId)}`)
      if (!deals.length) {
        await send(chatId, 'Активных сделок нет.\n\nДобавьте лида через /lead.')
        return
      }
      const lines = deals
        .slice(0, 5)
        .map((d, i) => `${i + 1}. <b>${d.clientName}</b> · ${stageLabels[d.pipelineStage] || d.pipelineStage}`)
      const suffix = deals.length > 5 ? `\n\n...и ещё ${deals.length - 5}` : ''
      await send(chatId, `<b>Активные сделки (${deals.length}):</b>\n\n${lines.join('\n')}${suffix}`)
    } catch (err) {
      console.error('[telegram-bot] /mydeals failed:', err)
      await send(chatId, `❌ ${getUserFriendlyError(err, 'mydeals')}`)
    }
    return
  }

  if (text === '/stats') {
    try {
      const stats = await crm(`/telegram/bot/stats?chatId=${encodeURIComponent(chatId)}`)
      const month = new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(new Date())
      await send(
        chatId,
        `<b>Статистика за ${month}:</b>\n\n🏠 Новых сделок: <b>${stats.dealsCount}</b>\n✅ Закрытых: <b>${stats.closedCount}</b>\n👤 Новых клиентов: <b>${stats.clientsCount}</b>`,
      )
    } catch (err) {
      console.error('[telegram-bot] /stats failed:', err)
      await send(chatId, `❌ ${getUserFriendlyError(err, 'stats')}`)
    }
    return
  }

  if (text.startsWith('/add_client')) {
    try {
      const args = text.slice('/add_client'.length).trim()
      const parts = args.split(/\s+/)
      if (parts.length < 2) {
        await send(chatId, '❌ Формат: /add_client Имя Фамилия +79001234567\n\nПример: /add_client Иван Петров +79001234567')
        return
      }
      const phone = parts[parts.length - 1]
      const fullName = parts.slice(0, parts.length - 1).join(' ')
      const result = await crm('/telegram/bot/leads', {
        method: 'POST',
        body: JSON.stringify({ chatId, fullName, phone, budget: null, area: null, moveInDate: null, residents: null, pets: null, notes: null }),
      })
      await send(
        chatId,
        `✅ Клиент добавлен.\n\n<b>${result.client.fullName}</b>\nСтатус: Горячий 🔥\nИщем подходящие объекты...`,
        dealKeyboard(result.deal.id, buildAppLink(`/app/deals/${result.deal.id}`)),
      )
    } catch (err) {
      console.error('[telegram-bot] add_client failed:', err)
      await send(chatId, `❌ ${getUserFriendlyError(err, 'add_client')}`)
    }
    return
  }

  const linked = await isChatLinked(chatId)
  if (!linked) {
    await send(chatId, 'Telegram ещё не подключён к Comisio. Откройте CRM → Интеграции → Telegram и создайте код привязки.')
    return
  }

  // TELEGRAM-RUNTIME-RELIABILITY-1 — state-aware guard: if the bot is waiting for
  // an ambiguity selection on a previous draft, never silently ignore free text
  // (and never let it fall through to a new draft or an AI lead parse). Re-show
  // the choose keyboard instead. Stale/resolved pointers self-clear.
  const pendingDraftId = pendingAmbiguityByChat.get(chatId)
  if (pendingDraftId) {
    const pendingDraft = draftStore.get(pendingDraftId)
    if (pendingDraft && pendingDraft.status === DRAFT_STATUS.AWAITING && hasPendingAmbiguity(pendingDraft)) {
      // PENDING-ACTION-NEW-MESSAGE-UX-1 — a NEW actionable message (lead/task/…) arrived while a
      // candidate/ambiguity selection is pending. Don't hard-block: offer an explicit choice
      // (cancel-old-and-process-new / return-to-old / leave-as-is). The new message is stored in
      // the TTL conflict store so the chosen action can replay it without a resend. Non-actionable
      // chatter still just re-shows the choose keyboard (so it can't spam the prompt).
      if (detectNewActionableIntent(text)) {
        const conflict = pendingConflicts.set({ chatId, pendingType: 'ambiguity', originalText: text })
        await send(chatId, pendingActionChoicePrompt(), buildPendingActionChoiceKeyboard(conflict.id))
        return
      }
      const state = pendingDraft.payload._ambiguity
      await send(chatId, `${STATE_AWAIT_TEXT}\n\n${renderAmbiguousLinkingMessage(state)}`, buildAmbiguousLinkingKeyboard({ draftId: pendingDraft.id, state }))
      return
    }
    pendingAmbiguityByChat.delete(chatId) // stale (resolved/expired) → proceed normally
  }

  // LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — if a low-confidence AI lead draft is active and the user
  // sends missing details (phone/name/district/term/budget/format), PATCH that draft instead of
  // starting a new generic clarification. A NEW actionable message (lead/task/note/showing/update/
  // property/match/assistant) is NOT a follow-up → use the pending-action conflict UX. Deterministic
  // only — no AI call, no CRM write (the draft stays confirm-gated).
  const activeLeadKey = activeLeadDraftByChat.get(chatId)
  const activeLead = activeLeadKey ? aiLeadStates.get(activeLeadKey) : null
  if (activeLead && activeLead.lowconf && activeLead.chatId === chatId) {
    const isNewActionable =
      !!detectNewActionableIntent(text) || !!parsePropertyText(text) || !!parseMatchIntent(text) || !!parseAssistantQuestion(text)
    if (isNewActionable) {
      const conflict = pendingConflicts.set({ chatId, pendingType: 'lead_followup', originalText: text })
      await send(chatId, pendingActionChoicePrompt(), buildPendingActionChoiceKeyboard(conflict.id))
      return
    }
    const fields = extractFollowupFields(text)
    if (hasAnyFollowupField(fields)) {
      const updated = applyFollowupToPayload(activeLead.parsed, fields)
      activeLead.parsed = updated
      aiLeadStates.set(activeLeadKey, activeLead) // patched payload persists → saved on ✅ confirm
      currentRoute = { routeResult: 'draft_updated', draftId: activeLeadKey }
      const card = renderFollowupCard(updated)
      const prompt = followupMissingPrompt(updated)
      await send(chatId, `${card}\n\n${prompt}`, aiLeadDraftKeyboard(activeLeadKey))
      await recordInbox({ message, handler: 'lead_followup_patch', routeResult: 'draft_updated', draftId: activeLeadKey })
      return
    }
    // no extractable field and not a new intent → fall through to normal handling (don't hijack chatter)
  }

  // TELEGRAM-PROPERTY-RENT-PRICE-SANITY-1 — clarification text for an active risky rent draft:
  // "это продажа" → convert; a price ("120к") → patch; "да, аренда"/"да, верно" → confirm. Anything
  // else falls through to normal handling (don't hijack chatter). No AI, no CRM write.
  const activePropKey = activePropertyDraftByChat.get(chatId)
  const activeProp = activePropKey ? propertyDraftStates.get(activePropKey) : null
  if (activeProp && activeProp.chatId === chatId && activeProp.parsed.rentPriceNeedsConfirmation && !activeProp.parsed.rentPriceConfirmed) {
    const lower = text.trim().toLowerCase()
    if (/(?:^|\s)(?:это\s+)?продаж\p{L}*/u.test(lower) || /не\s+аренд/u.test(lower)) {
      activeProp.parsed = convertDraftToSale(activeProp.parsed)
      propertyDraftStates.set(activePropKey, activeProp)
      activePropertyDraftByChat.delete(chatId)
      await send(chatId, renderPropertyCard(activeProp.parsed), propertyDraftKeyboard(activePropKey))
      return
    }
    const corrected = parsePriceCorrection(text, 'rent')
    if (corrected != null) {
      activeProp.parsed = patchDraftPrice(activeProp.parsed, corrected)
      propertyDraftStates.set(activePropKey, activeProp)
      const risky = activeProp.parsed.rentPriceNeedsConfirmation && !activeProp.parsed.rentPriceConfirmed
      if (!risky) activePropertyDraftByChat.delete(chatId)
      await send(chatId, renderPropertyCard(activeProp.parsed), risky ? rentSanityKeyboard(activePropKey) : propertyDraftKeyboard(activePropKey))
      return
    }
    if (/да[,!.\s]|верн\p{L}*|подтвержда|именно|правильн\p{L}*/u.test(lower)) {
      activeProp.parsed = confirmRentPrice(activeProp.parsed)
      propertyDraftStates.set(activePropKey, activeProp)
      activePropertyDraftByChat.delete(chatId)
      await send(chatId, renderPropertyCard(activeProp.parsed), propertyDraftKeyboard(activePropKey))
      return
    }
    // unrecognized → fall through (don't hijack)
  }

  // TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 — strict single-owner routing: the FIRST
  // deterministic handler that returns true OWNS the message and terminates the
  // pipeline; the AI intake/fallback runs ONLY if every deterministic handler
  // declined (returned false). This prevents a deterministic draft AND an AI card
  // both firing for the same message. Order (documented final priority):
  //   1) text-to-task          — explicit task triggers / verb+date-time
  //   2) inbound-lead          — name + phone lead (provider-free)
  //   3) add-note              — note triggers / target markers
  //   4) create-showing        — explicit показ/просмотр triggers
  //   5) update-client         — explicit update marker + client target
  //   6) AI intake (fallback)  — ONLY when none of the above owned the message
  // AI-MULTI-INTENT-DRAFTS-1 — if the message contains ≥2 DISTINCT high-confidence actions,
  // prepare a confirm-gated draft per action (reusing the existing handlers on each segment).
  // Each handler keeps its own behavior (lead dedupe, task client/deal linking, showing deal
  // resolution, ambiguity). Anything short of a clear multi-action message → the unchanged
  // single-owner pipeline below (zero regression for single-intent messages).
  const multiActions = detectMultiIntentSegments(text)
  if (multiActions) {
    currentRoute = null
    // AI-CONTEXT-MEMORY-1 — resolve a same-message client context from the lead segment
    // (existing client only; never invents a clientId). Task segments with a pronoun
    // reference ("позвони ему") and no explicit client inherit it.
    const context = await resolveSameMessageContext(chatId, multiActions)
    const handlerByIntent = {
      task: (seg) => maybeHandleTextToTask(message, chatId, seg, context),
      lead: (seg) => maybeHandleTextToLead(message, chatId, seg),
      showing: (seg) => maybeHandleTextToShowing(message, chatId, seg),
    }
    await send(chatId, 'Я нашёл несколько действий — подтвердите нужные ниже:')
    for (const { segment, intent } of multiActions) {
      try {
        await handlerByIntent[intent](segment)
      } catch (err) {
        console.error(`[telegram-bot] multi-intent "${intent}" failed:`, err && err.message)
      }
    }
    await recordInbox({ message, handler: 'multi_intent', routeResult: 'handled' })
    return
  }

  currentRoute = null // TELEGRAM-INBOX-EVENT-LOG-1 — reset per inbound text message
  // LEAD-DOMINANT-CLIENT-LOOKUP-BYPASS-1 — a lead-dominant free-text message ("…от клиента: …
  // добавь как потенциального покупателя…") must NOT be hijacked by the generic client
  // lookup/search handlers (note/showing/deal_update/update_client), which would otherwise use
  // the raw message as a client search query ("Не нашёл клиента «…»"). When the text is
  // lead-dominant AND is not an explicit lookup/update command, we bypass those handlers so the
  // message falls through to lead intake (the `lead` owner above) or the AI lead_parse fallback.
  // Explicit lookup/update commands ("найди/покажи/открой/что по/обнови/измени клиента …") are
  // preserved (requirement: lead-create wins ONLY when it is not an explicit command).
  const bypassClientLookup = isLeadDominant(text) && !EXPLICIT_CLIENT_CMD_RE.test(text)
  const guarded = (fn) => (bypassClientLookup ? false : fn())
  const routed = await runTextPipeline({
    deterministic: [
      // PROPERTY-CREATE-DRAFT-1 — explicit "добавь/создай/внеси объект/квартиру …" wins first so a
      // property listing is never misrouted to lead/task/note/client-lookup. The parser is strict,
      // so non-property text falls straight through (zero regression for existing flows).
      { name: 'property', run: () => maybeHandleTextToProperty(message, chatId, text) },
      // PROPERTY-MATCHING-FOR-CLIENT-1 — "подбери объекты клиенту" wins before lead (note: `подбер*`
      // is also a lead keyword) so a match request is never consumed by the lead parser.
      { name: 'property_match', run: () => maybeHandleTextToPropertyMatch(message, chatId, text) },
      // TELEGRAM-AI-ASSISTANT-MVP-1 — assistant questions win before task/lead/note so e.g.
      // "Что ответить клиенту: …" (has a colon) is not consumed by the note handler.
      { name: 'assistant', run: () => maybeHandleAssistant(message, chatId, text) },
      { name: 'task', run: () => maybeHandleTextToTask(message, chatId, text) },
      { name: 'lead', run: () => maybeHandleTextToLead(message, chatId, text) },
      { name: 'note', run: () => guarded(() => maybeHandleTextToNote(message, chatId, text)) },
      { name: 'showing', run: () => guarded(() => maybeHandleTextToShowing(message, chatId, text)) },
      { name: 'deal_update', run: () => guarded(() => maybeHandleTextToDealUpdate(message, chatId, text)) },
      { name: 'update_client', run: () => guarded(() => maybeHandleTextToClientUpdate(message, chatId, text)) },
    ],
    // AI intake is the LAST-RESORT fallback — runs ONLY if every deterministic handler declined.
    aiFallback: async () => await handleIntakeLead(message),
    onError: (owner, err) => console.error(`[telegram-bot] deterministic handler "${owner}" failed:`, err && err.message),
  })
  if (routed.handled) {
    // TELEGRAM-INBOX-EVENT-LOG-1 — durable route log (best-effort, never blocks).
    await recordInbox({
      message,
      owner: routed.owner,
      routeResult: (currentRoute && currentRoute.routeResult) || (routed.errored ? 'failed' : 'handled'),
      draftId: currentRoute && currentRoute.draftId,
    })
    return
  }

  // TELEGRAM-RUNTIME-RELIABILITY-1 — non-silent fallback (fires for free text /
  // non-text that every handler above declined, e.g. an empty/sticker message).
  await send(chatId, UNSUPPORTED_FALLBACK_TEXT, MAIN_REPLY_KEYBOARD)
  await recordInbox({ message, handler: 'ignored', routeResult: 'ignored' }) // TELEGRAM-INBOX-EVENT-LOG-1
}

async function sendAutomations() {
  try {
    const [remindersRaw, promptsRaw, followUpsRaw] = await Promise.all([
      crm('/telegram/bot/pending-reminders'),
      crm('/telegram/bot/pending-post-showing'),
      crm('/telegram/bot/pending-follow-ups'),
    ])

    if (!Array.isArray(remindersRaw)) {
      console.error('[automations] pending-reminders returned non-array:', JSON.stringify(remindersRaw))
    }
    if (!Array.isArray(promptsRaw)) {
      console.error('[automations] pending-post-showing returned non-array:', JSON.stringify(promptsRaw))
    }
    if (!Array.isArray(followUpsRaw)) {
      console.error('[automations] pending-follow-ups returned non-array:', JSON.stringify(followUpsRaw))
    }

    const reminders = Array.isArray(remindersRaw) ? remindersRaw : []
    const prompts = Array.isArray(promptsRaw) ? promptsRaw : []
    const followUps = Array.isArray(followUpsRaw) ? followUpsRaw : []

    for (const item of reminders) {
      await send(
        item.chatId,
        `🔔 Показ через 30 минут\n\n<b>${item.dealTitle}</b>\nКлиент: ${item.clientName || 'клиент'}\nАдрес: ${item.propertyAddress || 'не указан'}\nВремя: ${formatDateTime(item.scheduledAt)}`,
        reminderKeyboard(item.dealId),
      )
    }

    for (const item of prompts) {
      await send(
        item.chatId,
        `Как прошёл показ?\n<b>${item.dealTitle}</b> с ${item.clientName || 'клиентом'}\n\nВыберите результат:`,
        postShowingKeyboard(item.dealId),
      )
    }

    for (const item of followUps) {
      await send(
        item.chatId,
        `⏰ ${item.clientName || 'Клиент'} молчит ${item.silentDays} дней\nСделка: <b>${item.dealTitle}</b>\n\nХочешь напомнить о себе?`,
        keyboard([
          [{ text: '💬 Написать в TG', callback_data: `noop:${item.dealId}:tg` }, { text: '📞 Позвонить', callback_data: `noop:${item.dealId}:call` }],
          [{ text: '😴 Не беспокоить', callback_data: `noop:${item.dealId}:sleep` }],
        ]),
      )
    }
  } catch (err) {
    console.error('Automation polling error:', err.message)
  }
}

async function ensurePollingMode() {
  try {
    const info = await tg('getWebhookInfo', {})
    if (info.url) {
      console.warn(`[telegram-bot] Webhook active: "${info.url}". Deleting to enable polling.`)
      try {
        await tg('deleteWebhook', { drop_pending_updates: false })
        console.log('[telegram-bot] Webhook deleted. Polling mode active.')
      } catch (err) {
        console.error('[telegram-bot] Failed to delete webhook:', err.message)
      }
    } else {
      console.log('[telegram-bot] No active webhook. Polling mode clear.')
    }
  } catch (err) {
    console.error('[telegram-bot] Could not check webhook status:', err.message)
  }
}

async function drainPendingUpdates() {
  try {
    const pending = await tg('getUpdates', { timeout: 0 })
    if (!pending.length) return 0
    const maxId = pending.reduce((max, u) => Math.max(max, u.update_id), 0)
    const startOffset = maxId + 1
    // Acknowledge all pending updates so they are not delivered again
    await tg('getUpdates', { timeout: 0, offset: startOffset })
    console.log(`[telegram-bot] Skipped ${pending.length} pending update(s) on startup (last id: ${maxId})`)
    return startOffset
  } catch (err) {
    console.error('[telegram-bot] Failed to drain pending updates on startup:', err.message)
    return 0
  }
}

// TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1 — log runtime identity + warn/fail if a
// staging/prod runtime is running OUTSIDE the managed Docker container. Never prints
// the token. Default = loud warning; set TELEGRAM_REQUIRE_CONTAINER=1 to hard-fail.
function runtimeIdentityCheck(botUsername) {
  let dockerEnvFile = false
  try { dockerEnvFile = require('fs').existsSync('/.dockerenv') } catch { /* fs may be unavailable */ }
  const info = inspectRuntime(process.env, { dockerEnvFile })
  console.log(`[telegram-bot] ${formatRuntimeLine(info, botUsername)}`)
  // INFRA-BOT-CI-CD-HARDENING-1 — log build provenance + record runtime identity in /health.
  console.log(`[telegram-bot] build: gitSha=${buildInfo.gitSha} buildTime=${buildInfo.buildTime} version=${buildInfo.imageVersion} role=${buildInfo.role} env=${info.env}`)
  health.setMeta({ environment: info.env, botUsername: botUsername || null, container: !!info.container })
  const g = evaluateGuard(info)
  if (g.level === 'warn') {
    console.warn(`[telegram-bot] ⚠ ${g.message}`)
  } else if (g.level === 'fail') {
    console.error(`[telegram-bot] ✖ ${g.message}`)
    process.exit(1)
  }
  return info
}

// LOCAL-DEV-TELEGRAM-ENV-1 — in local/dev mode, refuse to run against a prod/staging
// backend (or with token/lease misconfigured). Runs before the bot contacts the backend
// so a dev box can never accidentally drive the real CRM. Never prints the token.
function localConfigCheck() {
  const res = evaluateLocalConfig(process.env)
  for (const w of res.warnings) console.warn(`[telegram-bot] ⚠ ${w}`)
  if (res.level === 'fail') {
    for (const e of res.errors) console.error(`[telegram-bot] ✖ ${e}`)
    console.error(
      '[telegram-bot] Refusing to start in local mode with unsafe config. Fix CRM_API_URL/CRM_APP_URL ' +
        '(use http://127.0.0.1) or see ai-workspace/qa/local-dev-telegram-env.md.',
    )
    process.exit(1)
  }
  return res
}

// TELEGRAM-RUNTIME-RELIABILITY-1 — safe startup diagnostics (no token/secret printed).
async function startupDiagnostics() {
  console.log(`[telegram-bot] TELEGRAM_BOT_TOKEN: ${token ? 'set (masked)' : 'MISSING'}`)
  console.log(`[telegram-bot] CRM_API_URL: ${crmApiUrl}`) // host path, not a secret
  let botUsername = null
  try {
    const me = await tg('getMe', {})
    botUsername = me.username || me.id
    console.log(`[telegram-bot] getMe OK → @${botUsername}`)
  } catch (err) {
    const c = health.classifyError(err)
    console.error(`[telegram-bot] getMe FAILED → ${c.code}: ${c.message}`)
  }
  // TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1 — runtime identity + manual-process guard
  // (runs before the polling loop starts, so a hard-fail prevents a duplicate poller).
  runtimeIdentityCheck(botUsername)
  try {
    await crm('/health')
    console.log('[telegram-bot] backend /api/health OK')
  } catch (err) {
    const c = health.classifyError(err)
    console.warn(`[telegram-bot] backend health check failed → ${c.code}: ${c.message}`)
  }
  return botUsername
}

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — single-active-runtime lease management (no secrets).
let leaseRenewFailures = 0
function leaseEnabled() {
  const flag = process.env.TELEGRAM_RUNTIME_LEASE
  if (flag != null && flag !== '') {
    const v = String(flag).toLowerCase()
    return v !== '0' && v !== 'false' && v !== 'no'
  }
  let dockerEnvFile = false
  try { dockerEnvFile = require('fs').existsSync('/.dockerenv') } catch { /* fs may be unavailable */ }
  return inspectRuntime(process.env, { dockerEnvFile }).strict // staging/prod on; local/dev off
}
function computeLeaseKey(botUsername) {
  const env = inspectRuntime(process.env, {}).env
  const uname = String(botUsername || 'unknown').replace(/^@/, '')
  return `telegram-bot:${env}:${uname}`
}
async function acquireRuntimeLease(botUsername) {
  leaseKey = computeLeaseKey(botUsername)
  const env = inspectRuntime(process.env, {}).env
  health.setLease({ enabled: true, leaseKey, holderId: `${leaseHolderId.slice(0, 8)}…`, status: 'acquiring' })
  try {
    const res = await leaseClient.acquire({
      leaseKey,
      environment: env,
      botUsername: botUsername ? String(botUsername) : null,
      holderId: leaseHolderId,
      holderHostname: require('os').hostname(),
      holderPid: String(process.pid),
      holderStartedAt: leaseHolderStartedAt,
      ttlSeconds: LEASE_TTL_SECONDS,
    })
    if (res && res.acquired) {
      health.setLease({ acquired: true, status: 'active', expiresAt: res.expiresAt || null, lastRenewedAt: new Date().toISOString() })
      console.log(`[telegram-bot] runtime lease acquired: ${leaseKey}`)
      return true
    }
    health.setLease({ acquired: false, status: 'held_by_other', expiresAt: (res && res.expiresAt) || null })
    console.error(`[telegram-bot] ✖ runtime lease held by another runtime (${leaseKey}) — NOT starting polling. holder=${res && res.holderId}`)
    return false
  } catch (err) {
    // Backend/DB unreachable → cannot confirm we are the sole runtime. FAIL CLOSED (do
    // not start a second poller). The reactive TELEGRAM_409 guard remains the fallback.
    health.setLease({ acquired: false, status: 'disabled', expiresAt: null })
    console.error('[telegram-bot] runtime lease acquire failed (backend unreachable) — NOT starting polling:', err.message)
    return false
  }
}
function onLeaseLost(reason) {
  if (leaseLost) return
  leaseLost = true
  health.setLease({ acquired: false, status: 'lost' })
  health.setPollingActive(false)
  if (leaseTimer) { clearInterval(leaseTimer); leaseTimer = null }
  if (automationTimer) { clearInterval(automationTimer); automationTimer = null }
  if (outboxTimer) { clearInterval(outboxTimer); outboxTimer = null }
  console.error(`[telegram-bot] ✖ runtime lease lost (${reason || 'unknown'}) — stopping polling. Another runtime may have taken over.`)
  // TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — a transient lease loss (renew_failed / renew_denied
  // from a backend/network blip during a CRM web deploy) must NOT stay dead until a manual
  // container restart. Enter a backoff recovery loop that re-acquires via the lease — which
  // is itself the single-active-poller guard, so this can never create a duplicate poller.
  // Duplicate-polling (409) takes the separate hard-stop path (pollingStopped) and is
  // excluded here AND in canRecover below.
  if (!pollingStopped && !shuttingDown && leaseEnabled()) {
    health.setPollingStoppedReason(`lease_lost_${reason || 'unknown'}`)
    leaseRecovery.start(reason || 'unknown')
  }
}
function startLeaseRenew() {
  leaseRenewFailures = 0
  health.setLeaseRenewFailures(0)
  leaseTimer = setInterval(async () => {
    if (leaseLost || pollingStopped) return
    try {
      const res = await leaseClient.renew(leaseKey, leaseHolderId, LEASE_TTL_SECONDS)
      if (res && res.renewed) {
        leaseRenewFailures = 0
        health.setLeaseRenewFailures(0)
        health.setLease({ acquired: true, status: 'active', expiresAt: res.expiresAt || null, lastRenewedAt: new Date().toISOString() })
      } else {
        onLeaseLost((res && res.reason) || 'renew_denied') // expired / stolen by another holder
      }
    } catch (err) {
      // A single transient backend blip shouldn't kill the runtime; repeated failures
      // (≈ past TTL) mean the lease is effectively lost → recover (see onLeaseLost).
      leaseRenewFailures += 1
      health.setLeaseRenewFailures(leaseRenewFailures)
      console.error(`[telegram-bot] lease renew error (${leaseRenewFailures}):`, err.message)
      if (leaseRenewFailures >= 2) onLeaseLost('renew_failed')
    }
  }, LEASE_RENEW_MS)
}
async function releaseRuntimeLease() {
  if (!leaseKey) return
  try { await leaseClient.release(leaseKey, leaseHolderId) } catch (err) { console.error('[telegram-bot] lease release failed:', err.message) }
}

// TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — recovery controller (capped backoff 5s→10s→20s→…60s
// with ±10% jitter). canRecover() is the safety gate: never recover while shutting down or
// after a duplicate-polling (409) hard stop. acquire() re-acquires via the DB lease, so a
// recovery attempt is single-poller-safe by construction.
const leaseRecovery = createLeaseRecovery({
  acquire: () => acquireRuntimeLease(currentBotUsername),
  onRecovered: () => resumePollingAfterRecovery(),
  canRecover: () => !shuttingDown && !pollingStopped,
  onSchedule: (info) => {
    health.setLeaseRecovery({ active: true, reason: info.reason, attempts: info.attempt, nextAttemptAt: info.nextAttemptAt })
  },
  log: (event, fields) => {
    const detail = fields && fields.detail ? ` ${fields.detail}` : ''
    console.log(`[telegram-bot] ${event}${detail}`)
  },
})

// TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — resume polling after the lease is re-acquired. Mirrors
// the post-acquire startup in poll() (renew + automation/outbox timers + getUpdates loop) but
// skips one-time command/menu registration. Resets the transient lease-loss state.
async function resumePollingAfterRecovery() {
  leaseLost = false
  leaseRenewFailures = 0
  health.setLeaseRenewFailures(0)
  health.clearPollingStoppedReason()
  health.clearLeaseRecovery()
  health.setPollingActive(true)
  startLeaseRenew()
  startBackgroundTimers()
  console.log('[telegram-bot] lease_recovered → polling_resumed')
  void runPollingLoop()
}

function startBackgroundTimers() {
  automationTimer = setInterval(sendAutomations, 5 * 60 * 1000)
  void sendAutomations()
  // TELEGRAM-OUTBOX-RETRY-1 — resend due outbound messages on an interval (survives restarts).
  outboxTimer = setInterval(() => { void processOutboxRetries() }, 60 * 1000)
  void processOutboxRetries()
}

// TELEGRAM-RUNTIME-RELIABILITY-1 — optional safe health endpoint (opt-in via env).
function startHealthServer() {
  const port = process.env.BOT_HEALTH_PORT
  if (!port) {
    console.log('[telegram-bot] health endpoint disabled (set BOT_HEALTH_PORT to enable)')
    return
  }
  const http = require('http')
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/health' || req.url === '/health/telegram')) {
      const snap = health.snapshot() // safe JSON only — no secrets
      const body = req.url === '/health/telegram'
        ? { status: snap.status, pollingActive: snap.pollingActive, telegramApi: snap.telegramApi, updates: snap.updates, consecutivePollingErrors: snap.consecutivePollingErrors, duplicatePollingDetected: snap.duplicatePollingDetected, pollingStoppedReason: snap.pollingStoppedReason, lastError: snap.lastError }
        : snap
      res.writeHead(snap.status === 'down' ? 503 : 200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
      return
    }
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'not_found' }))
  })
  server.on('error', (err) => console.error('[telegram-bot] health server error:', health.classifyError(err).message))
  server.listen(Number(port), () => console.log(`[telegram-bot] health endpoint on :${port} (GET /health, /health/telegram)`))
}

// TELEGRAM-DUPLICATE-POLLING-GUARD-1 — another consumer is polling the same bot
// token (TELEGRAM_409). Stop polling for THIS runtime, mark health unhealthy with a
// clear secret-free reason, and stop the automation push interval so this degraded
// runtime never sends duplicate user messages. The process stays alive so the
// /health endpoint can expose the degraded state for the operator. NOT a distributed
// lock (TELEGRAM-RUNTIME-LEASE-LOCK-1) and NOT draft persistence (DRAFT-PERSISTENCE-1).
// TELEGRAM-OUTBOX-RETRY-1 — resend due outbound messages from the durable outbox.
// `markSending` is the claim (pending/retry_scheduled → sending, increments attempts);
// only the claim winner resends, so a message already sent (excluded by the due query)
// is never re-sent and concurrent workers don't double-send. Bounded by maxAttempts
// (scheduleRetry exhausts → failed). Survives restarts (state is in the DB). Skipped
// while the runtime is duplicate-polling degraded.
async function processOutboxRetries() {
  if (pollingStopped || leaseLost) return
  let due
  try {
    due = await outboxClient.fetchDue(20)
  } catch (err) {
    console.error('[telegram-bot] outbox due-fetch failed:', err.message)
    return
  }
  for (const msg of due) {
    const { id, chatId, payload } = msg || {}
    if (!id || !chatId) continue
    if (!payload || !payload.method || !payload.body) {
      try { await outboxClient.markFailed(id, chatId, { errorCode: 'BAD_PAYLOAD' }) } catch { /* best-effort */ }
      continue
    }
    try {
      const claim = await outboxClient.markSending(id, chatId)
      if (!claim || !claim.ok) continue // lost the claim / not due anymore
      const result = await tg(payload.method, payload.body)
      try { await outboxClient.markSent(id, chatId, result && result.message_id) } catch { /* best-effort */ }
    } catch (err) {
      const cls = classifyOutboundError(err)
      try {
        if (cls.kind === 'transient') await outboxClient.scheduleRetry(id, chatId, { errorCode: cls.code, errorMessage: err.message })
        else await outboxClient.markFailed(id, chatId, { errorCode: cls.code, errorMessage: err.message })
      } catch { /* best-effort */ }
    }
  }
}

function stopPollingForDuplicate(err) {
  if (pollingStopped) return
  pollingStopped = true
  health.recordDuplicatePolling(err) // sets pollingActive=false + duplicatePollingDetected + reason; classifies TELEGRAM_409
  if (automationTimer) { clearInterval(automationTimer); automationTimer = null }
  if (outboxTimer) { clearInterval(outboxTimer); outboxTimer = null } // TELEGRAM-OUTBOX-RETRY-1 — stop retries on degraded runtime
  if (leaseTimer) { clearInterval(leaseTimer); leaseTimer = null } // TELEGRAM-RUNTIME-LEASE-LOCK-1 — stop renew on degraded runtime
  console.error(
    '[telegram-bot] ✖ Telegram duplicate polling consumer detected (TELEGRAM_409). Stopping polling for this runtime. ' +
    'Another consumer is using the same bot token — remove the duplicate (docker ps · ps aux for manual node src/bot.js · ' +
    'getWebhookInfo) and restart the intended Docker container. Health: status=down, pollingStoppedReason=duplicate_polling_consumer.',
  )
}

async function poll() {
  console.log('Telegram bot polling started')
  // TELEGRAM-BOT-RUNTIME-PORTABILITY-1: only ONE instance may poll per BOT_TOKEN.
  // Running a second poller for the same token causes 409 Conflict / instability.
  // TELEGRAM-DUPLICATE-POLLING-GUARD-1 now degrades + stops this runtime on 409.
  console.warn('[telegram-bot] ⚠ Ensure only ONE telegram-bot instance is polling for this BOT_TOKEN (duplicate polling → 409 Conflict).')
  // LOCAL-DEV-TELEGRAM-ENV-1 — gate BEFORE any backend contact so a local run can never
  // reach a prod/staging CRM. No-op (ok) for staging/prod (runtimeGuard owns that path).
  localConfigCheck()
  startHealthServer()
  const botUsername = await startupDiagnostics()

  // TELEGRAM-RUNTIME-LEASE-LOCK-1 — acquire the single-active-runtime lease BEFORE any
  // polling/automation/outbox starts. If another runtime holds it (or the backend is
  // unreachable), do NOT start polling — keep the health server alive so the lease
  // state is observable. Disabled for local/dev (see leaseEnabled).
  if (leaseEnabled()) {
    const ok = await acquireRuntimeLease(botUsername)
    if (!ok) {
      health.setPollingActive(false)
      console.error('[telegram-bot] polling NOT started — runtime lease not held. (See /health lease.)')
      return
    }
    startLeaseRenew()
  } else {
    health.setLease({ enabled: false, status: 'disabled' })
  }

  currentBotUsername = botUsername
  health.setPollingActive(true)
  void registerBotCommands()
  void configureBotMenuButton()
  startBackgroundTimers()

  await runPollingLoop()
}

// TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — the getUpdates loop, extracted so it can be re-entered
// after a recovered lease (see resumePollingAfterRecovery). Exits when polling is stopped
// (duplicate 409) or the lease is lost; on a recoverable lease loss the recovery controller
// re-acquires the lease and calls this again.
async function runPollingLoop() {
  await ensurePollingMode()

  // Skip updates queued before this loop (re)started to prevent duplicate processing after
  // crash/deploy/recovery. Trade-off: messages sent while the bot was down are ignored.
  let offset = await drainPendingUpdates()

  while (!pollingStopped && !leaseLost) {
    try {
      const updates = await tg('getUpdates', {
        timeout: 30,
        offset,
        allowed_updates: ['message', 'callback_query'],
      })
      health.recordPollingOk()
      lastLoggedPollErrorCode = null

      for (const update of updates) {
        // Advance offset before processing — if handler throws, update is still
        // acknowledged on the next getUpdates call and not retried.
        offset = update.update_id + 1
        health.recordUpdateReceived()
        try {
          if (update.callback_query) await handleCallback(update.callback_query)
          if (update.message) await handleMessage(update.message)
        } catch (err) {
          console.error('[telegram-bot] update processing failed:', err)
          const chatId = chatIdOf(update)
          if (chatId) await send(chatId, getUserFriendlyError(err, 'update'))
        }
      }
    } catch (err) {
      // TELEGRAM-DUPLICATE-POLLING-GUARD-1 — a 409 means another consumer owns this
      // token: stop (don't retry aggressively, don't double-process). Terminal state.
      if (health.classifyError(err).code === 'TELEGRAM_409') {
        stopPollingForDuplicate(err)
        break
      }
      const c = health.recordPollingError(err)
      // Throttle noisy logs: log on first occurrence / code change, then every 10th.
      if (c.code !== lastLoggedPollErrorCode || health.snapshot().consecutivePollingErrors % 10 === 0) {
        console.error(`[telegram-bot] Polling error → ${c.code}: ${c.message}`)
        lastLoggedPollErrorCode = c.code
      }
      await new Promise((resolve) => setTimeout(resolve, 3000))
    }
  }
}

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — best-effort lease release on shutdown so another
// runtime can take over immediately (instead of waiting for the TTL to expire).
// `shuttingDown` is declared in module scope (near the lease state) so the recovery
// controller's canRecover() guard can see it.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    if (shuttingDown) return
    shuttingDown = true
    // TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — cancel any in-flight recovery loop so it can't
    // re-acquire the lease (or keep timers alive) during shutdown.
    try { leaseRecovery.stop() } catch { /* best-effort */ }
    console.log(`[telegram-bot] ${sig} received — releasing runtime lease and exiting.`)
    void releaseRuntimeLease().finally(() => process.exit(0))
  })
}

void poll()
