import type { Request, Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as avitoService from '../services/avito.service'
import { logger } from '../utils/logger'

function asText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function getApiBaseUrl(req: Request) {
  if (process.env.PUBLIC_API_BASE_URL) return process.env.PUBLIC_API_BASE_URL
  return `${req.protocol}://${req.get('host') || '127.0.0.1:5001'}`
}

function getFrontendUrl() {
  return (process.env.FRONTEND_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
}

function avitoWebhookAuthorized(req: Request): boolean {
  const secret = process.env.AVITO_WEBHOOK_SECRET
  if (!secret) return false
  const incoming = req.headers['x-avito-secret']
  return incoming === secret
}

// ─── account ──────────────────────────────────────────────────────────────────

export async function getAccount(req: AuthRequest, res: Response) {
  try {
    res.json(await avitoService.getAccountStatus(req.userId!))
  } catch {
    // Return graceful "not connected" so the Integrations page can render
    // without errors regardless of Supabase/Avito configuration state.
    res.json({ connected: false, profileName: null, avitoUserId: null, feedToken: null, hasToken: false })
  }
}

export async function disconnect(req: AuthRequest, res: Response) {
  try {
    await avitoService.disconnectAccount(req.userId!)
    res.json({ connected: false })
  } catch {
    res.status(500).json({ error: 'Failed to disconnect Avito account' })
  }
}

// ─── OAuth ────────────────────────────────────────────────────────────────────

export async function getOAuthConnect(req: AuthRequest, res: Response) {
  try {
    const result = await avitoService.getOAuthConnectUrl(req.userId!)
    res.json(result)
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'AVITO_CLIENT_ID_NOT_CONFIGURED') {
      res.status(503).json({ error: 'AVITO_CLIENT_ID не задан на сервере' })
      return
    }
    res.status(500).json({ error: 'Failed to build Avito OAuth URL' })
  }
}

export async function oauthCallback(req: Request, res: Response) {
  const code = asText(req.query['code'])
  const state = asText(req.query['state'])
  const frontendUrl = getFrontendUrl()

  if (!code || !state) {
    res.redirect(`${frontendUrl}/app/properties?avitoError=bad_request`)
    return
  }

  try {
    await avitoService.handleOAuthCallback(code, state)
    res.redirect(`${frontendUrl}/app/properties?avitoConnected=1`)
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'AVITO_INVALID_STATE') {
      res.redirect(`${frontendUrl}/app/properties?avitoError=invalid_state`)
      return
    }
    logger.error('[avito oauth callback] handler failed', err)
    res.redirect(`${frontendUrl}/app/properties?avitoError=server_error`)
  }
}

// ─── items ────────────────────────────────────────────────────────────────────

export async function importItems(req: AuthRequest, res: Response) {
  try {
    res.json(await avitoService.importItems(req.userId!))
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'AVITO_ACCOUNT_NOT_CONFIGURED' || message === 'AVITO_TOKEN_MISSING') {
      res.status(409).json({ error: 'Подключите аккаунт Авито перед импортом' })
      return
    }
    res.status(500).json({ error: 'Failed to import Avito items' })
  }
}

// ─── publication ──────────────────────────────────────────────────────────────

export async function getPublication(req: AuthRequest, res: Response) {
  try {
    res.json(await avitoService.getPropertyPublication(req.userId!, req.params['propertyId'] as string))
  } catch {
    res.status(500).json({ error: 'Failed to load Avito publication' })
  }
}

export async function publishProperty(req: AuthRequest, res: Response) {
  try {
    res.json(
      await avitoService.publishProperty(
        req.userId!,
        req.params['propertyId'] as string,
        getApiBaseUrl(req),
      ),
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'NOT_FOUND') {
      res.status(404).json({ error: 'Property not found' })
      return
    }
    if (message === 'AVITO_ACCOUNT_NOT_CONFIGURED') {
      res.status(409).json({ error: 'Подключите аккаунт Авито перед публикацией' })
      return
    }
    res.status(500).json({ error: 'Failed to publish property to Avito' })
  }
}

// ─── price sync ───────────────────────────────────────────────────────────────

export async function syncPrice(req: AuthRequest, res: Response) {
  try {
    res.json(await avitoService.syncPropertyPrice(req.userId!, req.params['propertyId'] as string))
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'AVITO_PUBLICATION_NOT_FOUND') {
      res.status(404).json({ error: 'Для объекта нет публикации Авито' })
      return
    }
    if (message === 'AVITO_ACCOUNT_NOT_CONFIGURED') {
      res.status(409).json({ error: 'Подключите аккаунт Авито перед синхронизацией цены' })
      return
    }
    res.status(500).json({ error: 'Failed to sync price with Avito' })
  }
}

// ─── stats ────────────────────────────────────────────────────────────────────

export async function getStats(req: AuthRequest, res: Response) {
  const rawDays = Number(req.query['days'] ?? 7)
  const days = rawDays === 30 ? 30 : 7
  try {
    res.json(
      await avitoService.syncPropertyStats(
        req.userId!,
        req.params['propertyId'] as string,
        days,
      ),
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'AVITO_PUBLICATION_NOT_FOUND') {
      res.status(404).json({ error: 'Для объекта нет публикации Авито' })
      return
    }
    if (message === 'AVITO_ACCOUNT_NOT_CONFIGURED') {
      res.status(409).json({ error: 'Подключите аккаунт Авито перед загрузкой статистики' })
      return
    }
    res.status(500).json({ error: 'Failed to load Avito stats' })
  }
}

// ─── feed XML ─────────────────────────────────────────────────────────────────

export async function feedXml(req: Request, res: Response) {
  try {
    const xml = await avitoService.buildFeedXml(req.params['token'] as string)
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.send(xml)
  } catch {
    res.status(404).send('Feed not found')
  }
}

// ─── incoming messages ────────────────────────────────────────────────────────

export async function ingestIncomingMessage(req: Request, res: Response) {
  if (!avitoWebhookAuthorized(req)) {
    res.status(401).json({ error: 'Avito webhook is not authorized' })
    return
  }

  const avitoUserId = asText(req.body?.avitoUserId)
  const chatId = asText(req.body?.chatId)
  const messageId = asText(req.body?.messageId)
  if (!avitoUserId || !chatId || !messageId) {
    res.status(400).json({ error: 'avitoUserId, chatId and messageId are required' })
    return
  }

  try {
    res.status(201).json(
      await avitoService.ingestIncomingMessage({
        avitoUserId,
        chatId,
        messageId,
        propertyExternalId: asText(req.body?.propertyExternalId) || null,
        propertyId: asText(req.body?.propertyId) || null,
        customerId: asText(req.body?.customerId) || null,
        customerName: asText(req.body?.customerName) || null,
        customerPhone: asText(req.body?.customerPhone) || null,
        customerEmail: asText(req.body?.customerEmail) || null,
        text: asText(req.body?.text) || null,
        sentAt: asText(req.body?.sentAt) || null,
      }),
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (message === 'AVITO_ACCOUNT_NOT_CONFIGURED') {
      res.status(404).json({ error: 'Avito account not found' })
      return
    }
    res.status(500).json({ error: 'Failed to ingest Avito message' })
  }
}
