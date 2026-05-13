import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import type { DealCreateInput, DealShowingCreateInput, DealTaskCreateInput, DealUpdateInput, RentActionInput } from '../validators/deals.validator'

type DealStatus = 'inquiry' | 'viewing' | 'offer' | 'closed' | 'cancelled'
type DealType = 'purchase' | 'sale' | 'rent' | 'commercial'
type DealStage = DealStatus | 'new_lead' | 'call' | 'thinking' | 'documents' | 'contract' | 'move_in' | 'rejected'

interface DealRow {
  id: string
  user_id: string
  title: string | null
  deal_type: DealType | null
  client_id: string
  property_id: string | null
  amount: string | number
  commission_percent: string | number | null
  status: DealStatus
  pipeline_stage: DealStage | null
  probability: number | null
  expected_close_date: string | null
  closed_at: string | null
  lost_reason: string | null
  rent_details: Record<string, unknown> | null
  notes: string | null
  created_at: string
  updated_at: string
  clients?: { id: string; full_name: string; phone: string; email: string } | null
  properties?: { id: string; address: string; price: string | number; property_type?: string; listing_category?: string } | null
}

interface DealTaskRow {
  id: string
  deal_id: string
  user_id: string
  title: string
  due_date: string | null
  status: 'open' | 'done'
  priority: 'low' | 'normal' | 'high'
  created_at: string
  completed_at: string | null
}

interface DealActivityRow {
  id: string
  deal_id: string
  user_id: string
  type: string
  title: string
  payload: Record<string, unknown>
  created_at: string
}

interface DealShowingRow {
  id: string
  deal_id: string
  client_id: string | null
  property_id: string | null
  user_id: string
  scheduled_at: string
  result: 'planned' | 'liked' | 'not_liked' | 'thinking' | 'offer'
  notes: string | null
  created_at: string
}

function commissionAmount(row: DealRow) {
  return row.commission_percent !== null ? Math.round((Number(row.amount) * Number(row.commission_percent)) / 100) : null
}

function mapTask(row: DealTaskRow) {
  return {
    id: row.id,
    dealId: row.deal_id,
    title: row.title,
    dueDate: row.due_date,
    status: row.status,
    priority: row.priority,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  }
}

function mapActivity(row: DealActivityRow) {
  return {
    id: row.id,
    dealId: row.deal_id,
    type: row.type,
    title: row.title,
    payload: row.payload,
    createdAt: row.created_at,
  }
}

function mapShowing(row: DealShowingRow) {
  return {
    id: row.id,
    dealId: row.deal_id,
    clientId: row.client_id,
    propertyId: row.property_id,
    scheduledAt: row.scheduled_at,
    result: row.result,
    notes: row.notes,
    createdAt: row.created_at,
  }
}

const RENT_STAGES = new Set<string>(['new_lead', 'call', 'viewing', 'thinking', 'documents', 'contract', 'move_in', 'rejected'])

function rentStageFromStatus(status: DealStatus): DealStage {
  if (status === 'viewing') return 'viewing'
  if (status === 'offer') return 'documents'
  if (status === 'closed') return 'move_in'
  if (status === 'cancelled') return 'rejected'
  return 'new_lead'
}

function mapDeal(row: DealRow, tasks: DealTaskRow[] = [], activities: DealActivityRow[] = [], showings: DealShowingRow[] = []) {
  const noteTitle = row.notes?.split('\n').find((line) => line.trim().length > 0)?.trim() ?? null
  const title = row.title ?? row.properties?.address ?? noteTitle ?? `Сделка #${row.id.slice(0, 8)}`
  const inferredDealType = row.deal_type ?? (title.toLowerCase().includes('аренд') ? 'rent' : 'purchase')
  const rawStage = row.pipeline_stage ?? row.status
  const pipelineStage = (inferredDealType === 'rent' && !RENT_STAGES.has(rawStage))
    ? rentStageFromStatus(row.status)
    : rawStage

  return {
    id: row.id,
    userId: row.user_id,
    title,
    dealType: inferredDealType,
    clientId: row.client_id,
    propertyId: row.property_id ?? null,
    amount: Number(row.amount),
    commissionPercent: row.commission_percent !== null ? Number(row.commission_percent) : null,
    commissionAmount: commissionAmount(row),
    status: row.status,
    pipelineStage,
    probability: row.probability ?? 25,
    expectedCloseDate: row.expected_close_date ?? null,
    closedAt: row.closed_at ?? null,
    lostReason: row.lost_reason ?? null,
    rentDetails: row.rent_details ?? {},
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    client: row.clients
      ? { id: row.clients.id, fullName: row.clients.full_name, phone: row.clients.phone, email: row.clients.email }
      : null,
    property: row.properties
      ? {
          id: row.properties.id,
          address: row.properties.address,
          price: Number(row.properties.price),
          propertyType: row.properties.property_type ?? null,
          listingCategory: row.properties.listing_category ?? null,
        }
      : null,
    tasks: tasks.map(mapTask),
    activities: activities.map(mapActivity),
    showings: showings.map(mapShowing),
  }
}

function supabase() {
  const supabaseAdmin = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !supabaseAdmin) throw new Error('SUPABASE_NOT_CONFIGURED')
  return supabaseAdmin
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

async function optionalRows<T>(query: PromiseLike<{ data: unknown; error: unknown }>) {
  const { data, error } = await query
  if (error) {
    if (isMissingSchemaFeature(error)) return [] as T[]
    throw error
  }
  return (data ?? []) as T[]
}

async function addActivity(dealId: string, userId: string, type: string, title: string, payload: Record<string, unknown> = {}) {
  const sb = supabase()
  const { error } = await sb.from('deal_activities').insert({
    deal_id: dealId,
    user_id: userId,
    type,
    title,
    payload,
  })
  if (error && !isMissingSchemaFeature(error)) throw error
}

function addDays(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

async function addTask(dealId: string, userId: string, title: string, dueDate: string | null, priority: DealTaskRow['priority'] = 'normal') {
  const sb = supabase()
  const { error } = await sb.from('deal_tasks').insert({
    deal_id: dealId,
    user_id: userId,
    title,
    due_date: dueDate,
    priority,
  })
  if (error) throw error
}

function rentDetailsWith(deal: Awaited<ReturnType<typeof getDeal>>, patch: Record<string, unknown>) {
  const current = typeof deal.rentDetails === 'object' && deal.rentDetails !== null ? deal.rentDetails : {}
  return { ...current, ...patch }
}

export async function listDeals(userId: string) {
  const supabaseAdmin = supabase()

  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw error

  const dealIds = (data as DealRow[]).map((deal) => deal.id)
  const tasksMap: Record<string, DealTaskRow[]> = {}

  if (dealIds.length > 0) {
    const tasks = await optionalRows<DealTaskRow>(
      supabaseAdmin
      .from('deal_tasks')
      .select('*')
      .in('deal_id', dealIds)
        .order('created_at', { ascending: false }),
    )

    for (const task of tasks) {
      if (!tasksMap[task.deal_id]) tasksMap[task.deal_id] = []
      tasksMap[task.deal_id]!.push(task)
    }
  }

  return (data as DealRow[]).map((deal) => mapDeal(deal, tasksMap[deal.id] ?? []))
}

export async function getDeal(id: string, userId: string) {
  const supabaseAdmin = supabase()

  const dealResult = await supabaseAdmin
    .from('deals')
    .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (dealResult.error || !dealResult.data) throw new Error('NOT_FOUND')

  const [tasks, activities, showings] = await Promise.all([
    optionalRows<DealTaskRow>(
      supabaseAdmin.from('deal_tasks').select('*').eq('deal_id', id).eq('user_id', userId).order('created_at', { ascending: false }),
    ),
    optionalRows<DealActivityRow>(
      supabaseAdmin
        .from('deal_activities')
        .select('*')
        .eq('deal_id', id)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
    ),
    optionalRows<DealShowingRow>(
      supabaseAdmin.from('deal_showings').select('*').eq('deal_id', id).eq('user_id', userId).order('scheduled_at', { ascending: false }),
    ),
  ])

  return mapDeal(
    dealResult.data as DealRow,
    tasks,
    activities,
    showings,
  )
}

export async function createDeal(userId: string, input: DealCreateInput) {
  const supabaseAdmin = supabase()

  const closedAt = input.status === 'closed' ? new Date().toISOString() : null

  const fullPayload = {
    user_id: userId,
    title: input.title,
    deal_type: input.dealType,
    client_id: input.clientId,
    property_id: input.propertyId ?? null,
    amount: input.amount,
    commission_percent: input.commissionPercent ?? null,
    status: input.status,
    pipeline_stage: input.pipelineStage,
    probability: input.probability,
    expected_close_date: input.expectedCloseDate ?? null,
    closed_at: closedAt,
    lost_reason: input.lostReason ?? null,
    rent_details: input.rentDetails ?? {},
    notes: input.notes ?? null,
  }

  const legacyPayload = {
    user_id: userId,
    deal_type: input.dealType,
    client_id: input.clientId,
    property_id: input.propertyId ?? null,
    amount: input.amount,
    commission_percent: input.commissionPercent ?? null,
    status: input.status,
    expected_close_date: input.expectedCloseDate ?? null,
    closed_at: closedAt,
    notes: [input.title, input.notes].filter(Boolean).join('\n') || null,
  }

  const insertDeal = (payload: typeof fullPayload | typeof legacyPayload) =>
    supabaseAdmin
      .from('deals')
      .insert(payload)
      .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
      .single()

  let { data, error } = await insertDeal(fullPayload)
  if (error && isMissingSchemaFeature(error)) {
    const legacyResult = await insertDeal(legacyPayload)
    data = legacyResult.data
    error = legacyResult.error
  }

  if (error || !data) throw error || new Error('CREATE_FAILED')
  await addActivity((data as DealRow).id, userId, 'created', 'Сделка создана', { status: input.status, amount: input.amount })
  return getDeal((data as DealRow).id, userId)
}

export async function updateDeal(id: string, userId: string, input: DealUpdateInput) {
  const supabaseAdmin = supabase()

  const before = await getDeal(id, userId)

  const updates: Record<string, unknown> = {}
  if ('title' in input) updates['title'] = input.title
  if ('dealType' in input) updates['deal_type'] = input.dealType
  if ('clientId' in input) updates['client_id'] = input.clientId
  if ('propertyId' in input) updates['property_id'] = input.propertyId ?? null
  if ('amount' in input) updates['amount'] = input.amount
  if ('commissionPercent' in input) updates['commission_percent'] = input.commissionPercent ?? null
  if ('status' in input) {
    updates['status'] = input.status
    if (input.status === 'closed') updates['closed_at'] = new Date().toISOString()
    if (input.status !== 'closed') updates['closed_at'] = null
  }
  if ('pipelineStage' in input) updates['pipeline_stage'] = input.pipelineStage
  if ('probability' in input) updates['probability'] = input.probability
  if ('expectedCloseDate' in input) updates['expected_close_date'] = input.expectedCloseDate ?? null
  if ('lostReason' in input) updates['lost_reason'] = input.lostReason ?? null
  if ('rentDetails' in input) updates['rent_details'] = input.rentDetails ?? {}
  if ('notes' in input) updates['notes'] = input.notes ?? null

  const { data, error } = await supabaseAdmin
    .from('deals')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userId)
    .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
    .single()

  if (error || !data) throw error || new Error('UPDATE_FAILED')
  await addActivity(id, userId, 'updated', 'Сделка обновлена', { changed: Object.keys(updates), previousStatus: before.status })
  return getDeal(id, userId)
}

export async function patchDealStatus(id: string, userId: string, status: DealStatus) {
  const supabaseAdmin = supabase()

  const before = await getDeal(id, userId)

  const updates: Record<string, unknown> = { status, pipeline_stage: status }
  if (status === 'closed') updates['closed_at'] = new Date().toISOString()
  if (status !== 'closed') updates['closed_at'] = null

  const { data, error } = await supabaseAdmin
    .from('deals')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userId)
    .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
    .single()

  if (error || !data) throw error || new Error('UPDATE_FAILED')
  await addActivity(id, userId, 'stage_changed', `Этап изменен: ${before.status} -> ${status}`, { from: before.status, to: status })
  return getDeal(id, userId)
}

export async function patchDealStage(id: string, userId: string, pipelineStage: DealStage, status: DealStatus) {
  const supabaseAdmin = supabase()

  const before = await getDeal(id, userId)

  const updates: Record<string, unknown> = { pipeline_stage: pipelineStage, status }
  if (status === 'closed') updates['closed_at'] = new Date().toISOString()
  if (status !== 'closed') updates['closed_at'] = null

  const { data, error } = await supabaseAdmin
    .from('deals')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userId)
    .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
    .single()

  if (error || !data) throw error || new Error('UPDATE_FAILED')
  await addActivity(id, userId, 'stage_changed', `Этап изменен: ${before.pipelineStage} -> ${pipelineStage}`, { from: before.pipelineStage, to: pipelineStage, status })
  return getDeal(id, userId)
}

export async function performRentAction(id: string, userId: string, input: RentActionInput) {
  const supabaseAdmin = supabase()
  const deal = await getDeal(id, userId)

  if (deal.dealType !== 'rent') throw new Error('RENT_ACTION_NOT_ALLOWED')

  const updates: Record<string, unknown> = {}
  let activityTitle = ''
  let activityPayload: Record<string, unknown> = { action: input.action }

  if (input.action === 'schedule_showing') {
    updates['pipeline_stage'] = 'viewing'
    updates['status'] = 'viewing'
    updates['closed_at'] = null
    activityTitle = 'Показ запланирован'
    activityPayload = { ...activityPayload, scheduledAt: input.scheduledAt, notes: input.notes }

    const { error } = await supabaseAdmin.from('deal_showings').insert({
      deal_id: id,
      user_id: userId,
      client_id: deal.clientId,
      property_id: deal.propertyId,
      scheduled_at: input.scheduledAt,
      result: 'planned',
      notes: input.notes,
    })
    if (error) throw error
    await addTask(id, userId, 'Подготовить показ и подтвердить время', input.scheduledAt?.slice(0, 10) ?? addDays(1), 'normal')
  }

  if (input.action === 'showing_liked') {
    updates['pipeline_stage'] = 'thinking'
    updates['status'] = 'viewing'
    updates['closed_at'] = null
    updates['rent_details'] = rentDetailsWith(deal, { tenantDecision: 'thinking' })
    activityTitle = 'Клиенту понравился объект'
    activityPayload = { ...activityPayload, notes: input.notes }
    await addTask(id, userId, 'Дожать решение арендатора после показа', addDays(1), 'high')
  }

  if (input.action === 'ready_deposit') {
    updates['pipeline_stage'] = 'documents'
    updates['status'] = 'offer'
    updates['closed_at'] = null
    updates['rent_details'] = rentDetailsWith(deal, { tenantDecision: 'ready_deposit', documentsStatus: 'requested' })
    activityTitle = 'Клиент готов внести депозит'
    activityPayload = { ...activityPayload, notes: input.notes }
    await addTask(id, userId, 'Запросить документы и согласовать депозит', addDays(1), 'high')
  }

  if (input.action === 'to_contract') {
    updates['pipeline_stage'] = 'contract'
    updates['status'] = 'offer'
    updates['closed_at'] = null
    updates['rent_details'] = rentDetailsWith(deal, { documentsStatus: 'contract' })
    activityTitle = 'Сделка переведена в договор'
    activityPayload = { ...activityPayload, notes: input.notes }
    await addTask(id, userId, 'Подготовить договор найма и акт передачи', addDays(1), 'high')
  }

  if (input.action === 'move_in') {
    updates['pipeline_stage'] = 'move_in'
    updates['status'] = 'closed'
    updates['closed_at'] = new Date().toISOString()
    updates['rent_details'] = rentDetailsWith(deal, { tenantDecision: 'closed', documentsStatus: 'signed' })
    activityTitle = 'Арендатор заселен'
    activityPayload = { ...activityPayload, notes: input.notes }
    await addTask(id, userId, 'Проверить оплату комиссии и закрывающие документы', addDays(1), 'normal')
  }

  if (input.action === 'reject') {
    updates['pipeline_stage'] = 'rejected'
    updates['status'] = 'cancelled'
    updates['closed_at'] = null
    updates['lost_reason'] = input.reason || input.notes || 'Отказ арендатора'
    updates['rent_details'] = rentDetailsWith(deal, { tenantDecision: 'rejected' })
    activityTitle = 'Арендатор отказался'
    activityPayload = { ...activityPayload, reason: input.reason, notes: input.notes }
  }

  const { data, error } = await supabaseAdmin
    .from('deals')
    .update(updates)
    .eq('id', id)
    .eq('user_id', userId)
    .select('*, clients(id, full_name, phone, email), properties(id, address, price, property_type, listing_category)')
    .single()

  if (error || !data) throw error || new Error('UPDATE_FAILED')
  await addActivity(id, userId, 'rent_action', activityTitle, activityPayload)
  return getDeal(id, userId)
}

export async function deleteDeal(id: string, userId: string) {
  const supabaseAdmin = supabase()

  await getDeal(id, userId)

  const { error } = await supabaseAdmin
    .from('deals')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)

  if (error) throw error
}

export async function createDealTask(dealId: string, userId: string, input: DealTaskCreateInput) {
  const supabaseAdmin = supabase()
  await getDeal(dealId, userId)

  const { data, error } = await supabaseAdmin
    .from('deal_tasks')
    .insert({
      deal_id: dealId,
      user_id: userId,
      title: input.title,
      due_date: input.dueDate,
      priority: input.priority,
    })
    .select('*')
    .single()

  if (error || !data) throw error || new Error('CREATE_TASK_FAILED')
  await addActivity(dealId, userId, 'task_created', `Добавлена задача: ${input.title}`, { dueDate: input.dueDate, priority: input.priority })
  return mapTask(data as DealTaskRow)
}

export async function completeDealTask(dealId: string, taskId: string, userId: string) {
  const supabaseAdmin = supabase()
  await getDeal(dealId, userId)

  const { data, error } = await supabaseAdmin
    .from('deal_tasks')
    .update({ status: 'done', completed_at: new Date().toISOString() })
    .eq('id', taskId)
    .eq('deal_id', dealId)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (error || !data) throw error || new Error('TASK_NOT_FOUND')
  await addActivity(dealId, userId, 'task_completed', `Задача выполнена: ${(data as DealTaskRow).title}`)
  return mapTask(data as DealTaskRow)
}

export async function createDealShowing(dealId: string, userId: string, input: DealShowingCreateInput) {
  const supabaseAdmin = supabase()
  const deal = await getDeal(dealId, userId)

  const { data, error } = await supabaseAdmin
    .from('deal_showings')
    .insert({
      deal_id: dealId,
      user_id: userId,
      client_id: deal.clientId,
      property_id: deal.propertyId,
      scheduled_at: input.scheduledAt,
      result: input.result,
      notes: input.notes,
    })
    .select('*')
    .single()

  if (error || !data) throw error || new Error('CREATE_SHOWING_FAILED')
  await addActivity(dealId, userId, 'showing_created', 'Показ запланирован', { scheduledAt: input.scheduledAt, result: input.result })
  return mapShowing(data as DealShowingRow)
}

function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export async function exportDealsCsv(userId: string) {
  const deals = await listDeals(userId)
  const rows = [
    ['Название', 'Тип', 'Этап', 'Статус', 'Клиент', 'Телефон', 'Объект', 'Сумма', 'Комиссия %', 'Комиссия ₽', 'Вероятность %', 'План закрытия', 'Создано'],
    ...deals.map((deal) => [
      deal.title,
      deal.dealType,
      deal.pipelineStage,
      deal.status,
      deal.client?.fullName ?? '',
      deal.client?.phone ?? '',
      deal.property?.address ?? '',
      deal.amount,
      deal.commissionPercent ?? '',
      deal.commissionAmount ?? '',
      deal.probability,
      deal.expectedCloseDate ?? '',
      deal.createdAt,
    ]),
  ]
  return rows.map((row) => row.map(csvEscape).join(',')).join('\n')
}

// Minimal properties list for deal form dropdowns
interface PropertyRow {
  id: string
  address: string
  price: string | number
  status: string
}

export async function listPropertiesForSelect(userId: string) {
  const supabaseAdmin = supabase()

  const { data, error } = await supabaseAdmin
    .from('properties')
    .select('id, address, price, status')
    .eq('user_id', userId)
    .order('address', { ascending: true })

  if (error) throw error
  return (data as PropertyRow[]).map((r) => ({
    id: r.id,
    address: r.address,
    price: Number(r.price),
    status: r.status,
  }))
}
