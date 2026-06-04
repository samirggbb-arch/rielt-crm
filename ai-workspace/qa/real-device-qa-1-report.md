# REAL-DEVICE-QA-1 — Отчёт

**Дата:** 2026-06-03 (создан); **2026-06-05 update:** owner-deferred for PROD-ROLLOUT-1 v2.
**Branch:** dev
**Baseline commit:** 4f7ee9c (LANDING-POLISH-1)
**Тип отчёта:** ⚠️ **NOT TESTED on physical devices.** Только baseline валидация + code-level cross-check существующих гипотез + step-by-step чеклист для последующего ручного тестирования владельцем или тестировщиком с доступом к устройствам.

---

## ⚠️ STATUS UPDATE 2026-06-05 — Owner-deferred (PROD-ROLLOUT-READINESS-1 / BL-186)

Owner вручную проверил продукт достаточно в браузере (BROWSER-UI-SMOKE-1 code-level closed по BL-164..BL-184; PROD-ROLLOUT-READINESS-1 audit ✅) и **решил отложить physical device QA session** для перехода к PROD-ROLLOUT-1 v2. **REAL-DEVICE-QA-1 (BL-128) НЕ marked completed** — это owner-decision deferral, not closure. Если mobile/device issues всплывут после rollout, они обрабатываются отдельными scoped fix-blocks. Step-by-step чеклист (см. Section 10) остаётся валидным для будущей сессии.

**Status separation:**
- Code-level baseline ✅ (validated в BL-186: backend 753/753, gateway 31/31, builds clean, predeploy ✅).
- Physical device verification ⬜ **owner-deferred** (не выполнена; не closed).
- Telegram bot interactive (`/start` + buttons + Mini App в Telegram app) ⬜ owner-deferred вместе с этим блоком.

---

## 1. Краткий вывод

**Реальное тестирование на физических устройствах НЕ выполнено.** Текущему агенту недоступны:
- iPhone / iPad с Safari
- Android-устройство с Chrome
- Аккаунт в Telegram, связанный с CRM-аккаунтом на staging, и физический Telegram-клиент (iOS или Android)
- Камера, библиотека фото с HEIC-файлами

Этот отчёт не закрывает **BL-128 REAL-DEVICE-QA-1**. Он только:
1. ✅ Подтверждает baseline (predeploy passed: backend 406/406, gateway 31/31, builds clean, no Vite warning).
2. ✅ Re-check гипотез K1/U2/U3/U4/S1/S2/M10/Landing на уровне кода (не тест, а static observation).
3. ✅ Содержит **готовый step-by-step чеклист** для тестировщика с реальными устройствами.
4. ❌ **Не содержит реальных результатов тестов** — все ячейки device QA помечены **NOT TESTED**.

**Следующее действие владельца проекта:** организовать реальную QA-сессию или передать этот чеклист тестировщику с физическим доступом к iPhone/Android/Telegram.

---

## 2. Устройства и окружение

| Устройство | OS | Браузер/App | URL | Tested? | Блокер |
|---|---|---|---|---|---|
| iPhone | iOS | Safari | https://comisio.ru или staging.evometr.ru | ⬜ NOT TESTED | нет физического устройства |
| iPhone | iOS | Telegram Mini App | https://comisio.ru/tg/auth (через бота) | ⬜ NOT TESTED | нет Telegram-аккаунта, привязанного к CRM, и нет физического iPhone |
| Android | Android 12+ | Chrome | https://comisio.ru или staging.evometr.ru | ⬜ NOT TESTED | нет физического устройства |
| Android | Android 12+ | Telegram Mini App | https://comisio.ru/tg/auth (через бота) | ⬜ NOT TESTED | нет физического Android + Telegram-связки |
| iPad | iPadOS | Safari | https://comisio.ru | ⬜ NOT TESTED | нет физического iPad |
| Desktop emulation | macOS Chrome DevTools | — | — | ⬜ NOT USED (не reproducит реальный iOS Safari virtual keyboard и Telegram WebView) | — |

**Production URL:** https://comisio.ru ✅ live (per current-status.md production rollout 2026-05-29)
**Staging URL:** https://staging.evometr.ru (dev branch deploys here)

---

## 3. Что было протестировано

| Категория | Метод | Результат |
|---|---|---|
| Backend tests | `npm test --workspace backend` (через predeploy) | ✅ 406/406 pass |
| EU gateway HMAC tests | `npm --prefix eu-gateway test` (через predeploy) | ✅ 31/31 pass |
| Frontend build | `npm run build --workspace frontend` (через predeploy) | ✅ clean, no Vite warning (PERF-1+PERF-2 preserved) |
| Pre-deploy script | `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | ✅ passed (branch dev, Prisma drift check, raw cm-overlay check, cross-feature page imports check, `#2D5BFF` check, secret logging check) |
| Source scan: `window.confirm/prompt` в product code | `rg` | ✅ zero hits (только JSDoc в ConfirmDialog primitive + explanatory comment в DealEditPage:300) |
| Source scan: hardcoded `#2D5BFF` в active code | `rg` | ✅ zero в Comisio /app/*, Telegram /tg/*, auth, calendar, forms; остались только 6 documented carry-overs в LandingPage (1 neutral gradient + 5 SVG infographic attrs — все были intentional deferrals) |

---

## 4. Что не было протестировано и почему

**Полный список:**

| Что | Почему не протестировано |
|---|---|
| iPhone Safari — Landing | нет физического iPhone |
| iPhone Safari — Auth pages (Login/Register/Forgot/Reset) | нет физического iPhone |
| iPhone Safari — `/app/*` все страницы (Dashboard/Clients/Deals/Tasks/Properties/Calendar/Settings/Integrations/Admin) | нет физического iPhone |
| iPhone Safari — ModalShell + nested modals + iOS virtual keyboard | нет физического iPhone; нельзя проверить K1 |
| iPhone Safari — PhotoUpload native picker + capture + HEIC | нет физического iPhone; нельзя проверить U2/U4 |
| iPhone Safari — Spotlight ⌘K (точнее long-press для open) + keyboard | нет физического iPhone; нельзя проверить S1/S2 |
| Android Chrome — все вышеперечисленное | нет физического Android |
| Telegram Mini App iOS — `/tg/auth`/`/tg/not-linked`/`/tg/dashboard`/`/tg/deals/:id`/`/tg/clients/:id` | нет Telegram-аккаунта, привязанного к staging CRM, и нет физического iPhone с установленным Telegram |
| Telegram Mini App Android | то же самое — нет Android+Telegram-связки |
| Telegram WebView theme integration (`window.Telegram.WebApp.colorScheme` + `themeParams`) | нельзя проверить без открытия Mini App в реальном Telegram |
| Landing real mobile visual sanity (после LANDING-POLISH-1) | нет реальных мобильных устройств |

**Не использовался Chrome DevTools device emulation** потому что:
- Он эмулирует только viewport, touch events, и user-agent string
- Он **не reproducит** iOS Safari virtual keyboard behavior (vh vs dvh разница не видна)
- Он **не reproducit** native iOS file picker / camera / HEIC handling
- Он **не reproducit** Telegram WebView constraints, themeParams API, или Mini App-specific behavior
- Использовать эмуляцию для claim "tested" — false positive, поэтому **отказался**.

---

## 5. Результаты по iPhone Safari

**⬜ NOT TESTED — see Section 4.**

Step-by-step checklist (см. Section 10) для тестировщика.

---

## 6. Результаты по Android Chrome

**⬜ NOT TESTED — see Section 4.**

Step-by-step checklist (см. Section 10).

---

## 7. Результаты по Telegram Mini App

**⬜ NOT TESTED — see Section 4.**

Step-by-step checklist (см. Section 10).

---

## 8. Проверка гипотез — code-level static observations

⚠️ **Это static-checks по исходному коду, НЕ тесты на устройствах.** Гипотезы остаются **открытыми до реального device-теста**.

| ID | Гипотеза | Code-level observation | Tested? | Severity (если confirmed на device) | Next action |
|---|---|---|---|---|---|
| **K1** | ModalShell `max-height: 92vh` не shrinks при iOS virtual keyboard, footer уходит под клавиатуру | `styles/modals.css:600,604` всё ещё использует `max-height: 92vh` и `calc(92vh - 140px)`. **Код не менялся** с MOBILE-FIX-1B audit. Гипотеза по-прежнему валидна на уровне CSS. | ⬜ NOT TESTED on device | P1 (если confirmed) — блокирует submit в модалах при keyboard-open | После device-теста: MOBILE-FIX-REAL-1A — заменить `92vh` → `92dvh` (iOS Safari 15.4+) в `styles/modals.css`; possibly fallback `92dvh, 92vh` для старых браузеров. Подтвердить что iOS target ≥15.4. |
| **U2** | PhotoUpload не имеет `capture` attribute, поэтому нет direct camera shortcut на mobile | `PhotoUpload.tsx:98` `<input type="file" accept="image/jpeg,image/png,image/webp">` — **no `capture` attr**. Подтверждено code-level. | ⬜ NOT TESTED on device (UX impact) | P2 — friction (пользователь не получает быстрый shortcut на камеру) | После device-теста: MOBILE-FIX-REAL-1B — добавить `capture="environment"` для quick-camera flow; либо отдельная "Take photo" button рядом с "Choose file" |
| **U3** | `URL.createObjectURL` без `URL.revokeObjectURL` — memory leak risk | `PhotoUpload.tsx:61` `URL.createObjectURL(file)` для preview; **no `URL.revokeObjectURL` anywhere in PhotoUpload**. Подтверждено code-level. | ⬜ NOT TESTED on device (memory pressure) | P2 — на десктопе незаметно; на мобильных WebView с ограниченной памятью может проявиться после загрузки 10+ photos | После device-теста: MOBILE-FIX-REAL-1B — добавить `URL.revokeObjectURL` при удалении фото из массива + cleanup на unmount |
| **U4** | HEIC photos с iPhone могут не открываться | `accept="image/jpeg,image/png,image/webp"` — **HEIC не declared**. iOS Safari может silent-convert HEIC → JPEG при upload (зависит от iOS version + browser), или отказать. | ⬜ NOT TESTED on device | P2 если HEIC отклоняется (большинство iPhone делают HEIC по умолчанию) | После device-теста: MOBILE-FIX-REAL-1B — добавить `image/heic,image/heif` к accept; возможно server-side conversion если нужна consistent storage format |
| **S1** | Spotlight использует `vh` для padding/height — keyboard impact? | `styles/layout.css:158` `.spotlight-overlay { padding: 11vh 16px 16px; }`. Search input может быть пушед под keyboard. Нужно реальный тест. | ⬜ NOT TESTED on device | P2 hypothesis | MOBILE-FIX-REAL-1C — possibly `dvh` swap |
| **S2** | Spotlight result tap на mobile — работает ли touch event корректно? | Compoonent есть, обработчики click — должны работать; нет obvious code issue. | ⬜ NOT TESTED on device | P3 — needs verify | MOBILE-FIX-REAL-1C если найдены touch issues |
| **M10** | Telegram Mini App visual sanity на real iOS/Android Telegram WebView (после TELEGRAM-MINIAPP-POLISH-1) | Code-level: TelegramLayout safe-area + 100dvh + legacy tokens корректны; `.tg-*` namespace token-based (var(--accent) + color-mix shadows); все 12 `#2D5BFF` literals replaced. **Реальный WebView visual sanity не verified.** | ⬜ NOT TESTED on real Telegram | P2 — visual только | TELEGRAM-MINIAPP-FIX-1 (если найдены WebView-specific issues после device-теста) |
| **Landing real mobile** | Landing visual после LANDING-POLISH-1 на real mobile | Code-level: ~40 brand hex заменены на token; responsive classes preserved; 6 carry-overs documented. **Не проверено на real device.** | ⬜ NOT TESTED on real device | P3 если нет critical findings | LANDING-MOBILE-FIX-1 (если найдены mobile-specific issues) |

---

## 9. Таблица findings

**⬜ Empty — no findings recorded.** Реальное тестирование не выполнено; нельзя записать findings без device verification.

Если бы тестирование выполнялось, формат:

```
Finding ID | Severity | Area | Device | Steps | Expected | Actual | Screenshot | Fix recommendation
```

---

## 10. Step-by-step checklist для тестировщика с реальными устройствами

Этот чеклист — готовый workflow для последующего ручного тестирования. Тестировщик должен пройти каждый шаг на каждом из target devices и записать результат: ✅ / ❌ / N/A.

### 10.1 iPhone Safari (приоритет: P1)

**Open:** https://comisio.ru на iPhone Safari, login as test realtor.

1. **Landing** (открыть в incognito / без cookies):
   - [ ] hero readable, no horizontal overflow на 390px viewport
   - [ ] CTA "Начать бесплатно" / "Войти" tappable (touch target ≥44×44)
   - [ ] pricing section cards readable, scrolling smooth
   - [ ] FAQ details открываются/закрываются
   - [ ] anchor links (#features, #kanban, #pricing, #faq) scroll корректно

2. **Auth** (после logout):
   - [ ] /auth/login form fits first screen
   - [ ] keyboard open — submit button reachable (test K1 на login form)
   - [ ] /auth/signup — same
   - [ ] /auth/forgot-password — input + submit reachable
   - [ ] /auth/reset-password (через email link) — works

3. **App shell** (после login):
   - [ ] BottomNav safe-area bottom — иконки не перекрыты home indicator
   - [ ] mobile header (логотип + меню) ok
   - [ ] MoreSheet открывается через "Ещё" — backdrop click закрывает
   - [ ] Spotlight ⌘K (если есть кнопка/гесть для mobile) — открывается, search input получает focus

4. **ModalShell — K1 keyboard test:**
   - [ ] Open CreateDealModal (Sales/Rent), focus input → keyboard open → submit button reachable (scroll внутри modal body работает)
   - [ ] CreateTaskPanel — same
   - [ ] PropertyQuickView → нажать "Создать сделку" → CreateDealModal open поверх QuickView → submit reachable
   - [ ] Schedule showing modal в DealEditPage → date/time input → keyboard → submit reachable
   - [ ] Reject reason modal (ModalShell с textarea в DealEditPage) → keyboard → "Сохранить отказ" reachable

5. **PhotoUpload — U2/U3/U4:**
   - [ ] PropertyEditPage → Photos tab → "Choose file" → iOS file picker открывается
   - [ ] Take photo with camera — успешно uploaded?
   - [ ] Upload HEIC photo с iPhone library — успешно?
   - [ ] Remove photo button (×) visible/tappable на каждом thumbnail (touch ≥44×44)
   - [ ] После upload 10+ photos — memory pressure? (Safari может крашнуться на старых iPhone)

6. **Core pages:**
   - [ ] Clients list — scroll smooth, ClientCard tappable, ClientQuickView opens
   - [ ] Deals kanban — horizontal scroll работает (rent kanban 5 columns), hint visible на mobile
   - [ ] Properties grid — PropertyCard tappable → PropertyQuickView opens; list view also works
   - [ ] Tasks — TaskRow tappable → TaskQuickView opens; mobile touch targets ≥36×36 (MOBILE-FIX-1A baseline)
   - [ ] Calendar week view — horizontal scroll cue visible (MOBILE-FIX-1C); month view scrolls correctly
   - [ ] Settings tabs (profile/security/notifications/modules/team/billing/api) — все доступны
   - [ ] Integrations — Telegram connect/disconnect ConfirmDialog opens correctly

### 10.2 Android Chrome (приоритет: P1)

Повторить пункты 1-6 из 10.1 на Android.

Дополнительно:
- [ ] back gesture (system back) — не breaks SPA navigation
- [ ] Chrome address bar collapse — не breaks `100dvh` calculations
- [ ] PhotoUpload: capture камера через intent picker

### 10.3 Telegram Mini App iOS (приоритет: P2)

**Setup:** реальный Telegram-аккаунт связать с CRM на staging.

1. Открыть Mini App через бот команду `/start` или Mini App кнопку
2. **TgAuthPage:**
   - [ ] init data passed, redirect на `/tg/dashboard` works
   - [ ] если token не valid — `/tg/not-linked` shown
   - [ ] visual: accent color (Telegram themeParams?) responds корректно
3. **TgDashboardPage:**
   - [ ] cards readable, KPI numbers корректные
   - [ ] Linked state badge clear
   - [ ] AI Coins balance shown (если AI-HINTS-1 visible)
4. **TgClientPage / TgDealPage:**
   - [ ] read-only data correct
   - [ ] back navigation works
5. **Theme:**
   - [ ] light mode — readable
   - [ ] dark mode (в Telegram settings) — visually consistent
   - [ ] accent (var(--accent)) от themeParams влияет на CTA buttons (test ожидаемого: либо влияет, либо использует static color — задокументировать)
6. **WebView:**
   - [ ] safe-area bottom (home indicator) — TelegramLayout padding-bottom: env(safe-area-inset-bottom) работает
   - [ ] 100dvh — no horizontal/vertical overflow
   - [ ] `window.Telegram.WebApp.ready()` + `expand()` вызываются без error

### 10.4 Telegram Mini App Android (приоритет: P2)

Повторить 10.3 на Android.

### 10.5 iPad Safari (приоритет: P3)

Smoke test:
- [ ] Landing readable на iPad portrait + landscape
- [ ] App layout adapts (responsive grid)
- [ ] ModalShell desktop-like behavior (не bottom-sheet)

---

## 11. Что можно считать закрытым

**Полностью закрыто (code + builds):**
- ✅ Все code-level visual cliff fixes из MOBILE-PASS-1 (M1, M2, M3, M4, M5)
- ✅ MOBILE-FIX-1A (tasks touch targets, kanban hint, dashboard hint)
- ✅ AUTH-VISUAL-POLISH-1 (M2 auth aside hide)
- ✅ MOBILE-FIX-1C (calendar week scroll cue)
- ✅ MOBILE-FIX-1B.2-trim (U1 PhotoUpload remove button)
- ✅ Telegram code-level polish (TELEGRAM-MINIAPP-POLISH-1)
- ✅ All visual-token cleanup blocks (Block 2.4 closed)
- ✅ Native browser dialogs removed (CONFIRM-DIALOG-ADOPTION-1 + 1B)
- ✅ Performance (PERF-1 + PERF-2, no Vite warning)

**НЕ закрыто real-device QA:**
- ⬜ K1, U2, U3, U4 hypotheses
- ⬜ S1, S2 hypotheses
- ⬜ M10 Telegram WebView visual sanity
- ⬜ Landing real mobile sanity

---

## 12. Что остаётся открытым

| ID | Что нужно | Зависимость |
|---|---|---|
| **REAL-DEVICE-QA-1 (BL-128)** | Реальное тестирование на iPhone Safari + Android Chrome + Telegram iOS Mini App + Telegram Android Mini App + iPad (если есть) с использованием чеклиста из Section 10 | Доступ к физическим устройствам |
| **MOBILE-FIX-REAL-1A** | После K1 device-теста: `92vh` → `92dvh` в `styles/modals.css` (lines 600, 604); потенциально `100vh` → `100dvh` где safe | REAL-DEVICE-QA-1 завершён |
| **MOBILE-FIX-REAL-1B** | После U2/U3/U4 device-тестов: PhotoUpload `capture="environment"` + `URL.revokeObjectURL` cleanup + HEIC accept | REAL-DEVICE-QA-1 завершён |
| **MOBILE-FIX-REAL-1C** | После S1/S2 device-тестов: Spotlight mobile fixes | REAL-DEVICE-QA-1 завершён |
| **TELEGRAM-MINIAPP-FIX-1** | После M10 real-WebView теста: targeted fixes if any | REAL-DEVICE-QA-1 завершён |
| **LANDING-MOBILE-FIX-1** | После landing mobile теста: targeted fixes if any | REAL-DEVICE-QA-1 завершён |

---

## Заключение

REAL-DEVICE-QA-1 **не выполнен в этой сессии** из-за отсутствия физических устройств. Этот документ — **prep document** для будущей сессии тестирования. Чеклист в Section 10 — готовый workflow, его можно прогнать за 30-60 минут на iPhone+Android, плюс отдельная сессия для Telegram Mini App.

**Рекомендация владельцу проекта:**
1. Назначить QA-сессию с реальными устройствами (или передать чеклист тестировщику).
2. После прохождения чеклиста заполнить Section 5/6/7/9 (results + findings) в этом отчёте.
3. Создать MOBILE-FIX-REAL-1A/1B/1C / TELEGRAM-MINIAPP-FIX-1 / LANDING-MOBILE-FIX-1 как separate blocks для targeted fixes на основе findings.

**Block 2 продуктовая полировка закончена на уровне кода** — все оставшиеся открытые items требуют физических devices.
