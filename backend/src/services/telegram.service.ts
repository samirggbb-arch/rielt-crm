import crypto from 'crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import { checkAiLimit, shouldWarnLimit } from './ai-limits.service'
import { parseLeadText, type ParsedLead } from './claude.service'
import * as clientsService from './clients.service'
import * as dealsService from './deals.service'

type RentAction = 'schedule_showing' | 'showing_liked' | 'ready_deposit' | 'to_contract' | 'move_in' | 'reject'
type TelegramRentStage = 'call'
const TELEGRAM_PHONE_RE = /^\+7\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/

interface TelegramChatInput {
  chatId: string
  username?: string | null
  firstName?: string | null
  lastName?: string | null
}

interface TelegramLeadInput {
  chatId: string
  fullName: string
  phone: string
  budget?: number | null
  area?: string | null
  moveInDate?: string | null
  residents?: string | null
  pets?: string | null
  notes?: string | null
}

interface TelegramParsedLeadInput {
  chatId: string
  rawText: string
  parsed: ParsedLead
}

interface TelegramShowingInput {
  chatId: string
  dealId: string
  scheduledAt: string
  notes?: string | null
}

function supabase() {
  const sb = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !sb) throw new Error('SUPABASE_NOT_CONFIGURED')
  return sb
}

function botUsername() {
  return process.env.TELEGRAM_BOT_USERNAME || null
}

function publicBotUrl() {
  const username = botUsername()
  return username ? `https://t.me/${username}` : null
}

function schemaMessage(error: unknown) {
  if (!error || typeof error !== 'object' || !('message' in error)) return ''
  return String((error as { message?: unknown }).message ?? '')
}

function isMissingSchemaFeature(error: unknown) {
  const message = schemaMessage(error).toLowerCase()
  return (
    message.includes('schema cache') ||
    message.includes('could not find the') ||
    message.includes('does not exist')
  )
}

type LegacyTelegramPrefs = Record<string, unknown> & {
  telegramLinkToken?: { token?: string; expiresAt?: string; usedAt?: string | null }
  telegramConnection?: {
    chatId?: string
    username?: string | null
    firstName?: string | null
    lastName?: string | null
    isActive?: boolean
    linkedAt?: string
  }
}

function asLegacyPrefs(value: unknown): LegacyTelegramPrefs {
  return value && typeof value === 'object' ? value as LegacyTelegramPrefs : {}
}

async function getLegacySettings(userId: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('user_settings')
    .select('user_id, notification_prefs')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw error
  return {
    userId,
    prefs: asLegacyPrefs((data as { notification_prefs?: unknown } | null)?.notification_prefs),
  }
}

async function saveLegacySettings(userId: string, prefs: LegacyTelegramPrefs) {
  const sb = supabase()
  const { error } = await sb
    .from('user_settings')
    .upsert({ user_id: userId, notification_prefs: prefs, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })

  if (error) throw error
}

async function findLegacySettingsByToken(token: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('user_settings')
    .select('user_id, notification_prefs')
    .eq('notification_prefs->telegramLinkToken->>token', token)
    .limit(1)

  if (error) throw error
  const row = (data?.[0] ?? null) as { user_id: string; notification_prefs?: unknown } | null
  return row ? { userId: row.user_id, prefs: asLegacyPrefs(row.notification_prefs) } : null
}

async function findLegacySettingsByChatId(chatId: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('user_settings')
    .select('user_id, notification_prefs')
    .eq('notification_prefs->telegramConnection->>chatId', chatId)
    .limit(1)

  if (error) throw error
  const row = (data?.[0] ?? null) as { user_id: string; notification_prefs?: unknown } | null
  return row ? { userId: row.user_id, prefs: asLegacyPrefs(row.notification_prefs) } : null
}

function todayRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start: start.toISOString(), end: end.toISOString(), date: start.toISOString().slice(0, 10) }
}

function daysSince(value: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000))
}

function formatPhoneFallback(chatId: string) {
  const digits = chatId.replace(/\D/g, '').slice(-7).padStart(7, '0')
  return `+7 (000) ${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5, 7)}`
}

function normalizeTelegramPhone(phone: string) {
  const normalized = phone.trim()
  if (!TELEGRAM_PHONE_RE.test(normalized)) throw new Error('PHONE_INVALID')
  return normalized
}

async function activeChatIdsByUser(userIds: string[]) {
  if (!userIds.length) return new Map<string, string>()
  const sb = supabase()
  const { data, error } = await sb
    .from('telegram_connections')
    .select('user_id, chat_id')
    .in('user_id', Array.from(new Set(userIds)))
    .eq('is_active', true)

  if (error && isMissingSchemaFeature(error)) {
    const { data: settings, error: settingsError } = await sb
      .from('user_settings')
      .select('user_id, notification_prefs')
      .in('user_id', Array.from(new Set(userIds)))

    if (settingsError) throw settingsError
    return new Map((settings ?? [])
      .map((row: { user_id: string; notification_prefs?: unknown }) => {
        const connection = asLegacyPrefs(row.notification_prefs).telegramConnection
        return connection?.isActive && connection.chatId ? [row.user_id, connection.chatId] : null
      })
      .filter(Boolean) as [string, string][])
  }
  if (error) throw error
  return new Map((data ?? []).map((row: { user_id: string; chat_id: string }) => [row.user_id, row.chat_id]))
}

async function connectionByChatId(chatId: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('telegram_connections')
    .select('*')
    .eq('chat_id', chatId)
    .eq('is_active', true)
    .maybeSingle()

  if (error && isMissingSchemaFeature(error)) {
    const legacy = await findLegacySettingsByChatId(chatId)
    const connection = legacy?.prefs.telegramConnection
    if (!legacy || !connection?.isActive || !connection.chatId) throw new Error('TELEGRAM_NOT_LINKED')
    return {
      user_id: legacy.userId,
      chat_id: connection.chatId,
      username: connection.username ?? null,
      first_name: connection.firstName ?? null,
      last_name: connection.lastName ?? null,
    }
  }
  if (error) throw error
  if (!data) throw new Error('TELEGRAM_NOT_LINKED')
  return data as { user_id: string; chat_id: string; username: string | null; first_name: string | null; last_name: string | null }
}

export async function getConnectionStatus(userId: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('telegram_connections')
    .select('chat_id, username, first_name, last_name, is_active, linked_at')
    .eq('user_id', userId)
    .maybeSingle()

  if (error && isMissingSchemaFeature(error)) {
    const legacy = await getLegacySettings(userId)
    const connection = legacy.prefs.telegramConnection
    const isActive = Boolean(connection?.isActive && connection.chatId)
    return {
      connected: isActive,
      connection: isActive
        ? {
            chatId: connection!.chatId!,
            username: connection!.username ?? null,
            firstName: connection!.firstName ?? null,
            lastName: connection!.lastName ?? null,
            linkedAt: connection!.linkedAt ?? new Date().toISOString(),
          }
        : null,
      botUsername: botUsername(),
      botUrl: publicBotUrl(),
    }
  }
  if (error) throw error

  return {
    connected: Boolean(data?.is_active),
    connection: data
      ? {
          chatId: data.chat_id,
          username: data.username,
          firstName: data.first_name,
          lastName: data.last_name,
          linkedAt: data.linked_at,
        }
      : null,
    botUsername: botUsername(),
    botUrl: publicBotUrl(),
  }
}

export async function createLinkToken(userId: string) {
  const sb = supabase()
  const token = `RIELT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()

  const deleteResult = await sb
    .from('telegram_link_tokens')
    .delete()
    .eq('user_id', userId)
    .is('used_at', null)

  if (deleteResult.error && !isMissingSchemaFeature(deleteResult.error)) throw deleteResult.error

  if (deleteResult.error && isMissingSchemaFeature(deleteResult.error)) {
    const legacy = await getLegacySettings(userId)
    await saveLegacySettings(userId, {
      ...legacy.prefs,
      telegramLinkToken: { token, expiresAt, usedAt: null },
    })

    return {
      token,
      expiresAt,
      command: `/start ${token}`,
      botUsername: botUsername(),
      botUrl: publicBotUrl(),
      legacy: true,
    }
  }

  const { data, error } = await sb
    .from('telegram_link_tokens')
    .insert({ user_id: userId, token, expires_at: expiresAt })
    .select('token, expires_at')
    .single()

  if (error || !data) throw error || new Error('TOKEN_CREATE_FAILED')

  return {
    token: data.token,
    expiresAt: data.expires_at,
    command: `/start ${data.token}`,
    botUsername: botUsername(),
    botUrl: publicBotUrl(),
  }
}

export async function revokeConnection(userId: string) {
  const sb = supabase()
  const { error } = await sb
    .from('telegram_connections')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
  if (error && isMissingSchemaFeature(error)) {
    const legacy = await getLegacySettings(userId)
    await saveLegacySettings(userId, {
      ...legacy.prefs,
      telegramConnection: legacy.prefs.telegramConnection
        ? { ...legacy.prefs.telegramConnection, isActive: false }
        : undefined,
    })
    return
  }
  if (error) throw error
}

export async function linkChatByToken(token: string, chat: TelegramChatInput) {
  const sb = supabase()
  const normalizedToken = token.trim().toUpperCase()
  const now = new Date().toISOString()

  const { data: linkToken, error: tokenError } = await sb
    .from('telegram_link_tokens')
    .select('id, user_id, expires_at, used_at')
    .eq('token', normalizedToken)
    .maybeSingle()

  if (tokenError && isMissingSchemaFeature(tokenError)) {
    const legacy = await findLegacySettingsByToken(normalizedToken)
    const linkToken = legacy?.prefs.telegramLinkToken
    if (!legacy || !linkToken || linkToken.usedAt) throw new Error('TOKEN_INVALID')
    if (!linkToken.expiresAt || new Date(linkToken.expiresAt).getTime() < Date.now()) throw new Error('TOKEN_EXPIRED')

    await saveLegacySettings(legacy.userId, {
      ...legacy.prefs,
      telegramLinkToken: { ...linkToken, usedAt: now },
      telegramConnection: {
        chatId: chat.chatId,
        username: chat.username ?? null,
        firstName: chat.firstName ?? null,
        lastName: chat.lastName ?? null,
        isActive: true,
        linkedAt: now,
      },
    })
    return { success: true }
  }
  if (tokenError) throw tokenError
  if (!linkToken || linkToken.used_at) throw new Error('TOKEN_INVALID')
  if (new Date(linkToken.expires_at).getTime() < Date.now()) throw new Error('TOKEN_EXPIRED')

  const { error: upsertError } = await sb
    .from('telegram_connections')
    .upsert({
      user_id: linkToken.user_id,
      chat_id: chat.chatId,
      username: chat.username ?? null,
      first_name: chat.firstName ?? null,
      last_name: chat.lastName ?? null,
      is_active: true,
      updated_at: now,
    }, { onConflict: 'user_id' })

  if (upsertError) throw upsertError

  const { error: markError } = await sb
    .from('telegram_link_tokens')
    .update({ used_at: now })
    .eq('id', linkToken.id)

  if (markError) throw markError
  return { success: true }
}

export async function createLeadFromTelegram(input: TelegramLeadInput) {
  const sb = supabase()
  const connection = await connectionByChatId(input.chatId)
  const email = `telegram-${input.chatId}-${Date.now()}@rieltcrm.local`
  const notes = [
    input.notes,
    input.area ? `Район: ${input.area}` : null,
    input.moveInDate ? `Дата заезда: ${input.moveInDate}` : null,
    input.residents ? `Жильцы: ${input.residents}` : null,
    input.pets ? `Животные: ${input.pets}` : null,
    'Источник: Telegram-бот',
  ].filter(Boolean).join('\n')

  const client = await clientsService.createClient(connection.user_id, {
    fullName: input.fullName,
    phone: normalizeTelegramPhone(input.phone),
    email,
    status: 'Hot',
    budget: input.budget ?? null,
    notes,
  })

  const deal = await dealsService.createDeal(connection.user_id, {
    title: `Аренда · ${input.fullName}`,
    dealType: 'rent',
    clientId: client.id,
    propertyId: null,
    amount: input.budget ?? 0,
    commissionPercent: null,
    status: 'inquiry',
    pipelineStage: 'new_lead',
    probability: 30,
    expectedCloseDate: null,
    lostReason: null,
    rentDetails: {
      monthlyBudget: input.budget ?? null,
      moveInDate: input.moveInDate ?? null,
      residents: input.residents ?? null,
      pets: input.pets ?? null,
      tenantDecision: 'new',
    },
    notes,
  })

  await sb.from('deal_tasks').insert({
    user_id: connection.user_id,
    deal_id: deal.id,
    title: 'Созвониться с арендатором из Telegram',
    due_date: new Date().toISOString().slice(0, 10),
    priority: 'high',
  })

  await sb.from('telegram_incoming_leads').insert({
    user_id: connection.user_id,
    chat_id: input.chatId,
    client_id: client.id,
    deal_id: deal.id,
    payload: input,
  })

  return { client, deal: await dealsService.getDeal(deal.id, connection.user_id) }
}

export async function parseLeadTextFromTelegram(chatId: string, rawText: string) {
  const sb = supabase()
  const connection = await connectionByChatId(chatId)
  const limit = await checkAiLimit(connection.user_id, 'parsing', 1)

  if (!limit.allowed) {
    await sb.from('telegram_incoming_leads').insert({
      user_id: connection.user_id,
      chat_id: chatId,
      payload: { raw_text: rawText, ai_skipped: true, reason: 'limit_exceeded' },
    })

    return {
      aiSkipped: true,
      reason: 'limit_exceeded',
      remaining: limit.remaining,
      plan: limit.plan,
      parsed: null,
    }
  }

  const parsed = await parseLeadText(connection.user_id, rawText)
  await sb.from('telegram_incoming_leads').insert({
    user_id: connection.user_id,
    chat_id: chatId,
    payload: {
      raw_text: rawText,
      parsed: parsed.parsed,
      model: parsed.model,
      tokens_used: parsed.tokensUsed,
      ai_used: parsed.aiUsed,
    },
  })

  return {
    aiSkipped: false,
    parsed: parsed.parsed,
    warning: shouldWarnLimit(limit.current, limit.limit)
      ? { current: limit.current, limit: limit.limit, remaining: limit.remaining }
      : null,
  }
}

export async function createParsedLeadFromTelegram(input: TelegramParsedLeadInput) {
  const parsed = input.parsed
  const fullName = parsed.name || 'Клиент из Telegram'
  const notes = [
    parsed.notes,
    parsed.district ? `Район: ${parsed.district}` : null,
    parsed.rooms ? `Комнат: ${parsed.rooms}` : null,
    parsed.move_date ? `Дата заезда: ${parsed.move_date}` : null,
    parsed.pets ? 'Животные: да' : null,
    `Исходный текст: ${input.rawText}`,
    'Источник: Telegram AI-парсинг',
  ].filter(Boolean).join('\n')

  return createLeadFromTelegram({
    chatId: input.chatId,
    fullName,
    phone: formatPhoneFallback(input.chatId),
    budget: parsed.budget_max,
    area: parsed.district,
    moveInDate: parsed.move_date,
    residents: parsed.rooms ? `${parsed.rooms}к` : null,
    pets: parsed.pets ? 'да' : null,
    notes,
  })
}

export async function listActiveRentDealsForChat(chatId: string) {
  const connection = await connectionByChatId(chatId)
  return (await dealsService.listDeals(connection.user_id))
    .filter((deal) => deal.dealType === 'rent' && deal.pipelineStage !== 'move_in' && deal.pipelineStage !== 'rejected')
    .slice(0, 10)
    .map((deal) => ({
      id: deal.id,
      title: deal.title,
      amount: deal.amount,
      pipelineStage: deal.pipelineStage,
      clientName: deal.client?.fullName ?? 'Клиент',
      clientPhone: deal.client?.phone ?? '',
      moveInDate: deal.rentDetails?.moveInDate ?? null,
      area: typeof deal.notes === 'string' ? (deal.notes.match(/Район: (.+)/)?.[1] ?? null) : null,
    }))
}

export async function getTodayForChat(chatId: string) {
  const sb = supabase()
  const connection = await connectionByChatId(chatId)
  const range = todayRange()

  const [tasksResult, showingsResult] = await Promise.all([
    sb
      .from('deal_tasks')
      .select('id, title, due_date, priority, status, deals(id, title, pipeline_stage)')
      .eq('user_id', connection.user_id)
      .eq('status', 'open')
      .eq('due_date', range.date)
      .order('created_at', { ascending: true }),
    sb
      .from('deal_showings')
      .select('id, scheduled_at, result, notes, deals(id, title)')
      .eq('user_id', connection.user_id)
      .gte('scheduled_at', range.start)
      .lt('scheduled_at', range.end)
      .order('scheduled_at', { ascending: true }),
  ])

  if (tasksResult.error) throw tasksResult.error
  if (showingsResult.error) throw showingsResult.error

  return {
    tasks: tasksResult.data ?? [],
    showings: showingsResult.data ?? [],
  }
}

export async function performRentActionFromTelegram(chatId: string, dealId: string, action: RentAction, reason?: string | null) {
  const connection = await connectionByChatId(chatId)
  return dealsService.performRentAction(dealId, connection.user_id, {
    action,
    scheduledAt: null,
    notes: 'Действие из Telegram-бота',
    reason: action === 'reject' ? (reason || 'Отказ из Telegram-бота') : null,
  })
}

export async function patchRentStageFromTelegram(chatId: string, dealId: string, stage: TelegramRentStage) {
  const connection = await connectionByChatId(chatId)
  return dealsService.patchDealStage(dealId, connection.user_id, stage, 'inquiry')
}

export async function scheduleShowingFromTelegram(input: TelegramShowingInput) {
  const connection = await connectionByChatId(input.chatId)
  return dealsService.performRentAction(input.dealId, connection.user_id, {
    action: 'schedule_showing',
    scheduledAt: input.scheduledAt,
    notes: input.notes || 'Показ запланирован из Telegram-бота',
    reason: null,
  })
}

export async function listPendingShowingReminders() {
  const sb = supabase()
  const from = new Date(Date.now() + 25 * 60 * 1000).toISOString()
  const to = new Date(Date.now() + 35 * 60 * 1000).toISOString()

  const { data, error } = await sb
    .from('deal_showings')
    .select('id, deal_id, user_id, scheduled_at, deals(id, title, clients(full_name), properties(address))')
    .eq('reminder_sent', false)
    .gte('scheduled_at', from)
    .lte('scheduled_at', to)

  if (error) throw error
  const rows = (data ?? []) as Array<Record<string, any>>
  const chatIds = await activeChatIdsByUser(rows.map((row) => row.user_id))
  const ids = rows.map((row) => row.id)
  if (ids.length) {
    const { error: updateError } = await sb.from('deal_showings').update({ reminder_sent: true }).in('id', ids)
    if (updateError) throw updateError
  }

  return rows
    .map((row) => ({
      showingId: row.id,
      dealId: row.deal_id,
      chatId: chatIds.get(row.user_id),
      dealTitle: row.deals?.title || 'Сделка',
      clientName: Array.isArray(row.deals?.clients) ? row.deals.clients[0]?.full_name : row.deals?.clients?.full_name,
      propertyAddress: Array.isArray(row.deals?.properties) ? row.deals.properties[0]?.address : row.deals?.properties?.address,
      scheduledAt: row.scheduled_at,
    }))
    .filter((row) => row.chatId)
}

export async function listPendingPostShowingPrompts() {
  const sb = supabase()
  const before = new Date(Date.now() - 30 * 60 * 1000).toISOString()

  const { data, error } = await sb
    .from('deal_showings')
    .select('id, deal_id, user_id, scheduled_at, result, deals(id, title, pipeline_stage, clients(full_name))')
    .eq('post_showing_prompt_sent', false)
    .eq('result', 'planned')
    .lte('scheduled_at', before)
    .limit(50)

  if (error) throw error
  const rows = (data ?? []) as Array<Record<string, any>>
  const chatIds = await activeChatIdsByUser(rows.map((row) => row.user_id))
  const activeRows = rows.filter((row) => !['thinking', 'contract', 'move_in', 'rejected'].includes(row.deals?.pipeline_stage))
  const ids = activeRows.map((row) => row.id)
  if (ids.length) {
    const { error: updateError } = await sb.from('deal_showings').update({ post_showing_prompt_sent: true }).in('id', ids)
    if (updateError) throw updateError
  }

  return activeRows
    .map((row) => ({
      showingId: row.id,
      dealId: row.deal_id,
      chatId: chatIds.get(row.user_id),
      dealTitle: row.deals?.title || 'Сделка',
      clientName: Array.isArray(row.deals?.clients) ? row.deals.clients[0]?.full_name : row.deals?.clients?.full_name,
    }))
    .filter((row) => row.chatId)
}

export async function listPendingFollowUps() {
  const sb = supabase()
  const staleBefore = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const sentBefore = new Date(Date.now() - 7 * 86_400_000).toISOString()

  const { data, error } = await sb
    .from('deals')
    .select('id, user_id, title, updated_at, follow_up_sent_at, clients(full_name)')
    .eq('pipeline_stage', 'thinking')
    .lt('updated_at', staleBefore)
    .or(`follow_up_sent_at.is.null,follow_up_sent_at.lt.${sentBefore}`)
    .limit(50)

  if (error) throw error
  const rows = (data ?? []) as Array<Record<string, any>>
  const chatIds = await activeChatIdsByUser(rows.map((row) => row.user_id))
  const ids = rows.map((row) => row.id)
  if (ids.length) {
    const { error: updateError } = await sb.from('deals').update({ follow_up_sent_at: new Date().toISOString() }).in('id', ids)
    if (updateError) throw updateError
  }

  return rows
    .map((row) => ({
      dealId: row.id,
      chatId: chatIds.get(row.user_id),
      dealTitle: row.title || 'Сделка',
      clientName: Array.isArray(row.clients) ? row.clients[0]?.full_name : row.clients?.full_name,
      silentDays: daysSince(row.updated_at),
    }))
    .filter((row) => row.chatId)
}
