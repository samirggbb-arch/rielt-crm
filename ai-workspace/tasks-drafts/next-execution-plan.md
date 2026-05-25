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
| F3 | clients.service.ts write isolation + clientSubtitle реальные данные | ✅ done |
| CI | npm audit qs fix + backend tsconfig/test setup (7/7 tests pass) | ✅ done |
| infra | telegram-bot-staging в Coolify, lightweight Dockerfile, ADR-009 | ✅ done |
| docs | AGENTS.md, ai-workspace/, instructions/, tasks/, ADR-001..ADR-010 | ✅ done |

---

## Следующие задачи

### #1 — TG-UX-4: Open Comisio / deep links

| Поле | Значение |
|---|---|
| **Код** | TG-UX-4 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **Зависимости** | TG-UX-3 (done) |

**Что делать:**  
- Добавить использование `CRM_APP_URL` в telegram-bot — кнопки «🌐 Открыть в Comisio» вести на конкретный объект/сделку/клиента, не только на корень
- В деталях клиента/сделки добавить прямые ссылки: `/app/clients/:id`, `/app/deals/:id`
- Стратегия Telegram Mini App — только design/ADR, не реализация

**Scope:** `telegram-bot/src/bot.js` — только URL-генерация  
**Запрещено:** не трогать backend, не менять schema, не добавлять Mini App сейчас

**Промпт для старта:**
```
Прочитай AGENTS.md, ai-workspace/agent-start-protocol.md.
Задача TG-UX-4: добавить deep links в Telegram-бот.
Покажи текущие места где используется CRM_APP_URL в bot.js.
Предложи план: какие кнопки добавить, на какие URL они ведут.
Не меняй ничего до подтверждения.
```

---

### #2 — TG-UX-5: Качество текстов ошибок

| Поле | Значение |
|---|---|
| **Код** | TG-UX-5 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **Зависимости** | TG-UX-4 |

**Что делать:**  
- Убрать все «CRM request failed» и генерические сообщения об ошибках
- Дать дружелюбные русскоязычные тексты для каждого случая ошибки
- Добавить структурированные логи (console.error → структурированный вывод)

**Scope:** `telegram-bot/src/bot.js` — только error messages и console.error  
**Запрещено:** не трогать бизнес-логику, не менять backend

**Промпт для старта:**
```
Прочитай AGENTS.md, ai-workspace/agent-start-protocol.md.
Задача TG-UX-5: улучшить тексты ошибок в telegram-bot/src/bot.js.
Найди все места где бот отправляет сообщения об ошибках или логирует console.error.
Предложи план замены на дружелюбные тексты.
Не меняй ничего до подтверждения.
```

---

### #3 — TG-UX-6: Telegram MVP финальный E2E чек-лист

| Поле | Значение |
|---|---|
| **Код** | TG-UX-6 |
| **Статус** | ⬜ todo |
| **Тип** | test-fix |
| **Приоритет** | P1 |
| **Зависимости** | TG-UX-4, TG-UX-5 |

**Что делать:**  
- Пройти все команды через реальный staging-бот (@ComisioBot dev)
- Составить и заполнить E2E чек-лист всех сценариев
- Зафиксировать баги → исправить → отметить в аудит-файле
- Дополнить: `ai-workspace/audits/telegram-t4-e2e-audit.md`

**Scope:** тестирование staging; возможен фикс в `telegram-bot/src/bot.js`  
**Запрещено:** не менять schema, не добавлять новые backend endpoints без согласования

---

### #4 — F4: Compact /today — «что горит»

| Поле | Значение |
|---|---|
| **Код** | F4 / BL-009 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P2 |
| **Зависимости** | TG-UX-4, TG-UX-5 |

**Что делать:**  
Команда `/today` в Telegram-боте — компактный дашборд «что горит сегодня»:
- задачи с dueDate = сегодня
- горячие клиенты без контакта 3+ дней
- показы сегодня  

Данные уже есть в backend (Tasks, Clients, Showings). Собрать из существующих endpoints, не добавлять новые таблицы.

**Scope:** `telegram-bot/src/bot.js`, возможен `backend/src/controllers/telegram.controller.ts`  
**Запрещено:** не менять schema, не добавлять новые таблицы

---

### #5 — BL-018 / F5: AI lead parsing

| Поле | Значение |
|---|---|
| **Код** | BL-018 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P2 |
| **Зависимости** | TG-UX-6 (MVP стабилен) |

**Что делать:**  
После стабилизации Telegram MVP:
- Исправить имя модели Claude в `ai-parse` endpoint: `claude-sonnet-4-6`
- Добавить `cache_control` заголовок для снижения стоимости
- Graceful degradation если Claude вернул невалидный JSON
- В боте: предложить AI-разбор как опцию в /lead flow

**Scope:** `backend/src/services/ai-limits.service.ts`, `/lead` flow в `bot.js`  
**Запрещено:** не менять schema, не добавлять новые таблицы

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
| 1 | TG-UX-4 | Open Comisio deep links | implementation | P1 | ⬜ todo |
| 2 | TG-UX-5 | Качество текстов ошибок | implementation | P1 | ⬜ todo |
| 3 | TG-UX-6 | Telegram MVP E2E чек-лист | test-fix | P1 | ⬜ todo |
| 4 | F4 | Compact /today | implementation | P2 | ⬜ todo |
| 5 | BL-018 | AI lead parsing | implementation | P2 | ⬜ todo |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
