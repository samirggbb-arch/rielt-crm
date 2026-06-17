'use strict'

// TELEGRAM-RUNTIME-RELIABILITY-1 — in-memory runtime health/diagnostics for the
// Telegram bot. PURE + dependency-free: no network, no provider, no secrets. It
// only records timestamps/counters and a SAFE classified error code/label, so
// the operator can tell "network/polling is down" from "bot is up but idle".
//
// SAFETY: never stores the bot token, raw user text, full payloads, or full URLs.
// Error messages are classified to a short safe label and redacted of any
// token-like substrings before storage.

const KNOWN_NET_CODES = new Set([
  'UND_ERR_CONNECT_TIMEOUT',
  'ENOTFOUND',
  'ECONNRESET',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ECONNREFUSED',
])

const SAFE_LABELS = {
  UND_ERR_CONNECT_TIMEOUT: 'Connect timeout reaching the API',
  ENOTFOUND: 'DNS lookup failed (host not found)',
  ECONNRESET: 'Connection reset',
  ETIMEDOUT: 'Request timed out',
  EAI_AGAIN: 'Temporary DNS failure',
  ECONNREFUSED: 'Connection refused',
  TELEGRAM_401: 'Telegram API: unauthorized (check bot token)',
  TELEGRAM_409: 'Telegram API: conflict (another getUpdates / webhook active)',
  TELEGRAM_429: 'Telegram API: rate limited',
  NETWORK: 'Network error reaching the API',
  UNKNOWN: 'Unexpected error',
}

/** Strip anything token-like so a stored message can never leak a secret. */
function redact(text) {
  return String(text || '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***') // telegram bot token form
    .replace(/[A-Za-z0-9_-]{30,}/g, '***') // any long opaque token
    .slice(0, 160)
}

/** Map an error to a SAFE { code, message }. Never returns raw secrets/URLs. */
function classifyError(err) {
  if (!err) return { code: 'UNKNOWN', message: SAFE_LABELS.UNKNOWN }
  const rawCode = err.code || (err.cause && err.cause.code) || null
  const msg = String(err.message || '')
  if (rawCode && KNOWN_NET_CODES.has(rawCode)) return { code: rawCode, message: SAFE_LABELS[rawCode] }
  if (/\b401\b|unauthorized/i.test(msg)) return { code: 'TELEGRAM_401', message: SAFE_LABELS.TELEGRAM_401 }
  if (/\b409\b|conflict|terminated by other (getupdates|long ?poll)/i.test(msg)) return { code: 'TELEGRAM_409', message: SAFE_LABELS.TELEGRAM_409 }
  if (/\b429\b|too many requests/i.test(msg)) return { code: 'TELEGRAM_429', message: SAFE_LABELS.TELEGRAM_429 }
  if (/fetch failed|network/i.test(msg)) return { code: rawCode || 'NETWORK', message: SAFE_LABELS.NETWORK }
  return { code: rawCode || 'UNKNOWN', message: redact(msg) || SAFE_LABELS.UNKNOWN }
}

function iso(ms) {
  return ms == null ? null : new Date(ms).toISOString()
}

function createRuntimeHealth(opts = {}) {
  const clock = typeof opts.now === 'function' ? opts.now : () => Date.now()
  const s = {
    serviceStartedAt: clock(),
    lastUpdateReceivedAt: null,
    lastTelegramApiOkAt: null,
    lastTelegramApiErrorAt: null,
    lastPollingErrorAt: null,
    pollingErrorCount: 0,
    consecutivePollingErrors: 0,
    lastSendMessageOkAt: null,
    lastSendMessageErrorAt: null,
    lastBackendOkAt: null,
    lastBackendErrorAt: null,
    pollingActive: false,
    lastErrorCode: null,
    lastErrorMessage: null,
    // TELEGRAM-DUPLICATE-POLLING-GUARD-1 — set when a TELEGRAM_409 (another consumer
    // on the same bot token) stops polling for this runtime.
    duplicatePollingDetected: false,
    duplicatePollingDetectedAt: null,
    pollingStoppedReason: null,
    // TELEGRAM-RUNTIME-LEASE-LOCK-1 — single-active-runtime lease state (no secrets).
    lease: { enabled: false, leaseKey: null, holderId: null, acquired: false, status: 'disabled', expiresAt: null, lastRenewedAt: null },
    // TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — self-recovery after a transient lease loss.
    leaseRenewFailures: 0,
    leaseRecovery: { active: false, reason: null, attempts: 0, nextAttemptAt: null },
    // INFRA-BOT-CI-CD-HARDENING-1 — static identity/build provenance (no secrets).
    meta: {
      serviceName: null, role: null, environment: null, botUsername: null, container: null,
      gitSha: null, buildTime: null, imageVersion: null,
      ...(opts.meta || {}),
    },
  }

  function setError(err) {
    const c = classifyError(err)
    s.lastErrorCode = c.code
    s.lastErrorMessage = c.message
    return c
  }

  const api = {
    recordUpdateReceived() { s.lastUpdateReceivedAt = clock() },
    recordTelegramApiOk() { s.lastTelegramApiOkAt = clock() },
    recordTelegramApiError(err) { s.lastTelegramApiErrorAt = clock(); return setError(err) },
    recordSendOk() { s.lastSendMessageOkAt = clock() },
    recordSendError(err) { s.lastSendMessageErrorAt = clock(); return setError(err) },
    recordBackendOk() { s.lastBackendOkAt = clock() },
    recordBackendError(err) { s.lastBackendErrorAt = clock(); return setError(err) },
    recordPollingOk() { s.consecutivePollingErrors = 0 },
    recordPollingError(err) {
      s.pollingErrorCount += 1
      s.consecutivePollingErrors += 1
      s.lastPollingErrorAt = clock()
      return setError(err)
    },
    setPollingActive(active) { s.pollingActive = !!active },

    // TELEGRAM-RUNTIME-LEASE-LOCK-1 — record the runtime-lease state (secret-safe).
    setLease(patch) { s.lease = { ...s.lease, ...(patch || {}) } },

    // TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — recovery + renew-failure observability (no secrets).
    setLeaseRenewFailures(n) { s.leaseRenewFailures = Math.max(0, Number(n) || 0) },
    setPollingStoppedReason(reason) { s.pollingStoppedReason = reason || null },
    clearPollingStoppedReason() { s.pollingStoppedReason = null },
    // patch.nextAttemptAt is epoch ms (or null); snapshot ISO-formats it.
    setLeaseRecovery(patch) { s.leaseRecovery = { ...s.leaseRecovery, ...(patch || {}) } },
    clearLeaseRecovery() { s.leaseRecovery = { active: false, reason: null, attempts: 0, nextAttemptAt: null } },

    // INFRA-BOT-CI-CD-HARDENING-1 — set static identity/build metadata (no secrets).
    setMeta(patch) { s.meta = { ...s.meta, ...(patch || {}) } },

    // TELEGRAM-DUPLICATE-POLLING-GUARD-1 — record that another consumer is polling
    // the same bot token (TELEGRAM_409). Stops polling for THIS runtime (sets
    // pollingActive=false) and marks the runtime unhealthy with a clear, secret-free
    // reason. Does NOT increment the transient poll-error counters (it is a terminal
    // state, not a retryable blip). Idempotent.
    recordDuplicatePolling(err) {
      const c = setError(err || { message: '409 Conflict: terminated by other getUpdates' })
      s.duplicatePollingDetected = true
      s.duplicatePollingDetectedAt = clock()
      s.pollingStoppedReason = 'duplicate_polling_consumer'
      s.pollingActive = false
      s.lastTelegramApiErrorAt = clock()
      return c
    },
    classifyError,

    /** Safe JSON snapshot for logs / a /health endpoint. No secrets. */
    snapshot() {
      const now = clock()
      let status
      if (!s.pollingActive || s.consecutivePollingErrors >= 3) status = 'down'
      else if (s.consecutivePollingErrors > 0 || (s.lastTelegramApiErrorAt && (!s.lastTelegramApiOkAt || s.lastTelegramApiErrorAt > s.lastTelegramApiOkAt))) status = 'degraded'
      else status = 'ok'
      return {
        // INFRA-BOT-CI-CD-HARDENING-1 — identity + build provenance (no secrets).
        serviceName: s.meta.serviceName,
        role: s.meta.role,
        environment: s.meta.environment,
        botUsername: s.meta.botUsername,
        container: s.meta.container,
        gitSha: s.meta.gitSha,
        buildTime: s.meta.buildTime,
        imageVersion: s.meta.imageVersion,
        status,
        uptimeSec: Math.max(0, Math.round((now - s.serviceStartedAt) / 1000)),
        pollingActive: s.pollingActive,
        pollingErrorCount: s.pollingErrorCount,
        consecutivePollingErrors: s.consecutivePollingErrors,
        telegramApi: { lastOkAt: iso(s.lastTelegramApiOkAt), lastErrorAt: iso(s.lastTelegramApiErrorAt) },
        updates: { lastReceivedAt: iso(s.lastUpdateReceivedAt) },
        sendMessage: { lastOkAt: iso(s.lastSendMessageOkAt), lastErrorAt: iso(s.lastSendMessageErrorAt) },
        backend: { lastOkAt: iso(s.lastBackendOkAt), lastErrorAt: iso(s.lastBackendErrorAt) },
        lastError: { code: s.lastErrorCode, message: s.lastErrorMessage },
        duplicatePollingDetected: s.duplicatePollingDetected,
        duplicatePollingDetectedAt: iso(s.duplicatePollingDetectedAt),
        pollingStoppedReason: s.pollingStoppedReason,
        lease: s.lease,
        // TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — recovery visibility for operators.
        leaseRenewFailures: s.leaseRenewFailures,
        leaseRecovery: {
          active: s.leaseRecovery.active,
          reason: s.leaseRecovery.reason,
          attempts: s.leaseRecovery.attempts,
          nextAttemptAt: iso(s.leaseRecovery.nextAttemptAt),
        },
        serviceStartedAt: iso(s.serviceStartedAt),
        generatedAt: iso(now),
      }
    },
  }
  return api
}

module.exports = { createRuntimeHealth, classifyError, redact, SAFE_LABELS, KNOWN_NET_CODES }
