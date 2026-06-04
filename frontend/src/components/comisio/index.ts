/**
 * Comisio 2.0 shared primitives.
 *
 * Status:
 *  - ARCH-REFACTOR-1A: page primitives shipped (PageHead, GlassControlCluster,
 *    KpiStrip/KpiCube, InsightBanner, FilterTabs, ViewSwitch).
 *  - ARCH-REFACTOR-1B: modal primitives shipped (ModalShell + ConfirmDialog +
 *    ActionSheet exports; all 10 target modals migrated).
 *  - ARCH-REFACTOR-1E: UI primitives shipped (StatusBadge, NoticeBanner,
 *    EmptyInline, LiquidCard, LiquidRow, Pagination, CopyableToken, FormField,
 *    Toggle). StatusBadge and NoticeBanner have canary callsite migrations;
 *    the rest are exported but not adopted broadly — adopt per page during
 *    feature work or follow-up cleanup.
 *
 * Visuals come from existing CSS classes in `frontend/src/index.css`. These
 * components are thin wrappers — they do not introduce a new styling system.
 */

// Page primitives (1A).
export { PageHead } from './PageHead'
export { GlassControlCluster } from './GlassControlCluster'
export { KpiStrip, KpiCube } from './KpiStrip'
export { InsightBanner } from './InsightBanner'
export { FilterTabs, type FilterTabItem } from './FilterTabs'
export { ViewSwitch, type ViewSwitchOption } from './ViewSwitch'

// Modal primitives (1B).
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

// UI primitives (1E).
export { StatusBadge, type StatusBadgeTone } from './StatusBadge'
export { NoticeBanner, type NoticeBannerTone } from './NoticeBanner'
export { EmptyInline } from './EmptyInline'
export { LiquidCard } from './LiquidCard'
export { LiquidRow } from './LiquidRow'
export { Pagination } from './Pagination'
export { CopyableToken } from './CopyableToken'
export { FormField } from './FormField'
export { Toggle } from './Toggle'

// AI Coins explanation (FLOW-FIX-1D / AI-HINTS-1).
export { AiCoinExplain } from './AiCoinExplain'

// AI icon mark — canonical 5-point star (AI-ICON-CONSISTENCY-1).
export { AiIcon } from './AiIcon'
