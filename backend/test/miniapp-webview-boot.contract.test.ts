import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// PROD-MINIAPP-WEBVIEW-PREMOUNT-CRASH-FIX-1 — the prod Telegram Mini App showed a pure white
// screen even on a fresh phone, i.e. a parse/runtime crash BEFORE React mounts (ErrorBoundary
// never renders). This locks the hardening: down-level the build target for old WebView
// engines, never-blank boot shell + ES5 pre-mount diagnostics, SW that can't pin a stale HTML
// shell, and no-store HTML / immutable assets cache headers.

const ROOT = path.join(__dirname, '..', '..')
const FRONTEND = path.join(ROOT, 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const VITE = read('frontend/vite.config.ts')
const INDEX_HTML = read('frontend/index.html')
const MAIN_TSX = read('frontend/src/main.tsx')
const SW = read('frontend/public/sw.js')
const APP_TS = read('backend/src/app.ts')

test('vite build target is down-levelled to es2018 for old Telegram WebViews', () => {
  assert.ok(/target:\s*'es2018'/.test(VITE), "build.target: 'es2018' set")
})

test('index.html ships a non-blank dark boot shell inside #root', () => {
  assert.ok(/id="boot-shell"/.test(INDEX_HTML), 'boot-shell element present')
  assert.ok(/Загрузка Comisio/.test(INDEX_HTML), 'visible loading text')
  assert.ok(/закройте Telegram/i.test(INDEX_HTML), 'reopen-Telegram hint present')
  // boot shell lives inside #root so React replaces it on mount.
  assert.ok(/<div id="root">[\s\S]*id="boot-shell"/.test(INDEX_HTML), 'boot-shell is inside #root')
})

test('index.html has an ES5 pre-mount watchdog with safe-only diagnostics', () => {
  assert.ok(/MINIAPP_BOOT_ERROR/.test(INDEX_HTML), 'diagnostic panel marker present')
  assert.ok(/addEventListener\('error'/.test(INDEX_HTML), 'captures window error')
  assert.ok(/addEventListener\('unhandledrejection'/.test(INDEX_HTML), 'captures unhandled rejection')
  assert.ok(/setTimeout\([\s\S]*5000\)/.test(INDEX_HTML), '5s mount-timeout watchdog')
  assert.ok(/__BOOT_OK__/.test(INDEX_HTML), 'guards on React mount flag')
  assert.ok(/initData length/.test(INDEX_HTML), 'reports initData length only')
  // ES5 safety net must NOT use syntax old engines could choke on.
  // Isolate the IIFE body (real JS only) so the documentation comment above it — which
  // intentionally names const/let/location.search as things to avoid — can't self-trip.
  const script = INDEX_HTML.match(/\(function \(\) \{\s*'use strict';([\s\S]*?)\}\)\(\);/)?.[1] ?? ''
  assert.ok(script.length > 0, 'watchdog inline script located')
  assert.ok(!/=>/.test(script), 'watchdog uses no arrow functions (ES5-safe)')
  assert.ok(!/`/.test(script), 'watchdog uses no template literals (ES5-safe)')
  assert.ok(!/\b(const|let)\b/.test(script), 'watchdog uses var only (ES5-safe)')
})

test('watchdog captures the real error details (message/source/line/column/name/stack)', () => {
  // MINIAPP-BOOT-ERROR-MESSAGE-CAPTURE-1 — the first cut only forwarded (error || message)
  // and rendered nothing for resource-load errors. Lock that all error fields are now read.
  assert.ok(/e\.message/.test(INDEX_HTML), 'reads ErrorEvent.message')
  assert.ok(/e\.filename/.test(INDEX_HTML), 'reads ErrorEvent.filename (source)')
  assert.ok(/e\.lineno/.test(INDEX_HTML), 'reads ErrorEvent.lineno')
  assert.ok(/e\.colno/.test(INDEX_HTML), 'reads ErrorEvent.colno')
  assert.ok(/e\.error\.stack/.test(INDEX_HTML) || /error\.stack/.test(INDEX_HTML), 'reads error.stack')
  assert.ok(/reason\.stack/.test(INDEX_HTML), 'unhandledrejection reads reason.stack')
  assert.ok(/resource-load-error/.test(INDEX_HTML), 'reports resource load failures (no-message events)')
  // The panel surfaces the error fields, not just environment.
  assert.ok(/errorName/.test(INDEX_HTML) && /errorMessage/.test(INDEX_HTML), 'panel shows errorName + errorMessage')
  assert.ok(/'source'/.test(INDEX_HTML) && /'line'/.test(INDEX_HTML) && /'column'/.test(INDEX_HTML), 'panel shows source/line/column')
  // Error fields appear BEFORE the userAgent/env rows in the panel.
  assert.ok(INDEX_HTML.indexOf("'errorMessage'") < INDEX_HTML.indexOf("'userAgent'"), 'error fields ordered first')
})

test('watchdog never leaks initData content or tgWebAppData (location.search)', () => {
  // Isolate the IIFE body (real JS only) so the documentation comment above it — which
  // intentionally names const/let/location.search as things to avoid — can't self-trip.
  const script = INDEX_HTML.match(/\(function \(\) \{\s*'use strict';([\s\S]*?)\}\)\(\);/)?.[1] ?? ''
  assert.ok(!/location\.search/.test(script), 'never reads location.search (carries tgWebAppData)')
  // initData is only ever measured by .length, never rendered raw.
  assert.ok(!/initData\s*\)/.test(script.replace(/initData\.length/g, '')), 'initData used only via .length')
})

test('main.tsx signals the watchdog and removes the boot shell on mount', () => {
  assert.ok(/__BOOT_OK__\s*=\s*true/.test(MAIN_TSX), 'sets window.__BOOT_OK__ = true after render')
  assert.ok(/getElementById\('boot-shell'\)/.test(MAIN_TSX), 'removes boot-shell on mount')
})

test('service worker is v4 and does not precache the HTML shell', () => {
  assert.ok(/rielt-crm-v4/.test(SW), 'CACHE_NAME bumped to v4')
  // '/' must not be precached (would pin a stale index.html).
  const shell = SW.match(/APP_SHELL\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? ''
  assert.ok(shell.length > 0, 'APP_SHELL present')
  assert.ok(!/['"]\/['"]/.test(shell), "'/' removed from APP_SHELL")
  assert.ok(/request\.mode === 'navigate'/.test(SW) && /fetch\(request\)/.test(SW), 'navigation stays network-first')
  assert.ok(/k !== CACHE_NAME[\s\S]*caches\.delete/.test(SW), 'old caches purged on activate')
})

test('backend serves HTML no-store and hashed assets immutable', () => {
  assert.ok(/setHeaders:/.test(APP_TS), 'express.static setHeaders configured')
  assert.ok(/\.html\$[\s\S]*?no-store/.test(APP_TS), 'HTML served no-store')
  assert.ok(/assets[\s\S]*?immutable/.test(APP_TS), 'hashed assets served immutable')
  assert.ok(/no-store, must-revalidate'\)\s*\n\s*res\.sendFile/.test(APP_TS), 'SPA fallback index.html is no-store')
})
