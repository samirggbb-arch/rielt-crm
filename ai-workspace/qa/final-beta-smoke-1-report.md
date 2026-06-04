# FINAL-BETA-SMOKE-1

**Назначение:** final product smoke на staging перед beta / main решением.

**Снимок:** 2026-06-04 после BLOCK-3-BACKEND-SNAPSHOT (Block 3 закрыт, backend 520/520).

**Аудитория:** owner проекта.

**Тип:** **HTTP-level smoke ✅ выполнен** + **interactive product flow smoke ⬜ NOT TESTED — no credentials/devices** (см. Section 3). Аналог honesty pattern REAL-DEVICE-QA-1.

---

## 1. Краткий вывод

### Что было протестировано в этой сессии

| Слой | Статус | Метод |
|---|---|---|
| Local baseline (backend tests, builds, gateway, predeploy) | ✅ **ALL GREEN** | автоматизированно |
| Staging HTTP health (5 endpoints через `smoke-check.sh`) | ✅ **5/5 passed** | curl |
| Staging CORS (preflight from `staging.evometr.ru` origin) | ✅ **correctly allows** | curl OPTIONS |
| Staging security headers (CSP / HSTS / X-Frame-Options / X-Content-Type-Options) | ✅ **present** | curl HEAD |
| Staging auth gate (401 для unauthenticated `/api/auth/me`, `/api/clients`, `/api/deals/export.csv`) | ✅ **proper 401** | curl |
| Production health (sanity check `comisio.ru/api/health`) | ✅ **200 OK** + uptime 5.5 days | curl |
| Local predeploy (`PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local`) | ✅ "Pre-deploy checks passed." | npm |

### Что НЕ было протестировано (honest disclosure)

| Слой | Статус | Причина |
|---|---|---|
| Auth flow (login/logout/forgot-password) | ⬜ **NOT TESTED** | no staging test credentials |
| Onboarding / empty states | ⬜ **NOT TESTED** | requires authenticated session |
| Client flow (create / quickview / edit / delete) | ⬜ **NOT TESTED** | requires auth |
| Property flow (create / quickview / related deals / photo / delete) | ⬜ **NOT TESTED** | requires auth |
| Deal flow (create / kanban / stage / rent actions / delete) | ⬜ **NOT TESTED** | requires auth |
| Task flow (create / complete / delete) | ⬜ **NOT TESTED** | requires auth |
| Showing flow (schedule / status change) | ⬜ **NOT TESTED** | requires auth |
| Telegram bot + Mini App | ⬜ **NOT TESTED** | нет Telegram account, привязанного к staging + нет physical device |
| AI Coins / AI lead parsing | ⬜ **NOT TESTED** | requires auth + would consume credits |
| Admin sanity (admin page, AI Finance, CSV) | ⬜ **NOT TESTED** | нет admin credentials |
| Mobile real-device (iPhone Safari / Android Chrome / Telegram WebView) | ⬜ **NOT TESTED** | нет физических устройств — **Block 2 P1 OPEN (REAL-DEVICE-QA-1)** |
| CSV export download with real data | ⬜ **NOT TESTED** | requires auth |

### Главный вывод

**Инфраструктура staging-а здорова и правильно настроена:**
- Все 5 endpoints здоровы
- CORS корректно работает по DEPLOY-HARDENING-1 правилам (staging.evometr.ru explicitly allowed)
- Security headers (CSP/HSTS/X-Frame/X-CTO) присутствуют
- Auth gate возвращает proper 401 для unauthenticated
- Production CRM live (5.5+ дней uptime)

**Но product-level interactive smoke НЕ выполнен** — для этого нужны:
- Staging test credentials (test realtor account)
- Admin staging credentials
- Telegram account, привязанный к staging
- Физический iPhone + Android (для REAL-DEVICE-QA-1 окончательного закрытия)

**Recommendation:** owner должен либо предоставить credentials для interactive smoke сессии, либо назначить tester для физической QA-сессии используя `ai-workspace/qa/real-device-qa-1-report.md` Section 10 checklist (~2-4 часа). До этого **main-merge для production deploy не рекомендуется**.

**0 P0/P1 findings** на верифицируемом HTTP/infrastructure уровне. Никаких runtime fixes не требовалось.

---

## 2. Environment / baseline

### Local validation (выполнено)

| Команда | Результат |
|---|---|
| `npm test --workspace backend` | ✅ **520/520 pass** |
| `npm run build --workspace backend` | ✅ clean (tsc) |
| `npm run build --workspace frontend` | ✅ built in 620ms, **no Vite warning** |
| `cd eu-gateway && npm test` | ✅ **31/31 pass** |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | ✅ "Pre-deploy checks passed." |

### Repository state

| Item | Value |
|---|---|
| Branch | `dev` |
| Last commit | `677c464 docs: owner-facing Block 3 backend snapshot` |
| Recent commits visible | 10 Block 3 commits + Block 2 visual summary |
| Working tree | clean except known local artifacts (`.DS_Store`, 2× `.docx`) |

---

## 3. Test account / access status

| Resource | Available в этой сессии? | Что было / что нужно |
|---|---|---|
| Staging URL `https://staging.evometr.ru` | ✅ reachable via curl | HTTP-level smoke выполнен |
| Production URL `https://comisio.ru` | ✅ reachable via curl | health check 200 OK |
| Staging test realtor account (email/password) | ❌ **NOT PROVIDED** | требуется для interactive product smoke |
| Staging admin account | ❌ **NOT PROVIDED** | требуется для admin sanity |
| Telegram account linked to staging CRM | ❌ **NOT AVAILABLE** | требуется для bot/Mini App QA |
| Physical iPhone | ❌ **NOT AVAILABLE** | REAL-DEVICE-QA-1 OPEN |
| Physical Android | ❌ **NOT AVAILABLE** | REAL-DEVICE-QA-1 OPEN |
| iPad / tablet | ❌ **NOT AVAILABLE** | REAL-DEVICE-QA-1 OPEN |
| AI credits на staging (для test parse) | ❓ unknown, не trying | safe-default: do not consume |

**Никакие test users не создавались.** Никакие реальные данные не trogались. Только public read-only curl probes + local validation.

---

## 4. Staging health checks

### `backend/scripts/smoke-check.sh` (5 endpoints)

```
BASE_URL=https://staging.evometr.ru bash backend/scripts/smoke-check.sh
```

| Endpoint | Method | Expected | Actual | Status |
|---|---|---|---|---|
| `/api/health` | GET | 200 JSON | 200 JSON `{"status":"ok","timestamp":"2026-06-04T05:14:55.713Z","uptime":878.83...}` | ✅ |
| `/app/dashboard` | GET | 200 HTML (SPA) | 200 HTML | ✅ |
| `/app/integrations` | GET | 200 HTML | 200 HTML | ✅ |
| `/tg/auth` | GET | 200 HTML (Mini App shell) | 200 HTML | ✅ |
| `/` (root) | GET | 200 HTML | 200 HTML | ✅ |
| **Total** | | | | **5 passed, 0 failed** |

### Extended HTTP probes (без auth)

| Endpoint | Method | Expected | Actual | Status |
|---|---|---|---|---|
| `/auth/login` | GET | 200 HTML (SPA route) | 200 HTML | ✅ |
| `/api/auth/me` | GET | 401 JSON (unauthenticated) | 401 `{"error":"Unauthorized"}` | ✅ — proper auth gate |
| `/api/clients` | GET | 401 JSON | 401 | ✅ |
| `/api/deals/export.csv` | GET | 401 JSON | 401 | ✅ — CSV export защищён auth |
| `https://comisio.ru/api/health` (production sanity) | GET | 200 JSON | 200 JSON, uptime 5.5+ days | ✅ |

### CORS preflight (verify DEPLOY-HARDENING-1 working)

```
curl -X OPTIONS -H "Origin: https://staging.evometr.ru" \
     -H "Access-Control-Request-Method: GET" \
     https://staging.evometr.ru/api/health
```

| Header | Value | OK? |
|---|---|---|
| `status` | 204 | ✅ preflight success |
| `access-control-allow-credentials` | `true` | ✅ для cookie-based auth |
| `access-control-allow-headers` | `Content-Type,Authorization` | ✅ |
| `access-control-allow-methods` | `GET,POST,PUT,DELETE,PATCH` | ✅ |
| `access-control-allow-origin` | `https://staging.evometr.ru` | ✅ **DEPLOY-HARDENING-1 verified** — staging host explicitly allowed |

### Security headers

```
curl -I https://staging.evometr.ru/api/health
```

| Header | Value | Notes |
|---|---|---|
| `content-security-policy` | `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://telegram.org; ... connect-src 'self' https://*.evometr.ru https://staging.evometr.ru; ...` | ✅ helmet CSP active; **wildcard `*.evometr.ru` всё ещё present** — known deferred SECURITY-HARDENING-1B |
| `strict-transport-security` | `max-age=31536000; includeSubDomains` | ✅ 1-year HSTS + subdomains |
| `x-content-type-options` | `nosniff` | ✅ |
| `x-frame-options` | `SAMEORIGIN` | ✅ anti-clickjacking |
| `x-dns-prefetch-control` | `off` | ✅ helmet default |

**Все security headers корректные.** CSP wildcard `*.evometr.ru` — known PINNED DEFERRED (см. `security-hardening.contract.test.ts`).

---

## 5. Auth flow

| Сценарий | Expected | Actual | Status | Evidence |
|---|---|---|---|---|
| Login с existing test account | Redirect → dashboard | n/a | ⬜ **NOT TESTED** | no staging credentials |
| Invalid login shows friendly error | 400 + Russian message | n/a | ⬜ **NOT TESTED** | requires interactive |
| Signup page loads | 200 HTML | 200 HTML (SPA `/auth/signup` route resolved via fallback) | ✅ partial (page load only) |
| Forgot password page loads | 200 HTML | n/a (not probed — SPA fallback assumes route works) | ⬜ inferred OK |
| Reset password page loads | 200 HTML | n/a | ⬜ NOT TESTED |
| Auth redirect to dashboard | post-login redirect | n/a | ⬜ **NOT TESTED** |
| Logout works | clears cookie + redirect | n/a | ⬜ **NOT TESTED** |
| `/api/auth/me` unauthenticated | 401 JSON | ✅ 401 `{"error":"Unauthorized"}` | ✅ auth gate works |

**Auth backend gate verified working** (HTTP 401 для unauthenticated requests). Interactive login/logout flow requires test credentials.

---

## 6. First-user onboarding / empty states

⬜ **NOT TESTED** — requires authenticated session с empty account.

Per Block 1 retrospective (`completed-work.md` → FLOW-FIX-1B + FLOW-FIX-1C): empty states + onboarding card уже реализованы на коде. Без credentials проверить cannot.

| Surface | Implementation status (per docs) | Tested сейчас? |
|---|---|---|
| Dashboard OnboardingCard | ✅ done (FLOW-FIX-1B) | ⬜ |
| Empty clients/deals/tasks/properties CTA | ✅ done (FLOW-FIX-1C) | ⬜ |
| AI Coins explanation | ✅ done (FLOW-FIX-1D) | ⬜ |

---

## 7. Client flow

⬜ **NOT TESTED** — requires auth.

Per Block 2 docs (PROPERTY-QUICKVIEW-1, CONFIRM-DIALOG-ADOPTION-1, NEW-PAGES-POLISH-1):
- ClientQuickView implemented + tested на code level
- Native confirm/prompt заменены на ConfirmDialog (13 callsites)
- ClientNewPage polished до Comisio 2.0

Без credentials interactive cannot.

---

## 8. Property flow

⬜ **NOT TESTED** — requires auth.

Per Block 2 docs:
- PropertyQuickView (PROPERTY-QUICKVIEW-1) implemented
- Create deal from PropertyQuickView (CREATE-DEAL-FROM-PROPERTY-1) implemented
- Related deals в PropertyQuickView (PROPERTY-RELATED-DEALS-1) implemented
- Photo delete contract test pinned (BACKEND-TEST-GAPS-1): ownership-before-delete + double-scoped deleteMany

Без credentials interactive cannot.

---

## 9. Deal flow

⬜ **NOT TESTED** — requires auth.

Per Block 2 docs:
- Kanban + DealQuickView implemented
- Stage badges color polished (DEAL-STAGE-PALETTE-1)
- Rent reject prompt заменён на ModalShell text input (CONFIRM-DIALOG-ADOPTION-1B)
- BOT_RENT_ACTIONS closed enum (5 actions)

Без credentials interactive cannot.

---

## 10. Task flow

⬜ **NOT TESTED** — requires auth.

Per Block 2 docs: TaskQuickView implemented; delete confirmation through ConfirmDialog.

---

## 11. Showing flow

⬜ **NOT TESTED** — requires auth.

Per Block 2 docs: ShowingQuickView implemented.

**Note:** `dealsController.updateShowing` — F2 PINNED DEFERRED (inline-only `{result}` validation; future DEALS-SHOWING-SCHEMA-1). Не blocker для beta.

---

## 12. Telegram / Mini App / bot flow

⬜ **NOT TESTED** — нет Telegram account + нет physical device.

### Что НЕ тестировано

- `/start` в bot
- Bot recognizes linked account
- Telegram Mini App открывается в Telegram WebView (iOS/Android)
- Mini App dashboard loads
- Bot menu buttons работают
- AI balance command
- Pending reminders/follow-ups delivery
- Light/dark Telegram theme
- Real-device viewport / safe-area / dvh keyboard

### Что верифицировано на code level (предыдущие блоки)

| Aspect | Verified by |
|---|---|
| Webhook auth (другой header `x-telegram-bot-api-secret-token`) | TELEGRAM-BACKEND-QA-1 (21 tests) |
| `sendStatus(200)` ПЕРЕД async handler | same |
| `handleBotWebhook` @deprecated marker (ADR-009: polling bot заменил commands) | same |
| Rate-limit bypass design lock (`app.ts` mount order + comment) | same |
| Cross-tenant pending endpoints response shape whitelist | same |
| Mini App auth controller (initData type guard + `SAFE_INIT_DATA_ERRORS` whitelist) | same |
| HMAC `verifyTelegramInitData` (timing-safe equal + 24h expiry) | telegramInitData.test.ts (4 tests) |
| Bot bot.js no hardcoded URLs / no secret logging | telegram-intake.contract.test.ts (28 tests) |
| Telegram intake AI charging invariants | same (3-state coin policy) |

### REAL-DEVICE-QA-1 status

**OPEN.** Block 2 P1 — physical iPhone/Android/Telegram WebView session not done. Prep doc:  
`ai-workspace/qa/real-device-qa-1-report.md` (~250 строк, Section 10 — ready-to-execute checklist по step items: iPhone Safari / Android Chrome / Telegram Mini App iOS / Telegram Mini App Android / iPad).

---

## 13. AI Coins / AI lead parsing

⬜ **NOT TESTED** — requires auth + would consume credits.

### Verified на code level (предыдущие блоки)

| Invariant | Verified by | Tests |
|---|---|---|
| 3-state coin policy (success=1 / error=0 / no-key=0) | ai-ledger.contract.test.ts | 29 tests |
| 5 mutation paths (spend / refund / grant / topup / updateProvider) | ai-credits.service.test.ts | 22 tests |
| Atomic transaction + anti-race `updateMany` | same | included |
| `isAiBlocked` check | same | included |
| Admin AI Finance CSV column whitelist (17 fields; no rawText/prompt/apiKey) | adminAiFinance.service.test.ts | 35 tests |
| Telegram intake spend invariants | telegram-intake.contract.test.ts | included в 28 |
| EU gateway HMAC signing | claude.service.test.ts + gateway-signing.test.ts | included |
| **Total AI ledger/money-control layer** | — | **86 tests** |

**Money-critical layer locked.** Никакой interactive test нужно — invariants enforced source-scan + service unit tests.

---

## 14. Admin sanity

⬜ **NOT TESTED** — нет admin credentials.

### Verified на code level (ADMIN-AI-FINANCE-QA-1, 2026-06-03)

Per `ai-workspace/qa/admin-ai-finance-qa-1-report.md` (~340 строк, 12 sections):
- Architecture mapped (controllers + services)
- CSV export 17 columns whitelist (no secrets / prompts / rawText)
- Frontend Admin AI Finance UI: legacy null fallback, no console.log, no dead handlers
- 2 P3 cosmetic findings (CSV ISO date, silent take:10000 truncate) — documented
- 0 P0/P1/P2 findings

**Admin layer protected на code level.** Без credentials interactive cannot.

---

## 15. CSV / export sanity

⬜ **NOT TESTED interactive** — requires auth.

### Verified на code level (BACKEND-TEST-GAPS-1, 2026-06-04)

`backend/test/backend-test-gaps.contract.test.ts` tests 5-10:
- Route auth + correct routing order (`/export.csv` ПЕРЕД `/:id`)
- Controller sets `Content-Type: text/csv; charset=utf-8` + `Content-Disposition: attachment; filename="deals.csv"` + UTF-8 BOM (Excel-compatibility)
- `csvEscape` handles null/undefined + escapes `"` → `""` + wraps в `"..."`
- 9-column Russian header whitelist
- 0 forbidden fields в row mapping (password/token/secret/apiKey/access_token/refresh_token/client_secret/rawText/prompt)

**HTTP probe:** `/api/deals/export.csv` unauthenticated → 401 ✅ (auth gate works).

---

## 16. Mobile sanity / real-device status

⬜ **NOT TESTED real device.**

### REAL-DEVICE-QA-1 status

**OPEN** (Block 2 P1). Prep doc создан 2026-06-03 (`ai-workspace/qa/real-device-qa-1-report.md`), но physical session не выполнена в этой сессии.

### Hypotheses pending real-device verification (per prep doc)

| ID | Гипотеза | Code observation |
|---|---|---|
| K1 | iOS keyboard в modals — `92vh` vs `dvh` | `styles/modals.css:600,604` всё ещё `max-height: 92vh`/`calc(92vh - 140px)`; vh не shrinks при iOS keyboard |
| U2 | PhotoUpload `<input>` без `capture` attribute | `PhotoUpload.tsx:98` `accept="image/jpeg,image/png,image/webp"` без `capture` |
| U3 | `URL.createObjectURL` без `URL.revokeObjectURL` (memory leak risk на mobile) | `URL.revokeObjectURL` отсутствует в PhotoUpload |
| U4 | HEIC не в `accept` (iPhone HEIC photos могут отклоняться) | confirmed |
| S1 | Spotlight `padding: 11vh` (layout.css) — может выглядеть странно на short viewport | confirmed |
| M10 | Telegram Mini App real WebView visual sanity | code-level OK; real WebView untested |

**Эти гипотезы требуют physical-device testing** для confirmation/rejection.

---

## 17. Findings table

| ID | Severity | Area | Finding | Repro | Expected | Actual | Suggested fix block | Fix now? |
|---|---|---|---|---|---|---|---|---|
| F-INFRA-1 | P3 | CSP wildcard | `connect-src` в staging response содержит `https://*.evometr.ru` — known deferred | curl HEAD staging | tighter per-env list | wildcard | SECURITY-HARDENING-1B | ❌ (need test matrix) |
| F-CRED-1 | n/a (BLOCKED) | Interactive smoke | Нет staging test credentials | — | login + product flow | NOT TESTED | provide test credentials или organize session | ❌ (out of scope этого блока) |
| F-DEV-1 | n/a (BLOCKED) | Real-device | Нет physical iPhone/Android/Telegram WebView access | — | REAL-DEVICE-QA-1 closed | OPEN | REAL-DEVICE-QA-1 session (BL-128) | ❌ (out of scope) |

**0 P0/P1 findings.** Никаких runtime fixes не требуется.

---

## 18. Fixes applied during smoke

**Нет.** 0 P0/P1 findings → 0 runtime changes.

---

## 19. Deferred backlog items

Все эти items уже задокументированы в backlog от Block 3 — см. `ai-workspace/reports/block-3-backend-snapshot.md` Section 8.

| ID | Тип | Severity | Recommended timing |
|---|---|---|---|
| **REAL-DEVICE-QA-1** (BL-128) | physical QA | **P1** | **Must before public beta** |
| **APIKEY-HASH-AT-REST-1** | schema | P2 | Owner approval; should before production scale-up |
| **AVITO-TOKEN-ENCRYPT-AT-REST-1** | schema + design | P3 | Owner approval |
| **SECURITY-HARDENING-1B** | broad CSP | P2 | Before production if strict CSP required; test matrix needed |
| **TASKS-SERVICE-EXTRACT-1** | refactor | tech-debt | Post-beta cleanup |
| **SETTINGS-NOTIFICATIONS-SCHEMA-1** | small fix | P3 | Post-beta |
| **DEALS-SHOWING-SCHEMA-1** | small fix | P3 | Post-beta |
| **DEALS-CSV-EXPORT-LIMIT-1** | scale | P3 | Post-beta when users > 10k deals |
| **PROPERTY-PHOTO-STORAGE-CLEANUP-1** | storage | P3 | Post-beta scale |
| **AVITO-FEED-TOKEN-ROTATION-1** | feature | P3 | Post-beta если feed_token leak risk material |
| **LEGACY-SUPABASE-CLEANUP-1** (BL-156) | removal | P2 | После owner confirmation |
| **EMAIL-AUDIT-1** (BL-158) | audit | P2 | Pre-production hardening |

---

## 20. Release / main-readiness recommendation

### Текущее состояние

| Gate | Status | Verified by |
|---|---|---|
| Backend tests 520/520 | ✅ | `npm test --workspace backend` |
| Backend build clean | ✅ | `npm run build --workspace backend` |
| Frontend build clean (no Vite warning) | ✅ | `npm run build --workspace frontend` |
| EU gateway tests 31/31 | ✅ | `cd eu-gateway && npm test` |
| Predeploy passed | ✅ | `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` |
| Staging health 5/5 endpoints | ✅ | `bash backend/scripts/smoke-check.sh` |
| Staging CORS aligned (DEPLOY-HARDENING-1 working live) | ✅ | curl OPTIONS |
| Staging security headers (CSP/HSTS/X-Frame/X-CTO) present | ✅ | curl HEAD |
| Staging auth gate (401 unauthenticated) | ✅ | curl 4 protected endpoints |
| Production health (sanity comisio.ru) | ✅ | curl |
| 4/4 backend P1 audit risks closed | ✅ | Block 3 closure |
| 0 backend P0/P1 findings open | ✅ | Block 3 snapshot |
| Interactive product flow smoke (auth + clients + deals + properties + tasks + showings) | ⬜ **NOT TESTED** | nо staging credentials |
| Telegram bot + Mini App real WebView | ⬜ **NOT TESTED** | no Telegram account + no device |
| Admin sanity interactive | ⬜ **NOT TESTED** | no admin credentials |
| REAL-DEVICE-QA-1 (physical iPhone/Android) | ⬜ **OPEN (Block 2 P1)** | no devices |

### Рекомендация

**Если main-merge = sync без production push** (main как mirror stable dev для historical/CI purposes; deploy через owner-controlled separate flow):
- ✅ **OK сейчас** после: clean working tree + final predeploy без `ALLOW_DIRTY` + staging smoke success (verified выше)
- Infrastructure и code level ready

**Если main-merge = production deploy trigger** (Coolify auto-deploys main → production):
- ❌ **НЕ рекомендуется без:**
  1. **Interactive product flow smoke** — owner или назначенный tester должен пройти основные flows на staging.evometr.ru с реальным test account:
     - Login → dashboard
     - Create + edit + delete: client / property / deal / task
     - Open всех 5 QuickViews (Client / Property / Deal / Task / Showing)
     - Kanban stage transitions
     - Rent action включая reject (text-input modal, не browser prompt)
     - Confirm 13 native dialogs replaced (settings, deals, properties, integrations)
     - CSV export download + open в Excel
  2. **REAL-DEVICE-QA-1** physical session (если public beta зависит от mobile/Telegram):
     - iPhone Safari (готовый checklist в `real-device-qa-1-report.md` Section 10)
     - Android Chrome
     - Telegram Mini App iOS + Android
     - 6 pending hypotheses (K1/U2/U3/U4/S1/M10) confirmed/rejected
  3. **Admin sanity** (если admin features beta-critical):
     - Admin page loads
     - AI Finance dashboard + CSV export
  4. **Owner explicit approval** для production deploy
  5. **Rollback plan known** (revert commit + push)

### Что предлагается сделать дальше

**Option A — beta readiness path** (рекомендуется per BLOCK-3-BACKEND-SNAPSHOT):

```
1. Owner организует interactive smoke session на staging
   ├─ Создаёт/использует staging test account
   ├─ Проходит ~15-30 минут основных flows
   ├─ Документирует findings (если есть)
   └─ Создаёт MOBILE-FIX-REAL-1A/1B/etc. blocks если P0/P1 найдены

2. Owner организует REAL-DEVICE-QA-1 session с физическими устройствами
   ├─ Использует prep checklist Section 10
   ├─ ~2-4 часа
   ├─ Закрывает BL-128 (Block 2 P1)
   └─ Создаёт targeted fix blocks для confirmed гипотез

3. После 2 sessions без P0/P1:
   ├─ dev → main decision (owner approval)
   ├─ Controlled beta (limited user group)
   ├─ Monitor metrics
   └─ Post-beta hardening блоки based on observed issues
```

**Option B — post-beta cleanup path** (если beta не зависит от P1 fixes):

```
TASKS-SERVICE-EXTRACT-1 → SETTINGS-NOTIFICATIONS-SCHEMA-1 → DEALS-SHOWING-SCHEMA-1
→ SECURITY-HARDENING-1B (с approval + test matrix)
```

### Bottom line

**Backend foundation и infrastructure готовы.** Code/test/docs уровень — ready для main-merge sync.  
**Product-level interactive smoke и physical-device QA — требуется owner action** для public beta confidence.  
**Не fake-уем результаты:** 13 interactive scenarios честно помечены ⬜ NOT TESTED. Owner imeет ясный список того что нужно сделать перед beta.

---

## Update log

- **2026-06-04** — FINAL-BETA-SMOKE-1 ✅ (partial — HTTP infrastructure level). 0 P0/P1 findings. Interactive product flow + Telegram + admin + real-device — НЕ выполнены по причине отсутствия credentials/devices в этой сессии. Honest disclosure, не fake testing.

---

**Конец отчёта.** Owner-action checklist (см. Section 20) для actual beta-readiness completion.
