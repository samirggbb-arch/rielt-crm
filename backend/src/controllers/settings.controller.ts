import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as settingsService from '../services/settings.service'

function badRequest(res: Response, message = 'Некорректные данные') {
  res.status(400).json({ error: message })
}

export async function get(req: AuthRequest, res: Response) {
  try {
    res.json(await settingsService.getSettings(req.userId!))
  } catch {
    res.status(500).json({ error: 'Не удалось загрузить настройки' })
  }
}

export async function updateProfile(req: AuthRequest, res: Response) {
  try {
    const body = req.body ?? {}
    if (typeof body.firstName !== 'string' || body.firstName.trim().length < 2) {
      badRequest(res, 'Имя должно быть не короче 2 символов')
      return
    }
    const profile = await settingsService.updateProfile(req.userId!, {
      firstName: body.firstName.trim(),
      lastName: typeof body.lastName === 'string' ? body.lastName.trim() : '',
      phone: typeof body.phone === 'string' ? body.phone.trim() : '',
      position: typeof body.position === 'string' ? body.position.trim() : '',
      companyName: typeof body.companyName === 'string' ? body.companyName.trim() : '',
      city: typeof body.city === 'string' ? body.city.trim() : '',
      avatarUrl: typeof body.avatarUrl === 'string' ? body.avatarUrl.trim() : '',
    })
    res.json(profile)
  } catch {
    res.status(500).json({ error: 'Не удалось сохранить профиль' })
  }
}

export async function updateNotifications(req: AuthRequest, res: Response) {
  try {
    res.json(await settingsService.updateNotifications(req.userId!, req.body))
  } catch {
    res.status(500).json({ error: 'Не удалось сохранить уведомления' })
  }
}

export async function updateModules(req: AuthRequest, res: Response) {
  try {
    const body = typeof req.body === 'object' && req.body !== null ? req.body as Record<string, unknown> : {}
    const modules: Record<string, boolean> = {}
    for (const key of ['dashboard', 'deals', 'clients', 'properties', 'calendar', 'tasks', 'reports', 'integrations']) {
      if (typeof body[key] === 'boolean') modules[key] = body[key]
    }
    res.json(await settingsService.updateModules(req.userId!, modules))
  } catch {
    res.status(500).json({ error: 'Не удалось сохранить разделы' })
  }
}

export async function updateTeamMember(req: AuthRequest, res: Response) {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
    const role = req.body?.role
    if (role !== 'admin' && role !== 'agent') {
      badRequest(res, 'Некорректная роль')
      return
    }
    res.json(await settingsService.updateTeamMember(req.userId!, id!, role))
  } catch {
    res.status(500).json({ error: 'Не удалось обновить участника' })
  }
}

export async function deleteTeamMember(req: AuthRequest, res: Response) {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
    await settingsService.deleteTeamMember(req.userId!, id!)
    res.json({ success: true })
  } catch {
    res.status(500).json({ error: 'Не удалось удалить участника' })
  }
}

export async function createApiKey(req: AuthRequest, res: Response) {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Production'
    res.status(201).json(await settingsService.createApiKey(req.userId!, name))
  } catch {
    res.status(500).json({ error: 'Не удалось создать API ключ' })
  }
}

export async function revokeApiKey(req: AuthRequest, res: Response) {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id
    await settingsService.revokeApiKey(req.userId!, id!)
    res.json({ success: true })
  } catch {
    res.status(500).json({ error: 'Не удалось отозвать API ключ' })
  }
}
