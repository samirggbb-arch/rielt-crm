import type { Request, Response, NextFunction } from 'express'
import { verifyToken } from '../utils/jwt'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import { logger } from '../utils/logger'

export interface AuthRequest extends Request {
  userId?: string
  userEmail?: string
}

function useSupabaseAuth() {
  return process.env.USE_SUPABASE_AUTH === 'true' && isSupabaseConfigured()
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

  if (!token) {
    authDebug('missing token', { path: req.originalUrl })
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  try {
    if (useSupabaseAuth()) {
      const supabaseAdmin = getSupabaseAdmin()
      if (supabaseAdmin) {
        const { data, error } = await supabaseAdmin.auth.getUser(token)
        if (error || !data.user) {
          res.status(401).json({ error: 'Invalid or expired token' })
          return
        }
        req.userId = data.user.id
        req.userEmail = data.user.email ?? undefined
        next()
        return
      }
    }

    const payload = verifyToken(token)
    req.userId = payload.userId
    req.userEmail = payload.email
    next()
  } catch (error) {
    authDebug('verification failed', {
      path: req.originalUrl,
      error: error instanceof Error ? error.message : 'unknown',
    })
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}
