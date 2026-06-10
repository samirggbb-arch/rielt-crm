# STAGING-AI-CONTROLS-SMOKE-1 — runbook + results

**Status of this document:** 🟡 **PARTIAL PASS (2026-06-10).** Migration applied + admin soft-controls panel
visibility are **owner-observed PASS**; the soft-toggle *behavior* checks (§D/§E/§F) are **PENDING owner
verification** (optional, safe, no provider). The agent has **no staging/Coolify/provider/token access**, so every
step marked **(OWNER)** is performed by the owner; the §H results are **owner-supplied**. **No metrics are fabricated.**

> ✅ **BLOCKER CLEARED.** ADMIN-AI-RUNTIME-CONTROLS-1 is now committed (`7661913`) and on `origin/dev`; staging
> shows the controls panel, and `prisma migrate deploy` reported **"No pending migrations to apply"** (17 migrations
> found) — i.e. the `ai_runtime_control` migration is applied / the DB is up to date. (At first authoring the work
> was staged-but-uncommitted at `7feaf76`; that blocker no longer applies.)

**Local pre-deploy verification (DONE by the agent, on the staged tree):**
- `backend/prisma/migrations/20260610120000_add_ai_runtime_control/migration.sql` present and **additive** (one `CREATE TABLE`, no change to existing tables).
- `npm test --workspace backend` → **1808/1808 green**.
- `npm run build --workspace backend` → clean; `npm run build --workspace frontend` → clean; `npm --prefix eu-gateway test` → **31/31**.
- These confirm the staged tree is deploy-ready; they do **not** substitute for the staging run.

**Redaction rules (always):** never put auth tokens, provider/EU-gateway keys, prompts, raw provider payloads,
user PII, or full job/ledger UUIDs in docs/logs/screenshots. Provider cost (if any) is a rounded number only.

---

## 1. Purpose & scope

Safely smoke-test the new **soft** AI Runtime controls on **staging** (never production):
- the additive migration applies cleanly;
- the admin controls panel renders the hard env gates, soft switches, and effective status;
- **soft runtime disable** blocks new AI job creation **before enqueue** (`AI_RUNTIME_ADMIN_DISABLED`);
- **soft worker pause** prevents job processing (no claim);
- **emergency stop** blocks both creation and processing;
- cached dashboard insight reads stay safe and admin reads stay available;
- **no provider call is required** (prefer the non-billable `worker_skeleton_echo`, or no create at all).

**Hard limits:** staging only; no production; no load test; **no real provider call** unless the owner explicitly
approves; minimum number of test jobs; no billing bypass; no manual ledger writes.

Effective logic under test (from `safety.ts` / `runtime-control.service.ts`):
```
effectiveRuntimeEnabled = hardRuntimeEnabled && softRuntimeEnabled && !emergencyStop
effectiveWorkerEnabled  = hardWorkerEnabled  && softWorkerEnabled  && !emergencyStop
```
Hard env/Coolify is the upper switch — the admin soft switch can only **narrow**, never widen.

---

## 2. Required inspection — local (DONE by the agent)

| Check | Result |
|---|---|
| `git status --short` | clean except pre-existing untracked `.DS_Store`/`*.docx` + unrelated `block-2-visual-structure-summary.md` (none staged) |
| `git rev-parse --short HEAD` | `f65de1d` (recording run) |
| `git rev-parse --short origin/dev` | `f65de1d` (HEAD == origin/dev) |
| Controls commit on dev? | ✅ `7661913` (ADMIN-AI-RUNTIME-CONTROLS-1) — blocker cleared |
| Migration file additive | ✅ single `CREATE TABLE "ai_runtime_control"` |
| Backend tests / builds / gateway | ✅ 1808/1808 · builds clean · 31/31 (re-verified this run) |

## 3. Required inspection — staging (OWNER — agent cannot perform)

1. **(OWNER)** Commit + push ADMIN-AI-RUNTIME-CONTROLS-1 to `origin/dev`; record the new SHA.
2. **(OWNER)** Staging deployed on that SHA (Coolify shows the deployed SHA == the controls SHA).
3. **(OWNER)** Staging backend env (record values; never paste secrets):
   - `AI_RUNTIME_ENABLED` = ?
   - `AI_RUNTIME_WORKER_ENABLED` = ?
   - `AI_PROVIDER_BUDGET_ENABLED` = ?
   - `AI_PROVIDER_FAIL_CLOSED` = ?
   - `LOAD_TEST_BYPASS_IPS` = **must be absent** unless the owner explicitly wants it.
4. **(OWNER)** Confirm the target host is `https://staging.evometr.ru` — **never** production.

---

## A. Migration verification on staging (OWNER)
In the staging backend container:
```bash
cd /app/backend
npx prisma migrate deploy
npx prisma migrate status
```
**Expected:** `20260610120000_add_ai_runtime_control` applied (or already applied); "Database schema is up to date".

## B. Health verification (OWNER)
- `GET https://staging.evometr.ru/api/health` → **200**.
- Backend logs show **no** migration / runtime-control boot errors.

## C. Admin controls read smoke (OWNER) — READ ONLY
Open Admin → AI Runtime → "Управление AI Runtime (soft)". Verify it shows:
- hard runtime env gate (read-only badge);
- hard worker env gate (read-only badge);
- soft runtime status;
- soft worker status;
- effective runtime status;
- effective worker status;
- emergency-stop status;
- copy: "Env/Coolify остаётся верхним hard-выключателем".
- The page issues **no** `POST /api/ai/jobs` on render (read-only).

## D. Soft runtime disable smoke (OWNER)
1. In the panel, **disable soft runtime** (confirm via the dialog).
2. Confirm the panel shows `effectiveRuntimeEnabled = false` (badge "Создание: нет").
3. **Only if the owner approves a safe attempt:** click dashboard **Generate** (or `POST /api/ai/jobs`).
   **Expected:** rejected **before enqueue** with **`AI_RUNTIME_ADMIN_DISABLED`** (HTTP 503); **no** new `ai_jobs` row; **no** charge; **no** provider call.
   _If not approved → record "create attempt not executed; verified UI/API status only"._
4. Confirm the dashboard **cached insight read still works** (widget shows its cached/empty state; no error).

Read-only DB check (OWNER; no writes):
```sql
-- No NEW job created during the disabled window (compare counts before/after):
SELECT count(*) FROM ai_jobs WHERE "createdAt" >= :WINDOW_START;
```

## E. Soft worker pause smoke (OWNER) — prefer the non-billable echo path
**Preferred safe alternative (no provider, non-billable):**
1. Hard runtime + hard worker enabled; soft runtime enabled; **soft worker paused**.
2. Create **one** `worker_skeleton_echo` job (non-billable) — if the API allows it in this env.
3. **Expected:** the job is created/QUEUED but the worker **does not claim/process** it while paused (status stays QUEUED; no attempt rows; no provider call).
4. **Resume** the soft worker → the echo job is claimed and SUCCEEDS (echo is non-billable → no charge).
5. Cleanup: cancel any leftover job if safe.

**Real `weekly_report` variant — ONLY if the owner explicitly approves provider spend/risk:** same shape, but a
`weekly_report` job; keep it to **1**; verify no provider call while paused; resume only if processing is approved;
otherwise cancel the pending job. (Default: do **not** run the real provider path.)

## F. Emergency stop smoke (OWNER)
1. Enable **emergency stop** (confirm via the dialog; optional reason).
2. Verify the panel shows `effectiveRuntimeEnabled = false` AND `effectiveWorkerEnabled = false`, and the red "Активна аварийная остановка" warning.
3. If a safe create attempt is approved: `POST /api/ai/jobs` → blocked **before enqueue** (`AI_RUNTIME_ADMIN_DISABLED`).
4. Clear emergency stop after the test (unless the owner wants it left on).

## G. Cleanup (OWNER)
- Set soft runtime / soft worker to the owner-desired state.
- Clear emergency stop unless the owner wants it left on.
- Set hard staging gates **OFF** unless the owner wants them left on:
  - `AI_RUNTIME_ENABLED=false`
  - `AI_RUNTIME_WORKER_ENABLED=false`
- Remove `LOAD_TEST_BYPASS_IPS` if present.
- Redeploy/restart staging if hard env changed.
- Rotate/invalidate any token that appeared in a screenshot/log.

---

## H. Results (2026-06-10) — owner-observed

### H.1 Executed / observed (PASS)
- Staging host: `https://staging.evometr.ru` (no production traffic).
- Deployed commit includes the controls (`7661913` on `origin/dev`); panel is live on staging.
- **Migration (§A): ✅ applied / up to date.** `npx prisma migrate deploy` → **"No pending migrations to apply"** (17 migrations found). The `ai_runtime_control` migration is applied or the DB was already current. (Corroborated by §C: the controls panel reads `GET /api/admin/ai/runtime-controls`, which queries `ai_runtime_control`; it renders without a 500, so the table exists.)
- **Admin controls read (§C): ✅ panel visible.** Owner confirms the "Управление AI Runtime (soft)" panel shows:
  - hard env gates (runtime + worker) — read-only;
  - soft runtime status;
  - soft worker status;
  - emergency-stop status;
  - effective runtime status + effective worker status.
- No production traffic. No real provider call. No billable `weekly_report` job. No load test. No manual ledger writes.

### H.2 Pending owner verification (optional, safe, no provider)
The soft-toggle **behavior** checks were **not reported** and remain pending. They are safe and provider-free:
- **Soft runtime disable (§D):** disable soft runtime → expect `effectiveRuntimeEnabled = false`; (optional) a create attempt is rejected before enqueue with **`AI_RUNTIME_ADMIN_DISABLED`** (503), no job/charge/provider; cached dashboard read still works.
- **Soft worker pause (§E):** pause soft worker → expect `effectiveWorkerEnabled = false`; (optional, non-billable) a `worker_skeleton_echo` job stays QUEUED while paused and is processed after resume. **Do not** run `weekly_report`.
- **Emergency stop (§F):** enable → expect both `effectiveRuntimeEnabled = false` AND `effectiveWorkerEnabled = false` + the red warning; clear afterwards.

### H.3 Not reported (record-only)
- Staging env values (`AI_RUNTIME_ENABLED` / `AI_RUNTIME_WORKER_ENABLED` / `AI_PROVIDER_BUDGET_ENABLED` / `AI_PROVIDER_FAIL_CLOSED`): not supplied — visible on the panel's hard-env badges; not transcribed here (no secrets needed).
- Cleanup (§G): not reported. If the owner toggled anything during §H.2, restore the desired soft state, clear emergency stop, and (per the rollout checklist) return hard staging gates to OFF and remove `LOAD_TEST_BYPASS_IPS` if set when the AI window is closed.

**Conclusion:** 🟡 **PARTIAL PASS** — **migration applied + admin soft-controls panel visibility = PASS**; soft-toggle behavior (§D/§E/§F) **pending owner verification**. No fabricated results. No production traffic; no provider call; no billable job.
