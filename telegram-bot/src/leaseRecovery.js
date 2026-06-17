'use strict'

// TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — recovery controller for transient runtime-lease
// loss. When the bot loses its lease because of a transient backend/network/renew failure
// (NOT a duplicate-polling 409), it must not stay dead until a container restart. This
// schedules lease RE-ACQUISITION with capped exponential backoff + jitter and, on success,
// invokes onRecovered() to resume polling.
//
// SAFETY: re-acquisition goes through the DB-backed runtime lease, which is itself the
// single-active-poller guard — so a recovery attempt can NEVER create a second poller for
// the same bot token. Duplicate-polling (409) uses a separate hard-stop path in bot.js and
// never enters this loop (the `canRecover` guard also blocks it defensively).
//
// PURE + dependency-injected (acquire / onRecovered / timers / clock / random) so it is
// fully unit-testable with fake timers. No secrets, no network of its own.

const DEFAULT_BASE_DELAYS_MS = [5000, 10000, 20000] // 5s → 10s → 20s …
const DEFAULT_MAX_DELAY_MS = 60000 // … doubling, capped at 60s
const DEFAULT_JITTER_RATIO = 0.1 // ±10%

function createLeaseRecovery(opts = {}) {
  const acquire = opts.acquire
  const onRecovered = opts.onRecovered
  if (typeof acquire !== 'function') throw new Error('createLeaseRecovery requires an acquire function')
  if (typeof onRecovered !== 'function') throw new Error('createLeaseRecovery requires an onRecovered function')

  const canRecover = typeof opts.canRecover === 'function' ? opts.canRecover : () => true
  const onSchedule = typeof opts.onSchedule === 'function' ? opts.onSchedule : () => {}
  const log = typeof opts.log === 'function' ? opts.log : () => {}
  const setTimer = typeof opts.setTimeout === 'function' ? opts.setTimeout : setTimeout
  const clearTimer = typeof opts.clearTimeout === 'function' ? opts.clearTimeout : clearTimeout
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now()
  const random = typeof opts.random === 'function' ? opts.random : Math.random
  const baseDelays = Array.isArray(opts.baseDelaysMs) && opts.baseDelaysMs.length ? opts.baseDelaysMs.slice() : DEFAULT_BASE_DELAYS_MS
  const maxDelay = typeof opts.maxDelayMs === 'number' ? opts.maxDelayMs : DEFAULT_MAX_DELAY_MS
  const jitterRatio = typeof opts.jitterRatio === 'number' ? opts.jitterRatio : DEFAULT_JITTER_RATIO

  let active = false
  let attempts = 0 // attempts scheduled so far
  let timer = null
  let nextAttemptAt = null
  let lastReason = null
  let running = false // an attempt() is awaiting acquire()

  // Backoff: use the base list, then keep doubling the last base value, capped at maxDelay.
  function delayFor(attemptIndex) {
    let base
    if (attemptIndex < baseDelays.length) base = baseDelays[attemptIndex]
    else base = baseDelays[baseDelays.length - 1] * Math.pow(2, attemptIndex - baseDelays.length + 1)
    base = Math.min(base, maxDelay)
    const delta = (random() * 2 - 1) * (base * jitterRatio)
    return Math.max(0, Math.round(base + delta))
  }

  function clearTimerState() {
    if (timer != null) { clearTimer(timer); timer = null }
    nextAttemptAt = null
  }

  function scheduleNext() {
    const delay = delayFor(attempts)
    attempts += 1
    nextAttemptAt = now() + delay
    onSchedule({ active: true, reason: lastReason, attempt: attempts, delayMs: delay, nextAttemptAt })
    log('lease_recovery_scheduled', { detail: `attempt=${attempts} in ${Math.round(delay / 1000)}s` })
    timer = setTimer(runAttempt, delay)
    if (timer && typeof timer.unref === 'function') timer.unref() // never keep the process alive
  }

  async function runAttempt() {
    timer = null
    if (!active) return
    if (!canRecover()) { log('lease_recovery_skipped', { detail: 'guard before attempt (shutdown/duplicate)' }); stop(); return }
    running = true
    log('lease_recovery_attempt', { detail: `attempt=${attempts}` })
    let acquired = false
    try {
      acquired = await acquire()
    } catch (err) {
      acquired = false
      log('lease_recovery_attempt_error', { detail: (err && err.message) || 'error' })
    }
    running = false
    if (!active) return // stopped while awaiting
    if (acquired) {
      log('lease_recovered', { detail: `after ${attempts} attempt(s)` })
      active = false
      clearTimerState()
      try {
        await onRecovered()
      } catch (err) {
        log('lease_recovery_resume_error', { detail: (err && err.message) || 'error' })
      }
      return
    }
    if (!canRecover()) { stop(); return }
    scheduleNext()
  }

  // Begin recovery for a transient lease loss. Idempotent: a second call while already
  // active is a no-op (onLeaseLost is latched, so this is normally called once per loss).
  function start(reason) {
    if (active) return false
    lastReason = reason != null ? String(reason) : null
    if (!canRecover()) { log('lease_recovery_skipped', { detail: 'guard at start (shutdown/duplicate)' }); return false }
    active = true
    attempts = 0
    log('lease_recovery_started', { detail: `reason=${lastReason}` })
    scheduleNext()
    return true
  }

  function stop() {
    if (!active && timer == null) return
    active = false
    clearTimerState()
    log('lease_recovery_stopped', {})
  }

  function state() {
    return { active, attempts, nextAttemptAt, reason: lastReason, running }
  }

  return { start, stop, isActive: () => active, state }
}

module.exports = { createLeaseRecovery, DEFAULT_BASE_DELAYS_MS, DEFAULT_MAX_DELAY_MS, DEFAULT_JITTER_RATIO }
