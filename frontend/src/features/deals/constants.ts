/**
 * Deals feature constants — shared label and tone maps.
 *
 * NOTE: DealsKanbanPage intentionally keeps its own STAGE_LABELS variant
 * because the kanban surface uses different Russian word forms
 * ("Предложение" vs "Офер", "Закрыта" vs "Закрыто"). Do not centralize that
 * map here without a UX decision — these are intentional context-specific
 * labels, not duplicates.
 */

import type { DealShowingResult, DealShowingUpdateStatus, DealStage, DealStatus, DealTaskPriority, DealType } from '@/types/deal'

// DEMO-READY-CRM-FLOW-1 — single source for deal-task priority labels (the deal detail
// page rendered the RAW key "low/normal/high" in its task list while its own create
// dropdown showed Russian — a raw-enum leak on a core demo surface).
export const DEAL_TASK_PRIORITY_LABELS: Record<DealTaskPriority, string> = {
  low: 'Низкий',
  normal: 'Обычный',
  high: 'Высокий',
}

export interface DealStageColumn {
  stage: DealStage
  label: string
  dot: string
  badge: string
  title: string
}

/**
 * Kanban columns for non-rent deals. Used by DealsKanbanPage (as column
 * definitions) and CreateDealModal (as stage pill list).
 */
export const SALES_COLUMNS: DealStageColumn[] = [
  { stage: 'inquiry',   label: 'Запрос',      dot: 'bg-slate-500',   badge: 'bg-slate-500 text-white',   title: 'Запрос' },
  { stage: 'viewing',   label: 'Показ',       dot: 'bg-amber-500',   badge: 'bg-amber-500 text-white',   title: 'Показ' },
  { stage: 'offer',     label: 'Предложение', dot: 'bg-[var(--c-accent)]', badge: 'bg-[var(--c-accent)] text-white', title: 'Предложение' },
  { stage: 'closed',    label: 'Закрыта',     dot: 'bg-emerald-500', badge: 'bg-emerald-500 text-white', title: 'Закрыта' },
  { stage: 'cancelled', label: 'Отменена',    dot: 'bg-rose-500',    badge: 'bg-rose-500 text-white',    title: 'Отменена' },
]

/** Kanban columns for rent deals. */
export const RENT_COLUMNS: DealStageColumn[] = [
  { stage: 'new_lead',  label: 'Новый лид', dot: 'bg-slate-500',   badge: 'bg-slate-500 text-white',   title: 'Новый лид' },
  { stage: 'call',      label: 'Созвон',    dot: 'bg-cyan-500',    badge: 'bg-cyan-500 text-white',    title: 'Созвон' },
  { stage: 'viewing',   label: 'Показ',     dot: 'bg-amber-500',   badge: 'bg-amber-500 text-white',   title: 'Показ' },
  { stage: 'thinking',  label: 'Думает',    dot: 'bg-violet-500',  badge: 'bg-violet-500 text-white',  title: 'Думает' },
  { stage: 'documents', label: 'Документы', dot: 'bg-[var(--c-accent)]', badge: 'bg-[var(--c-accent)] text-white', title: 'Документы' },
  { stage: 'contract',  label: 'Договор',   dot: 'bg-indigo-600',  badge: 'bg-indigo-600 text-white',  title: 'Договор' },
  { stage: 'move_in',   label: 'Заселён',   dot: 'bg-emerald-500', badge: 'bg-emerald-500 text-white', title: 'Заселён' },
  { stage: 'rejected',  label: 'Отказ',     dot: 'bg-rose-500',    badge: 'bg-rose-500 text-white',    title: 'Отказ' },
]

/**
 * Map fine-grained pipeline stage to coarse persisted status. Used by
 * DealsKanbanPage (drag-drop persistence) and CreateDealModal (deal create
 * payload).
 */
export function statusFromStage(stage: DealStage): DealStatus {
  if (stage === 'new_lead' || stage === 'call') return 'inquiry'
  if (stage === 'thinking') return 'viewing'
  if (stage === 'documents' || stage === 'contract') return 'offer'
  if (stage === 'move_in') return 'closed'
  if (stage === 'rejected') return 'cancelled'
  return stage
}

export const DEAL_TYPE_LABELS: Record<DealType, string> = {
  purchase: 'Покупка',
  sale: 'Продажа',
  rent: 'Аренда',
  commercial: 'Коммерция',
}

/**
 * Compact stage labels used in QuickViews / detail badges. The kanban
 * column titles live in `DealsKanbanPage` and use different wording.
 */
export const STAGE_LABELS_COMPACT: Record<DealStage, string> = {
  inquiry: 'Запрос',
  viewing: 'Показ',
  offer: 'Офер',
  closed: 'Закрыто',
  cancelled: 'Отменено',
  new_lead: 'Новый лид',
  call: 'Созвон',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  rejected: 'Отказ',
}

export const STAGE_COLORS: Record<DealStage, string> = {
  inquiry: 'cm-tone-slate',
  viewing: 'cm-tone-amber',
  offer: 'cm-tone-accent',
  closed: 'cm-tone-green',
  cancelled: 'cm-tone-rose',
  new_lead: 'cm-tone-slate',
  call: 'cm-tone-cyan',
  thinking: 'cm-tone-violet',
  documents: 'cm-tone-accent',
  contract: 'cm-tone-indigo',
  move_in: 'cm-tone-green',
  rejected: 'cm-tone-rose',
}

export const SHOWING_RESULT_LABELS: Record<DealShowingResult, string> = {
  planned: 'Запланирован',
  liked: 'Понравилось',
  not_liked: 'Не подошло',
  thinking: 'Думает',
  offer: 'Офер',
}

export const SHOWING_RESULT_COLORS: Record<DealShowingResult, string> = {
  planned: 'cm-tone-slate',
  liked: 'cm-tone-green',
  not_liked: 'cm-tone-rose',
  thinking: 'cm-tone-amber',
  offer: 'cm-tone-accent',
}

/**
 * Update-status set used by ShowingQuickView — superset of result keys with
 * post-completion states. Tone for `planned` is intentionally `cm-tone-accent`
 * here (vs `cm-tone-slate` in SHOWING_RESULT_COLORS) to match the existing
 * ShowingQuickView visual.
 */
export const SHOWING_UPDATE_STATUS_LABELS: Record<DealShowingUpdateStatus | DealShowingResult, string> = {
  planned: 'Запланирован',
  liked: 'Понравилось',
  not_liked: 'Не подошло',
  thinking: 'Думает',
  offer: 'Офер',
  completed: 'Проведён',
  cancelled: 'Отменён',
}

export const SHOWING_UPDATE_STATUS_COLORS: Record<DealShowingUpdateStatus | DealShowingResult, string> = {
  planned: 'cm-tone-accent',
  liked: 'cm-tone-green',
  not_liked: 'cm-tone-rose',
  thinking: 'cm-tone-amber',
  offer: 'cm-tone-accent',
  completed: 'cm-tone-green',
  cancelled: 'cm-tone-slate',
}

/** Stable option list for `<select>` / pill groups choosing a showing result. */
export const SHOWING_RESULT_OPTIONS: { value: DealShowingResult; label: string }[] = [
  { value: 'planned', label: SHOWING_RESULT_LABELS.planned },
  { value: 'liked', label: SHOWING_RESULT_LABELS.liked },
  { value: 'not_liked', label: SHOWING_RESULT_LABELS.not_liked },
  { value: 'thinking', label: SHOWING_RESULT_LABELS.thinking },
  { value: 'offer', label: SHOWING_RESULT_LABELS.offer },
]
