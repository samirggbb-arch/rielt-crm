# Comisio Backend Developer Handbook

**Назначение:** практическое руководство для разработчика-человека или будущего агента — как работать в backend Comisio (`rielt_crm_mvp`) без перечитывания всей истории чата.

**Снимок:** 2026-06-04 после `BACKEND-TEST-GAPS-1` (backend 520/520 tests, gateway 31/31, builds clean).

**Отличие от других docs:**
- [`comisio-backend-architecture.md`](comisio-backend-architecture.md) объясняет **как устроен backend** (стек, lifecycle, правила).
- Этот handbook объясняет **как делать работу** (команды, env, workflow, troubleshooting).
- [`backend-architecture-audit-1.md`](../reports/backend-architecture-audit-1.md) — historical audit snapshot.
- [`comisio-developer-handbook.md`](comisio-developer-handbook.md) — общий handbook (frontend + backend high-level).

**Источник истины** для команд: `package.json` (root) + `backend/package.json` + `frontend/package.json` + `eu-gateway/package.json`. Для env: `*/.env.example` файлы + code references. Никаких выдуманных команд или env vars в этом документе.

---

## Содержание

1. [Краткий вывод](#1-краткий-вывод)
2. [Что это за проект](#2-что-это-за-проект)
3. [Как устроен backend (one-screen overview)](#3-как-устроен-backend-one-screen-overview)
4. [Локальный запуск](#4-локальный-запуск)
5. [Env files и переменные](#5-env-files-и-переменные)
6. [Команды: daily / validation / dangerous](#6-команды-daily--validation--dangerous)
7. [Prisma workflow](#7-prisma-workflow)
8. [Как добавить новый endpoint](#8-как-добавить-новый-endpoint)
9. [Как добавить новую backend-фичу](#9-как-добавить-новую-backend-фичу)
10. [Как добавить тест](#10-как-добавить-тест)
11. [Contract/source-scan tests: как они работают](#11-contractsource-scan-tests-как-они-работают)
12. [Ownership / auth checklist](#12-ownership--auth-checklist)
13. [AI ledger checklist](#13-ai-ledger-checklist)
14. [Integrations checklist](#14-integrations-checklist)
15. [Deploy / staging checklist](#15-deploy--staging-checklist)
16. [Перед commit / push checklist](#16-перед-commit--push-checklist)
17. [Что нельзя делать](#17-что-нельзя-делать)
18. [Troubleshooting](#18-troubleshooting)
19. [Where to read more](#19-where-to-read-more)
20. [Short handoff for new developer](#20-short-handoff-for-new-developer)

---

## 1. Краткий вывод

Backend Comisio — **Express 5 + Prisma 5 + Postgres + JWT**. Daily flow:

```bash
npm install                              # один раз
npm run dev                              # backend + frontend локально (concurrently)
# работаешь над фичей...
npm test --workspace backend             # после каждого изменения
npm run predeploy:local                  # ПЕРЕД commit (gate)
git commit -m "..."
git push origin dev                      # auto-deploy → staging.evometr.ru
```

**5 неотъемлемых правил:**
1. **Никогда** `prisma db push` / `migrate reset` (shell-блокировано в скриптах + предупреждение audit-report)
2. **Никогда** `req.body.userId` как owner — только `req.userId` из `authMiddleware`
3. **Никогда** AI коин списания на fallback/error пути
4. **Никогда** secrets в логи (`logger.error('[scope] msg', err)` ОК; `logger.error(token)` — нет)
5. **One block = one commit** — не миксуй schema change с UI/logic change

---

## 2. Что это за проект

**Comisio** — CRM для риэлторов и агентств недвижимости. Public brand: comisio.ru. Internal code name: RieltCRM (исторический). Production live с **2026-05-29**.

**Workspaces (npm) — 4 пакета:**
| Workspace | Что делает | Stack |
|---|---|---|
| `backend` | Express API сервер | Node + TS + Prisma + Postgres |
| `frontend` | React SPA + Telegram Mini App shell | React 19 + Vite + Tailwind v4 |
| `telegram-bot` | Telegram bot (polling) | Node.js (отдельный process) |
| `eu-gateway` | EU-located proxy к Anthropic API | Fastify + HMAC signing |

Workspaces объявлены в `package.json:workspaces`. `eu-gateway` — НЕ в workspaces (отдельный package но в monorepo).

**Branches → environments:**
| Branch | Environment | URL |
|---|---|---|
| `dev` | Staging (auto-deploy) | `https://staging.evometr.ru` |
| `main` | Production (auto-deploy с явным approval) | `https://comisio.ru` + `https://www.comisio.ru` |

---

## 3. Как устроен backend (one-screen overview)

```
backend/src/
├── app.ts                  ← Express app + middleware chain
├── scheduler.ts            ← node-cron jobs
├── config/env.ts           ← validateProductionEnv (JWT_SECRET ≥32 chars и т.д.)
├── routes/                 ← 11 route groups (1 файл на entity)
├── controllers/            ← 11 controllers (parse req → call service → format response)
├── services/               ← 18 services (бизнес-логика + Prisma calls)
├── middleware/
│   ├── auth.middleware.ts  ← JWT cookie/Bearer
│   └── isAdmin.middleware.ts
├── validators/             ← Zod schemas (3 patterns: validate() / validateXxxBody / safeParse)
└── utils/
    ├── prisma.ts           ← Singleton Prisma client
    ├── ownership.ts        ← assertClientOwned / PropertyOwned / DealOwned + resolveOwned*
    ├── jwt.ts              ← signToken / verifyToken (HS256, getJwtSecret helper)
    ├── logger.ts           ← Winston (использовать вместо console.*)
    └── telegramInitData.ts ← Telegram Mini App HMAC verify

backend/prisma/schema.prisma  ← 17 моделей; ИЗМЕНЕНИЕ = отдельный блок с approval
backend/test/                 ← 25+ тест-файлов, 520 tests total
backend/scripts/              ← db-push-guard.sh, smoke-check.sh, одноразовые admin
```

Request lifecycle (полный): `comisio-backend-architecture.md` Section 4.

---

## 3a. AI Runtime — статус для агентов (2026-06-10)

> Async AI задачи (очередь + воркер) **полностью реализованы и switch-on-able, но
> ВЫКЛЮЧЕНЫ по умолчанию.** Прочитай это перед любой работой рядом с AI Runtime.

**Архитектура (DB-backed очередь, без Redis):** `ai_jobs`/`ai_job_attempts` →
адаптер очереди (`services/ai-runtime/db-ai-job-adapter.ts`) → in-process воркер
(`worker-skeleton.ts`) → диспетчинг по `taskType` → раннер задачи → биллинг → кэш
инсайтов. Поток реальной задачи: **AI job → worker dispatch → weekly_report runner
→ provider call → `ai_insights` cache write → success → charge-once.**

**Гейты (оба обязательны, по умолчанию false):**
- `AI_RUNTIME_ENABLED` — мастер-гейт. Без него Job API возвращает `503 AI_RUNTIME_DISABLED` и воркер не стартует.
- `AI_RUNTIME_WORKER_ENABLED` — гейт воркера. Воркер стартует только если оба true.
`app.ts` вызывает `maybeStartAiRuntimeWorker()` после `listen` и `stopAiRuntimeWorker()`
в graceful shutdown; `maybeStart` сам себя гейтит (возвращает null при выключенных гейтах).

**Миграции (накатить до включения гейтов на любом env):**
`20260609103430_add_ai_runtime_jobs`, `20260610090000_add_ai_insights` — обе аддитивные.

**Жёсткие инварианты (их охраняет BL-211 §7a–g / §8b — не нарушай):**
- **Provider-вызов разрешён ТОЛЬКО в `services/ai-runtime/tasks/weekly-report-runner.ts`**
  (делегирует в `claude.service.requestClaudeJson`; `parseLeadText` не трогать). Нигде
  больше в ai-runtime (контроллеры, роуты, адаптер, биллинг, insights, worker) провайдера нет.
- **Списание кредитов ТОЛЬКО в `services/ai-runtime/billing.ts`** (`chargeAiJobOnSuccess`,
  charge-on-success, exactly-once через `chargedLedgerId`-latch). Воркер вызывает финализатор
  `maybeChargeAiJobOnSuccess` ПОСЛЕ `markJobSucceeded`, но сам не списывает.
- **`worker_skeleton_echo`** — provider-free, non-billable (для смоука/диагностики).
  **`weekly_report`** — первая реальная биллинг-задача (5 кредитов), включена в Job API
  allow-list, но только за гейтом + explicit POST (page-load НИКОГДА не создаёт job).
- **Чтение кэша инсайтов (`ai_insights`) НИКОГДА не списывает и не зовёт провайдера**
  (lazy/cached; `MISSING/READY/STALE/GENERATING/FAILED`; placeholder/system = `isAiGenerated:false`).
- `lead_parsing` остаётся синхронным (отдельный путь, не трогать).

**Не делай без owner-approval:** включать гейты в **проде**; mass-провайдер weekly_report;
менять биллинг/раннер/insights/провайдер-транспорт; AI-виджеты на фронте.

**Load smoke:** `load-tests/k6/ai-runtime-smoke.js` (ECHO-ONLY, provider-free) +
runbook `ai-workspace/qa/ai-runtime-load-smoke-1-runbook.md`. Лимитер создания job —
30/15мин/IP (без bypass), 429 ожидаемы.

**Standing cleanup (после любого smoke):** снять `AI_RUNTIME_ENABLED`/`AI_RUNTIME_WORKER_ENABLED`
если не должны оставаться включёнными; снять `LOAD_TEST_BYPASS_IPS`; ротировать load-test токен.

**Dashboard AI widget (готово, DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1):** первый user-facing AI surface — `frontend/.../dashboard/components/WeeklyReportWidget.tsx`. Читает кэш через `GET /api/ai/insights/dashboard/weekly-report` (authed, **НЕ runtime-gated** — read всегда безопасен; safe DTO + `runtimeEnabled`; **рендер НИКОГДА не генерит/не списывает**). Generate/Refresh = explicit `POST /api/ai/jobs` taskType=weekly_report (gated + billed on success). `createJob` помечает insight GENERATING на enqueue. Старый "AI · что важно" strip был non-AI heuristic mislabelled AI → переименован в "Сводка · что важно" (honest). Контракт: `dashboard-weekly-report-widget.contract.test.ts` + guard §8c.

**Admin AI Runtime (готово, ADMIN-VISIBILITY-1):** админ-наблюдаемость очереди —
`services/adminAiRuntime.service.ts` + `controllers/admin-ai.controller.ts` + 5 роутов под
`isAdminMiddleware` (`/api/admin/ai/jobs`, `/jobs/:id`, `/queue-health`, `/jobs/:id/retry`,
`/jobs/:id/cancel`). Read paths + контролы **не зовут провайдера, не списывают, не создают
новых job**. Safe DTO = только скаляры+derived (без payload/result/секретов). Cancel = адаптер
`cancelAiJob`; **retry = guarded re-queue** FAILED/EXPIRED+**uncharged**→QUEUED (через worker→billing,
без двойного списания). Фронт: `features/admin/AdminAiRuntimeSection.tsx` (read-only на рендере;
действия через `ConfirmDialog`). Контракт: `admin-ai-runtime.contract.test.ts` + guard §8d.

**AI safety rail (готово, KILL-SWITCH-1 / BL-198g):** центральный модуль `services/ai-runtime/safety.ts` —
единый источник kill-switch'ей (`isAiRuntimeEnabled`/`isAiRuntimeWorkerEnabled`, реэкспорт worker-config)
+ **provider budget guard**. Pure `readProviderBudgetConfig(env)` + `evaluateProviderBudget(config, spend)`
(disabled/ok/daily_exceeded/monthly_exceeded/spend_unknown → **fail-closed блокирует** / fail-open пускает).
DI `createAiRuntimeSafety`: `getProviderSpendCents` (сумма `ai_usage_ledger.providerCostUsd` за день+месяц →
центы; ошибка запроса → null), `assertProviderBudgetAvailable` (throws `AiProviderBudgetExceededError`),
`getAiRuntimeSafetyStatus` (admin-снимок флагов/лимитов/spend, **без секретов**), `assertCanCreateAiJob`
(→ billing pre-flight = user-block 403 + credits 402, без списания/провайдера). Env (default OFF, в `.env.example`):
`AI_PROVIDER_BUDGET_ENABLED`, `AI_PROVIDER_DAILY/MONTHLY_SPEND_LIMIT_CENTS`, `AI_PROVIDER_FAIL_CLOSED=true`.
**Guard стоит в weekly_report runner НЕПОСРЕДСТВЕННО перед `requestClaudeJson`** (job может быть поставлен
в очередь до исчерпания бюджета — поэтому проверка в runner, не только в контроллере); блок → terminal
`AI_PROVIDER_BUDGET_EXCEEDED`, **без вызова провайдера, без списания, без READY insight**; runner теперь также
помечает insight FAILED на любом провале. Runtime OFF → `POST /api/ai/jobs` 503 + **admin retry 503** (cancel
остаётся разрешён) + dashboard Generate disabled + **кэш всё ещё читается**; worker OFF → нет обработки;
`isAiBlocked` → 403; нет кредитов → 402. Admin queue-health + `AdminAiRuntimeSection` показывают safety-бейджи.
Контракт: `ai-runtime-safety.test.ts` + guard **§7f** (runner зовёт budget guard ДО провайдера). Без схемы/миграции/deps.

**Provider cost в ledger (готово, AI-PROVIDER-COST-LEDGER-1):** budget guard теперь **dollar-accurate** —
реальная стоимость провайдера пишется в `ai_usage_ledger.providerCostUsd` и питает лимиты. `requestClaudeJson`
уже возвращает `providerCostUsd`/`providerCostRub`/токены/модель (считает `computeProviderCost` из токенов);
runner раньше **отбрасывал** их (узкий тип deps). Теперь: runner **захватывает** `providerUsage: TaskProviderUsage`
и кладёт в success-результат → worker **прокидывает** его в финализатор (`chargeOnSuccess(jobId, providerUsage)`)
→ `chargeAiJobOnSuccess({ jobId, providerCostUsd, … })` передаёт в **единственный существующий** вызов
`spendAiCredits(…, { providerCostUsd, … })`, который уже пишет колонку. `providerCostUsd` — это **infra-метрика
стоимости, НЕ списание кредитов** (кредиты = продуктовая цена, weekly_report = 5). **Exactly-once не затронут**:
стоимость едет на единственном charge-spend; `already_charged`/crash-recovery/latch-lost не списывают повторно →
не дублируют стоимость; echo non-billable (нет строки, нет стоимости); failed/cancelled/budget-blocked → нет
charge, нет стоимости. Без схемы/миграции/deps (колонка + `SpendOptions.providerCostUsd` уже были). Guard §7d
усилен (worker прокидывает `providerCostUsd`, но не трогает `aiUsageLedger` — billing единственный writer).
Контракт: billing cost-threading + null + already-charged-no-recount + echo-no-cost + source-scan; runner/worker
forwarding; **end-to-end** safety-тест (два charged $6 weekly_report → $12 → guard блокирует на $10/день).

**Provider output hardening (готово, WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1):** первый реальный
`weekly_report` provider smoke (1 UI-job `cmq7urdxw…`) **дошёл до провайдера и упал БЕЗОПАСНО** —
3/3 attempts, `invalid_provider_output`, **без charge / без ledger / insight FAILED** (логи
`09:14:48.101Z`/`09:14:57.571Z`/`09:15:10.171Z`) → доказал движок end-to-end + safe-failure. **Причина:**
наивный парсер `indexOf('{')…lastIndexOf('}')` склеивал два brace-региона, когда модель оборачивала JSON
(markdown-fence / prose-преамбула / schema-echo) → детерминированный fail. **Фикс:** усиленная JSON-only
инструкция; tolerant **dependency-free** `extractJsonObjectFromModelOutput` (already-object / plain / fenced /
prose / BOM; сначала whole-parse — отвергает top-level array; затем сканирует ВСЕ сбалансированные `{…}` спаны
и берёт первый, который парсится в объект → пропускает невалидный schema-echo); строгий
`parseWeeklyReportProviderOutput` (summary обязателен; списки capped; safe normalization) с **content-free
reason-токенами** (`invalid_json`, `missing_required_field:summary`, `top_level_array`, …), которые кладутся в
safe `errorMessage` и показываются в admin **обрезанными**. **Raw provider output нигде не логируется/не
хранится/не отдаётся** (§7f усилен). Invalid output остаётся **без списания** (нет ledger, нет chargedLedgerId,
нет READY insight, insight FAILED); `providerCostUsd` по-прежнему пишется на success; budget guard по-прежнему
блокирует до вызова провайдера. Без схемы/миграции/deps. +13 тестов (без реального провайдера). backend 1758/1758.

**Plaintext fallback (готово, WEEKLY-REPORT-PLAINTEXT-FALLBACK-1):** второй реальный smoke (1 UI-job
`cmq7vk301…`) снова **дошёл до провайдера и упал БЕЗОПАСНО** — 3/3, `invalid_provider_output — no_json_object`,
**без charge**: усиленный JSON-парсер корректно не нашёл JSON-объект, т.к. провайдер вернул **plain-text**
отчёт. **Фикс:** `parseWeeklyReportProviderOutput` теперь **только при `no_json_object`** вызывает
`buildWeeklyReportPlaintextFallback(raw)` — снимает BOM + обёрточный код-fence, trim, и принимает
контентный отчёт как `{ title, summary:<sanitized>, highlights:[], risks:[], nextActions:[], metrics:{} }`.
**Консервативные reject** (safe content-free reason-токены, без raw output): `empty_output`, `output_too_short`
(< 40 символов / < 40 букв-цифр), `provider_error_text` (transport/refusal-фразы), `html_output`,
`unsafe_content` (secret-маркеры). Sanitized-текст хранится **только** как `summary` (cap 2000); raw output
нигде не логируется/не хранится/не отдаётся. Любой ДРУГОЙ JSON-сбой (`invalid_json`/`top_level_array`/
`not_an_object`/`missing_required_field`) по-прежнему падает жёстко + без списания. На success-фоллбэке —
обычный путь: SUCCEEDED → READY insight → charge **ровно один раз** → `providerCostUsd` пишется. Дашборд без
изменений (пустые массивы не рендерятся — `List` возвращает null). Backend-only; без схемы/миграции/deps.
+13 тестов (без реального провайдера). backend 1771/1771.

**⚠️ Cleanup (owner, STILL OUTSTANDING после обоих smoke-окон):** на staging `LOAD_TEST_BYPASS_IPS` оставался
активным — снять; вернуть `AI_RUNTIME_ENABLED`/`AI_RUNTIME_WORKER_ENABLED` в `false`; ротировать любой
засветившийся токен.

**Real provider smoke ✅ PASS (TINY-WEEKLY-REPORT-PROVIDER-SMOKE-1, Run #3, 2026-06-10):** реальный платный
путь `weekly_report` подтверждён end-to-end на staging (`https://staging.evometr.ru`), dashboard UI, **1 job**
(id `cmq7w2r5…`): **SUCCEEDED, 1/3 attempts, ~8.0s** → `ai_insights` READY (`generatedByJobId` совпал) →
**списано 5 кредитов** → строка `AiUsageLedger` есть → `chargedLedgerId` установлен → **`providerCostUsd` =
$0.0055 сохранён и виден в admin-finance** (model `sonnet-4-6`, in 326 / out 300 токенов, ≈0.49 ₽, latency
~7.9s) → дашборд показал кэш, без дубликата job/charge от рендера → admin job/attempt/ledger/insight linkage
корректны. Полный billable-цикл AI Runtime доказан на реальном провайдере.

**Report rendering (готово, WEEKLY-REPORT-RESULT-RENDERING-1):** дашборд теперь рендерит недельный AI-отчёт
аккуратными секциями, **никогда не сырым JSON**. Причина: виджет рендерил `insight.content` напрямую, а у
успешного отчёта `content` (или его `summary`) может прийти как **JSON-строка** (объект или double-encoded) →
пользователь видел `{"title":…}`. Фикс (только фронт): NEW pure-модуль
`frontend/.../components/weeklyReportContent.ts` — `normalizeWeeklyReportContent(content, fallbackSummary)`
принимает структурированный объект / JSON-строку / double-encoded summary / plain-text; парсит строки **только
через `JSON.parse`** (без eval), **никогда не бросает** (битый JSON → текст), **никогда не возвращает сырые
скобки** для парсящегося входа; нормализует списки `string[]` и `{title,text}[]`; metrics → безопасные
label/value-бейджи (вложенные объекты пропускаются). Виджет рендерит title/summary/«Что важно»/«Риски»/«Что
сделать дальше»/metrics + мягкий хинт для summary-only; CSS переносит длинный текст (без overflow), премиум-дарк
сохранён. Без регрессий состояний/баннеров/CTA/no-render-generation/bounded-polling. Без backend/schema/deps.
+3 source-scan контракта + проверка нормалайзера на 9 кейсах; backend 1774/1774.

**⚠️ Cleanup (owner, OUTSTANDING после smoke-PASS):** вернуть `AI_RUNTIME_ENABLED`/`AI_RUNTIME_WORKER_ENABLED`
в `false`; снять `LOAD_TEST_BYPASS_IPS`; ротировать любой засветившийся токен.

**Job-status UX (готово, FRONTEND-STATUS-1):** дашборд-виджет `weekly_report` показывает понятный статус задачи —
NEW pure `frontend/.../components/aiJobStatus.ts` (маппинг всех 7 значений `AiJobStatus` → label/тон/polling/canRetry;
`mapAiJobErrorCopy` для безопасных кодов вкл. `invalid_provider_output`/`AI_PROVIDER_BUDGET_EXCEEDED`;
`formatAttemptText` «Попытка N из M») + `AiJobStatusBadge` + `AiJobProgressNotice` (таймлайн «Создано → В очереди →
Обработка» + attempt + timeout-копия). Терминальные не-успехи маппятся в безопасную копию; **job `result` никогда не
читается/не показывается**; bounded polling / no-POST-on-render / one-job-per-click сохранены. Только фронт; +10 тестов;
backend 1789/1789.

**Production rollout (готово как DOCS, AI-RUNTIME-ROLLOUT-CHECKLIST-1 / DOCS-1):** операционный runbook
[`ai-workspace/qa/ai-runtime-production-rollout-checklist.md`](../qa/ai-runtime-production-rollout-checklist.md) —
proven status / safety model / staging cleanup / prod preflight / пошаговое включение (сначала **1 job**) / rollback
(только конфиг-гейты) / monitoring / demo-script / caveats / next backlog. **AI Runtime staging-validated end-to-end;
production rollout НЕ выполнен — prod-гейты остаются OFF до owner-controlled §E; production-трафик провайдера не
запускался.** Откат = только переключение гейтов в `false` (без schema/data). Рекомендуемый следующий блок:
**AI-RUNTIME-PROD-ROLLOUT-1**.

**Soft admin controls (готово, ADMIN-AI-RUNTIME-CONTROLS-1):** второй, application-level слой выключателей ПОВЕРХ
hard env-гейтов (Coolify). Админ может только СУЗИТЬ доступ — никогда не может включить AI, если hard env выключен.
Хранится в `ai_runtime_control` (single-row; миграция `20260610120000_add_ai_runtime_control`, аддитивная). NEW
`runtime-control.service.ts`: `getAiRuntimeControl` (read-only, без записи; нет строки → безопасные дефолты all-on),
`updateAiRuntimeControl` (upsert + actor + reason), и чистые `computeEffectiveRuntime`/`computeEffectiveWorker`
(**effective = hardEnv && soft && !emergencyStop**). `safety.ts` `getAiRuntimeSafetyStatus()` расширен полями
hard/soft/effective/emergencyStop/generatedAt (старые `runtimeEnabled`/`workerEnabled` = hard env сохранены).
`createJob` → **503 `AI_RUNTIME_ADMIN_DISABLED`** до preflight/enqueue, если soft-runtime выключен или emergency stop
(без charge/provider/ledger; кэш-чтения работают). Воркер получил per-tick `shouldProcess()` ПЕРЕД claim → soft-пауза/
emergency останавливают обработку без рестарта (очередь сохраняется, провайдер не вызывается). Админ-эндпоинты
`GET`/`PATCH /api/admin/ai/runtime-controls` (isAdminMiddleware; PATCH аудируется через `auditLog`). Админ-UI:
панель "Управление AI Runtime (soft)" (read-only hard-env бейджи, effective статус, soft-тумблеры, emergency stop,
предупреждения + "Env/Coolify остаётся верхним hard-выключателем", ConfirmDialog на опасные действия). Быстрый
soft-откат без редеплоя = Emergency stop. +19 тестов; backend 1808/1808.

**Безопасные следующие шаги:** AI-RUNTIME-PROD-ROLLOUT-1 (по чеклисту, owner-driven); опционально admin-finance UI
с `providerCostUsd` (округлённо; raw usage/prompt не показывать); AI-WEEKLY-REPORT-V2-PROMPT-QUALITY-1;
опционально ADMIN-AI-CONTROLS-AUDIT-VIEW-1 (показать аудит `ai_runtime_controls_updated` в админке).

**AI платформа / направление (AI-CONTROLLER-DOCS-1):** AI-блок развивается как платформа — каждая новая AI-фича
добавляется per feature/user/model/tariff/taskType, идёт через AI Runtime и со временем управляется из одной
admin-секции **"AI Controller"**. Канон: `ai-workspace/architecture/ai-controller-architecture.md` (чеклист AI-блока,
целевая архитектура AI Controller [11 под-секций], правила платформы для новых AI-фич, рекомендуемый порядок,
минимальный "sellable wow" пакет). Правила платформы (enforced review + source-scan): все async/billable AI — через
AI Runtime; нет прямых вызовов провайдера из контроллеров/фронта; нет вызова провайдера на рендере; запись в ledger
только из billing; никаких секретов/промптов/raw-output в UI; каждый taskType = cost+model+permissions+cache+
admin-visibility+error-mapping+tests; failed/cancelled/budget-blocked не списывают; admin может только СУЗИТЬ, env — hard switch.

**Admin AI Providers + маршрутизация моделей (ADMIN-AI-PROVIDER-CONTROL-1, MODEL-ROUTER-2, ADMIN-AI-PROVIDER-SAVE-DEFAULT-FIX-1 — на dev `6b08d82`, live на staging; prod/`main` = `8ff59d8`, ещё не промотировано):** конфиг провайдеров в таблице `ai_provider_configs` — **секреты в БД не хранятся**, реальные ключи только в env. Статус ключа env-derived (`providerKeyStatus`; `providerKeyStatus('anthropic')` засчитывает EU-gateway-конфиг, не только прямой Anthropic-ключ). UI может показывать env-дефолты; «Сохранить (в БД)» материализует DB-override строку (upsert) даже при значениях = env-дефолтам, бейдж переключается env→БД. Текстовые useCases `lead_parse`/`task_parse`/`message_reply` маршрутизируются через admin-конфиг, разрешённый provider/model пишется в `ai_usage_ledger`; **OpenAI text-транспорт намеренно не реализован** (`IMPLEMENTED_TEXT_PROVIDERS = ['anthropic','eu_gateway']`); классы отказа `provider_disabled`/`provider_unsupported`/`provider_key_missing`. Возможности: Anthropic / EU Gateway = текстовый AI; OpenAI Whisper = голосовая транскрипция (STT) — Anthropic/EU не являются прямым аудио-STT. Диагностика: `lastSuccessAt`/`lastErrorAt`/`lastErrorClass`. Голос на staging пока не работает (`OPENAI_API_KEY` отсутствует → OPENAI-VOICE-STAGING-ENABLE-1). Канон: `ai-controller-architecture.md`.

Полная история: `ai-workspace/current-status.md` + `ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md`.

---

## 4. Локальный запуск

### Первичная установка (один раз)

```bash
# 1. Клонировать репозиторий
git clone <repo-url>
cd rielt_crm_mvp

# 2. Установить зависимости (workspace install + postinstall prisma generate)
npm install

# 3. Создать .env файлы из .env.example
cp backend/.env.example backend/.env
cp eu-gateway/.env.example eu-gateway/.env
cp frontend/.env.example frontend/.env

# 4. Заполнить .env реальными values (см. Section 5)

# 5. Накатить миграции (если новая база)
npm run db:migrate --workspace backend
# или для подключения к существующей prod-like staging DB:
# DATABASE_URL=... npx prisma generate --schema=backend/prisma/schema.prisma
```

### Daily запуск

```bash
# Backend + frontend параллельно (concurrently, два цвета вывода: blue/green)
npm run dev

# Только backend
npm run dev:backend                # ts-node src/app.ts на http://127.0.0.1:5001

# Только frontend
npm run dev:frontend               # vite на http://127.0.0.1:5173 (--host)

# Только Telegram bot (отдельный workspace, требует CRM_API_URL env)
npm run dev:telegram
```

### Local URLs

| Сервис | URL |
|---|---|
| Backend API | `http://127.0.0.1:5001` |
| Backend health | `http://127.0.0.1:5001/api/health` |
| Frontend SPA | `http://127.0.0.1:5173` |
| Prisma Studio | `http://localhost:5555` (после `npm run db:studio --workspace backend`) |
| EU gateway (local) | `http://localhost:3100` (см. `eu-gateway/.env.example`) |

### Что НЕ коммитить

- `.env` (любой) — содержит секреты. `.env.example` — единственный committed template
- `node_modules/`, `dist/`, `backend/dist/`, `frontend/dist/`, `eu-gateway/dist/`
- `logs/` — winston file transports пишет туда
- `ai-workspace/.DS_Store`, `ai-workspace/architecture/comisio-developer-handbook.docx` — local-only

`scripts/pre-deploy.sh` уже whitelist-ит local artifacts при working-tree check.

---

## 5. Env files и переменные

**Источник:** `*/env.example` файлы + code references. Никогда не выдумывай env vars — если что-то не задокументировано, см. follow-up notes ниже.

### Backend (`backend/.env.example`)

| Группа | Vars | Secret? | Notes |
|---|---|---|---|
| App | `NODE_ENV`, `HOST`, `PORT` | no | Production: `production` / `0.0.0.0` / `5001` |
| CORS / Frontend | `FRONTEND_URL`, `PUBLIC_API_BASE_URL` | no | `FRONTEND_URL` — comma-separated; staging=`https://staging.evometr.ru`; prod=`https://comisio.ru,https://www.comisio.ru` |
| Database | `DATABASE_URL`, `POSTGRES_PASSWORD` | **yes** | Postgres connection string |
| Auth | `JWT_SECRET` (**≥32 chars**), `USE_SUPABASE_AUTH` | **yes** / no | Production-enforced ≥32 chars в `config/env.ts`; `USE_SUPABASE_AUTH=false` default |
| Admin | `ADMIN_EMAILS` | no | comma-separated |
| Email | `SMTP_HOST/PORT/USER/PASS/FROM` | yes (`SMTP_PASS`) | Для password reset emails |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_SECRET`, `TELEGRAM_BOT_USERNAME` | **yes** (TOKEN+SECRET) | Bot integration |
| Avito | `AVITO_CLIENT_ID`, `AVITO_CLIENT_SECRET`, `AVITO_WEBHOOK_SECRET` | **yes** (SECRET+WEBHOOK) | OAuth + webhook |
| AI | `CLAUDE_PARSING_MODEL` | no | default `claude-haiku-4-5` |
| Logging | `LOG_LEVEL`, `AUTH_DEBUG` | no | `info` / `false` defaults |
| Supabase (legacy) | `SUPABASE_URL/ANON_KEY/SERVICE_ROLE_KEY` | yes | Только если migrating from Supabase |

**Needs follow-up (документация ещё не идеальна):**
- ⚠️ `backend/.env.example` всё ещё содержит `ANTHROPIC_API_KEY=sk-ant-CHANGE_ME`. По правилу (AGENTS.md + architecture handbook Section 12) **ANTHROPIC_API_KEY должен быть ТОЛЬКО на EU gateway**, не в RU backend. Эта строка legacy — игнорируй при заполнении `backend/.env`.
- ⚠️ `backend/.env.example` не документирует `AI_GATEWAY_ORIGIN` и `AI_GATEWAY_SHARED_SECRET` — оба используются в backend (`app.ts:36` + сервисы для подписи запросов к EU gateway). Должны быть установлены в production. Default `AI_GATEWAY_ORIGIN`: `https://*.evometr.ru` (CSP wildcard, см. SECURITY-HARDENING-1B for future tightening).
- ⚠️ Telegram bot prod env требует **2 gotchas** (см. `current-status.md` production rollout):
  - `CRM_API_URL` должен включать `/api` суффикс (e.g. `https://comisio.ru/api`, не `https://comisio.ru`)
  - `NODE_OPTIONS=--dns-result-order=ipv4first` (иначе IPv6 timing problems на некоторых хостах)

### EU Gateway (`eu-gateway/.env.example`)

| Var | Notes |
|---|---|
| `ANTHROPIC_API_KEY` | **Лежит только здесь** (не в RU backend) |
| `GATEWAY_SHARED_SECRET` | HMAC; **должен совпадать** с backend `AI_GATEWAY_SHARED_SECRET`; generate: `openssl rand -hex 32` |
| `PORT` | default `3100` (Caddy terminates TLS, proxies сюда) |
| `NODE_ENV` | `production` |
| `MAX_RPS` (optional) | default `20` (429 если выше) |
| `TIMESTAMP_TOLERANCE_SEC` (optional) | default `300` (5 min anti-replay window) |

### Frontend (`frontend/.env.example`)

| Var | Notes |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Legacy Supabase; dev-only |
| `VITE_API_URL` | API base; default `http://127.0.0.1:5001/api` |

**Правило:** никогда не committ `.env`. Только `.env.example` идёт в git.

---

## 6. Команды: daily / validation / dangerous

### ✅ Safe daily

| Команда | Что делает |
|---|---|
| `npm install` | Workspace install + postinstall (`db:generate --workspace backend`) |
| `npm run dev` | `concurrently` backend + frontend (blue/green output) |
| `npm run dev:backend` | Только backend (`ts-node src/app.ts`) |
| `npm run dev:frontend` | Только frontend (`vite --host 127.0.0.1`) |
| `npm run dev:telegram` | Telegram bot (`npm run dev --workspace telegram-bot`) |
| `npm test --workspace backend` | **520+ тестов backend**, ~5 секунд |
| `cd eu-gateway && npm test` | 31 HMAC signing тестов EU gateway |
| `npm run build` | Build backend + frontend |
| `npm run build:backend` / `npm run build:frontend` | По отдельности |
| `npm run db:studio --workspace backend` | Prisma Studio GUI (localhost:5555) |
| `npm run db:generate --workspace backend` | Regenerate Prisma client (после schema change) |
| `npm run lint --workspace frontend` | ESLint (frontend only) |

### ✅ Safe validation (gate перед commit)

| Команда | Что делает |
|---|---|
| `npm run predeploy:local` | **Orchestrator:** branch check (`dev`) + working-tree clean + Prisma destructive scan + backend tests + backend build + frontend build + eu-gateway tests + drift checks |
| `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` | Same но допускает dirty tree (для проверки текущих edits) |

**Acceptance gate:** все 5 шагов должны быть зелёные перед `git push origin dev`.

### ⚠️ Approval required (НЕ запускать без разрешения owner-а)

| Команда | Почему опасно |
|---|---|
| `npm run db:migrate --workspace backend` | `prisma migrate dev` — создаёт миграцию + apply локально; SCHEMA CHANGE |
| `npm run db:migrate:deploy --workspace backend` | `prisma migrate deploy` — apply на target DB (staging/prod) |
| `bash backend/scripts/smoke-check.sh` (с custom BASE_URL=prod) | Прод запросы — OK для read-only health/HTML; но check где target указывает |
| `bash backend/scripts/db-push-guard.sh --force-dev && npx prisma db push` | Local-dev only с явным `--force-dev` подтверждением; **НИКОГДА не staging/prod** |
| `npx ts-node backend/scripts/fix-deal-types.ts` | One-off admin data migration |
| `npx ts-node backend/scripts/grant-ai-credits.ts` | Manual AI credits adjustment — money-critical |
| `npx ts-node backend/scripts/reset-password.ts` | Admin password reset utility |
| `git push origin main` | **Production deploy** — требует явный owner approval |
| `git push --force` любой branch | Может перезаписать чужую работу |

### 🚨 Forbidden (никогда)

| Команда | Что произойдёт |
|---|---|
| `npm run db:push --workspace backend` | **Shell-blocked**: возвращает `exit 1` с сообщением "ЗАПРЕЩЕНО! prisma db push удаляет данные. Используй: npm run db:migrate -- --name описание" |
| `npx prisma db push` (без guard) | Может drop columns/tables silent; **никогда** на staging/prod |
| `npx prisma migrate reset` | **Стирает все данные** |
| `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` без явного owner approval | Невосстановимо |
| `ALTER COLUMN type` без plan | Может потерять данные |
| `git commit --no-verify` | Skip pre-commit hooks (sigvalidation, secret scan, etc.) |
| `git commit --no-gpg-sign` | Skip signing (требуется по AGENTS.md) |
| Hardcode `evometr.ru` / `comisio.ru` в runtime code | Защищено `backend/test/deploy-hardening.contract.test.ts` |
| Логировать `ANTHROPIC_API_KEY`, `AI_GATEWAY_SHARED_SECRET`, JWT, password, API key, OAuth tokens | Защищено `backend/test/security-hardening.contract.test.ts` |
| `console.log/error/warn/info/debug` в `backend/src/{routes,controllers,services,middleware}` | Используй `logger` (winston); защищено strict 0-tolerance test |
| Списание AI коина на fallback / error / no-key path | Защищено `backend/test/ai-ledger.contract.test.ts` (29 invariant tests) |

---

## 7. Prisma workflow

### Safe daily

```bash
# Regenerate Prisma client (после pull или после schema change)
npm run db:generate --workspace backend

# Studio для inspection
npm run db:studio --workspace backend
```

### Schema change (требует approval)

**Правила:**
- Schema change = **отдельный коммит**, не миксуй с UI/logic change
- **Additive only по умолчанию** (добавлять fields/models/indexes — safe; удалять = двух-шаговая миграция)
- Migration name: `<topic>-<short-description>` (например `add_property_avito_publication`)
- **Всегда читай** generated SQL в `prisma/migrations/<timestamp>_<name>/migration.sql` перед merge
- Для required field — нужен backfill plan

```bash
# 1. Отредактируй backend/prisma/schema.prisma
# 2. Создай миграцию локально
cd backend
npx prisma migrate dev --name add_descriptive_name
# (или из root: npm run db:migrate --workspace backend -- --name add_descriptive_name)

# 3. Прочитай generated SQL
cat prisma/migrations/<timestamp>_add_descriptive_name/migration.sql

# 4. Тесты должны пройти
npm test --workspace backend

# 5. Commit schema + migration вместе
git add prisma/schema.prisma prisma/migrations/<timestamp>_*/
git commit -m "schema: add X for Y reason"

# 6. Deploy миграции на staging (apply миграцию на target DB)
# Через Coolify env, который автоматически делает: npx prisma migrate deploy
```

### 2-step removal (для удаления field/model)

```
Deploy A:
  - Stop reading/writing field в коде
  - НЕ удалять field из schema yet
  - Deploy и убедиться что код не использует field

Deploy B (отдельный коммит):
  - Удалить field из schema
  - Создать миграцию (DROP COLUMN)
  - Migration name: drop_<field>_after_a
  - Deploy
```

### Forbidden Prisma operations

См. Section 6 "Forbidden". Скрипт `backend/scripts/db-push-guard.sh` защищает от случайного `prisma db push` на проде. `package.json:db:push` shell-блокирован.

---

## 8. Как добавить новый endpoint

См. detailed step-by-step в [`comisio-backend-architecture.md` Section 16](comisio-backend-architecture.md). Кратко:

### 10-step checklist

```
1. Define entity / use-case (POST /api/<entity>/<action>?)
2. Check Prisma schema — needs new field? → STOP, отдельный блок с approval
3. Choose validation pattern:
   - Pattern A (route-level validate() middleware) — preferred для нового entity
   - Pattern B (validateXxxBody() in controller) — если entity уже использует
   - Pattern C (safeParse в controller) — admin endpoints
4. Add Zod schema (validators/schemas.ts или validators/<entity>.validator.ts)
5. Add service function (services/<entity>.service.ts) с userId-scoping:
   - WHERE clauses include `userId` или `ownerId`
   - Cross-entity refs через utils/ownership.ts (assertClientOwned etc.)
   - prisma.$transaction для multi-step мутаций
6. Add controller (controllers/<entity>.controller.ts):
   - Использовать req.userId! (server-resolved), НЕ req.body.userId
   - Error mapping: VALIDATION_ERROR → 400; NOT_OWNED → 404; success → 200/201
7. Add route (routes/<entity>.routes.ts):
   - router.use(authMiddleware) — на router-level если все routes protected
   - Pattern A: router.post('/', validate(Schema), controller.create)
   - Wire-up в app.ts если новый route group
8. Add 5 obligatory tests:
   - Auth required (no cookie → 401)
   - Validation invalid payload (400 с понятным error)
   - Ownership isolation (user B → 404)
   - Success path (200/201 + body shape)
   - Edge / null handling
9. Validation:
     npm test --workspace backend
     npm run build --workspace backend
     npm run build --workspace frontend  # если касался shared contracts
     PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local
10. Update docs:
    - current-status.md (TL;DR entry)
    - history/completed-work.md (retrospective)
    - backlog.md (mark task ✅ done)
    Commit: один блок = один commit
```

### Что test проверит автоматически

`backend/test/backend-contract-hardening.contract.test.ts` (13 tests, 37 documented exceptions) автоматически проверит:
- Новая mutating route либо имеет validation pattern (A/B/C) либо в `MUTATION_EXCEPTIONS` list с rationale
- Controllers НЕ trust `req.body.userId`/`ownerId`/`req.params.userId`
- Routes НЕ импортируют `prisma`
- Controllers с direct `prisma.*` import только в whitelist (tasks, auth)
- Global error handler не leak stack

`backend/test/security-hardening.contract.test.ts` (12 tests) проверит:
- 0 console.* в backend runtime
- 0 secret env interpolation в logger/console calls

---

## 9. Как добавить новую backend-фичу

**Feature ≠ endpoint.** Feature может быть multi-endpoint flow (например "import CSV"), новая integration, новый scheduled job, или admin tool.

### Workflow

1. **Architecture review** — где живёт логика?
   - Новый scheduled job → `backend/src/scheduler.ts`
   - Новая integration → `backend/src/services/<name>.service.ts` + `controllers` + `routes` если есть UI
   - Admin tool → `backend/src/controllers/admin.controller.ts` + новый route group если много actions
   - Background webhook → public route (как Avito incoming-message или Telegram webhook)

2. **Secret management** — добавляются новые env vars?
   - Update `backend/.env.example` с placeholder values
   - Update `backend/.env.example` comment где сказано как получить
   - Update этот handbook Section 5
   - **Никогда** не commit реальные значения

3. **Schema change** — нужен новый Prisma model?
   - **STOP** — schema change = отдельный блок (см. Section 7)
   - Создай feature на текущей schema если возможно (через JSON field, например)

4. **Endpoints** — следуй Section 8 checklist для каждого нового endpoint

5. **Tests** — см. Section 10 (как минимум contract тест для feature boundaries)

6. **Docs** — обнови:
   - `current-status.md` (TL;DR)
   - `comisio-backend-architecture.md` Section 12 (integrations boundaries) если feature — это integration
   - `history/completed-work.md` (retrospective)

7. **Commit + validation** (Section 16)

---

## 10. Как добавить тест

### 5 типов тестов

| Тип | Где | Когда писать |
|---|---|---|
| **Service unit** | Mock Prisma, проверить service-функцию | Pure logic helpers (например `csvEscape`, `commissionAmount`) |
| **Controller** | Через supertest, проверить HTTP status/body | Validation flows, error mapping |
| **Ownership** | Контролируемая Prisma + проверка изоляции по userId | Любой mutating endpoint |
| **Contract / source-scan** | `fs.readFileSync` + regex over file content | Lock invariants без runtime (URL hardcoding, secret logging, ownership patterns) |
| **Integration / E2E** | (минимально используется в backend; нет dedicated framework) | Avoid unless stable pattern |

### Templates

**Source-scan contract test (наиболее частый pattern в Block 3):**

```ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

test('<entity>.routes.ts: mutating routes require authMiddleware', () => {
  const src = readBackend('src/routes/<entity>.routes.ts')
  assert.ok(/router\.use\(\s*authMiddleware\s*\)/.test(src),
    '<entity>.routes.ts должен делать router.use(authMiddleware)')
})

test('<entity>.service.ts: queries фильтруют by userId', () => {
  const src = readBackend('src/services/<entity>.service.ts')
  // Sliding-window scan: каждый prisma.*.* call должен иметь userId/ownerId в окне 250 chars
  const callRe = /prisma\.\w+\.(findFirst|findMany|create|update|delete|deleteMany|upsert|count)\s*\(/g
  for (const match of [...src.matchAll(callRe)]) {
    const window = src.slice(match.index ?? 0, (match.index ?? 0) + 250)
    assert.ok(/userId|ownerId/.test(window),
      `prisma call без user-scoping: ${window.slice(0, 200)}`)
  }
})
```

**Ownership test (для mutation endpoints):**

```ts
// Pattern из clients.ownership.test.ts:
// 1. Create user A + user B
// 2. Create entity owned by A
// 3. Verify B's request returns 404 (не 403, чтобы не leak existence)
// 4. Verify A's request succeeds
```

См. existing tests как reference: `clients.ownership.test.ts`, `deals.ownership.test.ts`, `properties.ownership.test.ts`, `tasks.ownership.test.ts`.

### Test runner

`backend/package.json:test` использует native Node test runner:

```bash
TS_NODE_PROJECT=tsconfig.test.json node --test -r ts-node/register "test/**/*.test.ts"
```

Никаких dependencies (Jest, Mocha, Vitest). Assertion: `node:assert/strict`.

---

## 11. Contract/source-scan tests: как они работают

**Идея:** тесты, которые читают source code как строку (через `fs.readFileSync`) и проверяют патерны через regex. Не требуют DB, network, mock-ов. Защищают **архитектурные** инварианты, которые легко регрессировать silently.

### Существующие contract tests (snapshot 2026-06-04)

| File | Что pin-ит |
|---|---|
| [`deploy-hardening.contract.test.ts`](../../backend/test/deploy-hardening.contract.test.ts) | CORS allowlist alignment (`staging.evometr.ru` не `test.evometr.ru`); smoke-check default; runtime не reference stale staging host |
| [`settings.contract.test.ts`](../../backend/test/settings.contract.test.ts) | Settings layer: auth, userId-scoping в каждом Prisma/Supabase call, reveal-once API key contract, TeamMember owner-protection, module/role whitelists, 0 console-secrets |
| [`avito.contract.test.ts`](../../backend/test/avito.contract.test.ts) | Avito integration: 3 public routes whitelist, controller secret hygiene (0 access/refresh tokens в response), OAuth state flow (crypto.randomBytes + lookup-before-exchange + one-time delete), webhook secret check, feed XML escapeXml на 5 entities, logging hygiene |
| [`telegram-backend.contract.test.ts`](../../backend/test/telegram-backend.contract.test.ts) | Telegram backend: webhook auth (другой header `x-telegram-bot-api-secret-token`), sendStatus(200)-before-async-handler anti-block, `handleBotWebhook` @deprecated marker (ADR-009), rate-limit bypass design lock, cross-tenant pending endpoints, Mini App auth controller (initData validation + SAFE_INIT_DATA_ERRORS whitelist) |
| [`security-hardening.contract.test.ts`](../../backend/test/security-hardening.contract.test.ts) | Security posture: 0 console.* в backend runtime tree (filesystem walk), no secret env interpolation in logs, cookie/JWT/bcrypt/CORS/CSP/rate-limit invariants, PINNED DEFERRED для APIKEY-HASH-AT-REST / AVITO-TOKEN-ENCRYPT-AT-REST / SECURITY-HARDENING-1B |
| [`backend-contract-hardening.contract.test.ts`](../../backend/test/backend-contract-hardening.contract.test.ts) | Validation discipline: каждая mutating route либо validation pattern либо documented exception с rationale (37 exceptions); controllers не trust req.body.userId; routes не импортируют prisma; controllers с direct prisma whitelist (tasks, auth); 13 CRM core schemas присутствуют |
| [`backend-test-gaps.contract.test.ts`](../../backend/test/backend-test-gaps.contract.test.ts) | Analytics + Deals CSV + Property photo delete: route auth, userId-scoping, response shape, csvEscape, Content-Type+Disposition+BOM, ownership-before-delete, double-scoped deleteMany |
| [`ai-ledger.contract.test.ts`](../../backend/test/ai-ledger.contract.test.ts) | 5 AI ledger mutation paths shape + Decimal precision + atomic transactions + anti-race updateMany + callStatus values + creditsBalanceAfter consistency. **Money-critical.** |
| [`telegram-intake.contract.test.ts`](../../backend/test/telegram-intake.contract.test.ts) | Telegram intake AI charging invariants (3-state coin policy), linkChatByToken atomic + anti-replay, bot.js no hardcoded URLs / no secret logging |

### Почему source-scan тесты не "хрупкие"

- Они **не пытаются переписать code** при изменении — они только **fail** если pattern broke
- Когда code intentionally меняется (например, refactor), нужно **синхронно обновить test** — это feature, не bug (тест документирует current contract)
- Для PINNED DEFERRED tests: они **fail когда work начинается** — это reminder обновить test после fix

### Когда писать contract test

- При закрытии audit risk (как Block 3: R1-R6, R12)
- При добавлении новой integration с public-facing routes
- При migration legacy code куда регрессия может быть critical (money/security/auth)
- При documenting trade-off / deferred work как PINNED

---

## 12. Ownership / auth checklist

При добавлении/изменении любого endpoint, проверь:

- [ ] Route file имеет `router.use(authMiddleware)` (или explicit per-route)
- [ ] Public routes объявлены ДО `router.use(authMiddleware)` (см. Avito + Telegram patterns)
- [ ] Admin routes используют `isAdminMiddleware` на route-level (новый код), НЕ controller-level
- [ ] Controller получает owner identity из `req.userId!` (set by authMiddleware), **никогда** из `req.body.userId` / `req.body.ownerId` / `req.params.userId`
- [ ] Service-функция принимает `userId: string` первым параметром
- [ ] Все Prisma queries по user-owned models содержат `userId` или `ownerId` в WHERE clause
- [ ] Все Supabase queries фильтруются `.eq('user_id', userId)` (или `.eq('id', userId)` для `profiles` где primary key = user id)
- [ ] Cross-entity refs (clientId, propertyId, dealId) проверяются через `utils/ownership.ts` (`assertClientOwned` / `PropertyOwned` / `DealOwned` / `resolveOwned*Id`)
- [ ] Get/Update/Delete by id: `findFirst({ where: { id, userId } })`, НЕ `findUnique({ where: { id } })` без последующего userId check
- [ ] Errors: 404 (не 403) при NOT_OWNED — чтобы не leak existence чужой записи
- [ ] Telegram bot routes: derive userId через `findSettingsByChatId(chatId)`, **не trust chatId как userId**
- [ ] Avito routes: token-based public routes резолвят owner через server-side row lookup (feed_token → `AvitoAccount.userId`, avitoUserId → `account.user_id`, state → `avito_oauth_states.user_id`)

---

## 13. AI ledger checklist

При работе с AI calls / credits, проверь:

- [ ] **5 фиксированных mutation paths** в `ai-credits.service.ts` (НЕ создавать новые):
  - `spendAiCredits` — negative creditsDelta; ТОЛЬКО после успешного provider call с `callStatus: 'success'`
  - `refundAiCredits` — positive; race condition recovery
  - `grantMonthlyCredits` — positive; cron job или admin grant
  - `topupAiCredits` — positive; после успешной YooKassa оплаты
  - `updateLedgerProviderUsage` — metadata only (providerCostUsd/Rub, durationMs, callStatus); НЕ менять creditsDelta
- [ ] **3-state coin invariant:**
  - Provider success → `aiUsed=true` → `spendAiCredits` → **1 coin**
  - Provider error/timeout → `aiUsed=false` → НЕ spend → **0 coins**
  - No API key → `aiUsed=false` → НЕ spend → **0 coins**
  - Race (parse OK, spend throws) → `coinsSpent=0` + `warnings: ['coins_spend_failed']`
- [ ] **Никогда** direct `prisma.aiUsageLedger.create(...)` вне 5 paths
- [ ] **Никогда** менять `creditsDelta` через update
- [ ] **Никогда** менять pricing constants (`aiProviderCost.service.ts`) без owner approval
- [ ] Admin AI Finance CSV export — column whitelist (17 fields, см. `adminAiFinance.service.ts`); **никогда** включать `rawText`/`prompt`/`apiKey`/`secret`/JWT
- [ ] Audit log: admin mutations (grant/revoke plan/coins/block-ai) пишут в `PlatformAuditLog` через `audit-log.service.ts`

Защищено: `ai-ledger.contract.test.ts` (29 tests), `ai-credits.service.test.ts` (22 tests), `adminAiFinance.service.test.ts` (35 tests). Total **86 tests** на AI ledger / money-control layer.

---

## 14. Integrations checklist

### Telegram

- [ ] Bot routes (`/api/telegram/bot/*`) self-authenticate через `x-telegram-bot-secret` header (env `TELEGRAM_BOT_SECRET`)
- [ ] Webhook route (`/api/telegram/webhook`) использует **другой header** `x-telegram-bot-api-secret-token` (per Telegram spec)
- [ ] `botWebhook` controller вызывает `res.sendStatus(200)` ПЕРЕД async `handleBotWebhook` (anti-block Telegram retry)
- [ ] Mini App auth (`POST /api/auth/telegram-miniapp`) использует `verifyTelegramInitData` (HMAC SHA-256 timingSafeEqual + 24h expiry) + whitelist `SAFE_INIT_DATA_ERRORS`
- [ ] userId резолвится через `findSettingsByChatId(chatId)` или Mini App `userSettings.telegramChatId` — **никогда** trust chatId напрямую
- [ ] Production env gotchas (см. Section 5): `CRM_API_URL` с `/api` суффиксом + `NODE_OPTIONS=--dns-result-order=ipv4first`
- [ ] **Никогда** не менять `telegram-bot/*` runtime в backend-блоках (отдельный workspace)

### Avito

- [ ] OAuth state — `crypto.randomBytes(24).toString('hex')` (192-bit entropy), persisted в `avito_oauth_states` с `user_id`, deleted после lookup (one-time use)
- [ ] OAuth callback validates state ПЕРЕД token exchange (throws `AVITO_INVALID_STATE`)
- [ ] Feed XML (`/feed/:token.xml`) — public, gated by `feed_token` URL param → `getAccountByFeedToken` requires `is_active=true`
- [ ] Incoming message webhook — gate `x-avito-secret` header check (env `AVITO_WEBHOOK_SECRET`) ПЕРЕД любым `req.body` access
- [ ] `ingestIncomingMessage` derives userId через `account.user_id` lookup (не из payload)
- [ ] Feed XML использует `escapeXml` helper (5 entities: `&`, `<`, `>`, `"`, `'`)
- [ ] Response shapes НЕ возвращают `access_token`/`refresh_token`/`client_secret` (только `hasToken: boolean` indicator в `getAccount`)
- [ ] `disconnectAccount` nulls tokens + `is_active=false`

### EU AI Gateway

- [ ] Backend подписывает request через HMAC: `signMessage(secret, timestamp + "." + body)` (см. `services/claude.service.ts`)
- [ ] Gateway verifies signature через `verifySignature` + 5-min timestamp tolerance (anti-replay)
- [ ] `ANTHROPIC_API_KEY` живёт **ТОЛЬКО** на EU gateway, **никогда** в RU backend env
- [ ] `AI_GATEWAY_SHARED_SECRET` (backend) **должен совпадать** с `GATEWAY_SHARED_SECRET` (gateway)
- [ ] **Никогда** не менять `eu-gateway/*` runtime в backend-блоках

### Email

- [ ] `nodemailer` через `utils/email.ts`
- [ ] SMTP env: `SMTP_HOST/PORT/USER/PASS/FROM`
- [ ] Используется только для password reset (current scope; см. EMAIL-AUDIT-1 backlog для full audit)
- [ ] **Никогда** не логировать SMTP credentials

---

## 15. Deploy / staging checklist

### Local staging push (типичный flow)

```bash
# Pre-flight (gate)
npm run predeploy:local

# Если зелёное:
git push origin dev
# → Coolify webhook → auto-deploy → staging.evometr.ru
```

### Post-deploy smoke

```bash
# Staging
BASE_URL=https://staging.evometr.ru bash backend/scripts/smoke-check.sh

# Production (только с approval)
BASE_URL=https://comisio.ru bash backend/scripts/smoke-check.sh
```

5 endpoints проверяются: `/api/health`, `/app/dashboard`, `/app/integrations`, `/tg/auth`, `/` (root SPA).

### Production deploy

**Требует явный owner approval.** Никогда не push на `main` без подтверждения.

```bash
# Owner-approved sequence:
git checkout main
git merge dev
git push origin main
# → Coolify auto-deploy → comisio.ru
# Smoke check:
BASE_URL=https://comisio.ru bash backend/scripts/smoke-check.sh
```

### CI workflows (`.github/workflows/`)

- `deploy.yml` — env-driven Coolify webhook trigger (UUIDs из GitHub secrets); никаких hardcoded URLs
- `quality.yml` — pre-merge quality checks (verify локально через `npm run predeploy:local`)

---

## 16. Перед commit / push checklist

**Каждый раз перед `git commit`:**

```
[ ] npm test --workspace backend           → 520/520 pass
[ ] npm run build --workspace backend      → tsc clean
[ ] npm run build --workspace frontend     → no Vite warning (если касался shared contracts)
[ ] cd eu-gateway && npm test              → 31/31 (если касался gateway/signing)
[ ] PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local  → "Pre-deploy checks passed."
[ ] git status --short                     → только intended changes (no debug logs)
[ ] grep "console\." backend/src           → 0 hits (защищено security-hardening test)
[ ] grep "req.body.userId" backend/src     → 0 hits (защищено contract-hardening test)
[ ] Commit message — descriptive ("test(backend): X" / "fix(backend): Y" / "docs: Z")
[ ] One block = one commit                 → не миксуй schema change с UI change
```

**Перед `git push origin dev`:**

```
[ ] Final `npm run predeploy:local` (без ALLOW_DIRTY, на committed state)
[ ] Branch confirm: `git branch --show-current` → `dev`
[ ] Recent log review: `git log --oneline -5` → нет случайных коммитов
[ ] Update docs:
    [ ] ai-workspace/current-status.md (TL;DR entry)
    [ ] ai-workspace/history/completed-work.md (retrospective)
    [ ] ai-workspace/tasks-drafts/backlog.md (mark ✅ done если closes task)
```

**Перед `git push origin main`:**

```
[ ] Owner approval (explicit)
[ ] Predeploy ZE на main branch
[ ] Smoke check после deploy
[ ] Production rollback plan known (revert commit + push)
```

---

## 17. Что нельзя делать

Compiled forbidden list (полный — см. `comisio-backend-architecture.md` Section 17). Краткий top-list:

- 🚨 `npm run db:push` или `npx prisma db push` (на любом окружении кроме local-dev с `--force-dev` guard)
- 🚨 `npx prisma migrate reset` (стирает данные)
- 🚨 `DROP TABLE` / `DROP COLUMN` / `TRUNCATE` без owner approval
- 🚨 `ALTER COLUMN type` без backfill plan
- 🚨 Hardcoding `evometr.ru` / `comisio.ru` в runtime code
- 🚨 Логирование секретов (template literals с `${process.env.SECRET_X}` или прямой `console.log(process.env.X)`)
- 🚨 Размещение `ANTHROPIC_API_KEY` в RU backend env (только EU gateway)
- 🚨 `git push --force` на main
- 🚨 Production deploy без owner approval
- 🚨 `git commit --no-verify` / `--no-gpg-sign`
- 🚨 Mixing schema change с UI/logic в одном commit
- 🚨 Списание AI коина на fallback / error / no-key path
- 🚨 `console.*` calls в `backend/src/{routes,controllers,services,middleware}` (используй logger)
- 🚨 `req.body.userId` / `req.body.ownerId` / `req.params.userId` как owner identity (используй `req.userId`)
- 🚨 Direct `prisma.*` import в новом controller (whitelist: только `tasks`, `auth`)
- 🚨 Удаление `validate(Schema)` middleware из existing route без approval
- 🚨 Возврат `err.stack` / `err.message` клиенту в global error handler

---

## 18. Troubleshooting

| Проблема | Вероятная причина | Направление fix-а |
|---|---|---|
| `npm test --workspace backend` падает после добавления route | Контракт-тест нашёл missing validation/auth | Добавь `validate(Schema)` или validateXxxBody, или добавь exception в `MUTATION_EXCEPTIONS` в `backend-contract-hardening.contract.test.ts` с rationale (≥10 chars) |
| Тест `mutating-route coverage` fails: "validate() middleware либо documented exception" | Новая POST/PUT/PATCH/DELETE route без validation pattern (A/B/C) | См. Section 8 step 3-7; добавь Zod schema + использование |
| `backend.runtime.tree: 0 console.*` fails | console.log/error/warn/info/debug в `backend/src/{routes,controllers,services,middleware}` | Замени на `logger.error('[scope] message', err)` из `utils/logger.ts` |
| Контракт-тест `controllers не trust req.body.userId` fails | Контроллер читает userId из request body/params | Замени на `req.userId!` (set by `authMiddleware`); если route bypass auth — review дизайн |
| `npm run predeploy:local` fails: "Working tree has dirty files" | Uncommitted changes | Commit/stash или `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` для проверки текущих edits |
| `npm run predeploy:local` fails: "Expected branch dev" | Не на dev branch | `git checkout dev` |
| `npm run predeploy:local` fails: "Forbidden prisma migrate reset reference found" | `prisma migrate reset` упоминание в package.json/scripts/CI | Удали reference (даже в commented out code) |
| CORS error в браузере (staging/prod) | `FRONTEND_URL` env не задан или origin не в allowlist | Backend safe defaults включают `staging.evometr.ru` + `comisio.ru` + `www.comisio.ru` + localhost; добавь нужный origin в `FRONTEND_URL` env (comma-separated) |
| `npm run db:push` returns "ЗАПРЕЩЕНО" + exit 1 | `package.json:db:push` shell-блокирован (по дизайну) | Используй `npm run db:migrate -- --name <descriptive>` |
| Frontend build warning: chunk >500 kB | Lazy splitting нарушен (re-imported eager somewhere) | Проверь `frontend/vite.config.ts:rollupOptions.output.manualChunks` |
| `cd eu-gateway && npm test` fails: HMAC verify | Backend `AI_GATEWAY_SHARED_SECRET` ≠ gateway `GATEWAY_SHARED_SECRET` | Sync env vars; `openssl rand -hex 32` для нового shared secret |
| `JWT_SECRET is required` на backend startup | env var отсутствует или короче 32 chars | Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` и положи в `backend/.env` |
| Telegram bot не получает messages в prod | env gotchas: `CRM_API_URL` без `/api` суффикса ИЛИ IPv6 timing | См. Section 5 follow-up notes — установи `CRM_API_URL=https://comisio.ru/api` + `NODE_OPTIONS=--dns-result-order=ipv4first` |
| `prisma migrate dev` fails: "drift detected" | DB schema не совпадает с migrations | Review SQL; рассмотри `migrate reset` ТОЛЬКО на local-dev (после backup) |
| AI provider 401/403 | `ANTHROPIC_API_KEY` отсутствует на EU gateway ИЛИ shared secret mismatch | Verify env на gateway side; check `cd eu-gateway && npm test` |
| Photo upload fails (avatar) | uploadLimiter (20/15min) или 2MB body limit или MIME issue | Check `app.ts:118-125` для limiter; check `express.json({ limit: '2mb' })`; future SETTINGS-CONTRACT-1 may add MIME guard |
| Prisma Studio не запускается | `DATABASE_URL` не задан | Set `DATABASE_URL` в `backend/.env`; затем `npm run db:studio --workspace backend` |

---

## 19. Where to read more

| Документ | Когда читать |
|---|---|
| [`comisio-backend-architecture.md`](comisio-backend-architecture.md) | Когда нужны архитектурные правила: lifecycle, route→controller→service pattern, validation patterns, ownership rules, AI ledger invariants, deploy assumptions |
| [`comisio-developer-handbook.md`](comisio-developer-handbook.md) | Общий developer handbook (frontend + backend high-level) |
| [`comisio-frontend-architecture.md`](comisio-frontend-architecture.md) | Frontend архитектура (если касается shared contracts API) |
| [`comisio-qa-testing-contracts.md`](comisio-qa-testing-contracts.md) | QA / manual testing flows + 3-state AI coin invariant + 16 frontend architecture invariants |
| [`../reports/backend-architecture-audit-1.md`](../reports/backend-architecture-audit-1.md) | Audit snapshot 2026-06-03; 18 risk register, recommended hardening sequence (полная история закрытия рисков в update log) |
| [`../reports/block-2-visual-structure-summary.md`](../reports/block-2-visual-structure-summary.md) | Owner-facing Block 2 (frontend Comisio 2.0 visual polish) summary |
| [`AGENTS.md`](../../AGENTS.md) | Общие правила для агентов (cross-cutting; production rollout gotchas) |
| [`../current-status.md`](../current-status.md) | Снимок текущего state (last update этого session); читай первым |
| [`../history/completed-work.md`](../history/completed-work.md) | Полный лог завершённых блоков с retrospective-ми |
| [`../tasks-drafts/backlog.md`](../tasks-drafts/backlog.md) | Открытые задачи (BL-xxx) |
| [`../tasks-drafts/next-execution-plan.md`](../tasks-drafts/next-execution-plan.md) | Recommended next steps |
| [`../tasks-drafts/product-roadmap.md`](../tasks-drafts/product-roadmap.md) | Long-term product roadmap |

---

## 20. Short handoff for new developer

Скопируй следующему разработчику/агенту:

```
Comisio backend live на dev branch → staging.evometr.ru.
Production live на main → comisio.ru.

Daily flow:
  npm install                              # один раз
  npm run dev                              # backend + frontend локально
  # работаешь над фичей
  npm test --workspace backend             # 520+ тестов
  PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local  # gate
  git commit + git push origin dev         # auto-deploy → staging

5 hard rules (defended source-scan тестами):
  1. Никогда prisma db push / migrate reset
  2. Никогда req.body.userId как owner (только req.userId)
  3. Никогда AI коин на fallback/error path (только на success)
  4. Никогда console.* в backend runtime tree (только logger)
  5. One block = one commit (schema change = отдельный коммит)

Перед добавлением endpoint — прочти:
  ai-workspace/architecture/comisio-backend-developer-handbook.md Section 8
  ai-workspace/architecture/comisio-backend-architecture.md Section 16

Контракт-тесты в backend/test/*.contract.test.ts проверяют архитектурные
инварианты автоматически. Если тест fails — читай error message + rationale в
test file (в комментариях документировано почему правило существует).

Открытые задачи: ai-workspace/tasks-drafts/backlog.md
Текущий статус: ai-workspace/current-status.md
Полный лог: ai-workspace/history/completed-work.md
Архитектурные правила: ai-workspace/architecture/comisio-backend-architecture.md
```

---

## Update log

- **2026-06-04** — BACKEND-DEVELOPER-HANDBOOK-1 ✅ — первый коммит handbook-а. Snapshot после BACKEND-TEST-GAPS-1 (backend 520/520, gateway 31/31). Source: verified `package.json` + `*/env.example` + `backend/scripts/` + existing architecture doc. Не invent commands/env vars; 3 documentation gaps маркированы как "needs follow-up" (Section 5).

---

**Конец документа.** Backend developer handbook готов для использования. Изменения handbook — отдельные коммиты с описанием.
