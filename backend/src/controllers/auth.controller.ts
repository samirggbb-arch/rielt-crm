import type { Request, Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import prisma from '../utils/prisma'
import * as authService from '../services/auth.service'
import { signToken } from '../utils/jwt'
import { verifyTelegramInitData } from '../utils/telegramInitData'

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
}

export async function register(req: Request, res: Response) {
  try {
    const { fullName, email, password, companyName } = req.body
    const result = await authService.register(fullName, email, password, companyName)
    if (result.token) res.cookie('token', result.token, COOKIE_OPTS)
    const { token: _t, ...safe } = result
    res.status(201).json(safe)
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'EMAIL_TAKEN') {
      res.status(409).json({ error: 'Email already in use', code: 'EMAIL_TAKEN' })
    } else {
      res.status(500).json({ error: 'Registration failed', code: 'SERVER_ERROR' })
    }
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body
    const result = await authService.login(email, password)
    if (result.token) res.cookie('token', result.token, COOKIE_OPTS)
    const { token: _t, ...safe } = result
    res.json(safe)
  } catch {
    // Email enumeration protection: every failure (missing user OR wrong password)
    // collapses to the same INVALID_CREDENTIALS code + status. Do not split.
    res.status(401).json({ error: 'Invalid email or password', code: 'INVALID_CREDENTIALS' })
  }
}

export function logout(_req: Request, res: Response) {
  res.clearCookie('token', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' })
  res.json({ success: true })
}

export async function forgotPassword(req: Request, res: Response) {
  try {
    await authService.forgotPassword(req.body.email)
    // 200 path is privacy-preserving — same response whether the email exists or not.
    res.json({ success: true, message: 'If the email exists, a reset link was sent' })
  } catch {
    res.status(500).json({ error: 'Failed to process request', code: 'SERVER_ERROR' })
  }
}

export async function resetPassword(req: Request, res: Response) {
  try {
    const { token, newPassword } = req.body
    await authService.resetPassword(token, newPassword)
    res.json({ success: true, message: 'Password updated' })
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'RESET_TOKEN_EXPIRED') {
      res.status(400).json({ error: 'Reset token expired', code: 'RESET_TOKEN_EXPIRED' })
      return
    }
    // RESET_TOKEN_INVALID covers: token not found, Supabase verify failure, any other sentinel.
    res.status(400).json({ error: 'Invalid or expired token', code: 'RESET_TOKEN_INVALID' })
  }
}

export async function changePassword(req: AuthRequest, res: Response) {
  try {
    const { currentPassword, newPassword } = req.body
    await authService.changePassword(req.userId!, currentPassword, newPassword)
    res.json({ success: true, message: 'Password updated' })
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'INVALID_CURRENT_PASSWORD') {
      res.status(400).json({ error: 'Неверный текущий пароль', code: 'INVALID_CURRENT_PASSWORD' })
      return
    }
    res.status(500).json({ error: 'Failed to change password', code: 'SERVER_ERROR' })
  }
}

export async function me(req: AuthRequest, res: Response) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, email: true, fullName: true, avatarUrl: true, createdAt: true },
    })
    res.json({ user })
  } catch {
    res.status(500).json({ error: 'Failed to fetch user', code: 'SERVER_ERROR' })
  }
}

const SAFE_INIT_DATA_ERRORS = new Set([
  'MISSING_HASH',
  'INVALID_TELEGRAM_INIT_DATA',
  'TELEGRAM_INIT_DATA_EXPIRED',
  'MISSING_USER',
  'MISSING_USER_ID',
  'MISSING_AUTH_DATE',
])

export async function telegramMiniAppAuth(req: Request, res: Response) {
  const { initData } = (req.body ?? {}) as { initData?: unknown }
  if (!initData || typeof initData !== 'string') {
    res.status(400).json({ error: 'INIT_DATA_REQUIRED' })
    return
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN
  if (!botToken) {
    res.status(500).json({ error: 'SERVER_CONFIGURATION_ERROR' })
    return
  }

  let telegramUserId: number
  try {
    const parsed = verifyTelegramInitData(initData, botToken)
    telegramUserId = parsed.telegramUserId
  } catch (err) {
    const rawCode = err instanceof Error ? err.message : ''
    const safeCode = SAFE_INIT_DATA_ERRORS.has(rawCode) ? rawCode : 'INVALID_TELEGRAM_INIT_DATA'
    res.status(401).json({ error: safeCode })
    return
  }

  const settings = await prisma.userSettings.findFirst({
    where: { telegramChatId: String(telegramUserId) },
    include: { user: { select: { id: true, email: true, fullName: true } } },
  })

  if (!settings?.user) {
    res.status(404).json({ error: 'TELEGRAM_NOT_LINKED' })
    return
  }

  const { user } = settings
  const token = signToken({ userId: user.id, email: user.email })
  res.cookie('token', token, COOKIE_OPTS)
  res.json({ userId: user.id, email: user.email, fullName: user.fullName })
}
