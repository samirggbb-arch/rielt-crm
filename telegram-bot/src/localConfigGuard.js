'use strict'

// LOCAL-DEV-TELEGRAM-ENV-1 — a guard that refuses to start the bot in LOCAL/DEV
// mode against staging/prod-like config. The staging incident (a manual poller next
// to the managed container) showed how easy it is to point a "local" run at the wrong
// backend/token. This guard makes that loud + fatal *before* the bot touches the
// backend, so a dev box can never accidentally drive the prod/staging CRM.
//
// Scope split with runtimeGuard.js: runtimeGuard enforces the STRICT staging/prod
// rule (must run inside the managed Docker container). THIS module enforces the
// LOCAL/DEV rule (CRM URLs must be localhost; never a prod/staging host). When the
// declared env is staging/prod this module returns `ok` and defers to runtimeGuard.
//
// PURE module: no network, no fs, no process.exit, no env mutation, no side effects
// at import. NEVER reads, logs, or returns TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_SECRET —
// it only checks token PRESENCE (boolean), never the value.

// Hosts that must never appear in a LOCAL run's CRM URLs. `comisio.ru` also matches
// `www.comisio.ru` and `api.comisio.ru`.
const FORBIDDEN_HOSTS = [/(^|\.)comisio\.ru$/i, /(^|\.)evometr\.ru$/i]

function truthy(v) {
  if (v == null) return false
  const s = String(v).toLowerCase()
  return s !== '' && s !== '0' && s !== 'false' && s !== 'no'
}

// The env the OPERATOR declared (intent), NOT one re-derived from the URL. We must
// keep these separate: the whole point is to catch "APP_ENV=local but CRM_API_URL is
// a prod host". APP_ENV wins; otherwise fall back to NODE_ENV; default local.
function declaredEnv(env = {}) {
  const appEnv = String(env.APP_ENV || '').toLowerCase()
  if (appEnv === 'prod' || appEnv === 'production') return 'prod'
  if (appEnv === 'staging') return 'staging'
  if (appEnv === 'local' || appEnv === 'development' || appEnv === 'dev') return 'local'
  // No explicit APP_ENV → infer from NODE_ENV. Only NODE_ENV=production is strict.
  if (String(env.NODE_ENV || '').toLowerCase() === 'production') return 'prod-unknown'
  return 'local'
}

// Extract the bare hostname from a URL that may lack a protocol, carry a port,
// userinfo, a path, or be an IPv6 literal. Returns '' for empty input.
function hostOf(url) {
  let rest = String(url || '').trim()
  if (!rest) return ''
  rest = rest.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '') // strip scheme
  rest = rest.split(/[/?#]/)[0] // strip path/query/fragment
  rest = rest.split('@').pop() // strip userinfo
  if (rest.startsWith('[')) {
    const m = rest.match(/^\[([^\]]+)\]/) // IPv6 literal
    return m ? m[1].toLowerCase() : rest.toLowerCase()
  }
  return rest.split(':')[0].toLowerCase() // strip :port
}

function isLocalhost(url) {
  const h = hostOf(url)
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.localhost')
  )
}

function isForbiddenHost(url) {
  const h = hostOf(url)
  return !!h && FORBIDDEN_HOSTS.some((re) => re.test(h))
}

/**
 * Evaluate the local/dev runtime config. Returns a plain, secret-free descriptor:
 *   { level: 'ok'|'warn'|'fail', mode, errors: string[], warnings: string[] }
 * `errors` ⇒ refuse to start (fail). `warnings` are advisory (start, but noisy).
 * For staging/prod the result is always `ok` (runtimeGuard owns that path).
 */
function evaluateLocalConfig(env = {}) {
  const mode = declaredEnv(env)
  if (mode !== 'local') return { level: 'ok', mode, errors: [], warnings: [] }

  const errors = []
  const warnings = []
  const apiUrl = String(env.CRM_API_URL || '')
  const appUrl = String(env.CRM_APP_URL || '')
  const allowRemote = truthy(env.ALLOW_REMOTE_CRM_IN_LOCAL)

  // 1) Hard block: prod/staging hosts in a local run. The override flag does NOT relax
  //    this — pointing a local bot at the real CRM is never an accident we tolerate.
  if (isForbiddenHost(apiUrl)) {
    errors.push(`CRM_API_URL points to a prod/staging host (${hostOf(apiUrl)}) while in local mode. Use http://127.0.0.1:5001/api.`)
  }
  if (isForbiddenHost(appUrl)) {
    errors.push(`CRM_APP_URL points to a prod/staging host (${hostOf(appUrl)}) while in local mode. Use http://127.0.0.1:5173.`)
  }

  // 2) CRM_API_URL must be localhost unless explicitly overridden (e.g. a LAN backend).
  if (apiUrl && !isLocalhost(apiUrl) && !isForbiddenHost(apiUrl)) {
    if (allowRemote) {
      warnings.push(`CRM_API_URL is not localhost (${hostOf(apiUrl)}) — allowed by ALLOW_REMOTE_CRM_IN_LOCAL=1. Ensure this is NOT a prod/staging backend.`)
    } else {
      errors.push(`CRM_API_URL is not localhost (${hostOf(apiUrl)}) in local mode. Set http://127.0.0.1:5001/api, or ALLOW_REMOTE_CRM_IN_LOCAL=1 to override for a trusted non-prod host.`)
    }
  }

  // 3) CRM_APP_URL SHOULD be localhost for this MVP (no tunnel/Mini App locally yet).
  if (appUrl && !isLocalhost(appUrl) && !isForbiddenHost(appUrl)) {
    warnings.push(`CRM_APP_URL is not localhost (${hostOf(appUrl)}). Mini App/tunnel is out of scope locally — http://127.0.0.1:5173 is expected.`)
  }

  // 4) Token must be present (presence only — never log/return the value).
  if (!truthy(env.TELEGRAM_BOT_TOKEN)) {
    errors.push('TELEGRAM_BOT_TOKEN is missing. Create a SEPARATE dev bot via @BotFather — never use the staging/prod token.')
  }

  // 5) Lease should stay off locally (it needs the backend + a DB lease row). It is
  //    off by default for local; warn only if the operator explicitly turned it on.
  if (truthy(env.TELEGRAM_RUNTIME_LEASE)) {
    warnings.push('TELEGRAM_RUNTIME_LEASE is enabled in local mode — the bot will require the backend lease endpoints. Unset it for plain local text testing.')
  }

  const level = errors.length ? 'fail' : warnings.length ? 'warn' : 'ok'
  return { level, mode, errors, warnings }
}

module.exports = {
  declaredEnv,
  hostOf,
  isLocalhost,
  isForbiddenHost,
  evaluateLocalConfig,
}
