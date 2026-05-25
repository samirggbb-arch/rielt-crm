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
| F3 | clients.service.ts write isolation + clientSubtitle реальные данные | ✅ done |
| CI | npm audit qs fix + backend tsconfig/test setup (7/7 tests pass) | ✅ done |
| infra | telegram-bot-staging в Coolify, lightweight Dockerfile, ADR-009 | ✅ done |
| docs | AGENTS.md, ai-workspace/, instructions/, tasks/, ADR-001..ADR-010 | ✅ done |

---

## Следующие задачи

### #1 — TG-UX-6: Telegram MVP финальный E2E чек-лист (ПРИОРИТЕТ)

| Поле | Значение |
|---|---|
| **Код** | TG-UX-6 / BL-023 |
| **Статус** | ⬜ todo |
| **Тип** | test-fix |
| **Приоритет** | P1 |
| **Зависимости** | TG-UX-5 ✅, P1 hardening ✅ |

**Что делать:**  
- Пройти все команды через реальный staging-бот (@ComisioBot dev) вручную
- Пройти разделы 2.1–2.14 из `ai-workspace/audits/telegram-mvp-final-e2e.md`
- Зафиксировать результаты, проверить Coolify логи
- Если найдены новые баги — исправить только в `telegram-bot/src/bot.js`
- Отметить TG-UX-6 done после прогона

**Scope:** staging тестирование + возможный фикс `telegram-bot/src/bot.js`  
**Запрещено:** не менять schema, не добавлять backend endpoints без согласования

---

### #2 — TG-UX-4: Open Comisio / deep links

| Поле | Значение |
|---|---|
| **Код** | TG-UX-4 / BL-021 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **Зависимости** | TG-UX-3 (done) |

**Что делать:**  
- Кнопки «🌐 Открыть в Comisio» вести на конкретный объект/сделку/клиента, не только на корень
- Прямые ссылки: `/app/clients/:id`, `/app/deals/:id`
- Стратегия Telegram Mini App — только design/ADR, не реализация

**Scope:** `telegram-bot/src/bot.js` — только URL-генерация  
**Запрещено:** не трогать backend, не менять schema, не добавлять Mini App сейчас

---

### #3 — F4: Compact /today — «что горит»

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
| 1 | TG-UX-6 | Telegram MVP E2E чек-лист (BL-023) | test-fix | P1 | ⬜ todo |
| 2 | TG-UX-4 | Open Comisio deep links (BL-021) | implementation | P1 | ⬜ todo |
| 3 | F4 | Compact /today | implementation | P2 | ⬜ todo |
| 4 | BL-018 | AI lead parsing | implementation | P2 | ⬜ todo |
| 5 | F-06/07/08 | P2 cleanup в bot.js | code-quality | P2 | ⬜ todo |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
