import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { emptyAnalytics, getAnalytics } from '../services/analytics.service'

export async function analytics(req: AuthRequest, res: Response) {
  try {
    const data = await getAnalytics(req.userId!)
    res.json(data)
  } catch (err) {
    console.error('Failed to fetch analytics', err)
    res.json(emptyAnalytics())
  }
}
