# Task-create modal — Dashboard/FAB parity QA (TASK-CREATE-MODAL-DASHBOARD-PARITY-1)

**Status:** ✅ done on `dev` (frontend-only; no backend/schema/migration/env change).

## Mismatch that existed
`TASK-CREATE-MODAL-1` (`290ec18`) fixed `CreateTaskPanel` to **stay open on API error** (await `onCreate`,
re-throw from the caller). The TasksPage path opted in, but the **DashboardLayout host modal** (opened from
the FloatingActionButton) did NOT: `createTaskFromHostModal` handled errors itself with a `showToast(...)`
+ `setCreateTaskOpen(false)` on success, and was wired as `onCreate={(data) => void createTaskFromHostModal(data)}`.
Because the panel now awaits `onCreate`, the `void` wrapper resolved immediately → the modal **closed + toasted
on error** instead of staying open with an inline error.

Other task-create entry points were checked and are out of scope / already correct:
- `features/deals/components/CreateTaskModal.tsx` (deal-scoped) — already awaits + inline `dm-error` + double-submit guard. ✅
- `ClientQuickView` / `DealQuickView` / `calendar/CreateEventModal` — separate quick-actions, not the Dashboard/FAB task modal. Untouched.

## What changed (1 file)
`frontend/src/components/layout/DashboardLayout.tsx`:
- `createTaskFromHostModal`: on success → `tasks-changed` + `refreshBadges()` (the panel closes via `onClose`);
  on error → **re-throw** (removed the `showToast` catch + the optimistic `setCreateTaskOpen(false)`).
- Wiring: `onCreate={createTaskFromHostModal}` (removed the `void` wrapper so the promise propagates).
- Removed two now-unused imports (`getApiErrorMessage`, `showToast`).

Net: now matches TasksPage — success closes + refreshes; error keeps the modal open with the inline `dm-error`
and preserved values; submit disabled while saving; double-submit guarded (all owned by `CreateTaskPanel`).

## Checks
`npm --prefix frontend run build` (tsc + vite) → clean. `git diff --check` → clean. Backend not touched.

## Manual QA (by code inspection)
1. FAB → "Создать задачу" opens the host `CreateTaskPanel`. ✓
2. Empty title → inline validation; submit disabled. ✓ (panel)
3. Valid task → created; `tasks-changed` refreshes a mounted TasksPage; badges refresh; modal closes. ✓
4. API error → **modal stays open**, inline error, values preserved (no toast-then-close). ✓
5. Double-click submit → single create (`busy` guard in panel). ✓
6. Cancel → closes, no create. ✓
7. Mobile → `ModalShell` responsive. ✓

## Known limitations / deferred
None. Behaviour is now identical across TasksPage and Dashboard/FAB entry points.
