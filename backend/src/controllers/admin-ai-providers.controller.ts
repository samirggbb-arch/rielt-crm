import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { logger } from '../utils/logger'
import { respondError } from '../utils/respond-error'
import { auditLog } from '../services/audit-log.service'
import {
  AI_USE_CASES,
  AI_PROVIDERS,
  PROVIDER_CAPABILITIES,
  listProviderConfigs,
  updateProviderConfig,
  providerKeyStatus,
  providerSupports,
  providerSupportsUseCase,
  type AiUseCase,
  type ProviderConfigPatch,
} from '../services/aiProviderConfig.service'

// ADMIN-AI-PROVIDER-CONTROL-1 — admin endpoints for AI provider/model/cost/limit selection.
// Behind isAdminMiddleware. NEVER returns or accepts API keys — only the SELECTION + key STATUS
// (configured/missing) + capability + diagnostics. Mutations are audit-logged.

function isUseCase(v: unknown): v is AiUseCase {
  return typeof v === 'string' && (AI_USE_CASES as string[]).includes(v)
}

export async function listProviders(_req: AuthRequest, res: Response): Promise<Response> {
  try {
    const providers = await listProviderConfigs()
    return res.json({
      providers,
      providerOptions: AI_PROVIDERS,
      useCases: AI_USE_CASES,
      capabilities: PROVIDER_CAPABILITIES,
    })
  } catch (err) {
    logger.error('admin: ai providers list failed', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось загрузить конфигурацию AI-провайдеров')
  }
}

// PATCH /admin/ai/providers/:useCase — update the SELECTION (never a key).
export async function updateProvider(req: AuthRequest, res: Response): Promise<Response> {
  const useCase = req.params['useCase']
  if (!isUseCase(useCase)) return respondError(res, 400, 'Неизвестный useCase')

  const b = (req.body ?? {}) as Record<string, unknown>
  // Reject anything key-like outright (defence in depth — keys never belong here).
  if ('apiKey' in b || 'key' in b || 'secret' in b || 'token' in b) {
    return respondError(res, 400, 'API-ключи не хранятся здесь — задаются только в env')
  }
  const patch: ProviderConfigPatch = {}
  if (b.provider !== undefined) {
    if (!(AI_PROVIDERS as string[]).includes(String(b.provider))) return respondError(res, 400, 'Недопустимый provider')
    patch.provider = String(b.provider)
  }
  if (b.model !== undefined) patch.model = b.model === null ? null : String(b.model)
  if (b.enabled !== undefined) patch.enabled = Boolean(b.enabled)
  if (b.fallbackProvider !== undefined) patch.fallbackProvider = b.fallbackProvider === null ? null : String(b.fallbackProvider)
  const numFields: (keyof ProviderConfigPatch)[] = ['pricePerMinuteUsd', 'priceInputPer1MUsd', 'priceOutputPer1MUsd', 'usdRubRate', 'maxDurationSec', 'maxBytes']
  for (const f of numFields) {
    if (b[f] !== undefined) {
      if (b[f] === null) { (patch as Record<string, unknown>)[f] = null; continue }
      const n = Number(b[f])
      if (!Number.isFinite(n) || n < 0) return respondError(res, 400, `Поле ${f} должно быть неотрицательным числом`)
      ;(patch as Record<string, unknown>)[f] = n
    }
  }
  if (Object.keys(patch).length === 0) return respondError(res, 400, 'Нет полей для обновления')

  try {
    const updated = await updateProviderConfig(useCase, patch, req.userId ?? null)
    await auditLog({
      eventType: 'ai_provider_config_updated',
      category: 'admin',
      actorUserId: req.userId,
      entityType: 'ai_provider_config',
      entityId: useCase,
      metadata: { useCase, patch }, // patch carries NO secrets (rejected above)
    })
    return res.json({
      ...updated,
      keyStatus: providerKeyStatus(updated.provider),
      capabilitySupported: providerSupportsUseCase(updated.provider, useCase),
    })
  } catch (err) {
    logger.error('admin: ai provider update failed', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось обновить конфигурацию AI-провайдера')
  }
}

// POST /admin/ai/providers/test — config check (NO live provider call / no spend): reports
// key status + whether the provider can do text generation.
export async function testProvider(req: AuthRequest, res: Response): Promise<Response> {
  const provider = String((req.body ?? {}).provider ?? '')
  if (!(AI_PROVIDERS as string[]).includes(provider)) return respondError(res, 400, 'Недопустимый provider')
  const keyStatus = providerKeyStatus(provider)
  const textCapable = providerSupports(provider, 'text_generation')
  const message =
    provider === 'disabled' ? 'Провайдер отключён'
      : keyStatus === 'missing' ? 'Ключ не настроен (задайте в env)'
        : textCapable ? 'Ключ настроен; провайдер поддерживает текстовую генерацию'
          : 'Ключ настроен, но провайдер не поддерживает текстовую генерацию'
  return res.json({ provider, keyStatus, textCapable, message })
}

// POST /admin/ai/providers/test-voice-capability — explicit voice support + key status.
export async function testVoiceCapability(req: AuthRequest, res: Response): Promise<Response> {
  const provider = String((req.body ?? {}).provider ?? '')
  if (!(AI_PROVIDERS as string[]).includes(provider)) return respondError(res, 400, 'Недопустимый provider')
  const supportsVoice = providerSupports(provider, 'voice_transcription')
  const keyStatus = providerKeyStatus(provider)
  const message = !supportsVoice
    ? 'Провайдер не поддерживает распознавание голоса'
    : keyStatus === 'missing'
      ? 'Поддерживается, но ключ не настроен (задайте в env)'
      : 'Поддерживается и ключ настроен'
  return res.json({ provider, supportsVoice, keyStatus, message })
}
