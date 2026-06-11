# DEV → PROD rollout for Telegram bot — rollout analysis (DEV-TO-PROD-ROLLOUT-FOR-TELEGRAM-BOT-1)

**Status:** 🟡 Analysis + validation complete — **awaiting owner approval**. No commit/push/merge/deploy performed.
**Snapshot:** 2026-06-11. **Scope:** safe `dev` → `main`/prod rollout of the backend compatibility layer the prod Telegram bot needs.

---

## 0. Why this task exists

The prod bot (`comisio-telegram-bot-prod`, port `127.0.0.1:3002`, `CRM_API_URL=https://comisio.ru/api`) starts healthy
(getMe OK, backend `/api/health` OK, polling started) but logs:

```
[telegram-bot] client search failed: CRM request failed: 404
```

Cause: the **prod backend at `https://comisio.ru/api` runs older `main` code** that lacks the two endpoints the
current bot calls. Owner chose **Variant A**: roll out compatible backend code to prod **first**, then restart the
prod bot. This report prepares that — it does not execute it.

---

## 1. Repository state (verified 2026-06-11)

| Item | Value |
|---|---|
| Current branch | `dev` |
| `dev` HEAD | `4c56155` (= `origin/dev`) |
| `main` HEAD | `afce6d8` (= `origin/main`) |
| `dev` ahead of `main` | **73 commits** |
| `main` ahead of `dev` | **0 commits** |
| `main` is ancestor of `dev`? | **YES** → clean **fast-forward**, no merge conflicts possible |
| Range size `main..dev` | 171 files, +34726 / −1363 |
| `eu-gateway` files changed in range | **0** (AI Gateway runtime untouched) |

---

## 2. The compatibility gap (root cause of the 404)

The bot calls two backend routes that are **absent on `main`** and **present on `dev`**:

- `GET /api/telegram/bot/clients/search`  → `telegramController.botSearchClients`
- `POST /api/telegram/bot/tasks`          → `telegramController.botCreateTask`

Both were added in **exactly one** backend commit: **`c449952` (TELEGRAM-TEXT-TO-TASK-1)**, and have **not been
modified since** in the `main..dev` range (`git log main..dev` on the three backend files shows only `c449952`).

**Backend files providing the compat layer** (all on `dev`, none on `main`):
- `backend/src/routes/telegram.routes.ts` — registers the two routes (lines 20–21).
- `backend/src/controllers/telegram.controller.ts` — `botCreateTask`, `botSearchClients` (both `hasBotAccess`-guarded; provider/ledger-free).
- `backend/src/services/telegram.service.ts` — `createTaskFromTelegram(...)` → `tasksService.createTask`; `searchClientsForChat(chatId,q)` → `clientsService.listClients` returning `{id, fullName, phoneMasked}` (masked phone; no raw number).
- `backend/test/backend-contract-hardening.contract.test.ts` — documented `/bot/tasks` mutation exception.

Dependencies of these endpoints (`tasks.service`, `clients.service`, `findSettingsByChatId`, `hasBotAccess`) already
exist on `main`, so the endpoints are self-contained relative to the current prod backend.

---

## 3. Database migrations in `main..dev` — additive only (non-destructive)

Three **new** migrations exist on `dev` and not `main`:
- `20260609103430_add_ai_runtime_jobs`
- `20260610090000_add_ai_insights`
- `20260610120000_add_ai_runtime_control`

SQL scan: only `CREATE TABLE` + `ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY` on the **new** tables. **No** `DROP`,
**no** `ALTER COLUMN`, **no** `TRUNCATE`/`DELETE` on existing tables → **additive / non-destructive**. Prod backend
deploy applies them via `prisma migrate deploy`. (These back the AI Runtime, which is **env-gated OFF** in prod.)

---

## 4. Pre-rollout validation (run on `dev` HEAD `4c56155`, 2026-06-11)

| Check | Result |
|---|---|
| `npm test --workspace backend` | ✅ **1852 pass / 0 fail** |
| `npm test --workspace telegram-bot` | ✅ **56 pass / 0 fail** |
| `npm run build --workspace backend` (`tsc`) | ✅ EXIT 0 |
| `npm run build --workspace frontend` (`vite build`) | ✅ EXIT 0 |
| Secrets in `git diff main..dev` | ✅ none (only a **fake fixture token** in a runtime-reliability test) |
| `eu-gateway` changed | ✅ no |

→ `dev` is production-ready by every check in scope.

---

## 5. Strategy recommendation

### ✅ Recommended — Strategy A: fast-forward `dev` → `main`

`main` is a strict ancestor of `dev`, so `git merge --ff-only dev` is a **conflict-free, history-preserving**
promotion of the exact, fully-tested `dev` tree.

**Pros:** zero conflicts; promotes the precise commits already validated together; trivially reversible (reset `main`
to `afce6d8` before push); no fragile hand-picking across a 73-commit linear history.

**Caveat (owner must accept):** this promotes the **entire** `dev` stack to prod, not just the Telegram endpoints:
AI Runtime (**env-gated OFF** by default), dashboard/admin/frontend changes, and the **3 additive migrations**
(applied via `prisma migrate deploy`). All are validated and the AI surface is dormant unless its env flags are
enabled, but the prod *surface area* grows.

### Alternative — Strategy B: surgical backport of `c449952` (backend only)

Cherry-pick only the Telegram backend compat (routes + controller + service + the contract-test exception) onto
`main`, leaving AI Runtime / dashboard / migrations out of prod.

**Pros:** minimal prod change — only the 404 fix. **Cons:** more fragile — `c449952` also touches `telegram-bot/src`
and contract tests that read `telegram-bot/src`; cherry-picking lands prod backend in a partial state, and the rest of
`dev` still has to be promoted later anyway. Higher operator-error risk for marginal benefit.

**Recommendation: Strategy A**, unless the owner specifically wants prod scope limited to the Telegram fix right now.

---

## 6. Risk assessment

| Risk | Severity | Mitigation |
|---|---|---|
| Migrations alter/lose prod data | **Low** | Confirmed additive (CREATE + ADD FK only); take a DB backup/snapshot before deploy regardless |
| AI Runtime activates in prod unexpectedly | **Low** | Gated OFF by default; do not set AI runtime env flags on prod during this rollout |
| Endpoint still 404 after deploy | **Low** | Verify both routes post-deploy (§8) before restarting the prod bot |
| Frontend/dashboard regression in prod | **Low** | Frontend build clean; full `dev` validated; smoke prod UI after deploy |
| Duplicate polling (409) on bot restart | **Low** | Only restart `comisio-telegram-bot-prod`; brief 409 on restart is normal and self-clears |

---

## 7. Exact owner commands — git promotion (Strategy A) — **owner runs, after approval**

```bash
# from the repo root, working tree clean for tracked files
git fetch origin
git checkout main
git pull --ff-only origin main          # ensure local main == origin/main (afce6d8)

# fast-forward main to the validated dev tree
git merge --ff-only dev                  # main -> 4c56155, no merge commit, no conflicts

# re-validate on main before pushing
npm test --workspace backend
npm test --workspace telegram-bot
npm run build --workspace backend
npm run build --workspace frontend

git --no-pager log --oneline -1          # expect: 4c56155 ... on main
git status

# PUSH ONLY AFTER you are satisfied with the above:
git push origin main
```

- This is a **fast-forward**, so there is no merge commit and no commit message to author.
- **Out-of-scope files — do NOT stage:** `ai-workspace/reports/block-2-visual-structure-summary.md` (modified),
  `ai-workspace/.DS_Store`, the two `ai-workspace/architecture/*.docx`, and the stray nested `comisio/` clone.
  (The fast-forward does not touch these; leave them untracked/unstaged.)
- **Rollback before push:** `git checkout main && git reset --hard afce6d8`.
  After push (if needed): re-point `main` to `afce6d8` only with explicit owner decision (history rewrite on shared
  branch) — prefer a forward revert/redeploy of the prior image instead.

---

## 8. Prod backend deploy + verify — **owner-executed, after push**

1. **Backup prod DB** (snapshot) before deploying migrations.
2. Deploy the prod backend from updated `main` (Coolify → redeploy the prod backend service). Deploy runs
   `prisma migrate deploy` (applies the 3 additive migrations).
3. Verify backend health and that the endpoints are no longer 404:

```bash
curl -sI https://comisio.ru/api/health
# Auth header value is the prod TELEGRAM_BOT_SECRET — do NOT paste it into logs/chat; reference the env var.
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "x-telegram-bot-secret: $TELEGRAM_BOT_SECRET" \
  "https://comisio.ru/api/telegram/bot/clients/search?q=test"     # expect 200 (NOT 404)
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "x-telegram-bot-secret: $TELEGRAM_BOT_SECRET" \
  -H "content-type: application/json" -d '{}' \
  https://comisio.ru/api/telegram/bot/tasks                       # expect 400 (validation), NOT 404
```

- `404` on either route ⇒ backend not updated ⇒ **STOP**, do not restart the bot.
- `200` / `400` (route exists, reached the handler) ⇒ backend is compatible → proceed.

---

## 9. Prod bot restart — **only after §8 confirms compatibility** (on `ams-1-vm-3rua`)

```bash
docker restart comisio-telegram-bot-prod
docker logs -f --tail 100 comisio-telegram-bot-prod
curl -s http://127.0.0.1:3002/health
curl -s http://127.0.0.1:3002/health/telegram
```

Then a Telegram smoke test (client search + create task) → confirm **no** `client search failed … 404`.
Do **not** touch backend/postgres/coolify/eu-ai-gateway/staging-bot containers.

---

## 10. Stop condition

- If the prod backend **cannot** be updated safely in this rollout, **do not** restart the prod bot. The prod bot
  remains stopped / "not production-ready" until prod backend serves the two endpoints (no 404).
- **DEV-TO-PROD-ROLLOUT-FOR-TELEGRAM-BOT-1 / TELEGRAM-BOT-PROD-EU-RUNTIME-DEPLOY-1 are NOT complete** until: prod
  backend supports both endpoints, prod bot `/health` + `/health/telegram` are `ok`, no `404` on client search, and
  the Telegram smoke test passes.
- **Claude performed no commit, push, merge, or deploy.** Owner reviews and manually executes §7 → §9.
