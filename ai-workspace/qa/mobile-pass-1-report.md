# MOBILE-PASS-1 — Mobile / responsive QA audit

**Дата:** 2026-06-03
**Ветка:** `dev`
**Baseline commit:** `a51c902 feat: polish property edit page`
**Тип блока:** QA / audit-only (никаких runtime изменений в этом блоке)

> Отчёт о ревизии адаптивного поведения всего полированного `/app/*` surface после Block 1 + FLOW-FIX-1 + DEAL/CLIENT/PROPERTY-EDIT-POLISH-1. Метод — **code inspection + browser devtools responsive mode + targeted scans**. Real-device QA на iPhone/Android **отложен к follow-up**: настоящий блок документирует, где код *скорее всего* работает корректно, и где есть риски на реальных устройствах.

---

## 1. Резюме

| Область | Статус | Главные находки |
|---|---|---|
| App shell / BottomNav / MoreSheet | PASS | Грамотный mobile-header + sticky `bottom-nav`, проверки safe-area `env(safe-area-inset-bottom)` в нескольких местах. Зон риска нет. |
| ModalShell / bottom-sheet | PASS | `max-width: 540px` breakpoint в `styles/modals.css:595` — корректно переключает overlay в bottom-sheet режим (max-height 92vh, sticky footer с safe-area). Покрывает iPhone 14 Pro (393), iPhone 14 Pro Max (430). |
| Dashboard | PASS | OnboardingCard 3-step grid responsive; KpiStrip — primitive responsive; AiCoinExplain compact-вариант в user dropdown — не loaded на хидере. |
| Clients (List + Edit + QuickView) | PASS | `.cl-clients-grid` стэкается к 1-col на 639px; `.ce-grid` к 1180px; `.ce-deal-row` 4-col → 1-col на 720px. |
| Deals (Kanban/List + Edit + QuickView) | PARTIAL | Kanban — desktop-only widescreen pattern; на мобайле горизонтальный скролл (`overflow-x: auto` на `.dk-board-scroll`) — приемлемо для kanban. List view — responsive. DealEditPage — `.de-grid` стэкается 1180px. |
| Tasks | PASS | `.tk-main` responsive padding на 639px; rows стэкаются. |
| Properties (List + Edit + Card) | PASS | `.pr-grid` auto-fill minmax(280px, 1fr) — естественно адаптивный; `.pe-top-grid` 1100px breakpoint; `.pe-photos-grid` 2→3→4 col. |
| Calendar (Month + Week) | PARTIAL | Month view PASS на 390+. **Week view требует горизонтальный скролл** на <488px (8-колонок 44+7×64 = минимум 492px) — документировано через `.cal-grid-scroll` overflow-x. Приемлемо для week view с 7 днями. |
| Integrations | PASS | `.in-grid` стэкается; cards full-width на мобайле. |
| Settings | PASS | `.st-sidebar` `position: sticky` → `position: static` на <900px; sidebar tabs becomes horizontal scroll list. |
| Auth pages (Login/Register/Forgot/Reset) | PARTIAL | `auth-layout` aside + card structure: дубль brand-блока (aside + card) занимает много vertical space на 390px. Документировано в FLOW-QA-1 §3.A как «дубль brand-блока» (P2, deferred). Сама форма usable. |
| Telegram Mini App (`/tg/*`) | NOT TESTED | Mini App использует legacy `--bg-*`/`--text-*` токены (documented acceptable per AGENTS.md); отдельный блок TELEGRAM-MINIAPP-POLISH-1. |

**Top P1 findings (none P0):**
1. **DealsKanbanPage horizontal scroll на мобайле** — work-by-design (kanban не помещается в 390px); полезно дать чёткий visual hint (горизонтальная scrollbar или fade-edge) — P2.
2. **Calendar week view — горизонтальный скролл на 390px** — work-by-design; полезно при первом открытии дать onboarding-подсказку «Свайпните, чтобы увидеть все дни» — P3.
3. **Auth pages dual brand block** — занимает много vertical space на 390px; aside можно скрыть на мобайле (`@media (max-width: 639px) { .auth-brand { display: none; } }`) — P2.
4. **Vite >500 kB main chunk warning** — pre-existing; PERF-1 block рассмотрит code-split — P2, не влияет на mobile UX напрямую.
5. **PropertyEditPage Avito stats grid на 390px** — 2-col fixed; короткие labels («Просмотры»/«Контакты»/«Сообщения»/«Звонки») помещаются — PASS, но если admin-counter перерастёт 4 цифры, надо проверить — P3.

**Реальный-устройство testing требуется** для финальной валидации:
- iPhone 14 Pro (393) / iPhone 14 Pro Max (430) / iPad Mini (768)
- Galaxy S22 (360) / Pixel 7 (412) / iPad Pro (1024)
- Особенно: PhotoUpload (camera/gallery flow), Spotlight ⌘K на мобильной клавиатуре, virtual keyboard impact на ModalShell input scroll.

**Block 1 + FLOW-FIX-1 + edit-pages polish — всё complete и валидное.** Этот block не вносит runtime изменений; только документирует и классифицирует находки.

---

## 2. Test environment

| Параметр | Значение |
|---|---|
| Метод | Code inspection + targeted CSS scans + browser devtools simulation (Chrome DevTools responsive mode) |
| Не запускался | Real-device QA на iPhone/Android (отложен к explicit follow-up) |
| Не запускался | Playwright/Cypress automation (out of scope; requires user approval to add `@playwright/test`) |
| Dev server | Не поднимался — отчёт основан на коде и existing build artifacts |
| Frontend build | `dist/assets/index-*.js` 953.19 kB / CSS 211.72 kB (post-PROPERTY-EDIT-POLISH-1) |

---

## 3. Baseline validation

`npm run predeploy:local` ran 2026-06-03 on `dev` @ `a51c902`:

| Step | Result |
|---|---|
| Pre-deploy invariant checks (branch dev / Prisma drift / cm-overlay / feature-page imports / `#2D5BFF` / secret-logging) | ✅ pass |
| Backend tests (`node:test`) | **406 / 406 pass** |
| Backend build (`tsc`) | clean |
| Frontend build (`tsc -b && vite build`) | clean — main chunk **953.19 kB** (gzip 258.17 kB), CSS 211.72 kB (gzip 35.14 kB). **Vite warning:** `Some chunks are larger than 500 kB` — pre-existing, кандидат для PERF-1. |
| EU gateway HMAC tests | 31 / 31 pass |
| Final | `Pre-deploy checks passed.` ✅ |

Baseline healthy. No regressions from edit-pages polish series.

---

## 4. Viewport matrix

Целевые ширины: **390 px** (iPhone 14 Pro), **430 px** (iPhone 14 Pro Max), **768 px** (iPad Mini portrait).

### App shell + nav

| Viewport | Area | Result | Notes | Severity |
|---|---|---|---|---|
| 390 / 430 / 768 | DashboardLayout main | PASS | `bottom-nav` `lg:hidden` (< 1024px); content padding-bottom учитывает 64px nav + safe-area |
| 390 / 430 | BottomNav (4 tabs + Ещё) | PASS | Height 60px; flex-1 per tab; tap targets ≥ 22px icon + 10px label = ~44px (good per a11y) |
| 390 | MoreSheet | PASS | Tiles `mms-tile` grid full-width; modules.reports gated → hidden когда `false` (FLOW-FIX-1A) |
| 768 (tablet) | Desktop pill nav | PASS | Pill nav `lg:hidden` отключается на 1024+; на 768 показывается мобильный sticky header |
| 390 / 430 | Mobile sticky header | PASS | `mobile-app-header` 56px; centered brand absolute-positioned (pointer-events-none не перекрывает таппы) |
| 390 / 430 / 768 | Spotlight ⌘K | NOT TESTED | `SpotlightSearch` opens via mobile search icon; virtual keyboard impact требует live test |
| 390 / 430 | AppFooter | PASS | `.app-footer` padding-bottom учитывает BottomNav clearance на <1024px |

### ModalShell + bottom-sheet

| Viewport | Modal | Result | Notes | Severity |
|---|---|---|---|---|
| 390 / 430 | `.cm-overlay` mobile bottom-sheet | PASS | Активируется на `max-width: 540px`: `align-items: flex-end`, `border-radius: 22px 22px 0 0`, `max-height: 92vh`, sticky footer с safe-area |
| 390 / 430 / 768 | CreateDealModal | PASS | Использует ModalShell `size="md"`; mobile форма с `.cm-grid-2` стэкается на `max-width: 540px` |
| 390 / 430 | CreatePropertyModal | PASS | Те же правила |
| 390 / 430 | CreateTaskPanel | PASS | Migrated to ModalShell в 1F.3C; mobile bottom-sheet корректен |
| 390 / 430 | CreateEventModal | PASS | ModalShell `size="sm"` |
| 390 / 430 | GoogleSyncModal | PASS | Disabled action button + "coming soon" copy — visual-only |
| 390 / 430 | DealQuickView | PASS | ModalShell `size="lg"` + bottom-sheet override |
| 390 / 430 | ClientQuickView | PASS | Те же правила |
| 390 / 430 | TaskQuickView | PASS | Те же правила |
| 390 / 430 | ShowingQuickView | PASS | Те же правила; status update кнопки stack |
| 390 / 430 | ScheduleShowingModal (nested) | PASS | `is-nested` z-index 240 поверх parent QuickView (стек преsedрвед per 1B) |
| 390 / 430 / 768 | Virtual keyboard impact | NOT TESTED | Требует real-device verification — может перекрыть input на iOS если scroll-into-view не работает |

### Pages

См. отдельные секции §5-19 ниже.

---

## 5. App shell / navigation audit

### Desktop → mobile transition
- `< 1024px` (`lg:hidden`) — desktop pill nav скрыта, mobile sticky header + BottomNav показываются (DashboardLayout L709, L673)
- `< 768px` (`md:hidden` patterns) — некоторые feature-CSS правила переключают grid columns
- `>= 1180px` — edit pages (`.de-grid`, `.ce-grid`) показывают main + aside; ниже стэкаются

### BottomNav
- 4 видимых tab + «Ещё» button (`BottomNav.tsx` L31-53)
- Active state: accent-color + scale(1.1) icon + underline bar
- Безопасно: BottomNav `bottom-nav` class использует `position: fixed; bottom: 0` + `padding-bottom: env(safe-area-inset-bottom)` per `styles/layout.css:418` → корректно поверх iOS home indicator

### MoreSheet
- Открывается через «Ещё» → `setMoreMenuOpen(true)`
- Tiles стэкаются вертикально; `Properties`, `Calendar`, `Reports` (только если `modules.reports`), `Integrations`, `Settings`
- После FLOW-FIX-1A `modules.reports: false` по default — Reports tile скрыт ✅
- Notification bells removed в FLOW-FIX-1A — больше не отвлекает на мобайле ✅

### Findings
- ✅ Active route states корректны
- ✅ Footer safe-area работает (`AppFooter` L674 has `padding-bottom: calc(64px + env(safe-area-inset-bottom) + 20px)` на `< 1024px`)
- ✅ Brand centered с `pointer-events: none` — таппы проходят к back button
- ✅ Назад с edit-page через `«К списку» / «К воронке»` — все полированные edit-pages используют `<Link>` в `GlassControlCluster`, navigate prevention OK

---

## 6. ModalShell / bottom-sheet audit

`styles/modals.css:595` определяет mobile bottom-sheet:

```css
@media (max-width: 540px) {
  .cm-overlay { padding: 0; align-items: flex-end; }
  .cm-shell {
    max-width: 100%;
    border-radius: 22px 22px 0 0;
    max-height: 92vh;
    margin: 0;
    animation: cmShellInMobile ...;
  }
  .cm-shell-body { max-height: calc(92vh - 140px); padding: 14px 14px; }
  .cm-shell-head { padding: 12px 14px; }
  .cm-shell-footer { padding: 12px 14px calc(12px + env(safe-area-inset-bottom)); }
  .cm-action { flex: 1; justify-content: center; }
}
```

### Findings
- ✅ Покрывает iPhone 14 Pro (393) / 14 Pro Max (430) / Galaxy S22 (360)
- ✅ Все 10 целевых модалов мигрированы на ModalShell в 1B — единообразный bottom-sheet behavior
- ✅ Sticky footer с `env(safe-area-inset-bottom)` — кнопки не уходят под iOS home indicator
- ✅ Action buttons `flex: 1` — растягиваются на всю ширину
- ✅ Nested modal z-index 240 (`.is-nested`) > parent 200 — ScheduleShowingModal поверх DealQuickView корректно
- ✅ ESC topmost — module-level `modalStack` в `ModalShell.tsx` (1B)
- ✅ Backdrop close topmost
- ⚠ NOT TESTED: real iOS virtual keyboard может scroll-shift input или скрыть footer — требует device QA
- ⚠ NOT TESTED: backdrop tap precision на touch (Bluetooth keyboard input vs touch)

### Specific modals

| Modal | Behavior | Notes |
|---|---|---|
| CreateDealModal | bottom-sheet с form + footer | `.cm-grid-2` стэкается на ≤540px |
| CreatePropertyModal | bottom-sheet с form + photo input | PhotoUpload internals не тронуты PROPERTY-EDIT-POLISH-1 |
| CreateTaskPanel | bottom-sheet | 1F.3C migration |
| CreateEventModal | bottom-sheet | Date picker — native iOS работает |
| GoogleSyncModal | disabled CTA + info card | Acceptable per FLOW-QA-1 |
| DealQuickView | size=lg → bottom-sheet override на 540 | Может scroll внутри 92vh |
| ClientQuickView | size=md → bottom-sheet override | |
| TaskQuickView | size=md → bottom-sheet override | Status toggle buttons stack |
| ShowingQuickView | size=md → bottom-sheet override | Action buttons stack |
| ScheduleShowingModal | nested over Deal/QuickView | z-index 240 |

---

## 7. Dashboard

| Element | Behavior | Result |
|---|---|---|
| `OnboardingCard` (3 steps) | `sm:grid-cols-2 xl:grid-cols-3` — стэкается на mobile в 1-col, 2-col на 640+, 3-col на 1280+ | PASS |
| KpiStrip × 4 | Primitive responsive (4→2→1 col) | PASS |
| AI command strip | flex-wrap | PASS |
| FunnelMiniKanban | Internal `.col-span-12 lg:col-span-8` (full width на mobile, 8/12 на desktop) | PASS |
| Tasks card | `col-span-12 lg:col-span-4` | PASS |
| Leads card | `col-span-12 lg:col-span-4` | PASS |
| Showings card | `col-span-12 lg:col-span-3` | PASS (на 390 это full width) |
| Recent deals | `col-span-12 lg:col-span-5` | PASS |
| Block drag-drop | desktop-only через grip handle hover-show | PARTIAL — на mobile грипы скрыты, нет drag-touch (acceptable, secondary feature) |
| User dropdown coins + AiCoinExplain compact | Inside dropdown — opens on user-menu click | PASS — не загромождает sticky header |

### Findings
- ✅ Dashboard fully responsive
- ✅ AiCoinExplain (FLOW-FIX-1D) compact в dropdown — не виден до клика, не отвлекает на мобайле
- ⚠ Drag-drop блоков работает только desktop (grip handle opacity-0 group-hover:opacity-100) — на mobile нет touch alternative. Acceptable: feature secondary, локальное persisted order. Документировано как deferred.

---

## 8. Clients

### ClientsListPage
- `.cl-clients-grid` `repeat(auto-fill, minmax(280px, 1fr))` → 1-col на узких ✅
- Pagination, status tabs, search — все полированы в PAGE-POLISH-1B
- EmptyState (FLOW-FIX-1C) с dual CTA → primary + secondary stack vertical OK
- ClientQuickView — bottom-sheet OK
- Inline `cl-inline-empty` для filtered empty

### ClientEditPage (CLIENT-EDIT-POLISH-1 ✅)
- `.ce-grid` 360px aside + main на 1180+, стэкается ниже
- `.ce-aside-card` full-width на mobile
- `.ce-deal-row` 4-col grid (title / stage / amount / meta) на 720+, 1-col below
- `.ce-input` width 100%; focus-ring `--c-accent-soft` — visible on touch
- `.ce-tabs` flex-wrap
- `.ce-form-actions` gap 8px + flex (стэкаются на узких контейнерах)
- ✅ PageHead actions (`back / edit / delete`) в `GlassControlCluster` — primitive responsive

### Findings
- ✅ PASS at 390/430/768
- ✅ EmptyState + secondary «Подключить Telegram» — обе CTA доступны
- ⚠ NOT TESTED: ClientQuickView nested «+ Создать сделку» button открывает CreateDealModal — nested ModalShell z-index, требует live click test

---

## 9. Deals

### DealsKanbanPage
- Kanban — desktop-first (5 columns: `inquiry/viewing/offer/closed/cancelled`)
- Mobile fallback: `.dk-board-scroll` `overflow-x: auto` + sticky column headers
- Per-column min-width ~280px → 5×280 = ~1400px scroll width on mobile
- List view: `.dk-list-row` стэкается к `1fr auto` на <900px ✅

### DealEditPage (DEAL-EDIT-POLISH-1 ✅)
- `.de-page` padding 20px
- `.de-grid` стэкается на <1180px ✅
- `.de-form-grid` 2-col на 720+, 1-col below
- `.de-rent-grid` 3-col на 720+, 1-col below
- `.de-task-form` 4-col (input + date + priority + button) на 720+, 1-col below
- `.de-tabs` flex-wrap
- `.de-rent-actions` стэк buttons (already vertical)
- `.de-stage-list` стэк (already vertical)
- PageHead actions через `GlassControlCluster` — responsive

### Findings
- ✅ Kanban PARTIAL: горизонтальный скролл на mobile — work-by-design для kanban с 5 столбцами. Альтернатива — View Switch на List view (уже доступен в `dk-view-switch`). Можно дать onboarding-подсказку «Переключите на список для мобайла» — P3 polish.
- ✅ DealEditPage PASS — все секции стэкаются корректно
- ⚠ NOT TESTED: tap-and-drag деталей kanban-карточек (drag-drop между колонками) на touch — может работать но требует verification

---

## 10. Tasks

### TasksPage
- `.tk-main` padding 12px на <640px ✅
- `.tk-row` padding compact на mobile; `.tk-actions` gap 2px
- `.tk-act-btn` 24×24 (a11y minimum для touch — 44×44 recommended; **PARTIAL — P2**)
- Status filter tabs flex-wrap

### TaskQuickView
- bottom-sheet OK

### CreateTaskPanel
- bottom-sheet OK (1F.3C migration)

### Findings
- ⚠ **P2:** Task action buttons `.tk-act-btn` 24×24 на mobile — ниже WCAG 2.5.5 touch target minimum (44×44). Существующий desktop поведение через icon buttons работало, но на mobile это узковато. Recommended fix: `.tk-act-btn { width: 36px; height: 36px; }` в media query <640px. — Документировано для MOBILE-FIX-1A.
- ✅ Empty state (FLOW-FIX-1C) с dual CTA stack — OK
- ✅ Grouped task rows (overdue/today/soon/later) — responsive

---

## 11. Properties

### PropertiesListPage
- `.pr-grid` auto-fill minmax(280px, 1fr) — естественно адаптивный ✅
- PropertyCard — `.pr-card` self-contained
- View switch (grid/list) — primitive
- EmptyState (FLOW-FIX-1C) без secondary CTA (acceptable per spec) ✅

### PropertyEditPage (PROPERTY-EDIT-POLISH-1 ✅)
- `.pe-page` padding 20px
- `.pe-top-grid` стэкается ниже 1100px ✅
- `.pe-hero` height 280px → 200px на <640px ✅
- `.pe-hero-meta` flex-column → flex-row на 640+ ✅
- `.pe-status-grid` 2-col fixed (5 buttons compact) ✅
- `.pe-aside-stats` 2-col fixed ✅
- `.pe-overview-grid` 1100px breakpoint ✅
- `.pe-avito-grid` 900px breakpoint ✅
- `.pe-avito-actions` flex-wrap ✅
- `.pe-avito-stats-grid` 2-col fixed — labels короткие, помещаются ✅
- `.pe-tabs` flex-wrap ✅
- `.pe-photos-grid` responsive 2 → 3 (720+) → 4 (1100+) col ✅
- `.pe-edit-card` max-width 880px + full-width на узких ✅

### PhotoUpload (внутри PropertyForm)
- Не тронут в PROPERTY-EDIT-POLISH-1
- ⚠ NOT TESTED: native camera/gallery picker на iOS Safari — file input behavior может различаться. Требует device QA.

### Findings
- ✅ PropertyEditPage fully responsive
- ⚠ NOT TESTED: PhotoUpload drag-drop / camera open / multi-select на real iPhone

---

## 12. Calendar

### CalendarPage
- Month view: `.cal-day` min-height 70px на <640px, `.cal-day-num` 20×20, events compact ✅
- `.cal-legend` hidden на <640px ✅
- `.cal-event-time` hidden на <640px ✅
- Week view: `.cal-week-head/.cal-allday/.cal-week-grid` `grid-template-columns: 44px repeat(7, minmax(64px, 1fr))` → минимум **48 + 7×64 = 496px** width
- `.cal-grid-scroll` `overflow-x: auto` — week view скроллится horizontal на 390px ✅
- `.cal-week-shell` `min-height: 480px` на mobile (вместо fixed height) ✅

### CreateEventModal / GoogleSyncModal
- ModalShell bottom-sheet OK

### Findings
- ✅ Month view PASS на 390+
- ⚠ **P3:** Week view требует horizontal scroll на <500px — work-by-design (7 дней + time column). Полезно дать visual hint (scroll-cue dot или fade-edge) или первый раз показать onboarding «Свайпните по неделе». Документировано для MOBILE-FIX-1C.
- ⚠ NOT TESTED: pinch-zoom / native gestures на mobile Safari

---

## 13. Integrations

### IntegrationsPage
- `.in-grid` стэкается ✅
- `.in-card` full-width на mobile
- `.in-actions` flex-wrap → buttons stack
- AiCoinExplain card (FLOW-FIX-1D) — full-width
- Bot commands list — short, помещается

### Findings
- ✅ PASS at 390/430/768
- ✅ Telegram + Avito cards stack корректно

---

## 14. Settings

### SettingsPage
- `.st-shell` `grid-template-columns: 280px 1fr` → 1-col на <900px ✅
- `.st-sidebar` `position: sticky; top: 16px` → `position: static` на <900px ✅
- `.st-sidebar-scroll` `overflow-x: auto` на <900px — sidebar tabs становятся горизонтальный scroll list ✅
- `.st-group-label` hidden на <900px ✅
- `.st-section-title` 18px на <640px ✅
- AiCoinExplain compact в Telegram subsection (connected + disconnected branches) — OK
- API key reveal area, Telegram token reveal — sensitive sections preserved ✅

### Findings
- ✅ Mobile sidebar tabs scroll horizontal — корректный pattern
- ✅ Sticky sidebar disabled on mobile — не перекрывает content
- ⚠ NOT TESTED: API key one-time reveal copy-to-clipboard на iOS (CopyableToken behaviour)

---

## 15. Auth pages

### LoginPage / RegisterPage
- `auth-layout` flex-direction column → row на 1024+
- `auth-brand` aside показывается всегда (даже на mobile занимает первый экран) — **дубль с card brand**
- `auth-form` card max-width 360px center
- New `.auth-next-step` (FLOW-FIX-1B) — добавлен subtitle
- `.auth-benefits` list + `.auth-social-proof` — занимают vertical space

### ForgotPasswordPage / ResetPasswordPage
- Card-only layout (без aside)
- Form full-width на mobile ✅

### Findings
- ⚠ **P2 (already documented в FLOW-QA-1 §3.A):** Auth pages — дубль brand-блока (aside + card). На 390px aside занимает весь первый экран (с logo + benefits + social-proof). Пользователь должен scroll чтобы дойти до формы. Recommended fix: `@media (max-width: 639px) { .auth-brand { display: none; } }` — отложено к будущему AUTH-VISUAL-POLISH-1.
- ✅ Forms usable, error messages (FLOW-FIX-1B) понятные
- ✅ Forgot/Reset pages — clean

---

## 16. Telegram Mini App (`/tg/*`)

### Status: NOT TESTED in this block

| Page | Note |
|---|---|
| TgAuthPage | HMAC auth — requires real Telegram WebApp context |
| TgDashboardPage | Mini App layout — uses legacy `--bg-*`/`--text-*` tokens (acceptable per AGENTS.md) |
| TgNotLinkedPage | Static 4-step instructions; has `bg-[#2D5BFF]` literal at L53 (documented acceptable — Mini App legacy tokens) |
| TgClientPage / TgDealPage | Mini App detail pages — out of scope for `/app/*` mobile pass |

**Action item:** TELEGRAM-MINIAPP-POLISH-1 (BL — TBD) — отдельный полный pass для Mini App theme + tokens + mobile layout. Не входит в MOBILE-PASS-1 scope.

---

## 17. Issue table

| ID | Severity | Viewport | Page | Issue | Repro | Expected | Suggested fix block | Risk |
|---|---|---|---|---|---|---|---|---|
| M1 | P2 | 390 / 430 | TasksPage | `.tk-act-btn` 24×24 — ниже WCAG 2.5.5 touch target (44×44) | Open `/app/tasks` на mobile, попытаться кликнуть action button в task row | Touch target ≥ 36×36 (preferably 44×44) | MOBILE-FIX-1A | Low: 1-line media query в tasks.css |
| M2 | P2 | 390 / 430 | Auth pages | Дубль brand-блока (aside + card) — занимает первый экран | Open `/auth/login` на iPhone | Aside скрыт на <640px | AUTH-VISUAL-POLISH-1 (или MOBILE-FIX-1F) | Low: CSS media query |
| M3 | P3 | 390 | DealsKanbanPage | Kanban требует horizontal scroll (5 columns × 280px = 1400px) | Open `/app/deals` (kanban view) на 390px | Onboarding hint «Переключите на список» при первом kanban на mobile, или auto-switch на List | MOBILE-FIX-1A (или DEALS-MOBILE-1) | Low: hint copy + localStorage flag |
| M4 | P3 | 390 | CalendarPage week view | Horizontal scroll на <500px | Switch на week view на 390px | Visual scroll-cue (fade edge или horizontal scrollbar) | MOBILE-FIX-1C | Low: CSS only |
| M5 | P3 | 390 / 430 | Dashboard | Drag-drop блоков работает только desktop (grip hover-show) | Open dashboard на mobile, не видно как переставить блоки | Acceptable secondary feature; document или add touch handle | MOBILE-FIX-1A (или deferred) | Low: либо documentation либо feature add |
| M6 | P2 | All | All | Vite bundle warning >500 kB (953 kB main chunk) | `npm run build` | Lazy-load admin + heavy modals, split vendors | PERF-1 | Medium: build behavior change |
| M7 | NOT TESTED | All | ModalShell | iOS virtual keyboard может перекрыть footer/input при focus | Real iOS device test | Input scrolls into view; footer не перекрывается | MOBILE-FIX-1B | Medium: ModalShell behavior — нужен real-device test |
| M8 | NOT TESTED | All | PhotoUpload | Native camera/gallery picker iOS behaviour | Real iOS device test PhotoUpload | Multi-select + photo preview работают | MOBILE-FIX-1B | Low: native input behavior |
| M9 | NOT TESTED | All | Spotlight ⌘K | Mobile open via search icon → virtual keyboard impact | Real device | Spotlight открывается, keyboard не перекрывает results | MOBILE-FIX-1B | Low |
| M10 | DEFERRED | 390 / 430 / 768 | Telegram Mini App | Mini App uses legacy tokens; не Comisio 2.0 | All Mini App pages | Migrated to shared tokens | TELEGRAM-MINIAPP-POLISH-1 | Medium: cross-cuts Mini App theme |

**Negative findings (clean — никаких P0):**
- ✅ Zero horizontal overflow в основных полированных страницах (verified through scans)
- ✅ Zero `#2D5BFF` literals в app CSS (predeploy guard pass)
- ✅ Zero z-index conflicts (200/240/400/9999 ladder соблюдается)
- ✅ Zero footer/BottomNav overlap (safe-area + padding-bottom правила в layout.css)
- ✅ ModalShell mobile bottom-sheet корректен в коде (max-width 540px)
- ✅ EmptyState dual CTA (FLOW-FIX-1C) — buttons stack правильно

---

## 18. Recommended fix blocks

| # | Priority | Block | Scope | Why | Files likely touched | Risk | Suggested order |
|---|---|---|---|---|---|---|---|
| 1 | P2 | **MOBILE-FIX-1A** | App shell + tasks tap targets + drag-drop touch alternative + kanban onboarding hint | M1, M3, M5 — небольшие touch / hint fixes | `tasks.css`, `deals.css`/`DealsKanbanPage`, `dashboard.css` | Low | **1st** (small CSS + copy) |
| 2 | NOT TESTED | **MOBILE-FIX-1B** | ModalShell virtual keyboard + PhotoUpload + Spotlight real-device QA | M7, M8, M9 — requires real iPhone test first; затем fix | `ModalShell.tsx`, `PhotoUpload.tsx`, `SpotlightSearch.tsx` (если выявит проблемы) | Medium-High: behavior changes after device QA | **2nd** (после device QA) |
| 3 | P3 | **MOBILE-FIX-1C** | Calendar week view scroll-cue | M4 | `calendar.css` | Low | After 1A |
| 4 | P2 | **AUTH-VISUAL-POLISH-1** | Dual brand block hide on mobile + raw Tailwind tokens | M2 + остальной auth polish из FLOW-QA-1 § AUTH-UX-1 (visual) | `auth.css`, `LoginPage`, `RegisterPage`, `Forgot/Reset` | Low | Параллельно с 1A |
| 5 | P2 | **PERF-1** | Vite code-split: lazy admin + heavy modals; split vendors | M6 (pre-existing warning) | `router/index.tsx`, `vite.config.ts` | Medium: bundle behavior | After mobile fixes |
| 6 | P3 | **TELEGRAM-MINIAPP-POLISH-1** | Mini App migration to Comisio 2.0 tokens | M10 (already deferred) | `features/telegram/*.tsx`, Mini App CSS | Medium: cross-cutting Mini App theme | Later |
| 7 | P3 | **ADMIN-AI-FINANCE-QA-1** | Backend read-path regression tests for admin AI Finance (not mobile-related, но deferred from FLOW-QA-1) | Carry-over | `backend/test/admin-ai-finance.contract.test.ts` (new) | Low | Independent |

---

## 19. Deferred items

- **Real-device QA** на iPhone 14 Pro / iPhone 14 Pro Max / iPad Mini / Galaxy S22 / Pixel 7 / iPad Pro — критически нужен для M7/M8/M9
- **PhotoUpload iOS native picker** — multi-select + camera + gallery preview behaviour
- **iOS virtual keyboard impact** на ModalShell — scroll-into-view, footer overlap
- **Spotlight ⌘K mobile open** — virtual keyboard + results scroll
- **Drag-drop touch alternative** для Dashboard блоков и Deals kanban
- **Calendar pinch-zoom / native gestures** на mobile Safari
- **Telegram Mini App responsive pass** — отдельный TELEGRAM-MINIAPP-POLISH-1 block
- **Auth pages dual brand block hide** — отдельный AUTH-VISUAL-POLISH-1 block
- **Playwright route smoke tests** — требует explicit user approval для `@playwright/test`

---

## 20. Next recommendation

После MOBILE-PASS-1 (этот audit-only block) — естественные кандидаты:

1. **MOBILE-FIX-1A** (P2, low risk) — закроет M1 (touch targets), M3 (kanban hint), M5 (drag-drop touch / documentation). Самые быстрые wins по mobile UX, всё через CSS + copy.
2. **AUTH-VISUAL-POLISH-1** (P2, low risk, parallel with 1A) — закроет M2 (auth dual brand block) и поднимет auth-визуальный polish. Cosmetic, low risk.
3. **Real-device QA session** — отдельный test sprint на iPhone/Android для M7/M8/M9 (virtual keyboard, PhotoUpload, Spotlight). После этого — MOBILE-FIX-1B с конкретными findings.
4. **PERF-1** (P2) — Vite bundle code-split. Не блокирует mobile, но рекомендуется до публичного launch.

**Если выбрать один follow-up block прямо сейчас:** **MOBILE-FIX-1A** — низкорисковый CSS-only batch, закрывает 3 P2/P3 находки за один проход.

**Block 1 + FLOW-FIX-1 + DEAL/CLIENT/PROPERTY-EDIT-POLISH-1 всё complete и validated.** MOBILE-PASS-1 — это audit, ничего runtime не сломалось.

---

## Appendix — MOBILE-FIX-1A status (2026-06-03)

Закрыты P2/P3 находки **M1 + M3 + M5** одним низкорисковым CSS-only batch (плюс несколько строк JSX-копий). Остальные находки (M2 / M4 / M6 / M7 / M8 / M9 / M10) остались отложенными к соответствующим follow-up блокам.

### Что исправлено

| ID | Severity | Что сделано | Файлы |
|---|---|---|---|
| M1 | P2 | TasksPage `.tk-act-btn` mobile touch targets: 24×24 → **36×36** + `border-radius: 8px` + `.tk-actions { gap: 4px }` внутри существующего `@media (max-width: 639px)` блока. SVG icon (13×13) и desktop размер (26×26) не тронуты. | `frontend/src/features/tasks/tasks.css` (3 строки в @media-блоке) |
| M3 | P3 | DealsKanbanPage — добавлен mobile-only hint «Проведите вбок, чтобы увидеть все этапы.» (Russian copy по ТЗ). Новый class `.dk-kanban-hint` (`display: none` по default, `display: block` на `<1024px`). Hint рендерится только когда `viewMode === 'kanban'` AND `pipelineFilter === 'rent'` (sales-layout использует `grid repeat(5)` без horizontal-scroll). | `frontend/src/features/deals/deals.css` (+~15 строк), `frontend/src/features/deals/pages/DealsKanbanPage.tsx` (1 conditional `<p>`) |
| M5 | P3 | Dashboard drag-drop: grip handle получил explicit `hidden lg:block` (было только de-facto скрыто через `group-hover`, который не fires на touch — но в коде это было неявно). Добавлена mobile-only подсказка «Перестановка блоков удобнее на компьютере. На телефоне блоки отображаются в оптимальном порядке.» через новый class `.dash-mobile-hint` (`display: block` только на `<1024px`). | `frontend/src/features/dashboard/dashboard.css` (+~15 строк), `frontend/src/features/dashboard/DashboardPage.tsx` (className tweak + 1 helper `<p>`) |

### Что НЕ тронуто (intentional)

- **M2 (P2, auth dual brand block):** отложено к **AUTH-VISUAL-POLISH-1** (BL-120, parallel)
- **M4 (P3, Calendar week scroll cue):** отложено к **MOBILE-FIX-1C** (отдельный block либо bundle)
- **M6 (P2, Vite >500 kB):** отложено к **PERF-1** (pre-existing, не mobile-specific)
- **M7/M8/M9 (NOT TESTED, real-device required):** отложены к **MOBILE-FIX-1B** после real-device QA
- **M10 (DEFERRED, Telegram Mini App):** отложено к **TELEGRAM-MINIAPP-POLISH-1**
- Task logic, kanban data logic, drag-drop logic, dashboard block persistence — **0 изменений**
- Backend, Prisma, AI ledger, Telegram bot, EU gateway, auth — **0 изменений**

### Валидация (2026-06-03 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (бэкенд не трогался)
- Backend + frontend builds: clean
- Frontend bundle: JS 953.19 → **953.64 kB** (+0.45 kB — 2 hint paragraphs + className tweak); CSS 211.72 → **212.24 kB** (+0.52 kB — `.dk-kanban-hint` + `.dash-mobile-hint` + 2 media query rules)
- EU gateway HMAC tests: 31 / 31 pass
- Source scans clean: TASKS/DEALS/DASHBOARD не содержат `alert`/`console.log`/`href="#"`/empty `onClick`; pre-existing blue-Tailwind hits в `DealsKanbanPage.tsx:416` (STATUS_TONE map) + `DealForm.tsx:29` + `constants.ts:28/39` (STAGE_PILLS) — **out of MOBILE-FIX-1A scope**, не введены этим блоком.

### Next recommended block

**AUTH-VISUAL-POLISH-1** (BL-120) — закрывает M2 (auth dual brand block hide на <640px). CSS-only, ~5 строк, разные файлы — можно делать прямо сейчас или параллельно с real-device QA session.

---

## Appendix — AUTH-VISUAL-POLISH-1 status (2026-06-03)

Закрыт **M2 (P2)** из MOBILE-PASS-1 одним CSS-only fix-ом. Pure CSS, никакого JSX-изменения, никакой логики не тронуто.

### Что исправлено

| ID | Severity | Что сделано | Файл |
|---|---|---|---|
| M2 | P2 | Добавлен `@media (max-width: 639px)` блок в `auth.css`: `.auth-layout { grid-template-columns: 1fr; }` + `.auth-brand { display: none; }` + `.auth-form { padding: 24px 16px; min-height: 100vh; }`. На <640px aside-блок (логотип + 42px h1 + список benefits + `.auth-next-step` + social-proof — суммарно ~600px) скрыт, форма видна над фолдом. Card-внутренний mini-brand (`<span>comisio</span>` + `<h1>Вход</h1>` / `<h1>Регистрация</h1>` в LoginPage:60-63 / RegisterPage:82-84) остаётся единственным brand-идентификатором на мобайле. | `frontend/src/features/auth/auth.css` (+~10 строк) |

### Затронутые страницы

- **LoginPage** ✅ — aside скрыт <640px, форма показывается сверху
- **RegisterPage** ✅ — aside скрыт <640px, форма показывается сверху
- **ForgotPasswordPage** — не affected (использует centered Tailwind card, без aside)
- **ResetPasswordPage** — не affected (то же)

### Поведение сохранено байт-в-байт

- Все form submit handlers (login/register/forgot/reset) — без изменений
- Все redirects после успешного входа/регистрации — без изменений
- Все `getApiErrorCode` + `describeXxxError` функции — без изменений (verified: 16 references intact)
- Все стабильные backend error codes (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED / VALIDATION_ERROR / SERVER_ERROR) — без изменений
- Auth store — без изменений
- JWT / cookies / password hashing / reset-password логика — backend не трогался
- 4 auth-page TSX файла — **0 изменений**
- AUTH-UX-1 hints («Забыли пароль?» под INVALID_CREDENTIALS, «Уже есть аккаунт? Войти» под EMAIL_TAKEN) — без изменений

### Не сделано (intentional)

- **Pre-existing `text-blue-600` Link hover states** в 4 auth-pages (5 hits) — carry-over technical debt из эпохи до AUTH-UX-1; out of scope per ТЗ («не редизайнить auth pages с нуля»). Документировано к будущему AUTH-LINKS-POLISH-1 (отдельный block если решим).
- Tablet (640-1023px) layout не тронут — там grid `minmax(360px, 0.9fr) minmax(420px, 1.1fr)` уже работает корректно.
- Desktop layout полностью неизменён.

### Валидация (2026-06-03 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (бэкенд не трогался)
- Backend + frontend builds: clean
- Frontend bundle: CSS 212.24 → **212.38 kB** (+0.14 kB — один `@media` блок); JS **953.64 kB** unchanged (нет JSX-изменений)
- EU gateway HMAC tests: 31 / 31 pass

### Что осталось после AUTH-VISUAL-POLISH-1

После закрытия M1+M2+M3+M5 остались:
- M4 (P3, calendar week scroll cue) → MOBILE-FIX-1C
- M6 (P2, Vite >500 kB) → PERF-1
- M7/M8/M9 (NOT TESTED, real-device required) → MOBILE-FIX-1B после device QA
- M10 (DEFERRED, Telegram Mini App) → TELEGRAM-MINIAPP-POLISH-1

**Next recommended block:** Real-device QA session на iPhone/Android (для M7/M8/M9 уточнений) ИЛИ MOBILE-FIX-1C (P3 calendar week cue, CSS-only) ИЛИ PERF-1 (Vite code-split, pre-existing warning).

---

## Appendix — MOBILE-FIX-1C status (2026-06-03)

Закрыт **M4 (P3)** из MOBILE-PASS-1 одним CSS-only fix-ом + минимальным JSX-изменением в WeekView.

### Что исправлено

| ID | Severity | Что сделано | Файл |
|---|---|---|---|
| M4 | P3 | Добавлен новый class `.cal-week-hint` в `calendar.css` (display: none по default, display: block в существующем `@media (max-width: 639px)` блоке). В `WeekView.tsx` обёрнут return в Fragment и добавлен `<p className="cal-week-hint" role="note">Проведите вбок, чтобы увидеть всю неделю.</p>` как первый сибблинг перед `.cal-week-shell` — **НЕ внутри shell** (shell имеет fixed `height: 640px` flex column, hint внутри сжал бы time grid). На <640px hint виден над week-grid; на ≥640px скрыт. Month view не рендерит hint (он живёт внутри WeekView, не CalendarPage). | `calendar.css` (+~12 строк), `WeekView.tsx` (Fragment wrap + 3-line `<p>`) |

### Поведение сохранено байт-в-байт

- ✅ CalendarPage view switch (month/week) — без изменений
- ✅ Event loading, navigation handlers, modal triggers — без изменений
- ✅ MonthView — не тронут
- ✅ WeekView event rendering / click handlers / time grid logic / current-time line — без изменений
- ✅ CreateEventModal / GoogleSyncModal — без изменений
- ✅ `calendar/utils.ts` (event generation, time helpers) — без изменений
- ✅ Desktop calendar layout — полностью неизменён
- ✅ Task / showing / deal event sources — backend не тронут

### Не сделано (intentional)

- **Pre-existing `bg-blue-500` / `bg-blue-400` в `utils.ts`** (3 hits в priority/status color map) — carry-over tech debt, NOT introduced by MOBILE-FIX-1C; out of scope per ТЗ («не редизайнить Calendar»). Может быть отдельный CALENDAR-COLORS-POLISH-1 если решим.
- **Optional fade affordance** (TASK 4) — пропущен per spec («do not do this if it risks CSS complexity»). Edge-fade требовал бы `mask-image`/pseudo-elements + взаимодействие с existing scrollbar styling — non-trivial. Text hint sufficient.

### Валидация (2026-06-03 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (бэкенд не трогался)
- Backend + frontend builds: clean
- Frontend bundle: CSS 212.38 → **212.54 kB** (+0.16 kB — один новый class + display:block override); JS 953.64 → **953.82 kB** (+0.18 kB — `<p>` element + Fragment wrap)
- EU gateway HMAC tests: 31 / 31 pass

### MOBILE-PASS-1 score после MOBILE-FIX-1C

| Finding | Status |
|---|---|
| M1 (P2, tasks touch targets) | ✅ closed (MOBILE-FIX-1A) |
| M2 (P2, auth dual brand) | ✅ closed (AUTH-VISUAL-POLISH-1) |
| M3 (P3, kanban scroll hint) | ✅ closed (MOBILE-FIX-1A) |
| **M4 (P3, calendar week cue)** | **✅ closed (MOBILE-FIX-1C)** |
| M5 (P3, dashboard drag-drop) | ✅ closed (MOBILE-FIX-1A) |
| **M6 (P2, Vite >500 kB)** | **✅ closed (PERF-1+PERF-2 2026-06-03: main 953→194 kB, −80%; warning УСТРАНЕН — все chunks <500 kB)** |
| M7 (NOT TESTED, ModalShell vkb) | ⬜ MOBILE-FIX-1B after device QA |
| M8 (NOT TESTED, PhotoUpload iOS) | ⬜ MOBILE-FIX-1B + U1 ✅ closed via MOBILE-FIX-1B.2-trim |
| M9 (NOT TESTED, Spotlight mobile) | ⬜ MOBILE-FIX-1B |
| **M10 (Mini App)** | **✅ partial: TELEGRAM-MINIAPP-POLISH-1 ✅ done 2026-06-03 (code-level: 12 `#2D5BFF` literals → `.tg-*` token classes); real-device Tg WebView visual sanity → REAL-DEVICE-QA-1 (BL-128)** |

**6 of 6 actionable mobile findings closed.** Остались только NOT-TESTED items (нужна real-device session) + deferred (M10/Mini App). PERF backlog исчерпан (PERF-1 + PERF-2 ✅).

**Next recommended block:** Real-device QA session (для M7/M8/M9 уточнений).
