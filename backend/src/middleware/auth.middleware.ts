import type { Request, Response, NextFunction } from 'express'
import { verifyToken } from '../utils/jwt'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import { logger } from '../utils/logger'

export interface AuthRequest extends Request {
  userId?: string
  userEmail?: string
}

function authDebug(message: string, meta?: Record<string, unknown>) {
  if (process.env.AUTH_DEBUG !== 'true') return
  logger.debug(`[auth] ${message}`, meta)
}

export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  const cookieToken: string | undefined = (req as Request & { cookies?: Record<string, string> }).cookies?.['token']
  const bearerToken = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  const token = cookieToken || bearerToken

  authDebug('incoming request', {
    method: req.method,
    path: req.originalUrl,
    hasCookie: Boolean(cookieToken),
    hasBearer: Boolean(bearerToken),
  })

  if (!token) {
    authDebug('missing token', { path: req.originalUrl })
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  const tokenPreview = token.slice(0, 24)

  try {
    const supabaseAdmin = getSupabaseAdmin()

    if (isSupabaseConfigured() && supabaseAdmin) {
      authDebug('verifying via supabase', { path: req.originalUrl, tokenPreview })
      const { data, error } = await supabaseAdmin.auth.getUser(token)
      if (error || !data.user) {
        authDebug('supabase verification failed', {
          path: req.originalUrl,
          tokenPreview,
          error: error?.message ?? 'no user',
        })
        res.status(401).json({ error: 'Invalid or expired token' })
        return
      }
      req.userId = data.user.id
      req.userEmail = data.user.email ?? undefined
      authDebug('supabase verification ok', {
        path: req.originalUrl,
        userId: data.user.id,
      })
      next()
      return
    }

    const payload = verifyToken(token)
    req.userId = payload.userId
    req.userEmail = payload.email
    logger.debug('[AUTH] JWT verified', { userId: payload.userId, email: payload.email })
    authDebug('legacy jwt verification ok', {
      path: req.originalUrl,
      userId: payload.userId,
      userEmail: payload.email,
    })
    next()
  } catch (error) {
    authDebug('verification exception', {
      path: req.originalUrl,
      tokenPreview,
      error: error instanceof Error ? error.message : 'unknown',
    })
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}
