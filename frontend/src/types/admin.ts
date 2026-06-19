export type AdminUser = {
  id: string
  email: string
  fullName: string
  companyName: string | null
  avatarUrl: string | null
  createdAt: string
  status: 'active' | 'blocked'
  clientsCount: number
  dealsCount: number
  propertiesCount: number
  openTasksCount: number
}

export type AdminTenant = {
  id: string
  name: string
  ownerEmail: string
  agentsCount: number
  clientsCount: number
  propertiesCount: number
  dealsCount: number
  plan: string
  status: 'active'
  createdAt: string
}

export type AdminAccess = {
  id: string
  email: string
  role: 'superadmin' | 'admin' | 'support' | 'finance'
  isActive: boolean
  source: 'env' | 'database'
  createdAt: string
}

export type AdminOverview = {
  summary: {
    usersCount: number
    clientsCount: number
    dealsCount: number
    propertiesCount: number
    openTasksCount: number
    closedRevenue: number
  }
  users: AdminUser[]
  tenants: AdminTenant[]
  access: AdminAccess[]
  generatedAt: string
}

// ── Billing types (ADMIN-PLAN-1b) ─────────────────────────────────────────────

export type AdminPlan = 'free' | 'trial' | 'pro' | 'business'

export type AdminPaginatedResponse<T> = {
  items: T[]
  total: number
  page: number
  limit: number
  totalPages: number
  // Optional, present on the Telegram-logs response (TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1):
  // false → the user has no linked Telegram chat (distinct from "no records").
  telegramLinked?: boolean
}

export type AdminUserWithBilling = {
  id: string
  email: string
  fullName: string
  companyName: string | null
  createdAt: string
  plan: string | null
  monthlyCreditsLimit: number | null
  monthlyCreditsUsed: number | null
  purchasedCreditsBalance: number | null
  isAiBlocked: boolean | null
}

export type AdminUserBilling = {
  plan: string
  monthlyCreditsLimit: number
  monthlyCreditsUsed: number
  monthlyCreditsRemaining: number
  purchasedCreditsBalance: number
  totalAvailable: number
  periodStart: string
  periodEnd: string
  isAiBlocked: boolean
}

export type AdminUserBillingResponse = {
  user: {
    id: string
    email: string
    fullName: string
    companyName: string | null
    createdAt: string
  }
  billing: AdminUserBilling | null
}

export type AdminLedgerRow = {
  id: string
  type: string
  actionType: string | null
  creditsDelta: number
  creditsBalanceAfter: number | null
  provider: string | null
  model: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
}

export type AdminAuditRow = {
  id: string
  eventType: string
  category: string
  actorUserId: string | null
  targetUserId: string | null
  severity: string
  metadata: Record<string, unknown>
  createdAt: string
}

// ── Telegram inbox logs (TELEGRAM-INBOX-EVENT-LOG-1) ──────────────────────────

export type AdminTelegramLogRow = {
  id: string
  createdAt: string
  userId: string | null
  chatId: string
  eventType: string
  textPreview: string | null
  handler: string | null
  routeResult: string | null
  draftId: string | null
  crmEntityType: string | null
  crmEntityId: string | null
  errorCode: string | null
  errorMessage: string | null
}

// ── AI Finance (ADMIN-AI-FINANCE-1) ───────────────────────────────────────────

export type AiFinanceSummary = {
  totalRequests: number
  successCount: number
  fallbackCount: number
  errorCount: number
  totalInputTokens: number
  totalOutputTokens: number
  totalProviderCostUsd: number
  totalProviderCostRub: number
  totalCoinsCharged: number
  avgCostRubPerSuccess: number
  avgDurationMs: number
  estimatedRevenueRubFromCoins: number
  grossMarginRub: number
  grossMarginPercent: number
  coinSellPriceRub: number
}

export type AiFinanceUsageRow = {
  id: string
  createdAt: string
  userId: string
  userEmail: string | null
  userName: string | null
  userCompany: string | null
  actionType: string | null
  relatedEntityType: string | null
  actionLabel: string
  provider: string | null
  model: string | null
  inputTokens: number | null
  outputTokens: number | null
  cachedInputTokens: number | null
  providerCostUsd: number | null
  providerCostRub: number | null
  durationMs: number | null
  callStatus: string | null
  creditsDelta: number
  creditsBalanceAfter: number | null
}

export type AiFinanceFilters = {
  from?: string
  to?: string
  userId?: string
  model?: string
  status?: string
}

// ── AI Providers (ADMIN-AI-PROVIDER-CONTROL-1) — selection/diagnostics only; never keys ──

export type AdminAiProviderConfig = {
  useCase: string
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
  keyStatus: 'configured' | 'missing' | 'n/a'
  capabilitySupported: boolean
  lastSuccessAt: string | null
  lastErrorAt: string | null
  lastErrorClass: string | null
}

export type AdminAiProvidersResponse = {
  providers: AdminAiProviderConfig[]
  providerOptions: string[]
  useCases: string[]
  capabilities: Record<string, string[]>
}

export type AdminAiProviderPatch = Partial<{
  provider: string
  model: string | null
  enabled: boolean
  fallbackProvider: string | null
  pricePerMinuteUsd: number | null
  usdRubRate: number | null
  maxDurationSec: number | null
  maxBytes: number | null
}>
