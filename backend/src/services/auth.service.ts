import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import prisma from '../utils/prisma'
import { signToken } from '../utils/jwt'
import { sendPasswordResetEmail, sendEmailVerificationEmail } from '../utils/email'
import { getSupabaseAuth, isSupabaseConfigured } from '../utils/supabase'
import { ensureAiCreditAccount } from './ai-credits.service'
import { logger } from '../utils/logger'

// ─────────────────────────────────────────────────────────────────────────────
// AUTH-EMAIL-VERIFICATION-1 — email verification (flag-gated, default OFF)
// ─────────────────────────────────────────────────────────────────────────────

/** Hard gate is ON only when EMAIL_VERIFICATION_REQUIRED === 'true'. Default OFF so
 *  rollout is safe before SMTP is configured (no lockout of the live user base). */
export function isEmailVerificationRequired(): boolean {
  return process.env.EMAIL_VERIFICATION_REQUIRED === 'true'
}

/** Only the SHA-256 hash of the raw token is ever stored / compared. */
function hashVerificationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

// AUTH-PASSWORD-RESET-AUDIT-AND-FIX-1 — reset tokens are hashed in the DB too (same
// scheme as verification): only the SHA-256 hash is stored in PasswordResetToken.token.
function hashPasswordResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}
const PASSWORD_RESET_TTL_MINUTES = 45

function verificationTtlMinutes(): number {
  const v = Number(process.env.EMAIL_VERIFICATION_TTL_MINUTES)
  // Clamp into the 30–60 min product range; default 45.
  if (!Number.isFinite(v) || v <= 0) return 45
  return Math.min(60, Math.max(30, Math.round(v)))
}

/** App URL base for the verification link. Uses the first FRONTEND_URL entry; warns
 *  (never hard-fails) if it would emit a localhost link under NODE_ENV=production. */
function appUrlBase(): string {
  const base = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).filter(Boolean)[0]
    || 'http://localhost:5173'
  if (process.env.NODE_ENV === 'production' && /localhost|127\.0\.0\.1/.test(base)) {
    logger.warn('[auth] verification link base is localhost in production — set FRONTEND_URL')
  }
  return base.replace(/\/+$/, '')
}

/** Create a fresh single-use token (invalidating prior unused ones) and email it.
 *  SMTP-SEND-HARDENING-1: the token row is awaited (we need it persisted), but the email
 *  SEND is FIRE-AND-FORGET — signup/resend must never block on a slow/unreachable SMTP.
 *  A failed/slow send is logged safely in the background and never breaks the request.
 *  Returns an optional devLink ONLY when EMAIL_VERIFICATION_DEV_RETURN_LINK === 'true'. */
export async function issueEmailVerification(
  userId: string,
  email: string,
): Promise<{ devLink?: string }> {
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashVerificationToken(rawToken)
  const ttl = verificationTtlMinutes()
  const expiresAt = new Date(Date.now() + ttl * 60 * 1000)

  // Single active token per user — drop prior unused ones.
  await prisma.emailVerificationToken.deleteMany({ where: { userId, usedAt: null } })
  await prisma.emailVerificationToken.create({ data: { userId, tokenHash, expiresAt } })

  const verifyLink = `${appUrlBase()}/auth/verify-email?token=${rawToken}`
  // Fire-and-forget: do NOT await the send. sendEmailVerificationEmail never throws and is
  // bounded by SMTP transport timeouts; the .catch is belt-and-suspenders (no token logged).
  void sendEmailVerificationEmail(email, verifyLink, ttl).catch(() => {
    logger.warn('[email] verification send rejected asynchronously (no token logged)')
  })

  const devReturn = process.env.EMAIL_VERIFICATION_DEV_RETURN_LINK === 'true'
  return { devLink: devReturn ? verifyLink : undefined }
}

/** Resend, for an authenticated unverified user. Enforces a per-user cooldown.
 *  Returns flags so the controller can respond without leaking account existence. */
export async function resendEmailVerification(
  userId: string,
): Promise<{ sent: boolean; alreadyVerified: boolean; cooldown: boolean; devLink?: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, emailVerifiedAt: true },
  })
  if (!user) return { sent: false, alreadyVerified: false, cooldown: false }
  if (user.emailVerifiedAt) return { sent: false, alreadyVerified: true, cooldown: false }

  const cooldownSec = Number(process.env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS) || 60
  const last = await prisma.emailVerificationToken.findFirst({
    where: { userId },
    orderBy: { sentAt: 'desc' },
    select: { sentAt: true },
  })
  if (last && Date.now() - last.sentAt.getTime() < cooldownSec * 1000) {
    return { sent: false, alreadyVerified: false, cooldown: true }
  }

  const { devLink } = await issueEmailVerification(user.id, user.email)
  return { sent: true, alreadyVerified: false, cooldown: false, devLink }
}

/** Verify a raw token: hash → lookup → single-use + expiry checks → mark verified +
 *  provision trial credits (idempotent). Token-based, so it never reveals an email. */
export async function verifyEmail(rawToken: string): Promise<{ status: 'verified' | 'already' }> {
  const tokenHash = hashVerificationToken(rawToken)
  const record = await prisma.emailVerificationToken.findUnique({ where: { tokenHash } })
  if (!record) throw new Error('VERIFICATION_TOKEN_INVALID')

  const user = await prisma.user.findUnique({
    where: { id: record.userId },
    select: { id: true, emailVerifiedAt: true },
  })
  if (!user) throw new Error('VERIFICATION_TOKEN_INVALID')

  // Single-use: a consumed token is only "ok" if the account is already verified
  // (idempotent re-click), otherwise it is invalid.
  if (record.usedAt) {
    if (user.emailVerifiedAt) return { status: 'already' }
    throw new Error('VERIFICATION_TOKEN_INVALID')
  }
  if (record.expiresAt < new Date()) throw new Error('VERIFICATION_TOKEN_EXPIRED')

  if (user.emailVerifiedAt) {
    // Already verified by an earlier token — consume this one, treat as success.
    await prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } })
    return { status: 'already' }
  }

  await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } })
  await prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } })

  // Provision trial AI credits on first verification. ensureAiCreditAccount is
  // idempotent (returns the existing account) → no double-grant on repeat calls.
  // Best-effort: a provisioning hiccup must never fail an otherwise-good verification.
  try {
    await ensureAiCreditAccount(user.id, 'trial')
  } catch {
    logger.warn('[auth] trial credit provisioning failed after verification (will retry on next access)')
  }

  return { status: 'verified' }
}

function mapSupabaseSession(session: { access_token: string; expires_in?: number; user: { id: string; email?: string; user_metadata: Record<string, unknown> } }) {
  return {
    user: {
      id: session.user.id,
      fullName: String(session.user.user_metadata['full_name'] || session.user.email?.split('@')[0] || 'User'),
      email: session.user.email || '',
      companyName: session.user.user_metadata['company_name']
        ? String(session.user.user_metadata['company_name'])
        : undefined,
    },
    token: session.access_token,
    expiresIn: session.expires_in || 3600,
  }
}

export async function register(fullName: string, email: string, password: string, companyName?: string) {
  const supabaseAuth = getSupabaseAuth()

  if (isSupabaseConfigured() && supabaseAuth) {
    const { data, error } = await supabaseAuth.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          company_name: companyName,
        },
      },
    })

    if (error || !data.session) throw new Error(error?.message || 'SUPABASE_SIGNUP_FAILED')
    return mapSupabaseSession({
      access_token: data.session.access_token,
      expires_in: data.session.expires_in,
      user: data.session.user,
    })
  }

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) throw new Error('EMAIL_TAKEN')

  const hashed = await bcrypt.hash(password, 12)
  // AUTH-EMAIL-VERIFICATION-1 — new accounts start UNVERIFIED (emailVerifiedAt defaults
  // to null). Trial AI credits are NOT provisioned here — only on successful verification.
  const user = await prisma.user.create({
    data: { fullName, email, password: hashed, companyName },
    select: { id: true, fullName: true, email: true, companyName: true },
  })

  // Best-effort: issuing/sending the verification email must never fail signup.
  let devVerificationLink: string | undefined
  try {
    const { devLink } = await issueEmailVerification(user.id, user.email)
    devVerificationLink = devLink
  } catch {
    logger.warn('[auth] could not issue verification email on signup (user created)')
  }

  // A session is still issued so the user can reach the "confirm email" screen.
  const token = signToken({ userId: user.id, email: user.email })
  return {
    user,
    token,
    expiresIn: 604800,
    emailVerified: false,
    verificationRequired: isEmailVerificationRequired(),
    ...(devVerificationLink ? { devVerificationLink } : {}),
  }
}

export async function login(email: string, password: string) {
  const supabaseAuth = getSupabaseAuth()

  if (isSupabaseConfigured() && supabaseAuth) {
    const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password })
    if (error || !data.session) throw new Error('INVALID_CREDENTIALS')
    return mapSupabaseSession({
      access_token: data.session.access_token,
      expires_in: data.session.expires_in,
      user: data.session.user,
    })
  }

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) throw new Error('INVALID_CREDENTIALS')

  const match = await bcrypt.compare(password, user.password)
  if (!match) throw new Error('INVALID_CREDENTIALS')

  const token = signToken({ userId: user.id, email: user.email })
  const { password: _pw, ...safeUser } = user
  return {
    user: safeUser,
    token,
    expiresIn: 604800,
    // AUTH-EMAIL-VERIFICATION-1 — surface status so the client can route an unverified
    // user to the "confirm email" screen when the gate is on. Existing users are
    // backfilled verified, so they are unaffected.
    emailVerified: Boolean(user.emailVerifiedAt),
    verificationRequired: isEmailVerificationRequired(),
  }
}

export async function forgotPassword(email: string) {
  const supabaseAuth = getSupabaseAuth()

  if (isSupabaseConfigured() && supabaseAuth) {
    const { error } = await supabaseAuth.auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.FRONTEND_URL || 'http://127.0.0.1:3000'}/auth/reset-password`,
    })
    if (error) throw new Error(error.message)
    return
  }

  // Email verification is NOT required to reset a password (locked-out users must be
  // able to recover). Neutral by design — the controller returns the same 200 whether
  // or not the email exists (no account enumeration).
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return

  // 32-byte random token; only its SHA-256 hash is stored. TTL 45 min. Prior unused
  // tokens for this user are invalidated so only the newest link works.
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashPasswordResetToken(rawToken)
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000)

  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } })
  await prisma.passwordResetToken.create({ data: { token: tokenHash, userId: user.id, expiresAt } })

  const resetLink = `${appUrlBase()}/auth/reset-password?token=${rawToken}`
  // Fire-and-forget so a slow/failing SMTP never blocks the request or breaks the neutral
  // response. sendPasswordResetEmail never throws; the .catch is belt-and-suspenders
  // (no token / no link logged).
  void sendPasswordResetEmail(email, resetLink).catch(() => {
    logger.warn('[email] reset send rejected asynchronously (no token logged)')
  })
}

export async function resetPassword(token: string, newPassword: string) {
  const supabaseAuth = getSupabaseAuth()

  if (isSupabaseConfigured() && supabaseAuth) {
    const { error } = await supabaseAuth.auth.verifyOtp({
      token_hash: token,
      type: 'recovery',
    })
    // Supabase does not distinguish invalid vs expired reset tokens in a stable way;
    // map both to RESET_TOKEN_INVALID so the controller can return a stable code.
    if (error) throw new Error('RESET_TOKEN_INVALID')

    const { error: updateError } = await supabaseAuth.auth.updateUser({
      password: newPassword,
    })
    if (updateError) throw new Error(updateError.message)
    return
  }

  // Look up by HASH (the raw token is never stored). Single-use via usedAt.
  const tokenHash = hashPasswordResetToken(token)
  const record = await prisma.passwordResetToken.findUnique({ where: { token: tokenHash } })
  if (!record) throw new Error('RESET_TOKEN_INVALID')
  if (record.usedAt) throw new Error('RESET_TOKEN_INVALID')
  if (record.expiresAt < new Date()) throw new Error('RESET_TOKEN_EXPIRED')

  const hashed = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({ where: { id: record.userId }, data: { password: hashed } })
  await prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } })
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new Error('USER_NOT_FOUND')

  const match = await bcrypt.compare(currentPassword, user.password)
  if (!match) throw new Error('INVALID_CURRENT_PASSWORD')

  const hashed = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({ where: { id: userId }, data: { password: hashed } })
}
