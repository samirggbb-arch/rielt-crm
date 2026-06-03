# MOBILE-FIX-1B — Real-device QA + code-deep follow-up

**Дата:** 2026-06-03
**Ветка:** `dev`
**Baseline commit:** `c3c6956 fix: add mobile calendar scroll hint`
**Тип блока:** QA / audit-only — **0 runtime изменений в этом блоке**

> Этот отчёт **частично закрывает** MOBILE-FIX-1B. Real-device session (iPhone/Android физический тест) **не выполнен** — выполнение требует доступа к реальным устройствам, которого у текущего исполнителя нет. Вместо этого проведён **глубокий code-deep review** трёх NOT TESTED областей MOBILE-PASS-1 (M7 ModalShell+keyboard, M8 PhotoUpload, M9 Spotlight) + Mini App scope, на основе чего сформирован конкретный backlog с file:line указаниями. После реального device-теста на iPhone/Android backlog можно использовать как стартовую гипотезу.

---

## 1. Резюме

| Область | Что сделано | Уверенность |
|---|---|---|
| Safety + baseline | ✅ backend 406/406, gateway 31/31, builds clean | High |
| Real iPhone test | ❌ **NOT TESTED — нет доступа к устройству** | — |
| Real Android test | ❌ **NOT TESTED — нет доступа к устройству** | — |
| Telegram Mini App test | ❌ **NOT TESTED — нет доступа к Telegram-аккаунту** | — |
| ModalShell virtual keyboard code review | ✅ найдено **подтверждённое P1 предположение** (см. K1) | High (well-known iOS pattern + код подтверждает) |
| PhotoUpload code review | ✅ найдено **подтверждённое P1 от code-read** (см. U1) + 2 P2 | **Very high — это не гипотеза, это видно в коде** |
| Spotlight code review | ✅ найдено 1 P2 + 1 NOT TESTED | Medium |
| Recommended fix backlog | ✅ 4 sub-blocks (1B.1/1B.2/1B.3/1B.4) + TELEGRAM-MINIAPP-POLISH-1 | High |

**Главный приоритет для следующего блока:** **U1 (PhotoUpload remove ✕ button с `opacity-0 group-hover:opacity-100`)** — это **не гипотеза**, это видно в коде: на touch-устройствах `group-hover` не fires, кнопка удаления фото **полностью невидима на мобайле**. Тот же паттерн, что чинил MOBILE-FIX-1A для dashboard drag-grip (M5). **P1, тривиальный CSS fix.**

**Все остальные блокеры** требуют real-device verification — детали в §16-19.

---

## 2. Devices and environment

| Параметр | Значение |
|---|---|
| iPhone (iOS Safari) | ❌ **не выполнено — нет устройства/доступа** |
| Android (Chrome) | ❌ **не выполнено — нет устройства/доступа** |
| iPad (Safari) | ❌ **не выполнено — нет устройства/доступа** |
| Telegram Mini App | ❌ **не выполнено — нет Telegram-аккаунта/устройства с Telegram** |
| URL/environment | Не подключался к dev/staging — отчёт основан на коде + CSS scans |
| Account type | n/a |

**Что нужно сделать в follow-up real-device session:**
1. iPhone 14 Pro (393px) Safari — тест ModalShell + PhotoUpload + Spotlight + Telegram Mini App
2. Galaxy S22 / Pixel 7 (~412px) Chrome — тест same surfaces
3. iPad Mini (768px) Safari — портретный/ландшафтный режим
4. Telegram WebApp на iPhone — Mini App `/tg/*` страницы

---

## 3. Baseline validation

`npm run predeploy:local` ran 2026-06-03 on `dev` @ `c3c6956`:

| Step | Result |
|---|---|
| Pre-deploy invariant checks | ✅ pass |
| Backend tests | **406 / 406 pass** |
| Backend + frontend builds | clean |
| Frontend bundle | JS **953.82 kB** (gzip 258.38 kB), CSS **212.54 kB** |
| EU gateway HMAC tests | 31 / 31 pass |
| Vite chunk warning | `Some chunks are larger than 500 kB` — pre-existing (M6 / PERF-1) |
| Final | `Pre-deploy checks passed.` ✅ |

Baseline здоровый. Никаких регрессий после MOBILE-FIX-1C.

---

## 4. Auth — real-device test

**Статус:** NOT TESTED real-device.

Code-level review уже проведён в AUTH-VISUAL-POLISH-1 (closed M2). Login/Register/Forgot/Reset должны работать — формы простые, AUTH-UX-1 добавил стабильные backend codes, AUTH-VISUAL-POLISH-1 скрыл aside на <640px.

**Что real-device session обязательно должен проверить:**
- Password manager / 1Password autofill — не ломает ли layout
- iOS «strong password» suggestion — не сжимает ли card
- Virtual keyboard на login form — не закрывает ли primary CTA (см. K1 ниже — тот же баг что в ModalShell)
- ResetPasswordPage с реальной ссылкой из почты на iPhone

---

## 5. App shell / BottomNav / MoreSheet — real-device test

**Статус:** NOT TESTED real-device.

Code-level audit показал что safe-area корректно применена в `styles/layout.css`:
- `.bottom-nav` использует `padding-bottom: env(safe-area-inset-bottom)` (L418, L447)
- `.app-footer` имеет `padding-bottom: calc(64px + env(safe-area-inset-bottom) + 20px)` на <1024px (L674)

**Что real-device session обязательно должен проверить:**
- iPhone 14 Pro home indicator — не перекрывает ли BottomNav CTAs
- Один-рукий tap-доступ — тяжелее достать MoreSheet «Ещё» если телефон большой
- iOS Safari URL-bar collapse/expand на scroll — мерцание/jitter
- Spotlight открытие на мобайле + virtual keyboard

---

## 6. ModalShell + virtual keyboard — **deep code review**

### K1 (P1, high-confidence hypothesis) — `100vh` / `92vh` не учитывают iOS virtual keyboard

[styles/modals.css:595-608](frontend/src/styles/modals.css#L595-L608) — mobile bottom-sheet:

```css
@media (max-width: 540px) {
  .cm-shell {
    max-width: 100%;
    max-height: 92vh;          /* ← STATIC vh — does NOT shrink on keyboard open */
    margin: 0;
  }
  .cm-shell-body { max-height: calc(92vh - 140px); }
  .cm-shell-footer { padding: 12px 14px calc(12px + env(safe-area-inset-bottom)); }
}
```

**Hypothesis:** На iOS Safari, когда пользователь tap-ает input в bottom-sheet модалке и появляется virtual keyboard (~330px высотой), `vh` единицы **не обновляются** (well-documented iOS behavior). В результате:
- Shell остаётся 92% от full viewport (~700px)
- Keyboard покрывает нижние ~330px
- **Sticky footer (с «Сохранить») оказывается ПОД keyboard-ом** → пользователь не может submit-нуть форму

**Likely affected modals:** CreateDealModal, CreatePropertyModal, CreateTaskPanel (особенно), CreateEventModal, ScheduleShowingModal — все формы с input + sticky footer.

**Severity:** P1 (form submission blocked when keyboard open).

**Fix candidate (MOBILE-FIX-1B.1):** заменить `92vh` на `92dvh` (Dynamic Viewport Height, iOS Safari 15.4+ supports). Альтернатива — использовать `visualViewport` API в React-хуке для динамического адресации.

**Зависимость от real-device test:** нужно проверить на iPhone какая именно версия iOS у пользователя; если ≥15.4 — `dvh` fix достаточен. Если нужно поддерживать ≤15.3 — нужен JS fallback.

### K2 (P2, hypothesis) — нет focus trap, return-focus

[ModalShell.tsx:104-108](frontend/src/components/comisio/modal/ModalShell.tsx#L104-L108) явно отмечает:
> Does NOT own (intentional deferral for ARCH-REFACTOR-1B+):
>  - full focus trap (initial focus is handled by `autoFocus` inside children where needed; full trap with Tab cycling is deferred)
>  - return-focus-on-close to the trigger element

На мобайле без focus trap клавиатура может выйти за пределы модалки если пользователь жмёт Tab на Bluetooth-клавиатуре. Не критично для touch-only use, но a11y issue. Defer to ARCH-REFACTOR-1B+ (already documented).

### K3 (NOT TESTED, мобильные жесты)

- Backdrop tap close — должен работать на touch, ModalShell слушает `onClick` на overlay
- iOS rubber-band scroll — может «leak» через bottom-sheet если body scroll lock не работает; refcounted lock на `document.body.style.overflow = 'hidden'` есть (ModalShell.tsx:74-87)
- Swipe-down-to-close gesture — **не реализован** (popular native pattern); может стать MOBILE-FIX-1B.1 nice-to-have

---

## 7. PhotoUpload — **deep code review (CONFIRMED issues from code, not hypothesis)**

### U1 (P1, **CONFIRMED** by code read) — Remove ✕ button невидима на touch-устройствах

[PhotoUpload.tsx:126-132](frontend/src/features/properties/components/PhotoUpload.tsx#L126-L132):

```jsx
<button
  type="button"
  onClick={() => removePhoto(i)}
  className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center
             rounded-full bg-red-500 text-white text-xs
             opacity-0 group-hover:opacity-100 transition-opacity"
>
  ×
</button>
```

**Это НЕ гипотеза — это видно в коде.** Точно тот же паттерн, что MOBILE-FIX-1A починил для dashboard drag grip (M5):
- `opacity-0` по default
- `group-hover:opacity-100` показывает на hover
- **На touch-устройствах `group-hover` не fires** → кнопка удаления **никогда не видна на мобайле**
- На iPhone пользователь физически **не может удалить ошибочно загруженное фото**

**Severity:** P1 (data destruction prevention blocked).

**Fix (MOBILE-FIX-1B.2 — тривиальный):**

```jsx
className="... opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity"
```

Или новый mobile-friendly CSS класс с `display: flex` всегда на <1024px. Same pattern as MOBILE-FIX-1A применил для `.dash-onboarding-dismiss` и `.dash-mobile-hint`.

**Также рекомендуется (P2 cosmetic):** размер кнопки `h-5 w-5` (20×20) ниже WCAG 2.5.5 (44×44). На мобайле увеличить до `h-7 w-7` (28×28) минимум, лучше `h-9 w-9` (36×36).

### U2 (P2, hypothesis) — Нет `capture` атрибута на file input

[PhotoUpload.tsx:95-102](frontend/src/features/properties/components/PhotoUpload.tsx#L95-L102):

```jsx
<input
  ref={inputRef}
  type="file"
  accept="image/jpeg,image/png,image/webp"
  multiple
  className="hidden"
  onChange={(e) => handleFiles(e.target.files)}
/>
```

`accept` правильно ограничивает форматы, но **нет `capture` attribute**. На iOS Safari это означает что пользователь видит only «Photo Library» / «Browse» — нет быстрого доступа к камере. Для риэлтора-полевика это важно.

**Fix candidate:** добавить `capture="environment"` для прямого открытия back-camera, ИЛИ показать выбор UI «Камера / Галерея» через 2 input-а.

**Severity:** P2 (UX friction, not blocker — gallery work).

### U3 (P2, hypothesis) — Возможный `URL.createObjectURL` memory leak

[PhotoUpload.tsx:64](frontend/src/features/properties/components/PhotoUpload.tsx#L64): `previewUrl: res.data.url || URL.createObjectURL(file)` создаёт blob URL для preview, но никогда **не вызывает `URL.revokeObjectURL`** на удалении/unmount.

На мобайле с памятью constrained-устройства это может накапливаться. **Severity:** P2 (не критично для типичного 5-10 фото, но best practice fix).

### U4 (NOT TESTED) — Большое фото iOS HEIC

iPhone делает фото в HEIC формате. `accept="image/jpeg,image/png,image/webp"` не включает `image/heic`/`image/heif`. iOS Safari **обычно** автоматически конвертирует в JPEG при upload через file input, но не на всех iOS versions.

**Что real-device session должен проверить:** загрузка фото с iPhone (camera) → попадает ли как JPEG или отклоняется как HEIC.

---

## 8. Spotlight (⌘K) — code review

### S1 (P2, hypothesis) — Mobile open path

Code-level: `SpotlightSearch.tsx` использует `.spotlight-overlay` `position: fixed; inset: 0; z-index: 400` (`styles/layout.css:151-154`). Открытие — `⌘K` keyboard shortcut + mobile search icon в header.

**На мобайле:**
- Открытие через search icon в `mobile-app-header` (`DashboardLayout.tsx:735-740` — magnifier icon с `setSpotlightOpen(true)`) — OK
- Virtual keyboard появляется при focus в `.spotlight-input` — то же `vh` issue как K1
- Results list должен scroll внутри overlay — нужно verify что `overflow-y` работает на iOS

**Severity:** P2 (search usable but virtual-keyboard issue probably affects results visibility).

### S2 (NOT TESTED) — Keyboard navigation на touch

`SpotlightSearch.tsx` имеет `selected` keyboard navigation (стрелки + Enter). На touch это unused — нужно verify что tap on result row работает корректно.

---

## 9. Telegram Mini App — NOT TESTED

**Статус:** ❌ NOT TESTED — нет доступа к Telegram-аккаунту/устройству с Telegram.

Existing Mini App pages:
- `TgAuthPage.tsx` — HMAC initData auth (locked by 1G.5 tests at backend layer)
- `TgNotLinkedPage.tsx` — instructions to link via `/start` token; has hardcoded `bg-[#2D5BFF]` (documented acceptable per AGENTS.md)
- `TgDashboardPage.tsx` — Mini App home
- `TgClientPage.tsx`, `TgDealPage.tsx` — detail views

**Что real-device session должен проверить (открывая бота на iPhone):**
- Mini App открывается с правильным WebApp initData
- TgNotLinkedPage instructions работают
- Theme colors через Telegram theme params (`light_color` / `dark_color`)
- Safe-area (Telegram WebView не использует system safe-area, нужен `viewport-fit=cover` + custom CSS)
- Back/close behavior (Telegram «Back to Comisio» button)
- Размер контента (Telegram WebApp `viewportHeight`)

**Recommended block:** TELEGRAM-MINIAPP-POLISH-1 — отдельный полный pass; не входит в MOBILE-FIX-1B scope.

---

## 10. Core pages — NOT TESTED real-device

Code-level inspection уже сделана в MOBILE-PASS-1. После MOBILE-FIX-1A + AUTH-VISUAL-POLISH-1 + MOBILE-FIX-1C закрыто 5 из 6 actionable findings (M1, M2, M3, M4, M5).

**Что real-device session должен подтвердить:**
- Dashboard на iPhone — `.dash-mobile-hint` показывается корректно, OnboardingCard 3-col → 1-col работает
- Clients/ClientEditPage — touch на `.ce-deal-row` open detail, форма usable
- DealsKanbanPage — `.dk-kanban-hint` показывается, swipe-scroll работает
- DealEditPage — все 5 tabs scrollable
- TasksPage — `.tk-act-btn` 36×36 ощущается comfortable (после M1 fix)
- PropertiesListPage / PropertyEditPage — hero responsive
- CalendarPage — `.cal-week-hint` показывается на week view, swipe работает (после M4 fix)
- Integrations / Settings — token reveal, AI coin explain

---

## 11. Issue classification (from code review)

| ID | Severity | Source | Type | Area | Issue | Fix block |
|---|---|---|---|---|---|---|
| **U1** | **P1** | **Code-confirmed** | Touch-only invisibility | PhotoUpload remove ✕ | `opacity-0 group-hover:opacity-100` на touch не fires → кнопка удаления фото невидима | **MOBILE-FIX-1B.2 (1-line CSS fix)** |
| K1 | P1 | Hypothesis (well-known iOS) | Virtual keyboard | ModalShell mobile bottom-sheet | `max-height: 92vh` не shrinks при keyboard open → footer под keyboard-ом | MOBILE-FIX-1B.1 |
| U2 | P2 | Hypothesis | UX friction | PhotoUpload | Нет `capture` attr → нет direct camera | MOBILE-FIX-1B.2 |
| U3 | P2 | Code-confirmed | Memory leak | PhotoUpload | `URL.createObjectURL` без `revokeObjectURL` | MOBILE-FIX-1B.2 |
| S1 | P2 | Hypothesis | Virtual keyboard | Spotlight mobile | Same `100vh` issue | MOBILE-FIX-1B.3 |
| K2 | P2 | Code-confirmed | a11y | ModalShell | No focus trap (intentional defer) | ARCH-REFACTOR-1B+ |
| K3 | P3 | Hypothesis | UX nice-to-have | ModalShell | No swipe-down-to-close | MOBILE-FIX-1B.1 optional |
| **U4** | **NOT TESTED** | — | iOS-specific | PhotoUpload | HEIC photo upload from iPhone — converts? rejects? | requires real iPhone |
| **S2** | **NOT TESTED** | — | Touch | Spotlight | Result row tap behavior | requires real device |
| **M10** | **NOT TESTED** | — | Cross-cutting | Telegram Mini App | Theme/safe-area/viewport/back-behavior | TELEGRAM-MINIAPP-POLISH-1 |
| (carry) | P2 | from MOBILE-PASS-1 M6 | Build | Vite | >500 kB main chunk | PERF-1 |

---

## 12. Recommended fix blocks

| # | Priority | Block | Scope | Files likely touched | Risk |
|---|---|---|---|---|---|
| 1 | **P1** | **MOBILE-FIX-1B.2 (PhotoUpload)** | U1 (✕ button visibility) — 1-line className fix; **+** U2 capture attr (optional); +U3 revokeObjectURL cleanup. U4 marked NOT TESTED. | `PhotoUpload.tsx` | **Very low** — same fix pattern as MOBILE-FIX-1A для M5 |
| 2 | P1 | **MOBILE-FIX-1B.1 (ModalShell + keyboard)** | K1 — replace `92vh` with `92dvh` in `styles/modals.css` mobile breakpoint; verify iOS Safari 15.4+ target | `styles/modals.css` | Low (CSS-only; modern browsers); requires real-device verification of `dvh` support |
| 3 | P2 | **MOBILE-FIX-1B.3 (Spotlight)** | S1 same `dvh` swap if applicable; S2 requires device | `SpotlightSearch.tsx`, `styles/layout.css` | Low |
| 4 | P3 | **MOBILE-FIX-1B.4 (App shell safe-area)** | If real-device finds safe-area regressions — adjust `bottom-nav` / `app-footer` | `styles/layout.css` | Low |
| 5 | P3 | **TELEGRAM-MINIAPP-POLISH-1** | Mini App theme + safe-area + back-button | `features/telegram/*`, Mini App CSS | Medium — cross-cutting; needs real Telegram test first |
| 6 | P2 | **PERF-1** | Vite >500 kB code-split | `router/index.tsx`, `vite.config.ts` | Medium — bundle behavior |

---

## 13. Tiny-safe fixes policy

Per spec TASK 13: «Default: do not fix runtime in this block. Only propose fixes unless ... user explicitly approves.»

**Single candidate for "safe-enough to fix now if approved":**
- **U1 PhotoUpload ✕ visibility** — это **подтверждённый код-баг**, не гипотеза. Fix — 1-line className change `opacity-0 group-hover:opacity-100` → `opacity-100 lg:opacity-0 lg:group-hover:opacity-100`. Same pattern что MOBILE-FIX-1A применил для M5. **Не требует real-device verification** для confirmation.

**Все остальные требуют real-device verification.**

**Решение:** в текущем блоке runtime НЕ трогаем (per spec default). U1 включён в backlog как **highest-priority MOBILE-FIX-1B.2 candidate** — пользователь явно одобряет → выполним в follow-up block.

---

## 14. Deferred items

- **iPhone 14 Pro / iPhone 14 Pro Max / Galaxy S22 / Pixel 7 / iPad Mini real-device session** — критически нужна
- **Telegram Mini App real-device test** на iPhone с открытым ботом
- **HEIC photo upload** verification (U4)
- **Spotlight touch behavior** (S2)
- **iOS Safari virtual keyboard** confirmation для K1 / S1
- **PhotoUpload camera quick-open** (U2)
- **Playwright/Cypress automation** — требует explicit user approval

---

## 15. MOBILE-PASS-1 + MOBILE-FIX-1B status

| Finding | Status | Block |
|---|---|---|
| M1 (P2, tasks touch targets) | ✅ closed | MOBILE-FIX-1A |
| M2 (P2, auth dual brand) | ✅ closed | AUTH-VISUAL-POLISH-1 |
| M3 (P3, kanban scroll hint) | ✅ closed | MOBILE-FIX-1A |
| M4 (P3, calendar week cue) | ✅ closed | MOBILE-FIX-1C |
| M5 (P3, dashboard drag-drop) | ✅ closed | MOBILE-FIX-1A |
| M6 (P2, Vite >500 kB) | ⬜ PERF-1 |
| M7 (NOT TESTED, ModalShell vkb) | 🔍 **code-deep review done → K1 hypothesis** | MOBILE-FIX-1B.1 after device QA |
| M8 (NOT TESTED, PhotoUpload iOS) | 🔍 **code-deep review done → U1 confirmed P1, U2/U3/U4 hypotheses** | MOBILE-FIX-1B.2 |
| M9 (NOT TESTED, Spotlight mobile) | 🔍 **code-deep review done → S1/S2 hypotheses** | MOBILE-FIX-1B.3 |
| M10 (DEFERRED, Mini App) | ⬜ TELEGRAM-MINIAPP-POLISH-1 |
| **NEW U1** | 🆕 **P1 code-confirmed PhotoUpload ✕ невидим на touch** | MOBILE-FIX-1B.2 |

**После MOBILE-FIX-1B (этот audit):** прогресс MOBILE-PASS-1 не меняется (audit-only), но **new code-confirmed P1 U1** добавлен в backlog с tight scope.

---

## 16. Next recommendation

**Two-path follow-up:**

### Path A (recommended) — fast-track U1 fix
1. **MOBILE-FIX-1B.2-trim** (новый scoped block) — закрыть **только U1** (PhotoUpload ✕ button visibility) одним 1-line className fix. **Это не гипотеза, real-device verification не требуется** — паттерн идентичен M5 которое уже закрыто.
2. Затем **organize real-device session** на iPhone/Android для K1/U2/U3/U4/S1/S2/M10 verification.
3. После device session — **MOBILE-FIX-1B.1/1B.3/1B.4** с конкретными targeted fixes.

### Path B — wait for real-device session first
1. **Defer everything** до real-device QA session.
2. После session — закрыть U1 + verified K1/S1/U2/U3 fixes в одном MOBILE-FIX-1B.

**Author preference:** Path A — U1 настолько confirmed что ждать device test уже излишне. Можно одновременно подготовить device session для остальных items.

**Если выбрать ОДИН next block:** **PERF-1** (Vite code-split) — pre-existing warning, не требует device-test, существенно влияет на mobile UX (slower networks). Можно делать прямо сейчас параллельно с device session preparation.

---

## Appendix — MOBILE-FIX-1B.2-trim status (2026-06-03)

Закрыт **U1 (P1, code-confirmed)** одним className-change без device verification (паттерн идентичен M5 closed by MOBILE-FIX-1A).

### Что исправлено

| ID | Severity | Что сделано | Файл |
|---|---|---|---|
| U1 | P1 | PhotoUpload remove ✕ button className change: `opacity-0 group-hover:opacity-100` → `opacity-100 lg:opacity-0 lg:group-hover:opacity-100` — кнопка теперь видна на touch (<1024px), hover-reveal паттерн сохранён на desktop (≥1024px). Размер 20×20 → 32×32 (WCAG 2.5.5 incremental). Position `-top-1.5 -right-1.5` → `-top-2 -right-2` для визуального баланса с увеличенным размером. Glyph `text-xs` → `text-sm`. Добавлен `shadow-sm` (always-visible кнопка читается как control, не decorative dot). Добавлен `aria-label="Удалить фото"` для a11y. | `frontend/src/features/properties/components/PhotoUpload.tsx:126-135` |

### Поведение PhotoUpload сохранено байт-в-байт

- ✅ `UploadedPhoto` interface (`{ storagePath, publicUrl, previewUrl }`) — не тронут
- ✅ Props (`photos`, `onChange`, `maxPhotos`, `maxSizeMb`) — не тронуты
- ✅ `removePhoto(i)` handler — не тронут (тот же `onChange(photos.filter(...))`)
- ✅ Upload logic (`uploadFiles`, `handleFiles`, axios POST `/properties/upload`) — не тронут
- ✅ Storage mapping (`{ storagePath: res.data.path, publicUrl: res.data.url }`) — не тронут
- ✅ Drag-drop logic (`onDragOver`/`onDragLeave`/`onDrop`) — не тронут
- ✅ Validation (allowed types, max size, max count) — не тронута
- ✅ File input (`accept`, `multiple`, `inputRef`) — не тронут
- ✅ Consumers (`CreatePropertyModal` L31/L73, `PropertyEditPage`) — не тронуты, продолжают использовать тот же payload-shape

### Не сделано (intentional)

- **U2 (P2, no `capture` attr):** отложено — требует UX-решения single-input + capture vs dual-input camera/gallery split; лучше делать после real-device session чтобы выбрать паттерн который реально работает на iOS Safari
- **U3 (P2, `URL.createObjectURL` без revoke):** отложено — не аффектит UX напрямую, лучше batch-нуть с U2 после device session
- **U4 (NOT TESTED, HEIC upload):** требует real iPhone test
- **K1/S1 (P1/P2 hypotheses):** требуют device verification перед fix
- **K2 (P2, focus trap):** intentional defer per ModalShell.tsx comment, ARCH-REFACTOR-1B+ scope

### Валидация (2026-06-03 post-fix)

- `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅
- Backend tests: **406 / 406 pass** (бэкенд не трогался)
- Backend + frontend builds: clean
- Frontend bundle: CSS 212.54 → **212.61 kB** (+0.07 kB — длиннее className строка), JS 953.82 → **953.88 kB** (+0.06 kB — длиннее className + aria-label)
- EU gateway HMAC tests: 31 / 31 pass

### MOBILE-PASS-1 + MOBILE-FIX-1B итог после U1 fix

| Finding | Status | Block |
|---|---|---|
| M1 / M2 / M3 / M4 / M5 | ✅ closed | MOBILE-FIX-1A / AUTH-VISUAL-POLISH-1 / MOBILE-FIX-1C |
| **U1 (PhotoUpload ✕ visibility)** | **✅ closed** | **MOBILE-FIX-1B.2-trim** |
| **M6 (Vite >500 kB)** | **✅ closed (PERF-1+PERF-2 2026-06-03: main 953→194 kB, −80%; warning УСТРАНЕН)** | **PERF-1+PERF-2** |
| K1 (ModalShell vh/dvh) | ⬜ MOBILE-FIX-1B.1 после device |
| U2 / U3 / U4 (PhotoUpload extras) | ⬜ MOBILE-FIX-1B.2 expanded после device |
| S1 / S2 (Spotlight) | ⬜ MOBILE-FIX-1B.3 после device |
| **M10 (Mini App)** | **✅ partial — TELEGRAM-MINIAPP-POLISH-1 code-level done 2026-06-03; real-device Tg WebView sanity → REAL-DEVICE-QA-1** |

**Все код-confirmed mobile bugs из mobile-related аудитов закрыты.** PERF backlog исчерпан (PERF-1 + PERF-2 ✅). Остались только items требующие real-device verification + deferred Mini App.

**Next recommended block:** **organize real-device QA session** на iPhone/Android — для K1/U2/U3/U4/S1/S2 verification перед MOBILE-FIX-1B.1/1B.3.

---

## Appendix — PERF-1 status (2026-06-03)

**PERF-1 ✅ done 2026-06-03** — route-level code splitting в `frontend/src/router/index.tsx` через `React.lazy` + `<Suspense fallback={<RouteFallback />}>` для 18 страниц. Eager: Landing + 4 auth + DashboardLayout + inline placeholders.

**Build:** main chunk 953.88 → 581.71 kB (−39%); gzip 258.40 → 175.49 kB (−32%); 22 route chunk-а. Vite warning остаётся (vendor + shell ≈ 581 kB), не fatal — PERF-2 кандидат (BL-127).

**Контракт сохранения:** 0 изменений в page exports / route paths / guards / API / backend / Prisma / AI ledger / Telegram / payload / зависимостях / vite.config.ts. Predeploy ✅.

---

## Appendix — PERF-2 status (2026-06-03)

**PERF-2 ✅ done 2026-06-03** — vendor manualChunks split в `frontend/vite.config.ts`. Добавлен `build.rollupOptions.output.manualChunks` блок с id-based matching по `/node_modules/<pkg>/`. 3 vendor группы: `react-vendor` (react+react-dom+react-router-dom+react-router+scheduler 247.76 kB), `forms-vendor` (react-hook-form+@hookform/resolvers+zod 99.81 kB), `i18n-vendor` (i18next+react-i18next 47.81 kB).

**Build (vs post-PERF-1):** main `index` 581.71 → 193.93 kB (−67%); gzip 175.49 → 54.84 kB (−69%). **Vite warning УСТРАНЕН** — largest chunk react-vendor 247.76 kB < 500 kB.

**Cumulative PERF-1+PERF-2:** main 953.88 → 193.93 kB (−80%); gzip 258.40 → 54.84 kB (−79%). Vendor chunks теперь cacheable отдельно — repeat visitors при деплое новой версии app-кода грузят только обновлённый index (~55 kB gzip) + page chunk вместо всех 580+ kB. Критично для slow networks и mobile users.

**Контракт сохранения:** 0 изменений в page exports / route paths / router lazy логике (PERF-1 сохранён) / API / backend / Prisma / AI ledger / Telegram / payload / dependency / package.json. Predeploy ✅.

**M6 окончательно закрыт. PERF backlog исчерпан.**
