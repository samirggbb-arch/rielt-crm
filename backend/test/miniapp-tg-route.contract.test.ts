import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// MINIAPP-WHITE-SCREEN-AUTH-ROUTE-FIX-1 — bare /tg had no index route, so the Telegram
// layout rendered an empty <Outlet/> = a pure white screen. Lock the index redirect so the
// bare /tg always lands on the auth entry, and keep TgAuthPage's friendly outside-Telegram
// fallback + guarded Telegram WebApp calls (safe on WebApp 6.0).

const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const ROUTER = read('src/router/index.tsx')
const TG_AUTH = read('src/features/telegram/TgAuthPage.tsx')

test('/tg has an index route redirecting to /tg/auth (no empty-outlet white screen)', () => {
  // Isolate the /tg route subtree and assert its first child is the index redirect.
  const tgBlock = ROUTER.match(/path:\s*'\/tg'[\s\S]*?children:\s*\[([\s\S]*?)\],/)?.[1] ?? ''
  assert.ok(tgBlock.length > 0, '/tg route with children present')
  assert.ok(/index:\s*true,\s*element:\s*<Navigate to="\/tg\/auth" replace \/>/.test(tgBlock), '/tg index redirects to /tg/auth')
  // The real auth/dashboard children remain.
  assert.ok(/path:\s*'auth'/.test(tgBlock) && /path:\s*'dashboard'/.test(tgBlock), '/tg auth + dashboard children intact')
})

test('TgAuthPage shows a friendly outside-Telegram fallback, not a crash/blank', () => {
  assert.ok(/'not_in_telegram'/.test(TG_AUTH), 'has a not_in_telegram state')
  assert.ok(/Откройте.*Telegram-бота/.test(TG_AUTH), 'friendly "open via Telegram bot" message')
  // initData missing must set the fallback state, never throw.
  assert.ok(/if \(!tg \|\| !tg\.initData\)\s*\{[\s\S]*?setState\('not_in_telegram'\)/.test(TG_AUTH), 'missing initData → friendly fallback (no crash)')
})

test('TgAuthPage guards all Telegram WebApp calls (safe on WebApp 6.0)', () => {
  assert.ok(/window\.Telegram/.test(TG_AUTH) && /\?\.WebApp/.test(TG_AUTH), 'accesses window.Telegram?.WebApp (guarded)')
  assert.ok(!/window\.Telegram\.WebApp\./.test(TG_AUTH), 'no unguarded window.Telegram.WebApp.<method> access')
})
