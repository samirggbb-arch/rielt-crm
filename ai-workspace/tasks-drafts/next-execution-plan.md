# Execution Plan — следующие задачи

**Обновлён:** 2026-05-25  
**Горизонт:** ближайший sprint / 1-2 сессии  
**Источник порядка:** завершённые работы 2026-05-25 + бизнес-приоритет

> Этот файл фокусируется на 3-5 ближайших задачах.  
> Полный бэклог — в `backlog.md`. История выполненного — в `completed-work.md`.

---

## Статусы

| Статус | Значение |
|---|---|
| `⬜ todo` | Не начато |
| `🔄 in progress` | Активная работа |
| `✅ done` | Завершено, закоммичено |
| `⏸️ blocked` | Ждёт зависимости |

---

## Только что завершено (2026-05-25)

| Код | Задача | Статус |
|---|---|---|
| T4 | Telegram команды /mydeals, /stats, /add_client, /rent — E2E | ✅ done |
| T5 | Telegram connection Settings — /start linking flow | ✅ done |
| TG-UX-1 | /lead professional flow (skip, cancel, confirm) | ✅ done |
| TG-UX-2 | /lead missing-phone draft fix | ✅ done |
| TG-UX-3 | /rent compact list → select → detail → back | ✅ done |
| TG-UX-5 | getUserFriendlyError() — дружелюбные тексты ошибок (BL-022) | ✅ done |
| TG-BUG-2 | /today showings — поля date/deal исправлены | ✅ done |
| F-01 | drainPendingUpdates() — no duplicate processing on restart | ✅ done |
| F-02 | isPhoneError() — unified phone catch в lead:create + getUserFriendlyError | ✅ done |
| F-03 | noop:* callback handler — friendly toast | ✅ done |
| F-04 | isChatLinked() gate перед handleFreeTextLead — unlinked users | ✅ done |
| F-05 | ensurePollingMode() — webhook guard on startup | ✅ done |
| TG-UX-6 | Telegram MVP manual staging E2E — все сценарии PASS (BL-023) | ✅ done |
| TG-UX-4 | Deep links — все 10 точек с `/app/deals/:id` или `/app/dashboard` (BL-021) | ✅ done |
| F3 | clients.service.ts write isolation + clientSubtitle реальные данные | ✅ done |
| CI | npm audit qs fix + backend tsconfig/test setup (7/7 tests pass) | ✅ done |
| infra | telegram-bot-staging в Coolify, lightweight Dockerfile, ADR-009 | ✅ done |
| docs | AGENTS.md, ai-workspace/, instructions/, tasks/, ADR-001..ADR-010 | ✅ done |

---

## Следующие задачи

### ~~TG-UX-6~~ ✅ DONE 2026-05-25 | ~~TG-UX-4~~ ✅ DONE 2026-05-25

- TG-UX-6: Manual staging E2E пройден, все сценарии PASS
- TG-UX-4: Все 10 точек отправки имеют deep link `/app/deals/:id` или `/app/dashboard`

---

### #1 — F4: Compact /today — «что горит»

| Поле | Значение |
|---|---|
| **Код** | F4 / BL-009 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P2 |
| **Зависимости** | TG-UX-6 (MVP стабилен) |

**Что делать:**  
Команда `/today` — компактный дашборд «что горит сегодня»:
- задачи с dueDate = сегодня
- горячие клиенты без контакта 3+ дней
- показы сегодня  

Данные уже есть в backend. Собрать из существующих endpoints, не добавлять новые таблицы.

**Scope:** `telegram-bot/src/bot.js`, возможен `backend/src/controllers/telegram.controller.ts`  
**Запрещено:** не менять schema, не добавлять новые таблицы

---

### #4 — BL-018: AI lead parsing improvement

| Поле | Значение |
|---|---|
| **Код** | BL-018 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P2 |
| **Зависимости** | TG-UX-6 (MVP стабилен) |

**Что делать:**  
- Исправить имя модели Claude: `claude-sonnet-4-6`
- Добавить `cache_control` для снижения стоимости
- Graceful degradation если Claude вернул невалидный JSON
- В боте: предложить AI-разбор как опцию в /lead flow

**Scope:** `backend/src/services/ai-limits.service.ts`, `/lead` flow в `bot.js`  
**Запрещено:** не менять schema, не добавлять новые таблицы

---

### #5 — P2 cleanup в bot.js (F-06, F-07, F-08)

| Поле | Значение |
|---|---|
| **Код** | F-06/F-07/F-08 |
| **Статус** | ⬜ todo |
| **Тип** | code-quality |
| **Приоритет** | P2 |

**Что делать:**  
- F-06: Удалить `normalizeEmpty()` и `COMMAND_MENU` (мёртвый код)
- F-07: `console.error('Automation polling error:', err.message)` → `err` (полный объект)
- F-08: Slash guard в `leadPhoneStates`: `/command` во время ожидания телефона

**Scope:** `telegram-bot/src/bot.js` только

---

## Отложено / Следующий горизонт

| Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|
| Admin | Bot Studio — управление текстами бота из UI | design-only | Later | 💡 idea |
| R0 | Rebrand strategy ADR | design-only | P1 | ⬜ todo |
| R1 | UI тексты → Comisio | implementation | P1 | ⬜ todo |
| S8 | npm audit в CI (GitHub Actions step) | security | P1 | ⬜ todo |
| B1 | Тарифные планы в БД design | design-only | P1 | ⬜ todo |
| F2 | Client-property matching design | design-only | P1 | ⬜ todo |

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| — | TG-UX-5 | Качество текстов ошибок (BL-022) | implementation | P1 | ✅ done |
| — | BL-025 | Telegram preprod P1 hardening (F-01..F-05) | implementation | P1 | ✅ done |
| — | TG-UX-6 | Telegram MVP E2E чек-лист (BL-023) | test-fix | P1 | ✅ done |
| — | TG-UX-4 | Open Comisio deep links (BL-021) | implementation | P1 | ✅ done |
| 1 | F4 | Compact /today dashboard | implementation | P2 | ⬜ todo |
| 2 | BL-018 | AI lead parsing | implementation | P2 | ⬜ todo |
| 3 | F-06/07/08 | P2 cleanup в bot.js | code-quality | P2 | ⬜ todo |
| Later | TG-APP-1 | Telegram Mini App architecture doc | architecture | P1 | ✅ done |
| Later | TG-APP-2 | Backend Mini App auth endpoint (HMAC) | implementation | P1 | ⬜ todo |
| Later | TG-APP-3 | Frontend `/tg/*` router + auth shell | implementation | P1 | ⬜ todo |
| Later | TG-APP-4 | Mini App dashboard MVP | implementation | P2 | ⬜ todo |
| Later | TG-APP-5 | Bot web_app buttons + BotFather menu | implementation | P2 | ⬜ todo |
| Later | Bot Studio | Admin panel для управления текстами бота | design-only | Later | 💡 idea |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
