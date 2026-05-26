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
