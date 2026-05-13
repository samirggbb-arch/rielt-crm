export type NotificationPrefs = {
  emailNewDeal: boolean
  emailDealComment: boolean
  emailWeeklyDigest: boolean
  pushShowings: boolean
  pushHotClient: boolean
  smsLogin: boolean
  telegramLogin: boolean
}

export type AppModules = {
  dashboard: boolean
  deals: boolean
  clients: boolean
  properties: boolean
  calendar: boolean
  tasks: boolean
  reports: boolean
  integrations: boolean
}

export type SettingsProfile = {
  id: string
  fullName: string
  firstName: string
  lastName: string
  email: string
  phone: string
  position: string
  companyName: string
  city: string
  avatarUrl: string
  currency: string
}

export type TeamMember = {
  id: string
  userId: string
  fullName: string
  email: string
  role: 'owner' | 'admin' | 'agent'
  avatarUrl: string
  isCurrentUser: boolean
}

export type ApiKey = {
  id: string
  name: string
  maskedKey: string
  lastFour: string
  createdAt: string
  revokedAt?: string | null
  token?: string
}

export type PlanSettings = {
  name: string
  price_monthly: number
  currency: string
  active_until: string
  card_last_four: string
  limits: {
    agents: number
    clients: number
    properties: number
    storageGb: number
  }
  storage_used_gb: number
}

export type SettingsResponse = {
  profile: SettingsProfile
  notifications: NotificationPrefs
  modules: AppModules
  plan: PlanSettings
  usage: {
    clients: number
    properties: number
    agents: number
  }
  team: TeamMember[]
  apiKeys: ApiKey[]
}
