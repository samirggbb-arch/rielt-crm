import prisma from '../utils/prisma'
import { resolveOwnedClientId, resolveOwnedPropertyId } from '../utils/ownership'
import type { DealCreateInput, DealShowingCreateInput, DealTaskCreateInput, DealUpdateInput, RentActionInput } from '../validators/deals.validator'
import * as telegramService from './telegram.service'

async function fetchDeal(id: string, userId: string) {
  const deal = await prisma.deal.findFirst({
    where: { id, userId },
    include: {
      client: true,
      property: { include: { photos: true } },
      tasks: { orderBy: { createdAt: 'desc' } },
      activities: { orderBy: { createdAt: 'desc' }, take: 30 },
      showings: { orderBy: { date: 'desc' } },
    },
  })
  if (!deal) throw new Error('NOT_FOUND')
  return deal
}

type FetchedDeal = Awaited<ReturnType<typeof fetchDeal>>

function mapTask(task: { id: string; dealId: string | null; title: string; status: string; dueDate: Date | null; completedAt: Date | null; createdAt: Date }) {
  return {
    id: task.id,
    dealId: task.dealId,
    title: task.title,
    dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
    status: task.status,
    priority: 'normal' as const,
    createdAt: task.createdAt.toISOString(),
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
  }
}

function mapActivity(a: { id: string; dealId: string; type: string; description: string; createdAt: Date }) {
  return {
    id: a.id,
    dealId: a.dealId,
    type: a.type,
    title: a.description,
    payload: {},
    createdAt: a.createdAt.toISOString(),
  }
}

function mapShowing(s: { id: string; dealId: string; date: Date; address: string | null; notes: string | null; result: string; createdAt: Date }) {
  return {
    id: s.id,
    dealId: s.dealId,
    clientId: null,
    propertyId: null,
    scheduledAt: s.date.toISOString(),
    result: s.result,
    notes: s.notes,
    createdAt: s.createdAt.toISOString(),
  }
}

function mapDeal(deal: FetchedDeal) {
  return {
    id: deal.id,
    userId: deal.userId,
    title: deal.title,
    dealType: deal.dealType,
    clientId: deal.clientId ?? null,
    propertyId: deal.propertyId ?? null,
    amount: deal.budget ?? 0,
    commissionPercent: deal.commission ?? null,
    commissionAmount: deal.commission != null ? Math.round((deal.budget ?? 0) * deal.commission / 100) : null,
    status: deal.status,
    pipelineStage: deal.stage,
    probability: deal.probability,
    expectedCloseDate: deal.expectedCloseDate ? deal.expectedCloseDate.toISOString().slice(0, 10) : null,
    closedAt: deal.closedAt ? deal.closedAt.toISOString() : null,
    lostReason: null as string | null,
    rentDetails: (deal.rentDetails as Record<string, unknown>) ?? {},
    notes: deal.notes ?? null,
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
    client: deal.client
      ? { id: deal.client.id, fullName: deal.client.fullName, phone: deal.client.phone, email: deal.client.email }
      : null,
    property: deal.property
      ? { id: deal.property.id, address: deal.property.address, price: deal.property.price ?? 0, propertyType: deal.property.type, listingCategory: null }
      : null,
    tasks: deal.tasks.map(mapTask),
    activities: deal.activities.map(mapActivity),
    showings: deal.showings.map(mapShowing),
  }
}

export async function listDeals(userId: string) {
  const deals = await prisma.deal.findMany({
    where: { userId },
    include: {
      client: true,
      property: { include: { photos: true } },
      tasks: { orderBy: { createdAt: 'desc' } },
      activities: { orderBy: { createdAt: 'desc' }, take: 5 },
      showings: { orderBy: { date: 'desc' } },
    },
    orderBy: { createdAt: 'desc' },
  })
  return deals.map(mapDeal)
}

export async function getDeal(id: string, userId: string) {
  return mapDeal(await fetchDeal(id, userId))
}

export async function createDeal(userId: string, input: DealCreateInput) {
  const title = input.title || `Сделка #${Date.now().toString(36)}`
  const [clientId, propertyId] = await Promise.all([
    resolveOwnedClientId(input.clientId, userId),
    resolveOwnedPropertyId(input.propertyId, userId),
  ])
  const deal = await prisma.deal.create({
    data: {
      title,
      status: input.status,
      stage: input.pipelineStage,
      dealType: input.dealType,
      budget: input.amount,
      commission: input.commissionPercent,
      probability: input.probability ?? 25,
      notes: input.notes,
      rentDetails: Object.keys(input.rentDetails).length ? (input.rentDetails as object) : undefined,
      expectedCloseDate: input.expectedCloseDate ? new Date(input.expectedCloseDate) : null,
      userId,
      clientId,
      propertyId,
    },
    include: {
      client: true,
      property: { include: { photos: true } },
      tasks: true,
      activities: true,
      showings: true,
    },
  })
  await prisma.dealActivity.create({
    data: { dealId: deal.id, userId, type: 'created', description: 'Сделка создана' },
  })
  return getDeal(deal.id, userId)
}

export async function updateDeal(id: string, userId: string, input: DealUpdateInput) {
  await fetchDeal(id, userId)
  const data: Record<string, unknown> = {}
  if ('title' in input) data['title'] = input.title || null
  if ('amount' in input) data['budget'] = input.amount
  if ('commissionPercent' in input) data['commission'] = input.commissionPercent
  if ('status' in input) data['status'] = input.status
  if ('pipelineStage' in input) data['stage'] = input.pipelineStage
  if ('clientId' in input) data['clientId'] = await resolveOwnedClientId(input.clientId, userId)
  if ('propertyId' in input) data['propertyId'] = await resolveOwnedPropertyId(input.propertyId, userId)
  if ('notes' in input) data['notes'] = input.notes
  if ('dealType' in input) data['dealType'] = input.dealType
  if ('probability' in input) data['probability'] = input.probability
  if ('rentDetails' in input) data['rentDetails'] = input.rentDetails
  if ('expectedCloseDate' in input) data['expectedCloseDate'] = input.expectedCloseDate ? new Date(input.expectedCloseDate) : null
  if ('status' in input) data['closedAt'] = input.status === 'closed' ? new Date() : null
  if (Object.keys(data).length > 0) {
    await prisma.deal.update({ where: { id }, data })
  }
  const deal = await getDeal(id, userId)
  if ('status' in input && input.status === 'closed') {
    void telegramService.dealClosedNotification(userId, { title: deal.title, commissionAmount: deal.commissionAmount })
  }
  return deal
}

export async function patchDealStatus(id: string, userId: string, status: string) {
  await fetchDeal(id, userId)
  await prisma.deal.update({ where: { id }, data: { status, stage: status, closedAt: status === 'closed' ? new Date() : null } })
  await prisma.dealActivity.create({
    data: { dealId: id, userId, type: 'stage_changed', description: `Статус изменён: ${status}` },
  })
  const deal = await getDeal(id, userId)
  if (status === 'closed') {
    void telegramService.dealClosedNotification(userId, { title: deal.title, commissionAmount: deal.commissionAmount })
  }
  return deal
}

export async function patchDealStage(id: string, userId: string, pipelineStage: string, status: string) {
  await fetchDeal(id, userId)
  await prisma.deal.update({ where: { id }, data: { stage: pipelineStage, status, closedAt: status === 'closed' ? new Date() : null } })
  await prisma.dealActivity.create({
    data: { dealId: id, userId, type: 'stage_changed', description: `Этап изменён: ${pipelineStage}` },
  })
  const deal = await getDeal(id, userId)
  if (status === 'closed') {
    void telegramService.dealClosedNotification(userId, { title: deal.title, commissionAmount: deal.commissionAmount })
  }
  return deal
}

const RENT_STAGE_MAP: Record<string, { stage: string; status: string }> = {
  schedule_showing: { stage: 'viewing',   status: 'viewing'   },
  showing_liked:    { stage: 'thinking',  status: 'viewing'   },
  ready_deposit:    { stage: 'documents', status: 'offer'     },
  to_contract:      { stage: 'contract',  status: 'offer'     },
  move_in:          { stage: 'move_in',   status: 'closed'    },
  reject:           { stage: 'rejected',  status: 'cancelled' },
}

export async function performRentAction(id: string, userId: string, input: RentActionInput) {
  await fetchDeal(id, userId)
  const next = RENT_STAGE_MAP[input.action]
  if (!next) throw new Error('ACTION_INVALID')
  const closedAt = next.status === 'closed' ? new Date() : null
  await prisma.deal.update({ where: { id }, data: { stage: next.stage, status: next.status, closedAt } })
  if (input.action === 'schedule_showing' && input.scheduledAt) {
    await prisma.dealShowing.create({
      data: { dealId: id, userId, date: new Date(input.scheduledAt), notes: input.notes },
    })
  }
  await prisma.dealActivity.create({
    data: { dealId: id, userId, type: 'rent_action', description: `Действие: ${input.action}` },
  })
  const deal = await getDeal(id, userId)
  if (next.status === 'closed') {
    void telegramService.dealClosedNotification(userId, { title: deal.title, commissionAmount: deal.commissionAmount })
  }
  return deal
}

export async function deleteDeal(id: string, userId: string) {
  await fetchDeal(id, userId)
  await prisma.deal.delete({ where: { id } })
}

export async function createDealTask(dealId: string, userId: string, input: DealTaskCreateInput) {
  await fetchDeal(dealId, userId)
  const task = await prisma.dealTask.create({
    data: {
      dealId,
      userId,
      title: input.title,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
    },
  })
  await prisma.dealActivity.create({
    data: { dealId, userId, type: 'task_created', description: `Задача: ${input.title}` },
  })
  return mapTask(task)
}

export async function completeDealTask(dealId: string, taskId: string, userId: string) {
  await fetchDeal(dealId, userId)
  const tasks = await prisma.dealTask.findMany({ where: { id: taskId, dealId } })
  if (!tasks.length) throw new Error('TASK_NOT_FOUND')
  const task = await prisma.dealTask.update({ where: { id: taskId }, data: { status: 'done', completedAt: new Date() } })
  return mapTask(task)
}

export async function createDealShowing(dealId: string, userId: string, input: DealShowingCreateInput) {
  await fetchDeal(dealId, userId)
  const showing = await prisma.dealShowing.create({
    data: { dealId, userId, date: new Date(input.scheduledAt), notes: input.notes },
  })
  await prisma.dealActivity.create({
    data: { dealId, userId, type: 'showing_created', description: 'Показ запланирован' },
  })
  return mapShowing(showing)
}

const SHOWING_RESULTS = ['planned', 'completed', 'cancelled'] as const

export async function updateDealShowing(dealId: string, showingId: string, userId: string, result: string) {
  await fetchDeal(dealId, userId)
  if (!SHOWING_RESULTS.includes(result as typeof SHOWING_RESULTS[number])) throw new Error('RESULT_INVALID')
  const existing = await prisma.dealShowing.findFirst({ where: { id: showingId, dealId } })
  if (!existing) throw new Error('NOT_FOUND')
  const showing = await prisma.dealShowing.update({ where: { id: showingId }, data: { result } })
  if (result === 'completed') {
    await prisma.dealActivity.create({
      data: { dealId, userId, type: 'showing_completed', description: 'Показ завершён' },
    })
  }
  return mapShowing(showing)
}

export async function listPropertiesForSelect(userId: string) {
  const properties = await prisma.property.findMany({
    where: { userId },
    select: { id: true, address: true, price: true, status: true },
    orderBy: { address: 'asc' },
  })
  return properties.map((p) => ({ id: p.id, address: p.address, price: p.price ?? 0, status: p.status }))
}

function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export async function exportDealsCsv(userId: string) {
  const deals = await listDeals(userId)
  const rows = [
    ['Название', 'Этап', 'Статус', 'Клиент', 'Телефон', 'Объект', 'Сумма', 'Комиссия %', 'Создано'],
    ...deals.map((d) => [
      d.title, d.pipelineStage, d.status,
      d.client?.fullName ?? '', d.client?.phone ?? '',
      d.property?.address ?? '',
      d.amount, d.commissionPercent ?? '', d.createdAt,
    ]),
  ]
  return rows.map((row) => row.map(csvEscape).join(',')).join('\n')
}
