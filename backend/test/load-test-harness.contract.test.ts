import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND-LOAD-TEST-HARNESS-1 — static safety guards for load-tests/k6/.
//
// Source-scan only. No k6 runtime is invoked. No HTTP traffic is generated.
// Purpose: prevent future agents from accidentally introducing real Avito
// operations, hardcoded credentials, destructive endpoints, or production
// write paths into the load-test harness.
// ─────────────────────────────────────────────────────────────────────────────

const REPO_ROOT = path.join(__dirname, '..', '..')
const HARNESS_ROOT = path.join(REPO_ROOT, 'load-tests', 'k6')

function read(rel: string): string {
  return fs.readFileSync(path.join(HARNESS_ROOT, rel), 'utf8')
}

function exists(rel: string): boolean {
  return fs.existsSync(path.join(HARNESS_ROOT, rel))
}

const REQUIRED_FILES = [
  'config.js',
  'README.md',
  'smoke.js',
  'baseline.js',
  'spike.js',
  'soak.js',
  'utils/http.js',
  'utils/auth.js',
  'scenarios/public-smoke.js',
  'scenarios/auth.js',
  'scenarios/crm-read.js',
  'scenarios/crm-write-staging-only.js',
  'scenarios/avito-readonly.js',
  'scenarios/tg-shell.js',
  // AI-RUNTIME-LOAD-SMOKE-1 — provider-free echo smoke.
  'ai-runtime-smoke.js',
  'scenarios/ai-runtime-echo.js',
]

// ── §1 Required files exist ──────────────────────────────────────────────────

for (const rel of REQUIRED_FILES) {
  test(`load-tests/k6: ${rel} exists`, () => {
    assert.ok(exists(rel), `Expected load-tests/k6/${rel} to exist`)
  })
}

// ── §2 No hardcoded credentials anywhere in the harness ──────────────────────

// Look for obvious credential leaks. These patterns are not perfect, but they
// catch the common accidents (real-looking email + literal password assignment).
const CRED_PATTERNS: Array<{ name: string; rx: RegExp }> = [
  { name: 'literal password assignment',  rx: /password\s*[:=]\s*['"`][^'"`]+['"`]/i },
  { name: 'literal LOADTEST_PASSWORD assignment', rx: /LOADTEST_PASSWORD\s*=\s*['"`][^'"`]+['"`]/ },
  { name: 'literal LOADTEST_EMAIL assignment',    rx: /LOADTEST_EMAIL\s*=\s*['"`][^'"`]+['"`]/ },
  { name: 'AUTH_TOKEN literal',                   rx: /AUTH_TOKEN\s*=\s*['"`][A-Za-z0-9._-]{8,}['"`]/ },
  { name: 'Bearer literal',                       rx: /Bearer\s+[A-Za-z0-9._-]{16,}/ },
]

for (const rel of REQUIRED_FILES) {
  if (rel.endsWith('.md')) continue
  test(`load-tests/k6/${rel} has no hardcoded credentials`, () => {
    const src = read(rel)
    for (const { name, rx } of CRED_PATTERNS) {
      const m = src.match(rx)
      // Permit references inside __ENV.LOADTEST_PASSWORD etc. — these are env reads, not creds.
      if (m && !/__ENV\./.test(src.slice(Math.max(0, m.index! - 30), m.index! + m[0].length))) {
        assert.fail(
          `${rel} contains potential hardcoded credential pattern (${name}): ${m[0]}`,
        )
      }
    }
  })
}

// ── §3 Real Avito dangerous endpoints are not exercised ──────────────────────

// The HTTP-call check below scans for these specific Avito write/dangerous paths.
// 'stats' / 'feed' alone would be too generic; we use full Avito-prefixed fragments.
const BANNED_AVITO_WRITE_PATHS = [
  '/avito/import-items',
  '/avito/properties/',      // /:id/publish, /:id/sync-price, /:id/stats — never load-tested
  '/avito/incoming-message',
  '/avito/oauth/connect',
  '/avito/oauth/callback',
  '/avito/feed/',
]

for (const rel of REQUIRED_FILES) {
  if (!rel.endsWith('.js')) continue
  const src = read(rel)
  const isAvitoReadonly = rel.endsWith('scenarios/avito-readonly.js')

  test(`load-tests/k6/${rel} does not call banned Avito paths`, () => {
    for (const banned of BANNED_AVITO_WRITE_PATHS) {
      // Look for the path used as an actual HTTP target (inside a template literal
      // or string passed to getJson/postJson/getHtml). Comments are allowed (the
      // avito-readonly scenario documents the exclusions in a block comment).
      const callPattern = new RegExp(
        `(getJson|postJson|patchJson|getHtml)\\([^)]*${escapeRegExp(banned)}`,
      )
      const m = src.match(callPattern)
      if (m) {
        assert.fail(
          `${rel} appears to call banned Avito path: ${banned}. ` +
          `Real Avito operations are reserved for AVITO-INTEGRATION-SMOKE-1.`,
        )
      }
    }
    // Sanity: avito-readonly.js MUST mention /avito/account at least once (in code or doc).
    if (isAvitoReadonly) {
      assert.ok(/\/avito\/account/.test(src), 'avito-readonly.js should target /api/avito/account')
    }
  })
}

// ── §4 Write paths are gated by requireNotProductionForWrites ────────────────

test('crm-write-staging-only.js calls requireNotProductionForWrites', () => {
  const src = read('scenarios/crm-write-staging-only.js')
  assert.ok(
    /requireNotProductionForWrites\s*\(/.test(src),
    'crm-write-staging-only.js must call requireNotProductionForWrites()',
  )
  // It should also import the helper.
  assert.ok(
    /from\s+['"]\.\.\/config\.js['"]/.test(src),
    'crm-write-staging-only.js must import from ../config.js',
  )
})

test('config.js defines requireNotProductionForWrites and host classification', () => {
  const src = read('config.js')
  assert.ok(/export function requireNotProductionForWrites/.test(src))
  assert.ok(/export function isProduction/.test(src))
  assert.ok(/export function isStaging/.test(src))
  assert.ok(/export function loadtestTag/.test(src))
  // ENABLE_AVITO_REAL_ACTIONS must be a hard-off constant.
  assert.ok(
    /export const ENABLE_AVITO_REAL_ACTIONS\s*=\s*false/.test(src),
    'config.js must declare ENABLE_AVITO_REAL_ACTIONS = false',
  )
  // Production hosts must include comisio.ru
  assert.ok(/comisio\.ru/.test(src), 'config.js must classify comisio.ru as production')
  // Staging hosts must include staging.evometr.ru
  assert.ok(/staging\.evometr\.ru/.test(src), 'config.js must classify staging.evometr.ru as staging')
})

// ── §5 DELETE wrapper is not used in scenarios ───────────────────────────────

test('utils/http.js exports a deleteJson stub that throws', () => {
  const src = read('utils/http.js')
  // The stub must exist (so scenarios that import it fail loudly) and must throw.
  assert.ok(/export function deleteJson/.test(src))
  assert.ok(/throw new Error/.test(src.slice(src.indexOf('deleteJson'))))
})

for (const rel of REQUIRED_FILES) {
  if (!rel.endsWith('.js')) continue
  // utils/http.js defines the deleteJson stub itself; skip its self-reference.
  if (rel === 'utils/http.js') continue
  test(`load-tests/k6/${rel} does not call deleteJson`, () => {
    const src = read(rel)
    assert.ok(!/\bdeleteJson\s*\(/.test(src), `${rel} must not call deleteJson()`)
  })
}

// ── §6 Profile entry-point safety blocks production ──────────────────────────

for (const profile of ['smoke.js', 'baseline.js', 'spike.js', 'soak.js']) {
  test(`load-tests/k6/${profile} guards production in setup()`, () => {
    const src = read(profile)
    assert.ok(/export function setup/.test(src), `${profile} must declare setup()`)
    assert.ok(
      /ENVIRONMENT\s*===\s*['"]production['"]/.test(src),
      `${profile} must check ENVIRONMENT === 'production' in setup()`,
    )
  })
}

test('baseline.js refuses to combine ALLOW_STAGING_WRITES with production', () => {
  const src = read('baseline.js')
  assert.ok(/ALLOW_STAGING_WRITES/.test(src))
  assert.ok(/illegal/i.test(src) || /Refusing/.test(src))
})

// ── §7 No npm dependency added for the harness ───────────────────────────────

test('repo package.json was not touched to add k6 dependency', () => {
  const pkgPath = path.join(REPO_ROOT, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
  for (const name of Object.keys(allDeps)) {
    assert.ok(
      !/^k6/i.test(name) && name !== 'k6',
      `package.json must not declare k6 as a dependency. Found: ${name}`,
    )
  }
})

// ── §8 AI Runtime echo smoke is provider-free, echo-only, and write-gated ─────

test('ai-runtime-smoke.js gates writes via requireNotProductionForWrites() and requires auth', () => {
  const src = read('ai-runtime-smoke.js')
  assert.ok(/export function setup/.test(src), 'ai-runtime-smoke.js must declare setup()')
  assert.ok(/requireNotProductionForWrites\s*\(/.test(src), 'POST /api/ai/jobs is a write — must gate production')
  assert.ok(/ensureSession\s*\(/.test(src), 'AI smoke must require an authenticated session')
})

test('AI Runtime smoke targets ONLY worker_skeleton_echo — never weekly_report (provider-free)', () => {
  // Ban the QUOTED string literal (an actual taskType enqueue); comments may
  // mention weekly_report when explaining the safety boundary.
  for (const rel of ['ai-runtime-smoke.js', 'scenarios/ai-runtime-echo.js']) {
    assert.ok(
      !/['"]weekly_report['"]/.test(read(rel)),
      `${rel} must not enqueue the 'weekly_report' taskType — the echo smoke is provider-free`,
    )
  }
  const scenario = read('scenarios/ai-runtime-echo.js')
  assert.ok(/['"]worker_skeleton_echo['"]/.test(scenario), 'echo scenario must use the worker_skeleton_echo taskType literal')
  assert.ok(/\/ai\/jobs/.test(scenario), 'echo scenario must hit the /api/ai/jobs endpoint')
})

test('AI Runtime smoke makes NO direct provider / EU-gateway / charge reference', () => {
  for (const rel of ['ai-runtime-smoke.js', 'scenarios/ai-runtime-echo.js']) {
    const src = read(rel)
    for (const banned of ['anthropic', 'claude.service', 'AI_GATEWAY', 'spendAiCredits', 'chargeAiJobOnSuccess', 'api.anthropic.com']) {
      assert.ok(!new RegExp(escapeRegExp(banned), 'i').test(src), `${rel} must not reference ${banned}`)
    }
  }
})

// ── helpers ──────────────────────────────────────────────────────────────────

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
