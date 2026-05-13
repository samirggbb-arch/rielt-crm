export type TaskStatus = 'open' | 'in_progress' | 'done' | 'cancelled'
export type TaskPriority = 'low' | 'medium' | 'high'

export interface Task {
  id: string
  userId: string
  dealId: string | null
  clientId: string | null
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  dueAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  client?: {
    id: string
    fullName: string
    phone: string | null
    email: string | null
  } | null
  deal?: {
    id: string
    amount: number
    status: string
  } | null
}

export interface TaskFormData {
  title: string
  description?: string | null
  status?: TaskStatus
  priority: TaskPriority
  dueAt?: string | null
  clientId?: string | null
  dealId?: string | null
}
