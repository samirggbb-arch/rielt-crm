# BLOCK-2-VISUAL-STRUCTURE-SUMMARY

**Дата:** 2026-06-03
**Branch:** dev
**Baseline commit:** 1743e91 (PROPERTY-RELATED-DEALS-1)
**Аудитория:** product owner + новые агенты, которые подключатся к проекту.
**Тип:** owner-facing визуальная сводка. Не код. Не план будущих работ. Карта того, что реально случилось в Блоке 2.

---

## 1. Краткий вывод

Блок 2 закончен **на уровне кода**. Открытым остаётся **ровно одно P1-обязательство** — реальное тестирование на физических устройствах (iPhone / Android / Telegram Mini App), которое требует owner action (нет доступа к устройствам у текущего агента).

**Что Блок 2 дал продукту:**
- 100% authenticated `/app/*` страниц на Comisio 2.0 visual standard.
- Все 5 CRM-сущностей имеют modal-first quickview (Deal / Client / Task / Showing / Property).
- 13/13 native browser dialogs (window.confirm + window.prompt) заменены на Comisio ModalShell-based ConfirmDialog / inline modal.
- Performance: main JS chunk сжат с 953 kB до 194 kB (−80%), Vite warning устранён.
- Visual-token cleanup: hardcoded brand-blue literals устранены из active product code (auth / calendar / forms / admin / deals stage palette / landing).
- Admin AI Finance layer прошёл comprehensive money-control audit (86 tests, 0 P0/P1/P2 finding-ов).
- Object-centered CRM flow: PropertyQuickView показывает related deals + позволяет создать сделку с pre-filled propertyId.

**Что Блок 2 НЕ дал:**
- Реальное тестирование на физических iPhone / Android / Telegram (только prep-checklist + code-level гипотезы).
- Растяжение (scaling) related-deals на >500 сделок на пользователя — оставлено как future scale candidate.
- Beta-тест с реальными пользователями — отдельный future block.

---

## 2. Исходный план Блока 2

| # | Original goal | Status now | Что произошло |
|---|---|---|---|
| 2.1 | **FLOW-QA-1** — проверить путь lead → client → deal → task → showing → result | ✅ closed | FLOW-QA audit нашёл 6 классов проблем (dead actions / auth UX / onboarding / empty states / AI Coins explanation / Telegram-UX), которые были закрыты серией FLOW-FIX-1A..D |
| 2.2 | **MOBILE-PASS-1** — довести mobile header, BottomNav, modals, calendar, settings, forms | ✅ code-confirmed; ⬜ real-device pending | Code-level audit нашёл 10 классов (M1..M10) — закрыты MOBILE-FIX-1A/1C/1B/1B.2-trim + AUTH-VISUAL-POLISH-1; M7/M8/M9 + Telegram WebView visual sanity всё ещё требуют physical devices (REAL-DEVICE-QA-1) |
| 2.3 | **PROPERTY-QUICKVIEW-1** — клик по объекту → PropertyQuickView, а не сразу edit page | ✅ closed | Базовая фича сделана + 2 follow-up: CREATE-DEAL-FROM-PROPERTY-1 (создать сделку из QV) + PROPERTY-RELATED-DEALS-1 (показать связанные сделки в QV) |
| 2.4 | **VISUAL-BUG-PASS-1** — точечно поправить шероховатости после рефактора | ✅ closed | Сначала Edit-страницы (Deal/Client/Property), потом New-страницы, потом dialogs → ConfirmDialog, потом Telegram Mini App, потом auth/calendar/forms tokens, потом admin section, потом Landing. 10+ подблоков. |

**Дополнения, появившиеся из QA findings (не были в original плане):**

| # | What | Why it was added |
|---|---|---|
| 2.5 | **PERF-1 + PERF-2** | Vite >500 kB warning из M6 MOBILE-PASS-1 — устранён route-level lazy split + vendor manualChunks |
| 2.6 | **ADMIN-AI-FINANCE-QA-1** | Owner money-control trust перед beta — comprehensive audit admin AI Finance layer |
| 2.7 | **REAL-DEVICE-QA-1 (prep-only)** | Honest acknowledgment что code-level mobile fixes нужно verify на реальных devices |

---

## 3. Что реально было сделано — дерево подблоков

### 2.1 — Product Flow QA + fixes

| Block ID | What it did | Product impact | Technical impact | Status |
|---|---|---|---|---|
| FLOW-QA-1 | E2E аудит realtor workflow + dead actions + onboarding + auth + Telegram | Найдено 6 классов P1 findings | Артефакт: `qa/flow-qa-1-report.md` | ✅ |
| FLOW-FIX-1A | Dead-actions cleanup: bot `/unlink` + `/help` matchers, скрыт `/app/reports` placeholder route из nav, removed fake notification bells, `alert()` → `setServerError`, landing `href="#"` → `/` | Меньше «битых» кнопок, доверие интерфейсу выше | Frontend bundle −1 kB | ✅ |
| FLOW-FIX-1B / AUTH-UX-1 | Stable backend error codes (EMAIL_TAKEN, INVALID_CREDENTIALS, RESET_TOKEN_INVALID/EXPIRED, VALIDATION_ERROR, SERVER_ERROR); frontend ветвится по code, не по string-match; «Забыли пароль?» / «Уже есть аккаунт» подсказки | Понятные сообщения об ошибках auth | Backend tests 396 → **406** (10 новых contract tests) | ✅ |
| FLOW-FIX-1C / ONBOARDING-1 + EMPTY-STATES-1 | Dashboard OnboardingCard 3 шага + dismiss button + localStorage flag; 5 empty-state pages с dual CTA | Новый realtor видит конкретный onboarding | Frontend bundle +2 kB | ✅ |
| FLOW-FIX-1D / AI-HINTS-1 | Новый `<AiCoinExplain>` shared component (card + compact variants) в 4 surfaces + 2 bot copy дополнения | Пользователь понимает когда AI Coin списывается | 0 изменений в AI ledger / spendAiCredits | ✅ |

### 2.2 — Mobile / UX QA + fixes

| Block ID | What it did | Status |
|---|---|---|
| MOBILE-PASS-1 | Code-level audit `/app/*` на 390/430/768 px | ✅ audit |
| MOBILE-FIX-1A | Tasks touch targets 24→36 px (WCAG 2.5.5); kanban scroll hint; dashboard drag-drop note | ✅ |
| AUTH-VISUAL-POLISH-1 | Auth aside hide на <640px (M2) | ✅ |
| MOBILE-FIX-1C | Calendar week-view scroll cue (M4) | ✅ |
| MOBILE-FIX-1B | Code-deep review M7/M8/M9 + Mini App scope; **physical devices не tested** | 🔍 partial — code review only |
| MOBILE-FIX-1B.2-trim | PhotoUpload remove ✕ button visibility на touch (U1, code-confirmed) | ✅ |
| **REAL-DEVICE-QA-1** | **Prep-checklist создан; physical devices НЕ tested** | ⬜ **OPEN** |

### 2.3 — Property flow (object-centered)

| Block ID | What it did | Status |
|---|---|---|
| PROPERTY-QUICKVIEW-1 | Read-only PropertyQuickView на ModalShell — клик по PropertyCard/`.pr-row` открывает QV вместо navigate | ✅ |
| CREATE-DEAL-FROM-PROPERTY-1 | `CreateDealModal` принимает `defaultPropertyId`; кнопка «Создать сделку» в PropertyQuickView footer | ✅ |
| PROPERTY-RELATED-DEALS-1 | PropertyQuickView показывает «Связанные сделки» (client-side filter, up to 5 + «ещё N»); refresh после CreateDealModal | ✅ |

### 2.4 — Visual consistency (Comisio 2.0 + dialog adoption + token cleanup)

| Block ID | What it did | Status |
|---|---|---|
| DEAL-EDIT-POLISH-1 | DealEditPage → Comisio 2.0 primitives + `.de-*` namespace | ✅ |
| CLIENT-EDIT-POLISH-1 | ClientEditPage → Comisio 2.0 + `.ce-*` (6× `[#2D5BFF]` устранены) | ✅ |
| PROPERTY-EDIT-POLISH-1 | PropertyEditPage → Comisio 2.0 + `.pe-*` (PhotoUpload + PropertyForm не тронуты) | ✅ |
| NEW-PAGES-POLISH-1 | ClientNew full rewrite + DealNew/PropertyNew shell polish | ✅ |
| CONFIRM-DIALOG-ADOPTION-1 | 12 `window.confirm()` → `<ConfirmDialog>` на 9 страницах | ✅ |
| CONFIRM-DIALOG-ADOPTION-1B | Last `window.prompt('Причина отказа')` → inline ModalShell text-input | ✅ |
| TELEGRAM-MINIAPP-POLISH-1 | 12 `#2D5BFF` literals → `.tg-*` token namespace (code-level only) | ✅ |
| SMALL-VISUAL-TOKEN-CLEANUP-1 | AUTH-LINKS + CALENDAR-COLORS + FORM-TOKENS + router spinners (21 hits) | ✅ |
| ADMIN-TOKEN-POLISH-1 | Admin section ~11 hits + Deal stage palette 3 hits → tokens | ✅ |
| LANDING-POLISH-1 | ~40 `#2D5BFF` brand hex → token (6 carry-overs documented) | ✅ |

### 2.5 — Performance

| Block ID | What it did | Result | Status |
|---|---|---|---|
| PERF-1 | Route-level lazy split (18 страниц через `React.lazy` + `<Suspense>`) | Main JS 953.88 → 581.71 kB (−39%), 22 route chunks | ✅ |
| PERF-2 | Vendor `manualChunks` в `vite.config.ts` (react-vendor / forms-vendor / i18n-vendor) | Main JS 581.71 → 193.93 kB (−67%); Vite warning устранён | ✅ |

### 2.6 — Owner / admin confidence

| Block ID | What it did | Status |
|---|---|---|
| ADMIN-AI-FINANCE-QA-1 | Comprehensive code/test/scan audit admin AI Finance layer (86 tests, 0 P0/P1/P2 findings, 2 P3 cosmetic future candidates) | ✅ |

### 2.7 — Real-device QA

| Block ID | What it did | Status |
|---|---|---|
| **REAL-DEVICE-QA-1** | **Prep-checklist (~80 step items) создан** в `qa/real-device-qa-1-report.md`; baseline validation passed; code-level гипотезы re-checked; **physical devices НЕ tested** | ⬜ **OPEN** — требуется owner action |

---

## 4. Почему Блок 2 расширился

**Блок 2 не ушёл в сторону. Изначальная таблица была верхнеуровневой картой. После FLOW-QA-1 и MOBILE-PASS-1 появились конкретные findings, поэтому каждый большой пункт был разложен на подблоки. Это сделало продукт надёжнее и чище, а не хаотичнее.**

Конкретные примеры:

1. **FLOW-QA-1 → FLOW-FIX-1A..D.** Audit нашёл 6 классов проблем, каждая закрыта своим scoped блоком. Если бы был один большой "FLOW-FIX" блок — он бы оказался слишком большим и рисковым.

2. **MOBILE-PASS-1 → MOBILE-FIX-1A/1C + AUTH-VISUAL-POLISH-1 + MOBILE-FIX-1B audit + MOBILE-FIX-1B.2-trim.** Audit нашёл 10 классов мобильных problems. Code-fixable пошли сразу (M1/M2/M3/M4/M5/U1). Требующие физических устройств (M7/M8/M9/K1/U2/U3/U4/S1/S2/M10) честно отложены в REAL-DEVICE-QA-1.

3. **VISUAL-BUG-PASS-1 → 10 подблоков.** Visual consistency — это не один большой refactor, это сетка маленьких, low-risk swaps. Каждая страница / surface закрывается отдельно, чтобы предотвратить ошибки. Edit pages → New pages → dialogs → Telegram → auth/calendar/forms → admin → deals stage → landing.

4. **M6 (Vite >500 kB warning) → PERF-1 + PERF-2.** Performance находка из MOBILE-PASS-1 — это не часть mobile fix, это отдельная производительность. Разделено на 2 шага: lazy split → vendor manualChunks.

5. **PROPERTY-QUICKVIEW-1 → +CREATE-DEAL-FROM-PROPERTY-1 + PROPERTY-RELATED-DEALS-1.** Сразу как PropertyQuickView появился, стало очевидно: object-centered flow нужен в обе стороны (object → создать сделку; object → увидеть существующие сделки). Это natural product follow-ups, а не scope creep.

6. **ADMIN-AI-FINANCE-QA-1 — owner money-control audit.** Не было в original плане, но critical для owner trust перед beta. AI billing — owner деньги; нужна уверенность что ledger correctness защищена.

7. **REAL-DEVICE-QA-1 prep-only.** Когда стало ясно, что у агента нет access к physical devices, был выбор: (a) fabricate test results — отказано как нечестно; (b) skip — отказано как опасно; (c) **создать step-by-step checklist для тестировщика с реальными devices** — выбрано как safe + actionable.

---

## 5. Дерево подблоков — визуально

```
BLOCK 2 — Product flow + mobile + property quickview + visual cleanup
│
├── 2.1 Product Flow QA
│   ├── FLOW-QA-1 ✅ (audit)
│   ├── FLOW-FIX-1A ✅ (dead actions)
│   ├── FLOW-FIX-1B ✅ (auth UX)
│   ├── FLOW-FIX-1C ✅ (onboarding + empty states)
│   └── FLOW-FIX-1D ✅ (AI Coins explanation)
│
├── 2.2 Mobile / UX QA
│   ├── MOBILE-PASS-1 ✅ (audit, code-level)
│   ├── MOBILE-FIX-1A ✅ (M1/M3/M5)
│   ├── AUTH-VISUAL-POLISH-1 ✅ (M2)
│   ├── MOBILE-FIX-1C ✅ (M4)
│   ├── MOBILE-FIX-1B 🔍 (code-deep review only)
│   ├── MOBILE-FIX-1B.2-trim ✅ (U1)
│   └── REAL-DEVICE-QA-1 ⬜ (prep checklist only; physical devices not tested)
│
├── 2.3 Property flow
│   ├── PROPERTY-QUICKVIEW-1 ✅
│   ├── CREATE-DEAL-FROM-PROPERTY-1 ✅
│   └── PROPERTY-RELATED-DEALS-1 ✅
│
├── 2.4 Visual consistency
│   ├── DEAL-EDIT-POLISH-1 ✅
│   ├── CLIENT-EDIT-POLISH-1 ✅
│   ├── PROPERTY-EDIT-POLISH-1 ✅
│   ├── NEW-PAGES-POLISH-1 ✅
│   ├── CONFIRM-DIALOG-ADOPTION-1 ✅
│   ├── CONFIRM-DIALOG-ADOPTION-1B ✅
│   ├── TELEGRAM-MINIAPP-POLISH-1 ✅ (code-level)
│   ├── SMALL-VISUAL-TOKEN-CLEANUP-1 ✅
│   ├── ADMIN-TOKEN-POLISH-1 ✅
│   └── LANDING-POLISH-1 ✅
│
├── 2.5 Performance
│   ├── PERF-1 ✅ (route-level lazy)
│   └── PERF-2 ✅ (vendor manualChunks)
│
├── 2.6 Owner/admin confidence
│   └── ADMIN-AI-FINANCE-QA-1 ✅ (QA-only)
│
└── 2.7 Real-device QA
    └── REAL-DEVICE-QA-1 ⬜ prep-only — OPEN
```

**Сводка:** 28 ✅ + 1 🔍 partial + 1 ⬜ open.

---

## 6. До / После

| Area | До Блока 2 | После Блока 2 | Result |
|---|---|---|---|
| **Onboarding** | Пустой dashboard для нового realtor | Dashboard OnboardingCard: 3 шага «Подключите Telegram → Добавьте клиента → Создайте сделку» + dismiss + localStorage sticky | Новый пользователь видит конкретный путь |
| **Empty states** | Пустые таблицы без CTA | 5 страниц (Clients/Deals/Tasks/Properties/Calendar) с RU copy + dual CTA (primary + secondary) | Каждый empty state — действие, не тупик |
| **Auth UX** | Generic «ошибка» сообщения, string-match parsing на фронте | Stable backend error codes (EMAIL_TAKEN/INVALID_CREDENTIALS/RESET_TOKEN_*/VALIDATION_ERROR/SERVER_ERROR); фронт ветвится по `code`; «Забыли пароль?» / «Уже есть аккаунт» подсказки | Понятные сообщения; легче support |
| **AI Coins explanation** | Coin policy не объяснена в UI | Новый `<AiCoinExplain>` shared component в 4 surfaces (DashboardLayout, IntegrationsPage, SettingsPage × 2) + bot copy дополнения | Прозрачность billing |
| **Clients** | ClientEditPage raw Tailwind + 6× `[#2D5BFF]`; ClientNewPage 438 lines raw Tailwind + 6× `[#2D5BFF]` | Полированы на Comisio 2.0 primitives + token-based; ClientQuickView уже existed | Visual cliff устранён |
| **Deals** | DealEditPage raw Tailwind; stage palette `bg-blue-600` for offer/documents; deal kanban offer pill `bg-blue-100 text-blue-700` | Полированы; stage palette token-aligned с STAGE_COLORS; DealNewPage shell polish | Visual cliff устранён + semantic palette consistent |
| **Properties** | PropertyEditPage raw Tailwind; кликабельная карточка вела сразу в edit; CreatePropertyModal raw blue focus rings | PropertyEditPage polished; PropertyCard click → PropertyQuickView (read-only, ModalShell); CreatePropertyModal focus rings tokenized; «Создать сделку» из QV; «Связанные сделки» в QV; PropertyNewPage shell polish | Object-centered flow strengthened |
| **Tasks** | Touch targets 24×24 (ниже WCAG 2.5.5 44×44); TaskQuickView уже existed | Touch targets 36×36 (incremental); TaskQuickView preserved | Mobile-tappable |
| **Calendar** | Week view нет hint о horizontal scroll на mobile; priority/status colors hardcoded `bg-blue-500/400` | Week-view hint «Проведите вбок…»; priority/status colors token-based (`var(--c-accent)`) | UX hint + theme-aware colors |
| **Settings / Integrations** | 3× `confirm('...')` для destructive actions (team member / API key / Telegram); 2× `confirm('...')` для Avito/Telegram disconnect | ConfirmDialog (discriminated union state); описания добавлены с reason | Branded confirmation UX |
| **Telegram Mini App** | 12 hardcoded `#2D5BFF` literals в 5 Tg pages; visual cliff vs CRM | New `.tg-*` token namespace; легасы Tg tokens preserved per AGENTS.md | Code-level brand consistent; real WebView test pending |
| **Landing** | ~41 `#2D5BFF` hardcoded brand literals; нет связи с Comisio token theme | ~40 hits на `var(--c-accent)` + `var(--c-accent-2)` + `var(--c-accent-soft)`; 6 carry-overs documented (1 hero neutral gradient + 5 SVG infographic) | Brand-aware ledger |
| **Mobile** | M1..M6 actionable findings + M7..M10 untested hypotheses | M1/M2/M3/M4/M5/U1 + M6 (perf) ✅ закрыты; K1/U2/U3/U4/S1/S2 + M10/Landing visual sanity pending physical device | Code-confirmed mobile bugs closed; physical-device verification pending |
| **Performance** | Main JS 953.88 kB (gzip 258.40 kB), Vite >500 kB warning | Main JS **193.93 kB (gzip 54.84 kB)**, **NO Vite warning**, 22 route chunks, 3 vendor chunks (react-vendor / forms-vendor / i18n-vendor) cacheable separately | **−80% main JS**; vendor chunks cacheable между deploys |
| **Dialogs / destructive actions** | 13 native `window.confirm` + `window.prompt` callsites (prototype UX) | All 13 replaced with branded ModalShell-based `<ConfirmDialog>` + 1 inline text-input modal (reject reason); double-submit guards | Native browser UI больше не появляется в product code |
| **Visual consistency** | Mix of `#2D5BFF` literals, raw `bg-blue-*`/`text-blue-*` classes across auth/calendar/forms/admin/deals stage/landing | All active product code uses tokens (`var(--c-accent)` / `var(--c-accent-soft)`); documented deferrals: SVG infographic art (technical) + landing neutral gradient (coordinated palette decision) | Coordinated brand surface |
| **Admin AI Finance** | Implementation existed (AI-FINANCE-2 + ADMIN-AI-FINANCE-1) | Comprehensive audit (86 tests, 0 P0/P1/P2 finding-ов, double-guard verified, CSV escaping verified, no secrets in CSV, legacy null fallback verified); **production-ready для owner reliance** | Owner может trust ledger correctness + admin endpoint security |
| **Agent workflow / docs** | Original Block 2 plan был 4 строки в roadmap | Normalized Block 2 hierarchy в product-roadmap + next-execution-plan; 5 QA reports в `qa/`; этот summary в `reports/` | Новый агент может cold-start без переспрашивания контекста |

---

## 7. Покрытие поверхностей продукта

### Main CRM (authenticated /app/*)

| Surface | Status | Notes |
|---|---|---|
| Dashboard | ✅ Comisio 2.0 | OnboardingCard, AI-Hero, mini-kanban, KPI strip |
| Clients list | ✅ Comisio 2.0 | `.cl-*` namespace; click → ClientQuickView |
| Client new | ✅ Comisio 2.0 | NEW-PAGES-POLISH-1 full rewrite + aside «Прогресс»/«Дальше» |
| Client edit | ✅ Comisio 2.0 | CLIENT-EDIT-POLISH-1; `.ce-*` namespace; 6× `[#2D5BFF]` устранены |
| ClientQuickView | ✅ | LIQUID-GLASS-1 |
| Deals kanban / list | ✅ Comisio 2.0 | `.dk-*` namespace; стейдж palette token-aligned (offer/documents → accent) |
| Deal new | ✅ light shell | DealNewPage shell polish; DealForm не тронут (shared) |
| Deal edit | ✅ Comisio 2.0 | DEAL-EDIT-POLISH-1; `.de-*` namespace |
| DealQuickView | ✅ | LIQUID-GLASS-1 |
| Properties list | ✅ Comisio 2.0 | `.pr-*` namespace; click → PropertyQuickView |
| Property new | ✅ light shell | PropertyNewPage shell polish; PropertyForm + PhotoUpload не тронуты |
| Property edit | ✅ Comisio 2.0 | PROPERTY-EDIT-POLISH-1; `.pe-*` namespace |
| **PropertyQuickView** | ✅ | NEW в Block 2 — PROPERTY-QUICKVIEW-1 |
| **Related deals в PropertyQuickView** | ✅ | NEW — PROPERTY-RELATED-DEALS-1 (client-side filter, max 5 + «ещё N») |
| Tasks | ✅ Comisio 2.0 | `.tk-*` namespace; touch targets 36×36 |
| TaskQuickView | ✅ | LIQUID-GLASS-1 |
| Calendar | ✅ Comisio 2.0 | `.cal-*` namespace; week-view scroll hint; priority/status colors tokens |
| ShowingQuickView | ✅ | LIQUID-GLASS-1 |
| Settings | ✅ Comisio 2.0 | `.st-*` namespace; 7 tabs |
| Integrations | ✅ Comisio 2.0 | `.in-*` namespace; AI Coins explanation card |
| Admin | ✅ Comisio 2.0 + token cleanup | ADMIN-TOKEN-POLISH-1 + ADMIN-AI-FINANCE-QA-1 audit; production-ready |
| Landing | ✅ token-based | LANDING-POLISH-1 (~40 hits); 6 carry-overs documented |

### Modal-first command center (per AGENTS.md)

| Entity | Quick View | Default click behavior | Status |
|---|---|---|---|
| Deal | DealQuickView | click → QV → «Открыть полную карточку →» | ✅ |
| Client | ClientQuickView | click → QV → «Открыть полную карточку →» | ✅ |
| Task | TaskQuickView | click → QV → status update inline | ✅ |
| Showing | ShowingQuickView | click → QV → status update + «К сделке →» | ✅ |
| **Property** | **PropertyQuickView** | **click → QV → «Открыть карточку →»** | ✅ NEW |

**Bidirectional cross-entity discovery:** PropertyQuickView → related deals + создать сделку (по аналогии с ClientQuickView → related deals + создать сделку из BL-087).

### Mobile (code-level — physical devices не tested)

| Surface | Status | Notes |
|---|---|---|
| BottomNav | ✅ safe-area | env(safe-area-inset-bottom) |
| MoreSheet | ✅ | MMS sheet extracted ARCH-REFACTOR-1F.3 |
| ModalShell | ✅ code; ⬜ K1 keyboard real-device pending | `92vh` — гипотеза K1 валидна; нужно swap → `92dvh` после device test (BL-141) |
| Tasks touch targets | ✅ 36×36 | MOBILE-FIX-1A |
| Kanban scroll hint | ✅ | MOBILE-FIX-1A (rent kanban) |
| Calendar scroll hint | ✅ | MOBILE-FIX-1C (week view) |
| Auth mobile layout | ✅ | AUTH-VISUAL-POLISH-1 (aside hide на <640px) |
| PhotoUpload remove button | ✅ touch-visible | MOBILE-FIX-1B.2-trim (U1) |
| PhotoUpload capture / HEIC | ⬜ untested | U2/U4 hypotheses в REAL-DEVICE-QA-1 |
| PhotoUpload memory leak | ⬜ untested | U3 hypothesis (`URL.revokeObjectURL` отсутствует) |
| Spotlight mobile | ⬜ untested | S1/S2 hypotheses |
| Telegram Mini App code-level polish | ✅ | TELEGRAM-MINIAPP-POLISH-1 |
| Telegram Mini App real WebView | ⬜ untested | M10 в REAL-DEVICE-QA-1 |
| Landing mobile code-level polish | ✅ | LANDING-POLISH-1 responsive classes preserved |
| Landing mobile real-device sanity | ⬜ untested | в REAL-DEVICE-QA-1 |

### Performance

| Surface | Status | Numbers |
|---|---|---|
| Route-level lazy loading | ✅ PERF-1 | 18 страниц `React.lazy`, 22 route chunks |
| Vendor manualChunks | ✅ PERF-2 | react-vendor 247.76 kB / forms-vendor 99.81 kB / i18n-vendor 47.81 kB |
| Vite >500 kB warning | ✅ устранён | largest chunk now react-vendor 247.76 kB |

---

## 8. Измеримые результаты

### Performance

| Metric | До Block 2 | После PERF-1 | После PERF-2 | Cumulative Δ |
|---|---|---|---|---|
| Main JS chunk | 953.88 kB | 581.71 kB | **193.93 kB** | **−760 kB (−80%)** |
| Main gzip | 258.40 kB | 175.49 kB | **54.84 kB** | **−203 kB (−79%)** |
| Largest single chunk | 953.88 kB | 581.71 kB | **247.76 kB** (react-vendor) | **−706 kB (−74%)** |
| Vite >500 kB warning | YES | YES | **NONE** ✅ | устранён |
| Route chunks | 0 | 22 | 22 | +22 |

### Tests / build

| Layer | Status |
|---|---|
| Backend tests | **406 / 406** pass |
| EU gateway HMAC tests | **31 / 31** pass |
| Backend build | clean |
| Frontend build | clean, no Vite warning |
| `predeploy:local` | ✅ |

### UX counts

| Item | Count |
|---|---|
| Native browser dialogs replaced (`window.confirm` + `window.prompt`) | **13 / 13** |
| Modal-first entities | **5 / 5** (Deal / Client / Task / Showing / Property) |
| Comisio 2.0 coverage authenticated `/app/*` pages | **100%** (Dashboard / Clients×3 / Deals×3 / Properties×3 / Tasks / Calendar / Settings / Integrations / Admin) |
| Telegram Mini App `#2D5BFF` literals removed | **12 / 12** (5 .tsx files; SVG infographic carry-over documented отдельно) |
| AI ledger / admin finance tests | **86** (29 ledger contract + 35 admin service + 22 ai-credits unit) |

### Visual-token cleanup

| Block | Active hits removed |
|---|---|
| SMALL-VISUAL-TOKEN-CLEANUP-1 (auth/calendar/forms/router) | 21 |
| ADMIN-TOKEN-POLISH-1 (admin section + deal stage palette) | 14 |
| LANDING-POLISH-1 (landing brand) | ~40 |
| TELEGRAM-MINIAPP-POLISH-1 | 12 |
| **Total active hits replaced в visual cleanup** | **~87** |

### Admin AI Finance

| Item | Result |
|---|---|
| P0 findings | **0** |
| P1 findings | **0** |
| P2 findings | **0** |
| P3 cosmetic findings (future candidates) | 2 (CSV ISO date + 10k row cap) |
| Tests protecting ledger/admin finance | **86** |
| Admin endpoint guard | double (`authMiddleware` + `isAdminMiddleware`) |
| Secrets/prompts in CSV | **none** (verified `rg` + tests L175-180) |

---

## 9. Что стало аккуратнее

Без метрик, в одну строку каждое:

- Mobile-first realtor больше не получает «битые» кнопки и плейсхолдер-routes.
- Realtor видит понятные сообщения об ошибках auth.
- Realtor понимает, когда AI Coin списан (на всех 4 surfaces + bot).
- Realtor видит conkretный onboarding на пустом dashboard.
- Realtor может кликнуть на объект и сразу увидеть всё: фото, цену, статус, связанные сделки, и быстро создать сделку.
- Все destructive actions через branded ConfirmDialog (нет native browser confirm).
- Reject reason для аренды через branded text-input modal (нет native browser prompt).
- Mobile horizontal scroll имеет visible hint.
- Calendar week view имеет visible hint на mobile.
- Auth aside скрыт на <640px, форма видна сверху.
- PhotoUpload remove button видим на touch.
- Telegram Mini App визуально brand-consistent с CRM.
- Landing визуально brand-consistent через tokens.
- Performance: main bundle 193.93 kB вместо 953.88 kB. Vite warning устранён.
- Admin AI Finance прошёл comprehensive audit: 0 P0/P1/P2 findings, 86 tests protecting ledger.
- Admin может trustfully export CSV: no secrets, UTF-8 safe, escaping correct.
- 100% authenticated `/app/*` страниц на Comisio 2.0 visual standard.
- Все 5 CRM-сущностей имеют modal-first quickview.
- Owner может cold-start на новой машине: agent docs + step-by-step checklists готовы.

---

## 10. Что остаётся открытым

| Item | Priority | Why | Recommended timing |
|---|---|---|---|
| **REAL-DEVICE-QA-1** (BL-128) | **P1** | Physical iPhone/Android/Telegram WebView не tested; код-уровневые гипотезы K1/U2/U3/U4/S1/S2/M10 ждут verification | **обязательно до публичной beta** |
| MOBILE-FIX-REAL-1A (BL-141, K1 ModalShell dvh) | P1 | Footer ModalShell уходит под iOS keyboard (hypothesis) | после real-device verification |
| MOBILE-FIX-REAL-1B (BL-142, PhotoUpload capture/revoke/HEIC) | P2 | Memory leak + UX friction + HEIC support | после real-device verification |
| MOBILE-FIX-REAL-1C (BL-143, Spotlight S1/S2) | P2 | Keyboard impact + touch tap | после real-device verification |
| TELEGRAM-MINIAPP-FIX-1 (BL-144) | P2 | Telegram WebView visual sanity / themeParams reactivity | после real-device verification |
| LANDING-MOBILE-FIX-1 (BL-145) | P3 | Landing real mobile sanity | после real-device verification |
| **FINAL-BETA-SMOKE-1** (new candidate) | **P1** | Full E2E smoke test всех 5 entities + 5 quickviews + onboarding на staging перед beta | **обязательно до публичной beta** |
| **HELP-AND-DOCS-IN-APP-1** (new candidate, если planned) | P2 | In-app help section для self-service onboarding | желательно до первых продаж |
| **Контролируемая beta с реальными users** (P1 product event) | P1 | Validate реальный realtor workflow | **обязательно для validation product-market fit** |
| ADMIN-AI-FINANCE-CSV-ISO-1 (BL-147) | P3 | CSV date format ISO 8601 если accountant prefers | после beta / при росте |
| ADMIN-AI-FINANCE-CSV-LIMIT-1 (BL-148) | P3 | Chunked CSV export когда volume >5,000 rows/month | при росте |
| PROPERTY-RELATED-DEALS-2-BACKEND-FILTER (BL-149) | P3 | Server-side `?propertyId=` filter когда >500 deals/user | при росте |

---

## 11. Следующий рекомендуемый порядок

1. **Real physical device QA session** с iPhone + Android + Telegram, используя `qa/real-device-qa-1-report.md` Section 10 checklist (~30-60 минут на 2 устройства + отдельная сессия Telegram).
2. **MOBILE-FIX-REAL-1A/1B/1C / TELEGRAM-MINIAPP-FIX-1 / LANDING-MOBILE-FIX-1** — только если findings появятся после device QA. Если K1/U2/U3/U4/S1/S2/M10/Landing все проходят на устройствах — можно skip соответствующие fix-блоки.
3. **FINAL-BETA-SMOKE-1** — full E2E smoke test всех 5 entities + 5 quickviews + onboarding на staging.
4. **HELP-AND-DOCS-IN-APP-1** — если product owner хочет лучше onboarding для первых users.
5. **Controlled beta users** — закрытая группа реальных realtor-ов с feedback loop.
6. **Post-beta scale items:** PROPERTY-RELATED-DEALS-2-BACKEND-FILTER / ADMIN-AI-FINANCE-CSV-LIMIT-1 / -CSV-ISO-1.

**Не over-plan дальше beta.** Beta findings должны определить следующий roadmap.

---

## 12. Короткая версия для отправки агенту

Скопируй и отправь следующему агенту:

```
Текущий статус продукта (на 2026-06-03, branch dev, baseline commit 1743e91):

BLOCK 2 закончен на уровне кода:
- FLOW-QA-1 + FLOW-FIX-1A..D ✅
- MOBILE-PASS-1 + MOBILE-FIX-1A/1C/1B audit/1B.2-trim + AUTH-VISUAL-POLISH-1 ✅
- PROPERTY-QUICKVIEW-1 + CREATE-DEAL-FROM-PROPERTY-1 + PROPERTY-RELATED-DEALS-1 ✅
- DEAL/CLIENT/PROPERTY-EDIT-POLISH-1 + NEW-PAGES-POLISH-1 ✅
- CONFIRM-DIALOG-ADOPTION-1 + 1B (13/13 native dialogs replaced) ✅
- TELEGRAM-MINIAPP-POLISH-1 + SMALL-VISUAL-TOKEN-CLEANUP-1 + ADMIN-TOKEN-POLISH-1 + LANDING-POLISH-1 (~87 active hits replaced на tokens) ✅
- PERF-1 + PERF-2 (main JS 953.88 → 193.93 kB, Vite warning устранён) ✅
- ADMIN-AI-FINANCE-QA-1 (0 P0/P1/P2 findings, 86 tests, production-ready) ✅

OPEN — нужна owner action:
- REAL-DEVICE-QA-1 (BL-128) — physical iPhone/Android/Telegram WebView не tested. Prep checklist готов в ai-workspace/qa/real-device-qa-1-report.md Section 10. Нужна QA-сессия с реальными устройствами.

После REAL-DEVICE-QA-1:
- MOBILE-FIX-REAL-1A/1B/1C / TELEGRAM-MINIAPP-FIX-1 / LANDING-MOBILE-FIX-1 — только если findings.
- FINAL-BETA-SMOKE-1 — full E2E smoke test перед beta.
- Controlled beta users.

Перед любой code-задачей:
- Прочитать ai-workspace/architecture/comisio-developer-handbook.md + comisio-frontend-architecture.md
- git status / branch dev / inspect / short plan
- Никаких "while I'm here" изменений
- Никаких Prisma schema/migration changes без explicit approval

Полная карта Блока 2: ai-workspace/reports/block-2-visual-structure-summary.md
```

---

**Конец отчёта.** Block 2 запечатан на уровне кода. Block 3 (post-beta) начнётся после REAL-DEVICE-QA-1 + FINAL-BETA-SMOKE-1 + controlled beta.
