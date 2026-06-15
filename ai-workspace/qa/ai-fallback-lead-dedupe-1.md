# AI fallback lead dedupe — QA (AI-FALLBACK-LEAD-DEDUPE-1)

**Status:** ✅ done on `dev`. The AI fallback lead path now runs the **same** duplicate-prevention as the
deterministic lead flow before any new-client write — via one **shared** dedupe helper. Bot-only, deterministic
(cost = 0, ledger untouched), no schema/migration, no backend source change.

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/schema/migration/
auth/AI-billing/provider change. The existing AI classifier call (backend, balance-gated) is **unchanged** — the
dedupe itself is deterministic & local (the existing `/telegram/bot/clients/search`), so cost = 0 and no
`ai_usage_ledger` row. Deterministic lead dedupe, task/deal/multi-intent/context flows all preserved.

## Root cause
AI-LEAD-DEDUPE-1 added dedupe only to the **deterministic** lead flow (`maybeHandleTextToLead`). The **AI fallback**
lead path (`handleIntakeLead` → `runAiIntentFallback` → injected `createLeadDraft`) built a confirm card on the
**legacy** `aiLeadStates`/`aiConfirmKeyboard` → `/bot/parsed-leads` path **without** searching existing clients —
so an AI-classified "Тимур … +7 917 …" could create a **duplicate** client on confirm.

## AI ledger / provider impact
- **No AI calls added or changed.** The classifier (`classifyIntent` → backend gateway, balance-gated, ledger
  path) is untouched; the fallback still routes through it exactly as before.
- Dedupe = a deterministic call to the existing `/telegram/bot/clients/search` — **cost = 0**, no ledger row, no
  provider, no admin-cost-visibility bypass. No hidden/untracked AI call introduced.

## Architecture (selected) — ONE shared dedupe, no divergent second path
- **NEW `telegram-bot/src/leadDedupe.js`** — `resolveLeadDupeCandidates({ crm, chatId, phone, fullName })`: the
  SINGLE source of the phone-first → name-fallback search over the injected `crm`. Deterministic, never throws
  (transport error → `[]` → safe new-lead path). Used by BOTH lead paths.
- **`telegram-bot/src/bot.js`** — extracted **`sendParseLeadDraft(message, chatId, parsedLead, dupeCandidates)`**:
  the shared confirm-gated `parse_lead` draft builder (single match → link existing client; multiple → client
  ambiguity, allowNone; none → plain new-lead draft). `maybeHandleTextToLead` now = parse → guard →
  `resolveLeadDupeCandidates` → `sendParseLeadDraft` (behaviour identical to before).
- **AI fallback `createLeadDraft` handler** — now runs `resolveLeadDupeCandidates` first; an existing match (1 or
  >1) routes into the SAME `sendParseLeadDraft` (so single → existing-client follow-up, no duplicate; multiple →
  ambiguity); **no match preserves the existing AI fallback card exactly** (no regression).
- **Why:** one dedupe, one draft builder → the deterministic and AI paths cannot diverge. **Avoided:** copy-paste
  dedupe logic, a second dedupe path, any backend/schema change, and any change to the legacy `/lead` AI-parse card
  (which also uses `aiLeadStates`/`aiConfirmKeyboard` and is left intact).

## Implementation
- **Phone dedupe** — tried first (strongest signal); a match short-circuits the name search.
- **Name dedupe** — conservative fallback only when phone finds nothing.
- **Ambiguity** — several matches → reusable `client` ambiguity keyboard (allowNone → user can still create a new
  lead). **Never silently duplicates.**
- **No match** — AI fallback keeps its current new-lead card; deterministic keeps its plain new-lead draft.
- **Confirmation** — nothing writes before ✅. Single existing match → the `parse_lead` executor posts a follow-up
  TASK to the existing client (`/bot/tasks`), never a duplicate `/bot/leads`.
- **Deterministic flow preserved** — same search, same draft, same ambiguity (just relocated into shared helpers).

## Files changed
Bot: `telegram-bot/src/leadDedupe.js` (new), `telegram-bot/src/bot.js` (require + shared `sendParseLeadDraft` +
deterministic refactor + AI-fallback dedupe), `telegram-bot/package.json` (typecheck),
`telegram-bot/test/leadDedupe.test.js` (new). Backend: `backend/test/telegram-inbound-lead.contract.test.ts`
(dedupe assertions follow the shared helper — **test only, no backend source change**). + this QA note.

## Tests
- `npm --prefix telegram-bot test` → **347/347** (+7: phone-first short-circuit, name fallback, multiple→as-is,
  no-match→[], transport-error→[] safe, name-only, defensive missing crm/chatId).
- `npm --prefix telegram-bot run typecheck` → clean (`leadDedupe.js` added).
- `npm --prefix backend test` → **1950/1950** (inbound-lead contract now pins the shared dedupe used by BOTH paths;
  single-owner routing, lead/task/note/showing/deal-update/multi-intent/context contracts all green).
- `git diff --check` → clean. (No backend source changed → no backend build required; the TS contract test
  compiles & passes under the test runner.)

## Manual QA (Telegram; local seeded env — existing client "Тимур" with a phone)
- **A** «Тимур Закиров, номер +7 917 300 30 03, ищет аренду до 90к, центр» → if the deterministic parser doesn't
  own it and AI fallback classifies a lead, the existing Тимур is found → **existing-client `parse_lead` draft**
  (follow-up on confirm), **no duplicate client**.
- **B** «Тимур хочет аренду, бюджет 85-90, район Чистопольская» → single existing Тимур → existing-client draft;
  several Тимур → **ambiguity keyboard** (no write).
- **C** «Азат +7 999 111 22 33 ищет студию до 7 млн» → no match → **normal new-lead draft** (AI fallback card
  preserved), confirm-gated.
- **D** «ну там клиент вроде хотел» → clarification only (unchanged; no name+phone → never a draft).

## Limitations
- Dedupe matches on **search-endpoint** results (substring name / phone as stored). Exact phone-format
  normalisation (e.g. `8…` vs `+7…`) is the next task — **AI-LEAD-PHONE-NORMALIZED-DEDUPE-1**.
- AI-fallback **no-match** leads still use the legacy card/`/bot/parsed-leads` save path (intentionally preserved);
  only the existing-client match routes into the durable `parse_lead` draft.
- Dedupe runs only when the fallback has **name + phone** (its existing hard requirement to draft a lead).

## Follow-up tasks
- **AI-LEAD-PHONE-NORMALIZED-DEDUPE-1** — normalise phone before matching (8↔+7, spaces, brackets).
- **AI-DEAL-DISAMBIGUATION-BY-PROPERTY-1**, **AI-PROPERTY-MATCHING-1**, **AI-PERSISTENT-CONTEXT-MEMORY-1**.
- **TELEGRAM-AI-LEVEL2-COMPLETION-QA-1** — full Level-2 acceptance pass before the dev→main rollout.
