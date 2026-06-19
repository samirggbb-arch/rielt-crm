# OPS-MONITORING-ALERTING-1

**Priority:** P0
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
The platform is LIVE but blind. Health endpoints exist, yet there is **no error tracking, no metrics, no uptime watchdog, and no alert routing**. Failures (backend 5xx spikes, DB connectivity loss, bot duplicate-polling/409, EU-gateway outage, missed backups) are currently invisible until a customer reports them. For first paying customers this is unacceptable — the next failure must be *seen* and *actionable*.

## Current verified state
- Health endpoints exist: backend `GET /api/health` (`backend/src/app.ts`), EU gateway `GET /health` (`eu-gateway/src/index.ts`, port 3100), Telegram bot `GET /health` + `/health/telegram` (exposes `gitSha`, `pollingActive`, `consecutivePollingErrors`, lease status).
- Logging: backend Winston JSON to local files (`logs/error.log`, `logs/combined.log`) — **no rotation**, grows unbounded; EU gateway uses Pino; bot uses console.
- No Sentry/error tracking, no Prometheus/metrics, no Grafana, no external uptime monitor, no alert routing (Slack/Telegram/PagerDuty).
- EU gateway has `MAX_RPS` rate limiting (returns 429, logged) but no alert on it.
- Bot single-poller invariant enforced via runtime lease; `TELEGRAM_409` is the duplicate-polling failure mode.

## Scope
Monitoring + alerting covering, at minimum:
- **Backend health** — `/api/health` uptime + 5xx error-rate spikes.
- **Frontend availability** — external uptime check on the prod URL (`comisio.ru`).
- **Bot health** — `/health/telegram`: `pollingActive`, `consecutivePollingErrors`, lease held.
- **Duplicate polling / 409** — alert on `TELEGRAM_409` / lease-lost / poller-down.
- **EU gateway health** — `/health` uptime + 429/timeout/5xx surge.
- **5xx spikes** — backend error-rate threshold alerting (via Sentry and/or log-based).
- **Missed DB backup** — consume the marker from OPS-DB-BACKUP-RESTORE-1.
- **Alert routing** — at least one human-reachable channel (Telegram/Slack/email) with severity levels.
- **Log rotation** — bound Winston file growth (size/time-based rotation + retention).

## Out of scope
- Full APM / distributed tracing.
- Custom Grafana dashboards beyond what the chosen tool provides out of the box (note as P2).
- On-call paging rotations / PagerDuty contracts (single channel is enough for first customers).

## Implementation plan
1. **Error tracking:** integrate Sentry (or equivalent) into backend, frontend, and EU gateway; capture unhandled errors + 5xx; scrub PII from event payloads.
2. **Uptime:** external watchdog (UptimeRobot/Better Stack/self-hosted) hitting backend `/api/health`, frontend root, gateway `/health`, bot `/health/telegram` on an interval.
3. **Bot signals:** alert when `pollingActive=false`, `consecutivePollingErrors` over threshold, or lease lost; explicit alert on `TELEGRAM_409`.
4. **Error-rate alerts:** threshold on backend 5xx rate and gateway 429/5xx surge.
5. **Alert routing:** route to a chosen channel with info/warn/critical levels; document who acts on what.
6. **Backup marker:** alert if no successful backup marker in the expected window.
7. **Log rotation:** add `winston-daily-rotate-file` (or host logrotate) with max size + retention; verify `logs/` no longer grows unbounded.
8. **Runbook:** `ai-workspace/qa/monitoring-alerting-runbook-1.md` — what each alert means + first-response steps.

## Acceptance criteria
- A forced backend error appears in the error tracker.
- A simulated downtime of each monitored surface (backend, frontend, bot, gateway) triggers an alert to the routing channel.
- A simulated 409 / poller-down condition triggers a bot alert.
- Missed-backup condition triggers an alert.
- Log files rotate and prune per policy; no unbounded growth.
- No PII appears in alert payloads or error events.

## Tests / checks
- Throw a test error → confirm it lands in the tracker (PII-scrubbed).
- Stop/block each health endpoint briefly → confirm alert fires and recovers.
- Force a second poller in a safe/staging context → confirm 409 alert (do NOT do this against prod token).
- Fill/age logs → confirm rotation + pruning.

## Rollback plan
- All instrumentation is additive (SDK init, external monitors, rotation config). Removing the SDK init / disabling monitors fully reverts. No data or runtime-behavior changes to core flows.

## Risks
- Sentry SDK capturing PII in breadcrumbs/request bodies — enable scrubbing/`beforeSend` filtering.
- Alert fatigue from noisy thresholds — start conservative, tune.
- Rotation misconfig deleting logs prematurely — verify retention before enabling pruning.

## Dependencies
- OPS-DB-BACKUP-RESTORE-1 (provides the backup success/failure marker).
- Alert channel + monitoring tool accounts/credentials (secret store).

## Do-not-do list
- ❌ Do not send PII to the error tracker or alert channel.
- ❌ Do not run a second bot poller against the prod token to "test" 409.
- ❌ Do not edit core request-handling code beyond SDK init + log config.
- ❌ Do not deploy/restart the manually-managed prod bot to add instrumentation (see COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1).
