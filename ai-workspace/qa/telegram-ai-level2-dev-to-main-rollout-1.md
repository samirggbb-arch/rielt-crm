# Telegram AI Operator — Level 2 dev→main rollout (TELEGRAM-AI-LEVEL2-DEV-TO-MAIN-ROLLOUT-1)

**Result: ✅ DONE — `dev` fast-forwarded into `main` and pushed.** `main = origin/main = b432d34`. Production
deploy is **NOT** performed here (separate, explicitly-approved task).

> ⚠️ **CI/deploy caveat (read before assuming "not deployed"):** `.github/workflows/deploy.yml` triggers on
> **push to `main`** and selects the **`production`** environment when `ref_name == main`. So this push very likely
> **started the "Build & Deploy" workflow against production.** Whether it actually deploys or **waits for a
> required-reviewer approval** depends on the `production` GitHub Environment protection rules, which could not be
> verified from this machine (no `gh` CLI / GitHub access). **No deploy was manually triggered or approved here.**
> The owner must check GitHub Actions and treat the actual production deploy as TELEGRAM-AI-LEVEL2-PROD-DEPLOY-VERIFY-1.

## Safety baseline (before)
- Branch at start: `dev`. `dev = origin/dev = b432d34`. `main = origin/main = 469ea71`.
- `main..dev` = exactly the expected 12 commits (8 telegram/QA + 4 demo/docs); `origin/main..origin/dev` identical.
- WIP/junk (frontend property pages, block-2 summary, `.DS_Store`, `.docx`, `qa/scripts/`, `comisio/`, `logs/`,
  `tasks-drafts/*`) pre-existing; the WIP tracked files are byte-identical across `main`/`dev` (clean branch switch).
- No deploy/runtime/prod/schema/auth/AI-billing/provider changes were made by this rollout (git-only).

## Commits moved (469ea71 → b432d34)
| Commit | Summary |
|---|---|
| `acd6a0e` | task → client + sole active deal linking |
| `5a141e0` | deterministic lead dedupe |
| `bb0146c` | multi-intent drafts |
| `7b658d8` | same-message context memory |
| `5ce08b0` | safe deal update flow |
| `102c2a3` | AI fallback lead dedupe |
| `47d55db` | phone-normalized lead dedupe |
| `b432d34` | Level-2 completion QA (docs) |
| `c568eb1`,`2347ac9`,`2e2c4a2`,`e72f67c` | pre-existing demo/docs (demo-flow audit, additive demo seed data, demo scenario, AI operator audit) |

**No schema/migration in the range** — `git diff --stat 469ea71..b432d34 -- backend/prisma/` is empty.

## Pre-merge verification on `dev` (b432d34)
| Command | Result |
|---|---|
| `git diff --check` | clean |
| `npm --prefix telegram-bot run typecheck` | clean |
| `npm --prefix telegram-bot test` | **347 / 347 pass**, 0 fail |
| `npm --prefix backend run build` (tsc) | clean |
| `npm --prefix backend test` | **1965 / 1965 pass**, 0 fail |

## Merge method
`git checkout main` (verified `main = origin/main = 469ea71`, clean except pre-existing WIP/junk, nothing staged)
→ **`git merge --ff-only dev`** → **fast-forward, no merge commit, no conflicts.** `main` advanced
`469ea71 → b432d34`. WIP/junk untouched and unstaged.

## Post-merge verification on `main` (b432d34, tree byte-identical to dev)
| Command | Result |
|---|---|
| `git diff --check` | clean |
| `npm --prefix telegram-bot run typecheck` | clean |
| `npm --prefix telegram-bot test` | **347 / 347 pass**, 0 fail |
| `npm --prefix backend run build` (tsc) | clean |
| `npm --prefix backend test` | **1965 / 1965 pass**, 0 fail |

Frontend build skipped: the only frontend changes are pre-existing, unrelated WIP (uncommitted property-page edits)
that are not part of the Level-2 chain and were intentionally left untouched.

## Push result
`git push origin main` → **`469ea71..b432d34  main -> main`.** Verified:
`main = origin/main = b432d34` and `dev = origin/dev = b432d34` (main and dev now identical). This doc commit lands
on top (see final hash in the owner report) and `dev` is fast-forwarded to match so the two branches stay equal.

## CI status
- No `gh` CLI / GitHub access from this machine → CI run status **not checked** (not claimed green).
- Workflows present: `deploy.yml` (push → main/dev; main ⇒ **production** environment), `quality.yml`,
  `telegram-bot-image.yml`. The push **likely started** `deploy.yml` (production) and `quality.yml` / the bot image
  build. **Observe-only** — nothing was manually triggered or approved here.

## Production deploy status: **NOT DONE (by this task)**
This task only moved git refs. Whether the auto-triggered `deploy.yml` proceeds to a live production deploy or
pauses for approval is owner-owned and must be verified in **TELEGRAM-AI-LEVEL2-PROD-DEPLOY-VERIFY-1** (check the
Actions run + production environment gate; do NOT bypass any required-reviewer gate). Runtime invariants to honor
during that task (per project memory): the RU backend and EU bot host must not be stopped/duplicated; single
poller; token-in-env ≠ poller.

## First live smoke after deploy (from the completion QA, scenarios A–J)
Recommended first message on the live bot:
`"Тимур Закиров +7 917 300 30 03 хочет снять 2к до 90к на Чистопольской. Завтра в 18:00 позвони ему."`
→ expect «Я нашёл несколько действий…» + a lead/existing-client draft + a task draft linked to Тимур (+ sole
active deal if safe); nothing writes before ✅.

## Remaining follow-up debts
- AI-DEAL-DISAMBIGUATION-BY-PROPERTY-1
- AI-PROPERTY-MATCHING-1
- AI-PERSISTENT-CONTEXT-MEMORY-1
- Voice input integration
- (optional) indexed `normalizedPhone` column if client volumes grow

## Notion update payload
- **Checklist item:** TELEGRAM-AI-LEVEL2-DEV-TO-MAIN-ROLLOUT-1 — move Level-2 chain dev→main
- **Roadmap task:** Telegram AI Operator → Level 2 → dev→main rollout
- **Release block:** main (Level-2 chain merged)
- **Status:** ✅ Done — main = b432d34; production deploy NOT done (separate task)
- **Commit:** main fast-forwarded 469ea71→b432d34 (+ this rollout doc commit)
- **Result:** 12 reviewed commits ff-merged into main; bot 347/347 + backend 1965/1965 green on both dev and main; no schema/migration; no conflicts.
- **Evidence:** this doc + `ai-workspace/qa/telegram-ai-level2-completion-qa-1.md`
- **Next Action:** TELEGRAM-AI-LEVEL2-PROD-DEPLOY-VERIFY-1 — verify/approve the production deploy in GitHub Actions
- **Weekly Mission update:** Level-2 AI Operator is on main; production deploy verification pending.
- **Execution Calendar update:** dev→main rollout completed 2026-06-16; production deploy queued for verification.
- **Work Ledger entry:** git-only rollout; ff-only merge; 0 code/schema/runtime changes; full test re-verification on main.
- **Follow-up debt:** prod deploy verify; property matching; persistent context memory; deal disambiguation by property; voice input.
- **AI completion impact:** The full Level-2 AI Operator chain is now on the main line, ready for a gated production deploy.
- **Recommended next task:** TELEGRAM-AI-LEVEL2-PROD-DEPLOY-VERIFY-1
