# AI context memory — QA (AI-CONTEXT-MEMORY-1)

**Status:** ✅ done on `dev`. In a multi-action message, a follow-up task segment that refers back with a
pronoun ("позвони **ему**", "по нему", "по этой сделке") now inherits the client (and sole active deal)
established by the lead segment — still **confirm-gated**, **bot-only**, **deterministic** (no AI call, no
ledger row, no schema/migration/endpoint change).

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/schema/auth/
AI-billing/provider change. Single-owner pipeline and single-intent flows **unchanged**. Context resolution is
**deterministic & local**: cost = 0, `ai_usage_ledger` untouched (no provider call added).

## Root cause (from AI-MULTI-INTENT-DRAFTS-1 follow-up)
Multi-intent split each segment and ran the existing parsers independently, but there was **no cross-segment
context**: "Тимур Закиров +7 917 … снять 2к. Завтра в 18:00 позвони **ему**." → the lead linked Тимур, but the
task segment "позвони ему" had no name → the task draft was created **unlinked** ("ему" unresolved).

## Architecture chosen — pure detector + same-message context resolver, additive
- **NEW `telegram-bot/src/contextMemory.js`** (PURE): `hasContextReference(text)` — a word-boundary-guarded
  Unicode regex matching back-references (`ему/ей(же)`, `по нему/ней`, `этому клиенту/лиду`, `по этой сделке`,
  `туда же`, `тот же объект`). No network, no state, no side effects.
- **`telegram-bot/src/bot.js`** — `resolveSameMessageContext(chatId, multiActions)`: finds the **lead** segment,
  re-parses it (`parseLeadText`), and looks up an **existing** client via the safe `/telegram/bot/clients/search`
  (phone first, then name). Returns `{clientId, clientName, dealId, dealLabel}` **only** on a single confident
  match (0 or >1 → `null`); attaches the **sole** active deal via `/telegram/bot/deals/search` (0 or >1 → client
  only). **Never invents a clientId.** The multi-intent dispatch resolves this once and passes it into the task
  handler.
- **`maybeHandleTextToTask(message, chatId, text, context = null)`** — after resolving its **own** client, if it
  found none **AND** the segment `hasContextReference(text)` **AND** a same-message context exists, it inherits
  `clientId/clientName/dealId/dealLabel`. The inherited deal is reused directly (the own-client deal search is now
  gated `if (clientId && !dealId)`). Otherwise behaviour is byte-identical to before.
- **Why:** reuses every parser, the safe search endpoints, the draft store and confirm cards. No AI call, no
  schema, no new endpoint, and zero change to single-intent / single-owner paths.

## Safety invariants (Rule 8 etc.)
- **Explicit name wins** — the task handler resolves its own `clientNameGuess` first; context is a **fallback**
  only when no own client was found. "Тимур хочет аренду. Позвони **Азату**." → task is about **Азат** (его имя
  разрешается само), context never overrides it.
- **Existing client only** — context = a single confident match against the user's own clients; we never fabricate
  an id, never link on 0 or >1 matches.
- **Deal only when unambiguous** — sole active deal attached; 0 or >1 → client-only (never guess a deal).
- **Confirm-gated** — context only enriches the draft payload; nothing writes before ✅.
- **Pronoun-gated** — inheritance requires an actual back-reference token; a no-pronoun task never inherits.

## Behavior matrix
| Case | Message | Result |
|---|---|---|
| A — lead + task, pronoun | «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к на Чистопольской. Завтра в 18:00 позвони **ему**.» | two drafts: lead (dedupe) + task; the **task draft links Тимур** (+ his sole active deal) via inherited context |
| B — context reused | (within A) "Завтра в 18:00 позвони ему" | uses Тимур's context (not a new/blank client) |
| C — explicit overrides | «Тимур … снять 2к. Завтра позвони **Азату**.» | task about **Азат** (own-name resolution wins; context ignored) |
| D — pronoun, no safe context | «Завтра в 18:00 позвони ему.» alone (single intent) | single-owner task, **no** unsafe link (no lead segment → no context) |
| E — vague | «ну там клиент вроде что-то хотел» | clarification only (unchanged) |
| ambiguous client | lead name matches >1 existing client | no context (>1 → null) → task stays unlinked (never silent wrong link) |

## Files changed
`telegram-bot/src/contextMemory.js` (new), `telegram-bot/src/bot.js` (require + `resolveSameMessageContext` +
task-handler context inheritance + multi-dispatch wiring), `telegram-bot/package.json` (typecheck),
`telegram-bot/test/contextMemory.test.js` (new), and the 4 backend source-scan contract tests whose
task-handler anchor needed to tolerate the new optional `context` param
(`telegram-update-client`, `telegram-create-showing`, `telegram-add-note`, `telegram-inbound-lead`), + this note.

## Tests
- `npm --prefix telegram-bot test` → **319/319** (+7: pronoun/«по нему»/«этому клиенту»/«туда же» detected,
  explicit-name & no-pronoun → false, word-boundary no-false-positive, empty/non-string safe).
- `npm --prefix backend test` → **1943/1943** (single-owner + per-intent ordering contracts intact; task anchor
  re-pinned to tolerate the optional `context` param — pipeline order unchanged: task→lead→note→showing→update→AI).
- `npm --prefix telegram-bot run typecheck` → clean (`contextMemory.js` added). `git diff --check` → clean.

## Manual QA (Telegram; local seeded env)
- **A** «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к на Чистопольской. Завтра в 18:00 позвони ему.» →
  «Я нашёл несколько действий…» + lead/existing-client draft + a **task draft showing Клиент: Тимур** (and
  Сделка: … if he has exactly one active deal). Confirm each.
- **C** «Тимур … снять 2к. Завтра позвони Азату.» → task draft references **Азат** (or asks to pick if Азат is
  ambiguous), never Тимур.
- **D** «Завтра в 18:00 позвони ему.» (alone) → ordinary task draft, **unlinked** (no context to inherit).
- **E** «ну там клиент вроде что-то хотел» → clarification only.

## Limitations / follow-ups
- **Same-message only** — context lives within one Telegram message (the multi-intent split). Cross-message
  ("позвони ему" sent a minute later) is **out of scope** → `AI-PERSISTENT-CONTEXT-MEMORY-1` (recent-message memory).
- Context flows into **task** segments only (the documented acceptance case); lead/showing keep their own resolution.
- Pronoun lexicon is a conservative deterministic set; unusual phrasings fall back to no-inheritance (safe).
- Next backlog: **AI-DEAL-UPDATE-FLOW-1**, **AI-PERSISTENT-CONTEXT-MEMORY-1**, **AI-FALLBACK-LEAD-DEDUPE-1**,
  **AI-LEAD-PHONE-NORMALIZED-DEDUPE-1**, **AI-PROPERTY-MATCHING-1**, and a dev→main rollout of the Level-2 chain.
