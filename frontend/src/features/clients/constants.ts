/**
 * Clients feature constants — shared label and tone maps.
 *
 * NOTE: `ClientNewPage` uses extended verbose labels ("Горячий · горячий лид")
 * in its onboarding dropdown — that map intentionally stays local to keep
 * onboarding copy independent from list/edit/quickview surfaces.
 */

import type { ClientStatus } from '@/types/client'

export const STATUS_LABELS: Record<ClientStatus, string> = {
  Hot: 'Горячий',
  Warm: 'Тёплый',
  Cold: 'Холодный',
  Closed: 'Закрыт',
}

// CLIENT-DETAIL-PAGE-AUDIT-1 — single source for the status dropdown so the create/edit
// form shows the SAME labels the list/quick-view/detail badges render (the form had its
// own inline copy with a "Теплый"/"Тёплый" ё-mismatch).
export const STATUS_OPTIONS: { value: ClientStatus; label: string }[] = (
  ['Hot', 'Warm', 'Cold', 'Closed'] as ClientStatus[]
).map((value) => ({ value, label: STATUS_LABELS[value] }))

/** cm-tone-* classes for status badges on Comisio 2.0 surfaces. */
export const STATUS_TONE: Record<ClientStatus, string> = {
  Hot: 'cm-tone-rose',
  Warm: 'cm-tone-amber',
  Cold: 'cm-tone-slate',
  Closed: 'cm-tone-green',
}
