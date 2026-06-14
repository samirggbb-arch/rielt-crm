# Demo seed data — QA (DEMO-SEED-DATA-1)

**Status:** ✅ done on `dev`. Safe, idempotent CRM demo dataset. **Local dev DB only** — never prod.

## Target environment
- Ran against the **local dev DB** `localhost:5432/rielt_crm` (confirmed non-prod).
- **Prod guard** (refuses to run unless ALL hold): `DEMO_SEED_ALLOW=1` set · `NODE_ENV !== production` · DB host is `localhost`/`127.0.0.1`/`*.local` · URL doesn't match `comisio|prod|staging|evometr|amazonaws|supabase|render|neon`. Prints target host/db **masked** (no creds).
- Verified the guard: running **without** `DEMO_SEED_ALLOW=1` → `Refusing: set DEMO_SEED_ALLOW=1` (non-zero exit), nothing written.

## Implementation
- **New:** `backend/scripts/seed-demo-data.ts` (ts-node). **Idempotent** via stable `demo-*` ids + `upsert` — re-runs update in place, **never deletes/truncates/resets**. All records `[DEMO]`-tagged and scoped to the demo user.
- **Package script:** `"seed:demo": "ts-node --transpile-only scripts/seed-demo-data.ts"` (transpile-only at runtime; `tsc` build still type-checks the file). No schema/migration change.
- **Demo user:** `demo@bieltcrm.ru` / `Demo1234` (upsert by email).

## Command
```bash
# from repo root (LOCAL dev DB only):
DEMO_SEED_ALLOW=1 npm --prefix backend run seed:demo
```

## Dataset (idempotent counts, verified twice → identical)
| Entity | Count | Highlights |
|---|---|---|
| Clients | **6** | Hot/Warm/Cold/Closed mix; budgets + notes; Kazan context (incl. an LLC for commercial) |
| Properties | **7** | residential ×3, **rent ×2**, commercial ×2; statuses active/reserved; Kazan addresses, prices/areas/rooms; `listingCategory` set correctly |
| Deals | **5** | link client+property; purchase / **rent (active)** / **commercial** / inquiry / **closed**; stages viewing/negotiation/inquiry/closed |
| Tasks | **10** | linked to deals/clients; call/send-selection/confirm-showing/prepare-contract/follow-up; mix of overdue/today/tomorrow/future + 1 done; priorities high/medium/low |
| Showings | **4** | linked to deals; 3 upcoming (incl. tomorrow) + 1 completed |

## Dashboard effect
With this dataset every screen is non-empty: Clients list populated, Properties across all 3 category tabs (rent tab now shows real data), Deals kanban with varied stages, Tasks grouped (overdue/today/soon), showings on deals. The dashboard reads as a live cockpit instead of an empty shell.

## Telegram/AI demo (no runtime change here)
Use a seeded client for the AI demo later, e.g. **`[DEMO] Тимур Закиров`** (rent intent) — send a messy rent lead in the bot → confirm-gated draft → it lands as a CRM lead. (Wire-up is `TELEGRAM-DEMO-SCENARIO-1`.)

## Checks
- `DEMO_SEED_ALLOW=1 npm --prefix backend run seed:demo` → upserted `{clients:6, properties:7, deals:5, tasks:10, showings:4}`; **2nd run identical** (idempotent).
- `npm --prefix backend run build` (tsc, incl. `scripts/`) → clean. `git diff --check` → clean.

## Warnings
- **NEVER run against prod.** The guard blocks non-local DBs; do not bypass it. For a hosted **demo/staging** DB, run only with an explicitly-confirmed safe `DATABASE_URL` and the guard satisfied (host must be local, or extend the allow-list deliberately for a dedicated demo DB — not prod).
- Data is `[DEMO]`-tagged and id-prefixed `demo-` so it's identifiable and removable later if desired (no auto-delete here).

## Next recommended task
**TELEGRAM-DEMO-SCENARIO-1** — a rehearsed, documented Telegram AI demo using the seeded client/property/deal.
