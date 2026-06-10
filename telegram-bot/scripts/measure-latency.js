'use strict'

// TELEGRAM-BOT-RUNTIME-PORTABILITY-1 — safe latency probe for the telegram-bot
// runtime. Run FROM the bot runtime to measure egress to Telegram + the backend
// before/after moving to a new low-latency host. No new deps (node builtins only).
//
// SAFETY:
//   - NEVER prints the bot token or the bot secret (or the token-bearing URL).
//   - READ-ONLY: getMe + GETs only. It does NOT send a message unless you pass
//     --send <chatId> (owner-approved test chat) AND set ALLOW_SEND=1.
//   - No CRM writes, no provider/AI, no ledger.
//
// Usage (token/secret come from env — load your .env or export them):
//   node scripts/measure-latency.js
//   node scripts/measure-latency.js --runs 5
//   ALLOW_SEND=1 node scripts/measure-latency.js --send <CHAT_ID>   # owner-approved only

const dns = require('dns').promises

const token = process.env.TELEGRAM_BOT_TOKEN
const botSecret = process.env.TELEGRAM_BOT_SECRET
const crmApiUrl = process.env.CRM_API_URL || 'http://127.0.0.1:5001/api'
const telegramApi = token ? `https://api.telegram.org/bot${token}` : null

const args = process.argv.slice(2)
function argVal(name, def) {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : def
}
const RUNS = Math.max(1, Math.min(10, Number(argVal('--runs', '3')) || 3))
const sendChatId = argVal('--send', null)
const allowSend = process.env.ALLOW_SEND === '1' && sendChatId

function ms(start) {
  return Math.round((Number(process.hrtime.bigint() - start) / 1e6))
}
async function timeIt(label, fn) {
  const samples = []
  let lastErr = null
  for (let i = 0; i < RUNS; i++) {
    const t0 = process.hrtime.bigint()
    try {
      await fn()
      samples.push(ms(t0))
    } catch (err) {
      lastErr = err
    }
  }
  if (!samples.length) {
    console.log(`✖ ${label.padEnd(34)} FAILED → ${safeErr(lastErr)}`)
    return
  }
  samples.sort((a, b) => a - b)
  const min = samples[0]
  const max = samples[samples.length - 1]
  const med = samples[Math.floor(samples.length / 2)]
  console.log(`✓ ${label.padEnd(34)} median ${med}ms  (min ${min} / max ${max}, n=${samples.length}/${RUNS})`)
}

// Classify/redact errors — never leak the token (which is embedded in telegramApi).
function safeErr(err) {
  if (!err) return 'unknown'
  const code = err.code || (err.cause && err.cause.code) || ''
  const msg = String(err.message || '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .slice(0, 120)
  return [code, msg].filter(Boolean).join(' ') || 'error'
}

async function main() {
  console.log('=== telegram-bot latency probe ===')
  console.log(`token: ${token ? 'set (masked)' : 'MISSING'} · secret: ${botSecret ? 'set (masked)' : 'MISSING'} · CRM_API_URL: ${crmApiUrl} · runs: ${RUNS}`)

  await timeIt('DNS api.telegram.org', () => dns.lookup('api.telegram.org'))
  await timeIt('HTTPS HEAD api.telegram.org', async () => {
    const r = await fetch('https://api.telegram.org', { method: 'HEAD' })
    void r.status
  })

  if (telegramApi) {
    await timeIt('Telegram getMe', async () => {
      const r = await fetch(`${telegramApi}/getMe`)
      const d = await r.json()
      if (!d.ok) throw new Error(d.description || 'getMe not ok')
    })
  } else {
    console.log('… Telegram getMe skipped (TELEGRAM_BOT_TOKEN not set)')
  }

  const backendHost = crmApiUrl.replace(/\/api\/?$/, '')
  await timeIt('DNS backend host', async () => {
    try { await dns.lookup(new URL(backendHost).hostname) } catch { /* localhost/ip ok */ }
  })
  await timeIt('Backend /api/health', async () => {
    const r = await fetch(`${crmApiUrl}/health`, { headers: botSecret ? { 'x-telegram-bot-secret': botSecret } : {} })
    if (!r.ok) throw new Error(`health ${r.status}`)
  })

  if (allowSend) {
    console.log(`(owner-approved) sending one test message to chat ${sendChatId} …`)
    await timeIt('Telegram sendMessage', async () => {
      const r = await fetch(`${telegramApi}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: sendChatId, text: 'Comisio latency probe ✅ (safe to ignore)' }),
      })
      const d = await r.json()
      if (!d.ok) throw new Error(d.description || 'sendMessage not ok')
    })
  } else if (sendChatId) {
    console.log('… sendMessage requested but ALLOW_SEND!=1 — skipped (set ALLOW_SEND=1 with owner approval)')
  }

  console.log('=== done (no token/secret printed; no CRM writes) ===')
}

main().catch((err) => {
  console.error('probe failed:', safeErr(err))
  process.exit(1)
})
