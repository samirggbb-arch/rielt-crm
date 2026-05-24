# Execution Plan — следующие 15 задач

**Обновлён:** 2026-05-21  
**Горизонт:** ближайший sprint / несколько сессий  
**Источник порядка:** roadmap + зависимости + бизнес-приоритет

> Этот файл — живой. Обновляй статус каждой задачи по мере выполнения.
> Детали каждой задачи — в `/tasks/NNN-*.md` (создавать перед реализацией).

---

## Статусы

| Статус | Значение |
|---|---|
| `⬜ todo` | Не начато |
| `🔄 in progress` | Активная работа |
| `✅ done` | Завершено, закоммичено |
| `⏸️ blocked` | Ждёт зависимости |

---

## Задачи

### #1 — T4: Telegram команды — E2E тест и фикс

| Поле | Значение |
|---|---|
| **Код** | T4 |
| **Статус** | ⬜ todo |
| **Тип** | test-fix |
| **Приоритет** | P0 |
| **Зависимости** | T1, T2, T3 (все done) |

**Что делать:**  
Проверить команды `/mydeals`, `/stats`, `/add_client` в реальном Telegram через webhook.  
Убедиться что `TELEGRAM_BOT_SECRET` проверяется при каждом вызове (не только `if (secret &&...)`).  
Исправить любые найденные баги.

**Scope backend:** `backend/src/services/telegram.service.ts`, возможно `telegram.controller.ts`  
**Scope frontend:** нет  
**Запрещено:** не трогать scheduler, не менять schema

**Промпт для старта:**
```
Прочитай AGENTS.md, ai-workspace/agent-start-protocol.md, ai-workspace/decisions/architecture-decisions.md.
Задача T4: протестировать и исправить Telegram-команды /mydeals, /stats, /add_client.
Покажи текущую реализацию этих команд в telegram.service.ts, найди проблемы, предложи план фиксов.
Не меняй ничего до подтверждения плана.
```

---

### #2 — T5: Telegram connection в Settings — E2E проверка

| Поле | Значение |
|---|---|
| **Код** | T5 |
| **Статус** | ⬜ todo |
| **Тип** | test-fix |
| **Приоритет** | P0 |
| **Зависимости** | T4 |

**Что делать:**  
Пройти полный flow: Settings → Telegram → получить токен → `/start [token]` в боте → проверить `telegramChatId` в БД.  
Проверить disconnect flow.  
Проверить что токен истекает через 10 минут.

**Scope:** `backend/src/services/telegram.service.ts`, `frontend/src/features/settings/SettingsPage.tsx`  
**Запрещено:** не менять schema, не добавлять поля

---

### #3 — R0: Стратегия ребрендинга — ADR

| Поле | Значение |
|---|---|
| **Код** | R0 |
| **Статус** | ⬜ todo |
| **Тип** | design-only |
| **Приоритет** | P1 |
| **Зависимости** | T4, T5 |

**Что делать:**  
Создать `ai-workspace/decisions/rebrand-comisio.md` (или ADR-009 в architecture-decisions.md).  
Зафиксировать: что меняем (UI тексты, домен, PWA), что не меняем (имена переменных, схемы, пакетов),  
в каком порядке, как проверяем что ничего не сломали.

**Scope:** только документация  
**Task-файл:** `tasks/006-rebrand-strategy-design.md`

---

### #4 — R1: Публичные UI тексты RieltCRM → Comisio

| Поле | Значение |
|---|---|
| **Код** | R1 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **Зависимости** | R0 |

**Что делать:**  
Заменить видимые пользователю строки «RieltCRM» на «Comisio» в frontend.  
**Только visible strings.** Не переименовывать переменные, типы, имена файлов, пакеты.  
Список файлов — определить в design-задаче.

**Scope:** `frontend/src/` — только строки в JSX/text content  
**Запрещено:** не переименовывать компоненты, не трогать backend

---

### #5 — R4: PWA manifest — имя и иконки

| Поле | Значение |
|---|---|
| **Код** | R4 |
| **Статус** | ⬜ todo |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **Зависимости** | R0, R3 (хотя бы чернового логотипа) |

**Что делать:**  
Обновить `frontend/public/manifest.json`: name, short_name, icons.  
Добавить иконки 192x192 и 512x512 в формате PNG.  
Проверить PWA install prompt на мобильном.

**Scope:** `frontend/public/`  
**Запрещено:** не трогать vite.config.ts, не менять service worker логику

---

### #6 — R5: Comisio landing — дизайн

| Поле | Значение |
|---|---|
| **Код** | R5 |
| **Статус** | ⬜ todo |
| **Тип** | design-only |
| **Приоритет** | P2 |
| **Зависимости** | R0, R3 |

**Что делать:**  
Создать design-задачу для лендинга: структура блоков, тексты, ключевые сообщения.  
Пока не реализовывать — только план.

**Scope:** только документация  
**Связан с:** BL-011

---

### #7 — R9: Coolify domains update plan

| Поле | Значение |
|---|---|
| **Код** | R9 |
| **Статус** | ⬜ todo |
| **Тип** | deployment design |
| **Приоритет** | P1 |
| **Зависимости** | R0 |

**Что делать:**  
Составить план: текущие домены (rielt-crm.ru), целевые (comisio.ru + поддомены),  
шаги переключения в Coolify + DNS, риски downtime.  
Пока не выполнять — только документ.

**Scope:** только документация, `ai-workspace/`  
**Запрещено:** не менять Coolify, Dockerfile, env пока не подтверждено

---

### #8 — S6: SSH только по ключам — infra checklist

| Поле | Значение |
|---|---|
| **Код** | S6 |
| **Статус** | ⬜ todo |
| **Тип** | infra |
| **Приоритет** | P1 |
| **Зависимости** | нет |

**Что делать:**  
Документировать и выполнить: отключить password auth в sshd_config, убедиться что ключ добавлен,  
протестировать подключение по ключу до отключения пароля.

**Scope:** VPS конфигурация (вне репозитория)  
**Документ:** добавить в `ai-workspace/security/`

---

### #9 — S7: Cloudflare Proxy — infra checklist

| Поле | Значение |
|---|---|
| **Код** | S7 |
| **Статус** | ⬜ todo |
| **Тип** | infra |
| **Приоритет** | P1 |
| **Зависимости** | R9 (Coolify domains), R2 (comisio.ru DNS) |

**Что делать:**  
Включить Cloudflare Proxy для comisio.ru: DNS → Cloudflare → VPS.  
Проверить что httpOnly cookies не ломаются (CF не должен strip Set-Cookie).  
Настроить WAF минимальный ruleset.

**Scope:** Cloudflare dashboard + DNS (вне репозитория)  
**Зависит от:** R9, R2

---

### #10 — S8: npm audit в CI — финализация

| Поле | Значение |
|---|---|
| **Код** | S8 |
| **Статус** | ⬜ todo |
| **Тип** | security CI |
| **Приоритет** | P1 |
| **Зависимости** | нет |

**Что делать:**  
Добавить `npm audit --omit=dev --audit-level=high` в GitHub Actions workflow.  
Убедиться что CI падает при critical/high уязвимостях.  
Обновить `pre-main-security-checklist.md` соответственно.

**Scope:** `.github/workflows/`, `ai-workspace/security/`

---

### #11 — B1: Тарифные планы в БД — design

| Поле | Значение |
|---|---|
| **Код** | B1 |
| **Статус** | ⬜ todo |
| **Тип** | design-only |
| **Приоритет** | P1 |
| **Зависимости** | нет (можно параллельно) |

**Что делать:**  
Спроектировать модель тарифов: Starter/Pro/Enterprise, поля лимитов, как хранить в БД.  
Создать design-task: `tasks/007-monetization-design.md`.  
Не менять schema до принятия решения.

**Scope:** только документация

---

### #12 — B2: Middleware лимитов по тарифу

| Поле | Значение |
|---|---|
| **Код** | B2 |
| **Статус** | ⬜ todo |
| **Тип** | backend |
| **Приоритет** | P1 |
| **Зависимости** | B1 |

**Что делать:**  
После design B1 — реализовать middleware который проверяет лимиты (клиенты, сделки, пользователи).  
Возвращать 402 при превышении.

**Scope:** `backend/src/middleware/`

---

### #13 — B4: Страница /app/billing

| Поле | Значение |
|---|---|
| **Код** | B4 |
| **Статус** | ⬜ todo |
| **Тип** | frontend |
| **Приоритет** | P1 |
| **Зависимости** | B1 |

**Что делать:**  
Заменить заглушку в Settings (вкладка Billing) на реальную страницу: текущий тариф, лимиты, кнопка upgrade.

**Scope:** `frontend/src/features/settings/` или новый `billing/`

---

### #14 — F3: Статус клиента hot/warm/cold — полировка (005b)

| Поле | Значение |
|---|---|
| **Код** | F3 |
| **Статус** | ✅ done |
| **Тип** | implementation |
| **Приоритет** | P1 |
| **Зависимости** | 005a (done) |

**Выполнено 2026-05-22:**  
005a: `clients.service.ts` — `where: { id, userId }` в Prisma update/delete (write isolation).  
005b: `clientSubtitle` заменён реальными данными (бюджет → заметки → пусто). `STATUS_LABELS/TONE/DOT` содержали `Closed` уже.  
Backend build ✅ Frontend build ✅

**Изменённые файлы:**
- `backend/src/services/clients.service.ts`
- `frontend/src/features/clients/pages/ClientsListPage.tsx`

---

### #15 — F2: Client-property matching — design

| Поле | Значение |
|---|---|
| **Код** | F2 |
| **Статус** | ⬜ todo |
| **Тип** | design-only |
| **Приоритет** | P1 |
| **Зависимости** | F3 желательно |

**Что делать:**  
Спроектировать алгоритм matching: клиент (бюджет, тип, районы) ↔ объект (цена, тип, район).  
Cron уже есть — нужна ручная кнопка + UI результатов.  
Создать `tasks/008-matching-design.md`.

**Scope:** только документация  
**Связан с:** BL-006

---

## Сводная таблица

| # | Код | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|---|
| 1 | T4 | Telegram команды E2E | test-fix | P0 | ⬜ todo |
| 2 | T5 | Telegram connection Settings | test-fix | P0 | ⬜ todo |
| 3 | R0 | Rebrand strategy ADR | design-only | P1 | ⬜ todo |
| 4 | R1 | UI тексты → Comisio | implementation | P1 | ⬜ todo |
| 5 | R4 | PWA manifest name/icons | implementation | P1 | ⬜ todo |
| 6 | R5 | Landing redesign | design-only | P2 | ⬜ todo |
| 7 | R9 | Coolify domains plan | deployment | P1 | ⬜ todo |
| 8 | S6 | SSH keys only | infra | P1 | ⬜ todo |
| 9 | S7 | Cloudflare Proxy | infra | P1 | ⬜ todo |
| 10 | S8 | npm audit CI | security | P1 | ⬜ todo |
| 11 | B1 | Тарифы в БД design | design-only | P1 | ⬜ todo |
| 12 | B2 | Middleware лимитов | backend | P1 | ⬜ todo |
| 13 | B4 | /app/billing page | frontend | P1 | ⬜ todo |
| 14 | F3 | Client status 005b | implementation | P1 | ✅ done |
| 15 | F2 | Client-property matching design | design-only | P1 | ⬜ todo |

---

## Связанные документы

- [product-roadmap.md](product-roadmap.md) — полный roadmap
- [backlog.md](backlog.md) — все BL-задачи
- [completed-work.md](../history/completed-work.md) — архив
- [pre-main-security-checklist.md](../security/pre-main-security-checklist.md) — перед каждым merge в main
