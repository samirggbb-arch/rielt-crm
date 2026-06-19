import type { Response, NextFunction } from 'express'
import type { AuthRequest } from './auth.middleware'
import prisma from '../utils/prisma'
import { logger } from '../utils/logger'

// AUTH-EMAIL-VERIFICATION-1 — blocks CRM/AI access for unverified users, but ONLY when
// EMAIL_VERIFICATION_REQUIRED === 'true'. Default OFF → pure no-op (zero behavior change,
// no DB hit), so the feature ships safely before SMTP is configured.
//
// Mounted AFTER authMiddleware (req.userId is set). Fail-OPEN on a lookup error: a DB blip
// must not lock out verified, paying users — the gate is flag-scoped and advisory, not the
// authentication boundary. Existing users are backfilled verified, so they always pass.
export async function requireVerifiedEmail(req: AuthRequest, res: Response, next: NextFunction) {
  if (process.env.EMAIL_VERIFICATION_REQUIRED !== 'true') {
    next()
    return
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { emailVerifiedAt: true },
    })
    if (!user || user.emailVerifiedAt) {
      next()
      return
    }
    res.status(403).json({ error: 'Подтвердите email, чтобы продолжить', code: 'EMAIL_NOT_VERIFIED' })
  } catch {
    logger.warn('[auth] requireVerifiedEmail lookup failed — failing open')
    next()
  }
}
