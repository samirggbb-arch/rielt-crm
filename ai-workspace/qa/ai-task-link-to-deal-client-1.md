# AI task → client/deal linking — QA (AI-TASK-LINK-TO-DEAL-CLIENT-1)

**Status:** ✅ done on `dev`. Telegram task drafts now attach the client's **sole active deal** (`dealId`),
on top of the already-existing **client** linking. No schema/migration; bot + backend only.

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/schema/auth/
AI-billing/provider change. Reused the existing `/bot/deals/search` + `tasksService.createTask` (which already
validates `assertDealOwned`).

## Root cause / finding
The audit (`...completion-audit-1`) over-reported the gap: **task→client linking was ALREADY implemented** in
`bot.js maybeHandleTextToTask` (searches `/bot/clients/search`; single match → `clientId`; multiple → ambiguity;
no match → unlinked) and persisted via `taskIntent → /bot/tasks → createTaskFromTelegram`. The **only** real gap
was that the task carried no **`dealId`** — the client's active deal wasn't attached.

## Implementation (deal attachment)
- **`telegram-bot/src/bot.js`** (`maybeHandleTextToTask`): after a confident single client match, call
  `/bot/deals/search?q=<client>`; if **exactly one** active deal → attach `dealId` + `dealLabel` to the draft
  (0 or >1 → client only; **never guess** a deal). Search failure is non-fatal (client-only).
- **`telegram-bot/src/taskIntent.js`**: confirm-write body now sends `dealId: p.dealId || null`; preview shows
  `Сделка: <label>`; success line adds "сделка привязана".
- **Backend** `botCreateTask` + `createTaskFromTelegram`: thread `dealId` through to `tasksService.createTask`,
  which **re-validates ownership** (`assertDealOwned`) and persists `DealTask.dealId` (column already exists).

## Behavior matrix
| Case | Message | Result |
|---|---|---|
| A — 1 client, 1 active deal | «Напомни завтра в 18:00 позвонить Тимуру по аренде» | task draft linked to **client + deal**; preview shows both; ✅ persists `clientId`+`dealId` |
| A' — 1 client, 0 or >1 deals | same | linked to **client only** (no deal guess) |
| B — multiple clients | «Напомни позвонить Тимуру» | **ambiguity clarification** (choose client); no silent link / no write |
| C — no client | «Напомни завтра позвонить новому клиенту» | **unlinked** task draft (no new client) — unchanged |
| D — property hint | «…позвонить Тимуру по Чистопольской» | client linked; deal attached **only if exactly one** active deal (hint not yet used to disambiguate — see limitations) |
| E — vague | (unclear) | clarification only, no draft/write — unchanged |

## Files changed
`telegram-bot/src/bot.js`, `telegram-bot/src/taskIntent.js`, `telegram-bot/test/taskIntent.test.js`,
`backend/src/controllers/telegram.controller.ts`, `backend/src/services/telegram.service.ts`,
`backend/test/telegram-text-to-task.contract.test.ts`, + this note.

## Tests
- `npm --prefix telegram-bot test` → **302/302** (added: preview-shows-deal, confirm-sends-dealId; updated the pinned `/bot/tasks` body to include `dealId`).
- `npm --prefix backend test` → **1942/1942** (added: dealId threads bot→controller→service + `assertDealOwned` re-validation).
- `npm --prefix telegram-bot run typecheck` + `npm --prefix backend run build` → clean. `git diff --check` → clean.

## Manual QA (Telegram, on staging or local seeded env — `[DEMO] Тимур Закиров` has an active rent deal)
- **A:** `Напомни завтра в 18:00 позвонить Тимуру по аренде` → draft «Создать задачу?» with **Клиент: Тимур** + **Сделка: Тимур · …** → ✅ → CRM: task linked to the client and the deal (visible on the deal's tasks).
- **B:** `Напомни завтра отправить Тимуру подборку по Чистопольской` → same, deal attached if Тимур has exactly one active deal.
- **C:** `Напомни позвонить Тимуру` → if multiple «Тимур» clients → choose; else linked.
- **D:** `Напомни завтра позвонить новому клиенту` → unlinked task, no new client.

## Limitations / follow-ups
- **Deal search is rent-only** (`searchDealsForChat` returns active rent deals) — tasks for purchase/sale/
  commercial clients link the client but not a deal. Broadening it would change the showing flow's behavior →
  separate task if needed.
- The **property hint** (Case D) is shown as context but **not yet used to disambiguate** which deal when a
  client has several → `AI-DEAL-DISAMBIGUATION-BY-PROPERTY-1` (future).
- Next: **AI-LEAD-DEDUPE-1**, **AI-MULTI-INTENT-DRAFTS-1**, **AI-DEAL-UPDATE-FLOW-1**, **AI-CONTEXT-MEMORY-1**.
