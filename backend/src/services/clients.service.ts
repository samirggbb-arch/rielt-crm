import prisma from '../utils/prisma'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import type { Prisma } from '@prisma/client'

type ClientStatus = 'Hot' | 'Warm' | 'Cold' | 'Closed'
type ClientSortBy = 'fullName' | 'createdAt' | 'status' | 'budget'
type SortOrder = 'asc' | 'desc'

type ClientRow = {
  id: string
  user_id: string
  full_name: string
  phone: string
  email: string
  status: ClientStatus
  budget: number | null
  notes: string | null
  created_at: string
  updated_at: string
}

interface ListParams {
  userId: string
  page: number
  limit: number
  status?: ClientStatus
  search?: string
  sortBy: ClientSortBy
  sortOrder: SortOrder
}

const SUPABASE_SORT_COLUMNS: Record<ClientSortBy, keyof ClientRow> = {
  fullName: 'full_name',
  createdAt: 'created_at',
  status: 'status',
  budget: 'budget',
}

const PRISMA_SORT_FIELDS: Record<ClientSortBy, 'fullName' | 'createdAt' | 'status' | 'budget'> = {
  fullName: 'fullName',
  createdAt: 'createdAt',
  status: 'status',
  budget: 'budget',
}

function mapClientRow(row: ClientRow) {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    status: row.status,
    budget: row.budget ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function listClients({ userId, page, limit, status, search, sortBy, sortOrder }: ListParams) {
  const supabaseAdmin = getSupabaseAdmin()

  if (isSupabaseConfigured() && supabaseAdmin) {
    let query = supabaseAdmin
      .from('clients')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order(SUPABASE_SORT_COLUMNS[sortBy], { ascending: sortOrder === 'asc', nullsFirst: false })

    if (status) query = query.eq('status', status)
    if (search) query = query.or(`full_name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`)

    const from = (page - 1) * limit
    const to = from + limit - 1
    const { data, error, count } = await query.range(from, to)
    if (error) throw error

    return {
      data: (data as ClientRow[]).map(mapClientRow),
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit),
      },
    }
  }

  const where: Prisma.ClientWhereInput = { userId }

  if (status) where.status = status
  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ]
  }

  const [data, total] = await Promise.all([
    prisma.client.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { [PRISMA_SORT_FIELDS[sortBy]]: sortOrder },
    }),
    prisma.client.count({ where }),
  ])

  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
}

export async function getClient(id: string, userId: string) {
  const supabaseAdmin = getSupabaseAdmin()

  if (isSupabaseConfigured() && supabaseAdmin) {
    const { data, error } = await supabaseAdmin
      .from('clients')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single()

    if (error || !data) throw new Error('NOT_FOUND')
    return mapClientRow(data as ClientRow)
  }

  const client = await prisma.client.findFirst({ where: { id, userId } })
  if (!client) throw new Error('NOT_FOUND')
  return client
}

export async function createClient(userId: string, data: {
  fullName: string
  phone: string
  email: string
  status: ClientStatus
  budget?: number | null
  notes?: string | null
}) {
  const supabaseAdmin = getSupabaseAdmin()

  if (isSupabaseConfigured() && supabaseAdmin) {
    const { data: client, error } = await supabaseAdmin
      .from('clients')
      .insert({
        user_id: userId,
        full_name: data.fullName,
        phone: data.phone,
        email: data.email,
        status: data.status,
        budget: data.budget ?? null,
        notes: data.notes ?? null,
      })
      .select('*')
      .single()

    if (error || !client) throw error || new Error('CREATE_FAILED')
    return mapClientRow(client as ClientRow)
  }

  return prisma.client.create({ data: { ...data, userId } })
}

export async function updateClient(id: string, userId: string, data: {
  fullName?: string
  phone?: string
  email?: string
  status?: ClientStatus
  budget?: number | null
  notes?: string | null
}) {
  const supabaseAdmin = getSupabaseAdmin()

  if (isSupabaseConfigured() && supabaseAdmin) {
    const existing = await getClient(id, userId)
    if (!existing) throw new Error('NOT_FOUND')

    const updates: {
      full_name?: string
      phone?: string
      email?: string
      status?: ClientStatus
      budget?: number | null
      notes?: string | null
    } = {}

    if ('fullName' in data) updates.full_name = data.fullName
    if ('phone' in data) updates.phone = data.phone
    if ('email' in data) updates.email = data.email
    if ('status' in data) updates.status = data.status
    if ('budget' in data) updates.budget = data.budget ?? null
    if ('notes' in data) updates.notes = data.notes ?? null

    const { data: client, error } = await supabaseAdmin
      .from('clients')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single()

    if (error || !client) throw error || new Error('UPDATE_FAILED')
    return mapClientRow(client as ClientRow)
  }

  const existing = await prisma.client.findFirst({ where: { id, userId } })
  if (!existing) throw new Error('NOT_FOUND')

  const updates: Prisma.ClientUpdateInput = {}
  if ('fullName' in data) updates.fullName = data.fullName
  if ('phone' in data) updates.phone = data.phone
  if ('email' in data) updates.email = data.email
  if ('status' in data) updates.status = data.status
  if ('budget' in data) updates.budget = data.budget
  if ('notes' in data) updates.notes = data.notes

  return prisma.client.update({ where: { id, userId }, data: updates })
}

export async function deleteClient(id: string, userId: string) {
  const supabaseAdmin = getSupabaseAdmin()

  if (isSupabaseConfigured() && supabaseAdmin) {
    await getClient(id, userId)
    const { error } = await supabaseAdmin
      .from('clients')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)

    if (error) throw error
    return
  }

  const existing = await prisma.client.findFirst({ where: { id, userId } })
  if (!existing) throw new Error('NOT_FOUND')
  await prisma.client.delete({ where: { id, userId } })
}
