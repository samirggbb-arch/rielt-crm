# FE-AI-TELEGRAM-CLARITY-1

**Priority:** P2
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
The AI and Telegram capabilities are the product's differentiators, but they're nearly invisible in the UI. The `WeeklyReportWidget` and "Что важно" strip appear with no explanation, and Telegram's benefits aren't surfaced outside `/app/integrations`. New/paying users won't realize what they're paying for or how to get value.

## Current verified state
- `WeeklyReportWidget` (`frontend/src/features/dashboard/components/WeeklyReportWidget.tsx`) shows AI output with no intro.
- "Что важно" strip present on dashboard, unexplained.
- Telegram setup/benefits only in `/app/integrations` (`IntegrationsPage.tsx`); no dashboard surfacing.
- Telegram mini-app is view-only (no create/edit), which may confuse users about scope.

## Scope
- In-product explainers for AI features (what the weekly report is, how it's generated, that it costs credits) and the "Что важно" strip.
- Clear Telegram value messaging + a path to link from the dashboard.
- Set expectations for the Telegram mini-app's current capabilities.

## Out of scope
- The onboarding flow itself (ONBOARDING-WIZARD-1).
- Building new AI features or Telegram write capabilities.
- Backend changes.

## Implementation plan
1. Add concise tooltips/info banners to the weekly report + "Что важно" strip explaining purpose + credit cost.
2. Add a short Telegram value blurb + "Connect Telegram" CTA reachable from the dashboard.
3. Clarify mini-app scope (view vs edit) where relevant.
4. Keep copy in Russian, consistent with existing UI.

## Acceptance criteria
- AI widgets carry a clear, brief explanation of what they do and that they consume credits.
- A new user can discover and start Telegram linking from the dashboard.
- Mini-app capability expectations are clear.

## Tests / checks
- Visual review on desktop + mobile.
- Copy reviewed for accuracy (matches actual AI behavior + credit model).

## Rollback plan
- Frontend-only copy/UI additions; revert by removing the components. No data impact.

## Risks
- Over-cluttering the dashboard — keep explainers compact/dismissible.
- Copy claiming behavior the backend doesn't do — verify against actual AI flow.

## Dependencies
- Complements ONBOARDING-WIZARD-1.

## Do-not-do list
- ❌ Do not overstate AI capabilities in copy.
- ❌ Do not add backend/schema changes.
- ❌ Do not clutter the dashboard with non-dismissible banners.
