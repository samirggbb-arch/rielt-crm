# Comisio Frontend Architecture

**Дата:** 2026-06-01
**Статус:** v1 — после ARCH-REFACTOR-1A. Живой документ; обновляется при завершении каждого refactor блока.
**Аудитория:** Claude Code, Codex, любой будущий разработчик.

---

## 1. Purpose

Этот документ описывает frontend архитектуру Comisio:

- как строить страницы
- где должны жить компоненты
- как использовать shared primitives
- как строить модалки
- как развивать CSS / токены
- как агенты должны работать безопасно

**Это не один-в-один описание текущей физической структуры.** Часть правил — целевая архитектура, к которой движется проект через ARCH-REFACTOR блоки. Где currently ≠ target, это явно помечается.

Когда AGENTS.md и этот документ противоречат, AGENTS.md — короткие операционные правила, этот файл — полная картина. Любой агент должен прочитать оба до старта рефактор-задачи.

---

## 2. Current architecture snapshot

**Stack**
- React 18 + TypeScript
- Vite
- React Router, Zustand, React Hook Form, Zod
- Tailwind CSS v4 (CSS-first; нет `tailwind.config.js`)
- CSS custom properties как design tokens (`--c-*`)
- Recharts, Axios

**Application shell**
- Authenticated app под `/app/*`
- `DashboardLayout` владеет `.app-ambient-canvas` (фон), floating pill nav на десктопе, mobile sticky header + BottomNav + MobileMoreSheet + AppFooter
- Spotlight (`⌘K`) + FloatingActionButton (mobile) + Founder Lab (gated)

**Comisio 2.0 visual system**
- Founder-approved purple/indigo ambient gradient на `.app-ambient-canvas`
- Liquid glass surfaces (token-driven)
- Status semantics через `*-soft` tokens (rose / amber / green / accent / cyan)
- Modal-first workflows для daily quick actions

**Shared primitives** (`frontend/src/components/comisio/`)
- `PageHead` — crumbs + h1 + subtitle + actions slot
- `GlassControlCluster` — `.dk-ctrl-row` glass cluster
- `KpiStrip` + `KpiCube` — 4-up KPI / status cubes
- `InsightBanner` — AI / system insight banner (default label `AI ·`, может быть переопределён, напр. `Подсказка`)
- `FilterTabs<V extends string>` — pill (`.cl-status-*`) и type (`.dk-type-*`) варианты
- `ViewSwitch<V extends string>` — `.dk-view-switch`
- barrel: `frontend/src/components/comisio/index.ts`

**Pages migrated на primitives** (ARCH-REFACTOR-1A complete)
- `/app/clients`, `/app/tasks`, `/app/properties`, `/app/integrations`, `/app/calendar`, `/app/settings`, `/app/deals`

Dashboard остаётся на своём bespoke `dash-kpi-card` / `ai-command-strip` — намеренно (разный визуальный ритм, command strip page-specific).

**Quality fixes уже применены**
- QUALITY-FIX-1A: бренд / accent / mobile header glass (Comisio 2.0 brand унифицирован в видимом shell, кроме landing/auth deep redesign)
- QUALITY-FIX-1B: typography utilities, motion tokens, Skeleton foundation, AI banner copy cleanup, console-log gating
- QUALITY-FIX-1C: cm-* modal visual layer (overlay/shell/inputs/badges)

---

## 3. Target frontend folder structure

```
frontend/src/
  index.css              ← import hub ONLY (50 lines, @import chain)
  styles/                ← system-level CSS (1F ✅)
    tokens.css           ← fonts + @tailwind + :root + theme vars
    base.css             ← body, scrollbar, dark coercion, theme switcher, founder lab
    utilities.css        ← .num, .mono-*, motion tokens, reduced-motion
    primitives.css       ← .kpi-card theme, .comisio-card, .skeleton*
    layout.css           ← nav, header, footer, mobile, .app-ambient-canvas, .mms-*
    modals.css           ← .dm-* inner + .ss-* + .dv-* + entire .cm-* layer
  components/
    comisio/
      modal/             ← ModalShell, ConfirmDialog, ActionSheet (1B ✅)
      PageHead.tsx, GlassControlCluster.tsx, KpiStrip.tsx, InsightBanner.tsx,
        FilterTabs.tsx, ViewSwitch.tsx                            ← 1A ✅
      StatusBadge.tsx, NoticeBanner.tsx, EmptyInline.tsx,
        LiquidCard.tsx, LiquidRow.tsx, Pagination.tsx,
        CopyableToken.tsx, FormField.tsx, Toggle.tsx              ← 1E ✅
      index.ts
    ui/                  ← legacy primitives (Button, Input, Select, Skeleton) — migrate over time
    layout/              ← DashboardLayout, AppFooter, BottomNav, FAB,
                          NavGroup.tsx (1F.3D), MobileMoreSheet.tsx (1F.3D)
  features/
    dashboard/           ← dashboard.css + DashboardPage
    deals/               ← deals.css + components/CreateDealModal.tsx (1F.3A),
                          DealQuickView.tsx, ScheduleShowingModal.tsx, CreateTaskModal.tsx,
                          ShowingQuickView.tsx, DealForm.tsx; constants.ts (with SALES_COLUMNS/RENT_COLUMNS/statusFromStage)
    clients/             ← clients.css + components/ClientQuickView.tsx; constants.ts; pages/
    tasks/               ← tasks.css + components/{TaskQuickView,CreateTaskPanel (1F.3C)}.tsx; constants.ts
    properties/          ← properties.css + components/{PhotoUpload,CreatePropertyModal (1F.3B),PropertyCard (1F.3B)}.tsx;
                          constants.ts (CATEGORY_CONFIG); helpers.ts
    calendar/            ← calendar.css
    integrations/        ← integrations.css
    settings/            ← settings.css
    auth/                ← auth.css
    ai/                  ← future: AI primitives + ai action API client
  utils/                 ← money, numbers, text, date, formatContact (1C ✅)
```

**Current vs target (status as of 1F ✅)**
- `components/comisio/` flat structure (one level) — kept because all primitives fit. The `page/`/`data/`/`feedback/`/`controls/` subfolders from the original target are deferred until the directory truly outgrows flat (currently ~15 files, comfortable).
- `components/ui/` still holds legacy `Button` / `Input` / `Select` / `Skeleton` — kept; migration to `comisio/controls/` deferred.
- `features/ai/` not yet created — pending AI foundation block.
- `styles/` ✅ created and populated in 1F.2. `index.css` is now a 50-line import hub.

**Принцип:** не двигать файлы преждевременно. Структура меняется когда количество компонентов в категории достигает 4-5+.

---

## 4. Feature folder rules

Стандартная структура для каждой feature:

```
features/<feature>/
  pages/                ← page-level components only
  components/           ← feature-specific cards, rows, modals, forms
  constants.ts          ← STATUS_LABELS, STAGE_LABELS, тоновые карты
  utils.ts              ← feature-specific helpers (stuckDays, previewNotes, ...)
  types.ts              ← feature-specific types если не глобальные
  api.ts                ← only if feature has its own wrapper (обычно использует @/api/*)
```

**Правила**
- Pages должны composить feature components и shared primitives. Pages не содержат больших inline компонентов.
- Большие компоненты не остаются embedded внутри page файлов (>200 строк inline = warning sign).
- Feature-specific cards / rows / modals живут в `components/`. Пример: `features/deals/components/DealCard.tsx`, `DealQuickView.tsx`, `CreateDealModal.tsx`.
- Status labels / status colors / stage maps живут в `constants.ts`. Не дублировать в каждом QuickView.
- Feature-specific format helpers (`previewNotes`, `stuckDays`) живут в `utils.ts`.
- Generic formatting (`formatMoney`, `dateTimeRu`, `formatPhone`) живёт в `src/utils/`.
- Один файл с >500 строк mixed concerns — кандидат на split.

**Текущие исключения, которые надо чинить в 1E/1F:**
- `CreateDealModal` экспортируется из `pages/DealsKanbanPage.tsx` — должен переехать в `components/CreateDealModal.tsx` (BL-085 frontend audit).
- `DealCard`, `PropertyCard`, `CreatePropertyModal` живут inline в page файлах.
- Status maps дублируются в `DealQuickView`, `ClientQuickView`, `TaskQuickView`, `ShowingQuickView`, page файлах — должны переехать в `features/<feature>/constants.ts`.

---

## 5. Shared Comisio primitives rules

**Когда использовать**

| Primitive | Use it for |
|---|---|
| `PageHead` | каждая `/app/*` page — crumbs + h1 + actions |
| `GlassControlCluster` | search + icon buttons + primary action на page-head |
| `KpiStrip` + `KpiCube` | 4-up KPI/status row под page-head |
| `InsightBanner` | AI / system insight под KPI strip (label override для не-AI текстов) |
| `FilterTabs<V>` | status/category/type табы; `variant: 'pill' \| 'type'` |
| `ViewSwitch<V>` | grid/list/kanban segmented switch |
| `LiquidCard` (1E) | будущий унифицированный glass card (cl-card / tk-row / pr-card / in-card) |
| `LiquidRow` (1E) | будущий унифицированный row внутри списка |
| `StatusBadge` (1E) | замена inline `cm-tone-*` пиллов везде |
| `NoticeBanner` (1E) | замена inline `cl-notice` блоков |
| `EmptyInline` (1E) | замена inline `tk-inline-empty` / `pr-inline-empty` / `cal-inline-empty` / `st-inline-empty` |
| `Skeleton` (есть, 1E nominal) | стандартный loading state |
| `ModalShell` (1B) | shared overlay + ESC + backdrop + z-index + mobile sheet |

**Правила**
- Новые `/app/*` страницы **обязаны** использовать `PageHead`. Никакого copy-paste `<div className="dk-page-head">` markup.
- Новые KPI / status блоки — `KpiStrip` + `KpiCube`. Не верстать руками с `dk-kpi-card`.
- Новые AI / system banners — `InsightBanner`. Не дублировать `dk-ai-banner` markup.
- Новые фильтры / табы — `FilterTabs` если значения union string'ов. Если кастомные badge'и — обсуждать перед extension.
- Новые grid/list/kanban toggle — `ViewSwitch`.
- Если новая страница нуждается в чём-то, чего нет в primitives — сначала задать вопрос: это новая категория для всех страниц или feature-specific? Если для всех — расширяем primitive в 1E. Если feature-specific — feature `components/`.

**Anti-patterns**
- `<div className="dk-page-head"><div className="dk-page-crumbs">…</div>` в новой странице — **нет**.
- `<div className="dk-kpi-card">` × 4 inline — **нет**.
- Свой forked KpiCube с дополнительным prop'ом ради одного use case — **нет**. Лучше пропсом расширить общий.
- Custom CSS class только потому что хочется отличаться — **нет**.

---

## 6. Visual system rules

- **Ambient canvas:** `.app-ambient-canvas` (purple/indigo gradient) — единственный фон authenticated shell. Founder-approved (VISUAL-STANDARD-1).
- **No flat backgrounds:** не вводить `bg-white` / `bg-black` / `bg-slate-50` для страниц. Page root — transparent.
- **Tokens only:** использовать `--c-bg`, `--c-surface`, `--c-glass`, `--c-glass-2`, `--c-glass-hi`, `--c-line`, `--c-line-2`, `--c-line-strong`, `--c-accent`, `--c-accent-soft`, `--c-accent-glow`, `--c-ink`, `--c-ink-2`, `--c-muted`, `--c-muted-2`, `--c-rose`, `--c-rose-soft`, `--c-amber`, `--c-amber-soft`, `--c-green`, `--c-green-soft`, `--c-cyan`, `--c-cyan-soft`, `--c-violet`.
- **Legacy accent `#2D5BFF` запрещён** в новом коде. Использовать `var(--c-accent)` (`#5B5DD8` / `#7C7CFF`). Audit Section 1A.4 нашёл 82 оставшихся usage'а в legacy sidebar / landing / auth — чистится в 1D.
- **Tailwind tonal blocks (`bg-amber-100 text-amber-700` и т.п.) запрещены** в новых Comisio surfaces. Использовать `cm-tone-*` классы или `StatusBadge` (1E).
- **Liquid glass first:** prefer liquid cards/lists/rows. Native `<table>` — только когда действительно tabular с sortable columns; даже тогда — glass tokens.
- **Long parsed text clamping:** длинный AI/Telegram-parsed текст (notes, descriptions, addresses, lead text) **обязан** быть clamp'нут в list/card previews (`-webkit-line-clamp` 1-2). Полный raw text — только в QuickView / detail surfaces.
- **Status colors:** overdue/cancelled → `--c-rose-soft`; warning/amber → `--c-amber-soft`; done/success → `--c-green-soft`; active/primary → `--c-accent` / `--c-accent-soft`. **Никогда** full saturated red block для overdue.
- **Dark mode parity:** каждый новый glass surface определяет `[data-theme="dark"] .your-class { background: var(--c-glass-2); ... }`. Light-only ship'ить нельзя.
- **`AI ·` label:** для system insight banners — preferred style. Personifying verbs ("AI-ассистент обнаружил…") избегать когда данные — derived counts, не LLM inference.

---

## 6.5. CSS architecture (after 1F)

`frontend/src/index.css` is a **thin import hub**. All CSS rules live in dedicated files. Splitting was done in 1F.2; dead-CSS cleanup + App.css removal + token swap in 1F.4.

**File map**

| File | Owns | Examples |
|---|---|---|
| `styles/tokens.css` | Google Fonts `@import`, `@tailwind` directives, `:root` + `[data-theme="dark"]` token defs | `--c-*`, `--bg-*` (Telegram legacy), `--text-*` (Telegram legacy), `--motion-*`, `--ease-*` |
| `styles/base.css` | body/scrollbar, dark-mode Tailwind coercion, theme switcher, user dropdown, calendar legend, Founder Lab `[data-founder-lab]` rules | `body`, `[data-theme="dark"] .bg-white`, `.theme-switcher-compact`, `.user-dropdown` |
| `styles/utilities.css` | tabular-nums + mono typography utilities, motion tokens, universal press/lift transitions, reduced-motion, mobile tappable min-heights | `.num`, `.mono-num`, `.mono-label`, `.cl-card:active`/lift, `@media (prefers-reduced-motion)` |
| `styles/primitives.css` | shared visual primitives | `.kpi-card` theme-aware, `.comisio-card*`, `.skeleton*` |
| `styles/layout.css` | app shell chrome | `.desktop-nav-pill`, `.nav-*`, `.mobile-app-header`, `.bottom-nav*`, `.mms-*`, `.spotlight-*`, `.app-footer*`, `.app-ambient-canvas` |
| `styles/modals.css` | modal layer (in this order: `.dm-*` inner → `.ss-*` → `.dv-*` → `.cm-*`) | `.dm-section`, `.dm-input`, `.dm-grid`, `.dm-field`, `.dm-btn`, `.dm-footer-right`, `.dm-error`, `.dm-stage-pill`, `.dm-rent-box`, `.ss-*`, `.dv-meta*`, `.dv-info*`, `.dv-task*`, `.dv-showing*`, `.dv-notes-text`, `.dv-open-btn`, `.cm-overlay`, `.cm-shell*`, `.cm-action`, `.cm-tone-*` |
| `features/<feature>/<feature>.css` | feature-scoped rules | `.dk-*` (deals.css), `.cl-*` + `.cqv-*` (clients.css), `.tk-*` (tasks.css), `.pr-*` (properties.css), `.cal-*` (calendar.css), `.st-*` (settings.css), `.in-*` (integrations.css), `.dash-*`/`.ai-*`/`.dlr-*`/`.nlc-*`/`.rdc-*` (dashboard.css) |
| `features/auth/auth.css` | `.auth-*` legacy auth shell | |

**Import order** (in `index.css`):

```css
@import './styles/tokens.css';      /* fonts + @tailwind + roots — must be first */
@import './styles/base.css';        /* dark coercion targets @tailwind utilities */
@import './styles/utilities.css';
@import './styles/primitives.css';
@import './styles/layout.css';
@import './styles/modals.css';
@import './features/auth/auth.css';
@import './features/dashboard/dashboard.css';
@import './features/deals/deals.css';        /* carries shared dk-* used by other pages */
@import './features/clients/clients.css';    /* carries shared cl-notice* / cl-pagination / cl-page-btn */
@import './features/tasks/tasks.css';
@import './features/integrations/integrations.css';
@import './features/properties/properties.css';
@import './features/calendar/calendar.css';
@import './features/settings/settings.css';
```

**Rules**

1. **Do NOT add rules to `index.css`.** It is an `@import` hub only.
2. **Style destination**:
   - global / utility / primitive / app-shell rule → appropriate `styles/*.css` file.
   - feature-scoped rule → `features/<feature>/<feature>.css`.
   - modal rule → `styles/modals.css` (and only `.dm-*` inner + `.ss-*` + `.dv-*` + `.cm-*` are accepted there; outer-shell selectors are dead).
3. **Dead-CSS deletion policy**: never delete a selector without a source scan: `grep -rln '\.classname' frontend/src --include="*.tsx" --include="*.ts"`. If zero TSX hits, also check selector chains in other CSS (`grep -rn '\.classname' frontend/src --include="*.css"`).
4. **Class rename policy**: do not rename a CSS class without updating every TSX callsite in the same commit. Use `replace_all` only when the search string is precise.
5. **Cross-feature shared classes deviation** (1F.2 documented): shared `.dk-*` primitives subset (`dk-page-head`, `dk-kpi-*`, `dk-ai-banner`, `dk-view-switch`) live in `features/deals/deals.css` (not `styles/primitives.css`) because extracting would fragment cascade into 6+ disconnected pieces. Same for shared `.cl-notice*` / `.cl-pagination` / `.cl-page-btn` in `features/clients/clients.css`. **Cascade works correctly** because feature CSS loads in the global chain. Future maintainers may relocate this subset only with careful selector-by-selector cascade verification.
6. **Telegram legacy tokens** (`--bg-primary/secondary`, `--text-primary/secondary/tertiary`, `--accent`) live in `tokens.css` and **must not be removed** — Telegram Mini App pages still consume them via `tg.themeParams`.
7. **Mobile bottom-sheet** behavior is owned by the `.cm-overlay` media query in `modals.css`. New modals get it for free via `<ModalShell>`. Do NOT hand-roll mobile-sheet CSS.
8. **`.dm-*` outer-shell classes are dead** (1F.4 removed `.deal-modal`, `.dm-header`, `.dm-hicon`, `.dm-htitle`, `.dm-hsub`, `.dm-hclose`, `.dm-body`, outer `.dm-footer`, `.dv-modal`). Do not re-introduce them. Inner `.dm-section` / `.dm-input` / `.dm-grid` / `.dm-field` / `.dm-btn` / `.dm-footer-right` / `.dm-error` / `.dm-stage-pill` / `.dm-rent-box` are active and styled inside ModalShell body.

---

## 7. Typography rules

**Families**
- **Inter** (`body { font-family: 'Inter' }`) — main UI text.
- **Manrope** (`.font-display`) — display / wordmark / hero title only. Не для body.
- **JetBrains Mono** (`.font-mono-ui`, `.mono-num`, `.mono-label`) — numeric values, dates, phone numbers, prices, slash commands, code, tokens.

**Numeric utilities (QUALITY-FIX-1B)**
- `.num` / `.numeric` — `font-variant-numeric: tabular-nums` для любого numeric run
- `.mono-num` — JetBrains Mono + tabular
- `.mono-label` — 10.5px uppercase mono micro-label (matches `--c-muted-2`)
- Selector-based application к `.dk-kpi-val/unit`, `.dash-kpi-value/unit`, `.pr-price`, `.pr-row-price`, `.pr-ppm`, `.cal-time-label`, `.cal-event-time`, `.cal-tevent-time`, `.tk-foot-date`, `.cl-card-date`, `.cl-count`, `.dk-tab-cnt`, `.st-usage-val`, `.st-key-meta`

**Body baseline**
- `font-feature-settings: "ss01", "cv11"; font-optical-sizing: auto` на `body`

**Hierarchy**
- h1 page title — `.dk-page-h1` (26px, -0.04em letter-spacing, через `PageHead`)
- h2 section title — `.cm-shell-title` (15px, -0.01em) в модалках, `.st-section-title` (20px, -0.02em) в settings
- Mono micro-labels (10-11px) — `dk-kpi-label`, `dk-page-crumbs`, `cm-section-title`, `in-section-title`, `tk-group-label`, `st-group-label`
- Inline labels в формах — `.cm-label` (11.5px font-weight 700)

**Правила**
- **Tabular для всех чисел** где они выровнены в столбец (KPI, price, date).
- **Не создавать новые text scales** без обоснования. 26px / 20px / 15px / 13.5px / 12.5px / 11.5px / 10.5px — текущий набор.
- **`text-slate-*`, `text-gray-*` Tailwind utility classes** избегать в новых Comisio surfaces — использовать `--c-muted` / `--c-muted-2` / `--c-ink-2`.
- **Letter-spacing:** -0.02em стандарт для h1; -0.04em зарезервирован для wordmark `comisio`.

---

## 8. Motion rules

**Tokens (QUALITY-FIX-1B `:root`)**
```
--motion-fast:  120ms   /* color/background hover, micro state */
--motion-base:  180ms   /* borders, simple state */
--motion-lift:  220ms   /* card hover lift + soft spring */
--motion-enter: 260ms   /* modal/sheet/spotlight entrance */
--ease-out:     cubic-bezier(0.22, 0.61, 0.36, 1)
--ease-spring:  cubic-bezier(0.34, 1.4, 0.64, 1)
--ease-enter:   cubic-bezier(0.32, 0.72, 0, 1)
```

**Применение**
- **Press feedback:** `transform: scale(0.97)` на `:active` для `.dk-primary-btn`, `.st-btn.primary`, `.st-btn.danger`, `.in-btn.primary/.success/.danger`, `.cal-today-btn`, `.dk-icon-btn`, `.app-footer-top-btn`, `.cm-action`.
- **Card lift:** `.cl-card`, `.tk-row`, `.pr-card`, `.in-card`, `.dk-kpi-card`, `.dash-kpi-card` используют единый `border-color + box-shadow + transform` transition с `--motion-base/lift` и `--ease-spring`.
- **Modal enter:** `.cm-overlay` opacity fade `--motion-enter`; `.cm-shell` translate+scale spring; на mobile — bottom-sheet slide-up.
- **Skeleton shimmer:** `1.4s ease-in-out infinite` через `::after` gradient + translateX keyframes.
- **AI mark spin:** `dkSpin` 4s linear infinite на `.dk-ai-mark`.

**Правила**
- Buttons должны иметь press feedback (scale-down).
- Cards/KPIs могут lift'иться subtly. Не делать full 3D / strong shadow jump.
- Modals/sheets — enter motion.
- `@media (prefers-reduced-motion: reduce)` обязательно: убирать active-scale, card lift, modal animation, skeleton shimmer.
- **Никаких animation libraries** (framer-motion, motion-one, etc.) без explicit approval.

---

## 9. Modal architecture rules

**Current state (после QUALITY-FIX-1C)**
- CSS layer `cm-*` существует: `.cm-overlay`, `.cm-shell`, `.cm-shell-head/-body/-footer/-icon/-close/-title/-sub`, `.cm-input/textarea/select`, `.cm-action.primary/.danger/.ghost`, `.cm-info-card.is-ok/-warn/-danger/-info`, `.cm-tone-*` badges, mobile bottom-sheet rules
**Status (1B ✅ complete)**: все 10 целевых модалов на shared `<ModalShell>`. Inner content классы `.dm-section` / `.dm-input` / `.dm-grid` / `.dm-field` / `.dm-btn` / `.dm-footer-right` / `.dm-error` остаются в использовании внутри migrated modals (cleanup отложен до 1F CSS split).

**Current** (`components/comisio/modal/`)
```
components/comisio/modal/
  ModalShell.tsx        ← shared overlay + shell + header/body/footer slots + topmost stack
  ConfirmDialog.tsx     ← exported, adoption deferred (11 window.confirm callsites)
  ActionSheet.tsx       ← exported, broad adoption deferred
  index.ts
```

`ModalShell` стандартизирует (1B implemented):
- portal в `document.body` (`createPortal`)
- overlay markup (`role="dialog"`, `aria-modal="true"`, `aria-labelledby` from `title` or `aria-label` from `ariaLabel`)
- Escape close — **only topmost modal** через module-level `modalStack`
- backdrop click → onClose — also only topmost
- `stopPropagation` on shell (clicks внутри не закрывают)
- refcounted body scroll lock — snapshot prior overflow на первом open, restore на последнем close
- z-index 200 (base) / 240 (`nested` prop) per Section 10
- mobile bottom-sheet behavior через media-query в `index.css` (`max-height: 92vh`, safe-area-inset-bottom padding)
- visual layer через `.cm-overlay` / `.cm-shell` / `.cm-shell-head` / `.cm-shell-body` / `.cm-shell-footer` / `.cm-shell-icon` / `.cm-shell-title` / `.cm-shell-sub` / `.cm-shell-close`
- `onCloseRef` для защиты от stale-closure

**Deferred (explicitly)**
- focus trap (Tab cycling внутри modal)
- return-focus-on-close к trigger element
- `inert` / `aria-hidden` на background siblings
- broad `window.confirm()` → `ConfirmDialog` migration
- broad `ActionSheet` adoption

**Migration order (✅ all complete 2026-06-01)**
1. ✅ `GoogleSyncModal` (1B canary)
2. ✅ `CreateEventModal` (1B canary)
3. ✅ `ScheduleShowingModal` (1B.2)
4. ✅ `CreateTaskModal` (1B.2)
5. ✅ `ShowingQuickView` (1B.3)
6. ✅ `TaskQuickView` (1B.3)
7. ✅ `ClientQuickView` (1B.4)
8. ✅ `DealQuickView` (1B.5 — drove systemic stack fix)
9. ✅ `CreateDealModal` (1B.6 ModalShell migration; extracted into `features/deals/components/CreateDealModal.tsx` in 1F.3A)
10. ✅ `CreatePropertyModal` (1B.6 ModalShell migration; extracted into `features/properties/components/CreatePropertyModal.tsx` in 1F.3B)
11. ✅ `CreateTaskPanel` (1F.3C — last raw `cm-overlay` wrapper migrated to ModalShell; extracted into `features/tasks/components/CreateTaskPanel.tsx`)

**Правила для новых модалов и cleanup blocks**
- Use `ModalShell` для любого нового modal. **Не добавлять локальные ESC/backdrop/scroll-lock workaround'ы** — module-level `modalStack` уже решает topmost behavior. Если поведение неправильное, починить `ModalShell.tsx` системно.
- Preserve handlers и API payloads побайтово при дальнейшем cleanup.
- Preserve sensitive token behavior (Telegram token reveal, API key one-time display) когда соответствующие модалы будут мигрированы.
- `TasksPage.CreateTaskPanel` обёрнут в raw `<div className="cm-overlay">` — не входил в 10-modal scope; мигрировать в отдельном блоке или в 1F.

---

## 10. Z-index ladder

| Layer | z-index | Notes |
|---|---|---|
| Ambient background blobs | 0 | `.app-ambient-canvas` radial gradients |
| Page content | 1 | default flow |
| Header / nav (`desktop-nav-pill`, mobile sticky header) | 30 | fixed top |
| BottomNav / FAB | 40 | fixed bottom-right/center |
| Dropdowns / popovers (`user-dropdown`) | 80 | absolute over nav |
| MobileMoreSheet | 120 | slide-up sheet |
| Modal overlay | 200 | `cm-overlay` / `deal-modal-overlay` |
| Nested modal overlay | 240 | modal opened from within another modal |
| Spotlight | 400 | ⌘K command palette — above all modals |
| Toast | 9999 | `ToastContainer` — above everything, screen-readable |

**Правила**
- **Не добавлять random `z-[999]` values.** Если новый layer нужен — обновить эту таблицу первой.
- Spotlight остаётся выше modal stack (user может вызвать ⌘K из открытого модала).
- Toast выше всего (errors must be visible).
- Nested modal idempotent (✅ 1B): `ModalShell` поддерживает stack через module-level `modalStack`. Visual z-index 200 / 240 (через `nested` prop); ESC и backdrop отрабатывают только для topmost instance.

**Discrepancies остаются (cleanup в 1F/1E)**:
- `BottomNav` использует `z-100` (Tailwind = z-index: 100) — больше чем nav (30). Должно быть 40.
- `user-dropdown` использует inline `z-index: 100` — должно быть 80.
- `MobileMoreSheet` backdrop `z-index: 299` — должно быть 120.
- Admin drawer `z-[51]` / `z-[52]` — мигрировать на 200/240 в 1D-1E.

---

## 11. Utils and constants rules

**Target structure** (создаётся в 1C; сейчас только `date.ts` + `formatContact.ts` существуют)

```
frontend/src/utils/
  date.ts          ← dateTimeRu, formatRelativeDate, isToday, isOverdue, localYMD (есть), toUTC (есть)
  money.ts         ← formatMoney, formatCompactMoney, fmtKpi, formatPricePerMeter
  text.ts          ← normalizeWhitespace, clampText, previewText, initials
  contact.ts       ← formatPhone, formatEmail, isTechnicalEmail, hideTgPhone, getTelegramId (есть как formatContact.ts)
  numbers.ts       ← safePercent, safeAverage, parseNumberInput
  status.ts        ← cross-feature status tokens если такие появятся
  ai.ts            ← AI source/action labels + Coins formatting (future)
```

**Что куда переехать (текущие inline дубли)**
- `formatMoney` определён в 3+ местах (DealQuickView, ClientQuickView, page files) — `utils/money.ts`
- `fmtKpi` (5+ копий) — `utils/money.ts`
- `formatDate` / `dateTimeRu` (несколько копий с лёгкими вариациями) — `utils/date.ts`
- `initials` (минимум 4 копии в Settings/Clients/Dashboard) — `utils/text.ts`
- `parseNumberInput` (Deals + Properties) — `utils/numbers.ts`
- `previewNotes` deals-specific — оставить в `features/deals/utils.ts`
- `stuckDays` deals-specific — `features/deals/utils.ts`

**Constants**
- Feature-specific status maps → `features/<feature>/constants.ts` (`STATUS_LABELS`, `STAGE_LABELS`, `STAGE_COLORS`, `PRIORITY_LABELS`, `TYPE_LABELS`)
- Сейчас они дублируются в 6-7 файлах (`DealQuickView`, `ClientQuickView`, `TaskQuickView`, `ShowingQuickView`, `DealsKanbanPage`, `ClientEditPage`, `TasksPage`). Дедуп в 1C.

**Правила**
- Не дублировать money / date / status formatting внутри pages.
- Не определять `formatMoney` локально если уже есть в `utils/`.
- Feature-specific status maps живут в feature `constants.ts`, не в QuickView.
- Shared helpers живут в `src/utils/`.
- **Не удалять** privacy filters `@rieltcrm.local` и `@comisio.local` в `formatContact.ts` и `SpotlightSearch.tsx` (см. AGENTS section).

---

## 12. API contract hygiene

**9-layer checklist** (из P0-1 lesson 2026-05-31: Zod silently stripped `clientId`)

При добавлении нового поля на entity:

1. **Frontend type/interface** включает поле (`types/<entity>.ts`)
2. **Form/payload** отправляет поле (`api/<entity>.ts` или RHF form values)
3. **Validation schema (Zod)** разрешает поле (backend `validators/`). **Zod silently strips unknown fields** — это причина бага P0-1.
4. **API client** передаёт поле (axios call shape)
5. **Controller** читает поле из `req.body`
6. **Prisma schema / DB column** существует если поле persisted (`backend/prisma/schema.prisma`)
7. **Mapper / serializer** возвращает поле (`mapTask()`, `mapDeal()` etc.)
8. **Frontend читает / рендерит / фильтрует** поле корректно
9. **Tests** покрывают full path (schema pass-through + mapper output + UI render)

**Правила**
- Не доверять payload alone. Symptom "field sent from UI, not saved in DB" — почти всегда Zod middleware, не DB.
- Add regression tests для missing-field bugs.
- Prisma changes должны быть additive / non-destructive unless explicitly approved.
- **Никогда не запускать `prisma migrate reset`** — уничтожает данные.
- **Никогда не использовать `db push`** в staging/prod — только `migrate deploy`.
- Только additive: новые поля nullable (`String?`, `Int?`) или с default.
- `--create-only` flow для preview SQL перед apply.

---

## 13. AI foundation architecture

**Current state**
- EU AI Gateway работает в production (HMAC + anti-replay)
- `parseLeadTextFromTelegram` + `parseIntakeMessage` — два spend paths, оба пишут в `AiUsageLedger`
- Comisio Coins ledger + admin AI Finance dashboard готовы
- Frontend AI surfaces сейчас: AI command strip на дашборде, AI banners на каждой странице (decorative, derived counts, не LLM inference)

**Target structure**
```
frontend/src/features/ai/
  components/
    AiSourceBadge.tsx       ← "✦ AI" chip на entities created via Telegram parse
    AiActionButton.tsx      ← кнопка с inline coins cost badge
    AiCostBadge.tsx         ← "−1 Coin" indicator
    AiPaywallModal.tsx      ← upsell когда Coins закончились
    AiResultPanel.tsx       ← surface for AI-generated text + accept/reject
  api.ts                    ← typed wrappers for /api/ai/actions/*
  constants.ts              ← AI action types, cost map
  utils.ts                  ← Coins formatting, action label resolution
```

**Backend / API target**
- `POST /api/ai/actions/next-step` — given deal/client, suggest next action
- `POST /api/ai/actions/follow-up` — draft message for client
- `POST /api/ai/actions/daily-focus` — daily summary for dashboard
- `POST /api/ai/actions/property-match` — match client ↔ property
- `POST /api/ai/actions/showing-summary` — summarize showing notes
- Все идут через EU gateway, charge Coins, write to ledger

**Правила**
- **AI должен быть real product value, не decorative banners.**
- `AI ·` label в `InsightBanner` — OK для system insights derived из data.
- **Не claim'ить LLM inference** ("AI-ассистент обнаружил…") когда данные — derived counts. QUALITY-FIX-1B убрал эту лексику.
- Любое AI action должно показывать cost в Comisio Coins когда платное.
- AI usage должна писать в ledger (`callStatus: 'success' | 'fallback' | 'error'`).
- AI pricing должна align'иться с admin AI finance dashboard.
- **PII redaction** перед EU gateway (AI-REDACTION-1) обязательна до high-volume production AI flow.
- AI Coin invariants (см. AGENTS Section AI parsing rules) **нельзя нарушать.**

---

## 14. Growth architecture

**Status:** planned после core stabilization (ARCH-REFACTOR-1B..1G + FLOW-QA-1).

**Order**
1. **SEO-BASE-1** — meta tags, sitemap.xml, robots.txt, OG-теги, structured data, Yandex Metrica, basic landing semantics
2. **SEO-LANDING-TEMPLATE-1** — reusable `<SeoLanding>` template (hero / features / pricing / faq slots), MDX или JSON-driven content
3. **SEO-PAGES-1** — first 10 landing страниц через template (сегменты × города)
4. **SEO-PAGES-2** — expand to 30 pages, internal linking, sitemap update
5. **REFERRAL-FOUNDATION-1** — Prisma `Referral` / `ReferralRedemption` model, code generation, source tracking, anti-self-referral
6. **REFERRAL-MVP-1** — UI "Пригласи друга" в Settings, `/r/:code` landing, Coins начисление, admin overview

**Правила**
- **`/app/*` и `/admin/*` должны быть `noindex`.** Не индексировать authenticated CRM.
- Public SEO pages должны использовать **reusable landing template**, не 30 отдельных компонентов.
- **Referral tracking должен быть запланирован до public growth push** — иначе атрибуция теряется.
- Не делать SEO pages до того, как `<SeoLanding>` template готов.
- Не делать landing redesign в рамках architecture refactor — отдельный pass перед public re-launch.

---

## 15. Agent execution protocol

**Это критичный раздел.** Каждый Claude Code / Codex task должен следовать этому протоколу.

### Before editing

1. **Run** `git status --short`
2. **Run** `git branch --show-current`
3. **Confirm branch is `dev`** unless user explicitly says otherwise. Никогда не работать на `main` без явного approval.
4. **Identify scope:** какие файлы / папки / features входят в задачу. Что вне scope.
5. **Inspect relevant files** перед редактированием. Read > Edit > Verify.
6. **Output short implementation plan** если задача сложная (3+ файлов, миграция, новый компонент). Plan не нужен для тривиальных правок.

### During editing

1. **Не трогать unrelated files.** "While I'm here" cleanup запрещён — это причина regression.
2. **Не делать "while I'm here" changes.** Сcope task — закон.
3. **Не модифицировать backend** в frontend-only tasks.
4. **Не модифицировать Prisma** без explicit permission.
5. **Не запускать destructive commands** (rm -rf, `prisma migrate reset`, force-push, etc.).
6. **Prefer existing primitives** перед созданием новых паттернов. Сначала проверить `components/comisio/`.
7. **Preserve business logic** unless task explicitly просит её менять.
8. **Avoid global search/replace** unless audited и зарепорчен в plan.
9. **Keep changes small и committable.** Один логический change → один commit.

### After editing

1. **Run required build/test command** (`npm run build --workspace frontend`).
2. **Output changed files** list.
3. **Summarize behavior preserved** (handlers, API calls, modals, sensitive flows).
4. **Summarize intentionally deferred items.**
5. **Provide git add commands.**
6. **Report build/test result** with stats (modules, CSS/JS size delta).
7. **Mention any risks** или manual QA needed.

### Anti-patterns

- "Я заодно пофиксил ..." — нет
- "Это мелочь, в plan не вписывал" — нет
- "Build clean ✓" без actual output — нет
- "Migrated all pages" в задаче про одну страницу — нет
- "Added new utility class because it felt right" — нет

---

## 16. Refactor roadmap

| Block | Status | Scope |
|---|---|---|
| **ARCH-REFACTOR-1A** Shared page primitives | ✅ complete | PageHead, GlassControlCluster, KpiStrip/KpiCube, InsightBanner, FilterTabs, ViewSwitch — Clients/Tasks/Properties/Integrations/Calendar/Settings/Deals migrated |
| **ARCH-REFACTOR-1B** ModalShell | ✅ complete | ModalShell with stack-aware topmost behavior; ConfirmDialog/ActionSheet exported (adoption deferred); z-index 200/240 ladder; all 10 target modals migrated. Focus trap deferred. |
| **ARCH-REFACTOR-1C** Utils/constants | ✅ complete | `utils/money/numbers/text/date.ts` + feature `constants.ts` for deals/clients/tasks/properties; deduplicated formatMoney/parseNumberInput/initials and status maps |
| **ARCH-REFACTOR-1D** Token unification | ✅ complete | App shell `#2D5BFF` user-facing usage removed (`DashboardLayout`, `Spinner`, `ErrorBoundary`, `LanguageSwitcher`, `AppSectionPage`, `PhotoUpload`, `Button` primary); CSS `.mms-avatar` literal swapped in 1F.4 |
| **ARCH-REFACTOR-1E** UI primitives | ✅ complete | StatusBadge + NoticeBanner shipped with canary migrations; EmptyInline/LiquidCard/LiquidRow/Pagination/CopyableToken/FormField/Toggle exported (broad adoption deferred per page) |
| **ARCH-REFACTOR-1F** CSS/page split | ✅ complete | `index.css` split into 6 `styles/*.css` + 9 `features/*/<feature>.css` (1F.2); extracted CreateDealModal/CreatePropertyModal/PropertyCard/CreateTaskPanel/NavGroup/MobileMoreSheet (1F.3); dead modal-shell CSS + App.css removed, last CSS `#2D5BFF` swapped (1F.4). Shared `dk-*`/`cl-*` primitives subset stays in feature CSS (deviation documented) |
| **ARCH-REFACTOR-1G** QA/testing contracts | 🔄 1G.1 ✅ done 2026-06-02 (QA runbook + invariants + API contract checklist + automation plan → see [comisio-qa-testing-contracts.md](comisio-qa-testing-contracts.md)); 1G.2–1G.7 staged | Manual QA runbook (12 flows), 9-layer API/Zod contract checklist, 16 frontend invariants, validation command matrix, staged automation roadmap |

**После refactor**
- **FLOW-QA-1** — end-to-end realtor workflow QA
- **MOBILE-PASS-1** — mobile polish на новых primitives
- **PROPERTY-QUICKVIEW-1** — последний modal-first quickview
- **AI foundation** (Section 13) — AiSourceBadge сначала (frontend-only), потом real AI actions
- **Growth foundation** (Section 14) — SEO + referral

---

## 17. What not to do yet

- **Не добавлять real new AI actions** до того, как ModalShell + utils contracts готовы. AI actions будут open'иться в modals — нужен shell.
- **Не строить SEO pages** до того, как `<SeoLanding>` template готов. Каждая landing — copy-paste = технический долг.
- **Не делать deep redesign landing / auth** в architecture refactor. Отдельная задача перед public re-launch.
- **Не сплитить CSS** до того, как primitives и ModalShell стабилизированы. CSS split во время primitive churn = merge hell.
- **Не переименовывать internal package names** (`bieltcrm-frontend` в `package.json`). Не stable identifier для users.
- **Не удалять `@rieltcrm.local` privacy filters** в `formatContact.ts` и `SpotlightSearch.tsx`. Это защита от утечек technical emails в UI.
- **Не трогать Telegram bot** unless task explicitly это запросила. Production gotchas (CRM_API_URL `/api` suffix, `CRM_APP_URL`, DNS ipv4first) — fragile.
- **Не делать new abstractions ради абстракций.** Извлекать primitive когда 3+ copies pattern, не на первом дубле.
- **Не вводить animation libraries**. Текущие `--motion-*` + CSS transitions достаточны.
- **Не делать `git push --force main`.** Никогда.

---

## Связанные документы

- [AGENTS.md](../../AGENTS.md) — короткие операционные правила для агентов
- [comisio-developer-handbook.md](comisio-developer-handbook.md) — практические recipes (how)
- [comisio-qa-testing-contracts.md](comisio-qa-testing-contracts.md) — QA runbook, API/Zod contract checklist, frontend invariants, future automation plan (1G.1 ✅)
- [ai-workspace/current-status.md](../current-status.md) — текущий статус продукта
- [ai-workspace/tasks-drafts/next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — ближайшие задачи
- [ai-workspace/tasks-drafts/backlog.md](../tasks-drafts/backlog.md) — все BL-задачи
- [ai-workspace/tasks-drafts/product-roadmap.md](../tasks-drafts/product-roadmap.md) — product roadmap
- [ai-workspace/history/completed-work.md](../history/completed-work.md) — completed work archive
