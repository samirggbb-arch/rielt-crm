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

/** cm-tone-* classes for status badges on Comisio 2.0 surfaces. */
export const STATUS_TONE: Record<ClientStatus, string> = {
  Hot: 'cm-tone-rose',
  Warm: 'cm-tone-amber',
  Cold: 'cm-tone-slate',
  Closed: 'cm-tone-green',
}
