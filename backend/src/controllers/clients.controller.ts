import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as clientsService from '../services/clients.service'
import * as telegramService from '../services/telegram.service'
import {
  validateClientListQuery,
  validateCreateClientBody,
  validateUpdateClientBody,
} from '../validators/clients.validator'

function validationMessage(code: string) {
  const messages: Record<string, string> = {
    PAYLOAD_INVALID: 'Некорректное тело запроса',
    PAYLOAD_EMPTY: 'Нет данных для обновления',
    PAGE_INVALID: 'Некорректный page',
    LIMIT_INVALID: 'Некорректный limit',
    STATUS_INVALID: 'Некорректный статус',
    SEARCH_INVALID: 'Некорректный поисковый запрос',
    SORT_INVALID: 'Некорректное поле сортировки',
    SORT_ORDER_INVALID: 'Некорректное направление сортировки',
    FULL_NAME_INVALID: 'Полное имя должно быть от 2 до 100 символов',
    PHONE_INVALID: 'Телефон должен быть в формате +7 (999) 999-99-99',
    EMAIL_INVALID: 'Некорректный email',
    BUDGET_INVALID: 'Некорректный бюджет',
    NOTES_INVALID: 'Заметка слишком длинная',
  }

  return messages[code] || 'Ошибка валидации'
}

export async function list(req: AuthRequest, res: Response) {
  try {
    const userId = req.userId!
    const { page, limit, status, search, sortBy, sortOrder } = validateClientListQuery(req.query as Record<string, unknown>)

    const result = await clientsService.listClients({ userId, page, limit, status, search, sortBy, sortOrder })
    res.json(result)
  } catch (err: unknown) {
    if (err instanceof Error && err.message.endsWith('_INVALID')) {
      res.status(400).json({ error: validationMessage(err.message) })
      return
    }
    res.status(500).json({ error: 'Failed to fetch clients' })
  }
}

export async function getOne(req: AuthRequest, res: Response) {
  try {
    const id = Array.isArray(req.params['id']) ? req.params['id'][0] : req.params['id']
    const client = await clientsService.getClient(id!, req.userId!)
    res.json(client)
  } catch {
    res.status(404).json({ error: 'Client not found' })
  }
}

export async function create(req: AuthRequest, res: Response) {
  try {
    const payload = validateCreateClientBody(req.body)
    const client = await clientsService.createClient(req.userId!, payload)
    void telegramService.newClientNotification(req.userId!, { fullName: client.fullName, phone: client.phone })
    res.status(201).json(client)
  } catch (err: unknown) {
    if (err instanceof Error && (err.message.endsWith('_INVALID') || err.message === 'PAYLOAD_INVALID')) {
      res.status(400).json({ error: validationMessage(err.message) })
      return
    }
    res.status(500).json({ error: 'Failed to create client' })
  }
}

export async function update(req: AuthRequest, res: Response) {
  try {
    const id = Array.isArray(req.params['id']) ? req.params['id'][0] : req.params['id']
    const payload = validateUpdateClientBody(req.body)
    const client = await clientsService.updateClient(id!, req.userId!, payload)
    res.json(client)
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Client not found' })
    } else if (err instanceof Error && (err.message.endsWith('_INVALID') || err.message === 'PAYLOAD_EMPTY' || err.message === 'PAYLOAD_INVALID')) {
      res.status(400).json({ error: validationMessage(err.message) })
    } else {
      res.status(500).json({ error: 'Failed to update client' })
    }
  }
}

export async function remove(req: AuthRequest, res: Response) {
  try {
    const id = Array.isArray(req.params['id']) ? req.params['id'][0] : req.params['id']
    await clientsService.deleteClient(id!, req.userId!)
    res.json({ success: true })
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Client not found' })
    } else {
      res.status(500).json({ error: 'Failed to delete client' })
    }
  }
}
