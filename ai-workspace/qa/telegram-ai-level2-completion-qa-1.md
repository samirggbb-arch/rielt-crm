# Telegram AI Operator — Level 2 completion QA (TELEGRAM-AI-LEVEL2-COMPLETION-QA-1)

**Decision: ✅ GO for the dev→main rollout.** No P0 blockers. The full Level-2 chain is implemented, confirm-gated,
deterministic-first, ownership-safe, schema-free, and fully covered by automated tests (bot 347/347, backend
1965/1965, typecheck + build clean). This is an **audit/QA task — no code/schema/runtime/AI changes were made.**

## Safety baseline
- Branch **`dev`**. `dev = origin/dev = 47d55db`. **`main = origin/main = 469ea71` — untouched.**
- No deploy / prod / runtime / Telegram-runtime / EU / RU / schema / migration / auth / AI-billing / provider
  change in this task. `git diff --check` clean. WIP/junk (frontend property pages, block-2 summary, `.DS_Store`,
  `.docx`, `qa/scripts/`, `comisio/`, `logs/`, `tasks-drafts/*`) all pre-existing & untouched.

## Level-2 commit chain (main..dev)
The 7 Level-2 commits under audit:
| Commit | Feature | QA note |
|---|---|---|
| `acd6a0e` | Task draft → client + sole active deal linking | `ai-task-link-to-deal-client-1.md` |
| `5a141e0` | Deterministic lead dedupe | `ai-lead-dedupe-1.md` |
| `bb0146c` | Multi-intent drafts (one message → N drafts) | `ai-multi-intent-drafts-1.md` |
| `7b658d8` | Same-message context memory ("ему/по нему") | `ai-context-memory-1.md` |
| `5ce08b0` | Safe deal update flow (budget/note/reject) | `ai-deal-update-flow-1.md` |
| `102c2a3` | AI fallback lead dedupe (shared helper) | `ai-fallback-lead-dedupe-1.md` |
| `47d55db` | Phone-normalized lead dedupe (backend) | `ai-lead-phone-normalized-dedupe-1.md` |

> **Rollout scope note:** `main..dev` carries **11** commits total — the 7 above **plus 4 pre-existing
> demo/docs commits** (`c568eb1` demo-flow audit, `2347ac9` demo seed data, `2e2c4a2` demo scenario, `e72f67c`
> AI operator completion audit). The dev→main rollout will carry all 11. The demo seed data (`2347ac9`) is the
> only non-docs item — it is additive seed/demo content, not a schema or runtime change.

## Phase 1 — Acceptance matrix
| Feature | Expected behavior | Evidence | Risk | Status |
|---|---|---|---|---|
| Task → client/deal linking | Task draft links a confidently-matched client + their **sole** active deal; 0/>1 deals → client-only; never guesses | `taskIntent.js` + `searchDealsForChat`; QA note; contract tests | Low | ✅ |
| Deterministic lead dedupe | Phone→name search; single → existing-client follow-up (no dup); multiple → ambiguity | `leadDedupe.js` + `sendParseLeadDraft`; `telegram-inbound-lead.contract` | Low | ✅ |
| Multi-intent drafts | ≥2 distinct high-conf intents → N independent confirm-gated drafts; else single-owner | `multiIntent.js`; `telegram-single-owner-routing.contract` | Low | ✅ |
| Same-message context memory | Pronoun ("позвони ему") inherits the lead segment's client/deal; explicit name wins; existing-client only | `contextMemory.js` + `resolveSameMessageContext`; QA note | Low | ✅ |
| Deal update flow | budget (structured) / preference (note) / refusal (validated reject); confirm-gated; non-overlapping with update_client | `textToDealUpdate.js` + `dealUpdateIntent.js` + `updateDealFromTelegram`; `telegram-deal-update.contract` | Low | ✅ |
| AI fallback lead dedupe | Same shared dedupe before any new-client write; no-match → existing AI card | `bot.js` createLeadDraft + `leadDedupe.js`; `telegram-inbound-lead.contract` | Low | ✅ |
| Phone-normalized dedupe | `+7/8/7/10-digit/spaces` collapse to one key; backend-side; user-scoped; no schema | `utils/phone.ts` + `searchClientsForChat`; `phone-normalize` + `telegram-phone-dedupe.contract` | Low | ✅ |

## Phase 2 — Automated test results
| Command | Result |
|---|---|
| `git diff --check` | clean |
| `npm --prefix telegram-bot run typecheck` | clean |
| `npm --prefix telegram-bot test` | **347 / 347 pass**, 0 fail |
| `npm --prefix backend run build` (tsc) | clean |
| `npm --prefix backend test` | **1965 / 1965 pass**, 0 fail |

No failures. Frontend not exercised (the WIP property-page edits are pre-existing and unrelated to the Level-2
chain; excluded by design).

## Phase 3 — Manual QA script (dev/staging Telegram; seed an existing client "Тимур" with ONE active rent deal)
> Run on a dev/staging bot only. Do NOT restart the bot or touch prod. Each ✅ writes ONLY after the user confirms.

| # | Message | Expected bot reply | Confirm behavior | Expected CRM result | Regression risk |
|---|---|---|---|---|---|
| A | «Тимур Закиров +7 917 300 30 03 хочет аренду до 90к, центр» | lead draft; if Тимур exists → existing-client draft | ✅ → follow-up on existing client | No duplicate client | Low |
| B | «Тимур Закиров 8 917 300 30 03 хочет аренду до 90к, центр» | matches the SAME existing `+7…` Тимур | ✅ → follow-up | No duplicate (phone normalized) | Low |
| C | AI-fallback phrasing with name+phone the deterministic parser doesn't own | AI fallback lead → still searches existing clients | ✅ → existing-client follow-up if matched, else new lead | No duplicate via fallback | Low |
| D | «Тимур Закиров +7 917 300 30 03 хочет снять 2к до 90к на Чистопольской. Завтра в 18:00 позвони ему.» | «Я нашёл несколько действий…» + lead/existing-client draft + task draft | ✅ each | Task linked to Тимур (+ sole active deal); lead deduped | Med (multi+context) |
| E | «Тимур поднял бюджет до 90к и хочет только Чистопольскую» | «🤝 Обновить сделку?» (Бюджет 90 тыс ₽ + заметка) | ✅ → budget + appended note only | Deal budget=90000, note appended | Low |
| F | «По Тимуру отказ, аренdu больше не ищет» | «🤝 Обновить сделку?» Статус ❌ Отказ | ✅ → validated reject | Deal rejected/cancelled + activity | Low |
| G | «Поставь задачу позвонить Тимуру завтра» | task draft (NOT deal update) | ✅ → task | Task created, linked if safe | Low |
| H | «Тимур готов к показу завтра в 18:00» | showing flow (NOT deal update — "показ" owned by showing) | ✅ → showing | Showing scheduled | Low |
| I | «Тимур хочет аренду» (≥2 Тимур clients) | clarification / ambiguity keyboard | no write until a pick | No silent pick | Low |
| J | «ну там клиент вроде хотел» | clarification only | no draft | No write | Low |

## Phase 4 — Safety invariant audit
| # | Invariant | Verdict | Evidence |
|---|---|---|---|
| 1 | No AI/CRM write before confirmation | ✅ | `handler.execute(draft, deps)` runs ONLY inside `handleDraftConfirm` (`draftActions.js:261`); confirm-gated contract tests |
| 2 | Multi-intent drafts independent | ✅ | each segment → its own handler → its own draft; `multiIntent` + single-owner contract |
| 3 | Single-intent behavior unchanged | ✅ | additive pre-dispatch; single-owner pipeline order task→lead→note→showing→deal_update→update_client→AI intact |
| 4 | Deterministic paths cost 0 (no AI) | ✅ | bot has **no** provider calls (grep: no anthropic/openai/requestClaude/spendAiCredits in `telegram-bot/src`) |
| 5 | AI fallback remains ledger-tracked | ✅ | classify → backend `/bot/classify-intent` → `requestClaudeJson` (EU gateway) + `lead_parsing` billing, 3-state coin policy (aiUsed) |
| 6 | Never silently picks among candidates | ✅ | single-match-only linking; `buildAmbiguousLinkingState` (allowNone true for lead, false for note/deal/client-update) |
| 7 | Phone dedupe user-scoped | ✅ | `prisma.client.findMany({ where: { userId: settings.userId } })`; never trusts request userId |
| 8 | Deal update validates ownership server-side | ✅ | `updateDealFromTelegram` → `updateDeal`/`performRentAction`, each `await fetchDeal(id, userId)` (foreign id → NOT_FOUND) |
| 9 | No schema / migration changes | ✅ | `git diff --stat main..dev -- backend/prisma/` is **empty**; no `normalizedPhone` column |
| 10 | main / prod untouched | ✅ | `main = origin/main = 469ea71` unchanged; this task added no code |

## Phase 5 — Risks & GO/NO-GO
**P0 blockers: NONE.** (No data loss, no wrong/unconfirmed write, no cross-user leak, no schema/runtime/prod
change, no untracked AI billing call.)

**P1 (preferred before prod, non-blocking):**
- Multi-intent + context (scenario D) is the highest-interaction path — recommend it gets a live dev smoke before
  the rollout is announced (functionally green in tests; UX worth eyeballing once).
- AI-fallback existing-client match routes into the durable `parse_lead` draft while no-match keeps the legacy AI
  card — slightly different confirm UX between the two; correct and safe, but worth a product glance.

**P2 (after rollout):** AI-DEAL-DISAMBIGUATION-BY-PROPERTY-1, AI-PROPERTY-MATCHING-1,
AI-PERSISTENT-CONTEXT-MEMORY-1, indexed `normalizedPhone` column if client volumes exceed the in-memory cap,
richer AI fallback intents.

### ✅ FINAL DECISION: **GO for TELEGRAM-AI-LEVEL2-DEV-TO-MAIN-ROLLOUT-1.**
Rollout carries the 11 `main..dev` commits (7 Level-2 + 4 demo/docs). Deterministic-first, confirm-gated,
ownership-safe, no schema/migration, AI cost unchanged and ledger-tracked. Recommend a single live dev smoke of
scenario D before announcing.

## Rollout recommendation
1. Run scenarios A–J on a dev/staging bot (esp. D) — expect the results above.
2. `TELEGRAM-AI-LEVEL2-DEV-TO-MAIN-ROLLOUT-1`: fast-forward / merge `dev` → `main` (11 commits), respecting the
   pre-push hook (no schema/migration in the range → no Prisma gate concern).
3. No runtime/env/token/webhook change required; the bot poller and backend pick up `main` via the existing
   deploy path when the owner chooses to deploy (separate, explicitly-approved step — NOT part of this task).

## Notion update payload
- **Checklist item:** TELEGRAM-AI-LEVEL2-COMPLETION-QA-1 — full Level-2 acceptance QA
- **Roadmap task:** Telegram AI Operator → Level 2 → Completion QA / rollout gate
- **Release block:** dev → main (Level-2 chain)
- **Status:** ✅ Done — **GO** for rollout
- **Commit:** (QA doc commit hash — see final report)
- **Result:** All 7 Level-2 features verified together; bot 347/347, backend 1965/1965, typecheck+build clean; 10/10 safety invariants pass; no P0 blockers.
- **Evidence:** `ai-workspace/qa/telegram-ai-level2-completion-qa-1.md` + the 7 per-feature QA notes
- **Next Action:** TELEGRAM-AI-LEVEL2-DEV-TO-MAIN-ROLLOUT-1 (after a live dev smoke of scenario D)
- **Weekly Mission update:** Level-2 AI Operator is rollout-ready — deterministic-first, confirm-gated, dedupe-hardened.
- **Execution Calendar update:** Level-2 completion QA closed on dev 2026-06-16; GO decision recorded.
- **Work Ledger entry:** QA-only; 0 code/schema/runtime/AI changes; full automated + manual matrix.
- **Follow-up debt:** property matching, persistent context memory, deal disambiguation by property, indexed normalizedPhone.
- **AI completion impact:** Confirms the AI Operator updates CRM context safely without duplicates or unconfirmed writes — ready for production rollout.
- **Recommended next task:** TELEGRAM-AI-LEVEL2-DEV-TO-MAIN-ROLLOUT-1
