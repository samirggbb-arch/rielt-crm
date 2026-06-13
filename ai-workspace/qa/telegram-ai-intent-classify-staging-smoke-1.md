# Telegram AI intent classifier — staging smoke (TELEGRAM-AI-INTENT-CLASSIFY-STAGING-SMOKE-1 / -RESMOKE-1)

**Status:** ✅ **GREEN — staging live smoke passed 2026-06-13.** AI intent classifier block
(`457cf76` classifier + `09f893c` vague-text fix) verified on staging; **READY for the dev→main rollout.**

**Scope:** staging only — `comisio-telegram-bot-staging` (@rielt_crm_bot, `127.0.0.1:3001`) +
`staging.evometr.ru` backend. **Production (`comisio.ru`, prod bot `:3002` @Comisio_bot) and the
old RU containers were NOT touched.** No env / migration / runtime-config change.

---

## What shipped (on `origin/dev`)
- `457cf76` — `feat(telegram): wire AI intent classifier through backend gateway`
  - Backend `POST /api/telegram/bot/classify-intent` (`hasBotAccess`-guarded) → `telegram-intent.service`
    over the existing EU-gateway HMAC transport (`requestClaudeJson`, reuses `CLAUDE_PARSING_MODEL`),
    server-side strict re-validation; `classifyIntentFromTelegram` reuses the `lead_parsing` billing
    (3-state coin policy; ledger tagged `relatedEntityType: telegram_intent_classification`).
  - Bot `aiIntentClient.js` adapter (via the existing `crm()` helper; no direct LLM call);
    `handleIntakeLead` drives `runAiIntentFallback` (draft-only / confirm-gated; pinned wiring line unchanged).
- `09f893c` — `fix(telegram): never draft an AI lead without name and phone`
  - A `create_lead` without BOTH name and phone → fixed safe clarification, never an empty saveable draft.

## Backend route preflight (public HTTPS, no secret sent)
| Check | Expected | Result |
|---|---|---|
| `POST staging.evometr.ru/api/telegram/bot/classify-intent` | 401 (route live + guarded) | **401** ✅ |
| `GET staging.evometr.ru/api/health` | 200 | **200** ✅ |

## Staging bot — redeploy + health (owner-executed on the EU host)
- Redeployed/restarted **only** `comisio-telegram-bot-staging` to `origin/dev` `09f893c`. Prod `:3002` and RU containers untouched.
- Health (`:3001`): `status ok` · `pollingActive true` · `consecutivePollingErrors 0` · no `TELEGRAM_409` · no backend 404/500 loop. ✅

## Live Telegram smoke (@rielt_crm_bot) — owner-executed
| # | Input | Expected | Result |
|---|---|---|---|
| T1 | `Вчера писал Артем, хочет двушку до 70к, вроде авито, номер 89991234567, на этой неделе готов смотреть` | confirm-gated lead card; no write before confirm; ✅ → exactly one lead | **PASS** — one lead created, no duplicate |
| T2 | `Напомни завтра позвонить Артему по квартире` | confirm-gated task card; no write without confirm | **PASS** — task card → task created |
| T3 | `ну там короче клиент вроде что-то хотел` | clarification only; no empty draft; no «✅ Сохранить»; no CRM write | **PASS** — safe clarification, no draft, no Save button |

**Draft-only invariant confirmed:** no direct CRM write occurred before the explicit confirm tap in any test.

## Billing / ledger
Owner-reported smoke focused on behavior; the 3-state coin policy is enforced + unit-tested in code
(spend 1 `lead_parsing` Coin only on `aiUsed`; malformed/no-provider/low-confidence → 0). Ledger spot-check
was not separately recorded in this run — recommend a read-only ledger confirmation during the prod smoke
(expect 1 `lead_parsing` row tagged `telegram_intent_classification` per successful AI classify).

## Tests (CI, at `09f893c`)
- backend **1940/1940**, backend build clean.
- telegram-bot **294/294**, typecheck clean.

## Abort conditions — none tripped
No 404 on classify-intent · no degraded/down bot · no `TELEGRAM_409` · no 404/500 loop · no empty-draft/Save
on vague text · no pre-confirm CRM write · production not touched.

## Recommendation
**READY for the `dev→main` rollout** of the AI intent classifier block (`457cf76` + `09f893c`).
Reuses existing AI gateway/billing (no new operationType, no migration, no env). Run a brief production
smoke (T1–T3 + a read-only ledger check) after the prod backend + bot pick up the new build.
