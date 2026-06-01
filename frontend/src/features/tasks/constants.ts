/**
 * Tasks feature constants — shared label maps.
 *
 * NOTE: Visual maps for status/priority badges intentionally stay local:
 *  - `STATUS_BADGE_CLASS` / `PRIORITY_BADGE_CLASS` in TasksPage use the
 *    `tk-badge` custom CSS layer (page-specific).
 *  - `STATUS_TONE` in TaskQuickView uses `cm-tone-*` semantic tones.
 * Centralizing them here would couple two different visual systems.
 */

import type { TaskPriority, TaskStatus } from '@/types/task'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  done: 'Готово',
  cancelled: 'Отменена',
}

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
}

/** Stable option list for `<select>` / pill groups choosing a priority. */
export const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: PRIORITY_LABELS.low },
  { value: 'medium', label: PRIORITY_LABELS.medium },
  { value: 'high', label: PRIORITY_LABELS.high },
]
