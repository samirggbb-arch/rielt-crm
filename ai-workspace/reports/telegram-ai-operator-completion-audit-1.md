# Telegram AI Operator — completion audit (TELEGRAM-AI-OPERATOR-COMPLETION-AUDIT-1)

**Date:** 2026-06-15 · **Branch:** dev (`2e2c4a2`) · **Type:** audit (no code change).

## 1. Safety status
Read-only audit. No code/runtime/prompt/schema/migration/auth/AI-billing/provider change. Branch `dev`;
`main`/`origin-main` = `469ea71`, untouched. Only the pre-existing WIP/junk remains in the tree.

## 2. Branch/commit state
`dev` = `origin/dev` = **`2e2c4a2`** · `main` = `origin/main` = **`469ea71`**.

## 3. Telegram AI file map
**Bot (`telegram-bot/src/`)** — entry `bot.js`; pipeline `textRouter.js` (single-owner). Intents:
- lead: `textToLead.js`, `forwardedLeadParser.js`, `leadIntent.js`
- task: `textToTask.js`, `taskIntent.js`
- note: `textToNote.js`, `noteIntent.js`
- showing: `textToShowing.js`, `showingIntent.js`
- update_client: `textToClientUpdate.js`, `clientUpdateIntent.js`
- AI fallback: `aiIntentFallback.js` (decision/safety), `aiIntentClient.js` (backend transport)
- linking: `ambiguousLinking.js` (entity-agnostic ambiguity resolver) · drafts: `draftActions.js`, `draftClient.js` · flow guard: `pendingFlowGuard.js` · logging: `inboxLogger.js` · outbox: `outboxClient.js`/`outboxPolicy.js` · runtime: `runtimeGuard.js`/`runtimeHealth.js`/`leaseClient.js`/`buildInfo.js`.

**Backend** — `routes/telegram.routes.ts` (bot-secret guarded), `controllers/telegram.controller.ts`,
`services/telegram.service.ts`, `services/telegram-intent.service.ts` (AI classify over EU gateway), `services/ai-intake.service.ts`, `services/claude.service.ts`.

**Bot-secret CRM surface (search + write):** `/bot/leads`, `/bot/parsed-leads`, `/bot/parse-lead`, `/bot/tasks`, `/bot/notes`, `/bot/showings`, `/bot/clients/update`, **`/bot/clients/search`**, **`/bot/deals/search`**, `/bot/classify-intent`, `/bot/drafts*`, `/bot/inbox-events`, `/bot/outbox*`, `/bot/rent-action`, `/bot/rent-stage`, `/bot/today`, `/bot/stats`.

**Tests/docs:** telegram-bot **300/300** (per-intent unit suites + pipeline single-owner + aiIntentFallback matrix); backend contract tests (telegram-intent-classify, telegram-backend, intake, drafts, outbox, lease, etc.); QA: `telegram-ai-production-rollout-1.md`, `telegram-bot-runtime-hardening-1.md`, `telegram-demo-scenario-1.md`.

## 4. End-to-end flow map
Inbound text → **single-owner pipeline** (`runTextPipeline`): deterministic handlers in order
**task → lead → note → showing → update_client**; first to own STOPS. If all decline → **AI fallback**
(`/bot/classify-intent` → `aiIntentFallback`). Every path produces a **confirm-gated draft** (durable
`telegram_drafts` + audit `telegram_draft_events`) or a **clarification**; nothing writes to CRM until the
user taps ✅. Outbound replies go through the durable **outbox**; single poller enforced by the **DB lease**.

## 5. Intent table
| Intent | Determ. parser | AI fallback | Confirm | CRM write | Endpoint | Entity | Links existing? | Searches CRM? | Tests | Demo | Prod |
|---|---|---|---|---|---|---|---|---|---|---|---|
| lead | ✅ (name+phone, forwarded) | ✅ (create_lead) | ✅ | ✅ create client/lead | `/bot/leads`,`/bot/parsed-leads` | Client/lead | 🟡 creates new (no dedupe) | — | ✅ | ✅ | ✅ |
| task | ✅ (verb+date/time) | 🔴 (AI→clarify only) | ✅ | ✅ create task | `/bot/tasks` | DealTask | **🔴 guesses name, does NOT link clientId** | 🔴 | ✅ | ✅ | ✅ |
| note | ✅ | 🔴 | ✅ | ✅ add note | `/bot/notes` | note | 🟡 | 🟡 | ✅ | ✅ | ✅ |
| showing | ✅ (показ + date/time + client) | 🔴 (AI→clarify) | ✅ | ✅ create showing | `/bot/showings` | DealShowing | **✅ links to deal (ambiguous-link, asks which deal)** | ✅ `/deals/search` | ✅ | ✅ | ✅ |
| update_client | ✅ (marker + target) | 🔴 | ✅ | ✅ update client | `/bot/clients/update` | Client | **✅ targets existing client** | ✅ `/clients/search` | ✅ | ✅ | ✅ |
| rent pipeline (stage/action) | ✅ (buttons) | — | n/a (button) | ✅ update deal stage | `/bot/rent-action`,`/bot/rent-stage` | Deal | ✅ (existing deal) | — | ✅ | ✅ | ✅ |
| property_matching | 🔴 | 🔴 | — | 🔴 | — | — | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |
| deal_update (general) | 🔴 | 🔴 | — | 🟡 (only rent stage buttons) | — | Deal | 🟡 | 🔴 | 🔴 | 🔴 | 🔴 |
| client_summary | 🔴 | 🔴 | — | n/a (read) | — | — | 🔴 | 🔴 | 🔴 | 🔴 | 🔴 |
| follow_up_suggestion | 🟡 (automations push exist) | 🔴 | — | 🟡 | `/bot/pending-follow-ups` | task | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 |
| unknown/vague | — | ✅ | n/a | ❌ never writes | — | — | — | — | ✅ | ✅ | ✅ |

## 6. CRM write-action map
| Action | Entity | Payload | Endpoint/service | Validation | User-scoped | Idempotency | Dup risk | Updates existing | Links |
|---|---|---|---|---|---|---|---|---|---|
| create lead/client | Client | name/phone/budget/intent/source | `/bot/parsed-leads` → `createParsedLeadFromTelegram` | inline | ✅ (chatId→userId) | confirm one-shot (draft consumed) | 🟡 no dedupe of existing clients | 🔴 | 🔴 |
| create task | DealTask | title/dueDate/priority/clientId? | `/bot/tasks` | inline | ✅ | confirm one-shot | low | 🔴 | **🔴 clientId usually null (not resolved)** |
| create showing | DealShowing | dealId/date/notes | `/bot/showings` | inline | ✅ | confirm one-shot | low | 🔴 | **✅ dealId resolved via ambiguous-link** |
| update client | Client | clientId + fields | `/bot/clients/update` | inline | ✅ | idempotent-ish (set fields) | low | **✅** | ✅ target |
| add note | note | text + target | `/bot/notes` | inline | ✅ | confirm one-shot | low | 🟡 | 🟡 |
| update deal stage | Deal | dealId + action | `/bot/rent-action`/`-stage` | enum-guarded | ✅ | transition | low | ✅ | ✅ existing deal |

## 7. Entity linking / context memory audit
- **What exists:** `/bot/clients/search` + `/bot/deals/search`; the **entity-agnostic `ambiguousLinking.js`** foundation (asks the user to choose when a link is ambiguous — never a silent wrong link). **Showings link to an existing deal**; **update_client targets an existing client**; rent buttons act on an existing deal. The pending-flow guard maintains in-flight flow state (replace/continue).
- **What's missing:** **task→client/deal linking** (task only guesses a name, never resolves a `clientId`); **lead dedupe** (creates a new client even if one exists); **AI-driven** task/showing/client/note creation (AI only drafts leads); **cross-message memory** ("по этой сделке" / "по Тимуру" across turns) beyond a single pending flow; property matching / deal next-best-action / client summary.
- **Why it matters:** the product thesis is "messy message → structured action **attached to the right CRM context**." Today only showings + client-updates attach to existing context; **tasks (the highest-volume action) create loose records**. Closing that is the highest-leverage next step.
- **Minimal linking layer needed:** reuse the existing `ambiguousLinking` + `/bot/clients/search` (already proven in the showing/update flows) to resolve the task's guessed client → `clientId` (+ the client's active deal → `dealId`). No new infra, no schema.

## 8. Target architecture comparison
| Layer | Status | Evidence | Missing | Risk | Next task |
|---|---|---|---|---|---|
| A Input capture | ✅ | bot.js polling, outbox | — | — | — |
| B Intent classification | ✅ | textRouter + classify-intent | — | — | — |
| C Entity extraction | ✅ | per-intent parsers | richer fields | low | — |
| D Entity linking / CRM lookup | 🟡 | ambiguousLinking, clients/deals search (showing+update) | **task linking, lead dedupe** | med | **AI-TASK-LINK-TO-DEAL-CLIENT-1** |
| E Draft generation | ✅ | draftActions, durable telegram_drafts | AI multi-intent drafts | low | AI-MULTI-INTENT-DRAFTS-1 |
| F Clarification | ✅ | aiIntentFallback (vague→clarify), missing-field prompts | — | — | — |
| G Confirmation UI | ✅ | confirm/cancel keyboards | — | — | — |
| H CRM write | ✅ | bot-secret endpoints | deal_update general | low | AI-DEAL-UPDATE-FLOW-1 |
| I Post-write confirmation | ✅ | success cards + inbox events | — | — | — |
| J Audit/cost ledger | ✅ | draft_events, inbox_events, lead_parsing billing | per-intent cost split | low | — |
| K Memory/context continuity | 🟡 | pendingFlowGuard (single flow) | cross-message memory | med | AI-CONTEXT-MEMORY-1 |
| L Suggestions/recommendations | 🔴 | automations push only | matching/summary/NBA | high | AI-PROPERTY-MATCHING-1 / AI-CLIENT-SUMMARY-1 |
| M Admin/debug visibility | 🟡 | admin Telegram logs, /health provenance | AI decision trace UI | low | AI-OPERATOR-DEBUG-PANEL-1 |

## 9. Completion level assessment
- **Level 1 — Demo AI Operator:** ✅ **COMPLETE.** lead/task/showing create, vague clarification, confirm gating, scripted-message reliability (deterministic-first), durable drafts/audit.
- **Level 2 — Useful Daily AI Operator:** 🟡 **PARTIAL.** Have: update existing client ✓, showing→deal link ✓, ambiguous-link foundation ✓, rent-stage updates ✓. Missing: **task→client/deal link**, lead dedupe, AI multi-intent create, general deal updates, follow-up creation from text.
- **Level 3 — Strong AI Assistant:** 🔴 **MOSTLY MISSING** (property matching, client summary, next-best-action, stale-lead, proactive suggestions, multi-message memory).

**Current product = Level 1 (complete) + partial Level 2. Next realistic target = complete Level 2**, starting with entity linking for tasks.

## 10. Missing core functionality (ranked)
1. **Task → existing client/deal linking** (tasks are loose records today). ← biggest gap.
2. **Lead dedupe** (don't create a duplicate client when one exists).
3. **AI multi-intent drafts** (AI can classify task/showing/client but only auto-drafts leads).
4. **General deal updates from text** (only rent-stage buttons today).
5. **Cross-message context memory** ("по этой сделке"/"по Тимуру" across turns).
6. Level-3 intelligence (matching/summary/NBA) — later.

## 11. Prioritized AI backlog (ordered)
| # | Task id | Why now | Scope | Migration | Runtime | Dev-only first |
|---|---|---|---|---|---|---|
| 1 | **AI-TASK-LINK-TO-DEAL-CLIENT-1** | tasks attach to real context (thesis) | resolve guessed client→clientId (+ active deal→dealId) via existing `/clients/search` + ambiguousLinking | **No** | No | ✅ |
| 2 | AI-LEAD-DEDUPE-1 | avoid duplicate clients on lead create | search existing client by phone/name before create → link/merge prompt | No | No | ✅ |
| 3 | AI-MULTI-INTENT-DRAFTS-1 | AI can create task/showing/client (not just lead) | extend `DRAFTABLE_INTENTS` + map AI entities → existing draft/confirm flows | No | No (uses existing gateway) | ✅ |
| 4 | AI-DEAL-UPDATE-FLOW-1 | "переведи сделку в договор" from text | text→deal-stage intent on top of rent-action infra | No | No | ✅ |
| 5 | AI-CONTEXT-MEMORY-1 | "по этой сделке"/"по Тимуру" across turns | short-lived per-chat context store (last entity) | maybe (or in-memory/redisless) | No | ✅ |
| (later) | AI-PROPERTY-MATCHING-1 / AI-CLIENT-SUMMARY-1 / AI-FOLLOW-UP-SUGGESTIONS-1 / AI-OPERATOR-DEBUG-PANEL-1 / TELEGRAM-AI-INTENT-TEST-MATRIX-1 | Level-3 / quality | — | varies | varies | ✅ |

> Deliberately **not** recommending shiny Level-3 features before linking — per the thesis, attaching actions to existing CRM context is the value unlock.

## 12. Recommended next task — **AI-TASK-LINK-TO-DEAL-CLIENT-1**
**Why:** highest product leverage (tasks are the highest-volume action and the only core create that doesn't link), minimal risk (reuses the proven `ambiguousLinking` + `/bot/clients/search` already used by showing/update), **no schema** (Task already has `clientId`/`dealId`), no runtime/prod change, dev-only, unlocks #2–#5.

## 13. Acceptance criteria (next task)
- A task from "позвонить Тимуру…" resolves "Тимур" via `/bot/clients/search`; if 1 match → task draft shows **Клиент: Тимур** and confirm writes `clientId` (and the client's active `dealId` if exactly one); if **ambiguous** → asks which client (ambiguousLinking, no silent link); if **no match** → task created without a link (current behavior, no regression).
- No new client is created by the task flow.
- Confirm-gated; durable draft + audit unchanged; vague/no-target tasks unaffected.
- telegram-bot tests stay green + new unit tests for the resolve/ambiguous/no-match branches; backend untouched (endpoints already exist) or contract-tested if a tiny mapping is added.

## 14. Risks & non-goals
- **Risks:** wrong auto-link (mitigated by ambiguousLinking — ask on ambiguity); over-eager name matching (keep conservative `guessClientName` + exact-ish search). **Non-goals:** AI multi-intent, dedupe, deal updates, matching, memory (separate backlog items); no prompt/provider/gateway change; no schema/migration.

## 15. Notion updates
- Mark **TELEGRAM-AI-OPERATOR-COMPLETION-AUDIT-1** done; set AI Operator completion = **Level 1 complete + partial Level 2**; load the ordered backlog (table §11); set next task = **AI-TASK-LINK-TO-DEAL-CLIENT-1**.

## Checks
`git diff --check` clean · telegram-bot **300/300** + typecheck clean (from prior task, unchanged) · no code changed (audit only).
