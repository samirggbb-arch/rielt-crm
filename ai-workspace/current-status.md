# Текущий статус — Comisio (RieltCRM)

**Снимок:** 2026-06-01
**Назначение:** быстрый старт для нового агента — всё важное в одном месте.

---

## TL;DR — где мы сейчас (2026-06-02)

- **Comisio 2.0 visual rollout + ARCH-REFACTOR-1A→1F завершены.** Frontend architecture stabilized: shared page primitives, ModalShell + 10 modal migration, utils/constants extraction, token unification, UI primitives, CSS split + heavy component extraction + dead-CSS cleanup.
- **`frontend/src/index.css` теперь 50-line import hub.** CSS живёт в `styles/{tokens,base,utilities,primitives,layout,modals}.css` + 9 feature CSS файлов под `features/<feature>/<feature>.css`. Dead modal-shell CSS + `App.css` удалены в 1F.4; последний `#2D5BFF` literal в `.mms-avatar` свапнут на `var(--c-accent)`.
- **Тяжёлые компоненты вынесены:** `CreateDealModal`, `CreatePropertyModal`, `PropertyCard`, `CreateTaskPanel` (последний raw `cm-overlay` мигрирован на ModalShell), `NavGroup`, `MobileMoreSheet`. Все imports обновлены.
- **Architecture / handbook updated:** `comisio-frontend-architecture.md` Section 6.5 описывает новую CSS архитектуру; `comisio-developer-handbook.md` Section 23.2 содержит обновлённый "Add a new /app/* page" recipe.
- **ARCH-REFACTOR-1G.1 ✅ done 2026-06-02:** [`comisio-qa-testing-contracts.md`](architecture/comisio-qa-testing-contracts.md) — 12-flow manual QA runbook, 9-layer API/Zod contract checklist (codifies P0-1 silent-strip lesson), 16 frontend architecture invariants, validation command matrix, staged automation plan 1G.2–1G.7.
- **ARCH-REFACTOR-1G.2 ✅ done 2026-06-02:** 53 new backend Zod contract regression tests (deals 16, properties 16 incl. photos array, clients 13, tasks +8 for UpdateTaskSchema). Total backend tests 214 → 267. All pass.
- **ARCH-REFACTOR-1G.3 ✅ done 2026-06-02:** 25 new backend deals ownership/mapper/route contract tests in `deals.ownership.test.ts`. Pattern reusable for other entities.
- **ARCH-REFACTOR-1G.4 ✅ done 2026-06-02:** 45 ownership tests across clients/tasks/properties + **1 P0 ownership-bypass fix** in tasks `create` (clientId now ownership-checked via `assertClientOwned`); backend 292→337.
- **ARCH-REFACTOR-1G.5 ✅ done 2026-06-02:** 30 new Telegram intake contract tests in `telegram-intake.contract.test.ts`. Locks 8 flow sections: bot auth (`hasBotAccess` + `x-telegram-bot-secret`), `/start` account linking (anti-replay + atomic transaction), `/lead` manual + parsed-lead ownership (user resolved via `findSettingsByChatId`), **3-state AI coin invariant** (charge only on `aiUsed=true`; fallback/no-key/error paths charge 0; race condition leaves `coinsSpent=0`), `parseLeadText` 3-state contract, `spendAiCredits` ledger discipline (all SpendOptions persisted incl. Prisma.Decimal cost fields, atomic anti-race `updateMany`), bot env safety (no hardcoded prod URLs, no secret logging), safe-error wrapper. **No bugs found** — architecture matches documented policy. Backend tests 337 → 367, all pass; build clean.
- **ARCH-REFACTOR-1G.6 ✅ done 2026-06-02:** 26 new AI ledger invariant tests in `backend/test/ai-ledger.contract.test.ts`. Locks 7 sections of `ai-credits.service.ts` mutation paths: spend/refund/monthly_grant/topup/updateLedgerProviderUsage shape, transaction wrapping, anti-race `updateMany`, `Prisma.Decimal` precision, sign discipline, ledger type labels, and audit event discipline. **One inconsistency noted but not fixed (out of scope):** `ensureAiCreditAccount` emits its first-time `monthly_grant` audit log with `category:'ai'` while `grantMonthlyCredits` uses `category:'billing'`; harmonization deferred to a billing-cleanup ticket. Backend tests 367 → **396**, all pass; build clean.
- **ARCH-REFACTOR-1G.7 ✅ done 2026-06-02:** lightweight local pre-deploy automation added: `scripts/pre-deploy.sh` + root script `npm run predeploy:local`. Checks branch `dev`, dirty tree (except known local untracked artifacts), Prisma destructive-command drift, raw `cm-overlay`, imports from feature pages, legacy `#2D5BFF` in app CSS, obvious secret logging, then runs backend tests, backend build, frontend build, and EU gateway HMAC test. No runtime product behavior, Prisma/schema/migrations, Telegram bot runtime, EU gateway runtime, dependencies, Playwright, Husky, CI/CD, or deploy commands changed. **Block 1 (ARCH-REFACTOR-1A→1G) complete.**
- **FLOW-QA-1 ✅ done 2026-06-02 (audit-only):** [`ai-workspace/qa/flow-qa-1-report.md`](qa/flow-qa-1-report.md) — full E2E realtor workflow audit + dead/empty actions + new-user onboarding + auth friction + Telegram/Mini App friction + AI Coins explanation + mobile UX. Baseline `npm run predeploy:local` passed (396 tests, 31 gateway tests, all builds clean). **0 runtime/backend/Prisma/Telegram/gateway changes.** Top P1 findings: (1) bot `/unlink` advertised in `IntegrationsPage` but not implemented; (2) 3 placeholder routes `/app/reports`, `/app/help`, `/app/notifications` shipped in nav; (3) legacy edit/new pages (Deal/Client/Property) still raw Tailwind, not Comisio 2.0 polished; (4) zero onboarding for new realtors (post-signup empty dashboard); (5) AI Coins explanation missing in 5+ surfaces; (6) auth errors generic (string-match parsing on register, swallow-all on login). Recommended order: **FLOW-FIX-1 = DEAD-ACTIONS-1 + AUTH-UX-1 + ONBOARDING-1 + EMPTY-STATES-1 + AI-HINTS-1 + TELEGRAM-UX-1** (all P1, all low-risk, copy-heavy, reinforce each other). Then per-page polish (DEAL-EDIT / CLIENT-EDIT / PROPERTY-EDIT), then MOBILE-PASS-1, then PERF-1 / ADMIN-AI-FINANCE-QA-1.
- **FLOW-FIX-1A ✅ done 2026-06-02:** scoped dead-actions cleanup — (1) bot `/unlink` text matcher added with honest copy «Отключение Telegram выполняется в CRM: Настройки → Интеграции → Telegram. Я не буду обрабатывать эту команду как заявку.» — no backend call, just stops fall-through into AI parser; `/help` matcher added (sends `CONNECTED_TEXT + COMMAND_MENU`). (2) `defaultModules.reports` flipped `true → false` — hides `/app/reports` from desktop analytics nav block + MobileMoreSheet; route stays in router for deep-link safety. (3) Desktop + mobile notification bell buttons removed from `DashboardLayout` (both had fake always-on red dot pointing at placeholder `/app/notifications`). (4) `PropertyEditPage.tsx:200` `alert(getApiErrorMessage(...))` → `setServerError(...)` (one-line swap; `serverError` plumbing already existed). (5) `LandingPage.tsx:448, 925` logo `<a href="#">` → `href="/"`. Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 396/396, gateway 31/31, all builds clean, frontend main chunk **shrunk to 951.60 kB** (was 952.63 kB pre-fix — savings from bell SVG removal). **0 backend / Prisma / AI-ledger / auth / EU-gateway changes.** Files changed: `telegram-bot/src/bot.js`, `frontend/src/components/layout/DashboardLayout.tsx`, `frontend/src/features/properties/pages/PropertyEditPage.tsx`, `frontend/src/features/landing/LandingPage.tsx` + 6 docs.
- **FLOW-FIX-1B / AUTH-UX-1 ✅ done 2026-06-02:** улучшен UX ошибок авторизации без изменений безопасности. Бэкенд: добавлено поле `code` ко всем JSON-ответам с ошибками auth-контроллера и `validate()`-middleware (`code` *добавлен* рядом с существующим `error` — обратная совместимость сохранена; никаких новых статусов или новых сообщений). Стабильные коды: `EMAIL_TAKEN` (409 register), `INVALID_CREDENTIALS` (401 login — **единый код для отсутствующего пользователя и неверного пароля; защита от email-enumeration сохранена**), `RESET_TOKEN_INVALID` / `RESET_TOKEN_EXPIRED` (400 reset; сервис разделён — `findUnique` → INVALID, истёкший — EXPIRED), `INVALID_CURRENT_PASSWORD` / `SERVER_ERROR` (changePassword), `VALIDATION_ERROR` (`validate()` middleware — глобально, аддитивно). Фронт: новый хелпер `getApiErrorCode()` в `frontend/src/api/errors.ts`; `LoginPage`, `RegisterPage`, `ResetPasswordPage`, `ForgotPasswordPage` теперь ветвятся по `code` (fallback: HTTP-статус 401/409/429/5xx/network), все сообщения переведены в человекочитаемые русские формулировки из задачи; ломкий string-match `'already'|'exists'|'duplicate'` в RegisterPage удалён; мёртвая ветка `pending_confirmation` удалена из `authApi.register` (бэкенд не поддерживает email confirmation — ветка была недостижима). Лёгкая навигационная подсказка: при `INVALID_CREDENTIALS` под формой логина показывается «Забыли пароль?» → `/auth/forgot-password`; при `EMAIL_TAKEN` под формой регистрации показывается «Уже есть аккаунт? Войти». Подзаголовок auth-aside дополнен строкой «После входа вы сможете добавить первого клиента или подключить Telegram-бота». ResetPasswordPage теперь показывает явное сообщение вместо немой отправки на `/auth/forgot-password`. **Бэкенд тесты: 396 → 406 (10 новых source-scan тестов в `backend/test/auth.contract.test.ts` — фиксируют каждый код, единый INVALID_CREDENTIALS на оба login-пути, privacy-сохраняющий 200 forgotPassword без `code`, split RESET_TOKEN_*).** Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; frontend bundle 951.60 → 956.08 kB (+4 kB — новые describeXxxError функции + RU копии, ожидаемо). **0 изменений в password hashing, JWT/cookie настройках, auth middleware, ownership, Prisma schema, EU gateway, AI ledger.**
- **FLOW-FIX-1C / ONBOARDING-1 + EMPTY-STATES-1 ✅ done 2026-06-02:** улучшен первый опыт нового пользователя. Dashboard `OnboardingCard` отрефакторен на 3 шага по ТЗ (Подключите Telegram → Добавьте клиента → Создайте сделку); добавлена dismiss-кнопка (✕) + sticky-флаг `localStorage('comisio.onboarding.seen.v1')` (раз скрытый — больше не показывается, даже если работа временно пустая); правило показа: `deals.length === 0 && tasks.length === 0 && !dismissed`. Компонент `EmptyState` расширен опциональным вторым CTA (`secondaryText` + `secondaryHref`/`onSecondaryClick`; ghost-стиль чтобы не конкурировать с primary). Empty-states пересобраны на 5 страницах: **Clients** «Клиентов пока нет» + primary «+ Добавить клиента» + secondary «Подключить Telegram» → `/app/integrations`; **Deals** «Сделок пока нет» + primary «+ Создать сделку» (открывает существующий CreateDealModal) + secondary «Добавить клиента»; **Tasks** «Задач пока нет» + primary «+ Создать задачу» (существующий CreateTaskPanel) + secondary «Перейти к сделкам»; **Properties** «Объектов пока нет» + primary «+ Добавить объект» (без secondary — Avito промоутить нельзя без подключённого аккаунта); **Calendar** «Календарь пока пуст» + primary «+ Создать событие» + secondary «Перейти к задачам». Тексты — точно по ТЗ. Все CTA используют существующие реальные роуты/действия; никаких новых endpoint-ов / API изменений / DB записей / демо-данных / модалок / аналитики / зависимостей. Новый CSS-класс `.dash-onboarding-dismiss` (~15 строк) в `dashboard.css`. Validation `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; frontend bundle 956.08 → **958.17 kB** (+2 kB — ожидаемо: новый dismiss state + расширенный EmptyState + secondary CTAs + RU копии). **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.** Файлы: `EmptyState.tsx`, `DashboardPage.tsx`, `dashboard.css`, `ClientsListPage.tsx`, `DealsKanbanPage.tsx`, `TasksPage.tsx`, `PropertiesListPage.tsx`, `CalendarPage.tsx` + 6 docs.
- **FLOW-FIX-1D / AI-HINTS-1 ✅ done 2026-06-02:** добавлено единое объяснение политики AI Coins. Новый shared компонент `frontend/src/components/comisio/AiCoinExplain.tsx` с двумя вариантами (`card` — glass-карточка с заголовком, `compact` — однострочник с 🪙). Pure-presentational, без state/API/dependencies. Copy матчит политику зафиксированную тестами 1G.5 + 1G.6: «AI Coin списывается только если AI успешно распознал заявку. Если провайдер недоступен, произошла ошибка или сработал fallback-сценарий — списания не будет.» Размещён в 4 surfaces: (1) **DashboardLayout user dropdown coins block** — compact-вариант под балансом, на разделительной линии; не загромождает header. (2) **IntegrationsPage Telegram card** — card-вариант под списком команд бота. (3) **SettingsPage notifications-tab Telegram card (connected branch)** — compact под текстом про уведомления. (4) **SettingsPage Telegram card (disconnected branch)** — compact перед кнопкой подключения, чтобы пользователь увидел политику ДО подключения. **Telegram bot copy:** (a) `/ai_balance` ответ дополнен курсивной строкой про политику в конце; (b) `buildLeadCardLines` fallback-ветка («📝 Черновик по шаблону») — существующая explanatory строка расширена явным «Coin не списан». Lead-intake success-карточка («🤖 Распознано AI») оставлена без изменений — header сам по себе сигнализирует политику. `aiSkipped` ответ («🪙 Недостаточно Comisio Coins») оставлен без изменений — уже корректно объясняет почему AI не сработал. **0 изменений в `spendAiCredits` / `refundAiCredits` / AI ledger / провайдере / EU gateway / лид-парсинге / auth / Prisma.** Validation `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; frontend bundle 958.17 → **959.96 kB** (+1.8 kB — новый компонент + 4 точки внедрения + RU копии, ожидаемо). Source scans clean: `AiCoinExplain` импортирован/используется в 4 surfaces; 0 `#2D5BFF`; `console.log` в bot.js — только legitimate startup-логи (pre-existing, не новые). **FLOW-FIX-1 (parent BL-114) полностью закрыт: 1A + 1B + 1C + 1D ✅.**
- **DEAL-EDIT-POLISH-1 ✅ done 2026-06-02:** legacy `DealEditPage` (628 строк raw Tailwind, `bg-blue-*`/`text-blue-*`/`border-blue-*`/`bg-[#F4F6FB]`/`bg-[#F8FAFF]`) переписан на Comisio 2.0 без изменений бизнес-логики. **Поведение сохранено байт-в-байт**: все API-вызовы (`dealsApi.getById/update/patchStage/createTask/completeTask/rentAction/delete`) с теми же payload-shape; `statusFromStage` business mapping не тронут; `window.prompt('Причина отказа')` и `confirm('Удалить сделку?')` сохранены (замена на ConfirmDialog была бы behavior change вне scope). **Визуально**: страница теперь использует shared primitives — `PageHead` (crumbs «CRM › Сделки › Карточка» + title с inline `StatusBadge`-ами этапа/типа/probability + subtitle с типом+этапом+клиентом + `GlassControlCluster` с back/delete действиями), `KpiStrip` × `KpiCube` (4 ячейки: Сумма / Комиссия / План закрытия / Задачи · показы), `NoticeBanner` (вместо custom `border-red-200 bg-red-50` / `border-emerald-200 bg-emerald-50` тонов). Tabs row + tab bodies перешли на новый `.de-*` namespace (~150 строк добавлено в `features/deals/deals.css`): `.de-shell` glass-card обёртка, `.de-tabs/.de-tab.is-active` с accent-token, `.de-input/.de-textarea` с `--c-accent` focus-ring, `.de-summary-card`, `.de-rent-card` (теперь использует `var(--c-accent-soft)` вместо teal-50), `.de-task-row/.de-task-check.is-done` с green-token, `.de-showing-row` + `StatusBadge` для результата показа (tones: planned→accent, liked→green, not_liked→rose, thinking→violet, offer→indigo), `.de-history-row/.de-history-dot` с accent-token, `.de-stage-btn.is-active`, `.de-rent-action-btn` с `is-positive`/`is-negative` интент-вариантами через зелёный/розовый токены. Loading state теперь `.de-loading` token-based card вместо raw `text-slate-400`. Mobile: page padding 20px, grid вертикально-стэкается ниже 1180px, action row wraps, inputs full-width, no horizontal overflow. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.** Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS bundle +6 kB (новые `.de-*` классы), JS bundle 959.96 → 956.22 kB (−3.7 kB; raw Tailwind в DealEditPage заменён на компактные token-классы). Файлы: `DealEditPage.tsx` (полный rewrite, ~628 → ~676 строк — выросло за счёт JSX-readability с lifted primitives), `deals.css` (+~160 строк новых scope-локальных `.de-*` правил). **Полированные страницы Phase 4: dashboard, deals (kanban + edit), clients (list), tasks, properties (list), calendar, settings, integrations.** Остались legacy: ClientEditPage / ClientNewPage / PropertyEditPage / DealNewPage / PropertyNewPage.
- **CLIENT-EDIT-POLISH-1 ✅ done 2026-06-02:** legacy `ClientEditPage` (397 строк raw Tailwind с **6 хардкод-литералами `[#2D5BFF]`** + custom avatar gradient `from-[#9CB2FF] to-[#4F6BFF]` + хардкод rose/amber/sky/violet/emerald тонами для status/source badges) переписан на Comisio 2.0 без изменений бизнес-логики. **Поведение сохранено байт-в-байт**: все `clientsApi.*` + `dealsApi.getAll` вызовы с теми же payload-shape (saveClient/addComment/deleteClient/createDeal); `?mode=edit` URL search-param pattern сохранён; `isTechnicalEmail` + `cleanEditableNotes` + `visibleCommentLines` + `sourceFor` + `activeDeal` helpers не тронуты; `confirm('Вы уверены?...')` сохранён (замена на ConfirmDialog была бы behavior change вне scope); `addComment` timestamp format `[stamp] text` — байт-в-байт; `CreateDealModal` integration с `defaultClientId` не тронут; phone preservation для `tg:`-prefixed контактов и `tg://user?id=` deeplinks сохранены. **Визуально**: страница теперь использует shared primitives — `PageHead` (crumbs «CRM › Клиенты › Карточка» + title с inline `StatusBadge`-ами для статуса и источника + subtitle с phone/email/status + `GlassControlCluster` с back/edit/delete actions; 3-dot menu заменён на explicit «Удалить» danger-button — функционально эквивалентно), `KpiStrip × KpiCube` × 4 (Статус / Бюджет / Сделки / Ближайший этап), `StatusBadge` (status tones: Hot→rose, Warm→amber, Cold→slate, Closed→green; source tones: Telegram/ЦИАН→cyan, Авито→accent, Рекомендация→amber, Звонок→violet, CRM→slate), `NoticeBanner` (вместо custom `border-rose-200 bg-rose-50` error блока). Tabs row + tab bodies перешли на новый `.ce-*` namespace (~140 строк добавлено в `features/clients/clients.css`): `.ce-shell` glass-card, `.ce-tabs/.ce-tab.is-active` с accent-token, `.ce-aside-card` с token-based avatar gradient (`var(--c-accent)` + `var(--c-accent-2)` вместо хардкод hex), `.ce-info-row`/`.ce-info-label`/`.ce-info-value`, `.ce-tg-link` с accent-color, `.ce-link-btn` + `is-tg` вариант с cyan-токенами (для tel/tg deeplinks), `.ce-input`/`.ce-textarea` с accent focus-ring и `.is-readonly` вариантом для tg-locked поля, `.ce-deal-row` (token-based с accent-hover, replacing `text-[#2D5BFF]` stage label), `.ce-comment-row`, `.ce-history-row/.ce-history-dot` (accent-token вместо `bg-[#2D5BFF]`), `.ce-empty` (вместо local `Empty` helper с `bg-[#2D5BFF]` action button), `.ce-loading` (token-based card вместо raw `text-slate-500`). Mobile: page padding 20px, grid вертикально-стэкается ниже 1180px, inputs full-width, deal-row grid 4-col на 720+ → 1-col ниже. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.** Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS bundle 201.13 → **206.40 kB** (+5.3 kB новые `.ce-*` правила), JS bundle 956.22 → 955.35 kB (**−0.87 kB** — raw Tailwind в ClientEditPage заменён на token-классы). Файлы: `ClientEditPage.tsx` (полный rewrite ~397 → ~509 строк за счёт JSX-readability с lifted primitives), `clients.css` (+~140 строк новых scope-локальных `.ce-*` правил). **Полированные deep-страницы Phase 4: DealEditPage ✅ + ClientEditPage ✅. Остался: PropertyEditPage.**
- **PROPERTY-EDIT-POLISH-1 ✅ done 2026-06-03:** legacy `PropertyEditPage` (563 строки raw Tailwind с 5 `blue-Tailwind` references + hero `bg-gradient-to-br from-blue-100 via-slate-100 to-indigo-100` + хардкод `STATUS_BADGES` map с Tailwind строками + `bg-emerald-500` activity dot + `bg-white` page background) переписан на Comisio 2.0 без изменений бизнес-логики. **PropertyForm + PhotoUpload компоненты не тронуты** — оборачивающая card-обёртка `.pe-edit-card` стилизована, но props/контракт PropertyForm `(initial, onSubmit, onCancel, onDelete, isSubmitting, isDeleting, submitLabel, serverError)` сохранён байт-в-байт. **Поведение сохранено байт-в-байт**: все `propertiesApi.*` + `avitoApi.*` вызовы с теми же payload-shape (включая `photos.map((p) => ({ storagePath: p.storagePath, publicUrl: p.publicUrl }))` mapping в `handleSubmit` и `handleStatus`); 4 tabs (overview/edit/photos/activity) с той же логикой `setTab`; `?avitoConnected=1` / `?avitoError` URL OAuth-redirect handling без изменений; `confirm('Удалить объект?...')` сохранён (замена была бы behavior change вне scope); все Avito-flows (connect/disconnect/publish/sync/stats/import) с теми же handlers и API-payloads. **Визуально**: страница теперь использует shared primitives — `PageHead` (crumbs «CRM › Объекты › Карточка» + title с inline `StatusBadge`-ами статуса и типа объекта + subtitle с типом/статусом/ценой + `GlassControlCluster` с back/edit/import/delete actions), `KpiStrip × KpiCube × 4` (Цена / Площадь / Цена за м² / Фото), `StatusBadge` (status tones: draft→slate, active→green, reserved→amber, sold→slate, archived→slate; type badge accent-tone), `NoticeBanner` (вместо custom `border-red-200 bg-red-50` / `border-emerald-200 bg-emerald-50` тонов — consolidated banner с автоматическим выбором тона по приоритету `serverError` → err / иначе ok). Tabs row + tab bodies перешли на новый `.pe-*` namespace (~180 строк добавлено в `features/properties/properties.css`): `.pe-hero-card` + `.pe-hero` с token-based gradient placeholder (`var(--c-accent-soft)` → `var(--c-glass)` → `var(--c-surface-2)`) вместо `from-blue-100 via-slate-100 to-indigo-100`, `.pe-hero-meta` glass overlay, `.pe-aside-card` + `.pe-status-grid/.pe-status-btn.is-active` с accent-token (вместо `border-blue-200 bg-blue-50 text-blue-700`), `.pe-stat` для room/bath metrics, `.pe-tabs/.pe-tab.is-active` с accent underline (вместо `border-blue-600 text-blue-600`), `.pe-overview-card` + `.pe-card-title` + `.pe-detail-row`, `.pe-avito-card` композит с `.pe-avito-connected` (green-token) + `.pe-avito-publication` + `.pe-avito-stats-grid`, `.pe-edit-card` glass shell, `.pe-photos-grid` + `.pe-photo-tile` (responsive 2→3→4 col), `.pe-activity-list` + `.pe-history-row/.pe-history-dot` + `.is-success` вариант с green-token (вместо `bg-blue-600` + `bg-emerald-500`), `.pe-activity-hint`, `.pe-empty`, `.pe-loading`. Mobile: page padding 20px, top-grid стэкается ниже 1100px, hero высота 200px на мобайле, overview/photos grids responsive (2→3→4 col), все inputs/кнопки full-width в узких контейнерах. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / PropertyForm / PhotoUpload изменений.** Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS bundle 206.40 → **211.72 kB** (+5.3 kB новые `.pe-*` правила), JS bundle 955.35 → 953.19 kB (**−2.16 kB** — raw Tailwind в PropertyEditPage заменён на token-классы). Файлы: `PropertyEditPage.tsx` (полный rewrite ~563 → ~573 строки), `properties.css` (+~180 строк новых scope-локальных `.pe-*` правил). **Полированные deep-страницы Phase 4: DealEditPage ✅ + ClientEditPage ✅ + PropertyEditPage ✅ — все три ключевые legacy edit-страницы закрыты.** Остались только NewPages (ClientNew/DealNew/PropertyNew) — отдельные блоки.
- **MOBILE-PASS-1 ✅ done 2026-06-03 (audit-only):** [`ai-workspace/qa/mobile-pass-1-report.md`](qa/mobile-pass-1-report.md) — системный mobile audit всего полированного `/app/*` surface на 390/430/768 px. Метод: code inspection + targeted CSS scans + browser devtools simulation. Real-device testing на iPhone/Android отложен к follow-up. Baseline `npm run predeploy:local` ✅ (backend 406/406, gateway 31/31, builds clean; Vite >500 kB main chunk warning pre-existing). **0 runtime изменений, 0 backend/Prisma/AI ledger/Telegram/auth изменений.** **0 P0 находок.** Top P2 findings: (M1) tasks `.tk-act-btn` 24×24 ниже WCAG 2.5.5 touch target 44×44; (M2) auth pages dual brand block занимает весь первый экран на 390px — `.auth-brand` aside можно скрыть на <640px; (M6) Vite >500 kB main chunk warning — pre-existing, кандидат для PERF-1. Top P3: (M3) DealsKanbanPage 5-col kanban требует horizontal scroll на 390px — work-by-design, полезно дать hint «Переключите на список»; (M4) Calendar week view horizontal scroll <500px — work-by-design, полезен visual scroll-cue; (M5) Dashboard drag-drop блоков только desktop. NOT TESTED (требуют real-device): (M7) iOS virtual keyboard impact на ModalShell; (M8) PhotoUpload native picker; (M9) Spotlight ⌘K mobile virtual keyboard. DEFERRED: (M10) Telegram Mini App migration — отдельный TELEGRAM-MINIAPP-POLISH-1. Recommended order: **MOBILE-FIX-1A** (P2 batch — touch targets + kanban hint + drag-drop notes) → **AUTH-VISUAL-POLISH-1** (P2, parallel — dual brand hide) → **real-device QA session** → **MOBILE-FIX-1B** (на основе device findings) → PERF-1 → TELEGRAM-MINIAPP-POLISH-1.
- **MOBILE-FIX-1A ✅ done 2026-06-03:** закрыты P2/P3 находки **M1 + M3 + M5** из MOBILE-PASS-1 одним низкорисковым CSS-only batch (+ несколько строк JSX-копий). **M1 (P2, Tasks touch targets):** `.tk-act-btn` mobile size 24×24 → 36×36 + radius 8px + actions gap 4px внутри существующего `@media (max-width: 639px)` в `tasks.css` (теперь align с WCAG 2.5.5 минимум). **M3 (P3, Deals kanban hint):** новый class `.dk-kanban-hint` (`display: none` default, `display: block` на <1024px), copy «Проведите вбок, чтобы увидеть все этапы.» — рендерится только когда `viewMode === 'kanban' && pipelineFilter === 'rent'` (sales-layout не имеет horizontal-scroll). **M5 (P3, Dashboard drag-drop):** grip handle получил explicit `hidden lg:block` (раньше скрывался только de-facto через `group-hover` который не fires на touch); добавлена mobile-only подсказка «Перестановка блоков удобнее на компьютере. На телефоне блоки отображаются в оптимальном порядке.» через новый class `.dash-mobile-hint`. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений; 0 изменений в task/kanban/drag-drop логике; 0 новых зависимостей.** Validation: backend 406/406, gateway 31/31, builds clean; CSS +0.5 kB (211.72 → 212.24 kB), JS +0.45 kB (953.19 → 953.64 kB). Файлы: `tasks.css`, `deals.css`, `dashboard.css`, `DealsKanbanPage.tsx`, `DashboardPage.tsx`. Остались отложенными: M2 → AUTH-VISUAL-POLISH-1, M4 → MOBILE-FIX-1C, M6 → PERF-1, M7/M8/M9 → MOBILE-FIX-1B (после real-device QA), M10 → TELEGRAM-MINIAPP-POLISH-1.
- **AUTH-VISUAL-POLISH-1 ✅ done 2026-06-03:** закрыт **M2 (P2)** из MOBILE-PASS-1 одним CSS-only fix-ом. Добавлен `@media (max-width: 639px)` блок в `auth.css`: `.auth-layout { grid-template-columns: 1fr }` + `.auth-brand { display: none }` + `.auth-form { padding: 24px 16px; min-height: 100vh }`. На <640px aside-блок (logo + 42px h1 + benefits list + `.auth-next-step` + social-proof — суммарно ~600px) скрыт, форма видна сверху. Card-внутренний mini-brand (`<span>comisio</span>` + `<h1>Вход</h1>` / `<h1>Регистрация</h1>` в LoginPage / RegisterPage) — единственный brand-идентификатор на мобайле. Затронуты: **LoginPage** + **RegisterPage** (используют `.auth-layout`); ForgotPasswordPage + ResetPasswordPage — без изменений (они уже используют centered Tailwind card без aside). **0 JSX-изменений, 0 backend / Prisma / AI ledger / auth controller / service / validators / JWT / cookies / hashing изменений.** Все стабильные backend error codes (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_*) и `getApiErrorCode` / `describeXxxError` helpers из AUTH-UX-1 — preserved байт-в-байт (verified 16 references). Pre-existing `text-blue-600` Link hover states (5 hits в auth pages) — carry-over tech debt, out of scope per ТЗ. Validation: backend 406/406, gateway 31/31, builds clean; CSS 212.24 → 212.38 kB (+0.14 kB — один media query block); JS 953.64 kB unchanged. Файл: `auth.css` (+~10 строк). **MOBILE-PASS-1 score: закрыты M1+M2+M3+M5 (4 из 6 mobile-actionable находок); остались M4 → MOBILE-FIX-1C, M6 → PERF-1, M7/M8/M9 → MOBILE-FIX-1B после device QA, M10 → TELEGRAM-MINIAPP-POLISH-1.**
- **MOBILE-FIX-1C ✅ done 2026-06-03:** закрыт **M4 (P3)** из MOBILE-PASS-1 одним CSS-only fix-ом + минимальным JSX-изменением в WeekView. Новый class `.cal-week-hint` в `calendar.css` (display: none default → display: block на <640px); в `WeekView.tsx` обёрнут return в Fragment + добавлен `<p className="cal-week-hint" role="note">Проведите вбок, чтобы увидеть всю неделю.</p>` как первый сибблинг ПЕРЕД `.cal-week-shell` (НЕ внутри shell — shell имеет `height: 640px` flex column, hint внутри сжал бы time grid). Месячный view не показывает hint (он живёт внутри WeekView). **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений; 0 изменений в calendar data logic / event generation / view switch / CreateEventModal / GoogleSyncModal.** Pre-existing `bg-blue-500`/`bg-blue-400` в `utils.ts` priority color map (3 hits) — carry-over tech debt, NOT introduced; out of scope per ТЗ. Validation: backend 406/406, gateway 31/31, builds clean; CSS 212.38 → 212.54 kB (+0.16 kB), JS 953.64 → 953.82 kB (+0.18 kB). Файлы: `calendar.css`, `WeekView.tsx`. **MOBILE-PASS-1 score: закрыты M1+M2+M3+M4+M5 = 5 из 6 actionable находок. Остались только M6 → PERF-1, M7/M8/M9 → MOBILE-FIX-1B после device QA, M10 → TELEGRAM-MINIAPP-POLISH-1.**
- **MOBILE-FIX-1B (audit-only / code-deep review) ✅ done 2026-06-03 — частично закрыт:** [`ai-workspace/qa/mobile-real-device-qa-report.md`](qa/mobile-real-device-qa-report.md). Real-device session на iPhone/Android **не выполнена** — нет доступа к реальным устройствам у исполнителя; отложена к explicit follow-up. Вместо этого проведён **глубокий code-deep review** трёх NOT TESTED областей MOBILE-PASS-1 (M7 ModalShell+keyboard, M8 PhotoUpload, M9 Spotlight) + Mini App scope. Baseline `npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean. **0 runtime изменений в этом блоке** (per spec default — фиксы только при explicit user approval после device session). **Главная находка — U1 (P1, CODE-CONFIRMED):** PhotoUpload remove ✕ button использует `opacity-0 group-hover:opacity-100` — на touch-устройствах `group-hover` не fires → **кнопка удаления фото полностью невидима на мобайле**. Точно тот же паттерн что MOBILE-FIX-1A починил для dashboard drag-grip (M5). **Не требует real-device verification** — видно в коде. Fix — 1-line className change. Прочие find: K1 (P1 hypothesis — `100vh`/`92vh` ModalShell не учитывает iOS virtual keyboard, footer уходит под клавиатуру); U2 (P2 — нет `capture` attr для direct camera); U3 (P2 — `URL.createObjectURL` без revoke); S1 (P2 — same vh issue в Spotlight); M10 (Mini App deferred). **Recommended fix blocks:** MOBILE-FIX-1B.2-trim (закрыть только U1 fast-track — не требует device) → real-device QA session → MOBILE-FIX-1B.1 (K1 dvh) + 1B.3 (S1) + остальное targeted после device.
- **MOBILE-FIX-1B.2-trim ✅ done 2026-06-03:** закрыт code-confirmed P1 U1 из MOBILE-FIX-1B audit одним className-change в `PhotoUpload.tsx:126-135`. Remove ✕ button className: `opacity-0 group-hover:opacity-100` → `opacity-100 lg:opacity-0 lg:group-hover:opacity-100` — кнопка теперь видна на touch (<1024px), hover-reveal паттерн сохранён на desktop. Размер 20×20 → 32×32 (WCAG 2.5.5 incremental). Position `-top-1.5 -right-1.5` → `-top-2 -right-2` для визуального баланса. Glyph `text-xs` → `text-sm`. Добавлен `shadow-sm` + `aria-label="Удалить фото"`. **PhotoUpload контракт сохранён байт-в-байт:** `UploadedPhoto` interface, props (`photos`/`onChange`/`maxPhotos`/`maxSizeMb`), `removePhoto`/`uploadFiles`/`handleFiles` handlers, storage mapping (`{storagePath, publicUrl}`), drag-drop, validation, consumers (`CreatePropertyModal`/`PropertyEditPage`) — ничего не тронуто. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений; 0 изменений в propertiesApi payload.** Validation: backend 406/406, gateway 31/31, builds clean; CSS 212.54 → 212.61 kB (+0.07 kB), JS 953.82 → 953.88 kB (+0.06 kB). Файл: `PhotoUpload.tsx` (1 line change). **Все code-confirmed P1 mobile bugs из MOBILE-PASS-1+MOBILE-FIX-1B audits закрыты** (M1/M2/M3/M4/M5/U1). Остались только hypotheses требующие real-device verification: K1/U2/U3/U4/S1/S2/M10 + pre-existing M6/PERF-1.
- **PERF-1 ✅ done 2026-06-03:** route-level code splitting в `frontend/src/router/index.tsx`. 18 page imports переведены на `React.lazy(() => import('...'))` + `<Suspense fallback={<RouteFallback />}>` (Russian aria-label «Загрузка раздела», простой crystal-blue spinner). **Lazy:** Dashboard, Clients×3, Deals×3, Properties×3, Calendar, Tasks, Settings, Integrations, Admin, TelegramLayout + 5 `/tg/*` страниц. **Eager:** Landing, 4 auth страницы, DashboardLayout shell, inline placeholders Reports/Help/Notifications. **Никаких изменений в page exports, route paths, PrivateRoute/AdminRoute guards, redirects, layout nesting, auth/API логике.** **Результат сборки:** main chunk **953.88 → 581.71 kB** (−372 kB, −39%); gzip **258.40 → 175.49 kB** (−83 kB, −32%). Появилось 22 отдельных route chunk-а (AdminPage 60.74 kB, DashboardPage 37.28 kB, SettingsPage 30.30 kB и т.д.). **Vite warning >500 kB остаётся** — оставшаяся масса в main: shared vendor (React + react-dom + react-router-dom + axios + i18next + react-i18next + zod + react-hook-form + zustand) + Landing + Auth + Layout (eager). **PERF-2 кандидат** (manualChunks vendor split в `vite.config.ts`) — отложен, требует отдельной оценки; warning не fatal, predeploy ✅. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений; 0 новых зависимостей.** Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean; CSS 212.61 → 212.66 kB (+0.05 kB — фон лоадера). Файл: `frontend/src/router/index.tsx` (полная переписка структуры импортов, без логики). **M6 из MOBILE-PASS-1 закрыт.**
- **PERF-2 ✅ done 2026-06-03:** vendor manualChunks split в `frontend/vite.config.ts`. Добавлен `build.rollupOptions.output.manualChunks` с id-based matching по `/node_modules/<pkg>/`. **3 vendor chunk-а:** `react-vendor` (react + react-dom + react-router-dom + react-router + scheduler), `forms-vendor` (react-hook-form + @hookform/resolvers + zod), `i18n-vendor` (i18next + react-i18next). Axios + zustand остались в main — маленькие, везде используются. Recharts — dead code, не в bundle. **Результат сборки** (vs post-PERF-1):
  - Main `index`: **581.71 → 193.93 kB (−387 kB, −67%)**; gzip **175.49 → 54.84 kB (−120 kB, −69%)**
  - `react-vendor`: 247.76 kB / gzip 78.58 kB
  - `forms-vendor`: 99.81 kB / gzip 29.68 kB
  - `i18n-vendor`: 47.81 kB / gzip 15.61 kB
  - **Vite >500 kB warning УСТРАНЕН** — все chunks под 500 kB (largest = react-vendor 247.76 kB). M6 полностью закрыт.
  - 22 route chunk-а из PERF-1 сохранены (тот же state).
  - CSS не изменился (212.66 kB).
  - HTML 1.81 → 2.06 kB (+0.25 kB — Vite добавил `<link rel="modulepreload">` для 3 новых vendor chunks).
  
  **Cumulative impact PERF-1+PERF-2:** main JS **953.88 kB → 193.93 kB (−760 kB, −80%)**; gzip **258.40 → 54.84 kB (−203 kB, −79%)**. Vendor чанки теперь cacheable отдельно — react/forms/i18n не инвалидируются при изменениях app кода (огромный win для CDN/SW caching и repeat visits). **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / route paths / page code / business logic / dependency изменений.** Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, warning eliminated. Файл: `frontend/vite.config.ts` (+`build.rollupOptions.output.manualChunks` блок). **M6 окончательно закрыт; PERF backlog исчерпан.**
- **BLOCK-2-ROADMAP-SYNC ✅ done 2026-06-03 (docs-only):** нормализована карта Блока 2 во всех планнинг-доках. Исходный план был верхнеуровневой картой из 4 пунктов (2.1 FLOW-QA / 2.2 MOBILE-PASS / 2.3 PROPERTY-QUICKVIEW / 2.4 VISUAL-BUG-PASS); после реальной QA он раскрылся в 11+ подблоков — это не отклонение, а декомпозиция. Добавлены: единая нормализованная структура Блока 2 в `product-roadmap.md` + `next-execution-plan.md`; короткая сводка тут; 5 новых backlog rows для follow-up candidates (BL-128 REAL-DEVICE-QA-1 / BL-129 AUTH-LINKS-POLISH-1 / BL-130 CALENDAR-COLORS-POLISH-1 / BL-131 CONFIRM-DIALOG-ADOPTION-1 / BL-132 NEW-PAGES-POLISH-1 / BL-133 TELEGRAM-MINIAPP-POLISH-1). **0 runtime / backend / Prisma / AI ledger / Telegram / EU gateway / auth / payload / dependency изменений.**
- **PROPERTY-QUICKVIEW-1 ✅ done 2026-06-03:** Блок 2.3 закрыт. Новый read-only компонент `frontend/src/features/properties/components/PropertyQuickView.tsx` на ModalShell — клик по PropertyCard (grid view) или по `.pr-row` (list view) теперь открывает PropertyQuickView вместо прямого navigate на PropertyEditPage. **Контракт сохранения:** `PropertyCard` НЕ тронут (props, edit `<Link>` с `stopPropagation`, delete button — байт-в-байт); `propertiesApi.getAll/create/update/delete` без изменений; PhotoUpload не тронут; CreatePropertyModal не тронут; PropertyEditPage не тронут; route paths без изменений; никаких новых API/payload/Prisma/dependency. **Состав QV:** address как title; subtitle = `StatusBadge` (rent-aware tone) + TYPE_LABELS + категория; hero (thumbnail или house-icon fallback + photo-count badge); 4-up metric grid (Цена / Площадь / Цена за м² / Фото); details list (Адрес / Категория / Тип / Состав / Статус / Обновлено); description если present. Footer: «Закрыть» + «Открыть карточку →» (navigate `/app/properties/:id`). **Read-only:** ни редактирования, ни PhotoUpload, ни Avito-actions, ни CreateDeal-from-property (defer — нет `defaultPropertyId` на `CreateDealModal`, нужен отдельный блок для full property→deal flow). Никакого extra API fetch — list item Property содержит все нужные поля. **Source scans clean:** PropertyQuickView/pqv-/selectedProperty refs ok; никаких новых `#2D5BFF`/bg-blue/console.log/href=#; никаких cross-feature page-imports. Pre-existing blue-Tailwind в PropertyForm/CreatePropertyModal — carry-over tech debt, out of scope. **Bundle:** CSS 212.66 → 214.49 kB (+1.83 kB `.pqv-*`); PropertiesListPage chunk 22.32 → 26.89 kB (+4.57 kB — PropertyQuickView правильно bundled в lazy route chunk, не в main); main `index` unchanged 193.93 kB. Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no warnings. Файлы: `PropertyQuickView.tsx` (new, ~180 строк), `properties.css` (+~110 строк `.pqv-*`), `PropertiesListPage.tsx` (+1 import, +1 useState, 2 navigate→setSelectedProperty swaps, +1 conditional render = 4 minimal edits). **MODAL-FIRST principle для всех 5 сущностей теперь complete:** Deal ✅, Client ✅, Task ✅, Showing ✅, Property ✅.
- **CREATE-DEAL-FROM-PROPERTY-1 ✅ done 2026-06-03:** small follow-up к PROPERTY-QUICKVIEW-1 — закрыт BL-135. **CreateDealModal расширен** опциональным `defaultPropertyId?: string` prop (по аналогии с уже существующим `defaultClientId`); в load `useEffect` добавлено: если `defaultPropertyId` передан AND содержится в `propertiesRes.data`, выбирается preselected property + auto-fill amount из него; иначе — fallback на существующее поведение «first property». Dependency array `[defaultClientId]` → `[defaultClientId, defaultPropertyId]`. **PropertyQuickView расширен:** `useState` для `createDealOpen`, новая кнопка «Создать сделку» в footer (между «Закрыть» и «Открыть карточку →»; тот же `dm-btn dm-btn-ghost` стиль что в ClientQuickView), conditional render `<CreateDealModal defaultPropertyId={property.id} onClose={...} onCreated={...} />` — паттерн идентичен ClientQuickView/DealQuickView nested-modal flow. **ModalShell module-level `modalStack`** корректно обрабатывает nested topmost ESC/backdrop (per architecture docs § Modal architecture) — PropertyQuickView остаётся открытым позади CreateDealModal. **Контракт сохранения:** существующие callers `CreateDealModal` (DashboardPage, DealsKanbanPage, ClientEditPage, ClientQuickView) — без изменений, опциональный prop не ломает; existing `defaultClientId` flow байт-в-байт; deals payload shape без изменений (используется existing `propertyId` поле); никаких изменений в dealsApi / propertiesApi / PropertyEditPage / PropertyCard / PhotoUpload / CreatePropertyModal / backend / Prisma / AI ledger / Telegram / auth / dependencies. Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warnings. **Bundle:** CSS unchanged 214.49 kB; PropertiesListPage chunk 26.89 → 27.25 kB (+0.36 kB); main `index` 193.93 → 197.19 kB (+3.26 kB — CreateDealModal теперь shared между 5+ chunks: DashboardPage, DealsKanbanPage, ClientEditPage, ClientQuickView, PropertyQuickView, и Rollup hoist-ит его в main shell вместо дублирования). Файлы: `CreateDealModal.tsx` (+1 prop, +6 строк в load effect), `PropertyQuickView.tsx` (+1 import, +1 useState, Fragment wrap, +1 footer button, +1 conditional render). **MODAL-FIRST + cross-entity actions complete:** Client → +Сделка (existing) теперь зеркалируется Property → +Сделка.
- **Блок 2 statuses (normalized):** 2.1 FLOW-QA + FLOW-FIX-1A..D ✅; 2.2 MOBILE-PASS-1 + MOBILE-FIX-1A/1C/1B audit/1B.2-trim + AUTH-VISUAL-POLISH-1 ✅ (real-device verification ещё pending); **2.3 PROPERTY-QUICKVIEW-1 ✅**; 2.4 DEAL/CLIENT/PROPERTY-EDIT-POLISH ✅ (остальной visual polish — P3); 2.5 PERF-1 ✅; 2.6 PERF-2 ✅; 2.7 TELEGRAM-MINIAPP-POLISH-1 ⬜ future. **Performance:** main JS 953→194 kB (−80%), Vite warning УСТРАНЕН. **MODAL-FIRST:** все 5 сущностей закрыты (Deal/Client/Task/Showing/Property).
- После PROPERTY-QUICKVIEW-1 → **organize real-device QA session** (для K1/U2/U3/U4/S1/S2/M10) → MOBILE-FIX-1B.1/1B.3 + 1B.2 expanded после device → TELEGRAM-MINIAPP-POLISH-1 → New-pages polish → CONFIRM-DIALOG-ADOPTION-1 → AUTH-LINKS-POLISH-1 / CALENDAR-COLORS-POLISH-1 → ADMIN-AI-FINANCE-QA-1 → AI foundation → growth (SEO + referral). **Реальный physical device QA всё ещё не выполнен** — это честно открытый блок.

---

## Где мы сейчас

**Production (`main` → `comisio.ru`):** LIVE ✅  
**Staging (`dev` → `test.evometr.ru`):** работает параллельно.  
**Тесты:** 214/214 pass. Builds: backend ✅, frontend ✅.  
**Текущая ветка разработки:** `dev`

---

## Production — верифицировано 2026-05-29

| Проверка | Результат |
|---|---|
| `https://api.comisio.ru/api/health` | ✅ 200 `{"status":"ok","uptime":...}` |
| `https://comisio.ru` | ✅ 200 frontend SPA |
| `https://www.comisio.ru` | ✅ 200 |
| `https://comisio.ru/tg/auth` | ✅ 200 Mini App shell |
| `https://ai-gateway.evometr.ru/health` | ✅ 200 `{"status":"ok","ts":"..."}` |
| Telegram `/start RIELT-XXXXX` | ✅ аккаунт линкуется |
| Mini App открывается из Telegram | ✅ данные/сделки видны |
| Telegram bot кнопки работают | ✅ |
| AI Finance (Admin) | ✅ реализован, на staging проверен |

---

## Рабочие домены и роутинг

| URL | Что открывается |
|---|---|
| `https://comisio.ru` | Frontend SPA (CRM) |
| `https://www.comisio.ru` | Frontend SPA (CRM) |
| `https://api.comisio.ru` | Backend API (Express, порт 5001) |
| `https://api.comisio.ru/api/health` | Health check |
| `https://comisio.ru/tg/auth` | Telegram Mini App |
| `https://ai-gateway.evometr.ru` | EU AI Gateway (Fastify + Caddy) |

**Не используется:** `app.comisio.ru` — DNS запись существует но не является primary.  
**Первичный app URL:** `https://comisio.ru` (не `app.comisio.ru`).

---

## Архитектура

```
User (Browser)
    │
    ├─ https://comisio.ru      ──► Traefik → backend:5001 (serves frontend SPA)
    │
    ├─ https://api.comisio.ru  ──► Traefik → backend:5001 (/api/* routes)
    │
    └─ Telegram bot             ──► api.comisio.ru/api (CRM_API_URL)
                                         └─ AI route → EU gateway → Anthropic

EU AI Gateway (ai-gateway.evometr.ru)
    ├─ HMAC-SHA256(secret, timestamp + "." + rawBody)
    ├─ Header: x-gateway-timestamp
    ├─ Anti-replay: 5-минутное окно
    └─ Caddy: TLS termination + reverse proxy → Fastify :3001

Production server: 217.18.60.125 (Timeweb, Coolify)
EU AI Gateway: evometr.ru VPS (отдельный)
```

### Два AI spend-path (оба работают)

```
Telegram сообщение
    ├─ /lead flow ──► telegram.service.ts → parseLeadTextFromTelegram → spendAiCredits
    └─ свободный текст ──► ai-intake.service.ts → parseIntakeMessage → spendAiCredits
```

Каждый spend записывает: `providerCostUsd`, `providerCostRub`, `durationMs`, `callStatus`.

### Coin spend инварианты

| Ситуация | aiUsed | Coins | callStatus |
|---|---|---|---|
| Provider success | true | -1 | 'success' |
| No API key / fallback | false | 0 | 'fallback' |
| Provider exception | false | 0 | 'error' |

---

## Критические gotchas из production rollout

### 1. Telegram-bot CRM_API_URL обязательно включает `/api`

```
ПРАВИЛЬНО:  CRM_API_URL=https://api.comisio.ru/api
НЕПРАВИЛЬНО: CRM_API_URL=https://api.comisio.ru
```

Без `/api` суффикса бот вызывает `/telegram/bot/link` вместо `/api/telegram/bot/link` → 404 → silent fail.

### 2. Telegram-bot CRM_APP_URL — отдельная переменная для Mini App

```
CRM_APP_URL=https://comisio.ru
```

`getAppUrl()` в bot.js проверяет `CRM_APP_URL` первым. Без неё Mini App ссылки генерируются как `https://api.comisio.ru/tg/auth` (работает, но неправильный домен).

### 3. Telegram-bot → Telegram API timeout (node:22-alpine + Docker network)

**Симптом:** `UND_ERR_CONNECT_TIMEOUT attempted addresses: 149.154.166.110:443, 2001:67c:4e8:f004::9:443`

**Причина:** Alpine/musl возвращает оба A+AAAA record для `api.telegram.org`; undici 6.x (Node 22) пробует оба через Happy Eyeballs; если Docker-сеть production-окружения изолирована — оба timeout.

**Решение:**
- Добавить telegram-bot в сеть `coolify` в Coolify UI (основной fix)
- И/или добавить env: `NODE_OPTIONS=--dns-result-order=ipv4first` (protection in depth)

### 4. drainPendingUpdates() на старте — сообщения во время редеплоя теряются

По дизайну (см. bot.js). После редеплоя нужно отправить `/start RIELT-XXXXX` **заново** — старое сообщение уже дренировано.

### 5. CSP connectSrc содержит hardcoded `https://*.evometr.ru`

В `backend/src/app.ts` строка 38 — staging wildcard живёт в production CSP. Не блокирует работу, но стоит убрать в рамках CRM-UX-1 или отдельным PR.

### 6. Pending migration была применена через Coolify

Migration `20260528170030_add_ai_usage_duration_status` (durationMs + callStatus) применена на production через `prisma migrate deploy`. Coolify подтвердил: "No pending migrations to apply."

---

## Telegram-bot production env (без секретов)

```
NODE_ENV=production
CRM_API_URL=https://api.comisio.ru/api
CRM_APP_URL=https://comisio.ru
TELEGRAM_BOT_TOKEN=<present>
TELEGRAM_BOT_SECRET=<present, matches backend>
NODE_OPTIONS=--dns-result-order=ipv4first  ← добавлено для стабильности
```

---

## Команда для ручной верификации AI ledger на production

Запустить внутри backend-контейнера (не печатает секреты):

```bash
docker exec <backend-container> node -e "
const { PrismaClient } = require('/app/backend/node_modules/@prisma/client')
const p = new PrismaClient()
p.aiUsageLedger.findFirst({
  where: { type: 'usage', callStatus: 'success' },
  orderBy: { createdAt: 'desc' },
  select: {
    id: true, createdAt: true, callStatus: true,
    provider: true, model: true,
    inputTokens: true, outputTokens: true,
    providerCostUsd: true, providerCostRub: true,
    durationMs: true, creditsDelta: true
  }
}).then(r => console.log(JSON.stringify(r, null, 2))).finally(() => p.\$disconnect())
"
```

Ожидаемый результат: строка с `callStatus:'success'`, `provider:'anthropic'`, непустыми токенами и стоимостью.

---

## Следующие задачи

| Приоритет | Код | Задача | Срок |
|---|---|---|---|
| ✅ done | ARCHITECTURE-AUDIT-1 | Read-only архитектурный аудит — дубли, файлы >500 строк, CSS-зоны, modal stack, API contracts | 2026-05-31 |
| ✅ done | ARCH-REFACTOR-1A | Shared page primitives (PageHead/GlassControlCluster/KpiStrip/KpiCube/InsightBanner/FilterTabs/ViewSwitch) — 7 страниц мигрированы | 2026-06-01 |
| ✅ done | ARCHITECTURE-DOCS-1 | `comisio-frontend-architecture.md` — frontend architecture rules + refactor roadmap + agent execution protocol | 2026-06-01 |
| ✅ done | DEV-HANDBOOK-1 | `comisio-developer-handbook.md` — practical codebase guide (repo map, local setup, env vars, workflows, debugging, QA checklist) | 2026-06-01 |
| ✅ done | ARCH-REFACTOR-1B | ModalShell + stack-aware topmost behavior + ConfirmDialog/ActionSheet exports + z-index ladder; все 10 целевых модалов мигрированы (GoogleSync, CreateEvent, ScheduleShowing, CreateTask, 4 QuickViews, CreateDeal, CreateProperty) | 2026-06-01 |
| ✅ done | ARCH-REFACTOR-1C | Утилиты и константы: `utils/{money,numbers,text,date}.ts` + feature `constants.ts` для deals/clients/tasks/properties | 2026-06-01 |
| ✅ done | ARCH-REFACTOR-1D | Token unification — app shell `#2D5BFF` user-facing usage removed; legacy CSS literal `.mms-avatar` swapped в 1F.4 | 2026-06-01 |
| ✅ done | ARCH-REFACTOR-1E | UI primitives — StatusBadge + NoticeBanner canary migrated; EmptyInline/LiquidCard/LiquidRow/Pagination/CopyableToken/FormField/Toggle exported | 2026-06-01 |
| ✅ done | ARCH-REFACTOR-1F | CSS / page split — `index.css` → import hub; 6 styles/* + 9 features/* CSS files; extracted CreateDealModal/CreatePropertyModal/PropertyCard/CreateTaskPanel/NavGroup/MobileMoreSheet; dead modal CSS + App.css removed | 2026-06-02 |
| ✅ done | ARCH-REFACTOR-1G | 1G.1 ✅ QA contracts; 1G.2 ✅ Zod tests; 1G.3 ✅ deals ownership; 1G.4 ✅ clients/tasks/properties + P0 fix; 1G.5 ✅ Telegram intake; 1G.6 ✅ AI ledger invariants; 1G.7 ✅ local pre-deploy script. Backend 396 tests; backend/frontend builds clean; EU gateway HMAC test included in predeploy. | 2026-06-02 — Block 1 complete |
| ✅ done | FLOW-QA-1 | Audit-only QA отчёт по реальному workflow риэлтора — E2E + dead actions + onboarding + auth + Telegram/Mini App + AI Coins explain + mobile. Артефакт: [`ai-workspace/qa/flow-qa-1-report.md`](qa/flow-qa-1-report.md). Top P1 findings → FLOW-FIX-1 batch (DEAD-ACTIONS-1 + AUTH-UX-1 + ONBOARDING-1 + EMPTY-STATES-1 + AI-HINTS-1 + TELEGRAM-UX-1). 0 runtime changes. | 2026-06-02 (audit-only) |
| ✅ done | FLOW-FIX-1A | Dead-actions cleanup: bot `/unlink` + `/help` text matchers; `defaultModules.reports` flipped to false (hides /app/reports from nav); notification bells removed (desktop + mobile); `PropertyEditPage` `alert()` → `setServerError`; landing `href="#"` → `/`. 0 backend/Prisma/ledger changes. Frontend bundle shrunk 1 kB. | 2026-06-02 |
| ✅ done | FLOW-FIX-1B / AUTH-UX-1 | Стабильные коды auth-ошибок (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED / INVALID_CURRENT_PASSWORD / SERVER_ERROR / VALIDATION_ERROR) на бэкенде + ветвление по `code` на фронте + русские сообщения по ТЗ + лёгкие подсказки («Забыли пароль?» / «Уже есть аккаунт? Войти»). 10 новых source-scan тестов (backend 396 → 406). 0 изменений в hashing / JWT / middleware / Prisma. | 2026-06-02 |
| ✅ done | FLOW-FIX-1C / ONBOARDING-1 + EMPTY-STATES-1 | Dashboard `OnboardingCard` refactored: 3 шага по ТЗ (Telegram → клиент → сделка) + dismiss-кнопка + `localStorage('comisio.onboarding.seen.v1')`. `EmptyState` расширен secondary CTA. RU copy + dual CTAs обновлены на 5 страницах. 0 backend/Prisma/auth/AI ledger изменений. | 2026-06-02 |
| ✅ done | FLOW-FIX-1D / AI-HINTS-1 | Новый `<AiCoinExplain>` shared component (card + compact варианты) в 4 frontend surfaces + 2 bot copy додавки. Политика «AI Coin списывается только при успешном распознавании». 0 изменений в AI ledger / spendAiCredits / провайдере / парсинге. **FLOW-FIX-1 (BL-114) полностью закрыт.** | 2026-06-02 |
| ✅ done | DEAL-EDIT-POLISH-1 | `DealEditPage` переписан на shared primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~160 строк новых `.de-*` token-based классов в `deals.css`. **Поведение байт-в-байт сохранено**: все API-вызовы, payload-shape, `statusFromStage` mapping, `window.prompt`/`confirm` — без изменений. 0 backend/Prisma/AI ledger/Telegram/auth изменений. | 2026-06-02 |
| ✅ done | CLIENT-EDIT-POLISH-1 | `ClientEditPage` переписан на shared primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~140 строк новых `.ce-*` token-based классов в `clients.css`. 6 хардкод-литералов `#2D5BFF` устранены. **Поведение байт-в-байт сохранено**: все API-вызовы, payload-shape, `?mode=edit` URL, `addComment` timestamp format, `tg://`/`tel:` deeplinks, `confirm` — без изменений. 0 backend/Prisma/AI ledger/Telegram/auth изменений. JS −0.87 kB. | 2026-06-02 |
| ✅ done | PROPERTY-EDIT-POLISH-1 | `PropertyEditPage` (563 строки raw Tailwind с 5 blue-Tailwind references + hero blue-gradient + хардкод `STATUS_BADGES` Tailwind-strings) переписан на Comisio 2.0 primitives (PageHead + KpiStrip + StatusBadge + NoticeBanner + GlassControlCluster) + ~180 строк новых `.pe-*` token-based классов в `properties.css`. **PropertyForm + PhotoUpload не тронуты — оборачивающая `.pe-edit-card` обёртка стилизована, контракт сохранён.** Поведение байт-в-байт (propertiesApi/avitoApi с photos mapping; 4 tabs; OAuth redirect; `confirm`). 0 backend/Prisma/AI ledger/Telegram/auth изменений. JS −2.16 kB. | 2026-06-03 |
| ✅ done | MOBILE-PASS-1 | Audit-only mobile QA всего полированного `/app/*` surface (390/430/768). Метод — code inspection + CSS scans + devtools simulation. Артефакт: [`ai-workspace/qa/mobile-pass-1-report.md`](qa/mobile-pass-1-report.md). 0 P0 находок; 3 P2 (touch targets / auth brand block / Vite bundle warning); 3 P3 (kanban hint / week view scroll cue / dashboard drag-drop); 3 NOT TESTED требуют real-device. 0 runtime изменений. | 2026-06-03 |
| ✅ done | MOBILE-FIX-1A | Закрыты M1 + M3 + M5: tasks `.tk-act-btn` 24→36px (WCAG); DealsKanbanPage mobile hint «Проведите вбок…» (rent kanban only); Dashboard drag-grip `hidden lg:block` + mobile-only note «Перестановка блоков удобнее на компьютере…». 0 backend/Prisma/auth изменений. CSS +0.5 kB, JS +0.45 kB. | 2026-06-03 |
| ✅ done | AUTH-VISUAL-POLISH-1 | Закрыт M2: `@media (max-width: 639px)` в `auth.css` — `.auth-layout` 1-col + `.auth-brand { display: none }` + compact `.auth-form` padding. LoginPage/RegisterPage — aside скрыт на <640px, форма видна сверху. 0 JSX/backend/auth-логики изменений. CSS +0.14 kB, JS unchanged. | 2026-06-03 |
| ✅ done | MOBILE-FIX-1C | Закрыт M4: `.cal-week-hint` CSS (display:none → block на <640px) + WeekView Fragment+`<p>` копия «Проведите вбок, чтобы увидеть всю неделю.» Hint вне `.cal-week-shell` (fixed height). 0 calendar logic/backend/auth изменений. CSS +0.16 kB, JS +0.18 kB. | 2026-06-03 |
| 🔍 partial | MOBILE-FIX-1B | Audit-only — real-device session не выполнена (нет доступа к iPhone/Android); вместо этого глубокий code-deep review M7/M8/M9. **Подтверждён code-confirmed P1 U1:** PhotoUpload remove ✕ button невидим на touch (same pattern что M5). Hypotheses: K1 vh/dvh ModalShell+keyboard, U2/U3 PhotoUpload, S1 Spotlight. M10 Mini App deferred. Артефакт: [`ai-workspace/qa/mobile-real-device-qa-report.md`](qa/mobile-real-device-qa-report.md). 0 runtime изменений. | 2026-06-03 (partial) |
| ✅ done | MOBILE-FIX-1B.2-trim | Закрыт code-confirmed P1 U1: PhotoUpload remove ✕ button className change (touch-visible, hover-only на ≥lg), 20×20 → 32×32 (WCAG), + `aria-label`. PhotoUpload контракт сохранён байт-в-байт. 0 backend/Prisma/auth/payload изменений. CSS +0.07 kB, JS +0.06 kB. | 2026-06-03 |
| ✅ done | PERF-1 | Route-level code splitting через `React.lazy` + `<Suspense>` в `router/index.tsx`. 18 страниц lazy (Dashboard/Clients×3/Deals×3/Properties×3/Calendar/Tasks/Settings/Integrations/Admin/Telegram×6); eager — Landing+Auth+DashboardLayout. **Main chunk 953.88 → 581.71 kB (−39%, gzip −32%)**; 22 новых route chunk-а. Vite >500 kB warning остаётся (vendor + shell), не fatal — PERF-2 кандидат. 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency изменений; 0 изменений в route paths/guards/page exports. | 2026-06-03 |
| ✅ done | PERF-2 | Vendor manualChunks split в `vite.config.ts`: `react-vendor` (react+dom+router+scheduler 247.76 kB), `forms-vendor` (react-hook-form+@hookform/resolvers+zod 99.81 kB), `i18n-vendor` (i18next+react-i18next 47.81 kB). **Main 581.71 → 193.93 kB (−67%, gzip −69%); Vite warning УСТРАНЕН — все chunks <500 kB.** Cumulative PERF-1+PERF-2: main 953.88 → 193.93 kB (−80%). Vendor чанки cacheable отдельно. 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency/page code изменений. | 2026-06-03 |
| ✅ done | BLOCK-2-ROADMAP-SYNC | Docs-only: нормализована карта Блока 2 в product-roadmap + next-execution-plan + completed-work + current-status + backlog (5 новых rows: REAL-DEVICE-QA-1, AUTH-LINKS-POLISH-1, CALENDAR-COLORS-POLISH-1, CONFIRM-DIALOG-ADOPTION-1, NEW-PAGES-POLISH-1, TELEGRAM-MINIAPP-POLISH-1). 0 runtime changes. | 2026-06-03 |
| ✅ done | PROPERTY-QUICKVIEW-1 | Block 2.3 закрыт. Новый `PropertyQuickView.tsx` (read-only, ModalShell) — клик по PropertyCard или `.pr-row` открывает QV вместо navigate. Хедер (address + StatusBadge + type/category), hero photo, 4-up metric grid, details list, description. Footer: «Закрыть» + «Открыть карточку →» → `/app/properties/:id`. PropertyCard/EditPage/CreateModal/PhotoUpload/propertiesApi/avitoApi — байт-в-байт сохранены. CSS +1.83 kB; PropertiesListPage chunk +4.57 kB (PQV в lazy chunk); main unchanged. MODAL-FIRST для всех 5 сущностей now complete (Deal/Client/Task/Showing/Property). | 2026-06-03 |
| ✅ done | CREATE-DEAL-FROM-PROPERTY-1 (BL-135) | Small follow-up: `CreateDealModal` получил `defaultPropertyId?: string` prop (по аналогии с `defaultClientId`); preselect property + auto-fill amount при наличии. PropertyQuickView получил кнопку «Создать сделку» (между «Закрыть» и «Открыть карточку →»), открывающую CreateDealModal nested через ModalShell stack. Existing callers (DashboardPage/DealsKanbanPage/ClientEditPage/ClientQuickView) — без изменений. 0 backend/Prisma/payload/dependency изменений. CSS unchanged; main +3.26 kB (CreateDealModal hoisted в main shell — теперь shared между 5 chunks). | 2026-06-03 |
| **P1** | **REAL-DEVICE-QA-1** | **Организовать iPhone/Android тест для K1/U2/U3/U4/S1/S2/M10 verification → MOBILE-FIX-1B.1/1B.3 + MOBILE-FIX-1B.2 expanded. BL-128.** | **следующий block (recommended)** |
| ✅ done | P0-AUDIT-FIXES | Audit P0 fixes: task-client relation, Spotlight tg: privacy, CreateDealModal Escape/backdrop | 2026-05-31 |
| ✅ done | FOUNDER-LAB-v0.1 | Приватный визуальный sandbox — 8 ползунков, `[data-founder-lab="on"]`, ⌘⇧D | реализован 2026-05-30 |
| ✅ done | CLIENT-QUICKVIEW-1 | Client quick-view modal — MODAL-FIRST (BL-087) | реализован 2026-05-30 (LIQUID-GLASS-1) |
| ✅ done | TASK-QUICKVIEW-1 | Task quick-view/edit modal — MODAL-FIRST (BL-088) | реализован 2026-05-30 (LIQUID-GLASS-1) |
| ✅ done | SHOWING-QUICKVIEW-1 | Showing quick-view/edit modal (BL-089) | реализован 2026-05-31 |
| ✅ done | DASHBOARD-COMPACT-1 | Compact lower dashboard row — leads/showings/recent в одну строку | реализован 2026-05-31 |
| ✅ done | APP-FOOTER-1 | Premium liquid-glass footer across all /app/* pages | реализован 2026-05-31 |
| **P1** | **MOBILE-PASS-1** | **Финальный мобильный пас — все ключевые экраны** | **ближайший sprint** |
| **P1** | **PAGE-POLISH-1** | **Полировка страниц: Сделки, Клиенты, Задачи, Показы** | **ближайший sprint** |
| **P2** | **PROPERTY-QUICKVIEW-1** | **Property quick-view modal (BL-090)** | **после MOBILE-PASS-1** |
| P1 | BETA-ONBOARDING-1 | Empty states, demo data, onboarding flow | после CRM-UX-1 |
| P1 | CRM-AI-1 | AI summaries / next actions внутри карточек CRM | после CRM-UX-1 |
| P1 | AI-REDACTION-1 | PII redaction перед EU gateway (152-ФЗ) | до high-volume prod |
| P1 | SEC-GATEWAY-2 | IP allowlist + firewall + SSH hardening EU VPS | до high-volume prod |
| P2 | CHANNELS-1 | Avito/Cian source architecture | после UI готова |

### CRM-UX-1 выполненные фазы (2026-05-29 — 2026-05-30)

| Фаза | Что сделано | Статус |
|---|---|---|
| Phase 1: Layout | Sidebar удалён; floating pill nav (top, `position:fixed`, `pointer-events` wrapper); z-index лестница (blobs→page→header→backdrop→sidebar→dropdown/bottom-nav→spotlight) | ✅ done |
| Phase 2: Bottom Nav | BottomNav мобильный (4 таба + «Ещё» dropdown); `lg:hidden`; Ещё-меню работает; полная мобильная навигация | ✅ done |
| Phase 3: Dashboard blocks | Перетаскиваемые блоки (HTML5 drag-drop); порядок сохраняется в localStorage `comisio.dashboard.order.v1`; мини-kanban воронка на дашборде | ✅ done |
| Phase 4A: Theme selector | Переключатель тёмной/светлой темы в `Ещё`-меню; CSS tokens; анимации | ✅ done |
| Phase 4A-2: Spotlight | Полный редизайн ⌘K: Apple Spotlight стиль; State A — 5 быстрых действий кружками; State B — вертикальный список результатов; glass/blur панель 700px; новые CSS-классы `spotlight-panel`, `spotlight-searchbar`, `spotlight-quick-actions`, `spotlight-action-circle`, `spotlight-results`, `spotlight-result-row`; сохранены ⌘K/Esc/стрелки/Enter/click-outside | ✅ done |
| Phase 4B-1: Hero | Компактный header дашборда: дата + приветствие + subtitle + Обновить/+Новая сделка справа; чипы `HeroChip` (overdue=rose, tasks=neutral, showings=blue, deals=neutral, stale=amber, pipeline=neutral); `summaryText` из реальных данных | ✅ done |
| Spotlight privacy fix | `isTechnicalEmail`, `formatPhoneForDisplay`, `formatClientSubtitle` в SpotlightSearch.tsx; телефон форматируется +7 XXX XXX-XX-XX; `telegram-...@rieltcrm.local` → «Telegram»; @rieltcrm.local без telegram- скрывается | ✅ done |

### CRM-UX-1 дополнительные фазы (выполнено 2026-05-31)

| Фаза | Что сделано | Статус |
|---|---|---|
| Phase 4C: New Deal modal | Редизайн модала «+Новая сделка» — Comisio glass, spring animation, z-index 200 | ✅ done |
| Phase 4D: Motion/depth polish | CSS токены, card system, micro-interactions, prefers-reduced-motion guard | ✅ done |
| LIQUID-GLASS-1: Quickviews | Deal Quick View + `ClientQuickView.tsx` + `TaskQuickView.tsx` — modal design system (.dm-*) | ✅ done |
| LIQUID-GLASS-2: Dashboard glass | comisio-card dark mode, mk-col/mk-card, nlc-card/rdc-card glass, showing-row dark | ✅ done |
| LIQUID-GLASS-3: Hard visual pass | `.dash-liquid-card`, `.dlr`/`.dlr-list` cell row system, все 5 блоков, overdue rail | ✅ done |
| SHOWING-QUICKVIEW-1 | `ShowingQuickView.tsx` modal — клик на показ с дашборда, статус update, К сделке → | ✅ done |
| DASHBOARD-COMPACT-1 | Компактная нижняя строка: leads(4) + showings(3) + recent(5) = 12 cols; modal-first кнопки | ✅ done |
| APP-FOOTER-1 | Shared `AppFooter` в DashboardLayout — liquid-glass capsule, Comisio brand, scroll-to-top | ✅ done |

### Comisio 2.0 — визуальный rollout по страницам (выполнено 2026-05-31)

| Код | Страница | Что сделано | Статус |
|---|---|---|---|
| VISUAL-STANDARD-1 | App shell | Founder-approved purple/indigo ambient gradient → `.app-ambient-canvas` на DashboardLayout `<main>`; header/nav визуально соединён с фоном страницы | ✅ done |
| PAGE-POLISH-1A | `/app/deals` | Premium page-head, KPI cubes, AI banner, glass control cluster, liquid kanban/list; long AI-parsed notes clamped в list rows; DealQuickView/CreateDealModal/drag-drop сохранены | ✅ done |
| PAGE-POLISH-1B | `/app/clients` | KPI cubes, AI banner, glass controls, liquid client cards; ClientQuickView, поиск/фильтр/сортировка сохранены | ✅ done |
| PAGE-POLISH-1C | `/app/tasks` | Task KPI cubes, AI banner, grouped task rows, soft overdue treatment; TaskQuickView, status update, CreateTaskPanel сохранены | ✅ done |
| PAGE-POLISH-1D | `/app/integrations` | KPI/status cubes, glass integration cards, категории; Telegram (token reveal) и Avito (OAuth/import/disconnect) поведение сохранено; никаких фейковых интеграций не добавлено | ✅ done |
| PAGE-POLISH-1E | `/app/properties` | KPI cubes, AI banner, grid/list views, property cards с фото/ценой/статусом; CreatePropertyModal, Avito импорт, edit/delete/search/category/status фильтры сохранены | ✅ done |
| PAGE-POLISH-1F | `/app/calendar` | Month/week views сохранены; event chips затокенизированы по type/status; tasks/deals/showings event-loading, CreateEventModal, GoogleSyncModal сохранены; locked white layout → natural scroll | ✅ done |
| PAGE-POLISH-1G | `/app/settings` | 7 табов (profile/security/notifications/modules/team/billing/api) сохранены; Save/password/notifications/modules/team/API key хендлеры сохранены; Telegram token reveal preserved; sensitive token behavior preserved | ✅ done |

**Что унифицировано:** `.app-ambient-canvas` (фон), `dk-page-head` (crumbs + h1 + subtitle), `dk-ctrl-row` (glass action cluster), `dk-kpi-strip` + `dk-kpi-card` (KPI/status cubes), `dk-ai-banner` (insight banner), liquid карточки/строки. Подробности — в `completed-work.md` раздел «Comisio 2.0 Main App Visual Rollout».

### CRM-UX-1 следующие шаги

- Финальный staging-тест Comisio 2.0 → merge в main только после explicit approval владельца продукта
- MOBILE-PASS-1: финальный мобильный пас на новых страницах (BL-093) — после ARCH-REFACTOR-1A
- PROPERTY-QUICKVIEW-1: Property quick-view модал (BL-090) — modal-first для последней сущности

### После CRM-UX-1 core — обязательно перед крупным main rollout

**ARCH-REFACTOR-1** — глобальный архитектурный чекпоинт. Цель: проект должен оставаться понятным и поддерживаемым. Это не косметический рефакторинг — это инженерный safety checkpoint. Покрывает: frontend (модульная структура, shared primitives), backend (routes/controllers/services), Prisma, Telegram bot, EU Gateway, deployment/env, docs, tests, security. Без него нельзя выполнять крупный `dev → main` rollout. Детали в backlog BL-085 и product-roadmap ARCH-REFACTOR-1.

**FOUNDER-LAB-1** — будущий приватный визуальный sandbox исключительно для me@samirgb.ru. Позволит экспериментировать с визуальным ощущением Comisio (шрифты, цвета, акцент, radius, glow, плотность) без влияния на обычных пользователей. Frontend-only, localStorage, env-флаг `VITE_ENABLE_FOUNDER_LAB=true`. **Не реализовывать в рамках обычных UI-задач.** Планируется после стабилизации CRM-UX-1. BL-086.

**MODAL-FIRST COMMAND CENTER** — основной продуктовый принцип Comisio: клик по сущности → контекстный quick-view/edit модал → действие → остаться в контексте. Полные страницы вторичны: для глубокого редактирования, bulk-управления, аналитики. Реализованы: Deal Quick View ✅, ClientQuickView ✅, TaskQuickView ✅, ShowingQuickView ✅. Остаётся: PROPERTY-QUICKVIEW-1 (📋 planned). Полный принцип документирован в AGENTS.md секция «MODAL-FIRST COMMAND CENTER».

---

## Что НЕ делать

- Не запускать `prisma migrate reset` — уничтожает данные
- Не коммитить без запроса пользователя
- Не пушить в `main` без explicit product owner approval
- Не логировать `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, тела AI-запросов
- Не хардкодировать домены (`evometr.ru`, `comisio.ru`) в runtime-коде — env-driven
- Не ставить `CRM_API_URL=https://api.comisio.ru` (без `/api`) — ломает все bot→backend вызовы
- Не считать `app.comisio.ru` primary URL — primary это `https://comisio.ru`
- Не деплоить на production без явного approval от product owner
- Не менять production env без доказанной причины
