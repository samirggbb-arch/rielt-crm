import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AUTH-EMAIL-VERIFICATION-1 — source-scan contract tests.
//
// Same pattern as the existing auth tests: read source files and assert the
// security/behavior invariants are present. No Prisma mocking, no test DB, no HTTP
// harness. These lock the invariants that matter for a live, flag-gated rollout.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
function read(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const SERVICE = read('src/services/auth.service.ts')
const CONTROLLER = read('src/controllers/auth.controller.ts')
const ROUTES = read('src/routes/auth.routes.ts')
const APP = read('src/app.ts')
const GATE = read('src/middleware/requireVerifiedEmail.middleware.ts')
const EMAIL = read('src/utils/email.ts')
const SCHEMA = read('prisma/schema.prisma')
const MIGRATION = read('prisma/migrations/20260619140000_add_email_verification/migration.sql')

// ── Data model ───────────────────────────────────────────────────────────────

test('User gains nullable emailVerifiedAt (unverified = null)', () => {
  assert.match(SCHEMA, /emailVerifiedAt\s+DateTime\?/)
})

test('EmailVerificationToken stores a hash, is single-use, and expires', () => {
  assert.match(SCHEMA, /model EmailVerificationToken/)
  assert.match(SCHEMA, /tokenHash\s+String\s+@unique/)
  assert.match(SCHEMA, /usedAt\s+DateTime\?/)
  assert.match(SCHEMA, /expiresAt\s+DateTime/)
})

test('migration is additive and backfills existing users as verified', () => {
  assert.match(MIGRATION, /ADD COLUMN "emailVerifiedAt"/)
  assert.match(MIGRATION, /UPDATE "users" SET "emailVerifiedAt" = CURRENT_TIMESTAMP/)
  assert.match(MIGRATION, /CREATE TABLE "email_verification_tokens"/)
  // No destructive statements.
  assert.doesNotMatch(MIGRATION, /DROP\s+(TABLE|COLUMN)/i)
})

// ── Token design / security ──────────────────────────────────────────────────

test('token is >=32 random bytes and only the hash is stored', () => {
  assert.match(SERVICE, /randomBytes\(32\)/)
  assert.match(SERVICE, /createHash\('sha256'\)/)
  // The create persists tokenHash, never the raw token.
  assert.match(SERVICE, /emailVerificationToken\.create\(\{\s*data:\s*\{\s*userId,\s*tokenHash/)
})

test('TTL is clamped to the 30-60 minute range', () => {
  assert.match(SERVICE, /Math\.min\(60,\s*Math\.max\(30/)
})

test('a fresh issue invalidates prior unused tokens (single active token)', () => {
  assert.match(SERVICE, /emailVerificationToken\.deleteMany\(\{\s*where:\s*\{\s*userId,\s*usedAt:\s*null\s*\}/)
})

test('no raw token is logged anywhere in the verification path', () => {
  // email util logs only safe messages; never the link/token.
  assert.doesNotMatch(EMAIL, /logger\.[a-z]+\([^)]*verifyLink/)
  assert.match(EMAIL, /no token logged/)
})

// ── Signup behavior ──────────────────────────────────────────────────────────

test('signup creates an unverified user and does NOT provision trial credits there', () => {
  // register returns emailVerified: false ...
  assert.match(SERVICE, /emailVerified:\s*false/)
  // ... and issues a verification email best-effort.
  assert.match(SERVICE, /issueEmailVerification\(user\.id,\s*user\.email\)/)
  // ensureAiCreditAccount must NOT be called inside register (only on verify).
  const registerBody = SERVICE.slice(SERVICE.indexOf('export async function register'), SERVICE.indexOf('export async function login'))
  assert.doesNotMatch(registerBody, /ensureAiCreditAccount/)
})

// ── Verify behavior ──────────────────────────────────────────────────────────

test('verifyEmail distinguishes invalid vs expired and is idempotent', () => {
  assert.match(SERVICE, /VERIFICATION_TOKEN_INVALID/)
  assert.match(SERVICE, /VERIFICATION_TOKEN_EXPIRED/)
  // idempotent already-verified path
  assert.match(SERVICE, /return \{ status: 'already' \}/)
})

test('verifyEmail short-circuits an already-verified account (no double grant)', () => {
  // The no-double-grant guard is the positive early-return: an already-verified
  // account consumes the token and returns without re-granting credits.
  assert.match(SERVICE, /if \(user\.emailVerifiedAt\)/)
  assert.match(SERVICE, /return \{ status: 'already' \}/)
  // trial provisioning via the idempotent ensureAiCreditAccount
  assert.match(SERVICE, /ensureAiCreditAccount\(user\.id,\s*'trial'\)/)
})

test('controller maps verify errors to stable codes', () => {
  assert.match(CONTROLLER, /VERIFICATION_TOKEN_EXPIRED/)
  assert.match(CONTROLLER, /VERIFICATION_TOKEN_INVALID/)
})

// ── Resend behavior ──────────────────────────────────────────────────────────

test('resend enforces a cooldown and the controller returns 429 RESEND_COOLDOWN', () => {
  assert.match(SERVICE, /cooldown/)
  assert.match(CONTROLLER, /status\(429\)[\s\S]*RESEND_COOLDOWN/)
})

test('resend is authenticated (no enumeration) and verify is public', () => {
  assert.match(ROUTES, /resend-verification',\s*authMiddleware/)
  assert.match(ROUTES, /verify-email',\s*validate\(VerifyEmailSchema\)/)
})

// ── Access gating ────────────────────────────────────────────────────────────

test('verification gate is flag-default-OFF (no-op unless EMAIL_VERIFICATION_REQUIRED=true)', () => {
  assert.match(SERVICE, /EMAIL_VERIFICATION_REQUIRED === 'true'/)
  assert.match(GATE, /EMAIL_VERIFICATION_REQUIRED !== 'true'/)
  assert.match(GATE, /EMAIL_NOT_VERIFIED/)
})

test('CRM + AI route groups are gated behind verification', () => {
  assert.match(APP, /requireVerifiedEmail/)
  for (const group of ['/api/clients', '/api/deals', '/api/properties', '/api/tasks', '/api/ai']) {
    const re = new RegExp(`app\\.use\\('${group.replace(/\//g, '\\/')}',\\s*verifiedGate`)
    assert.match(APP, re, `${group} must be wrapped with verifiedGate`)
  }
})

test('a stricter resend rate limiter is wired', () => {
  assert.match(APP, /resend-verification/)
  assert.match(APP, /verificationResendLimiter/)
})

// ── SMTP-SEND-HARDENING-1 ────────────────────────────────────────────────────

test('isSmtpConfigured accepts SMTP_PASS or the SMTP_PASSWORD alias', () => {
  assert.match(EMAIL, /process\.env\.SMTP_PASS\s*\|\|\s*process\.env\.SMTP_PASSWORD/)
  // isSmtpConfigured checks the resolved password, not a single literal env name.
  assert.match(EMAIL, /isSmtpConfigured[\s\S]*?smtpPassword/)
})

test('transport derives secure from port (465 => true, 587 => STARTTLS)', () => {
  assert.match(EMAIL, /secure:\s*smtpPort === 465/)
})

test('transport sets bounded SMTP timeouts so a stalled server cannot hang the process', () => {
  assert.match(EMAIL, /connectionTimeout:\s*\d{4,5}/)
  assert.match(EMAIL, /greetingTimeout:\s*\d{4,5}/)
  assert.match(EMAIL, /socketTimeout:\s*\d{4,5}/)
})

test('email send is FIRE-AND-FORGET — issueEmailVerification does NOT await the send', () => {
  // The send is dispatched without await (void + .catch), so signup/resend never block.
  assert.match(SERVICE, /void sendEmailVerificationEmail\(/)
  assert.doesNotMatch(SERVICE, /await sendEmailVerificationEmail\(/)
})

test('the async send path still logs no token', () => {
  // Belt-and-suspenders async catch must not reference the verify link/token.
  assert.doesNotMatch(SERVICE, /logger\.[a-z]+\([^)]*verifyLink/)
  assert.match(EMAIL, /no token logged/)
})

test('SMTP send-failure logging is sanitized to an error code only (no secrets/PII)', () => {
  assert.match(EMAIL, /safeSmtpErrorCode/)
  assert.match(EMAIL, /code=\$\{safeSmtpErrorCode\(err\)\}/)
})
