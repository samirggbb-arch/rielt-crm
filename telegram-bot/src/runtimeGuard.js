'use strict'

// TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1 — runtime self-identification + a guard
// against running the bot in staging/prod mode OUTSIDE the managed Docker
// container. A manual `node src/bot.js` / `npm start` alongside the managed
// container creates a SECOND poller for the same bot token → TELEGRAM_409 +
// duplicate replies (the staging incident). This module classifies the runtime
// and decides warn vs fail; the caller does the logging / process.exit.
//
// PURE module: no network, no fs, no process.exit, no env mutation, no side
// effects at import. Signals (e.g. /.dockerenv presence) are INJECTED so it is
// fully unit-testable. NEVER reads or emits TELEGRAM_BOT_TOKEN/SECRET.
//
// Deliberately NOT here (separate tasks): distributed lease (RUNTIME-LEASE-LOCK-1),
// draft persistence (DRAFT-PERSISTENCE-1), full 409 degraded mode (DUPLICATE-POLLING-GUARD-1).

/** Classify the deployment environment from env vars (no secrets). */
function detectEnv(env = {}) {
  const appEnv = String(env.APP_ENV || '').toLowerCase()
  if (appEnv === 'prod' || appEnv === 'production') return 'prod'
  if (appEnv === 'staging') return 'staging'
  const urls = `${env.CRM_API_URL || ''} ${env.CRM_APP_URL || ''}`
  if (/comisio\.ru/i.test(urls)) return 'prod'
  if (/staging\.evometr\.ru/i.test(urls)) return 'staging'
  // NODE_ENV=production without a recognized URL → treat as a production-grade
  // runtime of unknown target (still strict). Otherwise local/dev.
  if (String(env.NODE_ENV || '').toLowerCase() === 'production') return 'prod-unknown'
  return 'local'
}

function truthy(v) {
  if (v == null) return false
  const s = String(v).toLowerCase()
  return s !== '' && s !== '0' && s !== 'false' && s !== 'no'
}

/**
 * Inspect the runtime. `signals.dockerEnvFile` = caller's fs.existsSync('/.dockerenv').
 * Returns a plain, secret-free descriptor.
 */
function inspectRuntime(env = {}, signals = {}) {
  const envName = detectEnv(env)
  const productionMode = String(env.NODE_ENV || '').toLowerCase() === 'production'
  const dockerEnvFile = !!signals.dockerEnvFile
  const containerEnv = truthy(env.container) || !!env.KUBERNETES_SERVICE_HOST
  // Container hostnames are the short 12-hex container id by default.
  const hostnameLooksContainer = /^[0-9a-f]{12}$/i.test(String(env.HOSTNAME || ''))
  const container = dockerEnvFile || containerEnv || hostnameLooksContainer
  // "strict" runtimes (staging/prod/production-mode) must run inside the container.
  const strict = envName === 'prod' || envName === 'staging' || envName === 'prod-unknown' || productionMode
  return {
    env: envName,
    productionMode,
    container,
    managed: container, // best available signal: in-container ⇒ managed by Docker
    strict,
    requireContainer: truthy(env.TELEGRAM_REQUIRE_CONTAINER),
  }
}

/** Decide the guard outcome. Strict + not-in-container → warn (or fail if opted in). */
function evaluateGuard(info) {
  if (info && info.strict && !info.container) {
    if (info.requireContainer) {
      return {
        level: 'fail',
        message:
          'Telegram bot started in staging/prod mode OUTSIDE a managed container (TELEGRAM_REQUIRE_CONTAINER set) — ' +
          'refusing to start to avoid a SECOND poller for this bot token (TELEGRAM_409). Run it ONLY via the managed ' +
          'Docker container (comisio-telegram-bot-staging / comisio-telegram-bot-prod).',
      }
    }
    return {
      level: 'warn',
      message:
        'Telegram bot appears to run in staging/prod mode OUTSIDE a managed Docker container. A manual node/npm bot ' +
        'process alongside the container is a SECOND poller for the same token → TELEGRAM_409 + duplicate replies. ' +
        'Run the bot ONLY via comisio-telegram-bot-staging / comisio-telegram-bot-prod. ' +
        'Set TELEGRAM_REQUIRE_CONTAINER=1 to hard-fail instead of warn.',
    }
  }
  return { level: 'ok', message: null }
}

/** One-line startup identity (no secrets; botUsername is public via getMe). */
function formatRuntimeLine(info, botUsername) {
  const u = botUsername ? `@${String(botUsername).replace(/^@/, '')}` : 'unknown'
  return `Telegram bot runtime: env=${info.env}, container=${info.container}, managed=${info.managed}, productionMode=${info.productionMode}, botUsername=${u}`
}

module.exports = {
  detectEnv,
  inspectRuntime,
  evaluateGuard,
  formatRuntimeLine,
}
