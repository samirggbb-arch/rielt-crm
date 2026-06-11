# Telegram product-layer — staging smoke (TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-1)

**Status:** 🟡 **BLOCKED on staging deploy + owner-executed manual smoke.** The automated layer PASSES (below).
The manual staging smoke (A–J) and the staging runtime-health check **cannot be executed by the agent** (no SSH to
the EU server, cannot send Telegram messages) AND there is no evidence the staging container was rebuilt from the
5 recent dev-only flow commits. Per task rule, smoke is **NOT** marked passed. **Snapshot:** 2026-06-11.

**Branch/code state (verified):** `dev` HEAD = `82134d7` (= `origin/dev`); `main` = `ae33e37`. The product-layer
flows are **dev-only, 5 commits ahead of main**, not in prod:
```
82134d7 fix(telegram): stop AI fallback after deterministic intent handling   (TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1)
4fc3b2e feat(telegram): add draft-confirm client updates from text            (TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1)
4ac39d6 feat(telegram): add draft-confirm showing creation from text          (TELEGRAM-CREATE-SHOWING-1)
c8d7205 feat(telegram): add draft-confirm note intake from text               (TELEGRAM-ADD-NOTE-1)
2e2beec feat(telegram): add draft-confirm inbound lead intake from text        (TELEGRAM-INBOUND-LEAD-FROM-TEXT-1)
ae33e37 ← main is here
```

---

## 1. Automated validation — ✅ PASS (agent-executed 2026-06-11, local dev `82134d7`)

| Check | Result |
|---|---|
| `npm --prefix telegram-bot test` | ✅ **163 / 163** |
| `npm --prefix backend test` | ✅ **1888 / 1888** |
| `npm --prefix backend run build` (tsc) | ✅ EXIT 0 |
| `npm --prefix frontend run build` (vite) | ✅ EXIT 0 |

**What the automated layer already proves at the code level** (so the manual smoke is confirmation, not discovery):
- **Single-owner routing** (`telegram-bot/test/textRouter.test.js`): the first deterministic handler returning true
  owns the message and the AI fallback does NOT run; AI runs ONLY when all deterministic handlers decline; a thrown
  handler terminates the pipeline WITHOUT running AI (no double response). This is the exact guarantee behind smoke
  tests A, B, G, H, I and the "no duplicate «Распознано AI»" requirement.
- **Deterministic parsers** (textToLead/textToNote/textToShowing/textToClientUpdate/textToTask `.test.js`): correct
  classification + no-hijack across task/lead/note/showing/update/chatter — backs A, B, C, D, E, F, G, I.
- **Draft-confirm boundary** (each `*Intent.test.js`): confirm performs exactly one CRM write; cancel/expiry block
  the write; backend errors fail safely with no raw-error leak — backs the "no write before confirm / cancel /
  confirm-once" expectations across A–F, J.
- **No provider/Coin/ledger in deterministic flows** (contract + intent tests: banned `anthropic/claude/
  spendAiCredits/aiUsageLedger/gateway/fetch` scans) — backs requirement 11 for deterministic paths.
- **Bot-secret + ownership on backend writes** (telegram-*.contract.test.ts): bot endpoints `hasBotAccess`-guarded,
  chatId→userId resolved server-side, never trust `req.body.userId`.

---

## 2. Staging deploy gate — ⛔ MUST be satisfied before any manual smoke

The staging container `comisio-telegram-bot-staging` was built from `dev` at an earlier point; the 5 flow commits
above landed afterward. **Confirm the running container actually contains the new code before testing** (otherwise a
"pass" would be meaningless). The standalone bot copies `src/` into the image, so a deterministic presence probe:

```bash
# On EU server ams-1-vm-3rua — does the running staging image contain the new routing module?
docker exec comisio-telegram-bot-staging ls -1 src/ | grep -E 'textRouter|textToLead|textToNote|textToShowing|textToClientUpdate' || echo "NEW CODE NOT DEPLOYED"
```
- If all five files are present → staging is on the new dev → proceed to §3/§4.
- If missing (or unsure) → staging is stale → **rebuild from dev first** (§2a). Do NOT run the smoke against stale code.

### 2a. Rebuild staging from dev (owner-executed on `ams-1-vm-3rua`, in `/root/comisio`)
```bash
cd /root/comisio
git fetch origin && git checkout dev && git pull --ff-only origin dev   # dev @ 82134d7
git --no-pager log --oneline -1                                          # expect 82134d7
docker build -t comisio-telegram-bot:staging ./telegram-bot
docker stop comisio-telegram-bot-staging && docker rm comisio-telegram-bot-staging
docker run -d --name comisio-telegram-bot-staging --restart unless-stopped \
  --env-file telegram-bot/.env.telegram-bot.staging -p 127.0.0.1:3001:3001 comisio-telegram-bot:staging
docker logs -f --since 2m comisio-telegram-bot-staging
```
⚠️ Operate ONLY on the staging container. Do NOT touch prod (`comisio-telegram-bot-prod`), backend, postgres,
coolify, eu-ai-gateway. Do NOT start the stopped RU containers (`restart=no`). Do NOT print env/token values.

---

## 3. Staging runtime health — ⏳ PENDING (owner-executed on EU)
```bash
docker logs --since 5m comisio-telegram-bot-staging
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/health/telegram
```
**Pass criteria:** `status ok` · `pollingActive true` · `pollingErrorCount` 0 or stable/non-growing ·
`consecutivePollingErrors 0` · `telegramApi.lastErrorAt null` · `backend.lastErrorAt null` · **no `TELEGRAM_409`** ·
**no `404`** from bot endpoints. (If 409 persists >2–3 min → see `telegram-409-runtime-recheck-1.md`.)

---

## 4. Manual smoke matrix — ⏳ PENDING (owner sends to **@rielt_crm_bot** on staging only)

Monitor while testing: `docker logs -f --since 10m comisio-telegram-bot-staging` (watch for TELEGRAM_409, 404,
provider/ledger errors in deterministic flows, unhandled rejection, duplicate `sendMessage`, polling-restart loops).
Backend: `docker logs -f --since 10m <staging-backend-container>` (watch 401 on authorized bot calls, 404 bot
endpoints, 500 on confirm, unexpected ownership errors, raw stack traces).

| # | Message | Expected | Result |
|---|---|---|---|
| A | `Анна, хочет снять 2к квартиру до 70 тысяч, район центр, заехать в июле, телефон +7 999 111 22 33` | ONLY deterministic «Создать лида?»; no «Распознано AI»; no 2nd card; no write pre-confirm; cancel→no write; confirm→lead+client created | ☐ |
| B | `завтра в 12 позвонить Анне` | Task draft (not lead, not AI duplicate) | ☐ |
| C | `заметка по Анне: не любит первые этажи, хочет новостройку` | Note draft (or ambiguity if multiple Анна); no AI dup; no write pre-confirm; cancel→no write; confirm→note appended, prior notes preserved | ☐ |
| D | `завтра в 15:00 показ Анне на Чистопольской 12` | Showing draft if exactly 1 active rent deal for the client; clarification/ambiguity if 0/multiple; no AI dup; no write pre-confirm; cancel→no write; confirm only when deal resolved | ☐ |
| E | `у Анны бюджет теперь 8 млн` | Client-update draft (or ambiguity); no AI dup; no write pre-confirm; cancel→no write; confirm→budget updated (or note appended) | ☐ |
| F | `у Анны новый телефон +7 900 222 33 44` | Client-update draft; phone normalized `+79002223344`; no AI dup; confirm→phone updated for resolved owned client | ☐ |
| G | `завтра в 12 показать Анне документы` | Task draft (not showing — «показать» verb is not a showing trigger); no AI dup | ☐ |
| H | `Слушай, тут какая-то мутная ситуация, надо подумать` | Deterministic handlers decline → AI fallback may run; no deterministic draft; exactly one response path | ☐ |
| I | `Привет` | No lead/note/showing/update/task false positive; AI/neutral only; exactly one response path | ☐ |
| J | `заметка по Анне: любит центр` (with ≥2 «Анна» clients) | Ambiguity selection shown; no AI dup; no write before selection+confirm | ☐ |

**Per-test confirm/cancel safety to verify:** for A, C, D, E, F (and J after selection) — tap **❌ Отмена** on one run
(expect no CRM write) and **✅ Создать/Обновить** on another (expect exactly one write, safe success message).

---

## 5. Completion criteria (do NOT mark this task done until ALL hold)
- [x] Automated tests passed (telegram-bot 163/163, backend 1888/1888, builds clean).
- [ ] Staging confirmed running dev @ `82134d7` (§2 probe) — **currently UNVERIFIED**.
- [ ] Staging runtime health ok, no 409/404 (§3).
- [ ] Manual smoke A–J pass (or minor, documented, non-blocking issues) (§4).
→ Until the unchecked boxes are satisfied by the owner on staging, this task is **BLOCKED, not completed.**

## 6. Blockers
1. **Agent has no EU SSH access and cannot send Telegram messages** → §2/§3/§4 are owner-executed.
2. **Staging deploy state unverified** → the 5 flow commits are newer than the last known staging build; must run the
   §2 probe and, if stale, rebuild from dev (§2a) before testing.

## 7. Constraints honored
No code changed (no smoke blocker reachable by the agent). No commit/push/merge. Prod runtime untouched. RU containers
untouched (stay stopped, `restart=no`). No env/migration. No provider/Coin/ledger calls (deterministic flows are
provider-free by construction — proven by tests). Out-of-scope local artifacts not staged.
