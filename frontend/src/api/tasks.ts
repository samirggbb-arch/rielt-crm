import { api } from './axios'
import type { Task, TaskFormData, TaskStatus } from '@/types/task'

export const tasksApi = {
  async getAll(): Promise<Task[]> {
    const res = await api.get<Task[]>('/tasks')
    return res.data
  },

  async create(data: TaskFormData): Promise<Task> {
    const res = await api.post<Task>('/tasks', data)
    return res.data
  },

  async updateStatus(id: string, status: TaskStatus): Promise<Task> {
    const res = await api.patch<Task>(`/tasks/${id}`, { status })
    return res.data
  },

  async update(id: string, data: Partial<TaskFormData>): Promise<Task> {
    const res = await api.patch<Task>(`/tasks/${id}`, data)
    return res.data
  },

  async delete(id: string): Promise<void> {
    await api.delete(`/tasks/${id}`)
  },
}
