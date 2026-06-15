# AI deal update flow — QA (AI-DEAL-UPDATE-FLOW-1)

**Status:** ✅ done on `dev`. A Telegram message about an EXISTING deal changing (budget, narrowed
preference/district, refusal) now resolves the client + their sole active deal and prepares a **confirm-gated**
`deal_update` draft. Deterministic (no AI call, cost = 0, ledger untouched). One narrow, ownership-checked backend
endpoint was added (no schema, no migration).

## Safety
Branch `dev`; `main`/`origin-main` untouched. No deploy/prod/runtime/Telegram-runtime/EU/RU/schema/migration/
auth/AI-billing/provider change. Single-owner pipeline and existing task/lead/note/showing/update_client flows
**unchanged**. The deal-update detector is deterministic & local: cost = 0, `ai_usage_ledger` untouched.

## Root cause
The AI Operator could create new loose actions (task/lead/showing/note) and flip rent **stage buttons**, but had
no text path to operate an EXISTING deal — a realtor saying "Тимур поднял бюджет до 90к" or "по Тимуру отказ"
produced at best a client note, never a structured deal change. Deals are where real realtors spend their time.

## Deal model findings
`deals` table: `status`, `stage`, `budget` (Float?), `commission`, `probability`, `notes` (String?),
`rentDetails` (Json?), `dealType` (rent deals = `'rent'`), `clientId`, `propertyId`, `expectedCloseDate`, `closedAt`.
- **Safe to update from Telegram:** `budget` (structured), `notes` (APPEND only), refusal → the validated
  rent **`reject`** action (`stage:'rejected'`, `status:'cancelled'`, + a `rent_action` activity).
- **Unsafe / left untouched:** commission, probability, property/client reassignment, arbitrary status/stage
  strings, title, rentDetails, dealType, expectedCloseDate.
- **Endpoints/services reused:** `dealsService.updateDeal` (amount→budget, notes — ownership via `fetchDeal`),
  `dealsService.performRentAction('reject')`, `appendNote` helper, `/bot/clients/search`, `/bot/deals/search`
  (active rent deals only, chat-scoped, `{id,label}`), the durable draft store + `ambiguousLinking` (entityType
  `deal` already wired: `idField:'dealId'`, `nameField:'dealName'`).

## Architecture (selected) — deterministic parser + narrow safe endpoint, additive
- **NEW `telegram-bot/src/textToDealUpdate.js`** (PURE) — `parseDealUpdateText`. Conservative, NON-OVERLAPPING
  trigger set (see below). Returns `{ intent:'deal_update', clientQuery, clientStem, operations, … }` or `null`.
- **NEW `telegram-bot/src/dealUpdateIntent.js`** — the `deal_update` Draft Action (preview / validate / executor).
  The executor writes ONLY after ✅, via the injected `crm` dep, to `/telegram/bot/deals/update`. Whitelist body:
  `{ budget? | noteAppend? | refuse?(+reason) }`.
- **`telegram-bot/src/bot.js`** — registers `deal_update`; `maybeHandleTextToDealUpdate` resolves the client
  (existing search) → their **sole active deal** (existing search), then drafts. Wired into the single-owner
  pipeline **between `showing` and `update_client`** (so a refusal containing "отказ" wins over the client-update
  path, while "больше не"/"передумал"-only messages stay with `update_client`).
- **NEW backend `POST /bot/deals/update`** → `botUpdateDeal` (self-auth + inline required-fields) →
  `telegramService.updateDealFromTelegram` (chatId→userId server-side; ownership via `dealsService`; whitelist:
  budget column / appended note / validated reject). Sanctioned by the task ("add a narrow bot-only endpoint for
  safe deal updates with ownership validation"). No schema, no migration, no provider, no ledger.
- **Why:** reuses every search/ambiguity/draft mechanism and the ownership-validated deal services; adds no AI
  call. **Avoided:** an AI deal-update call, arbitrary JSON metadata, a generic “edit any field” endpoint, status
  guessing, and any change to the existing rent-button stage flow.

### Safe fields / unsafe fields
| Operation | Safe write | Mechanism |
|---|---|---|
| Budget change (поднял/снизил … 90к) | `Deal.budget` | `updateDeal({amount})` (ownership-checked) |
| Narrowed preference / district | `Deal.notes` (APPEND) | `updateDeal({notes: appendNote(...)})` |
| Refusal (отказ/отказался) | `stage:'rejected'`, `status:'cancelled'` + activity | `performRentAction('reject')` |
| commission / probability / property / client / title / arbitrary stage | **untouched** | not exposed |

## Deterministic trigger rules (conservative, NON-overlapping with update_client)
update_client already owns `теперь/обнови/измени/поменяй/передумал/больше не/статус/<temp>` (tests pin
**передумал** and **больше не**). To never break it, deal-update triggers ONLY on signals update_client does NOT
claim:
- **budget CHANGE verb + amount** — `подн/повыс/увелич/сниз/пониз/уменьш…` + `…90к` → structured budget.
- **narrowed preference** — `(хочет|рассматривает|интересует|смотрит|ищет|нужен) … ТОЛЬКО X` → note append.
- **district change** — `сменил/поменял/новый/другой РАЙОН` → note append.
- **refusal** — `отказ / отказался / отказалась` → reject (exclusive, dominant op).
Anything else → `null` → the message falls through to the unchanged pipeline. Never hijacks `позвони Тимуру`
(task), `поставь показ` (showing), `Тимур хочет аренду до 85к` (lead/client), or `Иван передумал…` (update_client).

## Confirmation behavior
Nothing writes before ✅. The preview shows **Клиент**, **Сделка**, and the exact change ("Бюджет → 90 тыс ₽",
"Заметка к сделке: …", or "Статус → ❌ Отказ"). The confirmed executor posts exactly the proposed whitelist body;
ownership is re-validated server-side. On confirm: budget → `Deal.budget`; preference/district → appended note;
refusal → validated reject. Failures (unresolved deal / nothing to update / foreign deal) throw safely → no write.

## Ambiguity / no-match behavior
- **Multiple clients** for the name → plain clarification, **no draft, no silent pick**.
- **Single client, multiple active deals** → reusable `deal` ambiguity keyboard (allowNone:false) — user picks the
  deal, then confirms. **Never silently picks a deal.**
- **Single client, 0 active deals** → clarification ("нет активной сделки"), no write.
- **No client / generic "Клиент …"** → clarification, no draft.
- **Vague** ("ну он вроде поменял условия") → `null` → no deal-update draft.

## Files changed
Bot: `telegram-bot/src/textToDealUpdate.js` (new), `telegram-bot/src/dealUpdateIntent.js` (new),
`telegram-bot/src/bot.js` (require + register + handler + pipeline wiring), `telegram-bot/package.json` (typecheck),
`telegram-bot/test/textToDealUpdate.test.js` (new), `telegram-bot/test/dealUpdateIntent.test.js` (new).
Backend: `backend/src/services/telegram.service.ts` (`updateDealFromTelegram` + `DealUpdateInput` import),
`backend/src/controllers/telegram.controller.ts` (`botUpdateDeal`), `backend/src/routes/telegram.routes.ts`
(`POST /bot/deals/update`), `backend/test/telegram-deal-update.contract.test.ts` (new),
`backend/test/backend-contract-hardening.contract.test.ts` (MUTATION_EXCEPTIONS entry). + this QA note.

## Tests
- `npm --prefix telegram-bot test` → **340/340** (+21: parser budget/preference/district/refusal + must-not-hijack
  task/lead/vague/update_client/no-client/empty; intent preview/validate/executor whitelist + refuse + refusal-guard).
- `npm --prefix telegram-bot run typecheck` → clean (textToDealUpdate.js + dealUpdateIntent.js added).
- `npm --prefix backend run build` → clean (tsc). `npm --prefix backend test` → **1950/1950** (+7 deal-update
  contracts: route registered, controller guarded/required-fields, service whitelist+ownership, executor crm-only,
  pipeline order showing→deal_update→update_client, handler search+ambiguity no-direct-write, parser purity).
- `git diff --check` → clean.

## Manual QA (Telegram; local seeded env — client "Тимур" with ONE active rent deal)
- **A** «Тимур поднял бюджет до 90к и хочет только Чистопольскую» → «🤝 Обновить сделку?» card: Клиент Тимур,
  Сделка …, • Бюджет: 90 тыс ₽, • Заметка к сделке: …хочет только Чистопольскую. Confirm → `Deal.budget`=90000 +
  appended note. (If >1 active deal → asks which deal first.)
- **B** «По Тимуру отказ, аренду больше не ищет» → card: Статус ❌ Отказ. Confirm → deal `reject` (rejected/
  cancelled + activity). No silent wrong close.
- **C** «Тимур готов к показу завтра» → handled by the **showing** flow (runs before deal_update; deal_update does
  not trigger on "показ"). Not hijacked.
- **D** «Поставь задачу позвонить Тимуру завтра» → **task** flow unchanged.
- **E** «ну он вроде поменял условия» → no deal-update draft (clarification/AI-fallback as before).

## Limitations
- **Rent deals only** (the active-deal search returns rent deals, excluding move_in/rejected). Purchase/sale deals
  are not targeted from text yet.
- **Sole-active-deal** auto-link; >1 active → user must pick (no property-based disambiguation yet).
- Preference/district fold into the deal **note** (no structured "preferred district" column exists — by design,
  no schema invented). Budget is the only structured field updated from text.
- Refusal keys off **"отказ/отказался"**; a refusal phrased only as "больше не ищет" (no "отказ") stays with
  `update_client` (intentional, to not break its pinned behavior).
- Same-message context inheritance (AI-CONTEXT-MEMORY-1) is not wired into deal-update (deal-update requires an
  explicit client mention) — see follow-ups.

## Follow-up tasks
- **AI-DEAL-DISAMBIGUATION-BY-PROPERTY-1** — pick the right deal among several by the property/district mentioned.
- **AI-PERSISTENT-CONTEXT-MEMORY-1** — cross-message "по нему отказ".
- **AI-FALLBACK-LEAD-DEDUPE-1**, **AI-LEAD-PHONE-NORMALIZED-DEDUPE-1**, **AI-PROPERTY-MATCHING-1**.
- dev→main rollout of the accumulated Level-2 chain (acd6a0e, 5a141e0, bb0146c, 7b658d8, + this commit).
