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
  logger.info('[ADMIN CHECK]', { userId, userEmail: user?.email, userEmailLower, adminEmails, isAdmin })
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
