# AI lead dedupe — QA (AI-LEAD-DEDUPE-1)

**Status:** ✅ done on `dev`. Telegram lead creation no longer duplicates existing clients.
**Bot-only** (no backend source / no schema / no migration / no new endpoint — reuses `/bot/clients/search`,
`/bot/tasks`, and the `ambiguousLinking` foundation).

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/schema/auth/
AI-billing/provider change. Backend SOURCE unchanged (only a backend contract test was added).

## Root cause
`maybeHandleTextToLead` → `parse_lead` draft → confirm `/bot/leads` **always created a new client+deal**, with
**no existing-client check** — so the same person mentioned again produced a duplicate client.

## Implementation (deterministic lead path)
- **`telegram-bot/src/bot.js`** (`maybeHandleTextToLead`): before drafting, search existing clients via
  `/bot/clients/search` — **phone first, then name**. A confident **single** match sets `clientId`/`clientName`
  on the draft (these align with the `ambiguousLinking` 'client' field, so a *chosen* candidate lands here too).
  **Multiple** matches → reusable ambiguity prompt (`allowNone: true` → user can still create a brand-new lead).
  Search failure is non-fatal (falls back to the normal new-lead path). **None** → existing behavior unchanged.
- **`telegram-bot/src/leadIntent.js`**:
  - Preview: if `clientId` set → **«⚠️ Клиент уже в базе: <name> — дубликат НЕ создаю; создам задачу по заявке»**.
  - Execute: if `clientId` set → **do NOT create a duplicate**; instead POST a confirm-gated **follow-up task**
    to the existing client via `/bot/tasks` (which re-validates `clientId` ownership), titled
    «Новая заявка от <name>: <intent>, <budget>, <area>». Never overwrites client name/phone/fields.
    Else → unchanged `/bot/leads` create.

## Dedupe rules / decision
- **Default = use existing client, never duplicate.** On a match, confirmation attaches a **follow-up task**
  (the safe, additive action) — it does **not** overwrite client fields or silently create a deal.
- **Phone vs name:** phone is tried first, but `searchClientsForChat` returns **masked** phones and the backend
  search is a substring `ilike` — so **phone-exact matching is unreliable across formats** (e.g. stored
  «+7 (917) …» vs message «+7 917 …»). **Name-based dedupe is the reliable path** today (and covers the demo
  client `[DEMO] Тимур Закиров`). See limitations.
- **Ambiguity:** multiple matches → ask; «none» → new lead. Never a silent wrong link / silent duplicate.

## Behavior matrix
| Case | Message | Result |
|---|---|---|
| A — phone/name single match | «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к» | «Клиент уже в базе: Тимур» → confirm → **follow-up task** on the client; **no duplicate** |
| B — single name match, no phone | «Тимур хочет аренду до 85к» | same (linked) |
| C — same phone, new details | «Тимур +7… поднял бюджет до 90к» | no duplicate; follow-up task captures the new request (no field overwrite) |
| D — no match | «Азат +7 999 111 22 33 ищет студию» | **new lead** draft (unchanged) |
| E — ambiguous name | «Тимур хочет аренду» (≥2 Тимур) | ambiguity prompt, no write until chosen |
| F — vague | «ну там клиент вроде хотел» | clarification only (unchanged) |

## Files changed
`telegram-bot/src/bot.js`, `telegram-bot/src/leadIntent.js`, `telegram-bot/test/leadIntent.test.js`,
`backend/test/telegram-inbound-lead.contract.test.ts`, + this note.

## Tests
- `npm --prefix telegram-bot test` → **304/304** (+2: dedupe preview, confirm→`/bot/tasks`-not-`/bot/leads`).
- `npm --prefix backend test` → **1943/1943** (+1: bot lead handler dedupe + ambiguity wiring scan).
- `npm --prefix telegram-bot run typecheck` → clean. `git diff --check` → clean.

## Manual QA (Telegram; local seeded env has `[DEMO] Тимур Закиров`)
- **A** `Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к на Чистопольской` → «Клиент уже в базе: Тимур …» → ✅ → CRM: **no new client**; a task appears on Тимур.
- **B** `Тимур хочет аренду до 85к` → linked (or ambiguity if multiple Тимур).
- **C** `Азат +7 999 111 22 33 ищет студию до 7 млн` → new lead draft (unchanged).
- **D** `ну там клиент вроде хотел что-то` → clarification only.

## Limitations / follow-ups
- **Phone-exact dedupe is best-effort** (masked phones + `ilike` format mismatch) → `AI-LEAD-PHONE-NORMALIZED-DEDUPE-1`
  would add a backend digits-normalized phone lookup for exact matching.
- **Only the deterministic lead path** (`maybeHandleTextToLead`) dedupes. The **AI-fallback lead card**
  (`handleIntakeLead`) is not deduped yet → `AI-FALLBACK-LEAD-DEDUPE-1` (follow-up).
- The follow-up action is fixed to a **task** (safe default); a richer "update client / create deal / new lead
  anyway" choice is a follow-up. Next: **AI-MULTI-INTENT-DRAFTS-1**, **AI-DEAL-UPDATE-FLOW-1**, **AI-CONTEXT-MEMORY-1**.
