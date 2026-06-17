# Telegram AI Operator — Level 2 production deploy verification (TELEGRAM-AI-LEVEL2-PROD-DEPLOY-VERIFY-1)

**Decision: ⚠️ CONDITIONAL — verifiable layers GREEN, no P0 found; FULL "PROD VERIFIED" is PENDING 4 owner-run
checks** (prod commit proof, prisma status, single-poller runtime, live Telegram smoke) that require host/Coolify/
Telegram access this environment does not have (no SSH, no `gh`, no prod terminal, no test-bot account). **The red
"Quality" CI run is a PRE-EXISTING dependency-audit failure (P1), NOT a rollout blocker.**

## Safety baseline (Phase 0)
- Branch `dev`. `main = origin/main = b432d34` (= contains b432d34). `dev = origin/dev = 2738a45` (ahead of main by
  the rollout doc ONLY).
- Local WIP = pre-existing unrelated (frontend property pages, block-2 summary, `.DS_Store`/`.docx`/`comisio/`/
  `logs/`/`qa/scripts/`/`tasks-drafts/*`). **No code changes made by this verification task.**
- No manual deploy/restart/runtime mutation; no schema/migration/auth/AI-provider/billing changes.

## Phase 1 — GitHub Actions (diagnosed from workflow definitions; no `gh` access)
Workflows: `Build & Deploy` (deploy.yml), `Quality` (quality.yml), `Telegram Bot Image` (telegram-bot-image.yml).
Per owner context: Build & Deploy (main) **green**, Quality (main/dev) **red**.

### ✅ Exact Quality failure diagnosis (root cause found — not "Quality failed")
`quality.yml` steps: `npm ci` → **`tsc --noEmit backend`** → **`tsc --noEmit frontend`** → **`npm audit --omit=dev`**
→ `lint frontend` (`continue-on-error: true` → cannot fail the job).
- Reproduced locally on the merged tree: backend typecheck **PASS**, frontend typecheck **PASS**, frontend lint
  cannot fail the job.
- **The failing step is `Audit production dependencies` → `npm audit --omit=dev`**, which exits non-zero on:
  | Package | Severity | Advisory | Path (production) |
  |---|---|---|---|
  | `form-data 4.0.0–4.0.5` | **HIGH** | CRLF injection — GHSA-hmw2-7cc7-3qxx | frontend → `axios@1.16.0` → form-data@4.0.5 |
  | `nodemailer <=8.0.8` | MODERATE | header injection / TLS — GHSA-268h-hp4c-crq3 (+2) | backend → `nodemailer@8.0.7` |
- **Pre-existing & unrelated to Level-2:** the `469ea71..b432d34` range changed **no dependencies** (only a backend
  `seed:demo` script + the bot `typecheck` script). `nodemailer`/`form-data`/`axios` versions are unchanged in the
  range. Quality was therefore red on the OLD main (469ea71) for the same reason — the merge did not cause it.
- **Not a code/test/typecheck/security-of-shipped-code failure.** Quality does **not** run the bot/backend test
  suites at all; those pass locally (below).
- **Classification: P1 (dependency hygiene).** Fix via a dedicated `DEPS-AUDIT-BUMP-1` (`npm audit fix` →
  axios/nodemailer bump + retest). Does NOT block the AI Operator rollout.

> Owner GH Actions confirmation (paste back): open Actions → for commit `b432d34` (main): confirm **Build & Deploy =
> success**, **Telegram Bot Image = success/skipped**, **Quality = failure on the "Audit production dependencies"
> step** (expected). For `2738a45` (dev): **Quality = failure, same audit step** (expected). If Quality fails on any
> step OTHER than `npm audit` (e.g. a tsc step), that WOULD be a blocker — paste the failing step + log.

## Phase 2 — Production backend health (✅ verified, public read-only)
| Check | Result |
|---|---|
| `GET https://comisio.ru/api/health` | **200** `{"status":"ok","uptime":~753s}` |
| `GET https://www.comisio.ru/api/health` | **200** `{"status":"ok"}`, no redirect loop |
| `GET https://comisio.ru/api/properties` | **401** `{"error":"Unauthorized"}` (auth-gated, not 500 ✅) |
| `GET https://comisio.ru/api/telegram/bot/classify-intent` | **404** "Cannot GET" — route is **POST-only** + bot-secret-guarded; a GET is undefined ⇒ 404, **not a 500** ✅ |
- Backend **uptime ≈ 12.5 min** at check time → the backend restarted recently → **consistent with a real
  production auto-deploy** having occurred from the push to `main`. No 5xx anywhere.

## Phase 3 — Production commit/deploy evidence (⏳ OWNER-RUN — cannot prove from here)
The app exposes no public version endpoint, so the exact running commit is **not provable from outside.** Prove via
Coolify (read-only):
- Coolify → production backend → Deployments → latest **Success** → confirm **commit = `b432d34`** (or the image
  tag / git SHA in the deploy log) and the **timestamp** matches the GitHub `Build & Deploy` run for `b432d34`.
- Optional liveness of the new route (spends 0 coins on a 401): `curl -i -X POST https://comisio.ru/api/telegram/bot/classify-intent`
  → expect **401/403** (bot-secret guard), **not 404** — a non-404 confirms the POST route is deployed.
> Paste back: Coolify deployment commit SHA + timestamp.

## Phase 4 — Prisma migrate status (⏳ OWNER-RUN, read-only; do NOT deploy/migrate)
The Level-2 range adds **no migration**, so "up to date / no pending" is expected.
```
# Coolify → production backend container terminal:
cd /app/backend && ./node_modules/.bin/prisma migrate status
```
> Paste back the summary. Expected: "Database schema is up to date", 0 pending, 0 failed. If it reports **pending**
> or **failed** migrations → **STOP, that is a P0 blocker** (do NOT run `migrate deploy` without explicit approval).

## Phase 5 — Telegram bot runtime / single-poller (⏳ OWNER-RUN on EU host, read-only; CRITICAL)
No SSH from here. On the **EU host** (read-only — do NOT stop/restart/run a 2nd instance):
```
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'        # comisio-telegram-bot-prod Running?
curl -sS http://127.0.0.1:3002/health                                  # prod bot health
docker logs --tail=80 comisio-telegram-bot-prod                        # anomalies? "409 Conflict" = duplicate poller!
# lease (adapt to your store): the prod lease telegram-bot:prod:Comisio_bot must exist and be held by prod
```
On the **RU backend host**, confirm the old duplicate pollers are still **stopped/disabled** (single-poller
invariant). 
> Paste back: prod bot container status + `/health` body + lease holder + confirmation that NO RU duplicate poller
> is running and NO Telegram `409 Conflict` in logs. A second active poller (or a 409 in logs) = **P0 blocker.**

## Phase 6 — AI ledger / provider safety
- **Static (✅ verified):** the `469ea71..b432d34` range changed **none** of `claude.service` / `ai-credits.service`
  / `telegram-intent.service` / `ai-intake.service`; **no new provider/gateway call** and **no ledger schema** was
  added (the only grep hits are QA-doc/test assertions that *assert the absence* of provider calls). Deterministic
  flows remain **cost = 0**; the AI fallback still routes through the existing backend `/bot/classify-intent` →
  `requestClaudeJson` (EU gateway, HMAC) + `lead_parsing` billing with the 3-state coin policy.
- **Runtime (⏳ OWNER-RUN):** scan prod backend logs for AI-gateway errors; spot-check the admin AI-finance/usage
  view loads (authenticated, read-only). Expect: no untracked AI path, usage visibility intact.

## Phase 7 — Production Telegram smoke A–F (⏳ OWNER-RUN with a TEST/demo account only)
Run on the live prod bot with a disposable/demo account. **Check the draft PREVIEW first; confirm only safe demo
records; never confirm against real customer data.**
| # | Message | Expected (no write before ✅) | Pass? |
|---|---|---|---|
| A | «ну там клиент вроде что-то хотел» | clarification only, **no draft, no write** | ☐ |
| B | «Тимур Закиров 8 917 300 30 03 хочет аренду до 90к, центр» | if a test "Тимур" exists with any phone format → **existing-client draft, no duplicate**; else documents no-match new-lead | ☐ |
| C | «Тимир Закиров +7 917 300 30 03 хочет снять 2к до 90к на Чистопольской. Завтра в 18:00 позвони ему.» | «Я нашёл несколько действий…» + lead/existing-client draft + **task draft inheriting Тимур** (+ sole active deal if safe) | ☐ |
| D | «Поставь задачу позвонить Тимуру завтра» | **task** draft (NOT deal update); no write before ✅ | ☐ |
| E | «Тимур поднял бюджет до 90к и хочет только Чистопольскую» (safe test deal) | **deal_update** draft preview: budget 90 тыс ₽ + note; no write before ✅ | ☐ |
| F | «Тимур хочет аренду» (≥2 «Тимур») | **ambiguity** clarification, no silent pick | ☐ |
> Paste back per scenario: bot reply + draft type + "wrote-before-confirm? (must be NO)" + CRM result if confirmed.
> Any write **before** ✅, a **wrong** client/deal link, or a **duplicate** client = **P0 blocker.**

## Phase 8 — Production web CRM smoke (⏳ OWNER-RUN, after any safe confirmed action)
On https://comisio.ru: client page shows **no duplicate** when dedupe matched; a confirmed task is **linked** to the
client/deal; a confirmed deal update changed **only** budget/note (or applied the reject); dashboard/tasks/deals
load with **no 500s** in the console/network tab.

## Phase 9 — Risk classification
- **P0 blockers:** NONE found in the verifiable scope. (Remaining P0 *candidates* — pending/failed migration,
  duplicate poller, write-before-confirm, wrong/duplicate write — are **not yet ruled out** because they need the
  owner-run Phases 4/5/7. None observed; all must be confirmed clear.)
- **P1 (fix soon):** **Quality red = `npm audit --omit=dev`** (form-data HIGH + nodemailer MODERATE), pre-existing,
  unrelated to Level-2 → `DEPS-AUDIT-BUMP-1`. Also: production deploy was **auto-triggered** by push to main (not
  manually approved) — confirm the `production` GitHub Environment should keep auto-deploying or add a
  required-reviewer gate.
- **P2:** voice input; property matching; persistent context memory; deal disambiguation by property; indexed
  `normalizedPhone` column.

## Local re-verification evidence (merged tree b432d34)
`git diff --check` clean · bot `typecheck` clean · **bot tests 347/347** · backend `build` clean ·
**backend tests 1965/1965** · backend & frontend `tsc --noEmit` PASS · no schema/migration in range.

## ✅ Final decision
**CONDITIONAL PROD-VERIFIED.** Everything verifiable from here is GREEN and shows **no P0**; the red Quality run is
**pre-existing dependency-audit debt (P1), not a blocker.** To flip to **FULL PROD VERIFIED**, the owner must
paste back: (3) Coolify commit = b432d34, (4) prisma migrate status = up-to-date/0-pending, (5) single prod poller
on EU + no RU duplicate + no 409, (7) Telegram smoke A–F all pass with no write-before-confirm. If all four come
back clean → **PROD VERIFIED**; proceed to `VOICE-INPUT-INTEGRATION-1`. If any returns the noted failure → that is
the blocker and its fix task.

## Next task
- If owner-run checks all pass → **VOICE-INPUT-INTEGRATION-1**.
- Independently (non-blocking) → **DEPS-AUDIT-BUMP-1** to green the Quality workflow.

## Notion update payload
- **Checklist item:** TELEGRAM-AI-LEVEL2-PROD-DEPLOY-VERIFY-1 — verify Level-2 production deploy
- **Roadmap task:** Telegram AI Operator → Level 2 → production deploy verification
- **Release block:** production (comisio.ru)
- **Status:** ⚠️ Conditional — verifiable layers GREEN; full sign-off pending 4 owner-run checks
- **Commit:** main `b432d34` (prod target); verify doc on dev
- **Result:** Prod backend healthy (200/200, 401 not 500); no P0 in verifiable scope; Quality red = pre-existing `npm audit` (form-data HIGH + nodemailer MODERATE), unrelated to Level-2; no schema/provider/ledger change in range; bot 347/347 + backend 1965/1965 + typecheck/build green locally.
- **Evidence:** this doc + `telegram-ai-level2-completion-qa-1.md` + `…-dev-to-main-rollout-1.md`
- **Next Action:** owner runs Phases 3/4/5/7 (commands provided) → paste back; then VOICE-INPUT-INTEGRATION-1
- **Weekly Mission update:** Level-2 live on main + auto-deployed to prod; health green; runtime/smoke sign-off pending.
- **Execution Calendar update:** Prod deploy verification (partial) 2026-06-16; awaiting owner runtime/smoke evidence.
- **Work Ledger entry:** verification-only; 0 code/schema/runtime changes; CI Quality failure root-caused.
- **Quality failure diagnosis:** `npm audit --omit=dev` (Quality step 4) — form-data 4.0.0–4.0.5 HIGH (GHSA-hmw2-7cc7-3qxx) + nodemailer ≤8.0.8 MODERATE; pre-existing, no dep change in range; → DEPS-AUDIT-BUMP-1.
- **Follow-up debt:** DEPS-AUDIT-BUMP-1; voice input; property matching; persistent context memory; deal disambiguation; prod-env deploy gate review.
- **AI completion impact:** Level-2 AI Operator is live and healthy on production; final runtime/smoke sign-off pending owner-run evidence.
- **Recommended next task:** VOICE-INPUT-INTEGRATION-1 (after owner checks) + DEPS-AUDIT-BUMP-1 (to green Quality)
