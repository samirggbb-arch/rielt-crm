# OPS-DB-BACKUP-RESTORE-1

**Priority:** P0
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Production is LIVE on PostgreSQL 16 (Coolify, Timeweb) holding real Russian PII (User/Client `fullName`, `phone`, `email`) and all business data (deals, properties, AI-credit ledger). There is **no automated backup and no restore runbook**. A bad migration, operator error (accidental DELETE), volume loss, or host failure is currently **unrecoverable**. This is the single highest-probability catastrophic, irreversible failure on the platform, and lack of backups is also a 152-FZ duty-of-care concern. This task is self-contained (no schema/product changes) and gates safe operation of the already-live system.

## Current verified state
- DB: PostgreSQL 16 (`backend/prisma/schema.prisma` datasource `postgresql`, `DATABASE_URL`).
- `docker-compose.yml` defines `postgres:16-alpine` with a `postgres_data` volume — **no backup mount, no dump script, no external target**.
- Dockerfile runs `prisma migrate deploy` on boot (forward-only; no rollback path).
- No `pg_dump`/cron/S3 automation anywhere in repo; no restore runbook in `ai-workspace/qa/`.
- Winston logs to local files only (`logs/error.log`, `logs/combined.log`).

## Scope
- Automated nightly logical backup via `pg_dump` (custom format `-Fc`) of the production DB.
- Encrypted off-host storage (S3-compatible / Timeweb object storage) with a defined bucket + lifecycle.
- Retention policy with automatic pruning.
- Documented, repeatable **restore dry-run onto a scratch database** (never onto prod).
- Secrets handling that never prints `DATABASE_URL`, passwords, or connection strings to logs/CI output.
- Guarantee that backup/restore logging does not emit personal data (row contents).
- Runbook: `ai-workspace/qa/db-backup-restore-runbook-1.md` (backup verify + restore dry-run procedure).
- Backup-success/-failure signal wired so OPS-MONITORING-ALERTING-1 can alert on a missed backup.

## Out of scope
- Point-in-time recovery / WAL archiving / streaming replication (note as P2 follow-up).
- Cross-region DR.
- Application-level soft-delete or audit-undo features.
- Any schema change or migration.

## Implementation plan
1. **Choose mechanism:** scheduled container/cron job on the Coolify host (or a sidecar) running `pg_dump -Fc` against `DATABASE_URL`. Prefer a dedicated read-capable role; do not embed creds in images.
2. **Storage:** push dump to S3-compatible storage with server-side encryption; path `s3://<bucket>/comisio/prod/YYYY/MM/DD/comisio-<ts>.dump`.
3. **Retention:** daily kept 30 days, weekly kept 8 weeks, monthly kept 6 months (configurable); pruning runs after a successful new upload only.
4. **Secrets:** read `DATABASE_URL` + storage creds from env/secret store at runtime; `set +x`-equivalent so commands never echo; redact in any logged command summary.
5. **Restore dry-run:** documented procedure to `createdb` a scratch DB and `pg_restore` the latest dump into it, run smoke `SELECT count(*)` per key table, then drop the scratch DB. Schedule monthly.
6. **Integrity check:** verify dump non-empty and `pg_restore --list` parses before counting it as a success.
7. **Signal:** emit a machine-readable success/failure marker (timestamp + size, NO row data) for monitoring.
8. **Runbook:** write the runbook with exact commands, expected output, and the "restore to scratch, never to prod" rule.

## Acceptance criteria
- A nightly backup job runs automatically and uploads an encrypted dump off-host.
- Latest dump is verifiable (`pg_restore --list` succeeds; size > threshold).
- Restore dry-run onto a scratch DB is documented and has been executed once, with per-table row counts recorded in the runbook.
- Retention pruning works and is verified (old objects removed, recent kept).
- No secret value and no personal data appears in job logs or CI output.
- Backup success/failure marker is consumable by monitoring.

## Tests / checks
- Manual: run backup job once → confirm encrypted object in storage.
- Manual: restore latest dump into a **scratch** DB → row counts match expectation; drop scratch DB.
- Manual: grep job logs for `DATABASE_URL`, passwords, sample names/phones → must be absent.
- Retention: simulate aged objects → confirm pruning keeps the correct set.

## Rollback plan
- Backup job is additive and read-only against prod; disabling the schedule fully reverts with zero data impact.
- Never restore onto the live prod DB as part of this task; restore is exercised only on scratch DBs.

## Risks
- `pg_dump` load on prod during peak — schedule off-peak; use `-Fc` and a low-priority role.
- Storage credentials leakage — keep in secret store, never in images/logs.
- False sense of safety if restores are never tested — the monthly dry-run is mandatory, not optional.

## Dependencies
- Storage bucket + credentials (provision via secret store).
- Coordinates with OPS-MONITORING-ALERTING-1 (consumes the backup success/failure marker).

## Do-not-do list
- ❌ No destructive DB commands (no DROP/DELETE/TRUNCATE on prod; no restore onto prod).
- ❌ Do not print `DATABASE_URL`, passwords, or storage secrets to logs/CI.
- ❌ Do not log personal data / row contents.
- ❌ Do not run `prisma migrate` or alter schema.
- ❌ Do not test restore against the live database.
