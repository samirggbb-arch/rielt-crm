import { PrismaClient, Prisma } from '@prisma/client'
import sharedPrisma from '../utils/prisma'
import { logger } from '../utils/logger'
import { resolveModel } from './aiModelRouter.service'

// ADMIN-AI-PROVIDER-CONTROL-1 — admin-managed AI provider/model/cost/limit selection per
// use-case, with ENV FALLBACK (emergency rollback) and capability validation.
//
// SECURITY: actual API keys NEVER live here — they stay in env. This module only resolves the
// SELECTION (provider/model/cost/limits) and reports key STATUS (configured/missing) without
// ever returning a key. Capability map encodes what each provider can actually do (e.g. the EU
// gateway / Anthropic are TEXT-ONLY — they do NOT support voice transcription).

export type AiUseCase = 'voice_transcription' | 'lead_parse' | 'task_parse' | 'message_reply'
export type AiProvider = 'openai' | 'anthropic' | 'eu_gateway' | 'disabled'

export const AI_USE_CASES: AiUseCase[] = ['voice_transcription', 'lead_parse', 'task_parse', 'message_reply']
export const AI_PROVIDERS: AiProvider[] = ['openai', 'anthropic', 'eu_gateway', 'disabled']

export type Capability = 'voice_transcription' | 'text_generation'

// What each provider can ACTUALLY do. The EU gateway / Anthropic are text-only — no audio.
export const PROVIDER_CAPABILITIES: Record<AiProvider, Capability[]> = {
  openai: ['voice_transcription', 'text_generation'],
  anthropic: ['text_generation'],
  eu_gateway: ['text_generation'],
  disabled: [],
}

export function requiredCapability(useCase: AiUseCase): Capability {
  return useCase === 'voice_transcription' ? 'voice_transcription' : 'text_generation'
}

export function providerSupports(provider: string, capability: Capability): boolean {
  const caps = PROVIDER_CAPABILITIES[provider as AiProvider]
  return Array.isArray(caps) && caps.includes(capability)
}

export function providerSupportsUseCase(provider: string, useCase: AiUseCase): boolean {
  return providerSupports(provider, requiredCapability(useCase))
}

// Key STATUS only — never the key itself. Presence-based, env-driven.
export function providerKeyStatus(provider: string): 'configured' | 'missing' | 'n/a' {
  const gatewayConfigured = Boolean(process.env.AI_GATEWAY_URL && process.env.AI_GATEWAY_SHARED_SECRET)
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_API_KEY ? 'configured' : 'missing'
    case 'anthropic':
      // Anthropic text works via the EU gateway OR a direct Anthropic key — either counts.
      return process.env.ANTHROPIC_API_KEY || gatewayConfigured ? 'configured' : 'missing'
    case 'eu_gateway':
      return gatewayConfigured ? 'configured' : 'missing'
    case 'disabled':
      return 'n/a'
    default:
      return 'missing'
  }
}

export interface ResolvedProviderConfig {
  useCase: AiUseCase
  provider: string
  model: string | null
  enabled: boolean
  fallbackProvider: string | null
  pricePerMinuteUsd: number | null
  priceInputPer1MUsd: number | null
  priceOutputPer1MUsd: number | null
  usdRubRate: number
  maxDurationSec: number | null
  maxBytes: number | null
  source: 'db' | 'env_default'
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// Env-derived defaults per use-case (used when no DB row exists, or for unset DB fields).
export function envDefaultConfig(useCase: AiUseCase): ResolvedProviderConfig {
  const usdRubRate = num(process.env.AI_USD_RUB_RATE, 90)
  if (useCase === 'voice_transcription') {
    return {
      useCase,
      provider: 'openai',
      model: process.env.AI_WHISPER_MODEL || 'whisper-1',
      enabled: true,
      fallbackProvider: null,
      pricePerMinuteUsd: num(process.env.AI_WHISPER_USD_PER_MINUTE, 0.006),
      priceInputPer1MUsd: null,
      priceOutputPer1MUsd: null,
      usdRubRate,
      maxDurationSec: num(process.env.VOICE_MAX_DURATION_SEC, 60),
      maxBytes: num(process.env.VOICE_MAX_AUDIO_BYTES, 20 * 1024 * 1024),
      source: 'env_default',
    }
  }
  // Text use-cases default to the existing Anthropic/EU-gateway path + parsing model.
  return {
    useCase,
    provider: 'anthropic',
    model: process.env.CLAUDE_PARSING_MODEL || 'claude-sonnet-4-6',
    enabled: true,
    fallbackProvider: null,
    pricePerMinuteUsd: null,
    priceInputPer1MUsd: null,
    priceOutputPer1MUsd: null,
    usdRubRate,
    maxDurationSec: null,
    maxBytes: null,
    source: 'env_default',
  }
}

type Db = Pick<PrismaClient, 'aiProviderConfig'>
function dec(v: Prisma.Decimal | null): number | null {
  return v == null ? null : Number(v)
}

// Merge a DB row over the env defaults (DB values win where set). Pure — testable.
export function mergeConfig(useCase: AiUseCase, row: Record<string, unknown> | null): ResolvedProviderConfig {
  const base = envDefaultConfig(useCase)
  if (!row) return base
  return {
    useCase,
    provider: typeof row['provider'] === 'string' && row['provider'] ? (row['provider'] as string) : base.provider,
    model: row['model'] != null ? (row['model'] as string) : base.model,
    enabled: typeof row['enabled'] === 'boolean' ? (row['enabled'] as boolean) : base.enabled,
    fallbackProvider: (row['fallbackProvider'] as string) ?? base.fallbackProvider,
    pricePerMinuteUsd: row['pricePerMinuteUsd'] != null ? dec(row['pricePerMinuteUsd'] as Prisma.Decimal) : base.pricePerMinuteUsd,
    priceInputPer1MUsd: row['priceInputPer1MUsd'] != null ? dec(row['priceInputPer1MUsd'] as Prisma.Decimal) : base.priceInputPer1MUsd,
    priceOutputPer1MUsd: row['priceOutputPer1MUsd'] != null ? dec(row['priceOutputPer1MUsd'] as Prisma.Decimal) : base.priceOutputPer1MUsd,
    usdRubRate: row['usdRubRate'] != null ? (dec(row['usdRubRate'] as Prisma.Decimal) as number) : base.usdRubRate,
    maxDurationSec: row['maxDurationSec'] != null ? (row['maxDurationSec'] as number) : base.maxDurationSec,
    maxBytes: row['maxBytes'] != null ? (row['maxBytes'] as number) : base.maxBytes,
    source: 'db',
  }
}

// Resolve the active config for a use-case. NEVER throws — a DB error falls back to env so AI
// keeps working (emergency rollback by design).
export async function getAiProviderConfig(useCase: AiUseCase, deps: { prisma?: Db } = {}): Promise<ResolvedProviderConfig> {
  const db = deps.prisma ?? sharedPrisma
  try {
    const row = await db.aiProviderConfig.findUnique({ where: { useCase } })
    return mergeConfig(useCase, row as Record<string, unknown> | null)
  } catch (err) {
    logger.error('[ai-provider-config] resolve failed, falling back to env', (err as Error).message)
    return envDefaultConfig(useCase)
  }
}

export interface ProviderConfigView extends ResolvedProviderConfig {
  keyStatus: 'configured' | 'missing' | 'n/a'
  capabilitySupported: boolean
  lastSuccessAt: string | null
  lastErrorAt: string | null
  lastErrorClass: string | null
}

// Admin list — resolved config + key STATUS + capability + diagnostics. No secrets.
export async function listProviderConfigs(deps: { prisma?: Db } = {}): Promise<ProviderConfigView[]> {
  const db = deps.prisma ?? sharedPrisma
  let rows: Record<string, unknown>[] = []
  try {
    rows = (await db.aiProviderConfig.findMany()) as unknown as Record<string, unknown>[]
  } catch (err) {
    logger.error('[ai-provider-config] list failed', (err as Error).message)
  }
  const byUseCase = new Map(rows.map((r) => [r['useCase'] as string, r]))
  return AI_USE_CASES.map((useCase) => {
    const row = byUseCase.get(useCase) ?? null
    const resolved = mergeConfig(useCase, row)
    return {
      ...resolved,
      keyStatus: providerKeyStatus(resolved.provider),
      capabilitySupported: providerSupportsUseCase(resolved.provider, useCase),
      lastSuccessAt: row && row['lastSuccessAt'] ? new Date(row['lastSuccessAt'] as string).toISOString() : null,
      lastErrorAt: row && row['lastErrorAt'] ? new Date(row['lastErrorAt'] as string).toISOString() : null,
      lastErrorClass: (row?.['lastErrorClass'] as string) ?? null,
    }
  })
}

export interface ProviderConfigPatch {
  provider?: string
  model?: string | null
  enabled?: boolean
  fallbackProvider?: string | null
  pricePerMinuteUsd?: number | null
  priceInputPer1MUsd?: number | null
  priceOutputPer1MUsd?: number | null
  usdRubRate?: number | null
  maxDurationSec?: number | null
  maxBytes?: number | null
}

// Upsert by useCase. Stores SELECTION only (never a key). Returns the new resolved config.
export async function updateProviderConfig(
  useCase: AiUseCase,
  patch: ProviderConfigPatch,
  actorUserId: string | null,
  deps: { prisma?: Db } = {},
): Promise<ResolvedProviderConfig> {
  const db = deps.prisma ?? sharedPrisma
  const data: Record<string, unknown> = { updatedByUserId: actorUserId }
  const setIf = (k: keyof ProviderConfigPatch) => { if (patch[k] !== undefined) data[k] = patch[k] }
  ;(['provider', 'model', 'enabled', 'fallbackProvider', 'pricePerMinuteUsd', 'priceInputPer1MUsd', 'priceOutputPer1MUsd', 'usdRubRate', 'maxDurationSec', 'maxBytes'] as (keyof ProviderConfigPatch)[]).forEach(setIf)

  const base = envDefaultConfig(useCase)
  const row = await db.aiProviderConfig.upsert({
    where: { useCase },
    create: { useCase, provider: (patch.provider ?? base.provider) as string, ...data },
    update: data,
  })
  return mergeConfig(useCase, row as unknown as Record<string, unknown>)
}

// ── MODEL-ROUTER-2 — live text routing ───────────────────────────────────────
// Text transport is only IMPLEMENTED for anthropic/eu_gateway today. openai keeps its
// text_generation capability (for the future), but selecting it for text routing returns
// provider_unsupported with clear diagnostics rather than faking a call.
const IMPLEMENTED_TEXT_PROVIDERS = new Set(['anthropic', 'eu_gateway'])

export type TextRouting =
  | { ok: true; provider: string; model: string; maxTokens: number; creditCost: number }
  | { ok: false; reason: 'provider_disabled' | 'provider_unsupported' | 'provider_key_missing'; provider: string }

// Resolve the live text model/provider for a use-case: admin config is the source of truth,
// env defaults are the fallback. Gates disabled / non-capable / unimplemented / key-missing
// BEFORE any provider call. NEVER throws (a DB error falls back to env via getAiProviderConfig).
export async function resolveAiModelForUseCase(
  useCase: AiUseCase,
  opts: { plan?: string; actionType?: string; prisma?: Db } = {},
): Promise<TextRouting> {
  const cfg = await getAiProviderConfig(useCase, { prisma: opts.prisma })
  if (!cfg.enabled) return { ok: false, reason: 'provider_disabled', provider: cfg.provider }
  if (!providerSupportsUseCase(cfg.provider, useCase)) return { ok: false, reason: 'provider_unsupported', provider: cfg.provider }
  if (!IMPLEMENTED_TEXT_PROVIDERS.has(cfg.provider)) return { ok: false, reason: 'provider_unsupported', provider: cfg.provider }
  if (providerKeyStatus(cfg.provider) === 'missing') return { ok: false, reason: 'provider_key_missing', provider: cfg.provider }
  // Admin model wins; env/static (resolveModel) supplies the fallback model + maxTokens + cost.
  const env = resolveModel({ actionType: opts.actionType ?? useCase, plan: opts.plan })
  return { ok: true, provider: cfg.provider, model: cfg.model ?? env.model, maxTokens: env.maxTokens, creditCost: env.creditCost }
}

// Best-effort diagnostics — never throws / blocks the AI call.
export async function recordProviderOutcome(
  useCase: AiUseCase,
  outcome: { ok: boolean; errorClass?: string },
  deps: { prisma?: Db } = {},
): Promise<void> {
  const db = deps.prisma ?? sharedPrisma
  try {
    await db.aiProviderConfig.updateMany({
      where: { useCase },
      data: outcome.ok
        ? { lastSuccessAt: new Date() }
        : { lastErrorAt: new Date(), lastErrorClass: outcome.errorClass ?? 'error' },
    })
  } catch (err) {
    logger.error('[ai-provider-config] outcome record failed', (err as Error).message)
  }
}
