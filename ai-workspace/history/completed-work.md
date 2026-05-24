# Выполненные задачи — Comisio / RieltCRM

**Назначение:** архив завершённых задач. Не редактировать — только читать и дополнять.  
**Обновлён:** 2026-05-21  
**Язык:** русский

> Этот файл не является task-файлом. Это исторический лог, собранный из roadmap-обзора.
> Детали реализации — в git log и в `ai-workspace/audits/`.

---

## P0 — Критические баги (все выполнены)

| Код | Задача | Статус |
|---|---|---|
| C1 | `expectedCloseDate` не сохранялась при создании сделки | ✔️ done |
| C2 | `rentDetails` не сохранялись в сделке | ✔️ done |
| C3 | Upload limiter — неверный путь, не срабатывал | ✔️ done |
| C4 | Task: поля `priority` и `description` не сохранялись | ✔️ done |
| C5 | `probability` не сохранялась в сделке | ✔️ done |

---

## P0.5 — Безопасность (большинство выполнено)

| Код | Задача | Статус | Примечание |
|---|---|---|---|
| S1 | IDOR protection — изоляция данных по userId | ✔️ done | Аудит 2026-05-21; clients.service.ts исправлен в задаче 005a |
| S2 | Zod validation на всех входных данных | ✔️ done | validators/ файлы, normalizeStatus и др. |
| S3 | Hidden errors — маскировка stack trace в ответах | ✔️ done | |
| S4 | httpOnly cookies — JWT больше не в localStorage | ✔️ done | |
| S5 | Fail2ban настроен на VPS | ✔️ done | infra |
| S8 | npm audit в CI | ⚠️ partially done | CI-интеграция неполная; `npm audit --omit=dev` — ок локально |

**Оставшееся:** S6 (SSH keys only), S7 (Cloudflare Proxy), S8 (CI finalization) — см. product-roadmap.md

---

## P1 — Важные баги (все выполнены)

| Код | Задача | Статус |
|---|---|---|
| I1 | DB indexes — добавлены недостающие индексы в Prisma | ✔️ done |
| I2 | `completedAt` в задачах не заполнялся автоматически | ✔️ done |
| I3 | Атомарность обновления фото объекта | ✔️ done |
| I4 | Case-insensitive поиск клиентов | ✔️ done |
| I5 | Статус просмотра «завершён» (showing completed) | ✔️ done |
| I6 | `alert()` заменён на toast-уведомления | ✔️ done |
| I7 | `console.error` заменён на winston logger | ✔️ done |
| I8 | Badge задач — обновление без перезагрузки | ✔️ done |
| I9 | Admin route — защита на уровне middleware | ✔️ done |
| I10 | Avito webhook — исправлен обработчик | ✔️ done |

---

## P2 — Полировка (все выполнены)

| Код | Задача | Статус |
|---|---|---|
| M1 | CreateEventModal — обработка ошибок | ✔️ done |
| M2 | Текущий день подсвечивается в календаре | ✔️ done |
| M3 | Статусы задач приведены к единому виду | ✔️ done |
| M4 | `closedAt` — дата закрытия сделки сохраняется | ✔️ done |
| M5 | Avatar base64: обрезка пустых пробелов | ✔️ done |
| M6 | Дублирующийся роут удалён | ✔️ done |
| M7 | Пустые строки в router почищены | ✔️ done |

---

## P3 — Стабилизация (выполнено)

| Задача | Статус |
|---|---|
| `GET /api/auth/me` — endpoint добавлен | ✔️ done |
| i18n foundation — базовая структура интернационализации | ✔️ done |
| Фильтр календаря + фильтр сделок | ✔️ done |
| Загрузка и отображение аватара | ✔️ done |
| Empty states на основных страницах | ✔️ done |
| Error handling — глобальная обработка ошибок | ✔️ done |
| Mobile adaptation — базовая адаптация | ✔️ done |
| PWA — базовая конфигурация (manifest + service worker) | ✔️ done |

---

## P4 — Telegram bot (частично выполнено)

| Код | Задача | Статус | Примечание |
|---|---|---|---|
| T1 | Миграция с Supabase на Prisma | ✔️ done | telegram.service.ts полностью переписан |
| T2 | Уведомления: новый клиент, закрытая сделка, no-contact, matching | ✔️ done | |
| T3 | Cron scheduler — 3 задания (reminders, no-contact, matching) | ✔️ done | backend/src/scheduler.ts |
| T4 | Команды /mydeals, /stats, /add_client — тестирование/фикс | ⏳ pending | реализованы, не протестированы E2E |
| T5 | Settings: Telegram connection end-to-end | ⏳ pending | UI есть, нужна полная проверка |

**T4 и T5 — следующие по приоритету.** См. next-execution-plan.md.

---

## BL-005 — Client urgency statuses (выполнено 2026-05-22)

| Задача | Файл | Статус | Примечание |
|---|---|---|---|
| 005a — Write isolation | `backend/src/services/clients.service.ts` | ✔️ done | `where: { id, userId }` в Prisma update/delete; backend build ✅ |
| 005b — clientSubtitle | `frontend/src/features/clients/pages/ClientsListPage.tsx` | ✔️ done | Заменён хардкод: бюджет → заметки → пусто; frontend build ✅ |
| STATUS badges | `ClientsListPage.tsx`, `ClientEditPage.tsx` | ✔️ already fixed | `Closed` уже был в STATUS_LABELS/TONE/DOT до задачи |

---

## AI Workspace — документация (выполнено)

| Файл | Статус |
|---|---|
| `AGENTS.md` | ✔️ done |
| `ai-workspace/agent-operating-manual.md` | ✔️ done |
| `ai-workspace/agent-start-protocol.md` | ✔️ done |
| `ai-workspace/prompts/master-prompts.md` | ✔️ done |
| `ai-workspace/tasks-drafts/task-template.md` | ✔️ done |
| `ai-workspace/decisions/architecture-decisions.md` (ADR-001..008) | ✔️ done |
| `ai-workspace/tasks-drafts/backlog.md` (BL-001..011) | ✔️ done |
| `ai-workspace/agent-training/current-architecture-snapshot.md` | ✔️ done |
| `ai-workspace/agent-training/common-mistakes.md` | ✔️ done |
| `ai-workspace/security/pre-main-security-checklist.md` | ✔️ done |
| `tasks/001-agent-foundation.md` | ✔️ done |
| `tasks/002-ownership-isolation-audit.md` | ✔️ done |
| `tasks/005-client-urgency-design.md` | ✔️ done |
| `tasks/005a-client-status-backend-hardening.md` | ✔️ done (реализовано) |
| `tasks/005b` (inline) | ✔️ done (реализовано) |
