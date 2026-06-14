'use strict'

// INFRA-BOT-CI-CD-HARDENING-1 — build/runtime provenance for the Telegram bot.
// Stale-bot drift (a container running old code while the backend was fresh) was a
// root cause of two incidents and was NOT observable from the outside. This surfaces
// gitSha / buildTime / imageVersion in /health + startup logs so freshness is a
// `curl` away. Values come from Docker build args (GIT_SHA / BUILD_TIME / IMAGE_VERSION),
// set by CI; they fall back to 'unknown' / package.json version for local runs.
//
// PURE: reads only env + package.json. No secrets, no network, no side effects.

const SERVICE_NAME = 'telegram-bot'

function readPackageVersion() {
  try {
    return require('../package.json').version || 'unknown'
  } catch {
    return 'unknown'
  }
}

function clean(v) {
  return v != null && String(v).trim() !== '' ? String(v).trim() : null
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{serviceName:string, role:string, gitSha:string, buildTime:string, imageVersion:string, version:string}}
 */
function getBuildInfo(env = process.env) {
  const pkgVersion = readPackageVersion()
  return {
    serviceName: SERVICE_NAME,
    role: 'telegram-bot',
    gitSha: clean(env.GIT_SHA) || 'unknown',
    buildTime: clean(env.BUILD_TIME) || 'unknown',
    imageVersion: clean(env.IMAGE_VERSION) || pkgVersion,
    version: pkgVersion,
  }
}

module.exports = { getBuildInfo, SERVICE_NAME }
