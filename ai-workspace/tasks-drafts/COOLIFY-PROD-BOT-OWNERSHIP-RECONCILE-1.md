# COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1

**Priority:** P0
**Source:** Recorded 2026-06-19 (PROD-ROLLOUT-FINALIZE-TELEGRAM-AI-BLOCK); reconfirmed by PLATFORM-READINESS-AUDIT-1
**Status:** DRAFT — not started
**Severity:** operational — prod bot is currently healthy; risk is on operator action.

## Why this matters
The production Telegram bot was **manually recreated on the EU VPS** during the 2026-06-19 rollout (not via Coolify). It is working and healthy, but Coolify's Telegram bot app shows **red / out-of-sync** because the live container is not the one Coolify manages. Any Deploy/Restart click in Coolify could start a **second poller against the prod token → duplicate polling / TELEGRAM_409**, taking the prod bot down. The drift must be reconciled in a controlled window, with a manual gate held until then.

## Current verified state (manual EU VPS container = source of truth)
- container: `i91d8bggavrlzmtews9h19cy-144824306442`
- port: `3002`
- botUsername: `Comisio_bot`
- image: `ghcr.io/samirggbb-arch/comisio-telegram-bot:sha-a42eb6e`
- imageVersion: `main-a42eb6e`, gitSha: `a42eb6e`
- leaseKey: `telegram-bot:prod:Comisio_bot`
- menu: `https://comisio.ru/tg/auth`
- Staging bot is separate and untouched: `comisio-telegram-bot-staging`, port `3001`, `rielt_crm_bot`, dev-90cbbc6.
- Single-poller invariant is enforced by the DB-backed runtime lease (`TelegramRuntimeLease`).

## Scope
- Reconcile prod bot ownership so Coolify and the live runtime agree, with **zero duplicate-polling risk**.
- Maintain a documented manual gate ("do not Deploy/Restart Coolify bot apps") until the controlled switch.
- Keep an immediate rollback to the manual container ready throughout.

## Out of scope
- Bot feature/code changes.
- Lease auto-reclaim logic (tracked separately in INFRA-BOT-LEASE-AUTO-RECLAIM-1).
- Staging bot changes.

## Implementation plan (controlled window, later)
1. Audit the Coolify bot app env — confirm it holds the **PROD** token + prod URL (no staging token), matching the manual container.
2. Confirm the runtime lease guarantees single-poller, so a switch cannot cause overlap.
3. Pick a controlled maintenance window; announce a short bot pause.
4. Stop the manual container, then let Coolify acquire the lease and start the managed container; verify `/health/telegram` shows `pollingActive`, lease held, correct gitSha.
5. Keep the manual container image/recreate command ready for immediate rollback.
6. Verify no `TELEGRAM_409` and end-to-end message flow before closing the window.

## Acceptance criteria
- Exactly one poller runs against the prod token at all times (no 409).
- Coolify bot app is in sync with the live container (no red/out-of-sync).
- Health endpoint confirms `pollingActive`, lease held, expected image/gitSha.
- Rollback to manual container documented and proven ready.
- Staging bot untouched and still separate.

## Tests / checks
- Pre-switch: confirm Coolify env = prod token/URL.
- During: watch lease ownership transition cleanly (no overlap).
- Post: `/health/telegram` healthy; send a test message → bot responds; logs show no 409.

## Rollback plan
- If the managed container misbehaves: stop it, recreate the manual EU VPS container from the known-good image (`sha-a42eb6e` or current main) which re-acquires the lease. Documented step-by-step in the runbook.

## Risks
- Duplicate polling during transition if the lease doesn't gate correctly — mitigate by stopping manual container before starting managed one.
- Wrong token in Coolify env (staging vs prod) — audited in step 1 before any switch.
- Extended outage if both rollback paths fail — keep the manual recreate command pre-staged.

## Dependencies
- Benefits from INFRA-BOT-LEASE-AUTO-RECLAIM-1 (reduces manual restart need) but does not require it.
- Coordinate with OPS-MONITORING-ALERTING-1 so a 409/poller-down alert exists during the switch.

## Do-not-do list
- ❌ Do NOT click Deploy/Restart on Coolify Telegram bot apps until the controlled switch.
- ❌ Do not start a second poller against the prod token.
- ❌ Do not share or swap staging/prod tokens.
- ❌ Do not touch the staging bot.
- ❌ Do not perform the switch outside a controlled maintenance window with rollback ready.
