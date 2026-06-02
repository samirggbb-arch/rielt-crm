import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import prisma from '../utils/prisma'
import { signToken } from '../utils/jwt'
import { sendPasswordResetEmail } from '../utils/email'
import { getSupabaseAuth, isSupabaseConfigured } from '../utils/supabase'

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
  const user = await prisma.user.create({
    data: { fullName, email, password: hashed, companyName },
    select: { id: true, fullName: true, email: true, companyName: true },
  })

  const token = signToken({ userId: user.id, email: user.email })
  return { user, token, expiresIn: 604800 }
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
  return { user: safeUser, token, expiresIn: 604800 }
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

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return

  const token = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } })
  await prisma.passwordResetToken.create({ data: { token, userId: user.id, expiresAt } })

  const resetLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/auth/reset-password?token=${token}`
  await sendPasswordResetEmail(email, resetLink)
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

  const record = await prisma.passwordResetToken.findUnique({ where: { token } })
  if (!record) throw new Error('RESET_TOKEN_INVALID')
  if (record.expiresAt < new Date()) throw new Error('RESET_TOKEN_EXPIRED')

  const hashed = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({ where: { id: record.userId }, data: { password: hashed } })
  await prisma.passwordResetToken.delete({ where: { token } })
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new Error('USER_NOT_FOUND')

  const match = await bcrypt.compare(currentPassword, user.password)
  if (!match) throw new Error('INVALID_CURRENT_PASSWORD')

  const hashed = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({ where: { id: userId }, data: { password: hashed } })
}
