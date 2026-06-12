#!/usr/bin/env node
'use strict'

// LOCAL-DEV-TELEGRAM-ENV-1 — print the local-config guard verdict WITHOUT starting the
// bot or touching the network. Use it to sanity-check telegram-bot/.env before `npm run dev`.
//   npm --prefix telegram-bot run check:config
// Never prints TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_SECRET (the guard only checks presence).

require('dotenv').config()
const { evaluateLocalConfig } = require('../src/localConfigGuard')

const res = evaluateLocalConfig(process.env)
console.log(`[check:config] declared mode: ${res.mode}`)
console.log(`[check:config] CRM_API_URL: ${process.env.CRM_API_URL || '(unset)'}`) // host path, not a secret
console.log(`[check:config] CRM_APP_URL: ${process.env.CRM_APP_URL || '(unset)'}`)
console.log(`[check:config] TELEGRAM_BOT_TOKEN: ${process.env.TELEGRAM_BOT_TOKEN ? 'set (masked)' : 'MISSING'}`)
console.log(`[check:config] TELEGRAM_RUNTIME_LEASE: ${process.env.TELEGRAM_RUNTIME_LEASE || '(unset → off for local)'}`)

for (const w of res.warnings) console.warn(`  ⚠ ${w}`)
for (const e of res.errors) console.error(`  ✖ ${e}`)

if (res.level === 'fail') {
  console.error('[check:config] RESULT: FAIL — the bot would refuse to start. Fix the above.')
  process.exit(1)
}
console.log(`[check:config] RESULT: ${res.level === 'warn' ? 'OK (with warnings)' : 'OK'}`)
