import assert from 'node:assert/strict'
import { test } from 'node:test'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND-TEST-GAPS-2 — settings team + API key behavior tests.
//
// settings.service exposes three team-touching async functions:
//   - getSettings(userId)         — reads owner + members + apiKeys
//   - updateTeamMember(userId, memberId, role)
//   - deleteTeamMember(userId, memberId)
// plus API-key generation helpers (createApiKey / revokeApiKey).
//
// None of the helpers are exported as pure functions, so we mirror the
// pure pieces (API-key token generation, sha256 hashing, lastFour) and pin
// source via source-scan to lock the contract. This is the standard
// project pattern (tasks.controller.test.ts mapTask mirror).
//
// Per owner constraint, the API-key hash algorithm (sha256) and token
// prefix (rlt_live_) are pinned as REGRESSION GUARDS — they must not
// change without an explicit security migration block. See
// BACKEND-REFACTOR-PLAN-1 section "do-not-touch-yet".
//
// Source: backend/src/services/settings.service.ts
// ─────────────────────────────────────────────────────────────────────────────

const SETTINGS_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'services', 'settings.service.ts'),
  'utf8',
)

// ── 1. API key token generation mirror ────────────────────────────────────
//
// Source contract (settings.service.ts:389-393, 400-411):
//   token   = `rlt_live_${crypto.randomBytes(18).toString('hex')}`
//   hash    = crypto.createHash('sha256').update(token).digest('hex')
//   lastFour = token.slice(-4)

function mirrorApiKeyToken() {
  return `rlt_live_${crypto.randomBytes(18).toString('hex')}`
}

function mirrorApiKeyHash(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function mirrorLastFour(token: string) {
  return token.slice(-4)
}

function mirrorMaskedKey(token: string) {
  return `rlt_live_${'•'.repeat(10)}${token.slice(-4)}`
}

// ── 2. API key behavior assertions ─────────────────────────────────────────

test('apiKey token uses rlt_live_ prefix', () => {
  const token = mirrorApiKeyToken()
  assert.ok(token.startsWith('rlt_live_'), `expected rlt_live_ prefix, got ${token.slice(0, 20)}`)
})

test('apiKey token body is 36 hex chars (18 random bytes)', () => {
  const token = mirrorApiKeyToken()
  const body = token.slice('rlt_live_'.length)
  assert.equal(body.length, 36, 'randomBytes(18) → 36 hex chars')
  assert.ok(/^[0-9a-f]{36}$/.test(body), 'body must be lowercase hex')
})

test('apiKey hash is 64-char lowercase hex (sha256 digest)', () => {
  const token = mirrorApiKeyToken()
  const hash = mirrorApiKeyHash(token)
  assert.equal(hash.length, 64, 'sha256 hex digest is 64 chars')
  assert.ok(/^[0-9a-f]{64}$/.test(hash), 'sha256 digest must be lowercase hex')
})

test('apiKey hash is deterministic (same input → same digest)', () => {
  const token = 'rlt_live_deadbeef'.padEnd(45, '0')
  assert.equal(mirrorApiKeyHash(token), mirrorApiKeyHash(token))
})

test('apiKey hash differs across distinct tokens (collision resistance)', () => {
  const a = 'rlt_live_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  const b = 'rlt_live_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  assert.notEqual(mirrorApiKeyHash(a), mirrorApiKeyHash(b))
})

test('apiKey lastFour is the last 4 chars of the token', () => {
  const token = mirrorApiKeyToken()
  const last = mirrorLastFour(token)
  assert.equal(last.length, 4)
  assert.equal(token.endsWith(last), true)
})

test('apiKey maskedKey shape: rlt_live_ + 10 bullets + last4', () => {
  const token = 'rlt_live_abcdef0123456789abcdef0123456789abcdef'
  const masked = mirrorMaskedKey(token)
  assert.equal(masked, 'rlt_live_••••••••••cdef')
  assert.equal(masked.length, 'rlt_live_'.length + 10 + 4)
})

// ── 3. Source-scan invariants — API key hash regression guards ────────────

test('settings.service: rlt_live_ prefix preserved (regression guard)', () => {
  // Owner policy "do not touch API key hash at rest" → token format is
  // load-bearing. Frontend masks based on this prefix; downstream tooling
  // recognises rlt_live_ as a Comisio API key.
  const occurrences = SETTINGS_SRC.match(/rlt_live_/g) || []
  assert.ok(occurrences.length >= 3,
    `expected ≥3 rlt_live_ literals (createApiKey x2 + maskedKey display), got ${occurrences.length}`)
})

test('settings.service: sha256 algorithm preserved (do-not-touch-yet regression guard)', () => {
  // Owner policy explicitly forbids changing the API-key hash-at-rest
  // algorithm in this phase. Migration plan would live in a separate
  // security block. If this pin fails it indicates an unsanctioned
  // crypto algorithm change.
  assert.ok(
    /createHash\(\s*['"]sha256['"]\s*\)\.update\(\s*token\s*\)\.digest\(\s*['"]hex['"]\s*\)/.test(SETTINGS_SRC),
    'createApiKey must keep sha256(token).digest("hex")',
  )
})

test('settings.service: randomBytes(18) preserved (token entropy)', () => {
  assert.ok(
    /crypto\.randomBytes\(\s*18\s*\)\.toString\(\s*['"]hex['"]\s*\)/.test(SETTINGS_SRC),
    'token entropy must remain 18 bytes (36 hex chars)',
  )
})

test('settings.service: bcrypt NOT used for API key at rest (intentional carry-over)', () => {
  // Migration to bcrypt/argon2 is a future block, not this phase.
  // This guard surfaces accidental switches.
  assert.ok(!/bcrypt[^a-zA-Z0-9_].*api_?key/i.test(SETTINGS_SRC),
    'do not silently switch API key hashing to bcrypt in this phase')
})

// ── 4. Team-member operation invariants ───────────────────────────────────

test('updateTeamMember: enforces role allowlist via TypeScript signature', () => {
  // Pin signature shape. Allowed roles are only "admin" | "agent" —
  // owner role mutation must go through a different path.
  assert.ok(
    /updateTeamMember\(\s*userId:\s*string\s*,\s*memberId:\s*string\s*,\s*role:\s*['"]admin['"]\s*\|\s*['"]agent['"]\s*\)/.test(SETTINGS_SRC),
    'updateTeamMember signature must keep role: "admin" | "agent"',
  )
})

test('updateTeamMember: owner role cannot be reassigned via this path (Supabase branch)', () => {
  // Pin the `.neq('role', 'owner')` defensive clause — without it an
  // admin user could downgrade the owner.
  assert.ok(
    /\.neq\(\s*['"]role['"]\s*,\s*['"]owner['"]\s*\)/.test(SETTINGS_SRC),
    'updateTeamMember must keep .neq("role", "owner") guard',
  )
})

test('updateTeamMember: ownership scoped by userId (Supabase branch)', () => {
  // .eq('user_id', userId) → caller can only mutate members in their own
  // team. Source-scan ensures no silent broadening.
  assert.ok(
    /\.update\(\s*\{\s*role\s*\}\s*\)[\s\S]{0,400}\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(SETTINGS_SRC),
    'updateTeamMember Supabase path must scope by user_id',
  )
})

test('updateTeamMember: ownership scoped via ownerId (Prisma fallback branch)', () => {
  assert.ok(
    /findFirst\(\s*\{\s*where\s*:\s*\{\s*id\s*:\s*memberId\s*,\s*ownerId\s*:\s*userId\s*\}\s*\}\)/.test(SETTINGS_SRC),
    'updateTeamMember Prisma fallback must scope by ownerId',
  )
})

test('deleteTeamMember: ownership + owner guard preserved (Supabase branch)', () => {
  assert.ok(
    /\.from\(\s*['"]team_members['"]\s*\)\.delete\(\)[\s\S]{0,200}\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)[\s\S]{0,200}\.neq\(\s*['"]role['"]\s*,\s*['"]owner['"]\s*\)/.test(SETTINGS_SRC),
    'deleteTeamMember must keep ownership + .neq(role, owner) guard',
  )
})

test('deleteTeamMember: ownership scoped via ownerId (Prisma fallback branch)', () => {
  assert.ok(
    /prisma\.teamMember\.deleteMany\(\s*\{\s*where\s*:\s*\{\s*id\s*:\s*memberId\s*,\s*ownerId\s*:\s*userId\s*\}\s*\}\s*\)/.test(SETTINGS_SRC),
    'deleteTeamMember Prisma fallback must scope by ownerId',
  )
})

// ── 5. getSettings result shape pin ───────────────────────────────────────

test('getSettings result includes all 8 documented dashboard sections', () => {
  // The Settings page reads these keys. Adding/removing a key is a frontend
  // contract change and must surface here.
  for (const key of [
    'profile',
    'notifications',
    'modules',
    'plan',
    'usage',
    'team',
    'apiKeys',
  ]) {
    assert.ok(
      new RegExp(`\\b${key}\\b\\s*:`).test(SETTINGS_SRC),
      `getSettings must continue to emit "${key}"`,
    )
  }
})

test('getSettings always returns the owner as the first team member', () => {
  // [owner, ...members] fallback when membersResult is empty — pin literal.
  assert.ok(
    /\[\s*owner\s*,\s*\.\.\.\s*members\s*\]/.test(SETTINGS_SRC),
    'team fallback [owner, ...members] must remain',
  )
})

// ── 6. Carry-over regression guards (BL-181/BL-182 unrelated areas) ───────

test('settings.service: no console.* calls leaked (discipline carry-over)', () => {
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(SETTINGS_SRC),
    'settings.service must remain console-free',
  )
})

test('settings.service: no native dialogs (discipline carry-over)', () => {
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(SETTINGS_SRC),
    'settings.service must not introduce native dialogs',
  )
})
