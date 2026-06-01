/**
 * Comisio modal primitives.
 *
 * Status: ARCH-REFACTOR-1B — foundation only. ModalShell is in use by
 * GoogleSyncModal and CreateEventModal (canaries). ConfirmDialog and
 * ActionSheet are exported but not yet adopted at existing callsites.
 *
 * Migration order (per architecture doc §9):
 *   1. GoogleSyncModal       ← canary in 1B
 *   2. CreateEventModal      ← canary in 1B
 *   3. ScheduleShowingModal
 *   4. CreateTaskModal
 *   5. ShowingQuickView
 *   6. TaskQuickView
 *   7. ClientQuickView
 *   8. DealQuickView
 *   9. CreateDealModal
 *  10. CreatePropertyModal
 */

export { ModalShell, type ModalShellSize, type ModalShellTone } from './ModalShell'
export { ConfirmDialog, type ConfirmTone } from './ConfirmDialog'
export { ActionSheet, type ActionSheetItem, type ActionSheetTone } from './ActionSheet'
