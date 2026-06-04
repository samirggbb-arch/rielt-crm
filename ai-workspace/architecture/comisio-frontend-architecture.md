# Comisio Frontend Architecture

**Снимок:** 2026-06-04
**Статус:** living handbook после Block 2 и FRONTEND-ARCHITECTURE-GUARD-1.
**Аудитория:** Codex, Claude Code, будущие разработчики Comisio.

---

## 1. Краткий вывод

Этот документ защищает Comisio 2.0 frontend rules после Block 2: authenticated `/app/*` страницы должны оставаться token-based glass-интерфейсом, daily CRM-сценарии должны идти через modal-first QuickView, нативные browser dialogs не возвращаются, route-level lazy split и vendor manualChunks не ломаются, а CSS остаётся в feature namespaces без "while-I’m-here" переписываний.

---

## 2. Frontend stack

Источник правды для версий - `frontend/package.json` на дату снимка.

- React `19.2.5` + React DOM `19.2.5`
- Vite `8.0.10`
- TypeScript `~6.0.2`
- React Router DOM `6.30.4`
- Zustand `5.0.13`
- React Hook Form `7.75.0` + `@hookform/resolvers`
- Zod `4.4.3`
- Axios `1.16.0`
- Recharts `3.8.1`
- i18next + react-i18next
- Tailwind CSS `3.4.19`; directives live in `frontend/src/styles/tokens.css`
- CSS custom properties: Comisio `--c-*` tokens for CRM surfaces, legacy Telegram `--bg-*` / `--text-*` / `--accent` for Mini App

Do not change dependencies in architecture guard blocks.

---

## 3. Frontend directory map

```
frontend/src/
  router/index.tsx              route map, PrivateRoute/AdminRoute, lazyRoute
  components/
    comisio/                    shared Comisio 2.0 primitives
      modal/                    ModalShell, ConfirmDialog, ActionSheet
    ui/                         legacy small controls still used by forms
    layout/                     DashboardLayout, nav groups, mobile sheet, footer
    internal/                   Founder-only tools
  styles/
    tokens.css                  fonts, Tailwind directives, root/dark tokens
    base.css                    body, dark utility coercion, theme controls
    utilities.css               numeric/motion/tap utilities
    primitives.css              shared cards/skeleton primitives
    layout.css                  app shell, nav, footer, ambient canvas
    modals.css                  dm/ss/dv/cm modal layers
  features/
    admin/
    auth/
    calendar/
    clients/
    dashboard/
    deals/
    integrations/
    landing/
    properties/
    settings/
    tasks/
    telegram/
  api/                          typed frontend API clients
  store/                        Zustand stores
  types/                        shared entity types
  utils/                        date, money, numbers, text, contact helpers
```

Page files compose; shared/reusable pieces live in `components/` folders. Do not import reusable UI from another feature's `pages/` file.

---

## 4. Comisio 2.0 visual standard

- `/app/*` pages share `.app-ambient-canvas` from `DashboardLayout`. Page roots stay transparent.
- New surfaces use glass classes/tokens: `--c-glass`, `--c-glass-hi`, `--c-line`, `--c-line-2`, `--c-shadow-*`.
- Status/risk colors use soft tokens: `--c-rose-soft`, `--c-amber-soft`, `--c-green-soft`, `--c-accent-soft`.
- Active brand actions use `var(--c-accent)` or component classes that resolve to it.
- No raw visual cliffs: no `bg-white` page chrome, no raw saturated Tailwind state blocks, no hardcoded app-level brand blue.
- Long AI/Telegram-parsed text in compact cards/lists must be clamped; full text belongs in QuickView/detail surfaces.
- Dark mode parity is required for new glass surfaces.

---

## 5. Modal-first command center

Default entity click opens QuickView first. Full edit pages remain, but are opened from explicit actions like "Открыть карточку ->", edit icons, or direct route navigation.

| Entity | Default modal |
|---|---|
| Client | `ClientQuickView` |
| Deal | `DealQuickView` |
| Property | `PropertyQuickView` |
| Task | `TaskQuickView` |
| Showing | `ShowingQuickView` |

Pinned surfaces:
- Clients list card/row click -> `ClientQuickView`
- Deals kanban/list card click -> `DealQuickView`
- Properties grid/list click -> `PropertyQuickView`
- Tasks row click -> `TaskQuickView`
- Calendar event chips for tasks/deals/showings -> matching QuickView
- Dashboard compact cards keep QuickView opening for recent entities

---

## 6. ModalShell / ConfirmDialog rules

Forbidden in product code:
- `window.confirm`
- `window.prompt`
- `confirm(...)` / `prompt(...)` native calls
- `alert(...)`

Required:
- Destructive confirmation uses `ConfirmDialog`.
- Any custom text input or complex dialog uses `ModalShell`.
- Non-modal feedback uses inline `NoticeBanner`, toast, form error text, or page error state.
- New modal styling goes through `styles/modals.css` and existing `.cm-*` / `.dm-*` classes unless a feature-specific inner class is justified.

`ModalShell` owns portal to `document.body`, ARIA dialog attributes, topmost-only ESC/backdrop behavior, scroll lock, z-index 200/240, and mobile bottom-sheet behavior. Do not add local ESC/backdrop/scroll-lock workarounds in feature code.

---

## 7. Token color rules

Forbidden for brand UI:
- `#2D5BFF`
- `bg-blue-*`, `text-blue-*`, `border-blue-*`, `ring-blue-*` for brand actions
- arbitrary brand-blue Tailwind classes like `bg-[#2D5BFF]`

Required:
- `var(--c-accent)`
- `var(--c-accent-soft)`
- `var(--accent)` only inside Telegram Mini App surfaces where legacy Telegram tokens are intentionally used

Documented exceptions:
- SVG artwork can keep literal colors when CSS variables would not work cleanly; current allowed example is the landing infographic SVG.
- Documentation comments may mention old literals when explaining a cleanup.
- `styles/base.css` may coerce legacy Tailwind utility selectors in dark mode; this is compatibility CSS, not new brand UI.
- Any new exception must be listed here and in the source-scan test allowlist with a rationale.

---

## 8. CSS namespace discipline

Feature CSS owns feature UI. Global CSS is only for deliberate primitives/layout/tokens.

| Feature | Namespaces |
|---|---|
| clients | `cl-`, `cqv-`, `cn-`, `ce-` |
| deals | `dk-`, `de-`, `dn-` |
| properties | `pr-`, `pe-`, `pn-`, `pqv-` |
| tasks | `tk-` |
| calendar | `cal-` |
| telegram | `tg-` |
| settings | `st-` |
| integrations | `in-` |
| admin | scoped admin classes or existing Admin component-local classes |

Rules:
- `frontend/src/index.css` is an import hub. Do not add selectors there.
- Page-specific CSS goes to `features/<feature>/<feature>.css`.
- Shared primitives go to `styles/primitives.css`, `styles/layout.css`, or `styles/modals.css` only after source/cascade check.
- Do not rename/delete CSS selectors without scanning TSX and CSS consumers.
- Telegram legacy tokens must stay; Mini App still consumes them.

---

## 9. Route/lazy-loading rules

PERF-1 introduced route-level code splitting in `frontend/src/router/index.tsx`.

Rules:
- `/app/*`, `/admin`, and `/tg/*` page components stay `React.lazy` loaded.
- Use the `lazyRoute(<Page />)` wrapper for lazy pages.
- Landing/auth/DashboardLayout may stay eager because they are first-paint shell surfaces.
- Do not import heavy app pages into the main shell.
- Do not change route paths silently. Route changes need product approval and docs updates.

---

## 10. ManualChunks/performance rules

PERF-2 introduced Vite vendor chunks in `frontend/vite.config.ts`.

Current expected split:
- `react-vendor`: React, React DOM, React Router, scheduler
- `forms-vendor`: React Hook Form, hookform resolvers, Zod
- `i18n-vendor`: i18next, react-i18next

Rules:
- Do not remove `manualChunks` casually.
- Keep React Router matching before broader React matching to avoid substring collisions.
- `npm run build --workspace frontend` must not regress to Vite's `>500 kB` warning.
- New large libraries require explicit approval and bundle-size rationale.

---

## 11. How to add a new page

Checklist:
- Add the route lazily with `React.lazy` + `lazyRoute`.
- Use `PageHead`; use `GlassControlCluster`, `KpiStrip`, `InsightBanner`, `FilterTabs`, `ViewSwitch` when applicable.
- Use feature namespace CSS, not `index.css`.
- Use token colors; no raw `#2D5BFF` or brand `bg-blue-*`.
- Include loading, empty, and error states.
- Verify mobile layout and no page-level horizontal overflow.
- Preserve route paths and API payloads.
- Update backlog/current docs when the page changes product scope.

---

## 12. How to add a new modal

Checklist:
- Use `ModalShell` from `@/components/comisio`.
- Use `ConfirmDialog` for destructive confirmations.
- Let `ModalShell` own ESC/backdrop/scroll lock/mobile bottom sheet.
- Provide footer actions with clear primary/secondary/danger states.
- Avoid native browser dialogs.
- Keep nested modal behavior topmost-only; do not patch parent modals locally.
- Add a source-scan guard if the regression is likely to return.

---

## 13. How to add a new entity card/list action

Checklist:
- Default card/list row click opens QuickView.
- Full page/edit navigation is an explicit action.
- Nested icon buttons call `event.stopPropagation()`.
- Destructive action uses `ConfirmDialog`.
- Quick actions preserve API payload shape.
- Long previews are clamped in cards/lists.
- New action states have loading/error feedback.

---

## 14. How to do UI bugfix safely

Checklist:
- One block, one area, one user-visible problem.
- No "while-I’m-here" rewrites.
- Do not change routes, payloads, auth, Prisma, AI ledger, Telegram runtime, or gateway runtime unless the task explicitly requires it.
- Fix only the failing surface.
- Add a source-scan contract test for easy-to-reintroduce patterns.
- Update `BROWSER-UI-SMOKE-1` only with actual findings/status; do not mark partial manual QA complete.

---

## 15. Forbidden list

Top forbidden patterns:
- Native `window.confirm`, `window.prompt`, `alert`.
- Raw `#2D5BFF` in active app UI.
- Brand action classes based on raw `bg-blue-*`, `text-blue-*`, `border-blue-*`, `ring-blue-*`.
- New raw `cm-overlay` wrappers outside `ModalShell`.
- Direct navigation from entity cards to edit pages when QuickView exists.
- Eager imports of heavy `/app/*` or `/tg/*` pages in the router shell.
- Removing `manualChunks` without an explicit performance block.
- Adding selectors to `frontend/src/index.css`.
- Broad "while-I’m-here" refactors.
- Runtime backend/API/Prisma/auth/security changes during docs/test guard blocks.

---

## 16. Known open frontend findings

Do not fix these inside architecture guard blocks:

- `PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1`
- `TASKS-MOBILE-CHECKBOX-FIX-1`
- `TELEGRAM-MINIAPP-UI-FIX-1`
- `TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1`
- `CLIENT-CREATE-MODAL-1`
- `TASK-CREATE-MODAL-1`
- `DASHBOARD-ACTION-OVERLAP-FIX-1`
- `AI-ICON-CONSISTENCY-1`
- `PROPERTY-QUICKVIEW-PHOTO-VIEWER-1`
- `PROPERTY-PHOTO-STORAGE-BACKEND-1`
- `REAL-DEVICE-QA-1` remains open until tested on physical devices.
- `BROWSER-UI-SMOKE-1` remains partial until owner completes the browser checklist.

---

## 17. Source-scan guard tests

`backend/test/frontend-architecture-guard.contract.test.ts` protects static frontend invariants without DB, network, or browser:

- no native dialogs in `frontend/src` product code;
- `ModalShell` and `ConfirmDialog` primitives exist and are exported;
- five QuickView components exist and main surfaces reference them;
- hardcoded brand blue and raw blue Tailwind brand actions do not return outside documented allowlist;
- `lazyRoute` / `React.lazy` route split remains in router;
- key `/app/*` and `/tg/*` routes stay lazy-loaded;
- Vite `manualChunks` still contains PERF-2 vendor split;
- representative CSS namespaces exist;
- this document keeps references to modal-first, ConfirmDialog, token-based colors, lazy routes, and no while-I’m-here.

What it does not protect:
- pixel-perfect visual quality;
- actual browser rendering;
- physical mobile/Telegram WebView behavior;
- API behavior or DB ownership.

Those remain covered by builds, backend contract tests, `BROWSER-UI-SMOKE-1`, and `REAL-DEVICE-QA-1`.

---

## 18. Handoff for future agents

Before touching frontend, read this doc + `ai-workspace/reports/block-2-visual-structure-summary.md` + `ai-workspace/qa/browser-ui-smoke-1-report.md`.

Then run `git status --short`, confirm branch `dev`, inspect the exact feature files, and state what you will not touch. If the task is a guard/docs/test block, keep it docs/test-only and do not fix unrelated UI findings.

---

## Приложение A. Сохранённые reference notes из ARCH-REFACTOR-1

Эти notes сохраняют ценные правила предыдущей версии документа. Они не заменяют guard rules выше; они объясняют, почему текущая структура выглядит именно так.

### App shell и primitives status

- `DashboardLayout` владеет authenticated shell: `.app-ambient-canvas`, desktop floating pill nav, mobile sticky header, BottomNav, MobileMoreSheet, AppFooter, Spotlight, FAB, Founder Lab gate.
- `components/comisio/` остаётся плоским каталогом, пока количество primitives комфортное. Не создавать подкаталоги только ради "архитектурности".
- `components/ui/` остаётся legacy small-controls зоной (`Button`, `Input`, `Select`, `Skeleton`). Переносить только в отдельном scoped cleanup.
- `DashboardPage` сохраняет bespoke command-center rhythm (`dash-*`), а не обязан механически стать копией `dk-*` pages.
- Shared primitives после ARCH-REFACTOR-1A/1E: `PageHead`, `GlassControlCluster`, `KpiStrip`, `KpiCube`, `InsightBanner`, `FilterTabs`, `ViewSwitch`, `StatusBadge`, `NoticeBanner`, `EmptyInline`, `LiquidCard`, `LiquidRow`, `Pagination`, `CopyableToken`, `FormField`, `Toggle`.

### Feature folder rules

Recommended shape:

```text
features/<feature>/
  pages/
  components/
  constants.ts
  utils.ts
  types.ts
```

Rules:
- Page files compose and orchestrate. They should not own large reusable inline components.
- Feature components live in `features/<feature>/components/`.
- Feature status maps and labels live in `constants.ts`.
- Feature-only helpers live in `utils.ts`.
- Shared formatting lives in `src/utils/`.
- A page over 500 lines with mixed concerns is a split candidate, but split only in a refactor block.

### CSS architecture reference

`frontend/src/index.css` is an import hub only. Do not add rules there.

| File | Owns |
|---|---|
| `styles/tokens.css` | Google Fonts, Tailwind directives, `:root`, `[data-theme="dark"]`, Comisio tokens, legacy Telegram tokens |
| `styles/base.css` | body, scrollbar, Tailwind dark-mode coercion, theme switcher, user dropdown, Founder Lab hooks |
| `styles/utilities.css` | numeric classes, motion tokens, reduced-motion, tappable utilities |
| `styles/primitives.css` | `.kpi-card`, `.comisio-card`, skeleton foundation |
| `styles/layout.css` | app shell, nav, mobile header, bottom nav, footer, `.app-ambient-canvas`, `.mms-*` |
| `styles/modals.css` | `.dm-*`, `.ss-*`, `.dv-*`, `.cm-*` modal layer |
| `features/<feature>/<feature>.css` | feature-specific page/card/list/modal-inner rules |

Current intentional deviations:
- Shared `.dk-*` page primitives still live in `features/deals/deals.css`.
- Shared `.cl-notice*` / `.cl-pagination` / `.cl-page-btn` still live in `features/clients/clients.css`.
- These are cascade-preserving deviations; do not relocate casually.

### Modal architecture and z-index

`ModalShell` owns portal, ARIA, topmost-only ESC/backdrop behavior, refcounted body scroll lock, and mobile bottom-sheet behavior. Fix modal shell issues centrally, not with local modal patches.

| Layer | z-index |
|---|---|
| Page content | 1 |
| Header / nav | 30 |
| BottomNav / FAB | 40 |
| Dropdowns / popovers | 80 |
| MobileMoreSheet | 120 |
| Modal overlay | 200 |
| Nested modal | 240 |
| Spotlight | 400 |
| Toast | 9999 |

No random `z-[999]` values. If a new layer is required, document it first.

### Utilities, constants, and API hygiene

- Do not redefine `formatMoney`, `fmtKpi`, `dateTimeRu`, `initials`, or `parseNumberInput` locally when a shared helper exists.
- Feature-specific maps such as statuses, priorities, stages, property category labels, and tones belong in feature `constants.ts`.
- Do not remove privacy filters for technical emails like `@rieltcrm.local` / `@comisio.local`.
- When adding an entity field, follow the 9-layer checklist: frontend type, form payload, backend Zod schema, API client, controller/service, Prisma column, mapper, frontend render/filter, tests.
- Zod silently strips unknown fields. If browser payload has a field but DB does not save it, inspect validation before assuming Prisma is wrong.
- Prisma rules remain: no `migrate reset`, no prod/staging `db push`, additive-only schema changes, and no schema work in frontend guard blocks.

### Deferred frontend architecture work

- Dashboard inner-component extraction waits for a focused Dashboard 2.0 pass.
- Legacy edit/new page deep cleanup should stay in page-specific polish blocks.
- Modal focus trap / return-focus-on-close is deferred.
- Broad `ActionSheet` adoption is deferred.
- Landing redesign and Telegram Mini App theme cleanup remain separate product blocks.
- New AI product actions need their own foundation block; decorative insight banners must not call an LLM.
- SEO/referral growth work should use reusable templates and must keep `/app/*` and `/admin/*` `noindex`.

---

## Связанные документы

- [AGENTS.md](../../AGENTS.md)
- [comisio-developer-handbook.md](comisio-developer-handbook.md)
- [comisio-qa-testing-contracts.md](comisio-qa-testing-contracts.md)
- [block-2-visual-structure-summary.md](../reports/block-2-visual-structure-summary.md)
- [browser-ui-smoke-1-report.md](../qa/browser-ui-smoke-1-report.md)
- [current-status.md](../current-status.md)
