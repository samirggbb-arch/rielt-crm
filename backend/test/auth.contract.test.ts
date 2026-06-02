import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Auth controller / service / validate-middleware contract tests (AUTH-UX-1)
//
// Locks the stable `code` field that AUTH-UX-1 added to every auth error response,
// plus the security-critical invariant that login does not leak whether an email
// exists (email enumeration protection).
//
// Same source-scan pattern as 1G.3/1G.4/1G.5/1G.6 — no Prisma mocking, no test DB,
// no HTTP harness. Each test reads a controller / service / middleware file and
// asserts that the literal stable code appears in the right error path.
//
// What this locks:
//   • register      → 409 EMAIL_TAKEN / 500 SERVER_ERROR
//   • login         → 401 INVALID_CREDENTIALS (single code for both missing-user
//                     and wrong-password — email enumeration protection)
//   • forgotPassword → 500 SERVER_ERROR only (200 path is privacy-preserving)
//   • resetPassword → 400 RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED (split)
//   • changePassword → 400 INVALID_CURRENT_PASSWORD / 500 SERVER_ERROR
//   • validate() middleware → 400 VALIDATION_ERROR (global, additive)
//
// What this DOES NOT touch:
//   • Password hashing rounds / bcrypt
//   • JWT signing / token TTL / cookie options
//   • authMiddleware
//   • telegramMiniAppAuth (already had stable codes before AUTH-UX-1)
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

const CONTROLLER = 'src/controllers/auth.controller.ts'
const SERVICE = 'src/services/auth.service.ts'
const SCHEMAS = 'src/validators/schemas.ts'

// ─────────────────────────────────────────────────────────────────────────────
// A. register: EMAIL_TAKEN (409) + SERVER_ERROR (500)
// ─────────────────────────────────────────────────────────────────────────────

test('auth.controller.ts register maps EMAIL_TAKEN service error to 409 + code:"EMAIL_TAKEN"', () => {
  const src = readSource(CONTROLLER)
  assert.ok(
    /err\.message === 'EMAIL_TAKEN'[\s\S]{0,200}res\.status\(409\)\.json\(\{[^}]*code:\s*'EMAIL_TAKEN'/.test(src),
    'register controller must map EMAIL_TAKEN → 409 with stable code "EMAIL_TAKEN"',
  )
})

test('auth.controller.ts register fallback path returns 500 + code:"SERVER_ERROR"', () => {
  const src = readSource(CONTROLLER)
  assert.ok(
    /res\.status\(500\)\.json\(\{[^}]*code:\s*'SERVER_ERROR'/.test(src),
    'register controller fallback must return 500 with stable code "SERVER_ERROR"',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// B. login: INVALID_CREDENTIALS (security — email enumeration protection)
// ─────────────────────────────────────────────────────────────────────────────

test('auth.controller.ts login returns single 401 + code:"INVALID_CREDENTIALS" for every failure', () => {
  const src = readSource(CONTROLLER)
  // Extract the login function body to scope the assertion narrowly.
  const loginMatch = src.match(/export async function login\([\s\S]*?\n\}\n/)
  assert.ok(loginMatch, 'login function must exist in auth.controller.ts')
  const body = loginMatch![0]

  assert.ok(
    /res\.status\(401\)\.json\(\{[^}]*code:\s*'INVALID_CREDENTIALS'/.test(body),
    'login must return 401 with stable code "INVALID_CREDENTIALS"',
  )

  // Email enumeration protection: login must NOT branch by error message. Anything
  // like `err.message === 'USER_NOT_FOUND'` would leak whether the email exists.
  assert.ok(
    !/err\.message\s*===/.test(body),
    'login must not branch on service-thrown error messages — every failure collapses to INVALID_CREDENTIALS (email enumeration protection)',
  )
  assert.ok(
    !/EMAIL_NOT_FOUND|USER_NOT_FOUND|WRONG_PASSWORD/.test(body),
    'login must not surface USER_NOT_FOUND / EMAIL_NOT_FOUND / WRONG_PASSWORD codes — these would leak account existence',
  )
})

test('auth.service.ts login throws INVALID_CREDENTIALS for both missing-user and wrong-password paths', () => {
  const src = readSource(SERVICE)
  // Both paths in the Prisma branch must throw the same sentinel — otherwise the
  // controller (which catches all and returns INVALID_CREDENTIALS) would still
  // hide leakage, but having a single sentinel keeps the contract obvious.
  const loginMatch = src.match(/export async function login\([\s\S]*?\n\}\n/)
  assert.ok(loginMatch, 'login service function must exist')
  const body = loginMatch![0]

  // Count occurrences — two paths (no user; bcrypt mismatch) should both throw.
  const throws = body.match(/throw new Error\('INVALID_CREDENTIALS'\)/g) ?? []
  assert.ok(
    throws.length >= 2,
    `login service must throw INVALID_CREDENTIALS for both missing-user and wrong-password (found ${throws.length} occurrences)`,
  )

  // Negative: no other auth-sentinel may escape the service.
  assert.ok(
    !/throw new Error\('(USER_NOT_FOUND|EMAIL_NOT_FOUND|WRONG_PASSWORD)'\)/.test(body),
    'login service must not throw any distinguishing error — only INVALID_CREDENTIALS',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// C. forgotPassword: 200 privacy-preserving, 500 stable code
// ─────────────────────────────────────────────────────────────────────────────

test('auth.controller.ts forgotPassword keeps privacy-preserving 200 (no code in success)', () => {
  const src = readSource(CONTROLLER)
  const match = src.match(/export async function forgotPassword\([\s\S]*?\n\}\n/)
  assert.ok(match, 'forgotPassword controller must exist')
  const body = match![0]

  // 200 path must NOT carry a `code` field — keeping the success response neutral
  // means the client cannot distinguish "email exists" from "email does not exist".
  const successMatch = body.match(/res\.json\(\{[^}]*success:\s*true[^}]*\}\)/)
  assert.ok(successMatch, 'forgotPassword must return 200 with { success: true }')
  assert.ok(
    !/code:/.test(successMatch![0]),
    'forgotPassword 200 success response must not include a `code` field (privacy: no signal whether email exists)',
  )

  // 500 path must carry SERVER_ERROR.
  assert.ok(
    /res\.status\(500\)\.json\(\{[^}]*code:\s*'SERVER_ERROR'/.test(body),
    'forgotPassword 500 path must return code "SERVER_ERROR"',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// D. resetPassword: distinguish RESET_TOKEN_INVALID vs RESET_TOKEN_EXPIRED
// ─────────────────────────────────────────────────────────────────────────────

test('auth.service.ts resetPassword throws RESET_TOKEN_INVALID for missing record, RESET_TOKEN_EXPIRED for expired', () => {
  const src = readSource(SERVICE)
  assert.ok(
    /if \(!record\) throw new Error\('RESET_TOKEN_INVALID'\)/.test(src),
    'service must throw RESET_TOKEN_INVALID when the record does not exist',
  )
  assert.ok(
    /if \(record\.expiresAt < new Date\(\)\) throw new Error\('RESET_TOKEN_EXPIRED'\)/.test(src),
    'service must throw RESET_TOKEN_EXPIRED when the record is past its expiry',
  )
  // Negative: no remaining legacy INVALID_TOKEN sentinel in the Prisma path.
  // (Supabase branch still maps verify failure to RESET_TOKEN_INVALID — see below.)
  assert.ok(
    !/throw new Error\('INVALID_TOKEN'\)/.test(src),
    'service must not throw legacy "INVALID_TOKEN" sentinel — use RESET_TOKEN_INVALID/EXPIRED',
  )
})

test('auth.controller.ts resetPassword maps RESET_TOKEN_EXPIRED → 400 + code, else RESET_TOKEN_INVALID → 400 + code', () => {
  const src = readSource(CONTROLLER)
  const match = src.match(/export async function resetPassword\([\s\S]*?\n\}\n/)
  assert.ok(match, 'resetPassword controller must exist')
  const body = match![0]

  assert.ok(
    /err\.message === 'RESET_TOKEN_EXPIRED'[\s\S]{0,200}res\.status\(400\)\.json\(\{[^}]*code:\s*'RESET_TOKEN_EXPIRED'/.test(body),
    'controller must branch on RESET_TOKEN_EXPIRED and return code "RESET_TOKEN_EXPIRED"',
  )
  assert.ok(
    /res\.status\(400\)\.json\(\{[^}]*code:\s*'RESET_TOKEN_INVALID'/.test(body),
    'fallback path must return code "RESET_TOKEN_INVALID"',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// E. changePassword: INVALID_CURRENT_PASSWORD + SERVER_ERROR
// ─────────────────────────────────────────────────────────────────────────────

test('auth.controller.ts changePassword maps INVALID_CURRENT_PASSWORD → 400 + code', () => {
  const src = readSource(CONTROLLER)
  const match = src.match(/export async function changePassword\([\s\S]*?\n\}\n/)
  assert.ok(match, 'changePassword controller must exist')
  const body = match![0]

  assert.ok(
    /err\.message === 'INVALID_CURRENT_PASSWORD'[\s\S]{0,200}res\.status\(400\)\.json\(\{[^}]*code:\s*'INVALID_CURRENT_PASSWORD'/.test(body),
    'changePassword must map INVALID_CURRENT_PASSWORD → 400 with stable code',
  )
  assert.ok(
    /res\.status\(500\)\.json\(\{[^}]*code:\s*'SERVER_ERROR'/.test(body),
    'changePassword fallback must return code "SERVER_ERROR"',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// F. validate() middleware: VALIDATION_ERROR (global, additive)
// ─────────────────────────────────────────────────────────────────────────────

test('validators/schemas.ts validate() middleware emits 400 + code:"VALIDATION_ERROR"', () => {
  const src = readSource(SCHEMAS)
  assert.ok(
    /res\.status\(400\)\.json\(\{[^}]*code:\s*'VALIDATION_ERROR'[^}]*details:/.test(src),
    'validate() middleware must include `code: "VALIDATION_ERROR"` alongside the existing details array',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
// G. Audit / discipline: every JSON error body carries either `code` or is one
//    of the two intentional exceptions (validate body without code is grandfathered
//    into VALIDATION_ERROR via the middleware test above; telegramMiniAppAuth's
//    `error` field IS the code by design — predates AUTH-UX-1).
// ─────────────────────────────────────────────────────────────────────────────

test('auth.controller.ts every non-Telegram-MiniApp error response carries a stable `code` field', () => {
  const src = readSource(CONTROLLER)

  // Strip the telegramMiniAppAuth function — it predates AUTH-UX-1 and uses `error`
  // as the code (INIT_DATA_REQUIRED / INVALID_TELEGRAM_INIT_DATA / TELEGRAM_NOT_LINKED).
  const cleaned = src.replace(/export async function telegramMiniAppAuth\([\s\S]*?\n\}\n/, '')

  // Find every res.status(...).json({...error: ...}) call and assert it also has `code:`.
  const errorResponses = cleaned.match(/res\.status\(\d+\)\.json\(\{[^}]*error:[^}]*\}\)/g) ?? []
  assert.ok(errorResponses.length >= 6, `Expected at least 6 error responses across register/login/forgot/reset/changePassword; found ${errorResponses.length}`)

  for (const response of errorResponses) {
    assert.ok(
      /code:\s*'[A-Z_]+'/.test(response),
      `Every non-MiniApp error response must include a stable kebab-uppercase code. Missing in: ${response}`,
    )
  }
})
