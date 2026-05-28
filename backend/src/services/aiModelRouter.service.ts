import { getActionCreditCost } from './ai-credits.service'

// ─────────────────────────────────────────────────────────────────────────────
// Static model routing — MODEL-ROUTER-1
//
// Config source priority (highest → lowest):
//   1. Action+plan-specific env var  (e.g. CLAUDE_BUSINESS_PARSING_MODEL)
//   2. Generic parsing env var        (CLAUDE_PARSING_MODEL)
//   3. Hardcoded safe default         ('claude-sonnet-4-6')
//
// MODEL-ROUTER-2 will replace this with DB-backed per-action/per-plan config
// that the admin can change without a deploy.
// ─────────────────────────────────────────────────────────────────────────────

const SAFE_DEFAULT_MODEL = 'claude-sonnet-4-6'
const DEFAULT_MAX_TOKENS = 300

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ResolveModelInput {
  actionType: string
  plan?: string
  userId?: string
  source?: string
}

export interface AiModelResolution {
  provider: 'anthropic'
  model: string
  actionType: string
  /** Where the model selection came from — useful for logging and future override logic. */
  configSource: 'env' | 'static_default' | 'fallback'
  maxTokens: number
  creditCost: number
  reason: string
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export function resolveModel(input: ResolveModelInput): AiModelResolution {
  const { actionType, plan } = input
  const creditCost = getActionCreditCost(actionType)

  if (actionType === 'lead_parsing') {
    return resolveLeadParsing(plan, creditCost)
  }

  // Unknown or future action type — never block the caller, use safe default.
  return resolveDefault(actionType, creditCost, `unknown actionType '${actionType}'`)
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-action resolvers
// ─────────────────────────────────────────────────────────────────────────────

function resolveLeadParsing(plan: string | undefined, creditCost: number): AiModelResolution {
  const baseEnvModel = process.env.CLAUDE_PARSING_MODEL
  const businessEnvModel = process.env.CLAUDE_BUSINESS_PARSING_MODEL

  // Business plan can optionally use a dedicated higher-quality model.
  // TODO MODEL-ROUTER-2: read per-plan model from DB config table instead.
  if (plan === 'business' && businessEnvModel) {
    return {
      provider: 'anthropic',
      model: businessEnvModel,
      actionType: 'lead_parsing',
      configSource: 'env',
      maxTokens: DEFAULT_MAX_TOKENS,
      creditCost,
      reason: 'business plan — CLAUDE_BUSINESS_PARSING_MODEL env',
    }
  }

  if (baseEnvModel) {
    return {
      provider: 'anthropic',
      model: baseEnvModel,
      actionType: 'lead_parsing',
      configSource: 'static_default',
      maxTokens: DEFAULT_MAX_TOKENS,
      creditCost,
      reason: `${plan ?? 'default'} plan — CLAUDE_PARSING_MODEL env`,
    }
  }

  return {
    provider: 'anthropic',
    model: SAFE_DEFAULT_MODEL,
    actionType: 'lead_parsing',
    configSource: 'fallback',
    maxTokens: DEFAULT_MAX_TOKENS,
    creditCost,
    reason: `${plan ?? 'default'} plan — hardcoded safe default`,
  }
}

function resolveDefault(actionType: string, creditCost: number, reason: string): AiModelResolution {
  const baseEnvModel = process.env.CLAUDE_PARSING_MODEL
  return {
    provider: 'anthropic',
    model: baseEnvModel ?? SAFE_DEFAULT_MODEL,
    actionType,
    configSource: baseEnvModel ? 'static_default' : 'fallback',
    maxTokens: DEFAULT_MAX_TOKENS,
    creditCost,
    reason,
  }
}
