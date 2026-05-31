export type DealStatus = 'inquiry' | 'viewing' | 'offer' | 'closed' | 'cancelled'
export type DealType = 'purchase' | 'sale' | 'rent' | 'commercial'
export type DealStage = DealStatus | 'new_lead' | 'call' | 'thinking' | 'documents' | 'contract' | 'move_in' | 'rejected'
export type DealTaskPriority = 'low' | 'normal' | 'high'
export type DealShowingResult = 'planned' | 'liked' | 'not_liked' | 'thinking' | 'offer'
export type DealShowingUpdateStatus = 'planned' | 'completed' | 'cancelled'
export type RentAction = 'schedule_showing' | 'showing_liked' | 'ready_deposit' | 'to_contract' | 'move_in' | 'reject'

export interface DealClient {
  id: string
  fullName: string
  phone: string
  email: string
}

export interface DealProperty {
  id: string
  address: string
  price: number
  propertyType?: string | null
  listingCategory?: string | null
}

export interface DealTask {
  id: string
  dealId: string
  title: string
  dueDate: string | null
  status: 'open' | 'done'
  priority: DealTaskPriority
  createdAt: string
  completedAt: string | null
}

export interface DealActivity {
  id: string
  dealId: string
  type: string
  title: string
  payload: Record<string, unknown>
  createdAt: string
}

export interface DealShowing {
  id: string
  dealId: string
  clientId: string | null
  propertyId: string | null
  scheduledAt: string
  result: DealShowingResult
  notes: string | null
  createdAt: string
}

export interface DealRentDetails {
  moveInDate?: string
  leaseTerm?: string
  monthlyBudget?: string | number
  deposit?: string | number
  commissionPayer?: string
  residents?: string
  pets?: string
  children?: string
  documentsStatus?: string
  tenantDecision?: string
}

export interface Deal {
  id: string
  userId: string
  title: string
  dealType: DealType
  clientId: string
  propertyId: string | null
  amount: number
  commissionPercent: number | null
  commissionAmount: number | null
  status: DealStatus
  pipelineStage: DealStage
  probability: number
  expectedCloseDate: string | null
  closedAt: string | null
  lostReason: string | null
  rentDetails: DealRentDetails
  notes: string | null
  createdAt: string
  updatedAt: string
  client: DealClient | null
  property: DealProperty | null
  tasks: DealTask[]
  activities: DealActivity[]
  showings: DealShowing[]
}

export interface DealFormData {
  title?: string | null
  dealType?: DealType
  clientId: string
  propertyId?: string | null
  amount: number
  commissionPercent?: number | null
  status: DealStatus
  pipelineStage?: DealStage
  probability?: number
  expectedCloseDate?: string | null
  lostReason?: string | null
  rentDetails?: DealRentDetails
  notes?: string | null
}

export interface DealTaskFormData {
  title: string
  dueDate?: string | null
  priority?: DealTaskPriority
}

export interface DealShowingFormData {
  scheduledAt: string
  result?: DealShowingResult
  notes?: string | null
}

export interface RentActionFormData {
  action: RentAction
  scheduledAt?: string | null
  notes?: string | null
  reason?: string | null
}

export interface PropertySelectOption {
  id: string
  address: string
  price: number
  status: string
}
