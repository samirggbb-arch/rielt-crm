/**
 * Deals feature constants — shared label and tone maps.
 *
 * NOTE: DealsKanbanPage intentionally keeps its own STAGE_LABELS variant
 * because the kanban surface uses different Russian word forms
 * ("Предложение" vs "Офер", "Закрыта" vs "Закрыто"). Do not centralize that
 * map here without a UX decision — these are intentional context-specific
 * labels, not duplicates.
 */

import type { DealShowingResult, DealShowingUpdateStatus, DealStage, DealType } from '@/types/deal'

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
