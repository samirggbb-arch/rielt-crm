import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Deploy hardening contract tests (DEPLOY-HARDENING-1)
//
// Locks down assumptions established by BACKEND-ARCHITECTURE-AUDIT-1 → R2:
//   - Backend runtime must not reference the stale staging host `test.evometr.ru`.
//   - Staging host is `staging.evometr.ru` (AGENTS.md: dev → staging.evometr.ru).
//   - Production hosts `comisio.ru` / `www.comisio.ru` remain in the safe
//     default CORS allowlist so prod is not silently coupled to one env var.
//   - Local dev origins (localhost:5173 / localhost:3000) remain present.
//   - The smoke-check script defaults to staging.
//
// Source-scan based — no network, no test DB. Mirrors the pattern from
// telegram-intake.contract.test.ts (ARCH-REFACTOR-1G.5).
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

// Files considered "backend runtime" — must not contain stale staging host.
// Tests/build artifacts are excluded on purpose: dist/ is rebuilt, tests may
// reference historical strings in commentary.
const RUNTIME_FILES = [
  'src/app.ts',
  'scripts/smoke-check.sh',
]

test('backend runtime does not reference stale staging host test.evometr.ru', () => {
  for (const rel of RUNTIME_FILES) {
    const src = readBackend(rel)
    assert.ok(
      !/test\.evometr\.ru/.test(src),
      `${rel} must not reference test.evometr.ru — staging host is staging.evometr.ru (AGENTS.md)`,
    )
  }
})

test('app.ts CORS allowlist contains staging.evometr.ru', () => {
  const src = readBackend('src/app.ts')
  assert.ok(
    /['"]https:\/\/staging\.evometr\.ru['"]/.test(src),
    'app.ts must allow https://staging.evometr.ru in CORS allowedOrigins',
  )
})

test('app.ts CORS allowlist contains production hosts comisio.ru and www.comisio.ru', () => {
  const src = readBackend('src/app.ts')
  assert.ok(
    /['"]https:\/\/comisio\.ru['"]/.test(src),
    'app.ts must allow https://comisio.ru in CORS allowedOrigins',
  )
  assert.ok(
    /['"]https:\/\/www\.comisio\.ru['"]/.test(src),
    'app.ts must allow https://www.comisio.ru in CORS allowedOrigins',
  )
})

test('app.ts CORS allowlist preserves local dev origins', () => {
  const src = readBackend('src/app.ts')
  assert.ok(
    /['"]http:\/\/localhost:5173['"]/.test(src),
    'app.ts must keep http://localhost:5173 for Vite dev server',
  )
  assert.ok(
    /['"]http:\/\/localhost:3000['"]/.test(src),
    'app.ts must keep http://localhost:3000 for local dev',
  )
})

test('app.ts CORS allowlist still extends from FRONTEND_URL env (comma-separated)', () => {
  const src = readBackend('src/app.ts')
  assert.ok(
    /process\.env\.FRONTEND_URL/.test(src) && /\.split\(['"],['"]\)/.test(src),
    'app.ts must keep extending allowedOrigins from FRONTEND_URL (comma-separated) so deployments can add extra origins via env',
  )
})

test('smoke-check.sh defaults BASE_URL to staging.evometr.ru', () => {
  const src = readBackend('scripts/smoke-check.sh')
  assert.ok(
    /BASE_URL:-https:\/\/staging\.evometr\.ru/.test(src),
    'smoke-check.sh default BASE_URL must be https://staging.evometr.ru',
  )
})
