# Task creation modal — QA note (TASK-CREATE-MODAL-1)

**Status:** ✅ done on `dev` (frontend-only; no backend/schema/migration/env change).

## Finding
A polished `ModalShell`-based task-creation modal ALREADY existed — `CreateTaskPanel`
(`frontend/src/features/tasks/components/CreateTaskPanel.tsx`), opened from the TasksPage
"Новая задача" button + EmptyState, and reused by the FAB/DashboardLayout host modal. No new
modal was built (that would duplicate working code). Backend create API already exists:
`POST /api/tasks` → `tasksApi.create(TaskFormData)` (title required; description/priority/dueAt/
clientId/dealId optional; `status` not settable on create).

## What changed (the real bug)
The modal closed **optimistically** on submit (called `onCreate` then reset + closed without
awaiting), so on API error it had already closed and the error showed only as a page banner.
Fix:
- `CreateTaskPanel` now **awaits** `onCreate`; on success it resets + closes, on error it
  **stays open** with an inline `dm-error` and keeps the entered values for retry.
- Added an empty-title validation message + a `submitting` guard (no duplicate create on
  double-submit; cancel/submit disabled while pending).
- `TasksPage.createTask` now **re-throws** on error so the modal owns the error display.
- Backward-compatible: `onCreate` is `() => void | Promise<void>`; void-returning callers
  (DashboardLayout host modal, FAB trigger) keep their existing behavior.

## Form fields (existing, supported by contract)
title*, note (description), priority, client selector, due date, due time.
**Deferred:** "related property" — tasks link to client/deal only (not property) in the current
contract; no schema change made. The DashboardLayout host modal still toasts on error (could opt
into the same inline-error behavior later — one-line follow-up).

## QA checklist (manual)
1. Empty title → inline "Укажите название задачи"; no submit. ✓ (button also disabled)
2. Valid task → created once; list prepends; "Задача создана"; modal closes. ✓
3. Double-click submit → single create (`submitting` guard). ✓
4. API error → **modal stays open**, inline error, values preserved. ✓ (re-throw path)
5. Cancel → closes, no task created. ✓
6. Mobile width → `ModalShell` responsive. ✓

## Tests run
`npm --prefix frontend run build` (tsc + vite) → clean. Backend not touched.
