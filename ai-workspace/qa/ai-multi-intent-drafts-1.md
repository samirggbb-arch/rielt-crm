# AI multi-intent drafts — QA (AI-MULTI-INTENT-DRAFTS-1)

**Status:** ✅ done on `dev`. One Telegram message containing several actions now prepares a separate
confirm-gated draft per action. **Bot-only** (no backend source / schema / migration / new endpoint).

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/schema/auth/
AI-billing/provider change. The single-owner pipeline is **unchanged** — multi-intent is an additive pre-dispatch.

## Root cause
The inbound pipeline is **single-owner** (one message = one owner; the first matched deterministic handler
STOPS the pipeline). That's a deliberate anti-double-response invariant — but it collapsed genuinely
multi-action messages into a single draft.

## Architecture chosen — Strategy 2 (segment-based), additive
- **NEW `telegram-bot/src/multiIntent.js`** (PURE): splits a message on sentence boundaries and classifies each
  segment with the **existing deterministic parsers** (`parseTextToTask`/`parseLeadText`/`parseShowingText`) —
  **no network, no provider, no side effects**. Returns a per-segment action list ONLY when **≥2 segments map
  to ≥2 DISTINCT high-confidence intents**; otherwise `null`.
- **`telegram-bot/src/bot.js`**: a pre-dispatch in `handleMessage` — if `detectMultiIntentSegments(text)` returns
  actions, it sends «Я нашёл несколько действий — подтвердите нужные ниже:» and runs the **existing handlers**
  (`maybeHandleTextToTask`/`...Lead`/`...Showing`) on each segment (each sends its own confirm card). Anything
  short of a clear multi-action message → the **unchanged single-owner pipeline** (zero regression).
- **Why this strategy:** reuses every parser + handler (no duplicated logic, no handler refactor), reuses the
  draft store (already multi-draft) + per-draft confirm buttons, adds **no AI call**, and preserves single-intent
  exactly. **Avoided:** an AI multi-intent call (riskier) and a build/send-separation refactor of every handler
  (a broad refactor, forbidden).

## High-confidence gates (conservative → no false splits)
- **lead** → name **and** phone parsed · **task** → trigger + **concrete date+time** (`dueAt`) + title ·
  **showing** → date+time + client. A single intent that merely spans two sentences yields ≤1 distinct
  high-confidence intent → **not** multi → single-owner.

## Behavior matrix
| Case | Message | Result |
|---|---|---|
| A — lead + task | «Тимур Закиров +7 917 300 30 03 хочет аренду до 85к на Чистопольской. Завтра в 18:00 позвони ему.» | **two drafts**: lead (dedupe applies) + task (linking applies), each confirm-gated |
| B — context + showing | «Тимур хочет аренду до 85к. Поставь показ завтра в 18:30 Тимуру.» | single-owner (one actionable intent) → showing draft or clarification (lead has no phone → not a 2nd action) |
| C — two tasks (same type) | «Завтра в 18:00 позвони Анне. Завтра в 19:00 позвони Ивану.» | **not** multi (≥2 DISTINCT types required) → single-owner (no over-engineering) |
| D — vague | «ну там клиент вроде что-то хотел» | clarification only (unchanged) |
| single intent | «Напомни завтра в 18:00 позвонить Тимуру» | single-owner task (unchanged) |

## Confirmation / ambiguity / preservation
- Every action is **confirm-gated** (handlers unchanged) — nothing writes before ✅. Multi never auto-writes.
- Each draft has its own id + confirm buttons. **Lead dedupe**, **task client/deal linking**, and **showing deal
  resolution + ambiguity** all keep working (the handlers are reused verbatim).
- If one segment needs clarification (e.g. showing missing a deal), the **other high-confidence actions still get
  their drafts** (independent handler calls — high-confidence actions are not lost).

## Files changed
`telegram-bot/src/multiIntent.js` (new), `telegram-bot/src/bot.js`, `telegram-bot/package.json` (typecheck),
`telegram-bot/test/multiIntent.test.js` (new), `backend/test/telegram-single-owner-routing.contract.test.ts`, + this note.

## Tests
- `npm --prefix telegram-bot test` → **312/312** (+8: lead+task multi, single-task/single-lead/split-single/vague → null, same-type → null, classifier signals, empty input).
- `npm --prefix backend test` → **1943/1943** (single-owner contract intact + multi-intent pre-dispatch wiring scan: runs before the pipeline, reuses handlers, never writes directly).
- `npm --prefix telegram-bot run typecheck` → clean. `git diff --check` → clean.

## Manual QA (Telegram; local seeded env)
- **A** «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к на Чистопольской. Завтра в 18:00 позвони ему.» → «Я нашёл несколько действий…» + a lead/existing-client draft + a task draft; confirm each.
- **B** «Тимур хочет аренду до 85к. Поставь показ завтра в 18:30 Тимуру.» → showing draft (or clarification if deal unresolved); single action.
- **C** «Позвонить Тимуру завтра и отправить подборку по Чистопольской.» → single-owner task (no concrete time on the 2nd clause → not multi).
- **D** «ну там клиент вроде что-то хотел» → clarification only.

## Limitations / follow-ups
- **No cross-segment context**: a pronoun like «позвони **ему**» does not resolve «ему»→Тимур across sentences →
  the task is created **unlinked** → `AI-CONTEXT-MEMORY-1`.
- Only **task/lead/showing** participate in multi (note/update_client run via the single-owner path).
- **≥2 DISTINCT types** required (two tasks aren't split) — intentional, avoids over-segmentation.
- Sentence split is boundary-based (`. ! ? \n`); a period inside text could mis-split (rare; high-confidence
  gates + the distinct-types rule keep it safe — worst case falls back to single-owner).
- Next: **AI-DEAL-UPDATE-FLOW-1**, **AI-CONTEXT-MEMORY-1**, **AI-FALLBACK-LEAD-DEDUPE-1**, **AI-LEAD-PHONE-NORMALIZED-DEDUPE-1**, **AI-PROPERTY-MATCHING-1**.
