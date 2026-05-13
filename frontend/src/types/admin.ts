export type AdminUser = {
  id: string
  email: string
  fullName: string
  companyName: string | null
  avatarUrl: string | null
  createdAt: string
  status: 'active' | 'blocked'
  clientsCount: number
  dealsCount: number
  propertiesCount: number
  openTasksCount: number
}

export type AdminTenant = {
  id: string
  name: string
  ownerEmail: string
  agentsCount: number
  clientsCount: number
  propertiesCount: number
  dealsCount: number
  plan: string
  status: 'active'
  createdAt: string
}

export type AdminAccess = {
  id: string
  email: string
  role: 'superadmin' | 'admin' | 'support' | 'finance'
  isActive: boolean
  source: 'env' | 'database'
  createdAt: string
}

export type AdminOverview = {
  summary: {
    usersCount: number
    clientsCount: number
    dealsCount: number
    propertiesCount: number
    openTasksCount: number
    closedRevenue: number
  }
  users: AdminUser[]
  tenants: AdminTenant[]
  access: AdminAccess[]
  generatedAt: string
}
