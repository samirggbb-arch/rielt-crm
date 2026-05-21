import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as adminService from '../services/admin.service'

async function hasAdminAccess(req: AuthRequest) {
  return adminService.checkAdminAccess(req.userId!, req.userEmail)
}

export async function access(req: AuthRequest, res: Response) {
  try {
    const isAdmin = await hasAdminAccess(req)
    res.json({ isAdmin })
  } catch {
    res.json({ isAdmin: false })
  }
}

export async function overview(req: AuthRequest, res: Response) {
  try {
    const allowed = await hasAdminAccess(req)
    if (!allowed) {
      res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
      return
    }

    const result = await adminService.getAdminOverview()
    res.json(result)
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      res.status(503).json({ error: 'Supabase не настроен' })
      return
    }
    res.status(500).json({ error: 'Не удалось загрузить админ-панель' })
  }
}

export async function grantAccess(req: AuthRequest, res: Response) {
  const allowed = await hasAdminAccess(req)
  if (!allowed) {
    res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
    return
  }
  res.status(501).json({
    error: 'Управление доступом через панель пока недоступно. Добавьте email в переменную окружения ADMIN_EMAILS на сервере.',
  })
}

export async function revokeAccess(req: AuthRequest, res: Response) {
  const allowed = await hasAdminAccess(req)
  if (!allowed) {
    res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
    return
  }
  res.status(501).json({
    error: 'Отзыв доступа через панель пока недоступен. Удалите email из ADMIN_EMAILS на сервере.',
  })
}
