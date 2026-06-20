import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AUTH-PASSWORD-RESET-AUDIT-AND-FIX-1 — source-scan contract tests.
// Same pattern as the other auth tests: assert the security/behavior invariants are
// present in source. No Prisma mocking, no test DB, no HTTP harness.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const read = (rel: string) => fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')

const SERVICE = read('src/services/auth.service.ts')
const CONTROLLER = read('src/controllers/auth.controller.ts')
const EMAIL = read('src/utils/email.ts')
const APP = read('src/app.ts')
const SCHEMA = read('prisma/schema.prisma')
const MIGRATION = read('prisma/migrations/20260620120000_add_password_reset_usedat/migration.sql')

function slice(src: string, fn: string): string {
  const start = src.indexOf(`export async function ${fn}(`)
  assert.ok(start >= 0, `${fn} must exist`)
  const after = src.indexOf('\nexport ', start + 1)
  return src.slice(start, after === -1 ? undefined : after)
}
const FORGOT = slice(SERVICE, 'forgotPassword')
const RESET = slice(SERVICE, 'resetPassword')

// ── Data model / migration ───────────────────────────────────────────────────

test('PasswordResetToken gains a single-use latch (usedAt) and stores a hash', () => {
  assert.match(SCHEMA, /model PasswordResetToken[\s\S]*?usedAt\s+DateTime\?/)
  assert.match(SCHEMA, /stores the SHA-256 HASH of the raw token/)
})

test('migration is additive (adds usedAt; no destructive statements)', () => {
  assert.match(MIGRATION, /ADD COLUMN "usedAt"/)
  assert.doesNotMatch(MIGRATION, /DROP\s+(TABLE|COLUMN)/i)
})

// ── Forgot password ──────────────────────────────────────────────────────────

test('forgotPassword is neutral for unknown email (no enumeration)', () => {
  assert.match(FORGOT, /if \(!user\) return/)
  // controller keeps a 200 success without a `code` (privacy-preserving)
  assert.match(CONTROLLER, /success: true[\s\S]*?reset link was sent/)
})

test('forgotPassword stores only the token HASH, not the raw token', () => {
  assert.match(FORGOT, /hashPasswordResetToken\(rawToken\)/)
  assert.match(FORGOT, /passwordResetToken\.create\(\{\s*data:\s*\{\s*token:\s*tokenHash/)
  // the raw token is only used to build the link, never persisted
  assert.doesNotMatch(FORGOT, /data:\s*\{\s*token:\s*rawToken/)
})

test('forgotPassword uses a 45-min TTL and invalidates prior unused tokens', () => {
  assert.match(SERVICE, /PASSWORD_RESET_TTL_MINUTES = 45/)
  assert.match(FORGOT, /passwordResetToken\.deleteMany\(\{\s*where:\s*\{\s*userId:\s*user\.id,\s*usedAt:\s*null\s*\}/)
})

test('forgotPassword sends the email FIRE-AND-FORGET (never blocks the response)', () => {
  assert.match(FORGOT, /void sendPasswordResetEmail\(/)
  assert.doesNotMatch(FORGOT, /await sendPasswordResetEmail\(/)
})

test('password reset does NOT require email verification', () => {
  assert.doesNotMatch(FORGOT, /emailVerified/)
  assert.doesNotMatch(RESET, /emailVerified/)
})

// ── Reset password ───────────────────────────────────────────────────────────

test('resetPassword looks up by HASH, is single-use, and handles expiry', () => {
  assert.match(RESET, /hashPasswordResetToken\(token\)/)
  assert.match(RESET, /findUnique\(\{\s*where:\s*\{\s*token:\s*tokenHash\s*\}/)
  assert.match(RESET, /if \(!record\) throw new Error\('RESET_TOKEN_INVALID'\)/)
  assert.match(RESET, /if \(record\.usedAt\) throw new Error\('RESET_TOKEN_INVALID'\)/)
  assert.match(RESET, /if \(record\.expiresAt < new Date\(\)\) throw new Error\('RESET_TOKEN_EXPIRED'\)/)
})

test('resetPassword rehashes the new password and marks the token used', () => {
  assert.match(RESET, /bcrypt\.hash\(newPassword, 12\)/)
  assert.match(RESET, /user\.update\(\{[\s\S]*?password:\s*hashed/)
  assert.match(RESET, /passwordResetToken\.update\(\{[\s\S]*?usedAt:\s*new Date\(\)/)
})

// ── Email ────────────────────────────────────────────────────────────────────

test('reset email never throws, is Comisio-branded, and logs no token', () => {
  const fn = EMAIL.slice(EMAIL.indexOf('export async function sendPasswordResetEmail'))
  assert.match(fn, /Promise<\{ delivered: boolean \}>/)
  assert.match(fn, /if \(!isSmtpConfigured\(\)\)/)
  assert.match(fn, /Восстановление пароля Comisio/)
  assert.match(fn, /"Comisio" </)
  assert.match(fn, /code=\$\{safeSmtpErrorCode\(err\)\}/)
  assert.match(fn, /no token logged/)
})

test('no raw reset token / link is logged in the service path', () => {
  assert.doesNotMatch(SERVICE, /logger\.[a-z]+\([^)]*resetLink/)
})

// ── Rate limiting ────────────────────────────────────────────────────────────

test('forgot-password and reset-password are rate-limited', () => {
  assert.match(APP, /passwordResetLimiter/)
  assert.match(APP, /app\.use\('\/api\/auth\/forgot-password',\s*passwordResetLimiter\)/)
  assert.match(APP, /app\.use\('\/api\/auth\/reset-password',\s*passwordResetLimiter\)/)
})
