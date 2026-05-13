import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'

type ProfileRow = {
  id: string
  email: string | null
  full_name: string | null
  company_name: string | null
  avatar_url: string | null
  created_at: string
}

type DealAmountRow = {
  amount: string | number | null
}

type UserStatus = 'active' | 'blocked'
type AdminRole = 'superadmin' | 'admin' | 'support' | 'finance'

type AdminAccessRow = {
  id: string
  email: string
  role: AdminRole
  is_active: boolean
  granted_by: string | null
  created_at: string
  updated_at: string
}

export type AdminUser = {
  id: string
  email: string
  fullName: string
  companyName: string | null
  avatarUrl: string | null
  createdAt: string
  status: UserStatus
  clientsCount: number
  dealsCount: number
  propertiesCount: number
  openTasksCount: number
}

export type AdminAccess = {
  id: string
  email: string
  role: AdminRole
  isActive: boolean
  source: 'env' | 'database'
  createdAt: string
}

function parseAdminEmails() {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
}

function isMissingAdminAccessTable(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const maybeError = error as { code?: string; message?: string }
  return maybeError.code === 'PGRST205' || maybeError.message?.includes("admin_access")
}

async function countTable(table: string, userId?: string, statuses?: string[]) {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  let query = supabaseAdmin.from(table).select('id', { count: 'exact', head: true })
  if (userId) query = query.eq('user_id', userId)
  if (statuses?.length) query = query.in('status', statuses)

  const { count, error } = await query
  if (error) throw error
  return count ?? 0
}

async function getClosedRevenue() {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('amount')
    .eq('status', 'closed')

  if (error) throw error
  return (data as DealAmountRow[]).reduce((sum, row) => sum + Number(row.amount ?? 0), 0)
}

async function getAuthEmail(userId: string) {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId)
  if (error || !data.user?.email) return null
  return data.user.email.toLowerCase()
}

export async function checkAdminAccess(userId: string, userEmail?: string) {
  const email = userEmail?.toLowerCase() || await getAuthEmail(userId)
  if (!email) return false

  if (parseAdminEmails().includes(email)) return true

  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  const { data, error } = await supabaseAdmin
    .from('admin_access')
    .select('id')
    .eq('email', email)
    .eq('is_active', true)
    .maybeSingle()

  if (isMissingAdminAccessTable(error)) return false
  if (error) throw error
  return Boolean(data)
}

async function mapAdminUser(profile: ProfileRow): Promise<AdminUser> {
  const [clientsCount, dealsCount, propertiesCount, openTasksCount] = await Promise.all([
    countTable('clients', profile.id),
    countTable('deals', profile.id),
    countTable('properties', profile.id),
    countTable('tasks', profile.id, ['open', 'in_progress']),
  ])

  return {
    id: profile.id,
    email: profile.email ?? 'email не указан',
    fullName: profile.full_name ?? profile.email?.split('@')[0] ?? 'Пользователь',
    companyName: profile.company_name,
    avatarUrl: profile.avatar_url,
    createdAt: profile.created_at,
    status: 'active',
    clientsCount,
    dealsCount,
    propertiesCount,
    openTasksCount,
  }
}

export async function getAdminOverview() {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  const [
    usersCount,
    clientsCount,
    dealsCount,
    propertiesCount,
    openTasksCount,
    closedRevenue,
  ] = await Promise.all([
    countTable('profiles'),
    countTable('clients'),
    countTable('deals'),
    countTable('properties'),
    countTable('tasks', undefined, ['open', 'in_progress']),
    getClosedRevenue(),
  ])

  const { data: profiles, error } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name, company_name, avatar_url, created_at')
    .order('created_at', { ascending: false })
    .limit(12)

  if (error) throw error

  const users = await Promise.all((profiles as ProfileRow[]).map(mapAdminUser))
  const tenants = buildTenants(users)

  return {
    summary: {
      usersCount,
      clientsCount,
      dealsCount,
      propertiesCount,
      openTasksCount,
      closedRevenue,
    },
    users,
    tenants,
    access: await listAdminAccess(),
    generatedAt: new Date().toISOString(),
  }
}

function buildTenants(users: AdminUser[]) {
  const grouped = new Map<string, AdminUser[]>()

  for (const user of users) {
    const key = user.companyName?.trim() || user.email.split('@')[1] || user.email
    grouped.set(key, [...(grouped.get(key) || []), user])
  }

  return Array.from(grouped.entries()).map(([name, members]) => ({
    id: name,
    name,
    ownerEmail: members[0]?.email || '',
    agentsCount: members.length,
    clientsCount: members.reduce((sum, user) => sum + user.clientsCount, 0),
    propertiesCount: members.reduce((sum, user) => sum + user.propertiesCount, 0),
    dealsCount: members.reduce((sum, user) => sum + user.dealsCount, 0),
    plan: members.length > 3 ? 'Enterprise' : members.length > 1 ? 'Pro' : 'Starter',
    status: 'active' as const,
    createdAt: members[0]?.createdAt || new Date().toISOString(),
  }))
}

export async function listAdminAccess(): Promise<AdminAccess[]> {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  const envAccess: AdminAccess[] = parseAdminEmails().map((email) => ({
    id: `env:${email}`,
    email,
    role: 'superadmin',
    isActive: true,
    source: 'env',
    createdAt: new Date(0).toISOString(),
  }))

  const { data, error } = await supabaseAdmin
    .from('admin_access')
    .select('*')
    .order('created_at', { ascending: false })

  if (isMissingAdminAccessTable(error)) return envAccess
  if (error) throw error

  const dbAccess = (data as AdminAccessRow[]).map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role,
    isActive: row.is_active,
    source: 'database' as const,
    createdAt: row.created_at,
  }))

  return [...envAccess, ...dbAccess]
}

export async function grantAdminAccess(email: string, role: AdminRole, grantedBy: string) {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail || !normalizedEmail.includes('@')) throw new Error('EMAIL_INVALID')

  const { data, error } = await supabaseAdmin
    .from('admin_access')
    .upsert({
      email: normalizedEmail,
      role,
      is_active: true,
      granted_by: grantedBy,
    }, { onConflict: 'email' })
    .select('*')
    .single()

  if (error || !data) throw error || new Error('GRANT_FAILED')

  const row = data as AdminAccessRow
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    isActive: row.is_active,
    source: 'database' as const,
    createdAt: row.created_at,
  }
}

export async function revokeAdminAccess(id: string) {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')

  if (id.startsWith('env:')) throw new Error('ENV_ACCESS_READONLY')

  const { error } = await supabaseAdmin
    .from('admin_access')
    .update({ is_active: false })
    .eq('id', id)

  if (error) throw error
}
