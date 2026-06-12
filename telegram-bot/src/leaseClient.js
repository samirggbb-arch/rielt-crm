'use strict'

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — thin async client for the DB-backed runtime lease
// (backend = source of truth). Bot-secret guarded via the injected `crm` helper.
// No secrets: leaseKey = env+botUsername; holderId is a per-process random id.

function createLeaseClient(crm) {
  if (typeof crm !== 'function') throw new Error('createLeaseClient requires a crm function')
  const post = (path, body) => crm(path, { method: 'POST', body: JSON.stringify(body) })
  return {
    acquire(input) {
      return post('/telegram/bot/runtime-lease/acquire', input)
    },
    renew(leaseKey, holderId, ttlSeconds) {
      return post('/telegram/bot/runtime-lease/renew', { leaseKey, holderId, ttlSeconds })
    },
    release(leaseKey, holderId) {
      return post('/telegram/bot/runtime-lease/release', { leaseKey, holderId })
    },
  }
}

module.exports = { createLeaseClient }
