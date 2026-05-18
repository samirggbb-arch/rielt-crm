import crypto from 'crypto'
import prisma from '../utils/prisma'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'

type NotificationPrefs = {
  emailNewDeal: boolean
  emailDealComment: boolean
  emailWeeklyDigest: boolean
  pushShowings: boolean
  pushHotClient: boolean
  smsLogin: boolean
  telegramLogin: boolean
}

type AppModules = {
  dashboard: boolean
  deals: boolean
  clients: boolean
  properties: boolean
  calendar: boolean
  tasks: boolean
  reports: boolean
  integrations: boolean
}

type ProfileRow = {
  id: string
  full_name: string
  email: string
  company_name: string | null
  phone: string | null
  avatar_url: string | null
  currency: string
  created_at: string
  updated_at: string
}

type ApiKeyRow = {
  id: string
  name?: string | null
  last_four: string
  created_at: string
  revoked_at: string | null
}

type TeamMemberRow = {
  id: string
  user_id: string
  full_name: string
  email: string
  role: 'owner' | 'admin' | 'agent'
  avatar_url: string | null
  created_at: string
}

const DEFAULT_PREFS: NotificationPrefs = {
  emailNewDeal: true,
  emailDealComment: true,
  emailWeeklyDigest: false,
  pushShowings: true,
  pushHotClient: true,
  smsLogin: true,
  telegramLogin: false,
}

const DEFAULT_MODULES: AppModules = {
  dashboard: true,
  deals: true,
  clients: true,
  properties: true,
  calendar: true,
  tasks: true,
  reports: true,
  integrations: true,
}

function settingsDefaults() {
  return {
    notification_prefs: DEFAULT_PREFS,
    app_modules: DEFAULT_MODULES,
    plan: {
      name: 'Pro',
      price_monthly: 9900,
      currency: 'RUB',
      active_until: '2025-06-10',
      card_last_four: '4832',
      limits: { agents: 3, clients: 2000, properties: 100, storageGb: 5 },
      storage_used_gb: 1.9,
    },
  }
}

function mapProfile(row: ProfileRow, metadata: Record<string, unknown> = {}) {
  const [firstName = '', ...rest] = row.full_name.trim().split(/\s+/)
  return {
    id: row.id,
    fullName: row.full_name,
    firstName,
    lastName: rest.join(' '),
    email: row.email,
    phone: row.phone ?? '',
    position: typeof metadata['position'] === 'string' ? metadata['position'] : 'Старший риэлтор',
    companyName: row.company_name ?? '',
    city: typeof metadata['city'] === 'string' ? metadata['city'] : 'Москва',
    avatarUrl: row.avatar_url ?? '',
    currency: row.currency,
  }
}

function mapApiKey(row: ApiKeyRow) {
  return {
    id: row.id,
    name: row.name || 'Production',
    maskedKey: `rlt_live_${'•'.repeat(10)}${row.last_four}`,
    lastFour: row.last_four,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  }
}

function mapTeamMember(row: TeamMemberRow) {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    avatarUrl: row.avatar_url ?? '',
    isCurrentUser: false,
  }
}

function normalizeModules(value: unknown): AppModules {
  const raw = typeof value === 'object' && value !== null ? value as Partial<AppModules> : {}
  return { ...DEFAULT_MODULES, ...raw }
}

async function getCounts(userId: string) {
  const sb = getSupabaseAdmin()
  const fallback = { clients: 0, properties: 0, agents: 1 }
  if (!isSupabaseConfigured() || !sb) return fallback

  try {
    const [clients, properties, agents] = await Promise.all([
      sb.from('clients').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      sb.from('properties').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      sb.from('team_members').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    ])

    return {
      clients: clients.count ?? 0,
      properties: properties.count ?? 0,
      agents: Math.max(agents.count ?? 0, 1),
    }
  } catch {
    return fallback
  }
}

export async function getSettings(userId: string) {
  const sb = getSupabaseAdmin()

  if (isSupabaseConfigured() && sb) {
    const { data: profile, error } = await sb.from('profiles').select('*').eq('id', userId).single()
    if (error || !profile) throw error || new Error('PROFILE_NOT_FOUND')

    const defaults = settingsDefaults()
    const [settingsResult, keysResult, membersResult, counts, authUserResult] = await Promise.all([
      sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
      sb.from('api_keys').select('id,name,last_four,created_at,revoked_at').eq('user_id', userId).is('revoked_at', null).order('created_at', { ascending: false }),
      sb.from('team_members').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
      getCounts(userId),
      sb.auth.admin.getUserById(userId),
    ])
    const metadata = authUserResult.data.user?.user_metadata ?? {}

    const settings = settingsResult.data ?? defaults
    const owner = {
      id: userId,
      userId,
      fullName: profile.full_name,
      email: profile.email,
      role: 'owner' as const,
      avatarUrl: profile.avatar_url ?? '',
      isCurrentUser: true,
    }
    const members = membersResult.data?.length
      ? (membersResult.data as TeamMemberRow[]).map(mapTeamMember).map((member) => ({
          ...member,
          isCurrentUser: member.userId === userId && member.role === 'owner',
        }))
      : [owner]

    return {
      profile: mapProfile(profile as ProfileRow, metadata),
      notifications: { ...DEFAULT_PREFS, ...(settings.notification_prefs as Partial<NotificationPrefs> | null) },
      modules: normalizeModules(settings.app_modules),
      plan: settings.plan ?? defaults.plan,
      usage: counts,
      team: members.some((member) => member.isCurrentUser) ? members : [owner, ...members],
      apiKeys: (keysResult.data ?? []).map((row) => mapApiKey(row as ApiKeyRow)),
    }
  }

  const [user, settingsData, keys, clientsCount, propertiesCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.apiKey.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.client.count({ where: { userId } }),
    prisma.property.count({ where: { userId } }),
  ])
  if (!user) throw new Error('PROFILE_NOT_FOUND')

  return {
    profile: {
      id: user.id,
      fullName: user.fullName,
      firstName: user.fullName.split(/\s+/)[0] ?? '',
      lastName: user.fullName.split(/\s+/).slice(1).join(' '),
      email: user.email,
      phone: '',
      position: 'Риэлтор',
      companyName: user.companyName ?? '',
      city: 'Москва',
      avatarUrl: user.avatarUrl ?? '',
      currency: 'RUB',
    },
    notifications: { ...DEFAULT_PREFS, ...(settingsData?.notifications as Partial<NotificationPrefs> | null) },
    modules: normalizeModules(settingsData?.modules),
    plan: settingsDefaults().plan,
    usage: { clients: clientsCount, properties: propertiesCount, agents: 1 },
    team: [{ id: user.id, userId: user.id, fullName: user.fullName, email: user.email, role: 'owner', avatarUrl: user.avatarUrl ?? '', isCurrentUser: true }],
    apiKeys: keys.map((k) => ({
      id: k.id,
      name: k.name,
      maskedKey: `rlt_live_${'•'.repeat(10)}${k.key.slice(-4)}`,
      lastFour: k.key.slice(-4),
      createdAt: k.createdAt.toISOString(),
      revokedAt: null,
    })),
  }
}

export async function updateProfile(userId: string, data: {
  firstName: string
  lastName?: string
  phone?: string
  position?: string
  companyName?: string
  city?: string
  avatarUrl?: string
}) {
  const fullName = [data.firstName, data.lastName].filter(Boolean).join(' ').trim()
  if (fullName.length < 2) throw new Error('FULL_NAME_INVALID')

  const sb = getSupabaseAdmin()
  if (isSupabaseConfigured() && sb) {
    const { data: profile, error } = await sb
      .from('profiles')
      .update({
        full_name: fullName,
        phone: data.phone ?? null,
        company_name: data.companyName ?? null,
        avatar_url: data.avatarUrl ?? null,
      })
      .eq('id', userId)
      .select('*')
      .single()
    if (error || !profile) throw error || new Error('UPDATE_FAILED')

    await sb.auth.admin.updateUserById(userId, {
      user_metadata: {
        full_name: fullName,
        company_name: data.companyName ?? '',
        phone: data.phone ?? '',
        position: data.position ?? '',
        city: data.city ?? '',
        avatar_url: data.avatarUrl ?? '',
      },
    })

    await sb
      .from('team_members')
      .update({ full_name: fullName, email: profile.email, avatar_url: data.avatarUrl ?? null })
      .eq('user_id', userId)
      .eq('role', 'owner')

    return mapProfile(profile as ProfileRow, {
      position: data.position ?? '',
      city: data.city ?? '',
    })
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      fullName,
      companyName: data.companyName,
      ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl || null } : {}),
    },
  })
  return {
    id: user.id,
    fullName: user.fullName,
    firstName: data.firstName,
    lastName: data.lastName ?? '',
    email: user.email,
    phone: data.phone ?? '',
    position: data.position ?? '',
    companyName: user.companyName ?? '',
    city: data.city ?? '',
    avatarUrl: user.avatarUrl ?? '',
    currency: 'RUB',
  }
}

export async function updateNotifications(userId: string, prefs: NotificationPrefs) {
  const sb = getSupabaseAdmin()
  if (isSupabaseConfigured() && sb) {
    const { error } = await sb
      .from('user_settings')
      .upsert({ user_id: userId, notification_prefs: prefs }, { onConflict: 'user_id' })
    if (error) throw error
    return prefs
  }

  await prisma.userSettings.upsert({
    where: { userId },
    create: { userId, notifications: prefs as object },
    update: { notifications: prefs as object },
  })
  return prefs
}

export async function updateModules(userId: string, modules: Partial<AppModules>) {
  const sb = getSupabaseAdmin()
  const next = normalizeModules(modules)
  if (isSupabaseConfigured() && sb) {
    const { error } = await sb
      .from('user_settings')
      .upsert({ user_id: userId, app_modules: next }, { onConflict: 'user_id' })
    if (error) throw error
    return next
  }

  await prisma.userSettings.upsert({
    where: { userId },
    create: { userId, modules: next as object },
    update: { modules: next as object },
  })
  return next
}

export async function updateTeamMember(userId: string, memberId: string, role: 'admin' | 'agent') {
  const sb = getSupabaseAdmin()
  if (isSupabaseConfigured() && sb) {
    const { data, error } = await sb
      .from('team_members')
      .update({ role })
      .eq('id', memberId)
      .eq('user_id', userId)
      .neq('role', 'owner')
      .select('*')
      .single()
    if (error || !data) throw error || new Error('NOT_FOUND')
    return mapTeamMember(data as TeamMemberRow)
  }

  const member = await prisma.teamMember.findFirst({ where: { id: memberId, ownerId: userId } })
  if (!member) throw new Error('NOT_FOUND')
  const updated = await prisma.teamMember.update({ where: { id: memberId }, data: { role } })
  return { id: updated.id, userId: updated.ownerId, fullName: updated.email, email: updated.email, role: updated.role, avatarUrl: '', isCurrentUser: false }
}

export async function deleteTeamMember(userId: string, memberId: string) {
  const sb = getSupabaseAdmin()
  if (isSupabaseConfigured() && sb) {
    const { error } = await sb.from('team_members').delete().eq('id', memberId).eq('user_id', userId).neq('role', 'owner')
    if (error) throw error
    return
  }

  await prisma.teamMember.deleteMany({ where: { id: memberId, ownerId: userId } })
}

export async function createApiKey(userId: string, name: string) {
  const sb = getSupabaseAdmin()
  if (isSupabaseConfigured() && sb) {
    const token = `rlt_live_${crypto.randomBytes(18).toString('hex')}`
    const hash = crypto.createHash('sha256').update(token).digest('hex')
    const { data, error } = await sb
      .from('api_keys')
      .insert({ user_id: userId, name: name || 'Production', key_hash: hash, last_four: token.slice(-4) })
      .select('id,name,last_four,created_at,revoked_at')
      .single()
    if (error || !data) throw error || new Error('CREATE_FAILED')
    return { ...mapApiKey(data as ApiKeyRow), token }
  }

  const token = `rlt_live_${crypto.randomBytes(18).toString('hex')}`
  const apiKey = await prisma.apiKey.create({
    data: { userId, name: name || 'Production', key: token },
  })
  return {
    id: apiKey.id,
    name: apiKey.name,
    maskedKey: `rlt_live_${'•'.repeat(10)}${token.slice(-4)}`,
    lastFour: token.slice(-4),
    createdAt: apiKey.createdAt.toISOString(),
    revokedAt: null,
    token,
  }
}

export async function revokeApiKey(userId: string, id: string) {
  const sb = getSupabaseAdmin()
  if (isSupabaseConfigured() && sb) {
    const { error } = await sb
      .from('api_keys')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
    if (error) throw error
    return
  }

  await prisma.apiKey.deleteMany({ where: { id, userId } })
}
