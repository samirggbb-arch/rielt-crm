# Demo-ready CRM flow audit (DEMO-READY-CRM-FLOW-1)

**Date:** 2026-06-14 · **Branch:** dev (`469ea71`) · **Type:** product audit (no code change).
**Verdict:** 🟢 **DEMO-READY NOW** for a 5–10 min realtor demo. No 🔴 blockers. The only real gap is
**demo environment quality** (empty data + a rehearsed Telegram scenario), not missing functionality.

---

## Demo script (5–10 min)
1. **Client** — Clients → "Новый клиент" → fill name/phone/email/status/budget → save. Card appears in list. *(Lead captured in 10 seconds.)*
2. **Property** — Properties → pick a category tab (residential/rent/commercial) → "Создать" → address/type/price → save. Filter by category (rent tab now returns real data). *(Object catalogued, categorised.)*
3. **Deal (the hub)** — Deals → "Новая сделка" → **select the client + the property** → dealType + stage + amount → create. *(This is where Comisio shines: one deal links client ↔ property.)*
4. **Task** — open the deal (DealQuickView) → "Создать задачу" (in-context) → e.g. "Позвонить, обсудить показ". Also show standalone Tasks page create + Dashboard FAB. *(Nothing falls through the cracks.)*
5. **Showing** — in the same DealQuickView → "Запланировать показ" (ScheduleShowingModal) → date/time. *(Showing tied to the client+property+deal.)*
6. **Visibility** — DealQuickView shows client contact (+ Telegram badge), property + price, open tasks count, recent showings. Kanban board shows the pipeline; Tasks page groups overdue/today/soon. *(Whole relationship on one card.)*
7. **Telegram / AI value** — in the bot, send a messy lead ("Артур хочет снять 2к до 70, +7…") → AI returns a **confirm-gated draft** → tap ✅ → lead created in CRM; send a vague message → safe clarification (no junk). *(AI turns chat noise into clean CRM records — with mandatory confirmation, never auto-writes.)*
8. **The pitch** — fewer lost leads (Telegram → CRM in one tap), faster follow-up (tasks + showings on every deal), cleaner objects (categorised, filterable), one screen per deal.

---

## Audited flow (what exists today)
- **Relationship model (verified):** `Deal` is the hub — `clientId` (Client?), `propertyId` (Property?), `tasks` (DealTask[]), `showings` (DealShowing[]), `activities`. `CreateDealModal` links a client + a property. `DealQuickView` renders client+property+tasks+showings and hosts in-context "create task" + "schedule showing". Tasks also link `clientId`/`dealId`; standalone task create has a client selector.
- **Telegram AI (prod-live):** `classify-intent` 401-guarded in prod; deterministic lead/task/showing intents + AI fallback; **draft-only, confirm-mandatory** (never writes to CRM without the user's tap).
- **Calendar:** exists, but its "event" create modal makes a **standalone task** (`clientId/dealId: null`) — not linked to a deal/client. Real showings live in the deal flow (`DealShowing`).

## Demo-readiness scoring
| # | Area | Status | Reason / blocker | Smallest task if any |
|---|---|---|---|---|
| 1 | Clients | ✅ | Create modal (verified), list/card, status/contact/budget/notes; links to deal/task | — |
| 2 | Properties | ✅ | Create (category-aware), list/detail/quickview, **category filter incl. rent (now persisted)**, photos; links to deals | edit-category = optional polish |
| 3 | Tasks | ✅ | Create from TasksPage + Dashboard FAB (parity fixed), list/groups, links client/deal, solid error handling | — |
| 4 | Calendar / showings | 🟡 | **Showings demo-able via the deal flow** (ScheduleShowingModal) ✅; the standalone **calendar event = unlinked task** (no client/deal link) — awkward if shown | `SHOWING-CREATE-FLOW-1` / calendar-deal link (defer) |
| 5 | Deals / relationships | ✅ | The strength — deal links client+property+tasks+showings; QuickView shows it all | — |
| 6 | Dashboard | 🟡 | Exists with KPIs; in a **fresh/empty env it looks bare** — fix with seed data, not code | `DEMO-SEED-DATA-1` |
| 7 | Telegram AI | ✅ | Live + safe (confirm-gated). Demo against a **prepared/linked account** (ideally staging) — don't improvise on a cold prod bot | `TELEGRAM-DEMO-SCENARIO-1` (rehearse) |
| 8 | Mobile / responsive | ✅ | ModalShell responsive; mobile passes done | — |
| 9 | Error handling | ✅ | Modals stay open on error + inline errors + double-submit guards (task/client) | — |
| 10 | Sales narrative | ✅ | Coherent client→property→deal→task→showing→dashboard→AI story | — |

## Blockers
- **True 🔴 blockers:** none.
- **Non-blocking polish / demo-quality:**
  - Empty demo env (no data) → biggest perception risk; fix with seed data.
  - Telegram demo needs a rehearsed, pre-linked scenario (don't demo a cold prod bot live).
  - Calendar event isn't deal/client-linked (avoid leaning on the standalone calendar; use the deal-flow showing instead).
  - Property category not editable post-create (optional).

## Recommended next 3 tasks (in order)
1. **DEMO-SEED-DATA-1** — a safe dev/staging seed (a few clients, properties across categories, 1–2 deals with tasks + a showing) so every screen looks alive. *Highest demo-quality lever; zero prod risk.*
2. **TELEGRAM-DEMO-SCENARIO-1** — a rehearsed, documented Telegram AI demo (prepared account, 2–3 scripted messages: messy lead → confirm; vague → clarification) on staging. *Turns the AI "wow" into a reliable, repeatable moment.*
3. **DASHBOARD-DEMO-METRICS-1** (or **PROPERTY-EDIT-CATEGORY-SELECTOR-1**) — make the dashboard read as a real cockpit with seeded data / small metric polish. *Last 10% of polish; lower priority than 1–2.*

## What's safe to show today
Clients, Properties (with category filter incl. rent), Deals (client+property linked) + DealQuickView, Tasks (page + FAB), in-deal showings, and the Telegram AI confirm-gated flow on a **prepared account**.

## What NOT to show yet
- The standalone Calendar as a deal/client-aware scheduler (it's task-based, unlinked).
- A cold/empty environment (seed first).
- Editing a property's category (no selector yet).
- Improvised Telegram messages on a cold prod bot.

## Final recommendation
**Demo now** to a first realtor/agency lead — after a quick `DEMO-SEED-DATA-1` pass and a `TELEGRAM-DEMO-SCENARIO-1` rehearsal. The core CRM + AI value path is real and coherent; the remaining items are environment/rehearsal quality, not product gaps.

## Checks run (no code changed)
`git diff --check` clean · `npm --prefix frontend run build` OK · `npm --prefix backend run build` OK.
