# FLOW-QA-1 — Manual E2E + UX friction + onboarding audit

**Started:** 2026-06-02
**Branch:** `dev`
**Scope:** audit-only (no runtime code changes; tiny P0 fixes proposed only, not applied)
**Baseline commit:** `7df1733 chore: add local pre-deploy checks and close Block 1`

> This report is the deliverable of FLOW-QA-1. It catalogs flows, friction, dead actions, missing onboarding, and unimplemented copy. Each finding has a severity (P0/P1/P2/P3) and points at a recommended fix block. **No code was changed during this audit.**

> **FLOW-FIX-1A status (2026-06-02):** items 1, 2, 7, 8 from the consolidated issues table (§10) have been fixed in a follow-up implementation block. See the **FLOW-FIX-1A status notes** annotations inline below and the "FLOW-FIX-1A status" addendum at the end of this document.

---

## 1. Summary

| Area | Status | Top issues |
|---|---|---|
| Auth (login/register/reset) | PASS with friction | Dual brand block; generic errors; no post-signup onboarding; legacy `text-blue-600` |
| Dashboard | PASS | Heavy file (1129 lines), no empty-state onboarding for first login |
| Clients / Tasks / Properties / Calendar / Settings | PASS (Comisio 2.0 polished) | Polished pages are clean; edit/new legacy pages still raw Tailwind |
| Deals (Kanban) | PASS | Kanban polished; `DealEditPage` is legacy raw Tailwind |
| Integrations | PASS | Only real integrations rendered (Telegram + Avito); copy mentions bot `/unlink` command that **does not exist in `bot.js`** |
| Telegram bot | PASS with copy gap | `/unlink` advertised in CRM but not implemented; `/ai_balance` works but not in `/help` menu; `/lead` UX hardened in TG-UX-1..6 ✅ |
| Telegram Mini App | PARTIAL | Uses legacy `--bg-*`/`--text-*` tokens + raw `bg-[#2D5BFF]` (documented as acceptable in AGENTS.md, not a bug) |
| Admin / AI Finance | NOT FULLY TESTED | Page exists, source-scan confirms structure; live admin login needed for full verification |
| AI Coins UX | PARTIAL | 3-state invariant is locked in tests, but user-facing copy explaining "когда списывается монета" is missing in 3 places (Integrations, Settings, Dashboard tooltip) |
| Mobile | PASS for polished pages | `DealEditPage` and `ClientEditPage` not polished — bottom-nav clearance preserved on polished pages |
| Onboarding | FAIL | No first-run checklist; landing → register → dashboard with zero guidance; `/app/help`, `/app/reports`, `/app/notifications` are placeholder shells |
| Dead actions | LOW count | 1 dead bot command (`/unlink`), 3 placeholder routes (`/app/help`, `/app/reports`, `/app/notifications`), 2 placeholder `<a href="#">` on landing, 1 `alert()` for error |

**Top P0/P1 to act on next:**
1. **P1 — ONBOARDING-1**: post-signup first-run experience (no current onboarding; user lands on empty dashboard with no guidance)
2. **P1 — DEAD-ACTIONS-1**: Bot `/unlink` either implement OR remove the copy from IntegrationsPage L388-396
3. **P1 — DEAD-ACTIONS-1**: `/app/reports`, `/app/help`, `/app/notifications` — placeholder shells in production nav
4. **P1 — DEAD-LEGACY-1**: `DealEditPage`, `ClientEditPage`, `PropertyEditPage`, `ClientNewPage`, `DealNewPage`, `PropertyNewPage` still raw Tailwind (`text-slate-300` / `border-blue-300` / `bg-emerald-50`) — visual inconsistency with Comisio 2.0
5. **P1 — AI-HINTS-1**: User-facing "когда списывается AI Coin" explanation missing in 3 surfaces
6. **P1 — AUTH-UX-1**: After `pending_confirmation` register response, user has no resend-email option and no signpost; generic error catch by string matching `'already' | 'exists' | 'duplicate'`

**Block 1 (ARCH-REFACTOR-1A→1G) remains complete.** This report adds zero runtime changes.

---

## 2. Baseline validation

`npm run predeploy:local` ran 2026-06-02 on `dev` @ `7df1733`:

| Step | Result |
|---|---|
| Pre-deploy invariant checks | Pass (branch dev, no destructive Prisma drift, no `cm-overlay` re-introduction, no feature-page imports leaking, no `#2D5BFF` regression, no obvious secret-logging) |
| Backend tests (`node:test`) | **396 / 396 pass, 0 fail** (duration ~4.0 s) |
| Backend build (`tsc`) | clean |
| Frontend build (`tsc -b && vite build`) | clean — `dist/assets/index-*.js` = **952.63 kB** (gzip 257.77 kB), CSS 194.42 kB (gzip 33.08 kB). **Vite warning:** main chunk > 500 kB → consider `import()` code-split. Not a blocker for QA-1 but candidate for future PERF-1 block. |
| EU gateway HMAC tests | 31 / 31 pass |
| Final `Pre-deploy checks passed.` | ✅ |

Baseline is healthy — no failures, no flakes, no missing scripts.

---

## 3. E2E realtor workflow audit

Method: source inspection (`Read` of page files + API client signatures + handler wiring). No interactive browser session was launched (audit-only block). Behavior derived from code is marked `PASS`; behavior that needs a live click test is marked `NOT TESTED`.

### A. Auth / app shell

| Check | Result | Notes / source |
|---|---|---|
| Landing renders | PASS | `LandingPage.tsx` 984 lines; renders without auth |
| Register page renders | PASS | `RegisterPage.tsx` L68-114 |
| Login page renders | PASS | `LoginPage.tsx` L46-119 |
| Protected route redirect | PASS | `router/index.tsx:37-42` `PrivateRoute` checks `useAuthStore.user`; redirects to `/auth/login` |
| Dashboard loads after login | PASS | `LoginPage:36-40` navigates to `/admin` or `/app/dashboard` after `authApi.login` |
| Desktop nav (pill) | PASS | `DashboardLayout` + `NavGroup` (extracted in 1F.3D) |
| Mobile BottomNav + More sheet | PASS | `MobileMoreSheet` (extracted in 1F.3D) |
| Spotlight search (⌘K) | NOT TESTED | `SpotlightSearch.tsx` 425 lines exists; binding correctness needs live keypress |
| User dropdown / coins display | NOT TESTED | Live render needed |

**Friction findings:**
- **AUTH-UX-1 (P1):** Both `LoginPage` and `RegisterPage` render brand markup twice — `auth-brand` aside (L48-57 / L70-79) **and** card-internal `<span>comisio</span>` (L61 / L83). Visual redundancy on a narrow card.
- **AUTH-UX-1 (P1):** `LoginPage:42` swallows all errors into `'Неверный email или пароль'` — server 500, network down, rate-limit, locked account, expired email confirmation all look identical to the user.
- **AUTH-UX-1 (P1):** `RegisterPage:60-64` parses server error by lowercase string match `'already' | 'exists' | 'duplicate'` — fragile to backend message changes; non-English server messages would slip through to "Ошибка регистрации. Проверь данные…" generic.
- **AUTH-UX-1 (P2):** `RegisterPage:52-54` `pending_confirmation` branch shows success copy but offers no "Resend email" / no link to "Уже подтвердили? Войти". User is stranded.
- **AUTH-UX-1 (P2):** "Уже 1 200+ риэлторов работают в Comisio" (`LoginPage:56`, `RegisterPage:78`) — hardcoded marketing number, not derived from anything. Acceptable copy but unverifiable.
- **AUTH-UX-1 (P3):** Uses raw `text-blue-600`, `text-gray-900`, `border-gray-200` instead of `--c-accent` / `--c-ink` / `--c-line` tokens. Violates the COMISIO 2.0 token rule from AGENTS.md.
- **AUTH-UX-1 (P3):** Password reveal toggle (`LoginPage:83-89`) absolutely-positioned over input with hardcoded `top-8` — fragile to label-height changes.

### B. Clients

| Check | Result | Notes |
|---|---|---|
| `/app/dashboard/clients` loads | PASS | `ClientsListPage.tsx` 508 lines, Comisio 2.0 polished |
| Search / status tabs | PASS | `cl-status-tabs` + search |
| Open `ClientQuickView` | PASS | `ClientQuickView` component |
| Create client | PASS | `ClientNewPage` (legacy raw Tailwind) at `/app/dashboard/clients/new` |
| Edit client (`/app/clients/:id`) | PASS but legacy | `ClientEditPage.tsx` uses raw Tailwind colors |
| Create deal from QuickView | NOT TESTED | Live click needed |
| Create task from QuickView | NOT TESTED | Live click needed |
| Pagination | PASS | `Pagination` primitive from 1E |
| Delete client | PASS | `ClientsListPage:421` `() => void handleDelete(client.id)` |

**Friction findings:**
- **DEAD-LEGACY-1 (P1):** Two route prefixes for clients: `/app/dashboard/clients` (list/new) AND `/app/clients/:id` (edit). Inconsistent — every other entity uses `/app/<entity>`. Smells like a leftover from an early dashboard-nested experiment. Worth a routing audit.
- **CLIENTS-UX (P2):** No empty-state guidance on `/app/dashboard/clients` — needs to verify what `<EmptyState>` renders when `clients.length === 0`.

### C. Deals

| Check | Result | Notes |
|---|---|---|
| Kanban loads | PASS | `DealsKanbanPage.tsx` 751 lines, Comisio 2.0 polished |
| Create deal modal | PASS | `CreateDealModal` extracted in 1F.3A |
| Open `DealQuickView` | PASS | Migrated to ModalShell in 1B.5 |
| Create task from QuickView | PASS | `CreateTaskModal` exists |
| Schedule showing from QuickView | PASS | `ScheduleShowingModal` exists |
| Nested-modal ESC behavior | PASS | ModalShell module-level `modalStack` handles topmost-only (1B) |
| Full deal card (`/app/deals/:id`) | PASS but legacy | `DealEditPage.tsx` 628 lines — raw Tailwind (`border-slate-100`, `border-blue-300`, `text-slate-600`, `border-rose-100`) |
| Stage/status transitions | PASS | `DealEditPage:591` `changeStage` handler |
| Export CSV | PASS | `DealsKanbanPage:469` `exportCsv` handler |

**Friction findings:**
- **DEAL-EDIT-LEGACY (P1):** `DealEditPage` is the most-visited "deep" page — visual inconsistency with Comisio 2.0 polished kanban is jarring. Documented in AGENTS.md "Deferred — Legacy edit/new pages" but worth scoping a dedicated `DEAL-EDIT-POLISH-1` block.

### D. Tasks

| Check | Result | Notes |
|---|---|---|
| Tasks page loads | PASS | `TasksPage.tsx` 525 lines, Comisio 2.0 polished |
| Create task via `CreateTaskPanel` | PASS | Migrated to ModalShell in 1F.3C |
| `TaskQuickView` opens | PASS | Migrated to ModalShell in 1B |
| Status toggle | PASS | `tasks-changed` event preserved |
| Grouping (overdue/today/soon/later/no date) | PASS | `tk-*` row styling per group |
| Relation to client/deal | PASS | After 1G.4 ownership fix |

### E. Properties

| Check | Result | Notes |
|---|---|---|
| Properties page loads | PASS | `PropertiesListPage.tsx` 490 lines, Comisio 2.0 polished |
| Create property | PASS | `CreatePropertyModal` extracted in 1F.3B |
| Photo upload / preview / remove | NOT TESTED | Live UI needed |
| Grid / list switch | PASS | `ViewSwitch` primitive |
| Edit link | PASS but legacy | `PropertyEditPage` raw Tailwind |
| Delete | PASS | `PropertyEditPage:200` — **uses raw `alert()` for error** instead of toast |
| Property ↔ deal relation | PASS | Verified via 1G.3 ownership tests |

**Friction findings:**
- **DEAD-ACTIONS-1 (P2):** `PropertyEditPage.tsx:200` uses `alert(getApiErrorMessage(err, 'Не удалось удалить объект'))` — should use `ToastContainer`. Inconsistent with rest of CRM error display.

### F. Calendar

| Check | Result | Notes |
|---|---|---|
| Month / week switch | PASS | `CalendarPage.tsx` 360 lines, polished |
| Create event | PASS | `CreateEventModal` on ModalShell |
| Tasks / showings / deals render | PASS | Event-loading preserved |
| Google sync modal | PASS (intentionally blocked) | `GoogleSyncModal:28` has disabled button + clear "Скоро будет доступно" notice. **Acceptable "coming soon".** |

**Friction findings:**
- **DEAD-ACTIONS-1 (P3):** `GoogleSyncModal` lists 4 promised features without a roadmap date or "Notify me" signup. Acceptable for MVP but a "уведомить когда выйдет" subscribe button would set expectations.

### G. Integrations

| Check | Result | Notes |
|---|---|---|
| Page loads | PASS | `IntegrationsPage.tsx` 503 lines, polished |
| Telegram status | PASS | `telegramApi.status()` |
| Telegram token reveal | PASS | `token.command` + `token.botUrl` |
| Avito OAuth connect | PASS | `avitoApi.getOAuthUrl()` redirects to Авито |
| Avito import | PASS | `avitoApi.importItems()` |
| Avito disconnect | PASS | `confirm()` guard + `avitoApi.disconnect()` |
| Bot commands list (L386-397) | **PARTIAL** | **`/unlink` advertised but NOT implemented in `bot.js`** |

**Friction findings:**
- **DEAD-ACTIONS-1 (P1):** `IntegrationsPage.tsx:390` advertises bot command `/unlink — Отвязать через приложение`. `telegram-bot/src/bot.js` has **zero handler for `/unlink`**. User who types `/unlink` to the bot will get the catch-all/free-text response (most likely the AI lead parser will try to parse "/unlink" as a lead). **Either implement the handler OR remove the line.**
- **INTEGRATIONS-UX (P2):** No "Что делает каждая команда" expanded help; commands listed without examples. New realtor doesn't know `/today` shows tasks AND showings.
- **INTEGRATIONS-UX (P3):** `KpiCube` "Подключено" shows `1 / 2` (or `0 / 2`) — but the `2` is hardcoded `totalReal = 2` (L186). If a 3rd integration is added, this will silently lie until updated.

### H. Settings

| Check | Result | Notes |
|---|---|---|
| Profile save | PASS | `SettingsPage:524` |
| Password change | PASS | `SettingsPage:573` |
| Notifications toggles | NOT TESTED | Live UI needed |
| Modules toggles | NOT TESTED | Live UI needed |
| Telegram token reveal | PASS, **sensitive preserved** | `SettingsPage:656` + `SettingsPage:612` connect/disconnect |
| API key one-time reveal | PASS, **sensitive preserved** | `SettingsPage:777` `createKey` |
| API key revoke | NOT TESTED | Live UI needed |
| No token leaks in logs | PASS | Verified by 1G.5 source-scan tests for bot, plus AGENTS.md secret rules |

### I. Admin AI Finance

| Check | Result | Notes |
|---|---|---|
| Admin page loads | NOT TESTED | Requires `ADMIN_EMAILS` membership |
| Summary KPIs | NOT TESTED | `AdminAiFinanceSection.tsx` source exists |
| Usage table + filters | NOT TESTED | Live admin login needed |
| CSV export | NOT TESTED | Live admin login needed |
| `providerCost / callStatus / duration / tokens` populated | PASS (locked by tests) | 1G.5 + 1G.6 source-scan tests assert all SpendOptions persisted with `Prisma.Decimal` precision |

**Note:** Source-scan tests in 1G.5/1G.6 lock the *write* path (spend → ledger row shape). The admin *read* path (`adminAiFinance.service.ts` aggregations + CSV column ordering) was NOT in scope of 1G.6 and remains uncovered. Candidate for `ADMIN-AI-FINANCE-QA-1`.

---

## 4. Dead / empty / fake actions audit

Method: `rg` for `TODO|FIXME|coming soon|скоро|console.log|alert(|href="#"|onClick={() => {}}` + targeted page reads. Negative findings recorded too.

| Page / file | Action | Current behavior | Expected | Severity | Fix block |
|---|---|---|---|---|---|
| `IntegrationsPage.tsx:390` | `/unlink` listed in bot commands | Bot has no handler; will fall through to AI parser | Either implement `/unlink` in bot.js OR remove the row | **P1** | DEAD-ACTIONS-1 / TELEGRAM-UX-1 |
| `router/index.tsx:64-74` | `/app/reports` route | Renders placeholder `AppSectionPage` hero with "Вернуться в dashboard" CTA | Either build reports OR remove from nav | **P1** | DEAD-ACTIONS-1 |
| `router/index.tsx:76-86` | `/app/help` route | Same placeholder | Either build help OR remove from nav | **P1** | DEAD-ACTIONS-1 |
| `router/index.tsx:88-98` | `/app/notifications` route | Same placeholder | Either build notifications OR remove from nav | **P1** | DEAD-ACTIONS-1 |
| `PropertyEditPage.tsx:200` | Delete-property error | Uses `alert()` | Use `ToastContainer` (consistent with rest of app) | P2 | DEAD-ACTIONS-1 |
| `LandingPage.tsx:448, 925` | Logo `<a href="#">` | Reloads page to top with no-op fragment | Either link to landing root `/` OR change to `<span>` | P3 | DEAD-ACTIONS-1 |
| `GoogleSyncModal.tsx:28` | "Подключить Google" disabled button | Disabled with "Скоро будет доступно" copy | Acceptable. Optional "Notify me" subscribe | P3 | (deferred) |
| `DealEditPage.tsx:459, 568-580, 591` | Quick-action stage buttons | Functional but raw Tailwind | Polish to Comisio 2.0 tokens | P1 | DEAL-EDIT-POLISH-1 |
| `ClientEditPage.tsx` (full file) | All UI | Functional but raw Tailwind | Polish to Comisio 2.0 | P1 | CLIENT-EDIT-POLISH-1 |
| `PropertyEditPage.tsx` (full file) | All UI | Functional but raw Tailwind | Polish to Comisio 2.0 | P1 | PROPERTY-EDIT-POLISH-1 |
| `TgNotLinkedPage.tsx:53` | CTA button | Uses raw `bg-[#2D5BFF]` + `rgba(45,91,255,0.5)` shadow | Use Telegram-Mini-App `--accent` token | P3 | TELEGRAM-MINIAPP-POLISH-1 (documented acceptable per AGENTS.md) |

**Negative findings (clean):**
- ✅ Zero `TODO` / `FIXME` in `frontend/src` (excluding test files)
- ✅ Zero empty `onClick={() => {}}` handlers
- ✅ Zero `console.log` left in shipped frontend code
- ✅ Zero `href=""` empty anchors
- ✅ No fake integrations (no fake Cian / Domclick / WhatsApp cards rendering)
- ✅ KPI cubes use `—` for empty data (verified `DashboardPage:72`, `IntegrationsPage:251,261`) — no fake zeros
- ✅ AI Banner is presentation-only (no LLM calls) — per AGENTS.md rule, verified in `IntegrationsPage:193-197`

---

## 5. New-user onboarding / hints audit

**Current state:** zero onboarding. After `RegisterPage` → `/app/dashboard` lands user on an empty dashboard with no first-run guide, no checklist, no "connect Telegram" CTA, no demo data toggle.

Concrete RU copy proposals:

| Screen | Current state | User friction | Suggested hint / copy | CTA | Severity | Fix block |
|---|---|---|---|---|---|---|
| Dashboard (first login, empty data) | Renders skeleton cards then `nothing here yet` slots | "Что мне делать?" | Top banner: «Comisio готов к работе. Подключите Telegram-бота — заявки из чатов попадут в CRM автоматически, или добавьте первого клиента вручную.» | `Подключить Telegram` (primary, → `/app/integrations#int-telegram`) + `Добавить клиента` (secondary, → `/app/dashboard/clients/new`) | P1 | ONBOARDING-1 |
| Clients empty list | `<EmptyState>` (TODO verify text) | No guidance on lead sources | Empty-state: «Пока нет клиентов. Добавьте первого вручную или подключите Telegram — бот создаёт клиента из каждого /lead.» | `Добавить клиента` + `Подключить Telegram` | P1 | EMPTY-STATES-1 |
| Deals empty kanban | Currently shows columns with no cards | No guidance | Empty-state inside `inquiry` column: «Сюда попадают новые лиды. Создайте сделку вручную или отправьте /lead в Telegram-бот.» | `+ Новая сделка` | P1 | EMPTY-STATES-1 |
| Tasks empty | Verify | Same | Empty-state: «Задачи появятся, когда вы создадите сделку или запланируете показ. Можно сразу создать задачу — она привяжется к клиенту/сделке.» | `+ Новая задача` | P1 | EMPTY-STATES-1 |
| Properties empty | Verify | Same | Empty-state: «Объекты можно добавить вручную или импортировать с Авито после подключения интеграции.» | `+ Объект` + `Подключить Авито` | P1 | EMPTY-STATES-1 |
| Calendar empty | Renders empty grid | Same | Soft hint at top of grid: «События появятся, когда у задач или показов будет дата.» | `Создать событие` | P2 | EMPTY-STATES-1 |
| Integrations (no integration connected) | Already has `InsightBanner` with "Подключите Telegram и Авито…" copy ✅ | Mostly clean | Add: «Coin списывается только когда AI успешно распознал заявку. Если AI недоступен или не понял текст — списания не будет.» | (text only) | P2 | AI-HINTS-1 |
| Telegram-connect token panel | `IntegrationsPage:369-382` shows `token.command` | Realtor unfamiliar with bots doesn't know what /start does | Add 3-line how-to next to code: «1) Откройте бота. 2) Отправьте команду /start КОД. 3) Бот ответит "Добро пожаловать" — после этого заявки из ваших чатов будут попадать в CRM.» | `Открыть бота` (already exists) | P2 | ONBOARDING-1 |
| AI Coins balance (TODO verify location) | Shown in user menu? | Realtor doesn't know what 1 Coin buys | Hover tooltip: «1 Coin = 1 успешный AI-разбор заявки или сообщения. Не списывается при ошибке или фолбэке.» | — | P1 | AI-HINTS-1 |
| Settings → Telegram | Already has connection card | Same as Integrations | Mirror the bot how-to from Integrations | — | P2 | ONBOARDING-1 |
| Post-signup first screen | `RegisterPage:57` → `/app/dashboard` | No first-run experience | Modal on first dashboard mount (localStorage flag `comisio.onboarding.seen.v1`): 3 steps — «1. Подключите Telegram (или пропустите). 2. Добавьте 1 клиента. 3. Создайте 1 сделку.» с прогресс-меткой | `Начать тур` + `Пропустить` | P1 | ONBOARDING-1 |

**Specific recommendation:** make the first-run checklist a **dismissible card** on the dashboard (not a modal) so realtors who already know what they're doing aren't gated. The localStorage flag prevents re-show.

---

## 6. Auth / registration / login friction audit

Already covered in §3.A. Key items:

| Issue | File:line | Severity | Recommended copy / fix | Fix block |
|---|---|---|---|---|
| Generic login error swallows all failures | `LoginPage.tsx:42` | P1 | Branch by status code: 401 → "Неверный email или пароль", 429 → "Слишком много попыток. Попробуйте через 1 минуту.", 5xx → "Сервер временно недоступен. Попробуйте позже.", network → "Нет соединения. Проверьте интернет." | AUTH-UX-1 |
| String-match server error parsing on register | `RegisterPage.tsx:60-64` | P1 | Backend should return a stable error code (e.g. `EMAIL_TAKEN`) and frontend should switch on `error.code`, not message text | AUTH-UX-1 |
| No resend-confirmation after `pending_confirmation` | `RegisterPage.tsx:52-54` | P2 | Add "Не получили письмо? Отправить ещё раз" button (calls `authApi.resendConfirmation`) | AUTH-UX-1 |
| Dual brand block (aside + card) | `LoginPage.tsx:48-57 + 60-62`, `RegisterPage.tsx:70-79 + 82-84` | P2 | Pick one — keep `auth-brand` aside on desktop, drop the duplicate card-internal logo | AUTH-UX-1 |
| Raw Tailwind colors in auth pages | `Login/Register` multiple | P3 | Use `--c-accent` / `--c-ink-2` / `--c-line` tokens to match COMISIO 2.0 | AUTH-UX-1 |
| No `Забыли пароль?` on register screen | `RegisterPage` | P3 | Add link "Уже есть аккаунт и забыли пароль?" → `/auth/forgot-password` | AUTH-UX-1 |
| Marketing claim "1 200+ риэлторов" not validated | `LoginPage:56`, `RegisterPage:78` | P3 | Either verify the number against analytics or soften to "Растёт команда риэлторов" | AUTH-UX-1 |
| Password reveal toggle position fragile | `LoginPage:83-89` | P3 | Use the same pattern as `RegisterPage` (no toggle there) or extract a `PasswordInput` primitive | AUTH-UX-1 |

**Auth behavior NOT changed in this block.**

---

## 7. Telegram bot + Mini App friction audit

### Bot copy & coverage

| Check | Source | Severity | Note |
|---|---|---|---|
| `/start <code>` linking | `bot.js handleStart` (verified by 1G.5 tests) | PASS | Anti-replay + atomic transaction locked by tests |
| `/lead` flow | `bot.js handleLeadStart` (TG-UX-1..6 done) | PASS | Skip / cancel / confirm hardened in TG-UX series |
| Free-text lead intake | `bot.js handleFreeTextLead` | PASS | AI coin 3-state invariant locked by 1G.5 |
| `/today` | `bot.js handleToday` | PASS | |
| `/rent` | `bot.js` L1098 + handler | PASS | Compact list / select / detail / back (TG-UX-3 done) |
| `/ai_balance` | `bot.js handleAiBalance` L370-389 | PASS | Returns monthlyRemaining + monthlyLimit + purchasedBalance + resetInDays |
| `/mydeals` | `bot.js` L1140 | PASS | Implemented further down — initial dispatch line 1095-1099 incomplete view; full handler exists |
| `/stats` | `bot.js` L1159 | PASS | Same |
| `/add_client` | `bot.js` L1174 | PASS | Same |
| **`/unlink`** | **NOT IMPLEMENTED** | **P1** | Advertised in `IntegrationsPage.tsx:390` — sending `/unlink` to the bot will fall through to free-text/AI parser. **Real dead bot command.** |
| `/help` | NOT IMPLEMENTED | P2 | `BotFather` `setCommands` (L100-103) registers `add_client`/`mydeals` etc. but no `/help` handler. Reply button `⚙️ Помощь` works (L1135) but `/help` does not. |
| Error friendly copy | `getUserFriendlyError` (TG-UX-5 done) | PASS | Confirmed in earlier blocks |
| `🌐 Открыть Comisio` button | `bot.js` L1121 | PASS | Build link + Mini App fallback |
| Account not linked message | NOT TESTED | — | Need live verification of unlinked user typing `/lead` |

### Mini App (`/tg/*`)

| Check | Source | Severity | Note |
|---|---|---|---|
| `TgAuthPage` HMAC auth | `TgAuthPage.tsx` (BL-027 done) | PASS | |
| `TgNotLinkedPage` copy | `TgNotLinkedPage.tsx` L18-47 | PASS | Clear 4-step instructions |
| `TgNotLinkedPage` CTA visual | `TgNotLinkedPage.tsx:53` | P3 | Uses raw `bg-[#2D5BFF]` (legacy blue) — Mini App still on `--accent`/`--bg-*`/`--text-*` legacy tokens per AGENTS.md L410. **Documented acceptable.** |
| `TgDashboardPage`, `TgDealPage`, `TgClientPage` | exist | NOT TESTED | Live Mini App needed |

**Specific recommendation (P1):** Implement `/unlink` in `bot.js` — either as a real handler that calls `telegramApi.revoke()` backend, OR change the IntegrationsPage line to "Отвязать можно только из CRM" to honestly reflect current behavior.

**Specific recommendation (P2):** Add `/help` handler in `bot.js` that prints `COMMAND_MENU` (already defined at L349-356).

---

## 8. AI Coins / AI explanation audit

The 3-state invariant (success=1 / fallback=0 / error=0) is locked by tests (1G.5 + 1G.6). **The technical contract is solid.** The user-facing **explanation** of the contract is missing in 3 places.

| Surface | Current state | Friction | Suggested copy | Severity | Fix block |
|---|---|---|---|---|---|
| Telegram bot `/ai_balance` reply | Shows numbers only (`bot.js:377-389`) | No explanation of when coin is consumed | Append: «1 Coin = 1 успешный AI-разбор. При ошибке или фолбэке монета не списывается.» | P1 | AI-HINTS-1 |
| Integrations page Telegram card | Lists commands but no AI explanation | Realtor doesn't connect "send /lead" → "AI charges 1 Coin if it worked" | Add a small "Как работает AI" pill below the commands list with the same one-liner + link to docs (when written) | P1 | AI-HINTS-1 |
| Settings page (if Coins visible there) | TODO verify | Same | Tooltip on Coins balance: «Coin списывается только когда AI успешно распознал заявку. При ошибке провайдера или отсутствии ключа — 0 Coins.» | P1 | AI-HINTS-1 |
| Dashboard top user-menu / Coins indicator | TODO verify | Realtor doesn't see balance unless they go to Settings | Add small Coins counter next to user avatar in `DashboardLayout` header with click-to-Settings | P2 | AI-HINTS-1 |
| Bot lead intake response (`/lead` success) | TODO verify exact text in `handleLeadStart` | Realtor doesn't see "AI -1 / no charge" indicator | Bot reply should show «🤖 Распознано AI · -1 Coin» on success and «📝 Сохранено вручную · 0 Coins» on fallback | P2 | AI-HINTS-1 |
| Admin AI Finance dashboard help | TODO verify | Admin doesn't know what `callStatus = 'fallback'` means in column | Hover help on table column header explaining the 3-state | P3 | AI-HINTS-1 |

**Specific recommendation:** ship one shared `<AiCoinExplain>` component (one-liner + tooltip) and drop it into all 5+ surfaces — keeps the copy consistent.

---

## 9. Mobile UX audit

Method: CSS media-query inspection + class-name scan. No real-device test in this block.

| Width | Surface | Source | Status | Note |
|---|---|---|---|---|
| 390 px | Dashboard | `dashboard.css` + `dash-liquid-card` | PASS | KPI cubes drop to 2×2 (`col-span-12 lg:col-span-8` etc.) |
| 390 px | Deals kanban | `deals.css` | PASS | Polished, mobile-tested per AGENTS.md |
| 390 px | DealEditPage | raw Tailwind | FAIL | No mobile breakpoint discipline; horizontal scroll likely on quick-action grid |
| 390 px | ClientEditPage | raw Tailwind | FAIL | Same |
| 390 px | PropertyEditPage | raw Tailwind | FAIL | Same |
| 390 px | ModalShell mobile sheet | `styles/modals.css` | PASS | Bottom-sheet variant via media query (1B) |
| 390 px | CreateDealModal | ModalShell | PASS | Migrated to ModalShell in 1B.5 |
| 390 px | CreatePropertyModal | ModalShell | PASS | 1B.6 |
| 390 px | CreateTaskPanel | ModalShell | PASS | 1F.3C |
| 390 px | BottomNav + More sheet | `styles/layout.css` | PASS | 1F.3D |
| 430 px | Same as 390 (no major reflow expected) | — | PASS (polished) / FAIL (legacy edit pages) | |
| 768 px (tablet) | All polished pages | feature CSS | PASS | Polish range explicit per Comisio 2.0 standard |
| 768 px | Footer safe area | `AppFooter.tsx` | PASS | "mobile clearance" preserved per APP-FOOTER-1 task |
| 768 px | Spotlight | `SpotlightSearch.tsx` | NOT TESTED | Needs live ⌘K |

| Issue | Severity | Fix block |
|---|---|---|
| Legacy edit/new pages have no responsive discipline | P1 | MOBILE-PASS-1 (or batched into the per-page polish blocks) |
| No real-device verification in this audit (audit-only) | — | Done in MOBILE-PASS-1 |

---

## 10. Issues table (consolidated)

| # | Page / file | Issue | Severity | Recommended block |
|---|---|---|---|---|
| 1 | `bot.js` + `IntegrationsPage.tsx:390` | `/unlink` advertised but no bot handler | P1 | TELEGRAM-UX-1 |
| 2 | `router/index.tsx:64-98` | 3 placeholder routes (`/app/reports`, `/help`, `/notifications`) | P1 | DEAD-ACTIONS-1 |
| 3 | `DealEditPage.tsx`, `ClientEditPage.tsx`, `PropertyEditPage.tsx`, `*NewPage.tsx` | Raw Tailwind, no Comisio 2.0 polish, no mobile discipline | P1 | DEAL-EDIT-POLISH-1 / CLIENT-EDIT-POLISH-1 / PROPERTY-EDIT-POLISH-1 |
| 4 | All onboarding surfaces | No first-run experience, empty-states are bare | P1 | ONBOARDING-1 + EMPTY-STATES-1 |
| 5 | AI Coins explanation | Missing in 5+ surfaces | P1 | AI-HINTS-1 |
| 6 | `LoginPage.tsx` + `RegisterPage.tsx` | Auth friction (generic errors, string match, no resend, dual brand, raw Tailwind) | P1 | AUTH-UX-1 |
| 7 | `PropertyEditPage.tsx:200` | `alert()` for error | P2 | DEAD-ACTIONS-1 |
| 8 | `LandingPage.tsx:448,925` | `<a href="#">` logo links | P3 | DEAD-ACTIONS-1 |
| 9 | `IntegrationsPage.tsx:186` | Hardcoded `totalReal = 2` for KPI denominator | P3 | INTEGRATIONS-UX-1 |
| 10 | `TgNotLinkedPage.tsx:53` | Raw `bg-[#2D5BFF]` in Mini App | P3 | TELEGRAM-MINIAPP-POLISH-1 (deferred per AGENTS.md) |
| 11 | `dist/assets/index-*.js` | 952 kB main chunk, Vite warns >500 kB | P2 | PERF-1 (code-split) |
| 12 | Admin AI Finance | No backend regression tests for read path / CSV column order | P2 | ADMIN-AI-FINANCE-QA-1 |

---

## 11. Recommended fix blocks (suggested order)

| # | Priority | Block | Scope | Why | Files likely touched | Risk | Suggested order |
|---|---|---|---|---|---|---|---|
| 1 | **P1** | **DEAD-ACTIONS-1** | Remove or implement: `/unlink` bot command, `/app/reports`, `/app/help`, `/app/notifications`, `PropertyEditPage alert()`, landing `href="#"`. Pick implement-or-remove per item. | Stop shipping clickable lies. Each one erodes trust on first use. | `router/index.tsx`, `IntegrationsPage.tsx`, `bot.js`, `PropertyEditPage.tsx`, `LandingPage.tsx` | Low — mostly deletions/copy | **1st** |
| 2 | **P1** | **AUTH-UX-1** | Better login/register errors + resend confirmation + token cleanup + dual-brand fix | First touch with the product. Currently feels low-effort. | `LoginPage.tsx`, `RegisterPage.tsx`, backend `auth.controller.ts` (return error codes) | Low–Medium | **2nd** |
| 3 | **P1** | **ONBOARDING-1** + **EMPTY-STATES-1** | First-run dashboard card (dismissible) + concrete empty-state copy for Clients/Deals/Tasks/Properties/Calendar | Without this, new realtors bounce. Lowest-cost retention lever. | New `OnboardingCard.tsx`, edits to 5 list pages, localStorage flag | Low | **3rd** |
| 4 | **P1** | **AI-HINTS-1** | New `<AiCoinExplain>` + drop into bot `/ai_balance`, Integrations, Settings, Dashboard, lead intake reply | Users don't trust AI Coin math until it's explained. | New comp + 5 callsites + bot copy | Low | **4th** |
| 5 | **P1** | **TELEGRAM-UX-1** | Implement `/unlink` + `/help` handlers in bot.js | Closes the dead-action loop (overlaps with #1 — can merge) | `bot.js` | Low | **5th (or merge into #1)** |
| 6 | P2 | **DEAL-EDIT-POLISH-1** | Polish `DealEditPage` to Comisio 2.0 tokens + mobile breakpoints | Most-visited deep page, most jarring visual gap | `DealEditPage.tsx`, `deals.css` | Medium — long file | After P1 batch |
| 7 | P2 | **CLIENT-EDIT-POLISH-1** | Same for `ClientEditPage` + `ClientNewPage` | | `ClientEditPage.tsx`, `ClientNewPage.tsx`, `clients.css` | Medium | Parallel with #6 |
| 8 | P2 | **PROPERTY-EDIT-POLISH-1** | Same for `PropertyEditPage` + `PropertyNewPage` + `DealNewPage` | | `*EditPage.tsx`, `*NewPage.tsx`, feature CSS | Medium | Parallel with #6 |
| 9 | P2 | **MOBILE-PASS-1** | Real-device 390/430/768 pass on polished + edit pages | After #6-8, do a single comprehensive pass | Verification + small CSS fixes | Low | After #6-8 |
| 10 | P2 | **ADMIN-AI-FINANCE-QA-1** | Backend regression tests for `adminAiFinance.service.ts` (summary aggregates, paginated usage table, CSV column order/escaping) | The write side is locked (1G.6); the read side is not | New `backend/test/admin-ai-finance.contract.test.ts` | Low | When admin features stabilize |
| 11 | P2 | **PERF-1** | Vite code-split (lazy-load admin + heavy modals) to bring main chunk under 500 kB | Build-warning cleanup; performance for slow networks | `router/index.tsx` lazy imports, `vite.config.ts` | Medium — bundle behavior | After P1 stabilization |
| 12 | P2 | **INTEGRATIONS-UX-1** | Derive `totalReal` from integration list; add "how it works" expanded help | Stop hardcoding 2 | `IntegrationsPage.tsx` | Low | Bundle with onboarding/AI hints |
| 13 | P3 | **TELEGRAM-MINIAPP-POLISH-1** | Polish Mini App to share more tokens (deferred per AGENTS.md) | Cosmetic | Mini App pages + `--bg-*`/`--text-*` token doc | Medium | Last |

---

## 12. Deferred items

- **`/lead` end-to-end live test** with a real Telegram chat → CRM lead creation. Requires staging access + real bot token. Out of scope for audit-only block.
- **Admin AI Finance page live click test.** Requires `ADMIN_EMAILS` membership.
- **SpotlightSearch live ⌘K test.** Audit verified the file exists (425 lines) but did not simulate keyboard binding.
- **Photo upload preview/remove in CreatePropertyModal.** Audit confirmed file exists + ModalShell-migrated; live upload flow needs browser session.
- **Calendar Google sync.** Locked behind "Скоро будет доступно" — no work to verify.
- **Playwright route-smoke tests.** Still requires explicit user approval per AGENTS.md / next-execution-plan; not added here.

---

## 13. Next recommendation

After this audit:
1. **Pick the P1 fix-block batch (#1-#5 above)** and execute them as a single grouped block (call it `FLOW-FIX-1`) — they're all low-risk, copy-heavy, and reinforce each other (dead actions → onboarding fills the gap → AI hints explain coins → auth errors land users gracefully).
2. After `FLOW-FIX-1`, the next 3 polish blocks (`DEAL-EDIT-POLISH-1`, `CLIENT-EDIT-POLISH-1`, `PROPERTY-EDIT-POLISH-1`) can run in parallel — each touches a different feature.
3. `MOBILE-PASS-1` should follow the polish blocks (don't pass-test pages that are about to be re-styled).
4. `PERF-1` and `ADMIN-AI-FINANCE-QA-1` are independent — defer to a stabilization sprint.
5. `REFERRAL-FOUNDATION-1` / `SEO-BASE-1` remain Phase 5 candidates and don't block Phase 4 closeout.

**Block 1 (ARCH-REFACTOR-1A→1G) remains complete.** This QA report is the formal entry into Phase 4 product QA.

---

## Appendix — FLOW-FIX-1A status (2026-06-02)

A scoped follow-up block executed the dead-actions / placeholder-routes subset of FLOW-FIX-1.

### Fixed (4 issues from §10 issues table)

| # | Original finding | Fix applied | File |
|---|---|---|---|
| 1 | `/unlink` advertised in IntegrationsPage but bot has no handler — falls through to AI parser | Added `/unlink` text matcher in bot dispatcher that responds: «Отключение Telegram выполняется в CRM: Настройки → Интеграции → Telegram. Я не буду обрабатывать эту команду как заявку.» **No backend call — pure command guard.** Also added `/help` handler that sends `CONNECTED_TEXT + COMMAND_MENU` so users can discover commands. | `telegram-bot/src/bot.js` L1095-1115 |
| 2 | `/app/reports`, `/app/help`, `/app/notifications` placeholder shells in production nav | (a) `defaultModules.reports` flipped `true → false` — hides `/app/reports` from desktop analytics nav block AND `MobileMoreSheet`. Backend can opt-in per-account when reports ship. (b) Desktop + mobile notification bell buttons removed (both also had a fake always-on red dot). (c) `/app/help` orphan route left untouched — no UI link points to it; cheap to keep for future. Routes themselves remain in router for deep-link safety. | `frontend/src/components/layout/DashboardLayout.tsx` L161-173, L673-675, L732 |
| 7 | `PropertyEditPage.tsx:200` `alert()` for delete error | One-line swap: `alert(getApiErrorMessage(...))` → `setServerError(getApiErrorMessage(...))`. Local `serverError` state + render plumbing already existed. | `frontend/src/features/properties/pages/PropertyEditPage.tsx:200` |
| 8 | `LandingPage.tsx:448, 925` logo `<a href="#">` | Both swapped to `href="/"` (semantic homepage). Classes/visual unchanged. | `frontend/src/features/landing/LandingPage.tsx:448, 925` |

### Not in FLOW-FIX-1A scope (deferred to later FLOW-FIX-1B/C/...)

- AUTH-UX-1 — login/register friction (status-code branched errors, stable backend codes, resend confirmation, unified brand block)
- ONBOARDING-1 — first-run dashboard card with 3 steps
- EMPTY-STATES-1 — concrete RU copy for empty Clients/Deals/Tasks/Properties/Calendar
- AI-HINTS-1 — shared `<AiCoinExplain>` component dropped into 5 surfaces
- DEAL-EDIT / CLIENT-EDIT / PROPERTY-EDIT-POLISH-1 — legacy edit/new page polish
- MOBILE-PASS-1, PERF-1, ADMIN-AI-FINANCE-QA-1, INTEGRATIONS-UX-1, TELEGRAM-MINIAPP-POLISH-1

### Validation (2026-06-02 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: 396 / 396 pass (unchanged — 1G.5 bot source-scan tests still pass; they assert env/secret invariants, not which commands exist)
- Backend build: clean
- Frontend build: clean — main chunk 951.60 kB (gzip 257.59 kB) — **1 kB smaller** vs FLOW-QA-1 baseline (removed notification bell SVG + handler)
- EU gateway HMAC tests: 31 / 31 pass
- Final `Pre-deploy checks passed.` ✅
- Source scans clean: no remaining `alert(` in PropertyEditPage; no remaining `href="#"` in LandingPage; `/unlink` and `/help` matchers present in bot.js; `/app/reports` only reachable via `modules.reports && ...` guard (now false by default); no `navigate('/app/notifications')` call remains in DashboardLayout runtime code.

### What was NOT touched in FLOW-FIX-1A

- Zero Prisma schema / migration changes
- Zero AI ledger / spend-policy / ownership / auth-middleware touches
- Zero EU gateway changes
- Zero dependency additions (no Playwright / Cypress / Husky)
- Zero `AppSectionPage.tsx` changes (placeholder template stays for future use)
- Zero changes to bot lead-parsing flow (only command guards added BEFORE AI fallthrough at L1206)
- Zero route removals (placeholder routes stay in `router/index.tsx` to keep deep links non-404)
- Production / `main` untouched

**Next recommended block:** FLOW-FIX-1B = AUTH-UX-1 + ONBOARDING-1 + EMPTY-STATES-1 + AI-HINTS-1 (still low-risk, copy-heavy, but slightly bigger than 1A).

---

## Appendix — FLOW-FIX-1B / AUTH-UX-1 status (2026-06-02)

Закрыта `auth friction` часть FLOW-QA-1 §10 issue #6 без изменений безопасности.

### Что исправлено

| Источник в §10 | Что сделано | Файлы |
|---|---|---|
| Generic login error swallows all failures | Login теперь ветвится: по `code` (`INVALID_CREDENTIALS` / `VALIDATION_ERROR` / `SERVER_ERROR`) с fallback на HTTP-статус (401 / 429 / 5xx / network → разная RU копия). | `LoginPage.tsx`, `api/errors.ts`, `auth.controller.ts` |
| Fragile string-match parsing on register (`'already'/'exists'/'duplicate'`) | RegisterPage теперь читает `code` (`EMAIL_TAKEN` / `VALIDATION_ERROR` / `SERVER_ERROR`); ломкий `.toLowerCase().includes(...)` удалён. | `RegisterPage.tsx`, `auth.controller.ts` (409 теперь включает `code: 'EMAIL_TAKEN'`) |
| ResetPasswordPage swallows error + bounces silently | Теперь показывает явное сообщение с разделением `RESET_TOKEN_INVALID` vs `RESET_TOKEN_EXPIRED` (бэкенд-сервис разделил `findUnique`-промах vs expired-запись). Старый «уходить на forgot без объяснений» паттерн убран — пользователь видит, почему сброс не сработал, и получает ссылку «Запросить новую ссылку». | `ResetPasswordPage.tsx`, `auth.service.ts`, `auth.controller.ts` |
| Dead `pending_confirmation` branch in API client | Удалена из `RegisterResult` union и из RegisterPage handler. Бэкенд не реализует email confirmation; ветка была недостижима. | `api/auth.ts`, `RegisterPage.tsx` |
| Auth aside без объяснения «что после входа» | Добавлена строка «После входа вы сможете добавить первого клиента или подключить Telegram-бота» (на Login и Register; стиль `.auth-next-step` в `auth.css`). | `LoginPage.tsx`, `RegisterPage.tsx`, `auth.css` |
| Нет guidance после ошибки | При `INVALID_CREDENTIALS` под формой логина — ссылка «Забыли пароль? Восстановить доступ». При `EMAIL_TAKEN` под формой регистрации — «Уже есть аккаунт? Войти». Только при соответствующих кодах — никаких ссылок при 5xx/network, чтобы не вводить в заблуждение. | `LoginPage.tsx`, `RegisterPage.tsx` |

### Стабильные коды на бэкенде (аддитивно — `code` рядом с существующим `error`)

| Endpoint | Status + Code |
|---|---|
| `POST /auth/signup` | 409 `EMAIL_TAKEN` / 500 `SERVER_ERROR` |
| `POST /auth/login` | 401 `INVALID_CREDENTIALS` (единый код для обоих путей — **защита от email enumeration**) |
| `POST /auth/forgot-password` | 200 без `code` (privacy: одинаковый ответ для существующего/несуществующего email) / 500 `SERVER_ERROR` |
| `POST /auth/reset-password` | 400 `RESET_TOKEN_INVALID` (нет записи) / 400 `RESET_TOKEN_EXPIRED` (запись истекла); split в сервисе |
| `POST /auth/change-password` | 400 `INVALID_CURRENT_PASSWORD` / 500 `SERVER_ERROR` |
| `GET /auth/me` | 500 `SERVER_ERROR` |
| `validate()` middleware (глобально) | 400 `VALIDATION_ERROR` (аддитивно — `details: []` остался) |

### Не сделано (вне scope AUTH-UX-1)

- Дубль brand-блока в auth pages (aside + card) — деферирован к будущему визуальному polish.
- Raw Tailwind колеры в auth pages (`text-blue-600`, `text-gray-900`, `border-gray-200`) — деферированы.
- Real password reset email confirmation flow / resend confirmation — бэкенд не имеет email confirmation сегодня; не реализуем фейковый resend.
- Rate-limit infra — фронт умеет показывать сообщение про 429, но реальный rate-limit middleware ещё не подключён к auth endpoint-ам.
- Marketing claim «1 200+ риэлторов» — оставлен как есть (вне scope; либо подтвердить, либо убрать в отдельном copy-pass).

### Валидация (2026-06-02 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (396 + 10 новых в `backend/test/auth.contract.test.ts`)
- Backend build: clean
- Frontend build: clean — main chunk 956.08 kB (gzip 258.22 kB) — **+4 kB** vs FLOW-FIX-1A baseline (новые describeXxxError функции + RU копии — ожидаемо)
- EU gateway HMAC tests: 31 / 31 pass
- Source scans clean: 0 `includes(`/`indexOf(`/`match(` в `frontend/src/features/auth` (fragile parsing удалён); 0 `console.log`/`alert(`; 0 hardcoded legacy «уже зарегистрирован»/«Неверный email или пароль$» строк.

### Что НЕ тронуто в AUTH-UX-1

- Password hashing (bcrypt rounds = 12)
- JWT signing (`signToken`) / token TTL / cookie httpOnly+secure+sameSite=strict
- `authMiddleware`
- `telegramMiniAppAuth` (уже имел стабильные коды до AUTH-UX-1)
- Email enumeration protection: `authService.login` всё ещё бросает один `INVALID_CREDENTIALS` для обоих путей (missing user vs wrong password) — это покрыто новым тестом
- Privacy-сохраняющий `forgotPassword` 200 path (без `code`) — покрыто тестом
- Prisma schema / migrations / new DB fields
- EU gateway
- AI ledger / Coin spend policy
- Ownership / RBAC

**Next recommended block:** FLOW-FIX-1C = ONBOARDING-1 + EMPTY-STATES-1 (dismissible first-run dashboard card + concrete RU copy для 5 empty-states).

---

## Appendix — FLOW-FIX-1C / ONBOARDING-1 + EMPTY-STATES-1 status (2026-06-02)

Закрыты пункты §5 (onboarding/hints) и часть §10 issue #4 (empty-states) из FLOW-QA-1 без изменений безопасности.

### Что исправлено

| Источник в §5 / §10 | Что сделано | Файлы |
|---|---|---|
| §10 #4 «Зеро onboarding для нового риэлтора» | Существующий `OnboardingCard` (был на 4 шага, без dismiss, без localStorage) отрефакторен по ТЗ: 3 шага (Подключите Telegram → Добавьте клиента → Создайте сделку), title «Добро пожаловать в Comisio», тело строго по ТЗ. Добавлена dismiss-кнопка ✕ + sticky-флаг `localStorage('comisio.onboarding.seen.v1')`. Правило показа: empty workspace AND не dismissed. | `DashboardPage.tsx`, `dashboard.css` |
| §5 Dashboard «Что мне делать?» | Закрыто через тот же `OnboardingCard` + новый body-абзац: «Начните с трёх простых шагов: подключите Telegram-бота, добавьте первого клиента и создайте первую сделку. После этого задачи, показы и события начнут собираться в единую рабочую картину.» | `DashboardPage.tsx` |
| §5 Clients empty | Title «Клиентов пока нет» + body «Добавьте первого клиента вручную или подключите Telegram-бота — новые заявки будут появляться здесь автоматически.» + primary «+ Добавить клиента» (route без изменений) + **secondary «Подключить Telegram»** → `/app/integrations` | `ClientsListPage.tsx`, `EmptyState.tsx` |
| §5 Deals empty | Title «Сделок пока нет» + body «Создайте первую сделку из клиента или добавьте её вручную. Сделки помогут видеть этап, бюджет, задачи и показы по каждому клиенту.» + primary «+ Создать сделку» (открывает существующий CreateDealModal) + **secondary «Добавить клиента»** → `/app/dashboard/clients/new` | `DealsKanbanPage.tsx` |
| §5 Tasks empty | Title «Задач пока нет» + body «Создайте задачу для клиента или сделки: звонок, показ, подготовка документов или следующий шаг по переговорам.» + primary «+ Создать задачу» (существующий CreateTaskPanel) + **secondary «Перейти к сделкам»** → `/app/deals` | `TasksPage.tsx` |
| §5 Properties empty | Title «Объектов пока нет» + body «Добавьте первый объект недвижимости: адрес, цену, параметры и фотографии. Потом его можно будет связать со сделкой.» + primary «+ Добавить объект». **Без secondary** — Avito import требует подключённого аккаунта; промоутить его в empty-state означало бы dead-end для нового пользователя. Соответствует ТЗ («только если import action реальный и безопасный»). | `PropertiesListPage.tsx` |
| §5 Calendar empty | Title «Календарь пока пуст» + body «Когда появятся задачи, показы и события по сделкам, они будут отображаться здесь. Можно также создать событие вручную.» + primary «+ Создать событие» (существующий CreateEventModal) + **secondary «Перейти к задачам»** → `/app/tasks` | `CalendarPage.tsx` |

### Системные изменения

- **`EmptyState` компонент расширен** опциональными полями `secondaryText` + `secondaryHref` / `onSecondaryClick`. Если переданы — рендерится ghost-стилем под primary, чтобы не конкурировать с главным действием. Бэкорд-совместимо: все 5 существующих single-CTA callsite-ов работают без изменений (новые поля опциональны).
- **localStorage флаг** `comisio.onboarding.seen.v1` — sticky, читается один раз при mount через `useState` initializer, dismiss сохраняет `'1'`.
- **CSS** — новый `.dash-onboarding-dismiss` класс (~15 строк) в `dashboard.css`. Использует токены, без `#2D5BFF`.

### Не сделано (вне scope 1C, отнесено к 1D или дальше)

- **AI Coins explanation** — `<AiCoinExplain>` shared component → FLOW-FIX-1D. Безопасная one-liner из TASK 9 («AI Coins списываются только при успешном распознавании заявки») в этом блоке нигде не использовалась — onboarding-копии её не требуют, а IntegrationsPage / Settings / Dashboard header / bot reply trakuje отдельно в 1D.
- **Multi-step onboarding wizard / модалка** — явно запрещён ТЗ.
- **Демо-данные** — явно запрещены ТЗ.
- **Analytics / tracking** — явно запрещён ТЗ.
- **Polish legacy edit pages** (DealEditPage, ClientEditPage, etc.) — отдельные polish-блоки.

### Валидация (2026-06-02 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (no backend изменений; тесты не тронуты)
- Backend + frontend builds: clean
- Frontend bundle: 956.08 → **958.17 kB** (+2 kB; ожидаемо — новый dismiss state + расширенный EmptyState + 5 secondary CTAs + RU копии)
- EU gateway HMAC tests: 31 / 31 pass
- Source scans clean: `comisio.onboarding.seen.v1` определён один раз; 0 `href="#"`/`alert(`/`console.log`/`onClick={() => {}}`; 0 `#2D5BFF` в CSS; 0 `TODO`/`FIXME` в audited feature-pages

### Что НЕ тронуто в 1C

- Backend / Prisma schema / migrations / db push / migrate reset
- Auth security: password hashing, JWT, cookie options, auth middleware
- Telegram bot runtime
- AI ledger / Coin spend policy
- EU gateway
- Dependencies — никаких новых npm-пакетов
- Playwright / Cypress / Husky / CI
- Real routes — все CTA указывают на существующие реальные пути (`/app/integrations`, `/app/dashboard/clients/new`, `/app/deals`, `/app/tasks`); никаких фейк-роутов
- ClientQuickView / DealQuickView / kanban logic / grouping / photo upload / GoogleSync / event generation
- Production / `main`

**Next recommended block:** FLOW-FIX-1D = AI-HINTS-1 (`<AiCoinExplain>` shared component + drop в 5 surfaces).

---

## Appendix — FLOW-FIX-1D / AI-HINTS-1 status (2026-06-02)

Закрыт §10 issue #5 «AI Coins explanation missing in 5+ surfaces». **FLOW-FIX-1 полностью завершён (1A + 1B + 1C + 1D).**

### Что исправлено

| §8 surface | Что добавлено | Файл |
|---|---|---|
| Dashboard / app shell coin display | `<AiCoinExplain variant="compact" />` внутри user-dropdown coins block, под балансом, на разделительной линии. Не загромождает sticky-header — показывается только при открытии profile-меню. | `DashboardLayout.tsx` |
| Integrations Telegram card | `<AiCoinExplain />` (default card-вариант) под списком команд бота. | `IntegrationsPage.tsx` |
| Settings notifications-tab Telegram (connected branch) | `<AiCoinExplain variant="compact" />` под существующим уведомлением. | `SettingsPage.tsx` |
| Settings notifications-tab Telegram (disconnected branch) | `<AiCoinExplain variant="compact" />` перед кнопкой «Подключить Telegram» — пользователь видит политику ДО подключения. | `SettingsPage.tsx` |
| Telegram bot `/ai_balance` reply | Дополнительная курсивная строка «AI Coin списывается только при успешном распознавании. Если AI не смог разобрать текст, списания не будет.» | `telegram-bot/src/bot.js` `handleAiBalance` |
| Telegram bot lead-intake fallback card (`buildLeadCardLines` `isFallback=true`) | Существующая explanatory строка расширена «Coin не списан». Полный текст: «AI сейчас недоступен, поэтому я распознал только очевидные поля. Coin не списан — проверьте перед сохранением.» | `telegram-bot/src/bot.js` `buildLeadCardLines` |

### Не тронуто (намеренно)

- **Lead-intake success card** (`🤖 Распознано AI` header). Header сам по себе является визуальным сигналом «1 Coin charged» по документированной политике. Добавление текста на success-карточке только загромождало бы parse-результат.
- **`aiSkipped` reply** (`«🪙 Недостаточно Comisio Coins для AI-парсинга. Пополните баланс или создайте лида вручную: /lead»`). Уже корректно объясняет ситуацию.
- **TgDashboardPage Comisio Coins card** (Telegram Mini App). Mini App использует legacy `--bg-*`/`--text-*` токены, документированно отложен к TELEGRAM-MINIAPP-POLISH-1.
- **AdminUserBillingDrawer**. Admin-only surface, явно out-of-scope ТЗ.

### Новый shared компонент

`frontend/src/components/comisio/AiCoinExplain.tsx` (~110 строк):
- Два варианта: `card` (glass-карточка с заголовком «Как списываются AI Coins» + полный body), `compact` (однострочник с 🪙 + short body)
- Pure presentational: zero state, zero effects, zero API calls, zero new dependencies
- Использует существующие токены `--c-glass`, `--c-line`, `--c-muted`, `--c-ink`, `--c-accent`, `--c-accent-soft`
- Export из `components/comisio/index.ts` (под отдельной секцией с маркером `(FLOW-FIX-1D / AI-HINTS-1)`)

### Точные тексты

| Variant | Title | Body |
|---|---|---|
| `card` | «Как списываются AI Coins» | «AI Coin списывается только если AI успешно распознал заявку. Если провайдер недоступен, произошла ошибка или сработал fallback-сценарий — списания не будет.» |
| `compact` | — | «AI Coin списывается только при успешном распознавании заявки.» |

Тексты матчат 3-state policy зафиксированную тестами 1G.5 (Telegram intake) и 1G.6 (AI ledger).

### Валидация (2026-06-02 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (бэкенд не трогался)
- Backend + frontend builds: clean
- Frontend bundle: 958.17 → **959.96 kB** (+1.8 kB; ожидаемо: новый компонент + 4 точки внедрения + RU копии + 1 import строка в DashboardLayout)
- EU gateway HMAC tests: 31 / 31 pass
- Source scans clean: `AiCoinExplain` импортирован/используется в 4 surfaces; 0 `#2D5BFF` в CSS; `console.log` в bot.js — только legitimate startup-логи (pre-existing); 0 fragile string-match patterns

### Что НЕ тронуто в 1D

- `spendAiCredits` / `refundAiCredits` / `ai-credits.service.ts` / AI ledger
- AI провайдер (`claude.service.ts`) / EU gateway / HMAC
- Telegram lead parsing logic (`parseLeadText`, `handleFreeTextLead` parse-flow, `handleIntakeLead` parse-flow)
- Auth middleware / ownership / Prisma / migrations
- Telegram token reveal / API key reveal (sensitive — preserved byte-for-byte)
- `CopyableToken` — не использовался где не был
- Dependencies — никаких новых пакетов
- Lead-intake success card / `aiSkipped` reply / TgDashboardPage / AdminUserBillingDrawer
- Production / `main`

**Next recommended block:** ушли из FLOW-FIX-1. Следующие кандидаты — polish-блоки для legacy edit/new страниц (DEAL-EDIT / CLIENT-EDIT / PROPERTY-EDIT — можно параллельно) или MOBILE-PASS-1 / PERF-1 / ADMIN-AI-FINANCE-QA-1 в любом порядке.
