// load-tests/k6/config.js
// Env-driven config + host classification + safety helpers for the k6 harness.
//
// All values come from __ENV. Never hardcode credentials, never hardcode hosts.
// See README.md for the full env var list and safety rules.

const DEFAULT_BASE_URL = 'https://staging.evometr.ru'

const RAW_BASE_URL = __ENV.BASE_URL || DEFAULT_BASE_URL
export const BASE_URL = stripTrailingSlash(RAW_BASE_URL)
export const API_BASE_URL = stripTrailingSlash(__ENV.API_BASE_URL || `${BASE_URL}/api`)

export const RUN_ID = __ENV.RUN_ID || `loadtest-${Date.now()}`

const HOST = lowerHost(BASE_URL)

const STAGING_HOSTS = ['staging.evometr.ru']
const PRODUCTION_HOSTS = ['comisio.ru', 'www.comisio.ru', 'api.comisio.ru']

export const ENVIRONMENT = classifyEnvironment(HOST)

// Feature flags — all default-off. Writes are never enabled by default.
export const ALLOW_STAGING_WRITES = truthy(__ENV.ALLOW_STAGING_WRITES)
export const ALLOW_PRODUCTION_READONLY = truthy(__ENV.ALLOW_PRODUCTION_READONLY)

// Hard-disabled flag. Real Avito actions belong to AVITO-INTEGRATION-SMOKE-1.
// This constant exists only so the harness can refuse to run if anyone tries to flip it.
export const ENABLE_AVITO_REAL_ACTIONS = false

export const AUTH_TOKEN = __ENV.AUTH_TOKEN || ''

// ── Helpers ──────────────────────────────────────────────────────────────────

export function isProduction() {
  return ENVIRONMENT === 'production'
}

export function isStaging() {
  return ENVIRONMENT === 'staging'
}

export function isLocal() {
  return ENVIRONMENT === 'local'
}

/**
 * Hard-block writes against production unless the caller has explicit owner sign-off
 * (which this harness never grants). Call this at the top of every write scenario.
 */
export function requireNotProductionForWrites() {
  if (isProduction()) {
    throw new Error(
      `[loadtest-safety] Refusing to run write scenario against production host "${HOST}". ` +
      `Writes are only permitted against staging hosts.`,
    )
  }
  if (!ALLOW_STAGING_WRITES) {
    throw new Error(
      `[loadtest-safety] Writes are disabled. Set ALLOW_STAGING_WRITES=true to enable on staging only.`,
    )
  }
  if (!isStaging() && !isLocal()) {
    throw new Error(
      `[loadtest-safety] Writes are only allowed on staging or local hosts. Got "${HOST}".`,
    )
  }
}

/**
 * Tag a payload field so owner can clean up afterwards. Use in notes/description fields.
 * Returns a string like "[loadtest] loadtest-1717771717 clients-1".
 */
export function loadtestTag(name) {
  return `[loadtest] ${RUN_ID} ${name || ''}`.trim()
}

// ── Internal ─────────────────────────────────────────────────────────────────

function classifyEnvironment(host) {
  if (STAGING_HOSTS.some((h) => host.includes(h))) return 'staging'
  if (PRODUCTION_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    // Defensive: classify as production unless it explicitly carries the staging prefix.
    if (!host.includes('staging.')) return 'production'
  }
  return 'local'
}

function lowerHost(url) {
  const stripped = url.replace(/^https?:\/\//i, '')
  const slashAt = stripped.indexOf('/')
  return (slashAt >= 0 ? stripped.slice(0, slashAt) : stripped).toLowerCase()
}

function stripTrailingSlash(s) {
  return typeof s === 'string' ? s.replace(/\/+$/, '') : s
}

function truthy(v) {
  if (v === undefined || v === null) return false
  const s = String(v).trim().toLowerCase()
  return s === 'true' || s === '1' || s === 'yes' || s === 'on'
}
