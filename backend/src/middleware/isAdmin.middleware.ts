import type { Response, NextFunction } from 'express'
import type { AuthRequest } from './auth.middleware'
import { checkAdminAccess } from '../services/admin.service'

export async function isAdminMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const allowed = await checkAdminAccess(req.userId!)
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    next()
  } catch {
    res.status(403).json({ error: 'Forbidden' })
  }
}
