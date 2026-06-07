import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

import { parseLoadTestBypassIps, isLoadTestBypassIp } from '../src/utils/load-test-bypass'

// ─────────────────────────────────────────────────────────────────────────────
// RATE-LIMIT-TUNING-1 — env-driven, production-safe rate-limit bypass for
// staging load-test windows.
//
// Default behaviour MUST remain identical to today (production stays 300/window
// across all routes). The bypass is exact-IP only, applies ONLY to the global
// limiter, and never affects auth or upload limiters.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

// ── §1 parseLoadTestBypassIps — pure helper invariants ────────────────────────

test('parseLoadTestBypassIps: undefined → empty set', () => {
  const s = parseLoadTestBypassIps(undefined)
  assert.equal(s.size, 0)
})

test('parseLoadTestBypassIps: empty string → empty set', () => {
  assert.equal(parseLoadTestBypassIps('').size, 0)
})

test('parseLoadTestBypassIps: whitespace-only → empty set', () => {
  assert.equal(parseLoadTestBypassIps('   ').size, 0)
  assert.equal(parseLoadTestBypassIps(',,, ').size, 0)
})

test('parseLoadTestBypassIps: single IP', () => {
  const s = parseLoadTestBypassIps('203.0.113.10')
  assert.equal(s.size, 1)
  assert.ok(s.has('203.0.113.10'))
})

test('parseLoadTestBypassIps: comma-separated exact IPs', () => {
  const s = parseLoadTestBypassIps('203.0.113.10,198.51.100.7,2001:db8::1')
  assert.equal(s.size, 3)
  assert.ok(s.has('203.0.113.10'))
  assert.ok(s.has('198.51.100.7'))
  assert.ok(s.has('2001:db8::1'))
})

test('parseLoadTestBypassIps: trims whitespace around each entry', () => {
  const s = parseLoadTestBypassIps(' 203.0.113.10 , 198.51.100.7 ,  ')
  assert.equal(s.size, 2)
  assert.ok(s.has('203.0.113.10'))
  assert.ok(s.has('198.51.100.7'))
})

test('parseLoadTestBypassIps: drops empty entries', () => {
  const s = parseLoadTestBypassIps('203.0.113.10,,198.51.100.7,')
  assert.equal(s.size, 2)
})

test('parseLoadTestBypassIps: non-string input → empty set', () => {
  // Defensive: env vars are always string|undefined but we still guard.
  const s = parseLoadTestBypassIps(undefined as unknown as undefined)
  assert.equal(s.size, 0)
})

// ── §2 isLoadTestBypassIp — exact-match invariants ────────────────────────────

test('isLoadTestBypassIp: empty set → never matches', () => {
  const set = new Set<string>()
  assert.equal(isLoadTestBypassIp('203.0.113.10', set), false)
  assert.equal(isLoadTestBypassIp(undefined, set), false)
})

test('isLoadTestBypassIp: undefined req.ip → never matches', () => {
  const set = new Set(['203.0.113.10'])
  assert.equal(isLoadTestBypassIp(undefined, set), false)
})

test('isLoadTestBypassIp: empty req.ip → never matches', () => {
  const set = new Set(['203.0.113.10'])
  assert.equal(isLoadTestBypassIp('', set), false)
})

test('isLoadTestBypassIp: exact match returns true', () => {
  const set = new Set(['203.0.113.10', '2001:db8::1'])
  assert.equal(isLoadTestBypassIp('203.0.113.10', set), true)
  assert.equal(isLoadTestBypassIp('2001:db8::1', set), true)
})

test('isLoadTestBypassIp: NO substring matching', () => {
  // Sneaky callers must not bypass via partial overlap. Critical security pin.
  const set = new Set(['203.0.113.10'])
  assert.equal(isLoadTestBypassIp('203.0.113.100', set), false)
  assert.equal(isLoadTestBypassIp('203.0.113.1', set), false)
  assert.equal(isLoadTestBypassIp('1203.0.113.10', set), false)
  assert.equal(isLoadTestBypassIp('203.0.113.10.evil', set), false)
})

test('isLoadTestBypassIp: NO CIDR / range matching', () => {
  const set = new Set(['203.0.113.0/24'])
  // We do NOT support CIDR. A literal "/24" entry only matches that exact literal.
  assert.equal(isLoadTestBypassIp('203.0.113.10', set), false)
  assert.equal(isLoadTestBypassIp('203.0.113.0/24', set), true)
})

test('isLoadTestBypassIp: case-sensitive (IPs are numeric/hex, exact lower-case for IPv6)', () => {
  const set = new Set(['2001:db8::1'])
  assert.equal(isLoadTestBypassIp('2001:db8::1', set), true)
  assert.equal(isLoadTestBypassIp('2001:DB8::1', set), false)
})

// ── §3 app.ts wire-up — source-scan invariants ────────────────────────────────

test('app.ts: imports parseLoadTestBypassIps + isLoadTestBypassIp from utils', () => {
  const src = readBackend('src/app.ts')
  assert.ok(
    /import\s*\{[^}]*parseLoadTestBypassIps[^}]*isLoadTestBypassIp[^}]*\}\s*from\s*['"]\.\/utils\/load-test-bypass['"]/.test(src),
    'app.ts must import parseLoadTestBypassIps + isLoadTestBypassIp from ./utils/load-test-bypass',
  )
})

test('app.ts: reads LOAD_TEST_BYPASS_IPS from process.env once', () => {
  const src = readBackend('src/app.ts')
  assert.ok(/process\.env\.LOAD_TEST_BYPASS_IPS/.test(src))
  // Parsed exactly once at module load.
  const occurrences = src.match(/parseLoadTestBypassIps\s*\(/g) || []
  assert.equal(occurrences.length, 1, 'parseLoadTestBypassIps must be called exactly once at startup')
})

test('app.ts: global rateLimit has a skip callback wired to isLoadTestBypassIp(req.ip, …)', () => {
  const src = readBackend('src/app.ts')
  // The global limiter's options object must contain `skip:` AND that body must reference
  // isLoadTestBypassIp(req.ip, …). Defensive against accidental "skip: () => true".
  const globalCall = src.match(
    /app\.use\(\s*rateLimit\(\s*\{[\s\S]*?max\s*:\s*300[\s\S]*?\}\s*\)\s*\)/,
  )
  assert.ok(globalCall, 'app.ts must keep the global rateLimit({ max: 300, … }) call')
  const body = globalCall[0]
  assert.ok(/skip\s*:/.test(body), 'global rateLimit must have a skip callback')
  assert.ok(
    /isLoadTestBypassIp\s*\(\s*req\.ip\s*,/.test(body),
    'skip callback must call isLoadTestBypassIp(req.ip, …) — never raw headers',
  )
})

test('app.ts: skip callback does NOT use raw x-forwarded-for / req.headers directly', () => {
  const src = readBackend('src/app.ts')
  // Locate the global rateLimit options and confirm no raw header access inside it.
  const globalCall = src.match(
    /app\.use\(\s*rateLimit\(\s*\{[\s\S]*?max\s*:\s*300[\s\S]*?\}\s*\)\s*\)/,
  )
  assert.ok(globalCall)
  const body = globalCall[0]
  assert.ok(!/req\.headers\s*\[/.test(body), 'skip body must not read req.headers directly')
  assert.ok(!/x-forwarded-for/i.test(body), 'skip body must not reference x-forwarded-for directly')
})

test('app.ts: authLimiter does NOT receive the load-test bypass skip', () => {
  const src = readBackend('src/app.ts')
  // authLimiter = rateLimit({...}) — verify the options object contains max: 5 and no skip.
  const authCall = src.match(/authLimiter\s*=\s*rateLimit\(\s*\{[\s\S]*?max\s*:\s*5[\s\S]*?\}\s*\)/)
  assert.ok(authCall, 'app.ts must keep authLimiter = rateLimit({ max: 5, … })')
  assert.ok(!/skip\s*:/.test(authCall[0]), 'authLimiter must NOT have a skip callback')
  assert.ok(
    !/isLoadTestBypassIp/.test(authCall[0]),
    'authLimiter body must NOT reference isLoadTestBypassIp',
  )
})

test('app.ts: uploadLimiter does NOT receive the load-test bypass skip', () => {
  const src = readBackend('src/app.ts')
  const uploadCall = src.match(/uploadLimiter\s*=\s*rateLimit\(\s*\{[\s\S]*?max\s*:\s*20[\s\S]*?\}\s*\)/)
  assert.ok(uploadCall, 'app.ts must keep uploadLimiter = rateLimit({ max: 20, … })')
  assert.ok(!/skip\s*:/.test(uploadCall[0]), 'uploadLimiter must NOT have a skip callback')
  assert.ok(
    !/isLoadTestBypassIp/.test(uploadCall[0]),
    'uploadLimiter body must NOT reference isLoadTestBypassIp',
  )
})

test('app.ts: production defaults unchanged — global max stays 300, auth 5, upload 20', () => {
  const src = readBackend('src/app.ts')
  // Defaults pinned. RATE-LIMIT-TUNING-1 does NOT raise the production global limit.
  assert.ok(/max\s*:\s*300/.test(src), 'global rateLimit max: 300 must be preserved')
  assert.ok(/max\s*:\s*5/.test(src), 'authLimiter max: 5 must be preserved')
  assert.ok(/max\s*:\s*20/.test(src), 'uploadLimiter max: 20 must be preserved')
})

test('app.ts: no global rate-limit disable / opt-out backdoor', () => {
  const src = readBackend('src/app.ts')
  // No accidental "DISABLE_RATE_LIMIT" or "RATE_LIMIT_DISABLED" env reads.
  assert.ok(!/DISABLE_RATE_LIMIT|RATE_LIMIT_DISABLED|SKIP_RATE_LIMIT/i.test(src))
  // The global limiter has not been wrapped in a conditional that removes it entirely.
  assert.ok(
    !/if\s*\(\s*[^)]*\)\s*\{\s*app\.use\(\s*rateLimit/.test(src),
    'global rateLimit must not be wrapped in an env-gated conditional',
  )
})

test('app.ts: no broad "skip all /api/" pattern', () => {
  const src = readBackend('src/app.ts')
  // Defensive: an over-eager bypass that exempts the entire /api/ surface would be a bug.
  assert.ok(!/req\.path\.startsWith\(['"]\/api\/?['"]\)/i.test(src))
  assert.ok(!/skip\s*:\s*\(\s*\)\s*=>\s*true/.test(src))
})

test('app.ts: trust proxy 1 is preserved (req.ip safety)', () => {
  const src = readBackend('src/app.ts')
  assert.ok(/app\.set\(\s*['"]trust proxy['"]\s*,\s*1\s*\)/.test(src))
})

test('app.ts: bypass startup log emits count only, never raw IPs', () => {
  const src = readBackend('src/app.ts')
  // Find the load-test-bypass log line block.
  const ifBlock = src.match(/if\s*\(\s*loadTestBypassIps\.size\s*>\s*0\s*\)\s*\{[\s\S]*?\}/)
  assert.ok(ifBlock, 'app.ts must guard the startup log with loadTestBypassIps.size > 0')
  const body = ifBlock[0]
  // Must not interpolate the raw Set / its values into the log message.
  assert.ok(
    !/\[\.\.\.\s*loadTestBypassIps\s*\]|loadTestBypassIps\.values|Array\.from\s*\(\s*loadTestBypassIps/.test(body),
    'startup log must not expose raw IPs',
  )
  assert.ok(/loadTestBypassIps\.size/.test(body), 'startup log must reference the count')
})

// ── §4 Module-boundary invariants ─────────────────────────────────────────────

test('utils/load-test-bypass.ts: file exists and exports only the two helpers', () => {
  const src = readBackend('src/utils/load-test-bypass.ts')
  assert.ok(/export function parseLoadTestBypassIps/.test(src))
  assert.ok(/export function isLoadTestBypassIp/.test(src))
  // No other exports (keeps the surface minimal).
  const otherExports = src.match(/^export\s+(function|const|let|var|class|interface|type)\s+(?!parseLoadTestBypassIps|isLoadTestBypassIp)/gm) || []
  assert.equal(otherExports.length, 0, `unexpected extra exports in load-test-bypass.ts: ${otherExports.join(', ')}`)
})

test('utils/load-test-bypass.ts: no I/O, no logger, no Prisma, no fetch', () => {
  const src = readBackend('src/utils/load-test-bypass.ts')
  assert.ok(!/from\s+['"][^'"]*prisma/i.test(src))
  assert.ok(!/from\s+['"][^'"]*logger/i.test(src))
  assert.ok(!/from\s+['"][^'"]*supabase/i.test(src))
  assert.ok(!/\bfetch\s*\(/.test(src))
  assert.ok(!/process\.env/.test(src), 'helpers must be pure — env reads happen in app.ts only')
})

// ── §5 No new npm dependency ─────────────────────────────────────────────────

test('repo package.json was not changed to add a new dep for the bypass', () => {
  const pkgPath = path.join(BACKEND_ROOT, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  // express-rate-limit must still be there (we did NOT remove it).
  assert.ok(pkg.dependencies?.['express-rate-limit'], 'express-rate-limit must remain a dep')
  // No new ip-range / cidr / netmask libs sneaked in.
  for (const name of Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) })) {
    assert.ok(
      !/^(?:ip-range-check|ipaddr\.js|cidr-tools|cidr-matcher|netmask)$/i.test(name),
      `unexpected new IP/CIDR dep: ${name}`,
    )
  }
})
