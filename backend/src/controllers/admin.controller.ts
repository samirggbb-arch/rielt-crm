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
  try {
    const allowed = await hasAdminAccess(req)
    if (!allowed) {
      res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
      return
    }

    const body = req.body as Record<string, unknown>
    const email = typeof body['email'] === 'string' ? body['email'] : ''
    const role = typeof body['role'] === 'string' ? body['role'] : 'admin'
    if (!['superadmin', 'admin', 'support', 'finance'].includes(role)) {
      res.status(400).json({ error: 'Некорректная роль' })
      return
    }

    const access = await adminService.grantAdminAccess(email, role as 'superadmin' | 'admin' | 'support' | 'finance', req.userId!)
    res.status(201).json(access)
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'EMAIL_INVALID') {
      res.status(400).json({ error: 'Укажите корректный email' })
      return
    }
    res.status(500).json({ error: 'Не удалось выдать доступ' })
  }
}

export async function revokeAccess(req: AuthRequest, res: Response) {
  try {
    const allowed = await hasAdminAccess(req)
    if (!allowed) {
      res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
      return
    }

    await adminService.revokeAdminAccess(req.params['id'] as string)
    res.json({ success: true })
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'ENV_ACCESS_READONLY') {
      res.status(400).json({ error: 'Доступ из ADMIN_EMAILS нельзя отозвать из панели' })
      return
    }
    res.status(500).json({ error: 'Не удалось отозвать доступ' })
  }
}
