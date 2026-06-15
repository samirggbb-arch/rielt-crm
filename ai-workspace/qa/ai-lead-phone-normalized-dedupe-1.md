# AI lead phone-normalized dedupe — QA (AI-LEAD-PHONE-NORMALIZED-DEDUPE-1)

**Status:** ✅ done on `dev`. Lead dedupe now matches existing clients across equivalent Russian phone formats
(`+7` / `8` / `7` / 10-digit / spaces / brackets), so the AI Operator no longer creates duplicate clients because
of phone formatting. Deterministic (cost = 0, ledger untouched), **no schema change**, no bot change.

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/auth/AI-billing/
provider change. **No Prisma schema / migration** (no `normalizedPhone` column). Deterministic & local — no AI
provider call, no `ai_usage_ledger` row. Existing deterministic + AI-fallback lead dedupe and task/deal/multi-
intent/context flows all preserved (bot 347/347 unchanged).

## Root cause
`searchClientsForChat` returns **masked** phones and searches via `listClients({ search })`, which does a Postgres
substring `ilike` on the raw stored value. So a query `+79173003003` would NOT match a client stored as
`8 917 300 30 03` or `+7 917 300 30 03` (spaces) — equivalent numbers in different formats missed each other.
Because the bot only ever receives **masked** phones, it can't compare normalized values client-side — the fix
must live where the raw phones live: the backend search.

## Normalization rules (canonical key = 11 digits starting `7`)
| Input | Canonical |
|---|---|
| `+7 917 300 30 03`, `8 917 300 30 03`, `7 917 300 30 03`, `917 300 30 03`, `+79173003003`, `89173003003`, `8 (917) 300-30-03` | `79173003003` |
- 11 digits starting `7` or `8` → `7` + last 10.
- 10 digits → `7` + the 10 (RU national number).
- Anything else (US `+1…`, <10 / >11 digits, non-numeric) → **null** → NOT normalizable → caller keeps the
  existing name/substring behavior (no false matches on foreign numbers).

## Architecture (selected) — backend search authority, no schema, no bot change
- **NEW `backend/src/utils/phone.ts`** (PURE): `normalizeRuPhone(raw)` (canonical key) + a pure
  `matchClientsByNormalizedPhone(clients, queryPhone)` (returns the user's clients whose stored phone normalizes
  to the query's key). No I/O, no provider, no ledger.
- **`backend/src/services/telegram.service.ts` → `searchClientsForChat`**: when the query normalizes to a RU
  phone, it loads the **user-scoped** clients (`prisma.client.findMany({ where: { userId } })`), takes the
  normalized matches **first** (phone beats name), then appends the existing name/substring `listClients` results,
  deduped by id, capped at 6 (unchanged response contract `{ id, fullName, phoneMasked }`).
- **Why backend-only:** the bot receives masked phones, so normalization can only be correct server-side; doing it
  in the ONE search endpoint fixes BOTH the deterministic and AI-fallback lead dedupe paths at once, with no
  divergence and no bot change. **Avoided:** a `normalizedPhone` schema column/migration, a client-search refactor,
  frontend changes, any AI call.

## Implementation — deterministic & AI-fallback paths
Both lead paths already dedupe via the shared `telegram-bot/src/leadDedupe.js` → `/bot/clients/search` (phone
first, then name). That endpoint now performs the **normalized exact-phone match**, so:
- **Phone match (highest priority)** — incoming phone (any RU format) is normalized and compared to each stored
  phone's normalized form; an exact key match wins over name.
- **Single normalized match** → existing client linked → confirmation attaches a follow-up (no duplicate).
- **Multiple normalized matches** → the bot receives >1 candidate → existing reusable client **ambiguity** (no
  silent pick).
- **No phone match / unsupported number** → falls back to the existing name dedupe, then the normal new-lead draft
  — unchanged behavior.

## AI cost / ledger
No AI calls added or changed. Provider/gateway/ledger/admin-finance untouched. The whole feature is deterministic
string normalization + a user-scoped DB read → cost = 0.

## Files changed
Backend: `backend/src/utils/phone.ts` (new), `backend/src/services/telegram.service.ts` (import + normalized
matching in `searchClientsForChat`), `backend/test/phone-normalize.test.ts` (new),
`backend/test/telegram-phone-dedupe.contract.test.ts` (new). + this QA note. **No bot/frontend/schema files.**

## Tests
- `npm --prefix backend run build` → clean (tsc). `npm --prefix backend test` → **1965/1965** (+15: 12 unit cases —
  all RU format variants → one key, unsupported → null, +7↔8↔7↔10-digit cross-matches, phone-beats-name,
  multiple→all, no-match→fallback, null/garbage stored skipped; +3 contract — util purity, search normalized +
  user-scoped + phone-first, no schema column).
- `npm --prefix telegram-bot test` → **347/347** (no bot change; deterministic + AI-fallback dedupe still green).
- `npm --prefix telegram-bot run typecheck` → clean. `git diff --check` → clean.

## Manual QA (Telegram; local seeded env — existing client "Тимур" stored with ONE phone in ANY format)
- **A** «Тимур Закиров +7 917 300 30 03 хочет аренду до 90к» → matches the existing Тимур even if stored as
  `8 917…` → existing-client draft, **no duplicate**.
- **B** «Тимур Закиров 8 917 300 30 03 хочет аренду до 90к» → matches even if stored as `+7…`.
- **C** «Тимур 9173003003 ищет аренду» → matches the existing `+7…` client (10-digit safely normalized).
- **D** «Азат +7 999 111 22 33 ищет студию» → no normalized match → **normal new-lead draft**.

## Limitations
- **In-memory match over up to 1000 user-scoped clients** (no `normalizedPhone` column → no indexed lookup). Fine
  for an MVP realtor; a user with >1000 clients could miss a match beyond the cap — revisit with an indexed
  normalized column if needed (explicitly out of scope per the schema rule).
- **Russian numbers only** — international formats are intentionally left as-is (return null → existing behavior),
  to avoid wrong cross-country matches.
- Phone match requires the incoming number to be a parseable RU phone; otherwise name dedupe applies as before.

## Follow-up tasks
- **AI-DEAL-DISAMBIGUATION-BY-PROPERTY-1**, **AI-PROPERTY-MATCHING-1**, **AI-PERSISTENT-CONTEXT-MEMORY-1**.
- **TELEGRAM-AI-LEVEL2-COMPLETION-QA-1** — full Level-2 acceptance pass before the dev→main rollout.
- (Optional) indexed `normalizedPhone` column if client volumes grow beyond the in-memory cap.
