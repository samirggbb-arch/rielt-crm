/**
 * Comisio 2.0 shared page primitives.
 *
 * Status: ARCH-REFACTOR-1A — canary migration on /app/clients only.
 * Other pages (Deals/Tasks/Properties/Calendar/Settings/Integrations) still
 * use the raw dk-* / cl-* / tk-* / pr-* / cal-* / st-* / in-* class JSX
 * directly. Migrate them in follow-up blocks (ARCH-REFACTOR-1A.x).
 *
 * Visuals come from existing CSS classes in `frontend/src/index.css`. These
 * components are thin wrappers — they do not introduce a new styling system.
 *
 * LiquidCard / LiquidRow are intentionally deferred to ARCH-REFACTOR-1E.
 */

export { PageHead } from './PageHead'
export { GlassControlCluster } from './GlassControlCluster'
export { KpiStrip, KpiCube } from './KpiStrip'
export { InsightBanner } from './InsightBanner'
export { FilterTabs, type FilterTabItem } from './FilterTabs'
export { ViewSwitch, type ViewSwitchOption } from './ViewSwitch'

// Modal primitives (ARCH-REFACTOR-1B foundation).
export {
  ModalShell,
  ConfirmDialog,
  ActionSheet,
  type ModalShellSize,
  type ModalShellTone,
  type ConfirmTone,
  type ActionSheetItem,
  type ActionSheetTone,
} from './modal'
