import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as propertiesService from '../services/properties.service'
import {
  validateCreatePropertyBody,
  validateUpdatePropertyBody,
  validateListQuery,
} from '../validators/properties.validator'

function validationMessage(code: string) {
  const messages: Record<string, string> = {
    PAYLOAD_INVALID: 'Некорректное тело запроса',
    PAYLOAD_EMPTY: 'Нет данных для обновления',
    ADDRESS_INVALID: 'Адрес обязателен (макс. 300 символов)',
    TYPE_INVALID: 'Тип: apartment, house, commercial, land',
    PRICE_INVALID: 'Цена должна быть положительным числом',
    AREA_INVALID: 'Площадь должна быть положительным числом',
    BEDROOMS_INVALID: 'Количество спален должно быть целым числом ≥ 0',
    BATHROOMS_INVALID: 'Количество санузлов должно быть целым числом ≥ 0',
    DESCRIPTION_INVALID: 'Описание слишком длинное',
    STATUS_INVALID: 'Статус: draft, active, reserved, sold, archived',
    LISTING_CATEGORY_INVALID: 'Категория: residential, rent, commercial',
  }
  return messages[code] || 'Ошибка валидации'
}

function isValidationErr(err: unknown): err is Error {
  return err instanceof Error && (err.message.endsWith('_INVALID') || err.message === 'PAYLOAD_EMPTY')
}

export async function list(req: AuthRequest, res: Response) {
  try {
    const query = validateListQuery(req.query as Record<string, unknown>)
    const result = await propertiesService.listProperties(req.userId!, query)
    res.json(result)
  } catch (err) {
    if (isValidationErr(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to fetch properties' })
    }
  }
}

export async function getOne(req: AuthRequest, res: Response) {
  try {
    const property = await propertiesService.getProperty(req.params['id'] as string, req.userId!)
    res.json(property)
  } catch {
    res.status(404).json({ error: 'Property not found' })
  }
}

export async function create(req: AuthRequest, res: Response) {
  try {
    const payload = validateCreatePropertyBody(req.body)
    const property = await propertiesService.createProperty(req.userId!, payload)
    res.status(201).json(property)
  } catch (err) {
    if (isValidationErr(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to create property' })
    }
  }
}

export async function update(req: AuthRequest, res: Response) {
  try {
    const payload = validateUpdatePropertyBody(req.body)
    const property = await propertiesService.updateProperty(req.params['id'] as string, req.userId!, payload)
    res.json(property)
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Property not found' })
    } else if (isValidationErr(err)) {
      res.status(400).json({ error: validationMessage((err as Error).message) })
    } else {
      res.status(500).json({ error: 'Failed to update property' })
    }
  }
}

export async function remove(req: AuthRequest, res: Response) {
  try {
    await propertiesService.deleteProperty(req.params['id'] as string, req.userId!)
    res.json({ success: true })
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Property not found' })
    } else {
      res.status(500).json({ error: 'Failed to delete property' })
    }
  }
}

export async function removePhoto(req: AuthRequest, res: Response) {
  try {
    await propertiesService.deletePhoto(
      req.params['id'] as string,
      req.params['photoId'] as string,
      req.userId!,
    )
    res.json({ success: true })
  } catch {
    res.status(404).json({ error: 'Photo not found' })
  }
}

export async function importProperties(_req: AuthRequest, res: Response) {
  const info = await propertiesService.getImportStub()
  res.status(202).json(info)
}
