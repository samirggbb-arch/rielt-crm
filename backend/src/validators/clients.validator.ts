type ClientStatus = 'Hot' | 'Warm' | 'Cold' | 'Closed'
type ClientSortBy = 'fullName' | 'createdAt' | 'status' | 'budget'
type SortOrder = 'asc' | 'desc'

export interface ClientInput {
  fullName: string
  phone: string
  email: string
  status: ClientStatus
  budget?: number | null
  notes?: string | null
}

export interface ClientUpdateInput {
  fullName?: string
  phone?: string
  email?: string
  status?: ClientStatus
  budget?: number | null
  notes?: string | null
}

const VALID_STATUSES: ClientStatus[] = ['Hot', 'Warm', 'Cold', 'Closed']
const VALID_SORT_FIELDS: ClientSortBy[] = ['fullName', 'createdAt', 'status', 'budget']
const VALID_SORT_ORDERS: SortOrder[] = ['asc', 'desc']
const PHONE_RE = /^\+7\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error('INVALID_STRING')
  const normalized = value.trim()
  return normalized === '' ? undefined : normalized
}

function normalizeRequiredString(value: unknown, field: string, min = 1, max = 255): string {
  if (typeof value !== 'string') throw new Error(`${field.toUpperCase()}_INVALID`)
  const normalized = value.trim()
  if (normalized.length < min || normalized.length > max) {
    throw new Error(`${field.toUpperCase()}_INVALID`)
  }
  return normalized
}

function normalizeBudget(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const numeric = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(numeric) || numeric < 0 || numeric > 999_999_999) {
    throw new Error('BUDGET_INVALID')
  }
  return numeric
}

function normalizeStatus(value: unknown): ClientStatus {
  if (typeof value !== 'string' || !VALID_STATUSES.includes(value as ClientStatus)) {
    throw new Error('STATUS_INVALID')
  }
  return value as ClientStatus
}

export function validateClientListQuery(query: Record<string, unknown>) {
  const page = Number(query['page'] ?? 1)
  const limit = Number(query['limit'] ?? 20)
  const status = query['status']
  const search = normalizeOptionalString(query['search'])
  const sortBy = query['sortBy'] === undefined ? 'createdAt' : String(query['sortBy'])
  const sortOrder = query['sortOrder'] === undefined ? 'desc' : String(query['sortOrder'])

  if (!Number.isInteger(page) || page < 1) throw new Error('PAGE_INVALID')
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('LIMIT_INVALID')
  if (status !== undefined && status !== '' && !VALID_STATUSES.includes(String(status) as ClientStatus)) {
    throw new Error('STATUS_INVALID')
  }
  if (search && search.length > 100) throw new Error('SEARCH_INVALID')
  if (!VALID_SORT_FIELDS.includes(sortBy as ClientSortBy)) throw new Error('SORT_INVALID')
  if (!VALID_SORT_ORDERS.includes(sortOrder as SortOrder)) throw new Error('SORT_ORDER_INVALID')

  return {
    page,
    limit,
    status: status ? (String(status) as ClientStatus) : undefined,
    search,
    sortBy: sortBy as ClientSortBy,
    sortOrder: sortOrder as SortOrder,
  }
}

export function validateCreateClientBody(body: unknown): ClientInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')

  const fullName = normalizeRequiredString(body.fullName, 'full_name', 2, 100)
  const phone = normalizeRequiredString(body.phone, 'phone', 1, 32)
  const email = normalizeRequiredString(body.email, 'email', 3, 255).toLowerCase()
  const status = normalizeStatus(body.status)
  const budget = normalizeBudget(body.budget)
  const notes = normalizeOptionalString(body.notes)

  if (!PHONE_RE.test(phone)) throw new Error('PHONE_INVALID')
  if (!EMAIL_RE.test(email)) throw new Error('EMAIL_INVALID')
  if (notes && notes.length > 500) throw new Error('NOTES_INVALID')

  return { fullName, phone, email, status, budget, notes }
}

export function validateUpdateClientBody(body: unknown): ClientUpdateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')

  const result: ClientUpdateInput = {}

  if ('fullName' in body) result.fullName = normalizeRequiredString(body.fullName, 'full_name', 2, 100)
  if ('phone' in body) {
    const phone = normalizeRequiredString(body.phone, 'phone', 1, 32)
    if (!PHONE_RE.test(phone)) throw new Error('PHONE_INVALID')
    result.phone = phone
  }
  if ('email' in body) {
    const email = normalizeRequiredString(body.email, 'email', 3, 255).toLowerCase()
    if (!EMAIL_RE.test(email)) throw new Error('EMAIL_INVALID')
    result.email = email
  }
  if ('status' in body) result.status = normalizeStatus(body.status)
  if ('budget' in body) result.budget = normalizeBudget(body.budget)
  if ('notes' in body) {
    const notes = normalizeOptionalString(body.notes)
    if (notes && notes.length > 500) throw new Error('NOTES_INVALID')
    result.notes = notes ?? null
  }

  if (Object.keys(result).length === 0) throw new Error('PAYLOAD_EMPTY')

  return result
}
