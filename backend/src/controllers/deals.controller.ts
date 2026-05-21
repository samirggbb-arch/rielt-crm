import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as dealsService from '../services/deals.service'
import { logger } from '../utils/logger'
import {
  validateCreateDealBody,
  validateCreateDealShowingBody,
  validateCreateDealTaskBody,
  validatePatchStageBody,
  validateRentActionBody,
  validateUpdateDealBody,
  validatePatchStatusBody,
} from '../validators/deals.validator'

function validationMessage(code: string) {
  const messages: Record<string, string> = {
    PAYLOAD_INVALID: 'Некорректное тело запроса',
    PAYLOAD_EMPTY: 'Нет данных для обновления',
    CLIENT_ID_INVALID: 'Некорректный клиент',
    CLIENT_NOT_OWNED: 'Клиент не найден или недоступен',
    PROPERTY_ID_INVALID: 'Некорректный объект',
    PROPERTY_NOT_OWNED: 'Объект не найден или недоступен',
    AMOUNT_INVALID: 'Некорректная сумма сделки',
    COMMISSION_INVALID: 'Комиссия должна быть от 0 до 100%',
    STATUS_INVALID: 'Некорректный статус',
    STAGE_INVALID: 'Некорректный этап сделки',
    ACTION_INVALID: 'Некорректное действие',
    DEAL_TYPE_INVALID: 'Некорректный тип сделки',
    PROBABILITY_INVALID: 'Вероятность должна быть от 0 до 100',
    RENT_DETAILS_INVALID: 'Некорректные параметры аренды',
    TITLE_INVALID: 'Укажите название задачи',
    TEXT_INVALID: 'Некорректный текст',
    DATE_INVALID: 'Некорректная дата (ожидается YYYY-MM-DD)',
    DATETIME_INVALID: 'Некорректная дата и время',
    NOTES_INVALID: 'Заметка слишком длинная',
  }
  return messages[code] || 'Ошибка валидации'
}

function isValidationError(err: unknown): err is Error {
  return err instanceof Error && (err.message.endsWith('_INVALID') || err.message === 'PAYLOAD_EMPTY')
}

function isOwnershipError(err: unknown): err is Error {
  return err instanceof Error && (err.message === 'CLIENT_NOT_OWNED' || err.message === 'PROPERTY_NOT_OWNED')
}

export async function list(req: AuthRequest, res: Response) {
  try {
    const deals = await dealsService.listDeals(req.userId!)
    res.json(deals)
  } catch (err) {
    logger.error('Failed to fetch deals', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to fetch deals' })
  }
}

export async function exportCsv(req: AuthRequest, res: Response) {
  try {
    const csv = await dealsService.exportDealsCsv(req.userId!)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="deals.csv"')
    res.send('\uFEFF' + csv)
  } catch {
    res.status(500).json({ error: 'Failed to export deals' })
  }
}

export async function getOne(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const deal = await dealsService.getDeal(id, req.userId!)
    res.json(deal)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else {
      res.status(500).json({ error: 'Failed to fetch deal' })
    }
  }
}

export async function create(req: AuthRequest, res: Response) {
  try {
    const payload = validateCreateDealBody(req.body)
    const deal = await dealsService.createDeal(req.userId!, payload)
    res.status(201).json(deal)
  } catch (err) {
    if (isOwnershipError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      logger.error('Failed to create deal', { error: err instanceof Error ? err.message : err })
      res.status(500).json({ error: 'Failed to create deal' })
    }
  }
}

export async function update(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const payload = validateUpdateDealBody(req.body)
    const deal = await dealsService.updateDeal(id, req.userId!, payload)
    res.json(deal)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else if (isOwnershipError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to update deal' })
    }
  }
}

export async function patchStatus(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const { status } = validatePatchStatusBody(req.body)
    const deal = await dealsService.patchDealStatus(id, req.userId!, status)
    res.json(deal)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to update deal status' })
    }
  }
}

export async function patchStage(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const payload = validatePatchStageBody(req.body)
    const deal = await dealsService.patchDealStage(id, req.userId!, payload.pipelineStage, payload.status)
    res.json(deal)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to update deal stage' })
    }
  }
}

export async function rentAction(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const payload = validateRentActionBody(req.body)
    const deal = await dealsService.performRentAction(id, req.userId!, payload)
    res.json(deal)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else if (err instanceof Error && err.message === 'RENT_ACTION_NOT_ALLOWED') {
      res.status(400).json({ error: 'Быстрые действия доступны только для аренды' })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to run rent action' })
    }
  }
}

export async function remove(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    await dealsService.deleteDeal(id, req.userId!)
    res.json({ success: true })
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else {
      res.status(500).json({ error: 'Failed to delete deal' })
    }
  }
}

export async function createTask(req: AuthRequest, res: Response) {
  try {
    const dealId = req.params['id'] as string
    const payload = validateCreateDealTaskBody(req.body)
    const task = await dealsService.createDealTask(dealId, req.userId!, payload)
    res.status(201).json(task)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to create deal task' })
    }
  }
}

export async function completeTask(req: AuthRequest, res: Response) {
  try {
    const dealId = req.params['id'] as string
    const taskId = req.params['taskId'] as string
    const task = await dealsService.completeDealTask(dealId, taskId, req.userId!)
    res.json(task)
  } catch (err) {
    if (err instanceof Error && (err.message === 'NOT_FOUND' || err.message === 'TASK_NOT_FOUND')) {
      res.status(404).json({ error: 'Task not found' })
    } else {
      res.status(500).json({ error: 'Failed to complete deal task' })
    }
  }
}

export async function createShowing(req: AuthRequest, res: Response) {
  try {
    const dealId = req.params['id'] as string
    const payload = validateCreateDealShowingBody(req.body)
    const showing = await dealsService.createDealShowing(dealId, req.userId!, payload)
    res.status(201).json(showing)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Deal not found' })
    } else if (isValidationError(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to create deal showing' })
    }
  }
}

export async function updateShowing(req: AuthRequest, res: Response) {
  try {
    const dealId = req.params['id'] as string
    const showingId = req.params['showingId'] as string
    const { result } = req.body
    if (!result || typeof result !== 'string') {
      res.status(400).json({ error: 'Укажите результат показа' })
      return
    }
    const showing = await dealsService.updateDealShowing(dealId, showingId, req.userId!, result)
    res.json(showing)
  } catch (err) {
    if (err instanceof Error && (err.message === 'NOT_FOUND' || err.message === 'DEAL_NOT_FOUND')) {
      res.status(404).json({ error: 'Показ или сделка не найдены' })
    } else if (err instanceof Error && err.message === 'RESULT_INVALID') {
      res.status(400).json({ error: 'Допустимые значения: planned, completed, cancelled' })
    } else {
      res.status(500).json({ error: 'Failed to update showing' })
    }
  }
}

export async function propertiesForSelect(req: AuthRequest, res: Response) {
  try {
    const properties = await dealsService.listPropertiesForSelect(req.userId!)
    res.json(properties)
  } catch {
    res.status(500).json({ error: 'Failed to fetch properties' })
  }
}
