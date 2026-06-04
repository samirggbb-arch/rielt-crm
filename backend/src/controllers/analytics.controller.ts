import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { emptyAnalytics, getAnalytics } from '../services/analytics.service'
import { logger } from '../utils/logger'

export async function analytics(req: AuthRequest, res: Response) {
  try {
    const data = await getAnalytics(req.userId!)
    res.json(data)
  } catch (err) {
    logger.error('[analytics] failed to fetch', err)
    res.json(emptyAnalytics())
  }
}
