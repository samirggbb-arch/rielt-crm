type DealStatus = 'inquiry' | 'viewing' | 'offer' | 'closed' | 'cancelled'
type DealType = 'purchase' | 'sale' | 'rent' | 'commercial'
type DealStage = DealStatus | 'new_lead' | 'call' | 'thinking' | 'documents' | 'contract' | 'move_in' | 'rejected'
type DealTaskPriority = 'low' | 'normal' | 'high'
type DealShowingResult = 'planned' | 'liked' | 'not_liked' | 'thinking' | 'offer'
type RentAction = 'schedule_showing' | 'showing_liked' | 'ready_deposit' | 'to_contract' | 'move_in' | 'reject'

const VALID_STATUSES: DealStatus[] = ['inquiry', 'viewing', 'offer', 'closed', 'cancelled']
const VALID_STAGES: DealStage[] = ['inquiry', 'viewing', 'offer', 'closed', 'cancelled', 'new_lead', 'call', 'thinking', 'documents', 'contract', 'move_in', 'rejected']
const VALID_DEAL_TYPES: DealType[] = ['purchase', 'sale', 'rent', 'commercial']
const VALID_PRIORITIES: DealTaskPriority[] = ['low', 'normal', 'high']
const VALID_SHOWING_RESULTS: DealShowingResult[] = ['planned', 'liked', 'not_liked', 'thinking', 'offer']
const VALID_RENT_ACTIONS: RentAction[] = ['schedule_showing', 'showing_liked', 'ready_deposit', 'to_contract', 'move_in', 'reject']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireUuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${field.toUpperCase()}_INVALID`)
  return value.trim()
}

function requireAmount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(n) || n < 0 || n > 9_999_999_999_999) throw new Error('AMOUNT_INVALID')
  return n
}

function optionalCommission(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(n) || n < 0 || n > 100) throw new Error('COMMISSION_INVALID')
  return n
}

function requireStatus(value: unknown): DealStatus {
  if (typeof value !== 'string' || !VALID_STATUSES.includes(value as DealStatus))
    throw new Error('STATUS_INVALID')
  return value as DealStatus
}

function optionalStatus(value: unknown): DealStatus | undefined {
  if (value === undefined || value === null) return undefined
  return requireStatus(value)
}

function deriveStatus(stage: DealStage): DealStatus {
  if (stage === 'new_lead' || stage === 'call') return 'inquiry'
  if (stage === 'viewing' || stage === 'thinking') return 'viewing'
  if (stage === 'documents' || stage === 'contract') return 'offer'
  if (stage === 'move_in' || stage === 'closed') return 'closed'
  if (stage === 'rejected' || stage === 'cancelled') return 'cancelled'
  return stage
}

function requireStage(value: unknown): DealStage {
  if (typeof value !== 'string' || !VALID_STAGES.includes(value as DealStage)) throw new Error('STAGE_INVALID')
  return value as DealStage
}

function optionalStage(value: unknown, fallback?: DealStage): DealStage {
  if (value === undefined || value === null || value === '') return fallback ?? 'inquiry'
  return requireStage(value)
}

function defaultStageFor(dealType: DealType, status?: DealStatus): DealStage {
  if (dealType !== 'rent') return status ?? 'inquiry'
  if (status === 'viewing') return 'viewing'
  if (status === 'offer') return 'documents'
  if (status === 'closed') return 'move_in'
  if (status === 'cancelled') return 'rejected'
  return 'new_lead'
}

function optionalDate(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new Error('DATE_INVALID')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('DATE_INVALID')
  return value
}

function requireDateTime(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('DATETIME_INVALID')
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) throw new Error('DATETIME_INVALID')
  return parsed.toISOString()
}

function optionalNotes(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > 2000) throw new Error('NOTES_INVALID')
  return value.trim()
}

function optionalText(value: unknown, max = 300): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > max) throw new Error('TEXT_INVALID')
  return value.trim()
}

function optionalRentDetails(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) return {}
  if (!isRecord(value)) throw new Error('RENT_DETAILS_INVALID')
  const allowed = ['moveInDate', 'leaseTerm', 'monthlyBudget', 'deposit', 'commissionPayer', 'residents', 'pets', 'children', 'documentsStatus', 'tenantDecision']
  const result: Record<string, unknown> = {}
  for (const key of allowed) {
    const item = value[key]
    if (item === undefined || item === null || item === '') continue
    if (typeof item === 'string') result[key] = item.trim().slice(0, 300)
    else if (typeof item === 'number' && Number.isFinite(item)) result[key] = item
    else if (typeof item === 'boolean') result[key] = item
  }
  return result
}

function optionalProbability(value: unknown): number {
  if (value === undefined || value === null || value === '') return 25
  const n = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(n) || n < 0 || n > 100 || !Number.isInteger(n)) throw new Error('PROBABILITY_INVALID')
  return n
}

function requireDealType(value: unknown): DealType {
  if (value === undefined || value === null || value === '') return 'purchase'
  if (typeof value !== 'string' || !VALID_DEAL_TYPES.includes(value as DealType)) throw new Error('DEAL_TYPE_INVALID')
  return value as DealType
}

function optionalPropertyId(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new Error('PROPERTY_ID_INVALID')
  return value.trim()
}

export interface DealCreateInput {
  title: string | null
  dealType: DealType
  clientId: string
  propertyId: string | null
  amount: number
  commissionPercent: number | null
  status: DealStatus
  pipelineStage: DealStage
  probability: number
  expectedCloseDate: string | null
  lostReason: string | null
  rentDetails: Record<string, unknown>
  notes: string | null
}

export interface DealUpdateInput {
  title?: string | null
  dealType?: DealType
  clientId?: string
  propertyId?: string | null
  amount?: number
  commissionPercent?: number | null
  status?: DealStatus
  pipelineStage?: DealStage
  probability?: number
  expectedCloseDate?: string | null
  lostReason?: string | null
  rentDetails?: Record<string, unknown>
  notes?: string | null
}

export interface DealTaskCreateInput {
  title: string
  dueDate: string | null
  priority: DealTaskPriority
}

export interface DealShowingCreateInput {
  scheduledAt: string
  result: DealShowingResult
  notes: string | null
}

export interface RentActionInput {
  action: RentAction
  scheduledAt: string | null
  notes: string | null
  reason: string | null
}

export function validateCreateDealBody(body: unknown): DealCreateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  const dealType = requireDealType(body['dealType'])
  const status = 'status' in body ? requireStatus(body['status']) : undefined
  const pipelineStage = optionalStage(body['pipelineStage'], defaultStageFor(dealType, status))
  return {
    title: optionalText(body['title'], 160),
    dealType,
    clientId: requireUuid(body['clientId'], 'CLIENT_ID'),
    propertyId: optionalPropertyId(body['propertyId']),
    amount: requireAmount(body['amount']),
    commissionPercent: optionalCommission(body['commissionPercent']),
    pipelineStage,
    status: deriveStatus(pipelineStage),
    probability: optionalProbability(body['probability']),
    expectedCloseDate: optionalDate(body['expectedCloseDate']),
    lostReason: optionalText(body['lostReason'], 500),
    rentDetails: optionalRentDetails(body['rentDetails']),
    notes: optionalNotes(body['notes']),
  }
}

export function validateUpdateDealBody(body: unknown): DealUpdateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  const result: DealUpdateInput = {}
  if ('title' in body) result.title = optionalText(body['title'], 160)
  if ('dealType' in body) result.dealType = requireDealType(body['dealType'])
  if ('clientId' in body) result.clientId = requireUuid(body['clientId'], 'CLIENT_ID')
  if ('propertyId' in body) result.propertyId = optionalPropertyId(body['propertyId'])
  if ('amount' in body) result.amount = requireAmount(body['amount'])
  if ('commissionPercent' in body) result.commissionPercent = optionalCommission(body['commissionPercent'])
  if ('status' in body) result.status = optionalStatus(body['status'])
  if ('pipelineStage' in body) {
    result.pipelineStage = optionalStage(body['pipelineStage'])
    result.status = deriveStatus(result.pipelineStage)
  }
  if ('probability' in body) result.probability = optionalProbability(body['probability'])
  if ('expectedCloseDate' in body) result.expectedCloseDate = optionalDate(body['expectedCloseDate'])
  if ('lostReason' in body) result.lostReason = optionalText(body['lostReason'], 500)
  if ('rentDetails' in body) result.rentDetails = optionalRentDetails(body['rentDetails'])
  if ('notes' in body) result.notes = optionalNotes(body['notes'])
  if (Object.keys(result).length === 0) throw new Error('PAYLOAD_EMPTY')
  return result
}

export function validatePatchStatusBody(body: unknown): { status: DealStatus } {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  return { status: requireStatus(body['status']) }
}

export function validatePatchStageBody(body: unknown): { pipelineStage: DealStage; status: DealStatus } {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  const pipelineStage = requireStage(body['pipelineStage'])
  return { pipelineStage, status: deriveStatus(pipelineStage) }
}

export function validateRentActionBody(body: unknown): RentActionInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  if (typeof body['action'] !== 'string' || !VALID_RENT_ACTIONS.includes(body['action'] as RentAction)) {
    throw new Error('ACTION_INVALID')
  }
  const action = body['action'] as RentAction
  return {
    action,
    scheduledAt: action === 'schedule_showing' ? requireDateTime(body['scheduledAt']) : null,
    notes: optionalNotes(body['notes']),
    reason: optionalText(body['reason'], 500),
  }
}

export function validateCreateDealTaskBody(body: unknown): DealTaskCreateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  const title = optionalText(body['title'], 180)
  if (!title) throw new Error('TITLE_INVALID')
  const priority = typeof body['priority'] === 'string' && VALID_PRIORITIES.includes(body['priority'] as DealTaskPriority)
    ? body['priority'] as DealTaskPriority
    : 'normal'
  return {
    title,
    dueDate: optionalDate(body['dueDate']),
    priority,
  }
}

export function validateCreateDealShowingBody(body: unknown): DealShowingCreateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  const result = typeof body['result'] === 'string' && VALID_SHOWING_RESULTS.includes(body['result'] as DealShowingResult)
    ? body['result'] as DealShowingResult
    : 'planned'
  return {
    scheduledAt: requireDateTime(body['scheduledAt']),
    result,
    notes: optionalNotes(body['notes']),
  }
}
