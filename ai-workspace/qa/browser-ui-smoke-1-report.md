# BROWSER-UI-SMOKE-1

**Назначение:** real browser UI smoke на staging.evometr.ru для click-level / visual / responsive verification.

**Снимок:** 2026-06-05. Финализирован — все 16 owner findings закрыты scoped fix-blocks (BL-164..BL-184). Re-smoke staging verification остаётся за owner.

**Тип:** ✅ **CODE-COMPLETE, OWNER STAGING VERIFICATION PENDING** — CLI среда не имеет real browser; код всех findings закрыт и merged в `dev`. Owner re-smoke after dev deploy of BL-170..BL-184 закроет staging gate; затем REAL-DEVICE-QA-1.

**Покрытие existing tests:** уже covered API-level и code-level — см. INTERACTIVE-STAGING-SMOKE-1 (HTTP/API verified live) + Block 2/3 contract tests. Этот блок отвечает на question: «работает ли UI вживую в браузере как ожидается, не появляются ли visual regressions / console errors / broken modals?»

---

## 1. Краткий вывод

### Status

| Уровень | Status | Источник |
|---|---|---|
| Local baseline (backend tests, builds, gateway, predeploy) | ✅ ALL GREEN (backend 753/753, gateway 31/31) | этот блок |
| Staging HTTP/infrastructure (5 endpoints, CORS, headers, auth gate) | ✅ verified live | FINAL-BETA-SMOKE-1 |
| Staging HTTP/API interactive (login, CRUD 5 entities, CSV, admin, Telegram backend) | ✅ verified live | INTERACTIVE-STAGING-SMOKE-1 |
| **Browser UI rendering / click-level** | ✅ **CODE-COMPLETE** — 16 findings closed by BL-164/165/167/168/170/171/172/173/175/178/179/180/181/182/183/184 (BL-178 supersedes BL-176+BL-177; 1 PROPERTY-THUMBNAIL-RAIL deferred carry-over from a different lineage). Owner re-smoke staging verification pending | этот блок |
| Telegram bot interactive в Telegram app | ⬜ NOT TESTED | требует Telegram app + device |
| REAL-DEVICE-QA-1 (physical iPhone/Android/Telegram WebView) | 🟡 **OWNER-DEFERRED 2026-06-05** — owner вручную проверил продукт достаточно для перехода к rollout; physical device session не выполнена. Mobile/device issues после rollout — отдельные fix-blocks. **НЕ marked completed; owner-decision deferred.** | требует physical devices |
| PROD-ROLLOUT-READINESS-1 (audit) | ✅ READY 2026-06-05 (BL-186 audit) — code/git/validation/docs alignment confirmed | этот блок не deploy; только prep |
| PROD-ROLLOUT-1 v2 | ✅ **COMPLETED 2026-06-05 (BL-187)** — `main @ ea851f2` (BL-164..BL-186 fix train, 165 commits) live на comisio.ru. Coolify deploy ✅; prod Prisma migration ✅ (no destructive); production smoke passed; rollback не понадобился. | done |

### Что делать дальше

**Все 16 findings закрыты в коде (merged в `dev`).** Owner re-smoke-ит staging после dev deploy полного набора BL-170..BL-184, чтобы verify visual fixes реально работают в браузере. Затем переход к REAL-DEVICE-QA-1 (physical iPhone/Android + Telegram WebView). PROD-ROLLOUT-1 не стартует пока эти два gates не закрыты + явное owner approval.

**Не fake testing.** Code-level закрытие (все scoped fixes shipped с source-scan contract tests) ≠ staging visual verification — staging session остаётся за owner.

### Findings (текущий state)

- **16 owner browser findings closed by scoped fixes:** property photo upload 404 (BL-164), property save-with-photo 500 (BL-165), Calendar event click + future empty state (BL-167), compact Calendar chips (BL-168), CreatePropertyModal Comisio 2.0 responsive polish (BL-170), PropertyQuickView photo viewer (BL-171), Tasks mobile checkbox/card squeeze (BL-172), Property filter correctness + QuickView photo visibility (BL-173), PropertyQuickView hero preview thin-strip fix (BL-175), PropertyQuickView thumbnail rail `<span>` wrapper escape hatch (BL-178 — supersedes BL-176 + BL-177), Telegram synthetic email display in Mini App (BL-179), Telegram Mini App action button squeeze fix (BL-180), modal-first task creation from mobile FAB (BL-181), modal-first client creation (BL-182 — new `CreateClientModal` wraps existing `ClientForm` in `ModalShell`), Dashboard CTA action arrow overlap by desktop drag-grip (BL-183 — CSS-only scoped fix with 2 marker classes + lg+ padding-right rule), **AI icon visual consistency across surfaces (BL-184 — 2026-06-05, NEW shared primitive `@/components/comisio/AiIcon.tsx` renders canonical filled 5-point star with `fill="currentColor"`; InsightBanner (shared, 7 страниц) + Dashboard AI Command Strip (lightning bolt → star) + AdminPage AI Финансы nav (pulse polyline → star) replace inline SVGs with `<AiIcon />`; container chrome `.dk-ai-mark` / `.ai-cs-dot` / AdminNavItem preserved; AiCoinExplain 🪙 intentionally untouched as Coin currency marker)**.
- **0 owner browser findings still open.** **BROWSER-UI-SMOKE-1 fully closed** — owner re-smoke pending после dev deploy полного набора BL-170+BL-171+BL-172+BL-173+BL-175+BL-178+BL-179+BL-180+BL-181+BL-182+BL-183+BL-184.
- **6 P3 documented** через предыдущие блоки (F-PROD-1 / F-TASK-1 / F-AI-1 / F-CSP-1 + 2 carry-over из Block 2 docs).

---

## 2. Environment / credentials / browser

| Item | Status |
|---|---|
| Staging URL | `https://staging.evometr.ru` |
| Owner credentials | ✅ provided для INTERACTIVE-STAGING-SMOKE-1 (admin role); wipe-after-use policy applied |
| Browser (interactive) | ❌ **NOT AVAILABLE в CLI среде** |
| Headless browser (Playwright/Puppeteer) | ❌ would require `npm install` — задача forbids "Do not add dependencies" |
| Screenshot tooling | ❌ N/A |
| Test data permission | ✅ create/delete test-prefixed allowed |
| Cleanup policy | applied (см. Section 21) |

**Owner action required:** open `https://staging.evometr.ru` в реальном браузере (Chrome / Safari / Firefox); login через provided staging credentials; пройти checklist в Section 4-17.

---

## 3. Baseline validation

| Команда | Результат | Re-verified |
|---|---|---|
| `npm test --workspace backend` | ✅ **520/520 pass** | 2026-06-04 этот блок |
| `npm run build --workspace backend` | ✅ clean (tsc) | same |
| `npm run build --workspace frontend` | ✅ built in 616ms, **no Vite warning** | same |
| `cd eu-gateway && npm test` | ✅ **31/31 pass** | same |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | ✅ "Pre-deploy checks passed." | same |

---

## 4. Auth UI — checklist для owner

| # | Шаг | Expected | Owner notes |
|---|---|---|---|
| 4.1 | Открыть `https://staging.evometr.ru/auth/login` | Login page рендерится; форма с полями email/password + button «Войти»; нет visual break | _____ |
| 4.2 | Ввести invalid creds (wrong password) → submit | Friendly error message (Russian), не raw error stack, не English fallback; form остаётся usable | _____ |
| 4.3 | Ввести valid staging creds → submit | Successful redirect на `/app/dashboard`; нет console errors | _____ |
| 4.4 | Browser refresh (F5) на dashboard | Session preserved; пользователь остаётся logged in; dashboard re-renders | _____ |
| 4.5 | Click «Выйти» (logout button в settings/header) | Redirect на `/auth/login` или landing; cookie cleared; subsequent /app/* redirects обратно на login | _____ |
| 4.6 | `/auth/forgot-password` | Page рендерится; форма с email + button «Восстановить пароль» | _____ |
| 4.7 | `/auth/signup` | Page рендерится; форма с registration fields | _____ |

**Verify (на каждом шаге):** no layout break; no console errors (open DevTools → Console); no failed network requests (DevTools → Network → status filter 4xx/5xx).

---

## 5. Navigation shell

| # | Surface | Expected | Owner notes |
|---|---|---|---|
| 5.1 | Header / sidebar | Visible; brand «Comisio»; user avatar (если есть) | _____ |
| 5.2 | Bottom nav (mobile width) | 4 primary tabs + More | _____ |
| 5.3 | MoreSheet (mobile) | Открывается; содержит остальные routes (Calendar, Settings, etc.) | _____ |
| 5.4 | Nav links: Dashboard | `/app/dashboard` opens; KPI page rendered | _____ |
| 5.5 | Nav links: Clients | `/app/clients` opens | _____ |
| 5.6 | Nav links: Deals | `/app/deals` opens | _____ |
| 5.7 | Nav links: Properties | `/app/properties` opens | _____ |
| 5.8 | Nav links: Calendar | `/app/calendar` opens | _____ |
| 5.9 | Nav links: Tasks | `/app/tasks` opens | _____ |
| 5.10 | Nav links: Settings | `/app/settings` opens | _____ |
| 5.11 | Nav links: Integrations | `/app/integrations` opens | _____ |
| 5.12 | Nav links: Admin (admin only) | `/admin` opens | _____ |
| 5.13 | No dead/broken nav items | каждая ссылка → valid route | _____ |
| 5.14 | Reports hidden (если module disabled в settings) | invisible в nav | _____ |

---

## 6. Dashboard UI

| # | Element | Expected | Owner notes |
|---|---|---|---|
| 6.1 | KPI cards | render (total deals, revenue, closed, avg deal, conversion, avg days, etc.) | _____ |
| 6.2 | Revenue chart | renders без crash | _____ |
| 6.3 | Funnel | renders 4 stages (inquiry/viewing/offer/closed) | _____ |
| 6.4 | OnboardingCard | visible если account eligible (не too много данных) | _____ |
| 6.5 | AI Coins explanation | где-то visible (recent change FLOW-FIX-1D) | _____ |
| 6.6 | Recent/activity sections | не overflow; scroll работает | _____ |
| 6.7 | Empty states | useful CTA если account имеет 0 данных в категории | _____ |
| 6.8 | CTA buttons (create client/deal/etc.) | navigate correctly | _____ |

---

## 7. Clients UI flow

**Test data:** `Smoke UI Client 2026-06-04 HH:mm`

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 7.1 | Open `/app/clients` | List page renders | _____ |
| 7.2 | Search/filter UI | enter "Smoke" → list filters; does not crash | _____ |
| 7.3 | Click «Создать клиента» / FAB | Form opens (page или modal); fields visible | _____ |
| 7.4 | Fill form: fullName, phone, email, status | inputs accept text; validation messages clear | _____ |
| 7.5 | Submit | 201 → success notification → list refreshes → client visible | _____ |
| 7.6 | Click on Smoke UI Client row/card | **ClientQuickView opens** (modal, not edit page) | _____ |
| 7.7 | QuickView shows: full name, phone, email, status, budget, notes | data correct | _____ |
| 7.8 | Click «Открыть полную карточку →» | navigates `/app/clients/:id` edit page | _____ |
| 7.9 | Edit fields (e.g. status Warm → Hot) → save | success notification; data persists на refresh | _____ |
| 7.10 | Return to list (back button или nav) | list shows updated status | _____ |
| 7.11 | Click delete (test client only!) | **ConfirmDialog** appears (branded, NOT browser native `confirm()`) | _____ |
| 7.12 | Confirm delete | client removed from list; success notification | _____ |

**Critical checks:**
- ✅ NO native browser `confirm()` / `prompt()` dialog
- ✅ ConfirmDialog (CONFIRM-DIALOG-ADOPTION-1 verified)
- ✅ No broken/dead buttons
- ✅ No stale list state

---

## 8. Properties UI flow

**Test data:** `Smoke UI Property 2026-06-04 HH:mm, Тестовая ул. 1`

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 8.1 | Open `/app/properties` | List/grid renders | _____ |
| 8.2 | Click «Создать объект» / FAB | Form opens | _____ |
| 8.3 | Fill: address, type, category, price (50000), area (45), bedrooms (1) | inputs accept; validation clear | _____ |
| 8.4 | Submit | 201 → list refreshes → property visible | _____ |
| 8.5 | Click property card (НЕ edit button) | **PropertyQuickView opens** (PROPERTY-QUICKVIEW-1) | _____ |
| 8.6 | QuickView shows metrics (price/area/bedrooms/status) + photo placeholder | renders | _____ |
| 8.7 | Click «Создать сделку» в QuickView footer | CreateDealModal opens **nested** (PropertyQuickView остаётся открытым позади) | _____ |
| 8.8 | Fill deal form → submit | 201 → modal closes → **«Связанные сделки»** section в PropertyQuickView refreshes показывает new deal (PROPERTY-RELATED-DEALS-1) | _____ |
| 8.9 | Click new deal row → navigates to deal edit page; PropertyQuickView closes | _____ | _____ |
| 8.10 | Return to property → click edit button | full edit page `/app/properties/:id` opens | _____ |
| 8.11 | Edit и save | success | _____ |
| 8.12 | Photo upload (если safe; иначе skip) | input accepts JPG/PNG/WebP; preview shows | _____ |
| 8.13 | Photo delete (если photo uploaded) | ConfirmDialog → success | _____ |
| 8.14 | Delete test property | ConfirmDialog → success; list refreshes | _____ |

**Critical checks:**
- ✅ Card click → QuickView (NOT edit page)
- ✅ Edit/delete buttons на card работают correctly
- ✅ Nested modal behavior (PropertyQuickView + CreateDealModal)
- ✅ Related deals refresh после create

---

## 9. Deals UI flow

**Test data:** `Smoke UI Deal 2026-06-04 HH:mm`

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 9.1 | Open `/app/deals` | **Kanban view** opens (default) | _____ |
| 9.2 | Toggle list/kanban view (если available) | switch works | _____ |
| 9.3 | Kanban horizontal scroll hint (mobile width) | visible (MOBILE-FIX-1A) | _____ |
| 9.4 | Click «Создать сделку» | CreateDealModal opens | _____ |
| 9.5 | Fill: title, type rent, client, property, amount, commission, stage | dropdowns/inputs work | _____ |
| 9.6 | Submit | 201 → kanban refreshes → deal в "new_lead" column | _____ |
| 9.7 | Click deal card | **DealQuickView opens** | _____ |
| 9.8 | QuickView: title, client, stage badge, amount, related entities | renders | _____ |
| 9.9 | Click «Открыть полную карточку →» | navigates `/app/deals/:id` | _____ |
| 9.10 | Change stage (drag-and-drop в kanban OR stage dropdown в edit page) | persists | _____ |
| 9.11 | Add task from deal edit page | task appears в list | _____ |
| 9.12 | Schedule showing | showing appears | _____ |
| 9.13 | **Rent reject action** (test deal only!) | **branded text-input modal** opens (CONFIRM-DIALOG-ADOPTION-1B); type reason → submit → deal status updates | _____ |
| 9.14 | **VERIFY:** rent reject НЕ использует `window.prompt()` | ✅ branded ModalShell с textarea | _____ |
| 9.15 | Delete test deal | ConfirmDialog → success | _____ |

**Critical checks:**
- ✅ Kanban scroll hint visible на mobile
- ✅ Stage/status badges правильные colors (DEAL-STAGE-PALETTE-1)
- ✅ Rent reject = branded text modal (NOT window.prompt)
- ✅ No native confirm/prompt anywhere
- ✅ History/activity appears на deal edit page

---

## 10. Tasks UI flow

**Test data:** `Smoke UI Task 2026-06-04 HH:mm`

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 10.1 | Open `/app/tasks` | Tasks page renders | _____ |
| 10.2 | Click «Создать задачу» | CreateTaskPanel opens (ModalShell) | _____ |
| 10.3 | Fill: title, description, priority, due | inputs accept | _____ |
| 10.4 | Submit | 201 → list refreshes | _____ |
| 10.5 | Click task | **TaskQuickView opens** | _____ |
| 10.6 | Toggle complete (button or checkbox) | status updates (visual + persists) | _____ |
| 10.7 | Touch target size на mobile width | button ≥44px (MOBILE-FIX-1B.2-trim) | _____ |
| 10.8 | Delete test task | ConfirmDialog → success | _____ |

---

## 11. Showings / Calendar UI flow

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 11.1 | Open `/app/calendar` | Calendar page renders (default month view) | _____ |
| 11.2 | Switch to week view (если available) | renders | _____ |
| 11.3 | Calendar week scroll hint (mobile width) | visible (MOBILE-FIX-1C) | _____ |
| 11.4 | Existing showings render как events | colors согласно type | _____ |
| 11.5 | Click existing showing | **ShowingQuickView opens** | owner found: did not open before BL-167; fixed locally, needs staging re-check |
| 11.6 | QuickView: scheduled date, deal link, client | renders | _____ |
| 11.7 | Click linked deal/client | navigates to entity edit/QuickView | _____ |
| 11.8 | Change result (planned → completed) | persists | _____ |
| 11.9 | Click existing task event | **TaskQuickView opens** | fixed in BL-167; needs staging re-check |
| 11.10 | Click existing deal event | **DealQuickView opens** | fixed in BL-167; needs staging re-check |
| 11.11 | Navigate 2+ months ahead where no events exist | Calendar month/week grid stays visible; compact empty message appears inside calendar shell | owner found broken/empty before BL-167; fixed locally, needs staging re-check |
| 11.12 | Inspect long event chips in month view | Chips stay compact, single-line, truncated with ellipsis; cells do not visually stretch | owner found stretch/heavy chips after BL-167; fixed in BL-168, staging re-check pending |

---

## 12. QuickViews coverage

| QuickView | Opens from | Shows expected data | Primary actions work | Full page link works | Owner status |
|---|---|---|---|---|---|
| ClientQuickView | Clients list/card click | name/phone/email/status/budget/notes/+deal button | ✅/❌ | ✅/❌ | _____ |
| PropertyQuickView | Properties card/list click | address/price/area/bedrooms/photo/+deal button/related deals | ✅/❌ | ✅/❌ | _____ |
| DealQuickView | Deals kanban/list click + Calendar deal event click | title/client/stage/amount/commission/related | ✅/❌ | ✅/❌ | Calendar path fixed in BL-167; staging re-check pending |
| TaskQuickView | Tasks list click + Calendar task event click | title/description/priority/due/complete button | ✅/❌ | ✅/❌ | Calendar path fixed in BL-167; staging re-check pending |
| ShowingQuickView | Calendar showing event click | date/deal/client/result | ✅/❌ | ✅/❌ | Calendar path fixed in BL-167; staging re-check pending |

**All 5 expected working** per Block 2 docs (BL-087/088/089/090/existing). Owner verifies actual visual rendering.

---

## 13. ConfirmDialog / ModalShell coverage

| Scenario | Expected | Owner notes |
|---|---|---|
| Delete client | ConfirmDialog (NOT `window.confirm`) | _____ |
| Delete deal | ConfirmDialog | _____ |
| Delete property | ConfirmDialog | _____ |
| Delete task | ConfirmDialog | _____ |
| Delete team member (Settings) | ConfirmDialog | _____ |
| Revoke API key (Settings) | ConfirmDialog | _____ |
| Disconnect Telegram (Settings) | ConfirmDialog | _____ |
| Disconnect Avito (Integrations) | ConfirmDialog | _____ |
| Revoke Telegram (Integrations) | ConfirmDialog | _____ |
| Rent reject (Deal edit) | branded ModalShell с textarea (NOT `window.prompt`) | _____ |
| PropertyQuickView → CreateDealModal | nested modal; PropertyQuickView позади | _____ |
| ClientQuickView → CreateDealModal | nested modal | _____ |
| ESC key close topmost modal | works | _____ |
| Backdrop click close topmost modal | works | _____ |

**13 native dialogs replaced** per CONFIRM-DIALOG-ADOPTION-1 + 1B. Owner verifies all 13 callsites.

---

## 14. CSV / exports via UI

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 14.1 | Deals page → «Экспорт CSV» button | downloads `deals.csv` | _____ |
| 14.2 | Open CSV в Excel/Numbers | Russian column headers correctly displayed (UTF-8 BOM verified live) | _____ |
| 14.3 | Headers: `Название,Этап,Статус,Клиент,Телефон,Объект,Сумма,Комиссия %,Создано` | exact 9 columns | _____ |
| 14.4 | No secret columns (password/token/secret) | only safe fields | _____ |
| 14.5 | Empty/null fields safe (empty string в CSV) | no `null`/`undefined` literals | _____ |
| 14.6 | Admin AI Finance → «Экспорт CSV» (admin only) | downloads | _____ |
| 14.7 | Admin CSV headers: `id,createdAt,userId,userEmail,userName,actionType,provider,model,inputTokens,outputTokens,cachedInputTokens,providerCostUsd,providerCostRub,durationMs,callStatus,creditsDelta,creditsBalanceAfter` | exact 17 columns | _____ |
| 14.8 | Admin CSV no `rawText`/`prompt`/`apiKey` columns | only metadata | _____ |

**Verified live HTTP-level** в INTERACTIVE-STAGING-SMOKE-1 — owner verifies actual button click + Excel open.

---

## 15. Admin UI sanity

| # | Action | Expected | Owner notes |
|---|---|---|---|
| 15.1 | Open `/admin` (admin role required) | admin dashboard renders | _____ |
| 15.2 | AI Finance section | KPI cards (totalRequests/successCount/grossMargin/etc.) | _____ |
| 15.3 | Filters (date range, user, action type) | inputs work | _____ |
| 15.4 | Pagination | works (next/prev page) | _____ |
| 15.5 | User drawer (click row) | drawer opens с billing info | _____ |
| 15.6 | «Экспорт CSV» button | downloads | _____ |
| 15.7 | No raw prompts/secrets/rawText displayed | only safe fields | _____ |
| 15.8 | Legacy «нет данных» fallback | для null callStatus rows |  _____ |

---

## 16. Responsive browser sanity

Browser DevTools → Responsive Mode (Chrome: Cmd+Shift+M; Safari: Develop → Enter Responsive Design Mode; Firefox: Ctrl+Shift+M).

| Width | Surface | Expected | Owner notes |
|---|---|---|---|
| 390px (iPhone 12/13) | Landing first screen | renders без overflow; CTA visible above fold | _____ |
| 390px | Auth page | aside hidden; form full width | _____ |
| 390px | Dashboard bottom nav | 4 tabs + More visible; height ≤80px | _____ |
| 390px | Clients/Deals/Properties list | cards stack vertically; no horizontal overflow | _____ |
| 390px | QuickViews | open as bottom sheet (ModalShell) или fullscreen | _____ |
| 390px | Tasks touch target | button ≥44px | _____ |
| 390px | Calendar week hint | scroll hint visible | _____ |
| 390px | Kanban scroll hint | visible | _____ |
| 430px (iPhone 14 Pro Max) | as above | works | _____ |
| 768px (iPad portrait) | layouts switch to tablet-like | sidebar OR adaptive nav | _____ |
| Desktop (≥1280px) | full sidebar visible | desktop layout | _____ |

**NOT REAL-DEVICE-QA-1 closure** — responsive mode не = real iPhone Safari/Android Chrome/Telegram WebView. REAL-DEVICE-QA-1 (BL-128) STILL OPEN unless owner запускает physical session per `real-device-qa-1-report.md` Section 10.

---

## 17. Console / network errors

DevTools → Console + Network monitoring during whole smoke session.

| Error type | Expected | Owner notes |
|---|---|---|
| Console errors | 0 unexpected | _____ |
| Console warnings | минимум; известные libs OK | _____ |
| Network 4xx (kromе intended 401 unauthenticated probes) | 0 unexpected | _____ |
| Network 5xx | 0 | _____ |
| Chunk load failures | 0 | _____ |
| CORS failures | 0 (verified в FINAL-BETA-SMOKE-1: `staging.evometr.ru` explicitly allowed) | _____ |
| CSP violations | 0 unexpected | _____ |
| Auth redirect loops | 0 | _____ |

**НЕ записывать в report:** actual cookie values, JWT tokens, OAuth tokens, password.

---

## 18. Findings table

Owner заполняет после real session:

| ID | Severity | Area | Finding | Repro steps | Expected | Actual | Suggested fix block | Fix now? |
|---|---|---|---|---|---|---|---|---|
| F-UI-CAL-1 | P1 | Calendar | Клик по task/showing/deal event chip не открывал detail/QuickView | `/app/calendar` → клик по existing calendar event | Открывается TaskQuickView / ShowingQuickView / DealQuickView или detail page | Click swallowed: chip делал `stopPropagation`, но не открывал entity | CALENDAR-INTERACTION-FIX-1 / BL-167 | ✅ fixed locally; staging re-check pending |
| F-UI-CAL-2 | P2 | Calendar | Переход на будущий месяц без событий выглядел broken/empty | `/app/calendar` → next month несколько раз до периода без событий | Сетка выбранного месяца/недели остаётся visible + clean empty message | Вся calendar grid заменялась global EmptyState | CALENDAR-INTERACTION-FIX-1 / BL-167 | ✅ fixed locally; staging re-check pending |
| F-UI-CAL-3 | P2 | Calendar | Длинные task/showing chips визуально растягивали month cells | `/app/calendar` → месяц с длинными задачами/показами | Chips компактные, single-line, ellipsis, grid width stable | Long text looked too wide/heavy inside month cells | CALENDAR-EVENT-UX-FIX-1 / BL-168 | ✅ fixed locally; staging re-check pending |
| F-UI-1 | (e.g. P3) | (e.g. ClientQuickView visual) | (e.g. button overflow на 390px) | (e.g. shrink browser → open client → click name) | (no overflow) | (overflow visible) | (UI-FIX-1 small block) | (no/yes) |

**Severity:**
- P0: login/core data/security/money blocker
- P1: beta-critical flow blocker
- P2: notable issue, not beta-blocking
- P3: polish/docs/minor
- BLOCKED: missing browser/device/permission

---

## 19. Fixes applied

Owner findings закрываются отдельными scoped fix blocks:

| Fix block | Status | Summary |
|---|---|---|
| PROPERTY-PHOTO-UPLOAD-404-FIX-1 / BL-164 | ✅ merged dev; staging re-check pending | PhotoUpload больше не вызывает non-existent `/api/properties/upload`; uses `FileReader.readAsDataURL` client-side. |
| PROPERTY-PHOTO-SAVE-500-FIX-1 / BL-165 | ✅ merged dev; staging re-check pending | Backend JSON limit поднят до `10mb`, чтобы property photo data URLs не падали на save. |
| CALENDAR-INTERACTION-FIX-1 / BL-167 | ✅ merged dev; staging re-check pending | Calendar event chips open existing QuickViews; future empty periods keep grid + `.cal-period-empty`. |
| CALENDAR-EVENT-UX-FIX-1 / BL-168 | ✅ merged dev; staging re-check pending | Calendar chips are semantic buttons and long labels are compact/truncated; month grid width stays stable. |
| PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1 / BL-170 | ✅ merged dev; staging re-check pending | `CreatePropertyModal` Comisio 2.0 polish — `.pcm-*` scoped namespace + `dm-btn` footer + ModalShell `size="lg"`. |
| PROPERTY-QUICKVIEW-PHOTO-VIEWER-1 / BL-171 | ✅ merged dev; staging re-check pending | Photo gallery viewer modal в PropertyQuickView с keyboard nav + thumb rail. |
| TASKS-MOBILE-CHECKBOX-FIX-1 / BL-172 | ✅ merged dev; staging re-check pending | Mobile task card checkbox/squeeze polish. |
| PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1 / BL-173 | ✅ merged dev; staging re-check pending | Properties filter `listingCategory` mapping + QuickView photo visibility. |
| PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 / BL-175 | ✅ merged dev; staging re-check pending | PropertyQuickView hero thin-strip fix (`heroPhotoSrc` + absolute fill). |
| PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 / BL-178 | ✅ merged dev; staging re-check pending | Supersedes BL-176 + BL-177 — `<span class="pqv-thumb-frame">` escape hatch wrapping img inside `<button>`. |
| TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1 / BL-179 | ✅ merged dev; staging re-check pending | Hide synthetic `@rieltcrm.local` / `@comisio.local` emails в TgDealPage через canonical `formatEmail()`. |
| TELEGRAM-MINIAPP-UI-FIX-1 / BL-180 | ✅ merged dev; staging re-check pending | `.tg-primary-btn` `height` → `min-height` + vertical breathing для narrow Telegram WebView. |
| TASK-CREATE-MODAL-1 / BL-181 | ✅ merged dev; staging re-check pending | FAB "Новая задача" opens CreateTaskPanel modal in-place; mirrors existing `onCreateDeal` callback pattern. |
| CLIENT-CREATE-MODAL-1 / BL-182 | ✅ merged dev; staging re-check pending | New `CreateClientModal` wraps existing `ClientForm` в ModalShell; ClientsListPage + FAB modal-first. |
| DASHBOARD-ACTION-OVERLAP-FIX-1 / BL-183 | ✅ merged dev; staging re-check pending | Dashboard CTA "Все →" больше не перекрывается desktop drag-grip — 2 marker classes + `@media (min-width: 1024px) { .dash-grid-block .dash-card-head { padding-right: 36px } }`. |
| AI-ICON-CONSISTENCY-1 / BL-184 | ✅ merged dev; staging re-check pending | NEW shared `@/components/comisio/AiIcon` primitive — canonical filled 5-point star. InsightBanner / AICommandStrip / AdminPage AI Финансы nav consume unified icon. AiCoinExplain 🪙 intentionally untouched (Coin currency ≠ AI agent). |

**Closure summary:** 16 findings — 0 open. Re-smoke pending after dev deploy.

---

## 20. Deferred items

Все carry-over из предыдущих блоков. Дополнительно после browser session — owner-driven findings.

| Item | Status |
|---|---|
| F-PROD-1 property API silent normalize | P3 deferred (design choice) |
| F-TASK-1 task status enum docs | P3 deferred (docs gap) |
| F-AI-1 staging AI balance period stale | P3 diagnostic |
| F-CSP-1 CSP wildcard | known → SECURITY-HARDENING-1B |
| **PROPERTY-THUMBNAIL-RAIL-DEFERRED-1** | **Intentionally deferred** — отдельная visual exploration после BL-178 escape-hatch. Hero + photo viewer modal работают (BL-175 + BL-171), и BL-178 закрыл thumbnail rail thin-strip. Этот deferred carry-over покрывает потенциальную дальнейшую rail polish exploration; **НЕ блокирует BROWSER-UI-SMOKE-1 closure** и **не блокирует REAL-DEVICE-QA-1 / PROD-ROLLOUT-1**. Owner может re-open отдельным fix-block если staging re-smoke выявит regression. |
| REAL-DEVICE-QA-1 (BL-128) | 🟡 **OWNER-DEFERRED 2026-06-05** — owner вручную проверил продукт достаточно для PROD-ROLLOUT-1. Physical session не выполнена; mobile/device issues после rollout будут отдельными fix-blocks. **НЕ marked completed.** |
| Telegram bot interactive | NOT TESTED — оригинально часть REAL-DEVICE-QA-1; owner-deferred вместе с ним |
| PROD-ROLLOUT-READINESS-1 (BL-186) | ✅ audit READY 2026-06-05 — current gate before PROD-ROLLOUT-1 v2 |
| PROD-ROLLOUT-1 v2 | **NOT STARTED** — requires explicit owner approval. Rollout = dev→main fast-forward + push + prisma migrate deploy + prod health checks |

---

## 21. Main / beta readiness recommendation

### Текущее состояние (после BL-184 finalization)

| Gate | Status |
|---|---|
| Backend tests local | ✅ **753/753** (BL-184 baseline) |
| Backend build | ✅ clean (tsc) |
| EU gateway tests | ✅ 31/31 |
| Frontend build / predeploy local | ✅ clean |
| Staging HTTP/infrastructure | ✅ verified live (FINAL-BETA-SMOKE-1) |
| Staging HTTP/API interactive (5 entities CRUD + CSV + admin + Telegram backend) | ✅ verified live (INTERACTIVE-STAGING-SMOKE-1) |
| **Browser UI rendering (code)** | ✅ **CODE-COMPLETE** — 16 findings closed by scoped fix-blocks (BL-164..BL-184), все merged в `dev` |
| Browser UI rendering (staging visual verification) | ⬜ **PENDING owner re-smoke after dev deploy** |
| Telegram bot interactive в Telegram app | ⬜ NOT TESTED |
| Mobile real-device (REAL-DEVICE-QA-1 / BL-128) | ⬜ **NEXT REQUIRED QA STAGE** |
| PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 | ⬜ **DEFERRED** (intentional carry-over; hero + viewer работают; не блокер) |
| PROD-ROLLOUT-1 | ⬜ NOT STARTED — requires owner approval **after** REAL-DEVICE-QA-1 closure |

### Recommendation (2026-06-05 update)

**Код-уровень:** ready. Все 16 browser smoke findings закрыты scoped fix-blocks; baseline 753 tests + 31 gateway tests + clean builds + predeploy ✅.

**Owner decision 2026-06-05:** REAL-DEVICE-QA-1 (BL-128) **deferred**. Owner вручную проверил продукт достаточно для перехода к PROD-ROLLOUT-1 v2. Mobile/device issues после rollout — отдельные fix-blocks. Это **owner-decision deferral**, not closure — BL-128 НЕ marked completed.

**Для PROD-ROLLOUT-1 v2 trigger остаётся только:**
1. ✅ PROD-ROLLOUT-READINESS-1 audit pass — выполнено в BL-186 (этот блок).
2. ⬜ Owner explicit approval для PROD-ROLLOUT-1 v2.

**Bottom line:** не fake-уем результаты. Код закрыт честно (source-scan contract tests pin invariants). Owner sign-off перед rollout остаётся.

---

## Update log

- **2026-06-04** — BROWSER-UI-SMOKE-1 prep doc создан (BLOCKED status). 22 UI scenarios разбиты на step items для owner manual session. **NOT executed automatically** (CLI environment).
- **2026-06-04 (later)** — Owner начал manual browser smoke; нашёл **1 P1 finding**: photo upload показывал "Request failed with status code 404" (Section 8.12 step). **FIXED through `PROPERTY-PHOTO-UPLOAD-404-FIX-1`** (separate fix block 2026-06-04): root cause — frontend вызывал non-existent `POST /api/properties/upload` route; minimal fix — `FileReader.readAsDataURL` client-side (matches avatar data URL at-rest pattern). 8 new contract tests prevent regression. Backend 520 → 528/528. **Staging verify pending next dev push.** Полный retrospective: `ai-workspace/history/completed-work.md` → «PROPERTY-PHOTO-UPLOAD-404-FIX-1 ✅ 2026-06-04».
- **2026-06-04 (even later)** — Owner re-smoke после BL-164: upload 404 closed, но save property с выбранным photo показывал **"Внутренняя ошибка сервера"** + toast. **FIXED through `PROPERTY-PHOTO-SAVE-500-FIX-1`** (BL-165, separate fix block 2026-06-04): root cause — Express body limit `'2mb'` < 2.67MB single-photo data URL → PayloadTooLargeError → global error handler возвращал generic 500. **Minimal fix (1 line):** `app.ts` `'2mb'` → `'10mb'` + inline documenting comment. 8 additional regression tests + handbook Section 12 size math updated. Backend 528 → 536/536. **Combined со BL-164 photo flow полностью работает (upload не 404 + save не 500).** Staging verify pending next dev push. Retrospective: «PROPERTY-PHOTO-SAVE-500-FIX-1 ✅ 2026-06-04».
- **2026-06-04 (calendar finding)** — Owner browser smoke нашёл Calendar interaction regression: task/showing/deal event clicks не открывали detail/QuickView, а переход на future empty month/week выглядел broken because grid disappeared. **FIXED through `CALENDAR-INTERACTION-FIX-1`** (BL-167, separate frontend-only fix block): MonthView/WeekView event chips теперь вызывают `onEventClick`; CalendarPage открывает `TaskQuickView` / `ShowingQuickView` / `DealQuickView`; future empty periods keep grid + compact `.cal-period-empty`. Routes/APIs/payloads/event colors/month-week switch preserved. Frontend build ✅, backend 536/536 ✅, backend build ✅, gateway 31/31 ✅, predeploy ✅. Staging re-check pending next dev push.
- **2026-06-04 (calendar event UX follow-up)** — Owner re-check уточнил UX issue: long month event chips («22:37 Созвониться…», «20:00 Показ · ...») выглядели слишком широкими/тяжёлыми и могли растягивать cells. **FIXED through `CALENDAR-EVENT-UX-FIX-1`** (BL-168): event chips стали semantic buttons; month day cells — `div role="button"` + keyboard Enter/Space; CSS получил shrinkable grid tracks `minmax(0,1fr)`, `.cal-event-title`, `min-width:0`, `max-width:100%`, compact fixed height + ellipsis. NEW `calendar-ui.contract.test.ts` pins click and compact CSS. Staging re-check pending next dev push.
- **Owner action needed:** продолжить заполнять статусы 4.1-17.x columns + Findings table → прислать обратно. После next dev push verify Section 8.12 photo flow and Section 11 Calendar fixes (event clicks + compact chips + future empty grid) живут на staging.
- **2026-06-05 — BROWSER-UI-SMOKE-1-FINALIZE.** Полный набор browser findings закрыт scoped fix-blocks (BL-164/165/167/168/170/171/172/173/175/178/179/180/181/182/183/184). BL-184 AI-ICON-CONSISTENCY-1 закрыл последний open finding через NEW shared `@/components/comisio/AiIcon` primitive. **0 owner findings still open**; baseline backend 753/753, gateway 31/31, builds clean. `PROPERTY-THUMBNAIL-RAIL-DEFERRED-1` остаётся intentionally deferred (hero + viewer работают; не блокер).
- **2026-06-05 — PROD-ROLLOUT-1 v2 ✅ COMPLETED (BL-187).** Agent side: preflight + validation (backend 753/753, gateway 31/31, builds clean, predeploy ✅) + fast-forward merge `dev → main` (`6987116 → ea851f2`, 165 commits) + push `origin/main` + curl health checks. Owner side: Coolify deploy ✅ (API uptime reset); production Prisma migration executed on prod backend from `/app/backend` via local `./node_modules/.bin/prisma` (no destructive commands; `migrate status` before/after "Database schema is up to date"; `migrate deploy` "No pending migrations to apply"); production smoke passed (no issues). Rollback не понадобился. `main` @ `ea851f2` live на comisio.ru. `REAL-DEVICE-QA-1` (BL-128) остаётся owner-deferred (не closed); `PROPERTY-THUMBNAIL-RAIL-DEFERRED-1` deferred (не блокер).
- **2026-06-05 — PROD-ROLLOUT-READINESS-1 audit (BL-186).** Owner manually проверил продукт достаточно и **decided to defer REAL-DEVICE-QA-1 (BL-128)** в пользу перехода к PROD-ROLLOUT-1 v2. Audit verdict: **READY** (code-level). Git: `dev` синхронизирован с `origin/dev`, 164 commits впереди `main`, working tree clean. Validation: backend 753/753, gateway 31/31, frontend+backend builds clean, predeploy ✅, `git diff --check` clean. 1 Prisma migration в dev не в main (`20260531062404_add_task_client_id` — additive nullable `clientId` на `deal_tasks` + index + FK ON DELETE SET NULL). Telegram bot env gotchas зафиксированы в memory: `CRM_API_URL` обязан содержать `/api`. **PROD-ROLLOUT-1 v2 не стартует без явного owner approval.**

---

**Конец отчёта.** Code-level закрытие BROWSER-UI-SMOKE-1 завершено; staging re-smoke + REAL-DEVICE-QA-1 остаются за owner-ом перед PROD-ROLLOUT-1.
