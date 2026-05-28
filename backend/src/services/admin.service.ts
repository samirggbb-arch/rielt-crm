import prisma from '../utils/prisma'
import { logger } from '../utils/logger'

export type AdminAccess = {
  id: string
  email: string
  role: 'superadmin' | 'admin' | 'support' | 'finance'
  isActive: boolean
  source: 'env' | 'database'
  createdAt: string
}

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

function parseAdminEmails() {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

export async function checkAdminAccess(userId: string, _userEmail?: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
  const adminEmails = parseAdminEmails() // already .trim().toLowerCase()
  const userEmailLower = (user?.email ?? '').toLowerCase()
  const isAdmin = Boolean(userEmailLower) && adminEmails.includes(userEmailLower)
  logger.debug('[ADMIN CHECK]', { userId, isAdmin })
  return isAdmin
}

export async function getAdminOverview() {
  const [totalUsers, totalDeals, totalClients, totalProperties, recentUsers] = await Promise.all([
    prisma.user.count(),
    prisma.deal.count(),
    prisma.client.count(),
    prisma.property.count(),
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { id: true, email: true, fullName: true, companyName: true, createdAt: true },
    }),
  ])

  const userIds = recentUsers.map((u) => u.id)
  const [dealCounts, clientCounts, propertyCounts] = await Promise.all([
    prisma.deal.groupBy({ by: ['userId'], where: { userId: { in: userIds } }, _count: { id: true } }),
    prisma.client.groupBy({ by: ['userId'], where: { userId: { in: userIds } }, _count: { id: true } }),
    prisma.property.groupBy({ by: ['userId'], where: { userId: { in: userIds } }, _count: { id: true } }),
  ])

  const dealsMap = Object.fromEntries(dealCounts.map((r) => [r.userId, r._count.id]))
  const clientsMap = Object.fromEntries(clientCounts.map((r) => [r.userId, r._count.id]))
  const propsMap = Object.fromEntries(propertyCounts.map((r) => [r.userId, r._count.id]))

  const users: AdminUser[] = recentUsers.map((u) => ({
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    companyName: u.companyName ?? null,
    avatarUrl: null,
    createdAt: u.createdAt.toISOString(),
    status: 'active',
    clientsCount: clientsMap[u.id] ?? 0,
    dealsCount: dealsMap[u.id] ?? 0,
    propertiesCount: propsMap[u.id] ?? 0,
    openTasksCount: 0,
  }))

  const grouped = new Map<string, AdminUser[]>()
  for (const user of users) {
    const key = user.companyName?.trim() || user.email.split('@')[1] || user.email
    grouped.set(key, [...(grouped.get(key) ?? []), user])
  }
  const tenants = Array.from(grouped.entries()).map(([name, members]) => ({
    id: name,
    name,
    ownerEmail: members[0]?.email ?? '',
    agentsCount: members.length,
    clientsCount: members.reduce((s, u) => s + u.clientsCount, 0),
    propertiesCount: members.reduce((s, u) => s + u.propertiesCount, 0),
    dealsCount: members.reduce((s, u) => s + u.dealsCount, 0),
    plan: members.length > 3 ? 'Enterprise' : members.length > 1 ? 'Pro' : 'Starter',
    status: 'active' as const,
    createdAt: members[0]?.createdAt ?? new Date().toISOString(),
  }))

  const envAccess: AdminAccess[] = parseAdminEmails().map((email) => ({
    id: `env:${email}`,
    email,
    role: 'superadmin' as const,
    isActive: true,
    source: 'env' as const,
    createdAt: new Date(0).toISOString(),
  }))

  return {
    summary: { usersCount: totalUsers, clientsCount: totalClients, dealsCount: totalDeals, propertiesCount: totalProperties, openTasksCount: 0, closedRevenue: 0 },
    users,
    tenants,
    access: envAccess,
    generatedAt: new Date().toISOString(),
  }
}

export async function listAdminAccess(): Promise<AdminAccess[]> {
  return parseAdminEmails().map((email) => ({
    id: `env:${email}`,
    email,
    role: 'superadmin' as const,
    isActive: true,
    source: 'env' as const,
    createdAt: new Date(0).toISOString(),
  }))
}

export async function grantAdminAccess(
  _email: string,
  _role: 'superadmin' | 'admin' | 'support' | 'finance',
  _grantedBy: string,
): Promise<AdminAccess> {
  return {
    id: `stub:${Date.now()}`,
    email: _email,
    role: _role,
    isActive: true,
    source: 'database',
    createdAt: new Date().toISOString(),
  }
}

export async function revokeAdminAccess(id: string) {
  if (id.startsWith('env:')) throw new Error('ENV_ACCESS_READONLY')
  // stub — database admin_access table not yet in Prisma schema
}

// ─────────────────────────────────────────────────────────────────────────────
// User listing with billing summary
// ─────────────────────────────────────────────────────────────────────────────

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

export async function listAdminUsers(page: number, limit: number) {
  const skip = (page - 1) * limit
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      select: { id: true, email: true, fullName: true, companyName: true, createdAt: true },
    }),
    prisma.user.count(),
  ])

  const userIds = users.map((u) => u.id)
  const accounts = await prisma.aiCreditAccount.findMany({ where: { userId: { in: userIds } } })
  const accountMap = new Map(accounts.map((a) => [a.userId, a]))

  const items: AdminUserWithBilling[] = users.map((u) => {
    const acc = accountMap.get(u.id) ?? null
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      companyName: u.companyName ?? null,
      createdAt: u.createdAt.toISOString(),
      plan: acc?.plan ?? null,
      monthlyCreditsLimit: acc?.monthlyCreditsLimit ?? null,
      monthlyCreditsUsed: acc?.monthlyCreditsUsed ?? null,
      purchasedCreditsBalance: acc?.purchasedCreditsBalance ?? null,
      isAiBlocked: acc?.isAiBlocked ?? null,
    }
  })

  return { items, total, page, limit, totalPages: Math.ceil(total / limit) }
}

export async function getUserBilling(userId: string) {
  const [user, account] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, fullName: true, companyName: true, createdAt: true },
    }),
    prisma.aiCreditAccount.findUnique({ where: { userId } }),
  ])

  if (!user) throw new Error('USER_NOT_FOUND')

  return {
    user: { ...user, createdAt: user.createdAt.toISOString() },
    billing: account
      ? {
          plan: account.plan,
          monthlyCreditsLimit: account.monthlyCreditsLimit,
          monthlyCreditsUsed: account.monthlyCreditsUsed,
          monthlyCreditsRemaining: Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed),
          purchasedCreditsBalance: account.purchasedCreditsBalance,
          totalAvailable:
            Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed) +
            account.purchasedCreditsBalance,
          periodStart: account.periodStart.toISOString(),
          periodEnd: account.periodEnd.toISOString(),
          isAiBlocked: account.isAiBlocked,
        }
      : null,
  }
}

export async function getUserLedger(userId: string, page: number, limit: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  if (!user) throw new Error('USER_NOT_FOUND')

  const skip = (page - 1) * limit
  const [rows, total] = await Promise.all([
    prisma.aiUsageLedger.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        type: true,
        actionType: true,
        creditsDelta: true,
        creditsBalanceAfter: true,
        provider: true,
        model: true,
        metadata: true,
        createdAt: true,
      },
    }),
    prisma.aiUsageLedger.count({ where: { userId } }),
  ])

  return {
    items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  }
}

export async function getUserAuditLog(userId: string, page: number, limit: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  if (!user) throw new Error('USER_NOT_FOUND')

  const skip = (page - 1) * limit
  const [rows, total] = await Promise.all([
    prisma.platformAuditLog.findMany({
      where: { OR: [{ targetUserId: userId }, { actorUserId: userId }] },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      select: {
        id: true,
        eventType: true,
        category: true,
        actorUserId: true,
        targetUserId: true,
        severity: true,
        metadata: true,
        createdAt: true,
      },
    }),
    prisma.platformAuditLog.count({
      where: { OR: [{ targetUserId: userId }, { actorUserId: userId }] },
    }),
  ])

  return {
    items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  }
}
