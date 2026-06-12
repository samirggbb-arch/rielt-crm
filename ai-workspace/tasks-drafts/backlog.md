# Бэклог задач — Comisio (RieltCRM)

**Назначение:** хранить идеи и задачи до того как они превратятся в task-файлы в `/tasks/`.  
**Язык:** русский.  
**Обновлён:** 2026-05-31  

> Этот файл — не план спринта. Это место где задачи ждут своей очереди.  
> Когда задача «готова к реализации» — создаётся файл в `/tasks/` по шаблону
> из `ai-workspace/tasks-drafts/task-template.md`.

---

## Telegram prod rollout (2026-06-12)

- **DEV-TO-MAIN-TELEGRAM-RELIABILITY-ROLLOUT-1** `🟢 preflight GREEN — READY, awaiting owner «go»` — контролируемый
  dev→main релиз всего Telegram reliability/product блока. Read-only preflight выполнен: dev `734f256` на 22 коммита
  впереди main `ae33e37` (FF возможен); все foundation-коммиты закоммичены; 5 аддитивных миграций
  (drafts/draft_events/inbox_events/outbox_messages/runtime_leases) — CREATE TABLE+индексы, без деструктива; backend
  1924/1924 + bot 255/255 + сборки чистые; staging и prod `/api/health` 200. НЕ выполнено (owner-gated): merge, prod
  `prisma migrate deploy`, деплой backend+bot, prod smoke. Полный runbook (команды + smoke A–F + rollback) в
  `qa/telegram-production-rollout-1.md`. **Owner говорит «go» → выполнить Steps 1–5.** Перед prod: подтвердить bot
  `:300x` health (lease.acquired/нет 409), один runtime, webhook пустой, старые RU остановлены.

## Telegram live staging smoke fixes (2026-06-12)

- **TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1** `✅ done 2026-06-12` — 3 фикса по итогам owner live-смоука (детерминированно,
  без миграций/env/runtime). (1) Пустые admin Telegram-логи → `listTelegramInboxEventsForUser` теперь матчит
  `OR:[{userId},{chatId:<связанный чат>,userId:null}]` (события с не-разрезолвленным userId этого же пользователя) +
  возвращает `telegramLinked` (UI: «Нет Telegram-связки» vs «Нет записей»); чужих не показывает, body userId не
  доверяется. (2) Интент пересланного лида: НОВЫЙ `resolveForwardedIntent` — явные покупка-маркеры (куплю/ипотека)
  держат buy даже при малом бюджете, `интересует` нейтрально, нейтрально+≤500k→rent, Авито≠продажа → «Авито … 70 тыс» =
  Аренда. (3) Показ «Не разобрал показ» на коротких командах → конкретные кл-/дата-время уточнения + переиспользование
  showing-date pending-flow. telegram-bot 252→255, backend 1923→1924; сборки чистые. **Деплой-нота: если 2&3 ещё
  воспроизводятся на staging — передеплоить bot-контейнер на HEAD (код уже корректен).** См. smoke QA §20 +
  `completed-work.md`. Возможный follow-up: TELEGRAM-SHOWING-DATE-NL-1 (понимать «завтра в 15» в pending-flow дате,
  сейчас только `15.05 19:30`/ISO).

## Telegram staging rollup smoke (2026-06-12)

- **TELEGRAM-STAGING-ROLLUP-SMOKE-AFTER-RELIABILITY-1** `🟡 preflight GREEN / live PENDING owner` — rollup smoke всего
  Telegram reliability+product блока перед dev→main. Dev/CI-сторона verified: staging `/api/health`→200; bot-secret
  роуты (lease/outbox/inbox/leads)→401 (guarded, subsystems live); 5 reliability-миграций присутствуют; dev @ `33d532c`;
  тесты/билд re-certified (bot 252/252, backend 1923/1923, build exit 0). Недоступно из dev/CI → owner-чеклист на
  staging: bot health `:3001` (`lease.acquired`/нет 409), `docker ps` single-runtime, live-сценарии A–H (Telegram-чат +
  админка) — каждый замаплен на проходящее автопокрытие в smoke QA §19. **Gate dev→main на завершении owner §19 live
  checklist.** См. `qa/telegram-product-layer-staging-smoke-1.md` §19 + `completed-work.md`.
- **TELEGRAM-BACKEND-BOT-HEALTH-PASSTHROUGH-1** `⬜ optional follow-up` — (non-blocking) добавить backend-side
  passthrough/aggregation bot-health (бот сейчас отдаёт `/health` на своём `:3001`; у backend нет `/api/health/telegram`).
  Удобно для мониторинга без доступа к runtime-хосту. Не блокер для rollout.
- **DEV-TO-MAIN-TELEGRAM-RELIABILITY-ROLLOUT-1** `⬜ gated` — после зелёного §19 live checklist: контролируемый
  dev→main rollout reliability-блока (additive миграции через `prisma migrate deploy`). Owner-approved.
- **TELEGRAM-BOT-LATENCY-AFTER-MOVE-1** `🟡 backend GREEN / live PENDING owner` — измерена staging backend latency из
  dev/CI (30 сэмплов/endpoint через НОВЫЙ безопасный `qa/scripts/measure-telegram-latency.sh`): `/api/health` p50 379ms;
  bot-secret guard-роуты p50 ~360–378ms = идентично → reliability-middleware добавляет ~0 overhead; 0% ошибок. Разбивка
  соединения: ~360ms = ~3 WAN-RTT от удалённого probe; backend-compute single-digit ms (реальный бот co-located в EU).
  PENDING owner: L-1 bot health `:3001`, L-2 text→draft (<2s), L-3 confirm→write (через дельты `telegram_draft_events`),
  L-4 replace-prompt, L-5 outbox sanity. YELLOW (нет структурного риска; GREEN когда L-2/L-3 < 4s). См.
  `qa/telegram-latency-after-move-1.md` + `completed-work.md`. Follow-ups: TELEGRAM-RUNTIME-METRICS-1,
  TELEGRAM-LATENCY-OPTIMIZE-1, TELEGRAM-BACKEND-BOT-HEALTH-PASSTHROUGH-1.
- **TELEGRAM-RUNTIME-METRICS-1** `⬜ follow-up` — эмитить тайминги (inbound→draft, confirm→write, outbox send) из бота
  для постоянного latency-мониторинга (вместо разовых owner-замеров).

## Telegram lead intake (2026-06-12)

- **TELEGRAM-PARSE-FORWARDED-LEAD-1** `✅ done 2026-06-12` — детерминированный парсинг пересланных/скопированных лидов
  (WhatsApp/Авито/Циан/Домклик/сырой текст/TG-форвард) → чистый черновик «Создать лида?». БЕЗ AI (AI-intake остаётся
  fallback). НОВЫЙ чистый `telegram-bot/src/forwardedLeadParser.js`: `normalizeForwardedLeadText` (чистит «Переслано
  от…»/строки-ярлыки площадок/ссылки/эмодзи/дубли; строки с цифрами не трогает), `detectLeadSource`
  (avito_like/cian_like/domclick_like/whatsapp_like/forwarded_telegram[из forward-meta]/copied_message/
  unknown_lead_text), `parseForwardedLead` (чистка → переиспользует `parseLeadText` → имя-перед-телефоном, аренда при
  бюджете ≤500k, спасение безъюнитного бюджета «70 000», source/sourceLabel/sourceTextPreview). Встроено в ЕДИНСТВЕННОГО
  lead-владельца (нет дубля черновика); «Источник: <label>» в превью; pending-flow теперь детектит форвард-лиды. Без
  backend/миграции/env/runtime изменений. +17 bot тестов (telegram-bot 235→252). См. smoke QA §18 + `completed-work.md`.
  Будущее: TELEGRAM-PARSE-FORWARDED-LEAD-SCREENSHOT-1 (картинки/скриншоты — вне текстового MVP).

## Local dev tooling (2026-06-12)

- **LOCAL-DEV-TELEGRAM-ENV-1** `✅ done 2026-06-12` — безопасный локальный dev-цикл: backend+frontend+бот на localhost
  против ОТДЕЛЬНОГО dev-бота (@BotFather) и локального Postgres, без деплоя/без касания staging-prod runtime/токенов/БД.
  НОВЫЕ безопасные шаблоны `backend/.env.local.example`, `frontend/.env.local.example`, `telegram-bot/.env.local.example`
  (только плейсхолдеры) + НОВЫЙ чистый `telegram-bot/src/localConfigGuard.js` (`evaluateLocalConfig` — в local-режиме
  FAIL если CRM URL = comisio.ru/api.comisio.ru/*.evometr.ru или нет токена; non-localhost CRM_API_URL = FAIL без
  `ALLOW_REMOTE_CRM_IN_LOCAL`; lease-on/non-localhost app = WARN; staging/prod → ok, отдаёт строгому `runtimeGuard`).
  Гейт `localConfigCheck()` в `bot.js` до любого обращения к backend; токен не логируется. Скрипты root `dev:bot`/`dev:all`,
  bot `check:config`. Lease выключен по умолчанию для local/dev (документировано). Mini App/туннель + webhook — вне scope.
  +12 bot тестов (telegram-bot 223→235). См. `ai-workspace/qa/local-dev-telegram-env.md` и `completed-work.md`.

## Telegram pending-flow UX (2026-06-12)

- **TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1** `✅ done 2026-06-12` — конфликт «активный clarification-флоу + новый
  actionable-запрос». При активном showing-date флоу и новом интенте бот спрашивает replace/continue вместо повторного
  «Не понял дату». НОВЫЙ чистый `telegram-bot/src/pendingFlowGuard.js` (детект интента через существующие парсеры — без
  AI; in-memory conflict-store, TTL 30 мин, один на чат) + `pending:replace_confirm|continue|cancel` колбэки. confirm
  чистит старый флоу и **переотправляет сохранённый текст через single-owner router**. Скоуп: только showing-date
  (расширяемо). Conflict-state in-memory (durable — будущая задача). telegram-bot 206→217. §16 QA-дока.
- **TELEGRAM-PENDING-FLOW-DURABLE-STATE-1** `💡 idea` — перенести pending-flow + conflict state в durable storage
  (переживает рестарт), как сделано для drafts.

---

## Frontend — SWR cached-first data layer (2026-06-11)

- **FRONTEND-SWR-DATA-LAYER-1** `✅ foundation done 2026-06-11` — кэш-первый слой данных на SWR. `swr@^2.4.1` +
  `src/lib/swr.ts` (config/keys/invalidateList/preloadDetail) + `src/hooks/useResources.ts` (useProperties/Property/
  Clients/Client/Tasks/AdminUsers/AdminUserTelegramLogs) + `<SWRConfig>` в корне. Мигрированы: AdminTelegramLogsSection
  + детали объекта (`useProperty`). **Создание объекта → новый объект открывается мгновенно** (seed detail-кэша +
  invalidate списка). Auth-aware (нет ретраев на 401/403/404). QA: `ai-workspace/qa/frontend-swr-cache-qa.md`.
- **FRONTEND-SWR-LIST-MIGRATION-2** `📋 planned` — доперевести list-state на SWR для сложных страниц (Properties list,
  Clients list, Tasks) — хуки готовы, нужна in-app runtime QA (debounce/пагинация/счётчики/сортировка/event-reload).

---

## Telegram — следующие продуктовые задачи (после prod-runtime LIVE 2026-06-11)

Production EU Telegram bot теперь LIVE (@Comisio_bot :3002 + staging @rielt_crm_bot :3001), backend совместим
(endpoints отдают 401, не 404), duplicate-polling 409 устранён (старые RU поллеры остановлены, `restart=no`). См.
`ai-workspace/qa/telegram-bot-eu-runtime-runbook.md` §2b. Следующие задачи:

- **TELEGRAM-INBOUND-LEAD-FROM-TEXT-1** `✅ done 2026-06-11` — детерминированный Draft-Action разбор входящего лида
  из свободного текста (confirm-before-save). `telegram-bot/src/textToLead.js` + `leadIntent.js`, интент `parse_lead`;
  переиспользует существующий bot-secret `/telegram/bot/leads` (без нового эндпоинта/миграции); без provider/Coin/ledger.
  Срабатывает только при распознанных имени+телефоне, иначе передаёт существующему AI-intake без изменений.
  telegram-bot 78/78, backend 1860/1860. См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-ADD-NOTE-1** `✅ done 2026-06-11` — детерминированный Draft-Action разбор «заметки» из текста
  (confirm-before-save). `telegram-bot/src/textToNote.js` + `noteIntent.js`, интент `add_note`; НОВЫЙ минимальный
  bot-secret `POST /telegram/bot/notes` дописывает в существующее поле `notes` Client/Deal (без Note-модели/миграции);
  переиспользует ambiguity-foundation (MVP — заметки по клиенту; объект/сделка → уточнение); без provider/Coin/ledger.
  telegram-bot 100/100, backend 1868/1868. См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-CREATE-SHOWING-1** `✅ done 2026-06-11` — детерминированный Draft-Action разбор «показа/просмотра»
  из текста (confirm-before-save). `telegram-bot/src/textToShowing.js` + `showingIntent.js`, интент `create_showing`;
  модель deal-centric — резолвит сделку по клиенту через НОВЫЙ read-only `GET /telegram/bot/deals/search`,
  ПЕРЕИСПОЛЬЗУЕТ существующий `POST /telegram/bot/showings` (без изменения write-пути/миграции); переиспользует
  ambiguity-foundation (`entityType:'deal'`); без provider/Coin/ledger. telegram-bot 123/123, backend 1877/1877.
  См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1** `✅ done 2026-06-11` — детерминированный Draft-Action разбор «обновления
  клиента» из текста (confirm-before-save). `telegram-bot/src/textToClientUpdate.js` + `clientUpdateIntent.js`,
  интент `update_client`; безопасные структурные поля (phone/budget/status) + дозапись заметки через НОВЫЙ
  минимальный bot-secret `POST /telegram/bot/clients/update` (только существующие колонки, без миграции);
  стеммит имя для падежей («у Анны»→«Анн»); переиспользует ambiguity-foundation; без provider/Coin/ledger.
  telegram-bot 151/151, backend 1885/1885. См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1** `✅ done 2026-06-11` — строгая маршрутизация «одно сообщение = один
  владелец интента» для входящего текста. НОВЫЙ чистый `telegram-bot/src/textRouter.js` (`runTextPipeline`): первый
  детерминированный обработчик, вернувший true, владеет сообщением и завершает пайплайн; AI-intake запускается ТОЛЬКО
  как fallback, если все детерминированные вернули false; обработчик, бросивший исключение, завершает пайплайн без AI
  (защита от двойного ответа). Порядок: task → lead → note → showing → update_client → AI. Чинит баг
  «детерминированный черновик И карточка „Распознано AI“ одновременно». telegram-bot 163/163, backend 1888/1888.
  См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-STAGING-DUPLICATE-AI-AND-DRAFT-EXPIRED-DIAGNOSTICS-1** `✅ diagnosed 2026-06-11` — причина = СТАРЫЙ
  staging-контейнер, а не баг текущего dev. В dev `d96e71e` `handleIntakeLead` вызывается ТОЛЬКО как `aiFallback`
  (нет AI-пути после `runTextPipeline`), 165/165 тестов → двойная карточка «Создать лида?»+«Распознано AI» на текущем
  коде невозможна ⇒ staging крутит старый код (до `82134d7`). «Черновик не найден или устарел» = ожидаемая потеря
  in-memory черновиков при рестарте / TTL 30 мин (будущее: TELEGRAM-DRAFT-PERSISTENCE-1, не чинить сейчас). Фикс =
  пересборка staging (§2 → `8d51a64`); +2 регресс-теста, без изменения src. Детали: §8 в
  `ai-workspace/qa/telegram-product-layer-staging-smoke-1.md`.
- **TELEGRAM-DRAFT-PERSISTENCE-1** `✅ done 2026-06-11` — Draft Actions персистентны в Postgres (`telegram_drafts`,
  additive-миграция `20260611120000_add_telegram_drafts`) через bot-secret эндпоинты (НОВЫЙ
  `backend/src/services/telegram-draft.service.ts` + `telegram-bot/src/draftClient.js`). Confirm — атомарный
  exactly-once (claim `pending→confirmed` через `updateMany`) + исполнение на сервере через существующие
  `*FromTelegram` сервисы; переживает рестарт бота (источник истины — БД); chatId-scoped ownership; старые in-memory
  id отвечают безопасно «не найден/устарел». In-memory Map теперь только write-through кэш. +9 backend + +8 bot
  тестов (backend 1888→1897, telegram-bot 181→189). Детали: §12 QA-дока. См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-STAGING-ONLY-DEPLOY-DEV-BOT-1** `✅ done 2026-06-11` — owner-safe STAGING-ONLY пересборка бота из dev
  (без main/prod). Runbook (probe → запись rollback → build `-f telegram-bot/Dockerfile` → recreate с сохранением
  inspected опций → verify → rollback) в `ai-workspace/qa/telegram-product-layer-staging-smoke-1.md` §2.
  **Owner вручную пересобрал staging из dev** (после остановки stray manual node-процессов) → health OK, новые
  product-layer файлы присутствуют в контейнере. main `ae33e37`/prod не тронуты.
- **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-1** `✅ core passed 2026-06-11` — staging smoke / QA продуктового слоя.
  Автоматический слой ЗЕЛЁНЫЙ; staging пересобран и healthy. **CORE-смоук пройден** (owner на @rielt_crm_bot): один
  детерминированный черновик лида, без дубля, без «Распознано AI», кнопка «Создать» на свежем черновике работает.
  Дубли были рантайм/процесс-уровня (stale image + ручные node-процессы + 409) — устранены. **Расширенная A–J (B–J)
  доказана автотестами, но рекомендуется ручной прогон перед релизом в main/prod** (не блокер). §3/§4 в
  `ai-workspace/qa/telegram-product-layer-staging-smoke-1.md`.
- **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-COMPLETE-1** `✅ done 2026-06-11` — зафиксированы owner-доказательства
  core-смоука в QA-доке с честным скоупингом (core passed / extended A–J recommended). Docs-only, без изменений кода.

### Telegram runtime hardening — приоритет после инцидента staging (2026-06-11)
> Инцидент (только staging; prod не тронут): дубли детерминированных черновиков лида (+ ранее дубли AI). Причины:
> (1) staging-образ был устаревший до пересборки; (2) **вне Docker** на EU крутились ручные `node src/bot.js` / `npm start`
> процессы; (3) `TELEGRAM_409` при нескольких consumers на одном staging-токене; (4) draft-expiry — ожидаемо для
> in-memory drafts после рестарта/старой кнопки/>TTL; (5) после остановки ручных процессов + пересборки staging из dev
> health стал OK, новые файлы присутствуют. Single-owner routing уже убирает дубль AI внутри приложения; оставшиеся
> дубли — рантайм-уровень (несколько pollers).

- **TELEGRAM-STAGING-SMOKE-PRODUCT-LAYER-COMPLETE-1** `⬜ planned · immediate #1` — owner фиксирует финальные
  результаты A–J staging-смоука после того как пересобранный staging-бот подтверждён healthy.
- **TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1** `✅ done 2026-06-11` — guard против ручных процессов бота вне Docker.
  НОВЫЙ чистый `telegram-bot/src/runtimeGuard.js` (runtime self-ID; по умолчанию WARN, hard-fail при
  `TELEGRAM_REQUIRE_CONTAINER=1`, если staging/prod-рантайм запущен ВНЕ управляемого контейнера) + проводка в startup
  (`runtimeIdentityCheck` в `startupDiagnostics`, лог `Telegram bot runtime: env=…, container=…, botUsername=…`, без
  токена). НОВЫЙ неразрушающий `telegram-bot/scripts/check-runtime-processes.sh` (листинг контейнеров/`docker top`/stray
  `node src/bot.js`; никогда не убивает). Pre-smoke checklist + правило no-manual-npm-start в §10 QA-дока. +9 тестов
  (`runtimeGuard.test.js`), telegram-bot 165→174; local/dev не ломается; токен не светится. См.
  `ai-workspace/history/completed-work.md`.
- **TELEGRAM-DUPLICATE-POLLING-GUARD-1** `✅ done 2026-06-11` — защита от `TELEGRAM_409` / нескольких consumers на
  одном токене. На 409 рантайм деградирует и ОСТАНАВЛИВАЕТ polling (без агрессивных ретраев, без двойной обработки) +
  останавливает интервал автоматизаций (без дублей сообщений); health отдаёт `status:down · pollingActive:false ·
  duplicatePollingDetected:true · pollingStoppedReason:duplicate_polling_consumer · lastError.code:TELEGRAM_409` (без
  секретов). `runtimeHealth.recordDuplicatePolling()` + гейт poll-цикла в bot.js. Recovery owner'а — §11 QA-дока. +7
  тестов (telegram-bot 174→181). См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-DRAFT-AUDIT-FOUNDATION-1** `✅ done 2026-06-11` — append-only аудит-трейл жизненного цикла черновика.
  НОВАЯ таблица `telegram_draft_events` (additive-миграция `20260611130000`, модель `TelegramDraftEvent`) + запись
  событий в `telegram-draft.service.ts` (created/preview_sent/confirm_requested/confirm_claimed/
  crm_write_started|succeeded|failed/cancel_requested/cancelled/expired/already_processed/ownership_rejected/not_found).
  Best-effort (не ломает exactly-once/CRM-запись), secret-safe (санитайз ошибок, без токена/PII), chatId-scoped. Бот
  репортит `preview_sent` через минимальный allowlisted эндпоинт. +8 backend + +1 bot тестов (backend 1897→1905,
  telegram-bot 189→190). §13 QA-дока. См. `ai-workspace/history/completed-work.md`.
- **TELEGRAM-RUNTIME-LEASE-LOCK-1** `✅ done 2026-06-12` — DB-backed single-active-runtime lease: ровно один активный
  runtime на bot/env. НОВАЯ таблица `telegram_runtime_leases` (additive-миграция `20260612120000`, модель
  `TelegramRuntimeLease`) + `telegram-runtime-lease.service.ts` (race-safe acquire через unique `leaseKey` + условный
  steal по `count===1`; renew только same-holder+не истёк; release только текущим holder; TTL 90s/renew 30s) +
  bot-secret эндпоинты acquire/renew/release. leaseKey `telegram-bot:<env>:<botUsername>` (без токена). Бот: НОВЫЙ
  `leaseClient.js` + `runtimeHealth.lease`; берёт lease ДО polling (FAIL CLOSED если backend недоступен), продлевает,
  останавливается при потере lease, освобождает на SIGTERM/SIGINT; off для local/dev, on для staging/prod. Дополняет
  (не заменяет) 409-guard. Health `lease` secret-safe. +6 backend + +6 bot тестов (backend 1917→1923, telegram-bot
  217→223). §17 QA-дока. См. `ai-workspace/history/completed-work.md`. Долгосрочно заменяет manual-process-guard;
  полноценный active-passive HA — будущая TELEGRAM-RUNTIME-HA-DESIGN-1.
- **TELEGRAM-RUNTIME-RUNBOOK-NO-MANUAL-NPM-START-1** `⬜ planned · docs` — строгое правило: Telegram-бот на серверах
  запускается ТОЛЬКО через управляемые Docker-контейнеры; никаких ручных `npm`/`node` фоновых процессов.
- **TELEGRAM-INBOX-EVENT-LOG-1** `✅ done 2026-06-11` — durable append-only лог входящих Telegram-событий + результат
  маршрутизации. НОВАЯ таблица `telegram_inbox_events` (additive-миграция `20260611140000`, модель `TelegramInboxEvent`)
  + сервис `telegram-inbox-event.service.ts`; bot-secret `POST /telegram/bot/inbox-events` (userId резолвится из chatId
  на сервере, текст/ошибки санитайзятся, best-effort, не ломает поток) + admin-only `GET /admin/users/:id/telegram-logs`
  + read-only секция «Telegram-логи» в админ-дровере пользователя (`AdminTelegramLogsSection`). Фиксирует handler
  (text_to_task/lead/note/showing/update_client/ai_fallback/callback_*/ignored) + routeResult + draftId. +7 backend +
  +8 bot тестов (backend 1905→1912, telegram-bot 190→198); frontend build ✅. §14 QA-дока. См. `completed-work.md`.
- **TELEGRAM-OUTBOX-RETRY-1** `✅ done 2026-06-11` — durable outbox + bounded retry для исходящих сообщений. НОВАЯ
  таблица `telegram_outbox_messages` (additive-миграция `20260611150000`, модель `TelegramOutboxMessage`) + сервис
  `telegram-outbox.service.ts` + bot-secret эндпоинты (create/sending/sent/retry/failed/due, userId на сервере). Бот:
  `outboxClient.js` + `outboxPolicy.js` (классификация transient/permanent) + `sendWithOutbox` (через него идёт `send()`)
  + retry-worker `processOutboxRetries` (60s, claim-before-resend, переживает рестарт, останавливается при degrade).
  Backoff 30s→2m→5m→15m→30m, maxAttempts 5. Telegram exactly-once НЕ гарантируется (документировано). +5 backend +
  +8 bot тестов (backend 1912→1917, telegram-bot 198→206). §15 QA-дока. См. `completed-work.md`.
- **TELEGRAM-OUTBOX-ADMIN-VIEW-1** `📋 planned` — админ-вью статуса доставки outbox (по пользователю / очередь failed).
  Хранилище + retry уже есть; нужен только read-эндпоинт + секция в админ-дровере.

### Telegram продуктовое продолжение (после рантайм-hardening)
- **TELEGRAM-PARSE-FORWARDED-LEAD-1** `📋 planned` — форвард-сообщение → черновик лида.
- **TELEGRAM-TRAVEL-BUFFER-1** `💡 idea` — буфер времени на дорогу вокруг показов.
- **TELEGRAM-PROPERTY-FROM-TEXT-1** `💡 idea` — создание объекта из текста (draft-confirm).
- **TELEGRAM-PROPERTY-LINKING-1** `💡 idea` — безопасный поиск/связывание объектов поверх ambiguity foundation
  (нужен `/bot/properties/search`).

---

## Как пользоваться

1. **Добавить задачу** — скопируй карточку ниже, заполни поля, выбери статус и приоритет.
2. **Взять в работу** — смени статус на `in progress`, создай `/tasks/NNN-название.md`.
3. **Закрыть** — смени статус на `done`, добавь ссылку на task-файл.
4. **Отложить** — смени статус на `postponed`, укажи почему.

---

## Легенда

### Статусы

| Статус | Значение |
|---|---|
| `💡 idea` | Сырая идея, ещё не оформлена |
| `📋 planned` | Идея понята, нужен task-файл |
| `✅ ready` | Task-файл готов, можно брать в работу |
| `🔄 in progress` | Агент работает |
| `✔️ done` | Реализовано, закоммичено |
| `⏸️ postponed` | Отложено с причиной |

### Приоритеты

| Приоритет | Значение |
|---|---|
| **P0** | Блокирует работу или безопасность — сделать немедленно |
| **P1** | Важно для продукта — следующий sprint |
| **P2** | Нужно, но не срочно |
| **Later** | Хорошая идея, не в ближайших планах |

---

## Сводная таблица

| ID | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|
| BL-001 | Стратегия ребрендинга → Comisio | documentation | P1 | 📋 planned |
| BL-002 | Снимок архитектуры для агентов | documentation | P1 | ✔️ done |
| BL-003 | Security checklist перед main | documentation | P1 | ✔️ done |
| BL-004 | Разбор ошибок агентов | documentation | P2 | ✔️ done |

| BL-005 | Urgency-статусы клиентов | implementation | P1 | ✔️ done |
| BL-006 | Matching клиентов и объектов MVP | implementation | P1 | 📋 planned |
| BL-007 | Lead inbox | implementation | P2 | 💡 idea |
| BL-008 | Telegram notification triggers | implementation | P1 | 📋 planned |
| BL-009 | Dashboard «что горит» | implementation | P2 | 💡 idea |
| BL-010 | Avito/Cian adapter design | design-only | P2 | 💡 idea |
| BL-011 | Лендинг Comisio | product | Later | 💡 idea |
| BL-012 | Telegram T4/T5 — E2E тест и фикс команд | test-fix | P0 | ✔️ done |
| BL-013 | Монетизация: тарифы, middleware, billing UI | design-only | P1 | 📋 planned |
| BL-014 | S6 SSH keys only — infra | infra | P1 | 📋 planned |
| BL-015 | S7 Cloudflare Proxy — infra | infra | P1 | 📋 planned |
| BL-016 | PWA manifest: имя Comisio + иконки (R4) | implementation | P1 | 📋 planned |
| BL-017 | Расширение модели Client (F1) | design-only | P1 | 📋 planned |
| BL-018 | Lead parsing через Claude API (F5) | implementation | P2 | 💡 idea |
| BL-019 | Custom dashboard drag/drop виджеты (D1-D5) | design-only | P2 | 💡 idea |
| BL-020 | Admin panel реальные метрики (A1-A6) | implementation | P2 | 💡 idea |
| BL-021 | TG-UX-4: Open Comisio deep links | implementation | P1 | ✔️ done |
| BL-022 | TG-UX-5: Качество текстов ошибок бота | implementation | P1 | ✔️ done |
| BL-023 | TG-UX-6: Telegram MVP финальный E2E | test-fix | P1 | ✔️ done |
| BL-024 | Admin / Bot Studio | design-only | Later | 💡 idea |
| BL-025 | Telegram preprod P1 hardening (F-01..F-05) | implementation | P1 | ✔️ done |
| BL-026 | TG-APP-1: Telegram Mini App — architecture plan | architecture | P1 | ✔️ done |
| BL-027 | TG-APP-3: Backend `POST /api/auth/telegram-miniapp` (HMAC auth) + frontend /tg/auth + CSP | implementation | P1 | ✔️ done |
| BL-028 | TG-APP-2: Frontend `/tg/*` router + auth shell | implementation | P1 | ✔️ done |
| BL-029 | TG-APP-4: Mini App dashboard MVP — реальные данные в `/tg/dashboard` | implementation | P1 | ✔️ done |
| BL-030 | TG-APP-5: Bot `web_app` кнопки + `setChatMenuButton` persistent menu | implementation | P2 | ✔️ done |
| BL-031 | TODAY-1: Аудит /today + дизайн «что горит» | audit | P2 | ✔️ done |
| BL-032 | TODAY-2a: Расширить getTodayForChat backend (overdue, no-contact, stuck deals) | implementation | P2 | ✔️ done |
| BL-033 | TODAY-2b: Переписать handleToday в bot.js (scoring, sections, inline buttons) | implementation | P2 | ✔️ done |
| BL-034 | AI-ARCH-1: Архитектура AI credits, лимитов и видимости | architecture | P1 | ✔️ done |
| BL-035 | AI-PARSE-1: Lead parsing hardening (модель, phone, UX) | implementation | P1 | ✔️ done |
| BL-036 | AI-LIMITS-1: Ledger + AiCreditAccount в Prisma (не Supabase) | implementation | P1 | ✔️ done |
| BL-037 | AI-LIMITS-2: Видимость баланса в CRM header + bot /ai_balance + Mini App | implementation | P1 | ✔️ done |
| BL-056 | ADMIN-PLAN-1: Admin план + Comisio Coins management | implementation | P1 | ✔️ done |
| BL-038 | AI-ACTIONS-1: AI-рекомендации /today (stuck, next action) | implementation | P2 | 📋 planned |
| BL-039 | BILLING-1: Credit top-up пакеты + YooKassa | implementation | P2 | 📋 planned |
| BL-040 | AI-INTAKE-1: Intake Router — текст + forwarded message | implementation | P1 | ✔️ done |
| BL-041 | AI-INTAKE-2: Intake Router — скриншот / vision parse | implementation | P2 | 📋 planned |
| BL-042 | AI-INTAKE-3: Intake Router — голосовая записка / STT | implementation | P3 | 📋 planned |
| BL-043 | ADMIN-AI-1: AI Admin Control Center — архитектура | architecture | P1 | ✔️ done |
| BL-048 | SEC-OPS-1: Product Safety & Ops — архитектура | architecture | P1 | ✔️ done |
| BL-049 | SEC-AUDIT-1: Иммутабельный platform_audit_log (Prisma) | implementation | P1 | ✔️ done |
| BL-050 | SEC-FLAGS-1: Feature flags + kill switches | implementation | P1 | 📋 planned |
| BL-051 | SEC-RISK-1: Risk scoring (AI + referral + payment + spam) | implementation | P2 | 📋 planned |
| BL-052 | BILLING-LEDGER-1: Payment ledger + webhook safety | implementation | P2 | 📋 planned |
| BL-044 | ADMIN-AI-2: Read-only AI admin dashboard | implementation | P1 | 📋 planned |
| BL-045 | ADMIN-AI-3: Ручные корректировки кредитов + блокировка | implementation | P1 | 📋 planned |
| BL-046 | ADMIN-AI-4: Action/model config management | implementation | P2 | 📋 planned |
| BL-047 | ADMIN-AI-5: Kill switches + abuse monitoring | implementation | P2 | 📋 planned |
| BL-053 | TARIFF-ARCH-1: Финальная модель тарифов, AI кредитов, top-up, маржа | architecture | P1 | ✔️ done |
| BL-054 | BILLING-CREDITS-1: Top-up пакеты + YooKassa webhook | implementation | P2 | 📋 planned |
| BL-055 | REF-ARCH-1: Реферальные монеты — архитектура | architecture | P2 | 📋 planned |
| BL-057 | AI-FINANCE-1: AI cost & margin reporting — архитектура | architecture | P1 | ✔️ done |
| BL-058 | AI-FINANCE-2: Миграция durationMs + callStatus + оба spend-path | implementation | P1 | ✔️ done |
| BL-059 | AI-FINANCE-3: aiProviderCost.service.ts — статический прайс-лист | implementation | P1 | ✔️ done |
| BL-060 | AI-FINANCE-4: adminAiFinance.service.ts + admin endpoints | implementation | P1 | ✔️ done |
| BL-061 | AI-FINANCE-5: Admin UI — «AI Финансы» вкладка AdminAiFinanceSection.tsx | implementation | P2 | ✔️ done |
| BL-062 | AI-FINANCE-6: CSV export endpoint + blob download | implementation | P2 | ✔️ done |
| BL-063 | ADMIN-INTEGRATIONS-ARCH-1: Platform integrations — архитектура | architecture | P1 | ✔️ done |
| BL-064 | ADMIN-INTEGRATIONS-1: Read-only integration status page + test endpoint | implementation | P1 | 📋 planned |
| BL-065 | ADMIN-INTEGRATIONS-2: Encrypted IntegrationSecret storage | implementation | P2 | 📋 planned |
| BL-066 | ADMIN-RBAC-1: Role-based access control (owner/admin/support) | implementation | P1 | 📋 planned |
| BL-067 | INFRA-AI-TUNNEL-PROOF: Диагностика 403 Anthropic через EU SSH туннель | infra-diagnostics | P0 | ✔️ done |
| BL-068 | INFRA-EU-AI-GATEWAY: EU AI Gateway архитектура (RU Core + EU proxy) | architecture | P0 | ✔️ done |
| BL-069 | AI-GATEWAY-1: Реализация EU gateway сервиса (Node.js/Fastify, HMAC, TLS) | implementation | P0 | ✔️ done |
| BL-070 | AI-GATEWAY-2: RU backend → gateway (claude.service.ts + env) | implementation | P0 | ✔️ done |
| BL-071 | AI-REDACTION-1: PII redaction перед отправкой на EU gateway | implementation | P1 | 📋 planned |
| BL-072 | SEC-GATEWAY-1: MVP security hardening (timestamp anti-replay + max body + sanitized errors) | security | P0 | ✔️ done |
| BL-073 | AI-GATEWAY-STRUCTURED: Structured /ai/lead-parse endpoint (post-redaction) | implementation | P2 | 📋 planned |
| BL-074 | SEC-GATEWAY-2: IP allowlist + firewall + SSH hardening на EU VPS | security | P1 | 📋 planned |
| BL-075 | SEC-GATEWAY-3: mTLS research / stronger service-to-service auth | research | P3 | 💡 idea |
| BL-076 | SEC-SECRETS-1: Secret rotation runbook + separated staging/prod key docs | security | P1 | 📋 planned |
| BL-077 | SEC-OBS-1: Monitoring + uptime alerts + provider spend anomaly detection | infra | P1 | 📋 planned |
| BL-078 | SEC-LEGAL-1: AI/privacy/cross-border personal data review checklist | legal | P1 | 📋 planned |
| BL-079 | ADMIN-AI-FINANCE-1: Admin AI Finance dashboard + CSV export (AI-FINANCE-3..6) | implementation | P1 | ✔️ done |
| BL-080 | PROD-ROLLOUT-1: Production rollout checklist | deployment | P1 | ✔️ done |
| BL-081 | CRM-UX-1: CRM UX polish — Phase 1-4D + Quickviews + Compact dashboard + Footer ✅; PAGE-POLISH-1A..G ✅ (Comisio 2.0 main app rollout); следующее — MOBILE-PASS-1 + PROPERTY-QUICKVIEW-1 | implementation | P0 | 🔄 in progress |
| BL-082 | CRM-AI-1: AI inside CRM — smart recommendations in client/deal cards | implementation | P2 | 💡 idea |
| BL-083 | BETA-ONBOARDING-1: Empty states + demo data + onboarding flow | implementation | P1 | 📋 planned |
| BL-084 | CHANNELS-1: Avito/Cian source architecture + adapter skeleton | architecture | P2 | 📋 planned |
| BL-085 | ARCH-REFACTOR-1: Global architecture cleanup + maintainability checkpoint (all layers) | architecture | P1 | 📋 planned |
| BL-086 | FOUNDER-LAB-v0.1: Founder-only visual sandbox (me@samirgb.ru) — 8 sliders, ⌘⇧D, CSS vars | implementation | Later | ✅ done (2026-05-30) |
| BL-087 | CLIENT-QUICKVIEW-1: Client quick-view модал — MODAL-FIRST принцип | implementation | P1 | ✔️ done (2026-05-30, LIQUID-GLASS-1) |
| BL-088 | TASK-QUICKVIEW-1: Task quick-view/edit модал — MODAL-FIRST принцип | implementation | P1 | ✔️ done (2026-05-30, LIQUID-GLASS-1) |
| BL-089 | SHOWING-QUICKVIEW-1: Showing quick-view/edit модал | implementation | P1 | ✔️ done (2026-05-31) |
| BL-090 | PROPERTY-QUICKVIEW-1 ✅ done 2026-06-03 — Block 2.3 закрыт. Новый `frontend/src/features/properties/components/PropertyQuickView.tsx` (~180 строк) на ModalShell. **Read-only quick view:** header (address + `StatusBadge` rent-aware tone + TYPE_LABELS + категория + house icon), hero photo (thumbnail или house-fallback + photo-count badge + tone-aware gradient через `${config.toneClass}`), 4-up metric grid (`.dv-meta-*` reuse: Цена / Площадь / Цена за м² / Фото; `/мес` для rent), details list (`.pqv-detail-list` 6 rows: Адрес / Категория / Тип / Состав / Статус / Обновлено), description (`.dv-notes-text`) если truthy. Footer: «Закрыть» (dm-btn-ghost) + «Открыть карточку →» (dv-open-btn → navigate `/app/properties/:id`, закрывает QV первым). **No extra API fetch** — `Property` из `propertiesApi.getAll` содержит все нужные поля; helpers/constants переиспользованы (getCategory/getPricePerMeter/getRooms/statusLabel + CATEGORY_CONFIG/TYPE_LABELS + formatCurrencyRub/formatCompactMoney/formatShortDateRu). **CSS** `properties.css` +~110 строк `.pqv-*` (icon chip, hero + tone variants + dark mode, hero-img/empty/photos, detail-list/row + mobile @media 540px). **PropertiesListPage wire:** +1 import, +1 `selectedProperty` useState, 2 navigate→setSelectedProperty swap (grid PropertyCard `onOpen` + list `.pr-row` onClick), +1 conditional render под CreatePropertyModal. **Контракт сохранения:** PropertyCard.tsx байт-в-байт (edit `<Link>` stopPropagation, delete button stopPropagation + handleDelete); PropertyEditPage / CreatePropertyModal / PhotoUpload не тронуты; propertiesApi / avitoApi / route paths / backend / Prisma / AI ledger / Telegram / auth — нулевые изменения; никаких новых dependencies. Source scans clean: 25+ PQV refs, 0 новых `#2D5BFF`/bg-blue/console.log/href=#/cross-feature page imports (pre-existing blue-Tailwind в PropertyForm/CreatePropertyModal — carry-over tech debt, out of scope). **Build:** CSS 212.66 → 214.49 kB (+1.83 kB), PropertiesListPage chunk 22.32 → 26.89 kB (+4.57 kB — PQV правильно bundled в lazy route chunk, не в main), main `index` unchanged 193.93 kB (no Vite warning). Validation: backend 406/406, gateway 31/31, builds clean. **MODAL-FIRST COMMAND CENTER complete для всех 5 сущностей** (Deal/Client/Task/Showing/Property — последний quickview закрыт). **Что отложено (out of scope):** PROPERTY-RELATED-DEALS-1 (BL-134; требует backend filter propertyId + extra fetch); CREATE-DEAL-FROM-PROPERTY-1 (BL-135; требует `defaultPropertyId` prop в CreateDealModal); Avito-actions и delete остаются на edit-page по паттерну других QuickViews. | implementation | P2 | ✔️ done (2026-06-03) |
| BL-091 | DASHBOARD-COMPACT-1: Compact lower dashboard row — leads/showings/recent в одну строку | implementation | P1 | ✔️ done (2026-05-31) |
| BL-092 | APP-FOOTER-1: Premium liquid-glass footer across all /app/* pages | implementation | P1 | ✔️ done (2026-05-31) |
| BL-093 | MOBILE-PASS-1: Финальный мобильный пас — все ключевые экраны, tap targets, bottom-nav clearance | implementation | P1 | 📋 planned |
| BL-094 | PAGE-POLISH-1: Comisio 2.0 visual rollout — Deals, Clients, Tasks, Integrations, Properties, Calendar, Settings + VISUAL-STANDARD-1 ambient canvas | implementation | P1 | ✔️ done (2026-05-31) |
| BL-095 | VISUAL-STANDARD-1: Founder-approved purple/indigo ambient canvas → `.app-ambient-canvas` на DashboardLayout `<main>` (shared visual standard для всех `/app/*` страниц) | implementation | P1 | ✔️ done (2026-05-31, в составе PAGE-POLISH-1) |
| BL-096 | ARCHITECTURE-AUDIT-1: Read-only архитектурный аудит перед рефактором — дубли паттернов, файлы >500 строк, CSS-зоны, modal stack, API contracts, утилиты. Выход: refactor plan | architecture | P0 | ✔️ done (2026-05-31) |
| BL-097 | ARCH-REFACTOR-1A: Shared page primitives — `PageHead`, `GlassControlCluster`, `KpiStrip`/`KpiCube`, `InsightBanner`, `FilterTabs`, `ViewSwitch` в `frontend/src/components/comisio/`. 7 страниц мигрированы | architecture | P0 | ✔️ done (2026-06-01) |
| BL-098 | ARCH-REFACTOR-1B: ModalShell + stack-aware topmost ESC/backdrop + refcounted scroll lock + ConfirmDialog/ActionSheet exports + 10 модалов мигрированы (GoogleSync, CreateEvent, ScheduleShowing, CreateTask, 4 QuickViews, CreateDealModal, CreatePropertyModal). Focus trap, return-focus, broad confirm()/ActionSheet adoption — deferred | architecture | P0 | ✔️ done (2026-06-01) |
| BL-099 | ARCH-REFACTOR-1C: Утилиты и константы — `utils/{money,numbers,text,date}.ts` + feature `constants.ts` (status/stage label maps + DEAL_TYPE_LABELS + Property TYPE_OPTIONS + tone maps); deduplicated formatMoney/parseNumberInput/initials. Без API contract changes | architecture | P1 | ✔️ done (2026-06-01) |
| BL-100 | ARCH-REFACTOR-1D: Token unification — app shell `#2D5BFF` user-facing usage removed (DashboardLayout / Spinner / ErrorBoundary / LanguageSwitcher / AppSectionPage / PhotoUpload / Button primary); legacy CSS literal в `.mms-avatar` swapped on `var(--c-accent)` в 1F.4. Landing/Telegram/legacy edit pages — explicitly deferred | architecture | P1 | ✔️ done (2026-06-01) |
| BL-101 | ARCH-REFACTOR-1E: UI primitives — 9 primitives в `components/comisio/`: StatusBadge + NoticeBanner (canary migrated в 5 + 7 callsites), EmptyInline/LiquidCard/LiquidRow/Pagination/CopyableToken/FormField/Toggle exported. Subfolder split (`page/`/`data/`/`feedback/`/`controls/`) отложен | architecture | P1 | ✔️ done (2026-06-01) |
| BL-102 | ARCH-REFACTOR-1F: CSS / page split — `index.css` 7064→50-line import hub, 6 `styles/*.css` + 9 `features/*/<feature>.css` (1F.2); extracted CreateDealModal/CreatePropertyModal/PropertyCard/CreateTaskPanel/NavGroup/MobileMoreSheet (1F.3); dead modal-shell CSS + App.css removed, last CSS `#2D5BFF` swapped (1F.4); docs sync (1F.5). Shared dk-*/cl-* primitives subset stays inline в feature CSS — deviation documented | architecture | P1 | ✔️ done (2026-06-02) |
| BL-111 | ARCH-REFACTOR-1G: QA / testing contracts. **1G.1 ✅** QA contracts doc. **1G.2 ✅** 53 Zod tests (214→267). **1G.3 ✅** 25 deals ownership tests (267→292). **1G.4 ✅** 45 clients/tasks/properties + **P0 fix** for task `clientId` bypass (292→337). **1G.5 ✅** 30 Telegram intake contracts incl. 3-state AI coin invariant (337→367). **1G.6 ✅ 2026-06-02** — 26 AI ledger invariant tests in `ai-ledger.contract.test.ts`; backend 367→**396**. **1G.7 ✅ 2026-06-02** — `scripts/pre-deploy.sh` + `npm run predeploy:local`: branch/dirty check, Prisma destructive-command drift, raw `cm-overlay`, imports from feature pages, legacy `#2D5BFF` in app CSS, narrow secret logging grep, backend tests/build, frontend build, EU gateway HMAC test. **Block 1 complete.** Deferred: Playwright route smoke, Husky/pre-commit hooks, CI/CD expansion, FLOW-QA-1, mobile/property quickview/backend architecture/landing SEO/Telegram Mini App theme/legacy edit-new polish/focus trap/etc. | architecture | P1 | ✔️ done |
| BL-112 | ARCHITECTURE-DOCS-1: Frontend architecture document — `ai-workspace/architecture/comisio-frontend-architecture.md` (17 sections: primitives, modals, z-index, utils, API contract, AI foundation, refactor roadmap, agent protocol) + AGENTS.md operational summary | documentation | P0 | ✔️ done (2026-06-01) |
| BL-113 | DEV-HANDBOOK-1: Comisio developer handbook — `ai-workspace/architecture/comisio-developer-handbook.md` (22 sections: repo map, local setup, env vars, frontend/backend/Prisma/AI/Telegram/Avito workflows, manual QA checklist, debugging guide, common pitfalls, git + agent workflow). AGENTS.md updated с reference. Architecture doc — *why*; handbook — *how* | documentation | P0 | ✔️ done (2026-06-01) |
| BL-169 | FRONTEND-ARCHITECTURE-GUARD-1: Block 2 frontend guard — обновлён `comisio-frontend-architecture.md` как living guard doc + добавлен `backend/test/frontend-architecture-guard.contract.test.ts` (source-scan: no native dialogs, ModalShell/ConfirmDialog, 5 QuickViews, token colors, lazyRoute, /app+/tg lazy routes, manualChunks, CSS namespaces, doc guard). 0 runtime/schema/dependency changes. | architecture+test | P1 | ✔️ done (2026-06-04) |
| BL-170 | PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1: «Добавить жильё» Comisio 2.0 polish — `CreatePropertyModal` JSX переведён с raw Tailwind (`h-12`/`text-base font-semibold`/`text-lg font-extrabold`/`border-slate-200`/`shellStyle maxWidth: 880`) на scoped `.pcm-*` namespace (~110 строк новых правил в `properties.css`) + footer на `.dm-btn .dm-btn-ghost`/`.dm-btn-primary` + `.dm-footer-right` (36px кнопки); ModalShell `size="xl" shellStyle=880` → `size="lg"` (720px token). Mobile collapse `.pcm-grid-2` → 1-col на ≤540px. Submit payload + PhotoUpload + BL-164/165 flow + propertiesApi/PropertyForm/PropertyEditPage не тронуты. NEW `backend/test/property-create-modal-ui.contract.test.ts` (18 source-scan tests) pin-ит invariants + oversized Tailwind regression guard. Validation: backend 555 → 573/573, gateway 31/31, builds clean, predeploy ✅. **Staging owner verification pending.** | qa+impl | P2/P3 | ✔️ done (2026-06-04) |
| BL-171 | PROPERTY-QUICKVIEW-PHOTO-VIEWER-1: гламерея фотографий в PropertyQuickView — добавлены local `viewerOpen`/`viewerIndex` state + handlers (`openPhotoViewer` / `closePhotoViewer` / `showPrevPhoto` / `showNextPhoto` wrap-around) + `viewablePhotos` derive с `publicUrl ?? storagePath` fallback и filter. Hero становится `<button class="pqv-hero-button">` с onClick={() => openPhotoViewer(0)} когда есть фото; добавлен опциональный thumb rail `.pqv-thumb-rail` под hero (gated на N>1). Viewer modal — новый nested ModalShell `size="lg" nested` (z-index 240) с counter i+1/N, prev/next arrows, image `object-fit: contain` max-height 72vh, нижний thumbnail rail с `.is-active` highlight. Document-level keydown listener для ArrowLeft/ArrowRight (gated на viewerOpen, cleanup on unmount/close). ESC + backdrop close через ModalShell stack. CSS ~155 строк нового `.pqv-viewer-*` namespace в properties.css + mobile @540 block. CreateDealModal flow / related deals / openFull / PhotoUpload / propertiesApi / PropertyForm / PropertyEditPage / PropertyNewPage / CreatePropertyModal не тронуты. NEW `backend/test/property-quickview-photo-viewer.contract.test.ts` (23 source-scan tests). Validation: backend 573 → 596/596, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 218.34 → 222.42 kB +4.08 kB), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2/P3 | ✔️ done (2026-06-04) |
| BL-198 | **AI-RUNTIME-QUEUE-READINESS-PLAN-1** (future, queued after backend framework blocks BL-188..BL-197): planning/audit block — **0 code changes, 0 dependencies, no Redis/Arq install**. Owner-added requirement (2026-06-05): backend refactor must keep AI execution **queue-ready** so future Redis/Arq/worker-based async execution drops in без redesign. **Required runtime properties** (to design/audit; NOT implement now): (1) **taskType-based prompt registry** — every AI task identified by a stable `taskType` string (e.g. `lead_parsing`, `screenshot_lead_parse`, `voice_lead_parse`, `document_lead_parse`, `message_draft`, `daily_summary`, `pipeline_analysis`, `weekly_report` — same set already in ACTION_CREDIT_COSTS) → prompt + schema lookup by key, not hardcoded in callers. (2) **External prompt files** — prompts live in `backend/src/ai/prompts/<taskType>.md` (or `.txt`) not embedded в .ts; loaded at boot via prompt registry; version-pinned per taskType. (3) **Schema registry** — input + output Zod schemas keyed by taskType; runtime validates both ends; mismatched output → ledger fail + retry. (4) **Unified `runAiTask(taskType, input, opts)` interface** in a single AI runtime module — single entry point для всех AI calls; controllers/services never call `claude.service`/`aiProviderCost.service`/EU gateway directly. (5) **Sync execution now, async queue later** — `runAiTask` returns Promise resolving synchronously today (current claude.service path); future drop-in `runAiTaskAsync(taskType, input, opts)` enqueues to Redis/Arq, returns `jobId`, status pollable via `getAiTaskStatus(jobId)`. Sync surface kept stable for backward compat. (6) **Ledger for every AI task** — every `runAiTask` invocation creates a row в `ai_credits_ledger` (or extended `ai_jobs` table) с `taskType` + `idempotencyKey` + `status` + `inputHash` + `outputHash` + `costCoins` + `providerUsed` + `latencyMs` + `errorCode?`; **`ai-credits.service` policy preserved** — Coin списывается только при provider success (BL-pre 1G.5/1G.6 invariants). (7) **Future Redis/Arq / worker-based execution** — design must accommodate: queue topic per taskType OR shared queue with taskType routing; worker fetches job → loads prompt+schema → executes → writes back result + status. NOT implemented this phase — but interface should not preclude. (8) **Idempotency keys** — каждый AI task получает `idempotencyKey` (deterministic: user_id + taskType + input_hash, or client-supplied); повторный enqueue с тем же ключом возвращает existing job; защита от double-charge. (9) **Retries / timeouts** — config per taskType: `maxRetries`, `timeoutMs`, `backoffStrategy` ('linear'|'exponential'). Retries write separate ledger rows linked by `parentJobId` (no Coin double-charge — failed attempts before success are refundable per current policy). (10) **Job status tracking** — `pending` → `running` → `success`/`failed`/`timeout`/`cancelled`; status transitions persisted; `getAiTaskStatus(jobId)` API for frontend polling. (11) **NO direct AI calls from controllers** — pin via source-scan: controllers must not import `claude.service` / `aiProviderCost.service` / EU gateway client. Allowed only via `runAiTask` indirection. **Scope of this planning block (when it runs):** audit current AI surfaces (`claude.service`, `ai-intake.service`, `aiModelRouter.service`, `aiProviderCost.service`, `ai-credits.service`, EU gateway client) + map current direct callers + produce concrete `runAiTask` interface contract + propose ledger schema delta (additive, nullable, no destructive) + propose `backend/src/ai/` directory layout (prompts/, schemas/, runtime.ts) + write 10-15 source-scan contract tests pinning "no direct AI imports from controllers" invariant + document migration sequence (extract claude.service calls to runAiTask one taskType at a time) + decide owner approval gates (which sub-blocks need security/AI ledger sign-off). **Не делаем в этом block:** install Redis/Arq; add queue dependencies; modify ai-credits.service ledger policy; change Coin pricing; change EU gateway; change Prisma schema (planning only, schema delta proposed but not applied); modify Telegram bot AI surfaces. **Output:** `ai-workspace/architecture/comisio-ai-runtime-plan.md` + risk table + 5-7 follow-up implementation blocks (AI-RUNTIME-PROMPT-REGISTRY-1, AI-RUNTIME-SCHEMA-REGISTRY-1, AI-RUNTIME-UNIFIED-INTERFACE-1, AI-RUNTIME-IDEMPOTENCY-1, AI-RUNTIME-RETRY-TIMEOUT-1, AI-RUNTIME-LEDGER-EXTENSION-1, AI-RUNTIME-CONTROLLER-NO-DIRECT-CALLS-GUARD-1). **Position in sequence:** runs **AFTER** backend framework blocks BL-189..BL-197 complete (thin controllers + dedicated services + global error middleware + scheduler extraction pattern provide the foundation). **✅ DONE 2026-06-09 (planning):** plan delivered at `ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md` (15 sections). Recommended architecture: **PRIMARY DB-backed `ai_jobs` queue + in-process SKIP-LOCKED worker; FALLBACK Redis/BullMQ** behind the same adapter. Charge-on-success-only via `chargedLedgerId` latch (no double-charge); ledger correlation via existing `relatedEntity*` columns (no ledger schema change); idempotency `sha256(userId+taskType+inputHash)`; kill switch `AI_RUNTIME_ENABLED` (default off) keeps sync `lead_parsing` working. 10-block sequence (BL-198a..j below) + 6 open owner decisions. 0 runtime/schema/dep changes; backend 1506/1506; no secrets in diff. **Next:** owner answers §14 → AI-RUNTIME-SCHEMA-1. | planning+audit | P1 | ✔️ done (2026-06-09, planning) |
| BL-198a | AI-RUNTIME-SCHEMA-1: ✅ **done 2026-06-09** — additive Prisma schema foundation only. NEW enums `AiJobStatus`(7)/`AiJobAttemptStatus`(4) (schema's first Prisma enums) + models `AiJob`→`ai_jobs` (24 fields, `idempotencyKey @unique`, 5 indexes incl. worker-claim `(status,runAfter,priority,createdAt)` + lease `(status,leasedUntil)` + correlation `(chargedLedgerId)`, `user` relation cascade + `User.aiJobs` back-ref) + `AiJobAttempt`→`ai_job_attempts` (16 fields, `job` relation cascade, `@@unique([jobId,attemptNo])`, Decimal(10,6) cost). NEW migration `20260609103430_add_ai_runtime_jobs` via datamodel `prisma migrate diff` (no live DB) — fully additive (`CREATE TYPE`×2 + `CREATE TABLE`×2 + 7 indexes + 2 FKs; **0 DROP/TRUNCATE/ALTER-on-existing**). **Ledger compatibility: `AiUsageLedger` unchanged** (correlation via existing `relatedEntityType`/`relatedEntityId`; `chargedLedgerId` plain String, no ledger relation). No raw-prompt/payload columns. NEW `backend/test/ai-runtime-schema.contract.test.ts` (+20 source-scan tests). **0 runtime code / 0 API / 0 worker / 0 deps / 0 Redis / 0 production DB touched; `lead_parsing` stays sync.** Backend 1506 → **1526/1526**; gateway 31/31; builds clean; predeploy ✅; prisma validate ✅; no secrets in diff. Owner applies migration on staging/prod via `prisma migrate deploy` when ready. **Next:** AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b. (Owner decisions 3–6 — reservation=charge-on-success-only MVP / input-PII / kill-switch timing / retention — carry into LEDGER-INTEGRATION-1 + KILL-SWITCH-1.) | implementation (schema) | P1 | ✔️ done (2026-06-09) |
| BL-198b | AI-RUNTIME-QUEUE-ADAPTER-1: ✅ **done 2026-06-09** — storage-agnostic AI job queue adapter over `ai_jobs`/`ai_job_attempts` (Option B). NEW `backend/src/services/ai-runtime/` (6 files: types/errors/policy/queue-adapter/db-ai-job-adapter/index). Functions: `enqueueAiJob` (idempotent, no charge), `getAiTaskStatus`/`listUserAiJobs` (ownership + safe DTOs), `cancelAiJob` (QUEUED→CANCELLED; RUNNING→cancelRequestedAt only, no kill), `claimNextAiJob` (atomic guarded `$transaction` findFirst-ordered + updateMany guard → RUNNING + lease + attempts++; SKIP-LOCKED upgrade deferred to BL-198c), `markJobSucceeded` (guard RUNNING; **chargedLedgerId stays null — charge is BL-198e**), `markJobFailedOrRetrying` (backoff/terminal), `markJobExpired`, attempt helpers. Pure policy helpers (transitions/backoff/idempotency/DTO) unit-tested. **BL-211 §7 guard updated narrowly:** `getAiTaskStatus` allowed (adapter fn); new §7b enforces adapter-only (no provider/EU-gateway/`fetch`, no ledger write/`chargedLedgerId:`, no worker loop); `runAiTask`/registries/`workers/`/queue-libs still forbidden. NEW `ai-runtime-policy.test.ts` (~18 unit) + `ai-runtime-adapter.contract.test.ts` (~17 source-scan) + 4 §7b tests. **0 worker / 0 provider / 0 ledger write / 0 API routes / 0 frontend / 0 deps / 0 Redis; `lead_parsing` stays sync; no callers yet.** Backend 1526 → **1563/1563**; gateway 31/31; builds clean; predeploy ✅; no secrets in diff. **Next (owner choice):** AI-RUNTIME-WORKER-SKELETON-1 / BL-198c OR AI-RUNTIME-JOB-API-1 / BL-198d. | implementation | P1 | ✔️ done (2026-06-09) |
| BL-198c | AI-RUNTIME-WORKER-SKELETON-1: ✅ **done 2026-06-09** — env-gated in-process worker skeleton (inert by default; needs BOTH `AI_RUNTIME_ENABLED` + `AI_RUNTIME_WORKER_ENABLED`). NEW `worker-config.ts` (env gating + clamps) + `worker-skeleton.ts` (`executeClaimedAiJobSkeleton` pure echo of sanitized metadata only / `AI_TASK_UNSUPPORTED` terminal for non-echo; `runOneAiRuntimeTick` claim→attempt→exec→finish→mark, never throws; `createAiRuntimeWorker` stoppable gated `setInterval` + in-flight guard + `clearInterval`; `start/stop/maybeStartAiRuntimeWorker`). **No provider/EU-gateway/ledger/charge/`chargedLedgerId`; no `weekly_report`/CRM logic; no public API; no frontend; no deps.** **Startup wiring DEFERRED** (`maybeStart` exposed, NOT wired into app.ts; no callers). BL-211 guard updated: §7b excludes worker from setInterval ban (while(true) still banned everywhere; provider/ledger bans dir-wide); NEW §7c (env-gated + stoppable + no provider/ledger). NEW `ai-runtime-worker.test.ts` (~13 DI-fake-adapter + env + pure) + 3 §7c tests. Backend 1563 → **1580/1580**; gateway 31/31; builds clean; predeploy ✅; no secrets; 0 deps; `lead_parsing` stays sync; **worker default-off**. **Next (owner choice):** AI-RUNTIME-JOB-API-1 / BL-198d. | implementation | P1 | ✔️ done (2026-06-09) |
| BL-198d | AI-RUNTIME-JOB-API-1: ✅ **done 2026-06-10** — thin authenticated AI job API over the BL-198b adapter. NEW `controllers/ai-jobs.controller.ts` (createJob/getJob/listJobs/cancelJob + `requireAiRuntimeEnabled` gate) + `validators/ai-jobs.validator.ts` (Zod; taskType allow-list = **only `worker_skeleton_echo`**, rejects `weekly_report`/unknown; payload ≤16 KB; idempotencyKey/priority/runAfter bounds). Routes added to `ai.routes.ts` (mounted at `/api/ai`, inherits authMiddleware; **app.ts untouched**): `POST /jobs` (201 new / 200 deduped), `GET /jobs`, `GET /jobs/:id`, `DELETE /jobs/:id` (cancel). **All /jobs routes gated by `AI_RUNTIME_ENABLED` → 503 `AI_RUNTIME_DISABLED` when off (no adapter call, no enqueue).** Ownership scoped to `req.userId` (cross-user → 404, indistinguishable). Conservative create-job limiter (30/15min) additive on the global 300. Typed-error → HTTP: NotFound/Forbidden→404, AlreadyTerminal/InvalidTransition→409, validation→400 envelope. **No provider/EU-gateway/Anthropic/claude.service; no charge/ledger/`chargedLedgerId`; no worker boot; no frontend; 0 deps.** BL-211 **NEW §8b** (gate + no-provider + no-ledger + no-worker-boot) + 2 route-coverage exceptions. NEW `ai-jobs.validator.test.ts` (~15 unit) + `ai-jobs.contract.test.ts` (~12: real gate behaviour + source-scan). Backend 1580 → **1610/1610**; gateway 31/31; builds clean; predeploy ✅; no secrets; `lead_parsing` stays sync. **Next (owner choice):** AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e (charge-on-success + first real task + worker boot wiring). | implementation | P1 | ✔️ done (2026-06-10) |
| BL-198e | AI-RUNTIME-LEDGER-INTEGRATION-1: ✅ **done 2026-06-10** — billing/ledger layer ONLY (no real task, no worker boot wiring, no API charge). NEW `services/ai-runtime/billing.ts`: pricing policy (`isAiJobBillable`/`getAiJobCreditCost`; `worker_skeleton_echo`=non-billable/0, `weekly_report`=billable/5 via canonical `ACTION_CREDIT_COSTS`, **default false** for unknown → never charged by accident), `checkAiJobBillingPreflight` (non-billable passes w/o balance check; billable→`checkAiBalance`; ai_blocked→`AiJobBillingBlockedError`/403-ready, insufficient→`AiJobInsufficientCreditsError`/402-ready; **no charge in preflight**), `chargeAiJobOnSuccess` (**charge-on-success exactly-once**: skip non-billable; require SUCCEEDED else `AiJobBillingInvalidStateError`; short-circuit if `chargedLedgerId` set; crash-recovery via existing `ai_job` usage row; `spendAiCredits(relatedEntityType='ai_job', relatedEntityId=jobId)` then guarded `updateMany(chargedLedgerId:null→id)`; refund-on-lost-race so NET charge=1), `maybeChargeAiJobOnSuccess` (never throws). DI factory `createAiJobBilling(deps)` + default instance. **`ai-credits.service`/`AiUsageLedger` schema UNCHANGED** (reuses atomic `spendAiCredits`, which already returns `ledgerId`). 4 NEW typed errors. **billing.ts is the SOLE ai-runtime charge site**; API/worker/`parseLeadText` integration **DEFERRED**. BL-211 §7b carves billing.ts out of the ledger ban; NEW §7d (sole charge site, no provider/EU-gateway, guarded latch, worker/adapter don't call charge fns). NEW `ai-runtime-billing.test.ts` (~23: pure pricing + DI preflight/charge incl. exactly-once/repeat/crash-recovery/concurrent-refund/non-SUCCEEDED-states/error-map + source-scan) + 3 §7d. Backend 1610 → **1636/1636**; gateway 31/31; builds clean; predeploy ✅; no secrets; 0 deps; no schema change; `lead_parsing` sync; AI Runtime default-off. **Next (owner choice):** first real `weekly_report` runner OR worker boot wiring OR AI-INSIGHTS lazy/cached contract (BL-198k). | implementation | P1 | ✔️ done (2026-06-10) |
| BL-198e1 | AI-RUNTIME-LEDGER-TRANSACTION-DECISION-1 (OPTIONAL future hardening): the BL-198e charge layer guarantees **never double-charge** (guarded `chargedLedgerId` latch + existing-`ai_job`-usage-row crash-recovery + refund-on-lost-race), but spend and the job latch are **separate aggregates** and do not share one DB transaction — worst case on a mid-charge process crash is a reconcilable **under-charge** (usage row stays correlated via `relatedEntityId=jobId`), never an over-charge. Owner accepted this for MVP (2026-06-10). If fully-atomic spend+latch is ever wanted, thread an external `tx` through `spendAiCredits` (backward-compatible) so the ledger insert + `chargedLedgerId` set commit together; add a reconciliation sweep for any orphaned `PENDING`/under-charged rows. Only pursue if real billable-task volume warrants it. | implementation (hardening) | P3 | ⚪ optional / deferred |
| BL-198f | AI-RUNTIME-ADMIN-VISIBILITY-1 (ADMIN-VISIBILITY-1): ✅ **done 2026-06-10** — admin observability/control for the AI queue. **Backend:** NEW `services/adminAiRuntime.service.ts` (DI + pure helpers `buildAdminAiJobsWhere`/`deriveIsStuck`/`canRetry`/`canCancel`/`toAdminAiJobDto`; DB fns list/detail/queue-health/`requeueFailedAiJob`) + `controllers/admin-ai.controller.ts` + 5 routes under `isAdminMiddleware`: `GET /api/admin/ai/jobs` (filters status/taskType/userId/from-to/hasCharge/hasInsight/failedOnly/stuckOnly + page), `GET .../jobs/:id` (attempts timeline + safe ledger/insight linkage), `GET .../queue-health` (counts by status/taskType, stuck, failed-24h, charged, latest errorCodes, runtime/worker gates), `POST .../jobs/:id/retry`, `POST .../jobs/:id/cancel`. **Safe DTO** = scalars + derived ONLY (no payload/result raw, no inputHash/idempotencyKey/lockedBy/lease/sourceHash/chargedLedgerId — only `chargedLedgerIdShort`/`hasCharge`); attempts expose provider name + timing + tokens + safe error (no providerRequestId/raw response). **Controls:** cancel reuses adapter `cancelAiJob({jobId})` (admin, no ownership); **retry = guarded re-queue** of FAILED/EXPIRED + **uncharged** jobs → QUEUED (re-enters worker→billing; never double-charges; charged/running/succeeded rejected 409). Read paths/controls call **no provider, no charge, no enqueue-new**. **Frontend:** NEW `features/admin/AdminAiRuntimeSection.tsx` (health cards + jobs table + filters + detail drawer + retry/cancel via **ConfirmDialog**, not native confirm; indigo/token-disciplined; **read-only on render**) wired into `AdminPage` nav ("AI Runtime"); `api/admin.ts` extended. NEW `admin-ai-runtime.contract.test.ts` (~16: pure helpers, DI service incl. retry guards + charged-rejection + cancel-delegation, authz, safe-DTO, no-provider) + BL-211 §8d. backend 1702 → **1719/1719**; frontend build clean; gateway 31/31; predeploy ✅; **0 deps; no schema/migration change**; `lead_parsing` sync. **Next (owner choice):** KILL-SWITCH-1 or FRONTEND-STATUS-1. | implementation (frontend+backend) | P2 | ✔️ done (2026-06-10) |
| BL-198g | AI-RUNTIME-KILL-SWITCH-1 (KILL-SWITCH-1): ✅ **done 2026-06-10** — formal AI safety rail before the real provider smoke. NEW `services/ai-runtime/safety.ts` (central): re-exports the gates; pure `readProviderBudgetConfig`/`evaluateProviderBudget`; DI `createAiRuntimeSafety` → `getProviderSpendCents` (sums `ai_usage_ledger.providerCostUsd` → cents, day+month), `assertProviderBudgetAvailable` (throws `AiProviderBudgetExceededError`), `getAiRuntimeSafetyStatus` (admin), `assertCanCreateAiJob` (→ billing pre-flight). **Provider budget guard** env-gated (`AI_PROVIDER_BUDGET_ENABLED`, `AI_PROVIDER_DAILY/MONTHLY_SPEND_LIMIT_CENTS`, `AI_PROVIDER_FAIL_CLOSED` default true) + **fail-closed**, wired **immediately before the provider call** in the weekly_report runner (a queued job may hit it). On block: terminal `AI_PROVIDER_BUDGET_EXCEEDED`, **no provider call, no charge, no READY insight**; the runner now also **marks the insight FAILED** on every failure so the dashboard reflects it. **No schema change** (reuses the existing `providerCostUsd` column). Behaviors confirmed/centralized: runtime off → `POST /api/ai/jobs` 503 (existing middleware) + admin **retry 503** (NEW) + dashboard Generate disabled + cached read still works; worker off → no processing; user `isAiBlocked` → 403 (billing pre-flight); insufficient credits → 402; cancel stays allowed. Admin queue-health + `AdminAiRuntimeSection` now show **safety badges** (runtime/worker/provider-budget guard + spend/limits). Dashboard widget shows "AI-отчёты временно отключены администратором" when runtime off. `.env.example` documents the gates + budget vars (default OFF). NEW `ai-runtime-safety.test.ts` (~16 pure+DI) + runner budget-block test + admin/dashboard safety assertions + BL-211 §7f budget-guard-before-call. backend 1719 → **1737/1737**; frontend build clean; gateway 31/31; predeploy ✅; **0 deps; no schema/migration change**; `lead_parsing` sync. **Caveat:** ai_job charges don't yet write `providerCostUsd` to the ledger, so the guard's *effective* weekly_report spend is currently 0 until a small follow-up wires the runner's provider cost into the charge — the rail is in place, fail-closed, and correctly positioned. **Tiny real weekly_report provider smoke remains owner-gated.** **Next (owner choice):** FRONTEND-STATUS-1 or the cost-recording follow-up. | implementation | P1 | ✔️ done (2026-06-10) |
| BL-198s | WEEKLY-REPORT-RESULT-RENDERING-1: ✅ **done 2026-06-10** — frontend-only fix for the smoke-PASS follow-up. **Root cause:** the dashboard widget rendered `insight.content` directly, but a successful report's `content` (or its `summary`) can arrive as a **JSON string** (object or double-encoded) → user saw raw braces `{"title":…}`. **Fix:** NEW pure `weeklyReportContent.ts` `normalizeWeeklyReportContent(content, fallbackSummary)` — accepts structured object / JSON-string / double-encoded summary / plain text; `JSON.parse`-only (no eval); never throws (malformed → text); never returns raw braces for parseable input; normalizes `string[]` and `{title,text}[]` lists; metrics → safe label/value badges (nested skipped). Widget renders normalized title/summary/«Что важно»/«Риски»/«Что сделать дальше»/metrics + soft hint for summary-only; CSS wraps long text (no overflow), premium dark kept. No regressions (MISSING/GENERATING/READY/STALE/FAILED/DISABLED/runtime-off/5-credit CTA/no-render-generation/bounded-polling). No backend/schema/deps. +3 source-scan contract assertions; normalizer verified across 9 cases. backend 1771 → **1774/1774**; backend tsc clean; frontend build clean; gateway 31/31; no secrets; **0 deps**. | implementation (frontend) | P1 | ✔️ done (2026-06-10) |
| — | TINY-WEEKLY-REPORT-PROVIDER-SMOKE-1: ✅ **PASS 2026-06-10** — real paid `weekly_report` provider path validated end-to-end on staging (`https://staging.evometr.ru`), dashboard UI, **exactly 1 job** (id `cmq7w2r5…`): **SUCCEEDED, 1/3 attempts, ~8.0s**. `ai_insights` READY (`generatedByJobId` matches) → **5 credits charged** → `AiUsageLedger` row present → `chargedLedgerId` set → **`providerCostUsd` = $0.0055** stored & visible in admin finance (model `sonnet-4-6`, in 326 / out 300 tokens, ≈0.49 ₽, latency ~7.9s, status success) → dashboard cached result, **no duplicate job/charge from render** → admin job/attempt/ledger/insight linkage correct. Proves the full billable AI Runtime loop against the real provider (engine + billing exactly-once + provider-cost ledger + kill switches + budget guard + output parsing/plaintext-fallback). Docs-only recording (no code change). Follow-up: BL-198s. **⚠️ Cleanup (owner):** AI gates → false; remove `LOAD_TEST_BYPASS_IPS`; rotate exposed token. | qa | P0 | ✔️ PASS (2026-06-10) |
| BL-198r | WEEKLY-REPORT-PLAINTEXT-FALLBACK-1: ✅ **done 2026-06-10** — fixes the second real `weekly_report` provider smoke failure. **Staging evidence (real, owner-observed):** after the hardening deploy, 1 dashboard-UI job (id `cmq7vk301…`) → **FAILED, 3/3, `invalid_provider_output — no_json_object`**, admin **no charge**. The hardened JSON parser correctly found no JSON object — the real provider returned a **plain-text** report. **Fix:** `parseWeeklyReportProviderOutput` now, **only when extraction yields `no_json_object`**, attempts `buildWeeklyReportPlaintextFallback(raw)` — strips BOM + wrapping code fence, trims, accepts a contentful report as `{ title, summary:<sanitized>, highlights:[], risks:[], nextActions:[], metrics:{} }`. **Conservative rejects** (safe content-free reasons): `empty_output`, `output_too_short` (< 40 chars / < 40 letters-digits), `provider_error_text` (transport/refusal), `html_output`, `unsafe_content` (secret-like). Sanitized text stored **only** as `summary` (capped 2000); raw output never logged/stored/exposed. Other JSON failures still fail hard + uncharged. On fallback success → SUCCEEDED → READY insight → charge exactly once → `providerCostUsd` threads; on reject → FAILED, no charge/ledger/insight-READY, insight FAILED. Dashboard unchanged (`List` returns null for empty arrays). Backend-only; no schema/migration/deps. +13 tests (no real provider call). backend 1758 → **1771/1771**; backend tsc clean; frontend build clean; gateway 31/31; no secrets; **0 deps**. **⚠️ Cleanup (owner, still outstanding):** unset staging `LOAD_TEST_BYPASS_IPS`; AI gates → false; rotate exposed token. **Repeat tiny provider smoke (1 job) remains owner-gated.** | implementation | P0 | ✔️ done (2026-06-10) |
| BL-198q | WEEKLY-REPORT-PROVIDER-OUTPUT-HARDENING-1: ✅ **done 2026-06-10** — fixes the first real `weekly_report` provider smoke failure. **Staging evidence (real, owner-observed):** 1 job from the dashboard UI (id `cmq7urdxw…`) → **FAILED, 3/3 attempts, `invalid_provider_output`**; admin showed **no charge / no ledger / insight FAILED** (logs `09:14:48.101Z`/`09:14:57.571Z`/`09:15:10.171Z`). Proved the engine end-to-end + safe-failure contract. **Root cause:** naive first-`{`/last-`}` JSON extraction spliced two brace regions when the model wrapped JSON (markdown fence / prose preamble / schema-echo) → deterministic failure. **Fix:** (1) stronger JSON-only provider instruction (no markdown/fences/prose; exact shape; arrays-always-arrays; missing → empty/fallback); (2) tolerant dependency-free `extractJsonObjectFromModelOutput` (already-object / plain / fenced / prose / BOM; whole-parse first rejects top-level array, then scans ALL balanced `{…}` spans, returns first that parses to an object → skips the invalid schema-echo); (3) strict `parseWeeklyReportProviderOutput` (summary required; lists capped; safe normalization) with **content-free reason tokens** (`invalid_json`, `missing_required_field:summary`, `top_level_array`, …) stored as a safe `errorMessage`, surfaced truncated in admin. **No raw provider output** logged/stored/exposed; invalid output stays **uncharged** (no ledger, no chargedLedgerId, no READY insight, insight FAILED); `providerCostUsd` still threads on success; budget guard still blocks before the provider call. BL-211 §7f strengthened (runner never logs/returns raw output). No schema/migration/deps. +13 tests (no real provider call). backend 1745 → **1758/1758**; backend tsc clean; frontend build clean; gateway 31/31; no secrets; **0 deps**. **⚠️ Cleanup (owner):** staging `LOAD_TEST_BYPASS_IPS` still active → unset; AI gates → false; rotate exposed token. **Repeat tiny provider smoke (1 job) remains owner-gated.** | implementation | P0 | ✔️ done (2026-06-10) |
| BL-198p | AI-PROVIDER-COST-LEDGER-1: ✅ **done 2026-06-10** — closes the KILL-SWITCH-1 caveat: the provider budget guard is now **dollar-accurate**. `requestClaudeJson` already returns `providerCostUsd`/`providerCostRub`/tokens/model (computed by the existing `computeProviderCost` from token usage) but the weekly_report runner **discarded** it via a narrowed deps type. Now the runner **captures** `providerUsage: TaskProviderUsage` onto its success result → the worker **forwards** it (`chargeOnSuccess(jobId, providerUsage)`) → `chargeAiJobOnSuccess({ jobId, providerCostUsd, … })` threads it into the **single existing** `spendAiCredits(…, { providerCostUsd, … })` call (already persists the column). The safety guard's `getProviderSpendCents` now sums real cost → real weekly_report spend feeds the daily/monthly limits. **`providerCostUsd` = infra cost metadata, NOT the user credit charge** (credits stay product pricing, weekly_report = 5). **Exactly-once preserved** — cost rides the one charge-path spend; already_charged/crash-recovery/latch-lost never re-spend → never double-count; **echo non-billable** → no row/cost; failed/cancelled/budget-blocked → no charge/cost. **No schema/migration/deps change** (`providerCostUsd` column + `SpendOptions.providerCostUsd` already existed). BL-211 §7d strengthened (worker forwards `providerCostUsd` but never touches `aiUsageLedger`; billing is the sole writer). Tests: billing cost-threading + null + already-charged-no-recount + echo-no-cost + source-scan; runner/worker forwarding; **end-to-end** safety test (two charged $6 weekly_reports → $12 → guard blocks at $10/day). backend 1737 → **1745/1745**; backend tsc clean; frontend build clean; gateway 31/31; no secrets; **0 deps**. **Tiny real weekly_report provider smoke remains owner-gated.** | implementation | P1 | ✔️ done (2026-06-10) |
| BL-198h | AI-RUNTIME-LOAD-SMOKE-1: ✅ **script/runbook done 2026-06-10; execution owner-gated (not yet run)** — NEW `load-tests/k6/ai-runtime-smoke.js` (profile: functional 2 VUs/1m + concurrency ramp→15 VUs/3m) + `load-tests/k6/scenarios/ai-runtime-echo.js` (create/poll/dedupe/list over `POST /api/ai/jobs`; custom metrics `ai_smoke_5xx`/`runtime_disabled`/`unexpected`/`rate_limited`/`deduped`). **ECHO-ONLY** (`worker_skeleton_echo`) — provider-free, charge-free; **never enqueues `weekly_report`**. Reuses the existing harness (`config.js` prod-refusal, `utils/auth.js` env-only token, `utils/http.js`); auth/baseURL from env only, no hardcoded secrets. Thresholds hard-fail on 5xx/503/unexpected-4xx; **429s from the create-job limiter (30/15min/IP, no bypass) are EXPECTED** and tracked, not failures. NEW runbook `ai-workspace/qa/ai-runtime-load-smoke-1-runbook.md` (prereqs: both migrations + both gates + `ALLOW_STAGING_WRITES` + token; success criteria; DB verification SQL — echo jobs SUCCEEDED, `chargedLedgerId` null, no `ai_usage_ledger` rows for echo, no stuck RUNNING; cleanup; tiny `weekly_report` provider smoke is doc-only / owner-approval-only). Harness guard §8 added (echo-only, no `weekly_report`, write-gated, no provider/charge/secrets); `k6 inspect` validates the script parses. Backend 1680 → **1691/1691**; gateway 31/31; builds clean; predeploy ✅. **Execution NOT run here** — blocked on a live backend with both gates on + auth token + migrated DB (no faked metrics; §9 of the runbook is a template). **Owner runs it on staging/local, then fills §9.** | qa | P1 | ✔️ script done / 🔵 run owner-gated (2026-06-10) |
| BL-198i | AI-RUNTIME-FRONTEND-STATUS-1: frontend job-status polling UI (queued/processing/failed), opt-in per taskType; frontend source-scan guard. | implementation (frontend) | P2 | 🔵 queued |
| BL-198j | AI-RUNTIME-DOCS-1: update `comisio-backend-architecture.md` + developer handbook with the AI Runtime section; finalize ADR. | documentation | P2 | 🔵 queued |
| BL-198k | AI-INSIGHTS-LAZY-CACHED-1: ✅ **done 2026-06-10 (backend contract/cache/schema foundation; service-only — no frontend, no generation)** — additive `ai_insights` model + `AiInsightStatus`(GENERATING/READY/STALE/FAILED/INVALIDATED)/`AiInsightSource`(AI_GENERATED/SYSTEM/PLACEHOLDER) enums + migration `20260610090000_add_ai_insights` (additive; `AiUsageLedger`/`ai_jobs` untouched; `scopeId` non-null `""` sentinel so the per-scope unique is enforceable in PG). NEW `services/ai-runtime/insights.ts`: scope/type allow-lists (dashboard/clients/deals/tasks/properties/client/deal/property × summary/risks/next_actions/weekly_report), `computeInsightSourceHash`, `deriveReadState` (**MISSING is derived, not a DB status**), safe `toAiInsightDto` (never leaks sourceHash/internal fields), `buildPlaceholderInsightDto`/`buildSystemHintInsightDto` (**isAiGenerated=false** — non-AI hints are not labelled AI), DI cache `createAiInsightCache` (getAiInsightReadState/getCachedAiInsight/upsertAiInsightFromSucceededJob/markGenerating/markFailed/invalidate). **Page read returns a derived state and NEVER enqueues a job / calls a provider / charges** (read path issues only a findUnique); **cache hit never charges**. Generate/Refresh + API routes + frontend AI bars + `weekly_report` generation **DEFERRED**. 2 NEW typed errors. BL-211 NEW §7e (insights read/cache only: no provider/ledger/enqueue/charge/worker-boot; DTO non-leak). NEW `ai-insights-schema.contract.test.ts` (~8) + `ai-insights.test.ts` (~17). Backend 1636 → **1663/1663**; gateway 31/31; builds clean; predeploy ✅; no secrets; 0 deps; additive migration only; `lead_parsing` sync; AI Runtime default-off. **Next (owner choice):** generate/refresh API + frontend AI bar, OR first `weekly_report` runner, OR worker boot wiring. | implementation (backend) | P1 | ✔️ done (2026-06-10) |
| BL-198l | AI-RUNTIME-WEEKLY-REPORT-RUNNER-1: ✅ **done 2026-06-10 (first real async AI task; provider call isolated; charge-on-success)** — NEW `services/ai-runtime/tasks/weekly-report-runner.ts` (the ONLY AI-Runtime provider carve-out). Flow: bounded CRM context (**COUNT aggregates only** — clients/tasks/properties/deals/showings over a default-7-day range; no names/notes/phones/PII) → `buildWeeklyReportPrompt` → `requestClaudeJson` (NEW generic transport added to `claude.service`, reuses the existing gateway/HMAC/model-router/cost path; **`parseLeadText` untouched**) → `parseWeeklyReportResult` (validate/sanitize JSON; invalid→retryable, no charge) → `upsertAiInsightFromSucceededJob` (caches READY into `ai_insights`, scope `dashboard`/`weekly_report`, `generatedByJobId`). **Worker dispatch** (`worker-skeleton.ts`) now routes `weekly_report`→injected runner and, after `markJobSucceeded`, runs the **post-success charge finalizer** `maybeChargeAiJobOnSuccess` (exactly-once via BL-198e latch; non-billable echo skipped; failure/cancel/expired never charge; runner/charge are INJECTED so BL-198c echo-only tests stay green). **Job API:** `weekly_report` added to the allow-list (now `worker_skeleton_echo`+`weekly_report`); controller runs `checkAiJobBillingPreflight` BEFORE enqueue (blocked→403, insufficient→402; no charge in preflight); still `AI_RUNTIME_ENABLED`-gated + explicit-only (no page-load path enqueues it). **No app.ts/worker-boot wiring; no auto-start; no frontend; no schema change; 0 deps; AI Runtime default-off.** BL-211 guard: §7b carves the runner out of the claude.service-import ban; §7d lets the worker call the billing finalizer (but not spend directly); NEW §7f (runner is the sole provider site, no charge/latch/fetch, counts-only). NEW `ai-runtime-weekly-report.test.ts` (runner DI: provider-once+insight / provider-fail-retryable-no-insight / invalid-output-no-insight / counts-only-prompt; worker: success→charge-once, failure→no-charge, no-runner→unsupported, echo unchanged) + controller preflight contract; updated BL-198c/d/e tests. Backend 1663 → **1678/1678**; gateway 31/31; builds clean; predeploy ✅; **no real provider call in tests** (DI mocks); no secrets/prompts/keys logged. **Next (owner choice):** worker boot wiring into `app.ts`, generate/refresh API + frontend AI bar, or AI Runtime load smoke. | implementation | P1 | ✔️ done (2026-06-10) |
| BL-198m | AI-RUNTIME-WORKER-BOOT-WIRING-1: ✅ **done 2026-06-10 (worker boot wired into app.ts; DEFAULT-OFF)** — first intentional AI-Runtime backend-boot integration. `app.ts` (the real entrypoint — owns `app.listen()` + the SIGTERM/SIGINT `shutdown()` handler; no separate server.ts) now calls **`maybeStartAiRuntimeWorker()`** after `listen` (wrapped defensively so a worker problem can't break HTTP boot) and **`stopAiRuntimeWorker()`** at the top of `shutdown()` (before `server.close`). `maybeStartAiRuntimeWorker()` self-gates → starts ONLY when **both** `AI_RUNTIME_ENABLED` + `AI_RUNTIME_WORKER_ENABLED` are true; otherwise inert (logs + returns null — no polling/claim/provider/charge). **No env values changed** (still default-off everywhere); no worker-config default change; no provider/charge/ledger in the boot layer; no setInterval/while(true) in `app.ts` (the worker owns its `unref`'d interval); no schema/deps/frontend change. Queued `weekly_report` jobs now run automatically **only when both gates are enabled** (and after the two AI-Runtime migrations are applied on the target env). BL-211 NEW §7g (app.ts wires maybeStart+stop; boot file imports no provider/claude.service, calls no spend/charge/finalizer/createWorker/runTick, no fetch/gateway, no direct loop). +2 guard tests; backend 1678 → **1680/1680**; gateway 31/31; builds clean; predeploy ✅; **only `app.ts` + the guard test changed**. **Next (owner choice):** AI Runtime load smoke OR dashboard cached AI widget (generate/refresh API + frontend bar). | implementation | P1 | ✔️ done (2026-06-10) |
| BL-198n | DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1: ✅ **done 2026-06-10 (first user-facing AI surface)** — cached weekly_report widget on the dashboard. **Backend:** NEW `controllers/ai-insights.controller.ts` + route `GET /api/ai/insights/dashboard/weekly-report` (authed; **NOT runtime-gated** — a cache read is always safe; returns the safe `AiInsightDto` + `runtimeEnabled`; **no enqueue / no charge / no provider**; DTO already strips sourceHash/chargedLedgerId/idempotencyKey/inputHash/lock+lease). `createJob` now calls `markAiInsightGenerating` on `weekly_report` enqueue (persistent GENERATING, best-effort, no charge). **Frontend:** NEW `features/dashboard/components/WeeklyReportWidget.tsx` — states MISSING/GENERATING/READY/STALE/FAILED/DISABLED; **render NEVER generates/charges** (read-only on mount); explicit Generate/Refresh → `POST /api/ai/jobs` taskType=weekly_report (gated + billed on success only); **bounded polling** (MAX_POLLS, cleanup on unmount); **one job per click** (guard + per-click idempotencyKey); cost "**5 кредитов**"; 402 (insufficient) / 403 (AI-blocked) / 503 (disabled) mapping; READY labels "сгенерировано ИИ · <date>". `api/ai.ts` extended; widget mounted on DashboardPage; `dashboard.css` styles. **Old AI bar:** the "AI · что важно" command strip was a **non-AI computed heuristic (overdue/showings) mislabelled as AI** → **relabelled "Сводка · что важно"** (honest system summary; the genuine AI surface is the new widget). NEW `dashboard-weekly-report-widget.contract.test.ts` (~10: backend read no-enqueue/charge/provider + safe DTO + not-gated route + markGenerating; frontend no-generate-on-render / states / bounded-poll / one-job / no-provider) + BL-211 §8c (read controller read-only) + ai-icon-consistency test relabel. backend 1691 → **1702/1702**; frontend build clean; gateway 31/31; predeploy ✅; **0 deps; no schema/migration change**; `lead_parsing` sync. **Generation needs both AI-Runtime gates ON.** **Next (owner choice):** ADMIN-VISIBILITY-1 or KILL-SWITCH-1. | implementation (frontend+backend) | P1 | ✔️ done (2026-06-10) |
| BL-198n1 | DASHBOARD-SUMMARY-STRIP-DEAI-ICON-1 (optional follow-up, owner sign-off 2026-06-10): the dashboard "Сводка · что важно" strip (relabelled from "AI · что важно" in BL-198n) still uses the shared decorative `AiIcon` (star). It's a non-AI computed summary, so optionally swap that icon for a neutral glyph (e.g. list/bell/info) to fully de-AI the old strip, and drop the strip from the `ai-icon-consistency` AI-surface assertions (it's no longer an AI surface). Tiny visual change; keep the strip's function. Only if the owner wants the de-AI stronger. | implementation (frontend) | P3 | ⚪ optional / deferred |
| BL-216 | BACKEND-LOAD-TEST-PLAN-1: planning-only staged load-testing plan for Comisio/RieltCRM after Phase #1 closure + green staging smoke. **NEW `ai-workspace/qa/backend-load-test-plan-1.md`** (13 sections). Defines: 8 scenario groups (Public smoke / Auth / Dashboard read / CRM list reads / Controlled writes staging-only / Calendar+tasks / Avito read-only `GET /api/avito/account` only / Telegram Mini App shell `/tg/auth` only); 5 load profiles (Smoke 5–10 VU 1–2 min, Baseline 25–50 VU 5–10 min, Spike ramp 10→100 VU 1–3 min, Soak 25–50 VU 30–60 min, Production tiny smoke 1–5 VU read-only owner-approved); metrics (RPS + 5xx/429 + p50/p95/p99 + DB + CPU/RAM + Prisma errors + event-loop delay + soak memory growth); pass/fail thresholds (`/api/health` p95 < 300 ms; CRM reads p95 < 800 ms; analytics/CSV p95 < 2500 ms; writes < 1500 ms; 5xx=0 smoke, <1% baseline, <0.1% soak); 7 abort triggers; proposed `load-tests/k6/` folder structure (10 files; NOT created in this block); execution order (PLAN-1 ✅ → HARNESS-1 → DRY-RUN-1 → RUN-1 → PERF-FIXES-1 conditional → optional PROD-TINY-READONLY-SMOKE-1); reporting template (15 fields). **0 source/test/schema/dep changes; 0 scripts created; 0 k6 install; 0 load tests run.** Validation: backend 1416/1416 unchanged, gateway 31/31, builds clean, predeploy ✅. **Next:** BACKEND-LOAD-TEST-HARNESS-1 (create the k6 files; compile-check only). | planning | P1 | ✔️ done (2026-06-07) |
| BL-217 | BACKEND-LOAD-TEST-HARNESS-1: safe-by-default k6 harness scaffolded. **NEW `load-tests/k6/`** with 14 files: `config.js` (env-driven BASE_URL/API_BASE_URL/RUN_ID + host classification staging/production/local + ALLOW_STAGING_WRITES/ALLOW_PRODUCTION_READONLY flags + ENABLE_AVITO_REAL_ACTIONS=false hard-off + requireNotProductionForWrites/loadtestTag helpers); `utils/{http,auth}.js` (safe wrappers + deleteJson() stub that throws + login from LOADTEST_EMAIL/LOADTEST_PASSWORD/AUTH_TOKEN env; bodies never logged); 6 scenarios (public-smoke, auth, crm-read = 7 protected endpoints with 401-fails-loudly, crm-write-staging-only with requireNotProductionForWrites gate + `[loadtest] RUN_ID` tagging, avito-readonly = GET /api/avito/account only + 8 banned real-Avito paths documented, tg-shell = /tg/auth only); 4 profile entry points (smoke 5VU/1min, baseline 25VU/5min optional writes, spike ramp 10→100/2.5min reads-only, soak 25VU/30min reads-only) — every setup() refuses production except smoke when ALLOW_PRODUCTION_READONLY=true; README with install instructions external/env vars/6 example commands/production warning/Avito warning/cleanup SQL/7 abort triggers. **NEW `backend/test/load-test-harness.contract.test.ts`** (+61 source-scan tests across 7 groups: required files exist; no hardcoded credentials; no banned Avito write paths via HTTP wrappers; requireNotProductionForWrites usage; config.js helpers + ENABLE_AVITO_REAL_ACTIONS=false; deleteJson throws + no scenarios call it; profile setup() guards production; package.json has no k6 dep). **0 npm deps added; 0 k6 install; 0 load tests run; 0 production traffic; 0 credentials used.** Validation: backend 1416 → 1477/1477 (+61), gateway 31/31, builds clean, predeploy ✅. **Next:** BACKEND-LOAD-TEST-DRY-RUN-1 (execute smoke.js against local or staging at 5–10 VUs / 1–2 min). | infra | P1 | ✔️ done (2026-06-08) |
| BL-218b | BACKEND-LOAD-TEST-DRY-RUN-FINISH-1: re-attempt to finish the partial DRY-RUN-1. Local validation re-run backend 1477/1477 ✅, gateway 31/31 ✅, builds + predeploy ✅; 61 static harness contract guards ✅. **k6 STILL not installed on CLI** — per FINISH-1 hard constraint `If k6 is still not available: Do NOT install it. Stop execution.`, no install attempted; `k6 inspect` ×4 and tiny 1 VU / 30 s public-only smoke against `https://staging.evometr.ru` ⏸ skipped. **Status: dry-run BLOCKED on owner installing k6 externally.** Owner action: `brew install k6` (or per [grafana.com/docs/k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)); **do NOT add to package.json**. 0 🔴 bugs; 0 fix-blocks proposed; 0 load tests run; 0 production traffic; 0 real Avito ops; 0 credentials used; 0 staging writes; 0 source/test/schema/dep changes. Updated report: `ai-workspace/qa/backend-load-test-dry-run-1-report.md` (Update log + cumulative Findings + "Whether RUN-1 is approved" sections). **Next:** owner installs k6; next agent finishes the deferred dry-run; if green, opens BACKEND-LOAD-TEST-RUN-1. | qa (dry-run finish; blocked) | P1 | ⏸ blocked (2026-06-08; awaiting owner k6 install) |
| BL-218 | BACKEND-LOAD-TEST-DRY-RUN-1: safe dry-run after the harness. Local validation backend 1477/1477 ✅, gateway 31/31 ✅, builds + predeploy ✅; 61 static harness contract guards ✅. **k6 NOT installed on CLI** — per block constraint, install NOT attempted. **`k6 inspect` ⏸ skipped + tiny safe staging smoke (1 VU / 30 s, public-only, `BASE_URL=https://staging.evometr.ru`) ⏸ skipped** — both reserved for owner-driven follow-up after k6 install. Pre-emptive note F9: `smoke.js` ships with internal `vus:5/duration:1m`; if CLI override fails on first real run, open `LOAD-TEST-HARNESS-FIX-1` to add `__ENV.VUS`/`__ENV.DURATION` knobs. **0 🔴 bugs; 0 fix-blocks proposed; 0 load tests run; 0 production traffic; 0 real Avito ops; 0 credentials used; 0 k6 install; 0 source/test/schema/dep changes.** Report: `ai-workspace/qa/backend-load-test-dry-run-1-report.md` (9 sections). **Next:** owner installs k6 (`brew install k6` or per docs); runs `k6 inspect` ×4 + the 1 VU / 30 s public-only smoke; if green, kicks off BACKEND-LOAD-TEST-RUN-1. | qa (dry-run; partial) | P1 | ✔️ done (2026-06-08, partial — k6 install pending) |
| BL-219 | BACKEND-LOAD-TEST-RUN-1: staged load-test execution against staging. **Pre-run validation:** backend 1477/1477 ✅, gateway 31/31 ✅, builds + predeploy ✅. **k6 v2.0.0** at `/opt/homebrew/bin/k6` (owner-installed externally; NOT in package.json). **`k6 inspect` ×4** all parsed ✅; thresholds match plan §8. **Smoke profile** (5 VU / ~62 s / 115 iter / 690 reqs / public-only): latency p(95) **119 ms** ✅, p(99) **127 ms** ✅, 0 5xx ✅; **`http_req_failed` 62.17 %** ❌ crossed `rate<0.05`. **Root cause** (confirmed via 3 k6 follow-up probes + curl header inspection): backend's `express-rate-limit` middleware (per-IP **300/window**; `x-ratelimit-limit: 300`, `retry-after: ~450s` observed) is mounted before all routes including `/api/health` + SPA fallback; smoke makes 690 reqs/min from a single IP, ~2× the budget → bucket empties at ~30 s → remaining ~60 % requests get 429. NOT a production bug — protects real users; IS a load-test obstacle. **Baseline/Spike/Soak ⏸ NOT run per safety rule** "if smoke fails with high failure rate: STOP". **Findings:** 1 🔴 (F1 rate-limiter blocks single-IP load testing), 4 ✅ Green (latency, 0 5xx, pre-run validation, k6 inspect), 1 🟡 Owner/manual (Coolify log inspection), 4 ⏸ Not tested by design. **0 production traffic; 0 real Avito ops; 0 staging writes; 0 source/test/schema/dep changes; 0 npm deps; 0 credentials.** **0 fix attempted inside this block** — fix-block recommendation only. Report: `ai-workspace/qa/backend-load-test-run-1-report.md` (12 sections). **Fix-block recommended (P1, immediate next):** `RATE-LIMIT-TUNING-1` — exempt `/api/health` + SPA fallback OR env-driven staging IP bypass OR per-route limit override; tests-first; owner-approved option; production behaviour MUST NOT change. **AI Runtime planning stays deferred** until RUN-1 re-runs green. | qa (run; smoke gate failed) | P1 | 🔴 failed (2026-06-08; smoke gate; baseline/spike/soak not run; awaiting RATE-LIMIT-TUNING-1) |
| BL-223 | BACKEND-LOAD-TEST-RUN-1-RERUN: staged load-test re-execution after RATE-LIMIT-TUNING-1. Pre-run validation 1506/1506 + 31/31 + builds + predeploy ✅. **Bypass verified active** via 400-sequential `/api/health` curl returning 400/400 = 200 (vs BL-219's 429 storm pre-bypass). `k6 inspect` ×4 all clean. **Smoke** (5 VU/1 min/690 reqs): 0.00 % failed ✅, p(95) 120 ms, p(99) 130 ms, 0 5xx, 0 429, 1380/1380 checks ✅. **Baseline** (25 VU/5 min/16,812 reqs): 0.00 % failed ✅, p(95) 122 ms, p(99) 142 ms, 0 5xx, 0 429, 33,624/33,624 checks ✅, 55.5 RPS. **Spike** (ramp 10→100/~2.5 min/15,942 reqs): 0.00 % failed ✅, p(95) 124 ms, p(99) 144 ms, 0 5xx, 0 429, 31,884/31,884 checks ✅, 105 RPS. **Soak** (25 VU/30 min — **owner explicitly approved via AskUserQuestion**/99,738 reqs/44 m 47 s wall): p(95) **121 ms** ✅, p(99) 152 ms ✅, **0 5xx** ✅, healthy-response avg 113 ms ✅, BUT `http_req_failed = 56.84%` ❌ crossed rate<0.01. **Root cause** (environmental artifact, not backend regression): runner sits behind carrier-grade NAT pool egressing through `185.77.216.0/24`; initial IP `.28` registered in `LOAD_TEST_BYPASS_IPS`; mid-soak rotated to `.16` (confirmed via 3 independent IP services + 5/5 curl spot-checks returning 429 with documented "Слишком много запросов" message). k6's long-lived TCP connections from `.28` stayed bypassed; new TCP connections from rotated IPs got rate-limited; 43 % per-endpoint pass rate matches split. **RATE-LIMIT-TUNING-1 bypass works correctly as designed** (exact-IP only; "NO substring" + "NO CIDR" pinned by 29 tests). **Backend health under load: GREEN** — 0 5xx across all 4 profiles; p(95) stayed 120–124 ms; healthy-response avg 113 ms identical throughout; no DB/Prisma/auth-loop signals. 0 production traffic; 0 real Avito; 0 staging writes; 0 source/test/schema/dep changes. Report: `ai-workspace/qa/backend-load-test-run-1-rerun-report.md` (13 sections). **Fix-block proposed (owner-gated):** `RATE-LIMIT-TUNING-2` — CIDR / multi-IP / dedicated static-IP runner / hybrid; tests-first; production behaviour MUST NOT change. **AI Runtime planning gate = OWNER JUDGMENT** (two defensible paths documented in report §12). **Owner reminder after window:** unset `LOAD_TEST_BYPASS_IPS` on staging Coolify and redeploy. | qa (re-run; smoke/baseline/spike pass; soak partial-env-artifact) | P1 | ✅🟡 done (2026-06-08) |
| BL-227 | LOAD-TEST-AUTH-FIX-1: harness fix surfaced by BL-225 re-entry F10 — the k6 auth scenario logs in **every iteration** (`scenarios/auth.js → authFlow() → utils/auth.js → ensureSession()` does a fresh `POST /api/auth/login` per iteration), which collides with `authLimiter` (5/15 min per IP, intentionally NOT bypassed by `LOAD_TEST_BYPASS_IPS`) → login 429 before any CRM read runs. Fix: make email/password mode log in **once per VU** (VU-scoped session cache + k6 cookie-jar reuse; e.g. login in `setup()` or guard with a per-VU flag), so subsequent iterations reuse the cookie. **Tests-first** (update `load-test-harness.contract.test.ts` if helper shape changes). NOTE: per-VU cache still hits the 5/15 min per-IP authLimiter above 5 VU — so this fix is best paired with **Option B `AUTH_TOKEN` bearer mode** (no login calls at all) for higher-VU auth load; do NOT exempt the runner IP from authLimiter (security-sensitive; separate owner-gated block if ever wanted). 0 backend runtime changes; harness + tests only. | refactor / fix (harness) | P1 | 🔵 conditional (only if owner doesn't use Option B) |
| BL-226 | AUTH-CREDS-STAGING-FIX-1: owner/manual prerequisite surfaced by BL-225 F1 — provide a dedicated **staging test user** (email + password) OR a pre-extracted staging JWT, supplied to the runner via **local env only** (`LOADTEST_EMAIL`+`LOADTEST_PASSWORD` or `AUTH_TOKEN`); never committed, never pasted into chat/docs. Confirm it is a staging-only user (no production creds) with enough data to make CRM reads meaningful (clients/deals/tasks/properties + analytics-relevant data). If test data is thin, also do `AUTH-LOAD-TEST-DATA-SEED-1`. Unblocks BL-225. | infra / owner-action | P1 | 🔵 owner/manual prerequisite |
| BL-225 | AUTH-ENABLED-CRM-LOAD-TEST-1: **required gate before AI Runtime** (per LOAD-TEST-FOUNDATION-DECISION-1, 2026-06-09). **First attempt 2026-06-09 ⏸ BLOCKED on creds** — `LOADTEST_EMAIL`/`LOADTEST_PASSWORD` and `AUTH_TOKEN` all absent in local env; `canAuth()` confirmed false from harness source; per credential safety check, STOP (no auth sanity probe / baseline / spike / soak run). Credential-independent readiness all green: pre-run validation 1506/1506 + 31/31 + builds + predeploy ✅; k6 v2.0.0 + inspect baseline/spike/soak parse; staging bypass active for current runner IP. 0 production traffic; 0 real Avito; 0 staging writes; 0 secrets printed/written; 0 source/test/schema/dep changes. Report: `ai-workspace/qa/auth-enabled-crm-load-test-1-report.md` (13 sections). **✅ PASS 2026-06-09 via Option B (`AUTH_TOKEN` bearer).** (Earlier same-day email/password re-entry was RED — sanity `POST /api/auth/login` 0/10 = 429 from authLimiter; harness logs-in-every-iteration F10 + CGNAT-shared IP F11; harness/env limitation, not a backend defect.) Owner supplied a staging JWT as `AUTH_TOKEN` via external env file (sourced inline; value never printed/committed). `canAuth()` true; auth mode **bearer** → no `POST /api/auth/login` → authLimiter untouched (resolves F10/F11). **All four profiles GREEN:** sanity (1 VU / 30 s) 150/150 p95 159 ms; baseline (25 VU / 5 m) 33,210/33,210 p95 142 ms; spike (→100 VU) 34,524/34,524 p95 194 ms; soak (25 VU / 30 m, owner-approved) 197,460/197,460 p95 141 ms/p99 205 ms. **Combined 132,672 reqs, 0.00 % failed, 0 5xx, 0 429, 0 login calls.** All authenticated CRM reads (clients/deals/tasks/properties/analytics/settings/ai-balance + /api/auth/me + read-only /api/avito/account) 200 throughout. No token-expiry 401 loop (/api/auth/me 200 across ~42-min window). Latency flat, no soak drift, 0 DB/Prisma/crash signals. 0 production / 0 writes / 0 real Avito / 0 backend defects / 0 source-test-schema-dep changes / 0 secrets printed-committed. Report: `ai-workspace/qa/auth-enabled-crm-load-test-1-report.md` (bearer-run section). **🔓 AI Runtime gate OPEN (owner-gated): `AI-RUNTIME-QUEUE-READINESS-PLAN-1` / BL-198 may proceed.** ⚠ Owner: unset `LOAD_TEST_BYPASS_IPS` on staging Coolify + rotate/remove the staging token in the env file. Load-test the authenticated CRM surface against staging using a dedicated staging test user — exercises the data path that the public/shell load test did NOT cover (Prisma connection-pool behaviour under concurrent authenticated reads; analytics aggregation cost at scale; ownership-check overhead; N+1 risk on list endpoints). Use the existing harness `scenarios/crm-read.js` (clients / deals / tasks / properties / analytics / settings / ai-balance) with `LOADTEST_EMAIL` + `LOADTEST_PASSWORD` env (staging creds only; never committed); optional `crm-write-staging-only.js` ONLY with explicit owner `ALLOW_STAGING_WRITES=true` approval. Reuse the RATE-LIMIT-TUNING-1 bypass for the runner IP; mind the NAT-rotation caveat (prefer short profile or static-IP runner, or land RATE-LIMIT-TUNING-2 first if a long soak is wanted). Smoke → baseline staged; thresholds per plan §8 (common reads p(95) < 800 ms; analytics p(95) < 2500 ms; writes p(95) < 1500 ms; 5xx = 0 smoke / < 1 % baseline). Owner-gated. Definition of done: authenticated CRM reads pass thresholds with 0 5xx and no DB-pool exhaustion / PrismaClientInitializationError → AI Runtime planning unlocks. | qa | P1 | 🔵 next (required gate) |
| BL-224 | RATE-LIMIT-TUNING-2: scoped follow-up to BL-222 RATE-LIMIT-TUNING-1 after BL-223 F5 (soak http_req_failed crossed via runner NAT IP rotation). **Moved to OPTIONAL / backlog per LOAD-TEST-FOUNDATION-DECISION-1 (2026-06-09) — public/shell foundation accepted; this is no longer on the critical path.** Owner-gated option selection: (a) owner-curated multi-IP list (already supported by exact-match parser; operationally fragile); (b) CIDR support — new `parseLoadTestBypassCidrs` + `isLoadTestBypassCidr(ip, cidrs)`; refuse `/0`/`/1` defaults; new contract tests; (c) dedicated runner with static IP (operationally simpler; matches original RATE-LIMIT-TUNING-1 intent); (d) hybrid — keep exact-IP default + opt-in CIDR via separate env var (e.g. `LOAD_TEST_BYPASS_CIDRS`). Tests-first; existing 29 RATE-LIMIT-TUNING-1 tests must remain green; `authLimiter` + `uploadLimiter` untouched; production behaviour unchanged when env unset; no new npm dep unless owner approves small CIDR library. Only needed if a future soak must be threshold-clean from a carrier-grade-NAT runner. | refactor / fix | Later | ⏸ optional / backlog |
| BL-222 | RATE-LIMIT-TUNING-1: scoped fix-block for BL-219 F1. **Chosen option:** env-driven IP bypass on the global limiter only (precise; revertable; auditable). **NEW `backend/src/utils/load-test-bypass.ts`** (~30 LOC pure helpers: `parseLoadTestBypassIps` comma-separated exact IPs + trim + drop-empty; `isLoadTestBypassIp` exact match — no substring, no CIDR; no I/O, no logger, no Prisma, no fetch, no process.env). **MOD `backend/src/app.ts`** (+~12 LOC): 1 import; reads `LOAD_TEST_BYPASS_IPS` once at startup; one `logger.warn` count-only line; wires `skip: (req) => isLoadTestBypassIp(req.ip, …)` into the GLOBAL rateLimit({max:300}) call only. **`authLimiter` (max:5) and `uploadLimiter` (max:20) intentionally NOT touched** — credential-stuffing + upload-flood protection stay on. `trust proxy 1` preserved (req.ip safe). BL-154 Telegram-before-global mount order preserved. **NEW `backend/test/rate-limit-loadtest.contract.test.ts`** (+29 source-scan + helper purity tests across 5 sections: parseLoadTestBypassIps 8; isLoadTestBypassIp 6 incl. NO substring + NO CIDR security pins; app.ts wire-up 11 — global skip wired to isLoadTestBypassIp(req.ip,…) never raw headers + authLimiter has no skip + uploadLimiter has no skip + production defaults 300/5/20 pinned + no DISABLE_RATE_LIMIT/RATE_LIMIT_DISABLED/SKIP_RATE_LIMIT backdoor + no broad /api/ skip + no skip:()=>true + trust proxy 1 preserved + startup log count-only never raw IPs; module boundary 2; package.json 1 — no new IP/CIDR dep). **MOD `backend/.env.example`** (+10 LOC LOAD_TEST_BYPASS_IPS block with production-safety warnings). **MOD `load-tests/k6/README.md`** new bypass-workflow section. **0 deps; 0 schema; 0 frontend; 0 migrations; 0 production behaviour change when env unset.** Validation: backend **1477 → 1506/1506 (+29)**, gateway 31/31, builds clean, predeploy ✅. **Next:** owner sets `LOAD_TEST_BYPASS_IPS=<runner-IP>` on staging Coolify, redeploys, verifies startup log, re-runs BL-219 (smoke → baseline → spike → soak). Unset after window. | refactor / fix | P1 | ✔️ done (2026-06-08) |
| BL-220 | BACKEND-PERFORMANCE-FIXES-1: conditional — only if BACKEND-LOAD-TEST-RUN-1 reveals concrete bottlenecks. Each fix is its own scoped block. **Queued after BACKEND-LOAD-TEST-RUN-1.** | refactor | P1 | 🔵 conditional |
| BL-221 | PROD-TINY-READONLY-SMOKE-1: 1–5 VUs / 1–2 min tiny read-only smoke against production. Strict §6 profile only (no writes, no auth POSTs, no Avito, no Telegram bot, no admin). **Owner-approved per run; off by default.** | qa | P2 | 🔵 conditional/optional |
| BL-215 | AVITO-INTEGRATION-SMOKE-1: real Avito integration smoke. Requires real Avito test account; OAuth connect + feed XML fetch + listing publish + incoming-message webhook ingest end-to-end against avito.ru. **Owner-gated; immediate next after STAGING-SMOKE-AFTER-REFACTOR-1.** | qa | P1 | 🔵 next |
| BL-214 | STAGING-SMOKE-AFTER-REFACTOR-1: first operational validation block after Backend Refactor Phase #1 closure. Docs-only smoke verification. **Local validation:** backend 1416/1416, gateway 31/31, builds clean, predeploy ✅. **Staging probes (https://staging.evometr.ru):** `/api/health` 200 + JSON `{status:ok, uptime≈260s}`; SPA shell 4/4 routes (`/`, `/app/dashboard`, `/app/integrations`, `/tg/auth`) 200 HTML; canonical `smoke-check.sh` 5/5; 6 protected API endpoints clean `401 {"error":"Unauthorized"}` (no 5xx; envelope matches post-refactor errorMiddleware contract); 3 Avito read-only endpoints clean `401` (canonical-barrel resolution path works at runtime — proves BL-210 + BL-211 layout). **Findings:** 5 ✅ Green, 3 🟡 Owner/manual (authenticated UI nav; Telegram bot interactive; Coolify log inspection), 2 ⏸ Not tested by design (real Avito ops; load testing), **0 🔴 bugs, 0 fix-blocks proposed.** Report: `ai-workspace/qa/staging-smoke-after-refactor-1-report.md` (12 sections). 0 source/test/schema/dep changes. **Next:** AVITO-INTEGRATION-SMOKE-1 (owner-gated; real Avito test account required). | qa (smoke) | P1 | ✔️ done (2026-06-07) |
| BL-213 | BACKEND-REFACTOR-CLOSURE-1: official closure report for Backend Refactor Phase #1. Standalone closure doc `ai-workspace/history/backend-refactor-phase-1-closure.md` (9 sections: executive summary + full 28-row scope table BL-188..BL-211 + DOCS-SYNC-2 + this closure + test count delta per block 753 → 1416 +663 + major architecture before/after + deferred items + risks + handoff checklist + next execution sequence). 6 ai-workspace docs updated with closure status. Phase #1 = **CLOSED** (foundation pass — service extraction + error-handling foundation + scheduler testability + Avito split + architecture gating). Closure does NOT promise no future refactor; it records that Phase #1 is complete. **Next:** STAGING-SMOKE-AFTER-REFACTOR-1 (owner-gated). 0 source/test/schema/dep changes. Validation: backend 1416/1416 unchanged, gateway 31/31, builds clean, predeploy ✅. | documentation (closure) | P1 | ✔️ done (2026-06-07) |
| BL-212 | BACKEND-DOCS-SYNC-2: docs-only synchronization after BL-211. 6 docs updated (current-status, completed-work, backlog, next-execution-plan, product-roadmap, comisio-backend-architecture) to honestly reflect: backend refactor phase #1 architecture-complete; Avito split finalized (avito.service.ts deleted, services/avito/index.ts canonical, 12 modules); guard tests installed; next sequence = closure → staging smoke → real Avito smoke → load test plan; security/AI/schema phases stay deferred. 0 source/test/schema/dep changes. Validation: backend 1416/1416, gateway 31/31, builds clean, predeploy ✅. | documentation | P1 | ✔️ done (2026-06-07) |
| BL-211 | BACKEND-ARCHITECTURE-GUARD-2: **Backend refactor phase #1 CLOSED** — tests-only closure block adding final high-level architecture guard tests that prevent future agents from undoing the BL-188..BL-210 backend-refactor foundation. **NEW `backend/test/backend-architecture-guard.contract.test.ts`** (~470 LOC, **+41 tests across 9 sections**): §1 Avito split anti-regression (avito.service.ts MUST NOT exist; canonical surface = services/avito/index.ts; controller uses barrel only; no per-module bypass; barrel exports all 11 public surfaces — getOAuthConnectUrl/handleOAuthCallback/getAccountStatus/disconnectAccount/importItems/publishProperty/syncPropertyPrice/getPropertyPublication/syncPropertyStats/ingestIncomingMessage/buildFeedXml; composition-only — 10 banned business-logic substrings; no body redefinitions); §2 Avito module boundaries (each of the 11 modules owns its declared exports; token-chain / OAuth / account / messages / stats / publications / import-service / import-mapper / feed / xml bodies live ONLY in their respective modules — cross-module body redefinition flagged); §3 controller → service architecture (no `@prisma/client` direct imports; no `utils/prisma` outside the documented allowlist `{auth.controller.ts}`; avito.controller does NOT reach into per-module Avito paths); §4 scheduler architecture (wiring-only — imports cron + scheduler-service jobs; no prisma/utils-prisma/@prisma/client; no direct telegram.service import; no inline Prisma model calls; 3 cron literals preserved `'0 * * * *'`/`'0 10 * * *'`/`'0 9 * * *'`); §5 error handling architecture (errorMiddleware module exists; app.ts imports + mounts `app.use(errorMiddleware)` exactly once; no inline 4-arg `app.use((err, req, res, next))`; respond-error helper module exists; tasks.controller adopts `respondError` + `respondValidationError`); §6 no accidental security phase (project-wide sweep of `backend/src` for 8 token-encryption helper names + 5 banned column names in migrations + 4 API-key-cipher column names); §7 no accidental queue/AI Runtime phase (project-wide sweep for 8 queue library imports `redis`/`ioredis`/`bull`/`bullmq`/`kue`/`bee-queue`/`arq`/`@redis/`; no `workers/` directory; no `runAiTask`/`promptRegistry`/`schemaRegistry`/`getAiTaskStatus` definitions); §8 no direct AI provider calls from controllers (no `@anthropic-ai/sdk`/`anthropic`/`openai`/`aiModelRouter`/`aiProviderCost`/`claude.service` imports from any controller); §9 Prisma/migration sanity (no `encryptedToken`/`tokenCipher`/`cipherText` model surfaces in schema.prisma; controllers outside allowlist do NOT call `prisma.<model>.<crud>(`). **Не трогаем:** runtime source code (test-only block); API routes; controllers; service behavior; Avito behavior (BL-201..BL-210 modules untouched); OAuth/token behavior; token storage/encryption (PINNED DEFERRED guard still active); Prisma schema/migrations/deps; frontend; auth implementation; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; no while-I'm-here refactors. **No new dependencies; no new test framework** — uses existing `node:test` + `assert` pattern. Where a guard duplicates an earlier per-block test (BL-191 respond-error, BL-192 errorMiddleware mount, BL-195 cron literals, BL-210 anti-zombie), the duplication is intentional — this file is the high-level architecture gate that closes the BL-188..BL-210 sequence. Validation: backend **1375 → 1416/1416 (+41)**, gateway 31/31, frontend build clean 606ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Backend refactor phase #1 is now CLOSED.** Architecture gated by source-scan tests at every level: Avito split (BL-201..BL-210), Tasks service extraction (BL-189), Tasks validator (BL-190), respond-error helper (BL-191), global error middleware (BL-192), error catch cleanup (BL-193), scheduler unit-testability (BL-195), and BL-211 high-level gates. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** owner-gated **AVITO-TOKEN-ENCRYPT-AT-REST-1** (security hardening, dedicated token + OAuth modules ready) OR **AI-RUNTIME-QUEUE-READINESS-PLAN-1** (planning-only, foundation ready) OR **EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1** (frontend audit + owner approval). | tests-only (closure block) | P1 | ✔️ done (2026-06-07) |
| BL-210 | AVITO-BARREL-CLEANUP-1: **Avito BL-196 split sequence FINALIZED** — mechanical cleanup, Option A from prompt (delete `avito.service.ts` entirely + widen barrel into canonical public surface). **DELETED `backend/src/services/avito.service.ts`** (god-object, ~189 LOC after BL-209 shrinkage из original ~846 LOC). **MOD `backend/src/services/avito/avito-account.service.ts`** — added `export async function requireActiveAccount(userId)` (consolidated из deleted service.ts; `getAccountByUserId` теперь single canonical home — BL-207 Option-A duplicate gone). **MOD `backend/src/services/avito/index.ts`** (8 LOC → ~90 LOC): kept BL-201/202/203A pure re-exports (escapeXml + buildFeedXml + 4 mappers); added **10 composition wrappers** — `getOAuthConnectUrl` (passthrough), `handleOAuthCallback` (DI `{ fetchAvitoToken }`), `getAccountStatus`/`disconnectAccount` (passthrough), `importItems`/`publishProperty`/`syncPropertyPrice`/`syncPropertyStats` (DI `{ requireActiveAccount, avitoFetch }`), `getPropertyPublication`/`ingestIncomingMessage` (passthrough) + `AvitoIncomingMessageInput` type re-export. **MOD `backend/src/controllers/avito.controller.ts`** — single-line import change: `import * as avitoService from '../services/avito'` (был `'../services/avito.service'`). All `avitoService.<name>(...)` call sites unchanged. Removed orphaned `supabase`/`text`/`numberOrZero`/`toIsoOrNow`/`toArray` helpers (dead code с BL-205/BL-207; BL-210-direct cleanup как god-object deletion). **Не трогаем:** Avito behavior (все 1372 pre-BL-210 tests still green); public API routes; controller behavior (только import path); OAuth behavior; token behavior; retry-once contract; token storage/encryption (PINNED DEFERRED retargeted); refresh-token strategy; OAuth scopes; feed XML output; import/publication/stats behavior; ingest behavior; account status/disconnect behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; no while-I'm-here refactors. **Tests (11 modified; +3 net BL-210 guard pins):** все 10 avito-* / contract / security-hardening tests retargeted: `AVITO_SERVICE_SRC` constant читает `services/avito/index.ts` вместо удалённого; obsolete "wrapper в avito.service.ts" / "barrel does NOT yet re-export X" / "byte-for-byte duplicate" / "service-side requireActiveAccount" / "still owns OAuth+token+refresh" pins flipped к BL-210-reality assertions; wrapper-import-path regexes bulk-rewritten `./avito/<module>` → `./<module>` (barrel-internal paths via Python script); `avito.contract.test.ts` sb.from threshold flipped с `>= 1` к `=== 0` (barrel composition-only); `security-hardening.contract.test.ts` `PINNED DEFERRED — AVITO-TOKEN-ENCRYPT-AT-REST-1` retargeted на barrel для no-encryption-helper scan. **NEW BL-210 guard tests (+3)**: (1) `avito.service.ts MUST NOT exist` (anti-zombie); (2) `avito.controller.ts imports from ../services/avito` (canonical path; banned `../services/avito.service`); (3) `barrel contains NO business logic — composition only` (negative-pin scan: no `sb.from(`, `supabase()`, `new URLSearchParams(`, `crypto.randomBytes`, `fetch(`, `isSupabaseConfigured`, `getSupabaseAdmin`). Validation: backend **1372 → 1375/1375 (+3)**, gateway 31/31, frontend build clean 631ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split sequence COMPLETE + finalized.** `services/avito/` теперь holds **13 files** (xml-utils + feed.service + import.mapper + import.service + shared + publications.service + stats.service + messages.service + account.service + oauth.config + oauth.service + token.service + index — последние 12 = BL-201..BL-209 extracted modules; index.ts = canonical surface). Original 846-LOC god-object **gone**; новый public path = `import * as avitoService from 'services/avito'`. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-TOKEN-ENCRYPT-AT-REST-1** (security hardening, owner-gated; pinned-deferral теперь ready к land cleanly на dedicated `avito-token.service.ts` (refresh UPDATE site) + `avito-oauth.service.ts` (callback upsert site)). | refactor (mechanical cleanup; god-object deletion) | P1 | ✔️ done (2026-06-07) |
| BL-209 | AVITO-TOKEN-EXTRACT-1: **tenth and final Avito source extraction — Avito split COMPLETE (10/10)**. Most security-sensitive block: token exchange + refresh + Authorization Bearer chain + retry-once contract. **NEW `backend/src/services/avito/avito-token.service.ts`** (~95 LOC): exports `fetchAvitoToken(params)` + `refreshAccessToken(account)` + `avitoFetch(account, path, init?, _retry=true)` byte-for-byte; private const `AVITO_API = 'https://api.avito.ru'` (BL-208 duplicate в avito-oauth.service.ts остаётся; both pinned byte-for-byte equal via match-and-compare). Imports `supabase`/`text` from BL-203B shared + `getClientId`/`getClientSecret` from BL-208 oauth.config. **No DI factory** — 3 functions form closed chain. **MOD `avito.service.ts`** — removed `AVITO_API` const + 3 function bodies (~77 LOC) + BL-208 `import { getClientId, getClientSecret, getOAuthRedirectUri }` (refreshAccessToken moved out — service no longer uses); added `import { fetchAvitoToken, avitoFetch } from './avito/avito-token.service'`. **5 wrappers unchanged** — bodies still inject `{ fetchAvitoToken }` для handleOAuthCallback + `{ requireActiveAccount, avitoFetch }` для 4 DI wrappers; только source of fetchAvitoToken и avitoFetch changed. `requireActiveAccount` + private `getAccountByUserId` remain в service (DI scaffolding для 4 wrappers). Service.ts shrinks из ~265 LOC к ~125 LOC. **Barrel UNCHANGED** — 6 static re-exports. **Не трогаем:** token exchange behavior; refreshAccessToken behavior (UPDATE shape + in-place mutation); avitoFetch behavior (retry-once `_retry` referenced exactly 2 places); Authorization Bearer header; Content-Type application/json; spread `...(init?.headers ?? {})`; token storage shape; refresh-token fallback `tokens.refreshToken \|\| refreshToken`; token_expires_at calculation; 86400 expiresIn default; error fallback messages; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1; pinned-deferral retargeted onto token.service + oauth.service files); refresh-token strategy; OAuth scopes; OAuth connect/callback behavior; feed/import/publications/stats/messages/account behavior; controller behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; no while-I'm-here refactors. **Tests (9 modified; +10 net):** `avito-token.behavior.test.ts` NEW `AVITO_TOKEN_SRC` constant + §§3-5 retargeted (~22 source-scans) + §1 AVITO_API retargeted + §9 directory allowlist flipped к "split COMPLETE; 13 files" + §9 "still owns" pin flipped + §10 BL-208 pins updated + **NEW §11 with 10 BL-209 pins** (token.service exports + imports from shared + oauth.config + no circular + service imports {fetchAvitoToken, avitoFetch} + handleOAuthCallback wrapper still injects {fetchAvitoToken} + 4 DI wrappers still inject {requireActiveAccount, avitoFetch} + requireActiveAccount + getAccountByUserId remain + no token encryption + no Redis/Arq + Avito split COMPLETE). MOD `avito-xml.behavior.test.ts` directory allowlist expanded к 13 files; "still owns" list updated; service-size threshold dropped (was `>10KB`). MOD `avito-account.behavior.test.ts` + `avito-publications.behavior.test.ts` + `avito-messages.behavior.test.ts` + `avito-stats.behavior.test.ts` "OAuth/token surfaces remain" pins flipped к "wrappers + DI scaffolding remain; token bodies moved out". MOD `avito-publications.behavior.test.ts` + `avito-account.behavior.test.ts` + `avito-messages.behavior.test.ts` "no avito-token yet" pins flipped к "split COMPLETE — avito-token.service.ts must exist". MOD `avito-import.behavior.test.ts` BL-203B pin flipped к "requireActiveAccount remains; avitoFetch moved + imported back". MOD `avito.contract.test.ts` sb.from threshold lowered с `>= 2` к `>= 1`. MOD `security-hardening.contract.test.ts` `PINNED DEFERRED — AVITO-TOKEN-ENCRYPT-AT-REST-1` retargeted на token.service.ts (refresh UPDATE) + oauth.service.ts (callback upsert) + encryption-helper-absence scan extended к 3 files. UNCHANGED: `avito-controller.behavior.test.ts` (controller untouched), `avito-feed.behavior.test.ts`. Validation: backend **1362 → 1372/1372 (+10)**, gateway 31/31, frontend build clean 657ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **🎉 Avito split COMPLETE: 10/10 extraction blocks done.** `services/avito/` теперь holds **13 files** (xml-utils + feed.service + import.mapper + import.service + shared + publications.service + stats.service + messages.service + account.service + oauth.config + oauth.service + token.service + index). avito.service.ts shrunk к ~125 LOC. Public API surface byte-for-byte preserved. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-BARREL-CLEANUP-1** (BL-196 plan, optional consolidation) OR **AVITO-TOKEN-ENCRYPT-AT-REST-1** (security hardening, owner-gated). | refactor (extraction, security-sensitive — final) | P1 | ✔️ done (2026-06-06) |
| BL-208 | AVITO-OAUTH-EXTRACT-1: **ninth Avito source extraction** — **security-sensitive**: OAuth state, scopes, callback, account upsert. Moved OAuth connect/callback + config helpers using **2-module split** (config + service). **NEW `backend/src/services/avito/avito-oauth.config.ts`** (~28 LOC): exports `AVITO_OAUTH_URL` constant + `getClientId()` + `getClientSecret()` + `getOAuthRedirectUri()` env-var accessors byte-for-byte. Pure config module (no I/O, no side-effects — pinned). **NEW `backend/src/services/avito/avito-oauth.service.ts`** (~110 LOC): exports `getOAuthConnectUrl(userId)` + `handleOAuthCallback(code, state, deps)` + `OAuthDeps` type alias `{ fetchAvitoToken }`. Imports crypto (Node std lib) + supabase/text from BL-203B shared + config helpers from BL-208 config. Function bodies copied byte-for-byte. **`AVITO_API` duplicated** as private const в oauth.service; identical к service-side copy; pinned byte-for-byte equal. **DI factory для handleOAuthCallback** — fetchAvitoToken stays в service.ts (bound to refreshAccessToken/avitoFetch chain); injected via deps to avoid circular imports. getOAuthConnectUrl has no DI (no token coupling). **MOD `avito.service.ts`** — removed `AVITO_OAUTH_URL` const + 3 config helper bodies (~16 LOC) + getOAuthConnectUrl body (~23 LOC) + handleOAuthCallback body (~52 LOC); **removed `import crypto from 'crypto'`** (orphaned — only getOAuthConnectUrl used randomBytes); added 2 named imports (4 names из config + 2 wrapper aliases из service); added `import { getClientId, getClientSecret, getOAuthRedirectUri } from './avito/avito-oauth.config'` (refreshAccessToken still calls getClientId + getClientSecret); replaced bodies с **2 thin wrappers** — getOAuthConnectUrl(userId) static-style; handleOAuthCallback(code, state) DI-injects `{ fetchAvitoToken }`. **fetchAvitoToken / refreshAccessToken / avitoFetch** + `AVITO_API` + `requireActiveAccount` + private `getAccountByUserId` все остаются в service (private). **Barrel UNCHANGED** — 6 static re-exports; OAuth functions NOT re-exported consistent с wrapper pattern. **Не трогаем:** OAuth connect URL behavior; OAuth callback behavior; OAuth scope string (`autoload:read autoload:write items:info messenger:read messenger:write stats:read user:read` byte-for-byte); OAuth state generation (`crypto.randomBytes(24).toString('hex')`); OAuth state TTL cleanup (`created_at < now - 15 * 60 * 1000`); OAuth state lookup/delete sequencing; account upsert shape (7 fields + `onConflict: 'user_id'`); profile lookup endpoint `/core/v1/accounts/self`; redirect params; controller behavior; token exchange behavior; fetchAvitoToken/refreshAccessToken/avitoFetch (untouched); token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; feed/import/publications/stats/messages/account behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; token extraction (still в service); no while-I'm-here refactors. **Tests (6 modified; +13 net pins in token test):** `avito-token.behavior.test.ts` 2 NEW source constants added; sections retargeted: §1 endpoint constants (AVITO_OAUTH_URL → config; new pin "AVITO_API duplicated in oauth.service matches service literal"); §2 env-var accessors → config; §6 getOAuthConnectUrl → oauth.service (7 tests); §7 handleOAuthCallback → oauth.service (8 tests; fetchAvitoToken regex accepts `(deps.)?fetchAvitoToken`); §8 token-leak prevention return shape → oauth.service; §9 security deferrals — token-encryption scan extended к check 3 files; crypto-import test rewritten к pin crypto в oauth.service + negative pin on service; Redis/Arq queue ban extended к 3 files; directory allowlist flipped к "now contains avito-oauth.*; bans only avito-token"; **13 NEW BL-208 pins** в new §10: (1) config exports `AVITO_OAUTH_URL` + 3 helpers, (2) oauth.service exports getOAuthConnectUrl + handleOAuthCallback + OAuthDeps type, (3) OAuthDeps exposes ONLY fetchAvitoToken (4 banned: refreshAccessToken/avitoFetch/requireActiveAccount/getAccountByUserId), (4) oauth.service imports from config + shared, (5) oauth.service does NOT import from avito.service (no circular), (6) service no longer defines OAuth config helpers / AVITO_OAUTH_URL / OAuth bodies (6 negative pins: getClientId/getClientSecret/getOAuthRedirectUri/AVITO_OAUTH_URL/crypto.randomBytes/AVITO_INVALID_STATE/`core/v1/accounts/self`), (7) service imports config (refreshAccessToken still uses) + service imports DI wrappers, (8) handleOAuthCallback wrapper injects `{ fetchAvitoToken }`, (9) getOAuthConnectUrl wrapper is static-style passthrough, (10) refreshAccessToken still calls getClientId/getClientSecret, (11) oauth.config has no side-effects (8 banned tokens scanned via `.includes`: supabase/fetch(/await /.then(/setTimeout/setInterval/crypto./crypto.randomBytes), (12) AVITO_API byte-for-byte equal across both files via match-and-compare. MOD `avito.contract.test.ts` 3 OAuth tests retargeted на oauth.service.ts (через `fs.readFileSync(oauthPath)`); sb.from threshold lowered с `>= 7` к `>= 2`. MOD `avito-xml.behavior.test.ts` directory allowlist expanded к 12 files. MOD `avito-account.behavior.test.ts` + `avito-publications.behavior.test.ts` + `avito-messages.behavior.test.ts` "no avito-token/oauth yet" pin trimmed к "no avito-token yet" (oauth теперь intentionally present). UNCHANGED: `avito-controller.behavior.test.ts` (controller untouched), `avito-feed.behavior.test.ts`, `avito-import.behavior.test.ts`, `avito-stats.behavior.test.ts`. Validation: backend **1349 → 1362/1362 (+13)**, gateway 31/31, frontend build clean 652ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 9/10 extraction blocks done.** `services/avito/` теперь holds 12 files. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-TOKEN-EXTRACT-1** — move `fetchAvitoToken` + `refreshAccessToken` + `avitoFetch` + `requireActiveAccount` + private `getAccountByUserId` в `services/avito/avito-token.service.ts`; **most security-sensitive block** (touches token refresh chain + DI deps for 4 wrappers); will require updating importItems/publishProperty/syncPropertyPrice/syncPropertyStats wrappers; owner approval required per BL-196 plan. | refactor (extraction, security-sensitive) | P1 | ✔️ done (2026-06-06) |
| BL-207 | AVITO-ACCOUNT-EXTRACT-1: **eighth Avito source extraction** — moves account-status + disconnect surfaces из avito.service.ts. Standalone (no DI factory needed — both functions only use supabase + text from BL-203B shared). **NEW `backend/src/services/avito/avito-account.service.ts`** (~45 LOC): exports `getAccountStatus(userId)` + `disconnectAccount(userId)` + **private inlined copy of `getAccountByUserId(userId)`**. Imports `supabase`/`text` from BL-203B shared. Function bodies copied byte-for-byte. **`getAccountByUserId` duplication rationale (Option A from prompt)**: service-side `requireActiveAccount` still calls original copy в avito.service.ts (`requireActiveAccount` is injected via DI factory into 4 wrappers: import/publish/syncPrice/syncStats). Option B (export + re-import) rejected — would expose private helper для single new caller и expand public-module surface. Both copies pinned byte-for-byte equal via collapsed-whitespace comparison source-scan test. **MOD `avito.service.ts`** — removed `getAccountStatus` body (~13 LOC); removed `disconnectAccount` body (~12 LOC); added `import { getAccountStatus as getAccountStatusImpl, disconnectAccount as disconnectAccountImpl } from './avito/avito-account.service'`; replaced bodies с **2 thin wrappers** preserving public signatures. `requireActiveAccount` + `getAccountByUserId` + все OAuth/token/refresh code remain в service (private). **Barrel UNCHANGED** — 6 static re-exports; account functions NOT re-exported consistent с wrapper pattern. **Не трогаем:** account status behavior (5-key return shape `{connected, profileName, avitoUserId, feedToken, hasToken}` byte-for-byte); disconnect behavior (UPDATE `{is_active: false, access_token: null, refresh_token: null, token_expires_at: null}` byte-for-byte); token nulling; **hasToken = Boolean(text(account[access_token]))** never returns raw token; **return literal MUST NOT contain access_token/refresh_token** (token-leak prevention pinned negatively); controller behavior; OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; feed/import/publications/stats/messages behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; OAuth/token extraction (still in service); no while-I'm-here refactors. **Tests (1 NEW, 4 modified; +24 net):** NEW `avito-account.behavior.test.ts` (~250 LOC, **24 tests** across 5 sections: module shape (5) — exports getAccountStatus/disconnectAccount + supabase/text imports from shared + 6 banned identifiers `avitoFetch/requireActiveAccount/refreshAccessToken/fetchAvitoToken/getOAuthConnectUrl/handleOAuthCallback` (с code-only filter strip line/block comments) + getAccountByUserId private в new module + same helper still в service.ts + both bodies byte-for-byte identical via whitespace-collapsed equality check; service-side wrappers (3) — disconnectAccount DI shape + getAccountStatus DI shape + 3 negative pins на body fragments; getAccountStatus behaviour (6) — empty-state 5-key shape exact return literal + connected-state 5-key shape per-field + `hasToken: Boolean(text(account[access_token]))` + **return literal negative pin: must NOT emit access_token/refresh_token keys** + `connected: Boolean(account[is_active])` + 3 text(...) wraps `profile_name/avito_user_id/feed_token`; disconnectAccount behaviour (3) — UPDATE shape `{is_active: false, access_token: null, refresh_token: null, token_expires_at: null}` + `.eq('user_id', userId)` ownership pin + targets `avito_accounts` table + void return; shared/barrel/source-stability carry-overs (7) — supabase + text still в avito-shared.ts + barrel does NOT re-export getAccountStatus/disconnectAccount + does NOT reference `./avito-account.service` + BL-201..BL-206 surfaces still в их modules + 6 OAuth/token surfaces stay в service + no avito-token/oauth files yet + no token encryption + no Redis/Arq). MOD `avito-xml.behavior.test.ts` directory allowlist expanded к 10 files. MOD `avito-publications.behavior.test.ts` "no avito-* files yet" pin trimmed к "no avito-token/oauth yet". MOD `avito-messages.behavior.test.ts` §11 directory pin relaxed to allow avito-account.service.ts (bans only oauth/token now). MOD `avito.contract.test.ts` — sb.from threshold lowered с `>= 8` к `>= 7` (account body moved out); disconnectAccount source-scan test retargeted из SERVICE_SRC на avito-account.service.ts (читает через `fs.readFileSync(accountPath)`). UNCHANGED: `avito-controller.behavior.test.ts` (controller scan unaffected — controller untouched), `avito-feed.behavior.test.ts`, `avito-import.behavior.test.ts`, `avito-token.behavior.test.ts`, `avito-stats.behavior.test.ts`. Validation: backend **1325 → 1349/1349 (+24)**, gateway 31/31, frontend build clean 653ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 8/10 extraction blocks done.** `services/avito/` теперь holds 10 files. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-OAUTH-EXTRACT-1** — move `getOAuthConnectUrl` + `handleOAuthCallback` + private OAuth state helpers в `services/avito/avito-oauth.service.ts`; **security-sensitive** (touches OAuth state + Avito account upsert); owner approval required per BL-196 plan. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-206 | AVITO-MESSAGES-EXTRACT-1: **seventh Avito source extraction** — moves the entire incoming-message ingest path out of avito.service.ts. **No DI factory needed** — ingest is webhook-driven (does its own `avito_accounts.eq('avito_user_id', input.avitoUserId)` lookup); does NOT call `requireActiveAccount` or `avitoFetch`. The 3-line wrapper in service.ts is purely for back-compat + to keep contract-test `export async function` count ≥ 10. **NEW `backend/src/services/avito/avito-messages.service.ts`** (~125 LOC): exports `ingestIncomingMessage(input)` + `AvitoIncomingMessageInput` type (3 required + 8 optional) + private `findOrCreateClientForIncomingMessage(userId, input)` (single caller; stays private). Imports `supabase`/`toIsoOrNow` from BL-203B shared module + `clientsService` from `../clients.service`. Function bodies copied byte-for-byte. **MOD `avito.service.ts`** — removed `AvitoIncomingMessageInput` type (13 LOC); removed `findOrCreateClientForIncomingMessage` body (~28 LOC); removed `ingestIncomingMessage` body (~70 LOC); **removed `import * as clientsService from './clients.service'`** (no other callers); added `import { ingestIncomingMessage as ingestIncomingMessageImpl, type AvitoIncomingMessageInput } from './avito/avito-messages.service'`; replaced body с **3-line wrapper** preserving public path. **Barrel UNCHANGED** — 6 static re-exports; ingestIncomingMessage + AvitoIncomingMessageInput NOT re-exported consistent с wrapper pattern (public path is avitoService). **Не трогаем:** ingest behavior (body byte-for-byte); webhook controller behavior; required payload validation; webhook secret handling; userId derivation (always `account.user_id`); client/deal/message upsert semantics; messageId dedup/idempotency (`onConflict: 'external_message_id'`); synthetic email `avito-${customerId\|\|chatId}@rieltcrm.local` (BL-179 family); `unread_count: 1` overwrite quirk (Q7); sentAt normalization (single `toIsoOrNow(input.sentAt)` reused); Avito API request shape anywhere; OAuth/token code; token storage/encryption; refresh-token strategy; OAuth scopes; stats/import/publication/feed behavior; controller imports; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; account/OAuth/token extraction (still in service); no while-I'm-here refactors. Service's own `text`/`numberOrZero`/`toArray`/`toIsoOrNow`/`supabase` copies remain (still used by OAuth/account paths). **Tests (4 modified, 0 added/removed at file level; +10 net pins):** `avito-messages.behavior.test.ts` `SERVICE_SRC` constant retargeted на avito-messages.service.ts (so `extractFn(SERVICE_SRC, ...)` operates on new module); NEW `AVITO_SERVICE_SRC` constant added для negative pins; §1 type test flipped из "intentionally NOT exported" к "now exported from new module + negative pin on absence from service.ts"; §9 toIsoOrNow source pin retargeted к avito-shared.ts + new module import pin; §11 directory allowlist flipped из "must NOT contain messages" к "must contain avito-messages.service.ts; no avito-token/oauth/account yet"; §11 token-encryption + queue bans extended к check both files; **10 NEW BL-206 pins** в new §12: (1) exports ingestIncomingMessage + AvitoIncomingMessageInput type, (2) findOrCreateClient stays private, (3) imports supabase + toIsoOrNow from ./avito-shared, (4) imports clientsService from `../clients.service`, (5) service no longer defines ingest body — 4 negative pins (no findOrCreate, no account-lookup pattern by avitoUserId, no `onConflict: 'external_message_id'`, no `onConflict: 'avito_chat_id'`), (6) service no longer imports clientsService, (7) DI wrapper shape pinned with full regex `ingestIncomingMessageImpl(input)`, (8) barrel does NOT re-export ingestIncomingMessage/AvitoIncomingMessageInput/avito-messages.service path, (9) BL-201..BL-205 surfaces still в их modules, (10) OAuth/token/account surfaces stay в service. `avito-xml.behavior.test.ts` directory allowlist expanded к 9 files. `avito-publications.behavior.test.ts` "no avito-* files yet" pin trimmed к "no avito-token/oauth/account yet". `avito.contract.test.ts` ingestIncomingMessage userId pin retargeted с SERVICE_SRC на avito-messages.service.ts. UNCHANGED: `avito-controller.behavior.test.ts`, `avito-feed.behavior.test.ts`, `avito-import.behavior.test.ts`, `avito-token.behavior.test.ts`, `avito-stats.behavior.test.ts`. Validation: backend **1315 → 1325/1325 (+10)**, gateway 31/31, frontend build clean 617ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 7/10 extraction blocks done.** `services/avito/` теперь holds 9 files. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-ACCOUNT-EXTRACT-1** — move `getAccountStatus` + `disconnectAccount` + private `getAccountByUserId` в `services/avito/avito-account.service.ts`; standalone (no DI factory — both functions only use supabase + text from shared); owner approval required. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-205 | AVITO-STATS-EXTRACT-1: **sixth Avito source extraction** — applies BL-203B/BL-204 DI factory pattern к stats sync surface. **NEW `backend/src/services/avito/avito-stats.service.ts`** (~100 LOC): exports `syncPropertyStats(userId, propertyId, periodDays, deps)` + `StatsSummary` type (7 keys all `number`: periodDays/views/contacts/favorites/messages/calls/spend) + `StatsDeps` type alias `{ requireActiveAccount, avitoFetch }` mirroring BL-203B `ImportDeps`/BL-204 `PublicationsDeps`. Imports `supabase`/`text`/`numberOrZero`/`toArray` from BL-203B shared module. Function body copied byte-for-byte. **MOD `avito.service.ts`** — removed `StatsSummary` type (8 LOC); removed `syncPropertyStats` body (~65 LOC); added `import { syncPropertyStats as syncPropertyStatsImpl } from './avito/avito-stats.service'`; replaced body с **3-line DI wrapper** preserving public signature `syncPropertyStats(userId, propertyId, periodDays)` injecting `{ requireActiveAccount, avitoFetch }`. Public path `avitoService.syncPropertyStats(...)` unchanged. `requireActiveAccount` + `avitoFetch` + все OAuth/token/refresh code remain в service (private). **Barrel UNCHANGED** — 6 static re-exports (escapeXml + buildFeedXml + 4 mappers); syncPropertyStats NOT re-exported consistent с BL-203B/BL-204 DI wrapper pattern. **Не трогаем:** syncPropertyStats behavior (body byte-for-byte); Avito API request shape (`/stats/v1/accounts/${avito_user_id}/items` endpoint + POST body `{item_ids, period}` unchanged); Supabase read/write semantics; stats mapping (find-by-item_id || items[0] || {} 3-step fallback); stats aggregation (StatsSummary 7-key build via `numberOrZero(stat[key])` defensive wrapping); periodDays behavior; publication update shape (`{last_stats_sync_at: now, last_error: null}`); feed XML output; public feed route; controller behavior; OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; incoming-message ingest behavior; publish/sync/import behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; messages extraction (still in service); account extraction (getAccountStatus/disconnectAccount still in service); OAuth/token extraction (still in service); no while-I'm-here refactors. **Tests (3 modified, 0 added/removed; +11 net pins):** `avito-stats.behavior.test.ts` 16 source-scan tests retargeted из `AVITO_SERVICE_SRC` в NEW `AVITO_STATS_SRC` + **11 NEW BL-205 pins** в new section 7 (syncPropertyStats + StatsSummary + StatsDeps exports + StatsDeps type pinned with 5 banned OAuth identifiers `refreshAccessToken/fetchAvitoToken/getAccountByUserId/handleOAuthCallback/getOAuthConnectUrl` + shared imports for supabase/text/numberOrZero/toArray + service no longer defines body: 3 negative pins on endpoint string `/stats/v1/accounts/.../items` + StatsSummary type + onConflict literal + DI wrapper shape pinned with full regex `syncPropertyStatsImpl(userId, propertyId, periodDays, { requireActiveAccount, avitoFetch })` + barrel does NOT re-export syncPropertyStats + 9 service-side surfaces stay (ingestIncomingMessage/getAccountStatus/disconnectAccount/getOAuthConnectUrl/handleOAuthCallback/fetchAvitoToken/refreshAccessToken/avitoFetch/requireActiveAccount) + BL-201/202/203A/203B/204 surfaces still в их modules + no token encryption + no Redis/Arq). `AVITO_PUBLICATION_NOT_FOUND` count tightened from `>= 2` к `=== 2` (both throws теперь живут в same module). `avito-xml.behavior.test.ts` directory allowlist expanded к 8 files. `avito-publications.behavior.test.ts` "no avito-token/oauth/messages/stats files yet" pin trimmed к "no avito-token/oauth/messages files yet" (stats теперь intentionally present). UNCHANGED: `avito-controller.behavior.test.ts` (controller scan unaffected), `avito.contract.test.ts` (counts ≥10 exports still satisfied via wrapper), `avito-feed.behavior.test.ts`, `avito-import.behavior.test.ts`, `avito-token.behavior.test.ts`, `avito-messages.behavior.test.ts`. Validation: backend **1304 → 1315/1315 (+11)**, gateway 31/31, frontend build clean 612ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 6/10 extraction blocks done.** `services/avito/` теперь holds 8 files. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-MESSAGES-EXTRACT-1** — move `ingestIncomingMessage` (~75 LOC body) + private `findOrCreateClientForIncomingMessage` (~28 LOC) + `AvitoIncomingMessageInput` type в `services/avito/avito-messages.service.ts`; same DI pattern + re-use BL-203B shared helpers; owner approval required. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-204 | AVITO-PUBLICATIONS-EXTRACT-1: **fifth Avito source extraction** — applies BL-203B DI factory pattern к 3 publication-flow surfaces. **NEW `backend/src/services/avito/avito-publications.service.ts`** (~110 LOC): exports `publishProperty(userId, propertyId, apiBaseUrl, deps)` + `syncPropertyPrice(userId, propertyId, deps)` + `getPropertyPublication(userId, propertyId)` (no deps — standalone, no OAuth coupling); exports `PublicationsDeps` type alias `{ requireActiveAccount, avitoFetch }` mirroring BL-203B `ImportDeps`. Imports `upsertPublication` from BL-203B import.service + `supabase`/`text` from BL-203B shared. Function bodies copied byte-for-byte. **MOD `avito.service.ts`** — removed `import { upsertPublication }` (no longer used locally — publications module imports it directly); removed 3 function bodies (~83 LOC: publishProperty ~37 LOC, syncPropertyPrice ~30 LOC, getPropertyPublication ~10 LOC); added `import { publishProperty as publishPropertyImpl, syncPropertyPrice as syncPropertyPriceImpl, getPropertyPublication as getPropertyPublicationImpl } from './avito/avito-publications.service'`; replaced bodies с **3 thin wrappers**: publishProperty + syncPropertyPrice inject `{ requireActiveAccount, avitoFetch }`; getPropertyPublication passthrough. Public paths `avitoService.publishProperty/syncPropertyPrice/getPropertyPublication(...)` unchanged. `requireActiveAccount` + `avitoFetch` + все OAuth/token/refresh code remain in avito.service.ts (private). **Barrel UNCHANGED** — 6 static re-exports (escapeXml + buildFeedXml + 4 mappers); 3 publication functions NOT re-exported consistent with BL-203B importItems pattern (DI wrappers не fit static re-export shape). **Не трогаем:** publishProperty/syncPropertyPrice/getPropertyPublication behavior (bodies byte-for-byte); Avito API request shape (`/autoload/v1/accounts/${avito_user_id}/upload` + `/core/v1/items/${externalItemId}/update_price` endpoints unchanged); Supabase read/write semantics; publication upsert shape (7-field call preserved); mapper behavior; feed XML output; public feed route; controller behavior; OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; incoming-message ingest behavior; stats behavior (syncPropertyStats untouched); Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; OAuth/token extraction (still in service); stats/messages/account extraction (still in service); no while-I'm-here refactors. **Tests (1 NEW, 2 modified, 0 removed; +28 net):** NEW `avito-publications.behavior.test.ts` (~280 LOC, **28 tests** across 6 sections — module shape (3): exports + upsertPublication import + supabase/text imports + PublicationsDeps type pinned with 5 banned OAuth identifiers; service-side wrappers (4): publishProperty DI shape + syncPropertyPrice DI shape + getPropertyPublication passthrough + 3 negative pins on body fragments (`/api/avito/feed/.../feed_token.xml`, `update_price`, `getPropertyPublication SELECT`) — bodies must be GONE from avito.service.ts; publishProperty behaviour (5): `/autoload/v1/accounts/.../upload` endpoint preserved + feed URL template + `NOT_FOUND` throw + success/failed branches с `AVITO_UPLOAD_FAILED` fallback + 7-field upsertPublication call shape + return `{publicationId, syncStatus, feedUrl, lastError}`; syncPropertyPrice behaviour (5): `/core/v1/items/.../update_price` endpoint + lookup `id, external_item_id, properties(price)` joined select + **`AVITO_PUBLICATION_NOT_FOUND` thrown exactly twice** (missing row + null externalItemId) + post-call update `{last_price_sync_at, last_error: null, sync_status: 'published'}` + return `{success: true}`; getPropertyPublication behaviour (2): `.select('*').eq(user_id+property_id).maybeSingle()` chain + signature has NO deps parameter; barrel/source-stability carry-overs (9): barrel does NOT re-export the 3 functions + barrel does NOT reference `./avito-publications.service` + BL-201/202/203A/203B surfaces still in their modules + syncPropertyStats stays in service + ingestIncomingMessage/getAccountStatus/disconnectAccount/8 OAuth-token surfaces stay + no avito-token/oauth/messages/stats files yet + no token encryption + no Redis/Arq). MOD `avito-xml.behavior.test.ts` directory allowlist expanded к 7 files; "still owns" comment updated; MOD `avito-import.behavior.test.ts` flipped BL-203B "service re-imports upsertPublication" pin к BL-204 "publications module imports upsertPublication directly; service no longer imports it". UNCHANGED: `avito-controller.behavior.test.ts` (controller scan unaffected), `avito.contract.test.ts` (counts ≥10 exports still satisfied via wrappers), `avito-feed.behavior.test.ts`, `avito-token.behavior.test.ts`, `avito-messages.behavior.test.ts`, `avito-stats.behavior.test.ts`. Validation: backend **1276 → 1304/1304 (+28)**, gateway 31/31, frontend build clean 666ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 5/10 extraction blocks done.** `services/avito/` теперь holds 7 files. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-STATS-EXTRACT-1** — move `syncPropertyStats` (~65 LOC) + private `StatsSummary` type в `services/avito/avito-stats.service.ts`; same DI pattern; re-use BL-203B shared helpers; owner approval required. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-203B | AVITO-IMPORT-SERVICE-EXTRACT-1: **fourth Avito source extraction** — completes import path split from BL-203A. **Moved importItems body + upsertPublication + private replacePropertyPhotos.** Introduces `services/avito/avito-shared.ts` (threshold reached at 3 extracted modules sharing helpers) and **DI factory pattern** для `importItems` so OAuth-coupled helpers (`requireActiveAccount`+`avitoFetch`) stay private in avito.service.ts. **NEW `backend/src/services/avito/avito-shared.ts`** (~30 LOC): exports 5 helpers byte-for-byte from avito.service.ts (`supabase()`, `text()`, `numberOrZero()`, `toIsoOrNow()`, `toArray()`). **NEW `backend/src/services/avito/avito-import.service.ts`** (~140 LOC): exports `importItems(userId, deps)` + `upsertPublication(input)` + private `replacePropertyPhotos` (single caller stays in same module); exports `ImportDeps` type alias `{ requireActiveAccount, avitoFetch }`. **DI rationale:** avitoFetch depends на refreshAccessToken (OAuth chain) → cannot inline без moving OAuth code (out of scope); exporting OAuth-adjacent privates would expand public surface (risky); DI factory keeps service-side wrapper public signature unchanged. **MOD `avito-feed.service.ts`** — заменил inlined `supabase()` + `text()` на imports из `./avito-shared` (BL-202 dedup). **MOD `avito-import.mapper.ts`** — заменил inlined `text()`/`numberOrZero()`/`toArray()` на imports из shared (BL-203A dedup). **MOD `avito.service.ts`** — removed `import { normalizeAvitoItem }` (BL-203A; importItems body moved out); removed `upsertPublication` body (~32 LOC) + `replacePropertyPhotos` body (~15 LOC) + `importItems` body (~70 LOC); added `import { importItems as importItemsImpl, upsertPublication } from './avito/avito-import.service'` (upsertPublication re-imported because `publishProperty` still calls it); replaced importItems с **3-line wrapper** `export async function importItems(userId: string) { return importItemsImpl(userId, { requireActiveAccount, avitoFetch }) }` сохраняя public path `avitoService.importItems(userId)`. `requireActiveAccount` + `avitoFetch` + `getAccountByUserId` + все OAuth/token/refresh code остаются в service (private). Service's own `supabase()`/`text()`/`numberOrZero()`/`toIsoOrNow()`/`toArray()` copies remain (~14 other callers; out of scope to refactor — would be while-I-am-here sweep). **Barrel `services/avito/index.ts` UNCHANGED** — 6 static re-exports (escapeXml + buildFeedXml + 4 mappers); importItems NOT re-exported because DI wrapper pattern не fits static re-export shape (avito.service.ts is the public path). **Не трогаем:** importItems behavior (body byte-for-byte preserved, only relocated + DI-wrapped); Avito API request shape; Supabase write semantics; publication upsert shape (8-field payload + onConflict 'property_id,account_id' + .single()); photo replacement behavior (delete-then-insert + sort_order: index); mapper behavior; feed XML output; public feed route; controller behavior; OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; incoming-message ingest behavior; publish/sync/stats behavior (publishProperty/syncPropertyPrice/syncPropertyStats untouched — still use requireActiveAccount + avitoFetch locally, теперь import upsertPublication back from new module — same input shape); Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; OAuth/token extraction (still in service); stats/messages extraction (still in service); no while-I'm-here refactors. **Tests (3 modified, 0 added/removed at file level; +5 net pins):** `avito-import.behavior.test.ts` 3 BL-203A pins replaced/expanded **8 NEW BL-203B pins** (importItems body now in avito-import.service.ts + service-side absence: upsertPublication/replacePropertyPhotos no longer in service + ImportDeps type pinned with 5 banned OAuth identifiers `refreshAccessToken/fetchAvitoToken/getAccountByUserId/handleOAuthCallback/getOAuthConnectUrl` + DI wrapper shape pinned: `importItemsImpl + { requireActiveAccount, avitoFetch }` + upsertPublication exported from new file + replacePropertyPhotos NOT exported (single-caller stays private) + avitoFetch + requireActiveAccount still in service); `avito-xml.behavior.test.ts` directory allowlist expanded к `{avito-xml.utils.ts, avito-feed.service.ts, avito-import.mapper.ts, avito-import.service.ts, avito-shared.ts, index.ts}` + "still owns the larger surfaces" list updated к 14 functions (включая explicit `requireActiveAccount` pin); `avito.contract.test.ts` 2 tests retargeted из `SERVICE_SRC` на `avito-import.service.ts` (propertyPayload `user_id: userId` pin + upsertPublication `user_id: input.userId` pin). UNCHANGED: `avito-feed.behavior.test.ts` (barrel pins still valid — barrel unchanged), `avito-token.behavior.test.ts` + `avito-messages.behavior.test.ts` (regex bans don't trip on shared/import.service). Validation: backend **1271 → 1276/1276 (+5)**, gateway 31/31, frontend build clean 617ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 4/10 extraction blocks done.** `services/avito/` теперь holds 6 files. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-PUBLICATIONS-EXTRACT-1** — move `publishProperty` + `syncPropertyPrice` + `getPropertyPublication` в `services/avito/avito-publications.service.ts`; uses same DI pattern for OAuth-coupled deps; can re-use BL-203B's `upsertPublication` export directly; owner approval required. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-203A | AVITO-IMPORT-MAPPER-EXTRACT-1: **third Avito source extraction — pure mapper helpers only**. Explicitly scoped to leaf-pure functions; importItems body / Supabase writes / Avito API calls / upsertPublication / replacePropertyPhotos / avitoFetch all stay в avito.service.ts (BL-203B will move them). Splits broader AVITO-IMPORT-EXTRACT-1 в две safer halves. **NEW `backend/src/services/avito/avito-import.mapper.ts`** (~90 LOC): 3 inlined private helpers (`text()` 2 LOC + `numberOrZero()` 3 LOC + `toArray()` 5 LOC; documented в leading comment — shared module deferred to BL-203B) + 4 exported mappers byte-for-byte from original — **propertyTypeFromAvito** (concatenated lowercase scan; keyword priority `дом\|house` → `зем\|land` → `офис\|коммер\|commercial` → default `apartment`; case-insensitive); **listingCategoryFromAvito** (lowercase scan; `аренд\|rent` wins over `коммер` → default `residential`); **collectImageUrls** (3 URL variants from `images` (`url`, `640x480`, `1280x960`) + 2 from `photos` (`url`, `full_url`); falsy filter + `Array.from(new Set(...))` dedup); **normalizeAvitoItem** (14-key result with fallback chains: externalItemId `id→item_id→ad_id`; address `address→title→location.address→'Объект с Авито'`; description `description→title→'Импортировано с Авито'`; area `area_total→area`; bedrooms `rooms→bedrooms`; url `url→link`; **bathrooms hardcoded null** + **status hardcoded 'active'**; `raw: item` preservation). **MOD `avito.service.ts`** — removed 4 mapper bodies (~68 LOC); added `import { normalizeAvitoItem } from './avito/avito-import.mapper'` (only direct caller `importItems` at line 438 needs it); left 1 pointer comment в original location. `text()`/`numberOrZero()`/`toArray()` remain в service (still used by ~14 other functions). **importItems body unchanged** — still calls `const normalized = normalizeAvitoItem(item)`. **MOD `services/avito/index.ts`** — barrel grew from 2 exports to 6 (added 4 mapper helpers from `./avito-import.mapper`); 16 banned identifiers + 6 banned `./avito-*` paths (теперь `./avito-import.service` + `./avito-import.repo` вместо `./avito-import`) pinned. **Не трогаем:** importItems body; Avito API external calls (avitoFetch untouched); Supabase writes; upsertPublication; replacePropertyPhotos; feed XML output; public feed route; controller behavior; OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; incoming-message ingest behavior; publish/sync/stats behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; import service/repo extraction (negative-pinned); no while-I'm-here refactors. **Tests (3 modified, 0 added/removed at file level; +7 net pins):** `avito-import.behavior.test.ts` section 5 source-scan retargeted из `AVITO_SERVICE_SRC` в NEW `AVITO_IMPORT_MAPPER_SRC` + **7 NEW BL-203A pins** в section 6 (mapper exports all 4 helpers + service no longer locally defines them + service imports normalizeAvitoItem (direct OR barrel) + importItems still calls normalizeAvitoItem(item) + barrel re-exports 6 surfaces across 3 source modules with 16 banned identifiers + importItems still in service + upsertPublication/replacePropertyPhotos/avitoFetch still in service); `avito-xml.behavior.test.ts` directory allowlist expanded к `{avito-xml.utils.ts, avito-feed.service.ts, avito-import.mapper.ts, index.ts}` + barrel pin requires 6 re-exports from 3 source modules + ban list scoped `./avito-import` → `./avito-import.service` + `./avito-import.repo`; `avito-feed.behavior.test.ts` BL-202 barrel ban list updated identically. UNCHANGED: `avito.contract.test.ts` (mapper-related tests already obsoleted by BL-197 at section level), `avito-token.behavior.test.ts`, `avito-messages.behavior.test.ts` (regex bans don't trip on `avito-import.mapper.ts`). Validation: backend **1264 → 1271/1271 (+7)**, gateway 31/31, frontend build clean 654ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 3/9 (теперь ~3/10 с BL-203 split) extraction blocks done.** Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-IMPORT-SERVICE-EXTRACT-1 / BL-203B** — extract importItems (export async, ~70 LOC) + supporting `upsertPublication` + `replacePropertyPhotos` в `services/avito/avito-import.service.ts`; **first block where introducing `services/avito/avito-shared.ts` для `supabase()`/`text()`/`numberOrZero()`/`toArray()` становится правильным выбором** (import service + feed service + import mapper would all share those 14 LOC of utilities); owner approval required. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-202 | AVITO-FEED-EXTRACT-1: **second Avito source extraction** — moved feed XML generation. **NEW `backend/src/services/avito/avito-feed.service.ts`** (~108 LOC): `export async function buildFeedXml(feedToken)` (body byte-for-byte from original) + private `async function getAccountByFeedToken(feedToken)` (single caller — moved alongside) + 2 inlined private helpers (`supabase()` 5 LOC + `text()` 2 LOC; inlining justified — BL-202 is only the second extraction, dedicated `services/avito/avito-shared.ts` becomes worthwhile from BL-203 (import extraction) onward when 3+ files would share helpers; documented in file's leading comment). Feed module imports `{ escapeXml }` from `./avito-xml.utils` (BL-201 carry). **MOD `backend/src/services/avito.service.ts`** — removed `import { escapeXml } from './avito/avito-xml.utils'` (no longer used locally); removed inline `function getAccountByFeedToken()` body; removed inline `export async function buildFeedXml()` body (~73 LOC); added top-of-file `export { buildFeedXml } from './avito/avito-feed.service'` so `avito.controller.ts:185` `avitoService.buildFeedXml(...)` keeps resolving via the same public-module path; left 2 single-line pointer comments at the original locations for diff readability. **MOD `backend/src/services/avito/index.ts`** — added `export { buildFeedXml } from './avito-feed.service'`; barrel now exports {escapeXml, buildFeedXml} only (16 banned identifiers + 6 banned `./avito-*` paths pinned). 7 `${escapeXml(...)}` interpolations inside buildFeedXml body unchanged → XML wire format byte-for-byte preserved. **Не трогаем:** feed XML output (byte-for-byte); public feed route behavior; feed 404 text/plain quirk (controller mapping unchanged); controller behavior (zero edits); OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; import behavior; stats behavior; incoming-message ingest behavior; publish/sync behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; import/stats/messages/OAuth/token extraction (barrel + directory allowlist negative-pinned); no while-I'm-here refactors. **Tests (3 modified, 0 added/removed at file level; +8 net pins):** `avito-feed.behavior.test.ts` section 4 source-scan retargeted from `AVITO_SERVICE_SRC` на NEW `AVITO_FEED_SRC` + **7 NEW BL-202 positive pins** в section 5 (feed module exports buildFeedXml + feed imports escapeXml from utils + getAccountByFeedToken lives in feed module with feed_token + is_active=true pins AND is NOT exported + service re-exports buildFeedXml via `export { buildFeedXml } from ...` + service no longer locally defines buildFeedXml + service no longer locally defines getAccountByFeedToken + barrel re-exports BOTH BL-201/BL-202 surfaces with 16 banned identifiers + getAccountByFeedToken not in barrel); `avito-xml.behavior.test.ts` barrel pin updated to require both escapeXml + buildFeedXml re-exports + allowlist expanded to `{avito-xml.utils.ts, avito-feed.service.ts, index.ts}` + "service imports escapeXml" pin replaced with "feed module imports + service no longer calls escapeXml directly" + "still owns the larger surfaces" list reduced from 14 to 13 functions (buildFeedXml removed); `avito.contract.test.ts` 3 buildFeedXml/getAccountByFeedToken source-scan tests retargeted на `fs.readFileSync(feedPath)`. `avito-token.behavior.test.ts` + `avito-messages.behavior.test.ts` UNCHANGED — their directory-allowlist pins уже use regex bans на `oauth\|token\|refresh` и `message\|ingest\|chat\|conversation`; avito-feed.service.ts is allowed. Validation: backend **1256 → 1264/1264 (+8)**, gateway 31/31, frontend build clean 681ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 2/9 extraction blocks done.** Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-IMPORT-EXTRACT-1** — move `importItems` + 4 mapper helpers (`propertyTypeFromAvito`/`listingCategoryFromAvito`/`collectImageUrls`/`normalizeAvitoItem`) в `services/avito/avito-import.service.ts`; first block where introducing `services/avito/avito-shared.ts` для `supabase()`/`text()`/`numberOrZero()` становится правильным выбором (3+ extracted files would share them); owner approval required. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-201 | AVITO-XML-EXTRACT-1: **first real Avito source extraction** after tests-only safety net (BL-197/199/200). **Minimal-by-design** — only the pure `escapeXml` helper (8 LOC) moves out of `avito.service.ts`. **NEW `backend/src/services/avito/avito-xml.utils.ts`** (8 LOC: `export function escapeXml(value: string)` byte-for-byte 5-replace chain `& → &amp;` → `< → &lt;` → `> → &gt;` → `" → &quot;` → `' → &apos;`; non-idempotent quirk Q1 preserved). **NEW `backend/src/services/avito/index.ts`** (1 LOC barrel: `export { escapeXml } from './avito-xml.utils'` — only the BL-201 surface; barrel banned from re-exporting feed/import/stats/messages/OAuth/token by negative source-scan pins listing 14 banned identifiers + 6 banned `./avito-*` import paths). **MOD `backend/src/services/avito.service.ts`** — added `import { escapeXml } from './avito/avito-xml.utils'` (4-th top-level import); removed local `function escapeXml(value: string)` body (lines 317-324); left 1-line pointer comment `// escapeXml moved to ./avito/avito-xml.utils (AVITO-XML-EXTRACT-1 / BL-201).` for diff readability; 7 caller interpolations inside `buildFeedXml` (Id/Address/Description/Price/Square/Rooms/Image url) NOT modified — `${escapeXml(...)}` syntax preserved, now resolves via import. **Не трогаем:** feed XML output (buildFeedXml body byte-for-byte unchanged); buildFeedXml behavior; OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; controller behavior; message ingest behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; feed/import/stats/messages/OAuth/token extraction (barrel + directory allowlist negative-pinned); no while-I'm-here refactors. **Tests (5 modified):** `avito-xml.behavior.test.ts` mirror lock retargeted на `AVITO_XML_UTILS_SRC` + **4 NEW BL-201 source-scan pins** (escapeXml exported from utils + barrel re-exports only escapeXml + 14 banned identifiers + service no longer defines local escapeXml + service imports from new module (direct OR barrel) + service still owns 14 enumerated larger functions: buildFeedXml/getOAuthConnectUrl/handleOAuthCallback/fetchAvitoToken/refreshAccessToken/avitoFetch/ingestIncomingMessage/syncPropertyStats/importItems/getAccountStatus/disconnectAccount/publishProperty/syncPropertyPrice/getPropertyPublication); old "services/avito/ does NOT exist" pin **replaced** with allowlist `{avito-xml.utils.ts, index.ts}` + relaxed analogues in `avito-token.behavior` (negative regex ban `oauth\|token\|refresh` on dir entries) + `avito-messages.behavior` (negative regex ban `message\|ingest\|chat\|conversation`); `avito.contract.test.ts` escapeXml helper test retargeted на чтение `services/avito/avito-xml.utils.ts` через `fs.readFileSync`. `avito-feed.behavior.test.ts` UNCHANGED — existing pins target `${escapeXml(...)}` interpolations inside service body, which still match (definition moved, call sites unchanged). Validation: backend **1251 → 1256/1256 (+5)** net, gateway 31/31, frontend build clean 642ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. **Avito split progress: 1/9 extraction blocks done.** Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-FEED-EXTRACT-1** — move `buildFeedXml` (~85 LOC) и small `text` helper в `services/avito/avito-feed.service.ts`; owner approval required (first block touching live feed output); 21-test avito-feed.behavior safety net protects byte-for-byte XML output. | refactor (extraction) | P1 | ✔️ done (2026-06-06) |
| BL-200 | AVITO-INGEST-TEST-GAPS-1: Avito incoming-message ingest tests-first safety block per BL-196 plan — **last queued tests-only Avito block**, Avito tests-only safety net is now COMPLETE. **0 source runtime changes.** Single cohesive **NEW `backend/test/avito-messages.behavior.test.ts`** (~720 LOC, 11 sections, **+74 tests**) — one file beats split because every section shares the same source-scan targets (`avito.service.ts` + `avito.controller.ts` + `avito.routes.ts`) and the same private-helper extraction (`findOrCreateClientForIncomingMessage`). **§1 Input type (3):** `AvitoIncomingMessageInput` module-scoped (NOT exported — pinned as documented carry-over) + 3 required (`avitoUserId`/`chatId`/`messageId: string`) + 8 optional (`propertyExternalId|propertyId|customerId|customerName|customerPhone|customerEmail|text|sentAt`). **§2 Controller → service mapping (8):** routes via `avitoService.ingestIncomingMessage()`; required-field parse order `avitoUserId → chatId → messageId`; 8 optional fields through `asText(req.body?.X) || null`; 201-wrap shape direct; mirror `asText` (trim/empty) + source-pin body; mirror `avitoWebhookAuthorized` (`x-avito-secret` header equals `AVITO_WEBHOOK_SECRET` env, fail-closed когда env unset); webhook route registered BEFORE `router.use(authMiddleware)` — public. **§3 Account lookup (6):** `.from('avito_accounts').select('*').eq('avito_user_id', input.avitoUserId).eq('is_active', true).maybeSingle()`; inactive accounts cannot ingest (pinned); throw `AVITO_ACCOUNT_NOT_CONFIGURED` when miss; raw Supabase accountError bubbles; controller cross-pin `AVITO_ACCOUNT_NOT_CONFIGURED → 404 'Avito account not found'` (unique 404, not 409 — carry-over from BL-196 Q4/Q6). **§4 Property/publication fallback (7):** `propertyId = input.propertyId ?? null` init; `publicationId: string \| null = null` init; gate `if (!propertyId && input.propertyExternalId)` — branch не fires при direct propertyId; lookup hits `avito_publications`; scoped by `(account_id, external_item_id)` — never global (tenant isolation guard); narrow `.select('id, property_id')`; `?? null` mirroring; mirror confirms 3 paths. **§5 findOrCreateClientForIncomingMessage (6):** private async (NOT exported); signature `(userId: string, input: AvitoIncomingMessageInput)`; gated `if (input.customerPhone)` short-circuit; lookup `(user_id, phone)` — tenant-scoped (cross-tenant phone merge guard); match returns existing row as-is; no-match → `clientsService.createClient(userId, {...})`; mirror exercises short-circuit + 3 fallback paths. **§6 Client create defaults byte-for-byte (7):** fullName `'Клиент с Авито'`; phone `'+7 (000) 000-00-00'`; **synthetic email `avito-${input.customerId \|\| input.chatId}@rieltcrm.local`** (BL-179 formatEmail family — frontend filters this); status `'Warm'`; budget `null` (explicit); notes Russian template `'Источник: Авито\nДиалог: ${chatId}\n${text ? 'Сообщение: ${text}' : ''}'.trim()`; helper return shape `{ id, full_name: client.fullName }` bridges to caller's `client.id`. **§7 Conversation upsert (7):** `.from('avito_conversations').upsert({...13 fields...}, { onConflict: 'avito_chat_id' }).select('*').single()`; 13 fields enumerated (`user_id`/`account_id`/`publication_id`/`property_id`/`client_id`/`avito_chat_id`/`avito_user_id`/`customer_name`/`customer_phone`/`customer_email`/`last_message_text`/`last_message_at`/`unread_count`); **CRITICAL security pin**: `user_id: account.user_id` (server-resolved), NOT `input.*` (negative pin uses `(?<![a-z_])user_id: input` to exclude legitimate `avito_user_id: input.customerId`); `avito_user_id` stores CUSTOMER id (`input.customerId ?? null`), distinct from account owner; `last_message_at: sentAt` + **`unread_count: 1` hard-set on every upsert** (NOT increment — pinned documented quirk: silently overwrites higher prior count, intentional today since no consumer treats it as a true counter); `AVITO_CONVERSATION_UPSERT_FAILED` throw. **§8 Message upsert / idempotency contract (9):** `.from('avito_messages').upsert({...7 fields...}, { onConflict: 'external_message_id' })`; **CRITICAL: `onConflict: 'external_message_id'`** — prevents duplicate-message storms на webhook retries; 7 fields enumerated (`user_id`/`conversation_id`/`external_message_id`/`direction`/`body`/`sent_at`/`raw_payload`); `direction: 'incoming'` hard-pinned (этот entry point ONLY обрабатывает inbound); `user_id: account.user_id`, `conversation_id: conversation.id`, no `input.user_id` (security invariant); `external_message_id: input.messageId` (1:1, no transform); `body: input.text ?? null` (NOT `\|\|` — preserves explicit empty string); `raw_payload: input` (full input verbatim for debug + replay); messageError bubbles; mirror duplicate-webhook collapses to single Map row. **§9 sentAt normalisation (3):** `sentAt = toIsoOrNow(input.sentAt)` shared helper reuse; reused for BOTH `last_message_at` AND `sent_at` (same instant — never re-compute mid-flight); toIsoOrNow contract null/invalid → now, valid ISO → echoed. **§10 Return shape (2):** `{ conversationId, clientId, propertyId }` exact 3 keys (no debug/raw_payload/account.user_id leakage back through webhook response). **§11 Source-stability carry-overs (7):** `services/avito/` directory still does NOT exist (extraction owner-gated); no token-encryption helpers (6 banned names: `createCipheriv`/`createDecipheriv`/`scryptSync`/`pbkdf2`/`@aws-crypto`/`tweetnacl`/`libsodium`); no queue/worker imports (8 banned libs: `bullmq`/`bull`/`ioredis`/`redis`/`arq`/`kafkajs`/`amqplib`/`@nestjs/bull`); no new Prisma migration touches ingest tables; **BL-197 carry**: `avitoWebhookAuthorized()` runs strictly BEFORE first `req.body?.` access + 500 text `'Failed to ingest Avito message'` byte-for-byte; **BL-199 token-isolation carry**: ingestIncomingMessage body has ZERO references to `refreshAccessToken`/`avitoFetch`/`fetchAvitoToken`/`AVITO_OAUTH_URL` — ingest fully webhook-driven, never couples to OAuth lifecycle; ingest body uses no `setTimeout`/`setInterval`/`setImmediate`/`process.nextTick` (synchronous response contract). **Не трогаем:** 0 src/ файлы изменены; avito.service.ts split (deferred per BL-196 plan); OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; feed XML output; message ingest runtime; controller behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (BL-198 queue plan still planning-only); property thumbnails. Validation: backend **1177 → 1251/1251 (+74)**, gateway 31/31, frontend build clean 654ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Avito coverage now **282 tests total** across 8 files (25+16+21+31+31+27+57+74). **Avito tests-only safety net COMPLETE.** Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** **AVITO-XML-EXTRACT-1** — first extraction block (owner approval required before any src/ change). | tests-only | P1 | ✔️ done (2026-06-06) |
| BL-199 | AVITO-TOKEN-TEST-GAPS-1: Avito OAuth/token/refresh tests-first safety block per BL-196 plan. **0 source runtime changes.** Single cohesive test file **NEW `backend/test/avito-token.behavior.test.ts`** (~600 LOC, 9 sections, **+57 tests**) — single file beats two-file split because every section shares the same `AVITO_SERVICE_SRC` target and mirror helpers (per prompt "Choose the cleaner option"). **§1 Endpoint constants** (2 tests): `AVITO_API`/`AVITO_OAUTH_URL` literals. **§2 Env accessors** (8): mirror `getClientId`/`getClientSecret`/`getOAuthRedirectUri` byte-for-byte (set→value; empty/unset→throw `AVITO_CLIENT_ID_NOT_CONFIGURED`/`AVITO_CLIENT_SECRET_NOT_CONFIGURED`; PUBLIC_API_BASE_URL fallback `http://127.0.0.1:5001`; trailing-slash strip). **§3 fetchAvitoToken** (5): POST `${AVITO_API}/token` + `Content-Type: application/x-www-form-urlencoded` (NOT JSON pinned) + `body: new URLSearchParams(params)` + error fallback chain `error_description → error → "Avito token error <status>"` + response field map with **86400 (24h) default**. **§4 refreshAccessToken** (6): `AVITO_REFRESH_TOKEN_MISSING` short-circuit + 4-key fetchAvitoToken call shape `{ grant_type: 'refresh_token', client_id, client_secret, refresh_token }` + expiresAt = ISO(now + expiresIn*1000) + **UPDATE shape `{ access_token, refresh_token: tokens.refreshToken || refreshToken, token_expires_at }`** (the **`new || old` trick preserves rotation when Avito returns empty refresh_token**) + .eq(id) single-row + **in-place mutation of 3 account fields** so subsequent retry sees fresh tokens. **§5 avitoFetch retry-once** (8): signature `_retry = true` default + `AVITO_TOKEN_MISSING` short-circuit + URL/Bearer/JSON headers + caller spread `...(init?.headers ?? {})` + 401 → refreshAccessToken → recurse with `_retry = false` + **negative pin: `_retry` referenced in EXACTLY 2 places** (declaration + 401 guard — drift surfaces if rewired to attempt-counting) + error fallback `payload.message || payload.error || "Avito API <status>"` + parse `response.json().catch(() => ({}))` + return payload directly + pure-decision mirror `shouldRefresh(status, retry)` 5 corners. **§6 getOAuthConnectUrl** (7): `crypto.randomBytes(24).toString("hex")` (192 bits) + INSERT `{ state, user_id }` BEFORE returning URL + opportunistic state cleanup `created_at < now - 15 * 60 * 1000` (15-min TTL pinned) + 5 URLSearchParams keys (`response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`) + **scope literal verbatim `autoload:read autoload:write items:info messenger:read messenger:write stats:read user:read`** (owner forbade scope changes) + return shape + **negative pin: NO `access_token`/`refresh_token`/`client_secret` reference in body**. **§7 handleOAuthCallback** (7): `AVITO_INVALID_STATE` throw on miss + `.eq("state", state).maybeSingle()` + **DELETE state row AFTER lookup** (one-time use) + **positional sequence test** walking 6 markers in source order (lookup → AVITO_INVALID_STATE check → delete → fetchAvitoToken(authorization_code) → /core/v1/accounts/self profile → upsert) + 4-key authorization_code call + Bearer profile fetch + **7-field upsert `{ user_id, avito_user_id, profile_name, access_token, refresh_token, token_expires_at, is_active }`** + `onConflict: 'user_id'` + **return shape `{ userId, avitoUserId, profileName }` ONLY** (negative pin: never carries tokens). **§8 Token-leak prevention** (4): scan all `throw new Error()` for `${access_token|refresh_token|client_secret}` interpolation + all `logger.*` calls + all `res.redirect` URLs (browser-history leak guard) + handleOAuthCallback return block scanned for token absence. **§9 Security deferrals** (5): **AVITO-TOKEN-ENCRYPT-AT-REST-1 stays planning-only** (negative pin on 8 helper names: encrypt/decryptAccessToken/RefreshToken/Token + tokenCipher + AVITO_TOKEN_ENCRYPT) + exactly 1 crypto import preserved (`from 'crypto'`, Node std lib — no crypto-js/argon2/webcrypto) + **no Redis/Arq/queue import** + **no Prisma migration adds token-encryption columns** (scans all migrations for 7 banned column names: access_token_encrypted/refresh_token_encrypted/access_token_cipher/refresh_token_cipher/token_cipher/token_kms_id/token_dek_id) + `services/avito/` still absent + avito.service.ts still owns 5 core OAuth/token exports (getOAuthConnectUrl, handleOAuthCallback, fetchAvitoToken, refreshAccessToken, avitoFetch). **Не трогаем:** 0 src/ файлы изменены; avito.service.ts split (deferred per BL-196 plan); OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); refresh-token strategy; OAuth scopes; controller behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails. Validation: backend **1120 → 1177/1177 (+57)**, gateway 31/31, frontend build clean 648ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Avito coverage now **208 tests total** (25+16+21+31+31+27+57). Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** AVITO-INGEST-TEST-GAPS-1 (last queued tests-only Avito block per BL-196 plan) → AVITO-XML-EXTRACT-1 (first extraction — owner approval required). | tests-only | P1 | ✔️ done (2026-06-06) |
| BL-197 | AVITO-TEST-GAPS-1: Avito tests-first safety block (backend refactor 9/10) per BL-196 plan. **0 source runtime changes.** 5 новых test файлов, **+126 tests** (994 → 1120) covering lower-risk Avito areas before any split lands. **`test/avito-xml.behavior.test.ts`** (16 tests): mirror `escapeXml` byte-for-byte (5-entity coverage + mixed content + edge cases + **idempotency-NOT-pinned** as documented quirk) + 4 source-stability negative pins (avito.service.ts not yet split; no `services/avito/` dir; no token encryption code; no Redis/Arq queue client). **`test/avito-feed.behavior.test.ts`** (21 tests): per-Ad render mirror byte-for-byte covering 11 cases (min children, commercial → "Коммерческая недвижимость" Category, Id externalItemId vs property.id fallback, empty Address/Description as empty elements, zero price → `<Price>0</Price>`, area+bedrooms → Square+Rooms, photos → `<Images>` wrapper, null URLs skipped, amp/quote escapeXml round-trip, missing property → empty Ad); 7 source-scan pins (XML declaration literal, root `<Ads formatVersion="3" target="Avito.ru">`, 9 child element names, Category map ternary, sync_status whitelist `["feed_ready","published","imported"]` BL-188 carry-over, ordering `updated_at desc` + `sort_order asc`, NOT_FOUND throw, **every dynamic interpolation through escapeXml** — 7 fields). **`test/avito-controller.behavior.test.ts`** (31 tests): **getAccount defensive empty-state** 5-key shape `{ connected: false, profileName: null, avitoUserId: null, feedToken: null, hasToken: false }` HTTP 200 + never emits 4xx/5xx (BL-196 Q4 pinned); **oauthCallback redirect URL fragments** — `avitoConnected=1` success + `avitoError=bad_request|invalid_state|server_error` + `[avito oauth callback] handler failed` logger.error prefix; **feedXml mixed content-type quirk** — 200 `application/xml; charset=utf-8` + 404 `text/plain "Feed not found"` (BL-196 Q5 pinned; negative pin no JSON); **per-handler 500 message texts byte-for-byte** (BL-196 Q6) — 8 distinct strings; **semantic error → status code mappings** — 8 distinct branches incl. **ingestIncomingMessage AVITO_ACCOUNT_NOT_CONFIGURED → 404** (uniquely 404 not 409 — discrepancy pinned); ingestIncomingMessage 401/400/201 envelopes; getStats query-param narrowing `days = rawDays === 30 ? 30 : 7`; disconnect success; **negative pin: avito.controller does NOT adopt BL-191 respondError** (per BL-196 Q1). **`test/avito-import.behavior.test.ts`** (31 tests): mirror 4 mapper functions (`propertyTypeFromAvito`, `listingCategoryFromAvito`, `collectImageUrls`, `normalizeAvitoItem`) + decision tables; propertyTypeFromAvito (дом/house → "house", зем/land → "land", офис/коммер/commercial → "commercial", default "apartment", case-insensitive, **decision priority дом > зем > коммер** pinned); listingCategoryFromAvito (аренд/rent → "rent", коммер → "commercial", default "residential", аренд wins over коммер); collectImageUrls (3 URL variants from images + 2 from photos + Set dedup + falsy dropped); normalizeAvitoItem fallback chains (externalItemId id → item_id → ad_id; address address → title → location.address → "Объект с Авито"; description description → title → "Импортировано с Авито"; area_total → area; rooms → bedrooms; **bathrooms always null pinned; status hardcoded "active" pinned**); source-scan pins on keyword lists + default string literals + collectImageUrls Avito JSON keys + dedup via `new Set`. **`test/avito-stats.behavior.test.ts`** (27 tests): mirror 4 pure helpers (text/numberOrZero/toIsoOrNow/toArray) with edge cases (incl. **toArray preserves nested arrays** because `typeof [] === "object"` — documented JS quirk pinned); source-scan pins on Avito API endpoint URL template `/stats/v1/accounts/${account.avito_user_id}/items`, POST body `{ item_ids: [externalItemId], period: periodDays }`, response sources merged from `result/items/data.items` via toArray, 3-step stat selection `find || items[0] || {}`, StatsSummary type literal 7 keys + summary const literal 7 keys, upsert table `avito_item_stats_daily` + onConflict `publication_id,stat_date` + raw_payload, post-stats publication update (`last_stats_sync_at: now, last_error: null`), **AVITO_PUBLICATION_NOT_FOUND thrown twice** (missing row + null external_item_id), stat_date `new Date().toISOString().slice(0, 10)` YYYY-MM-DD, ownership scoping. **Documented quirks pinned as carry-overs** (NOT bugs): escapeXml not idempotent; feedXml 404 text/plain; getAccount never errors; ingest 404 vs 409 discrepancy; toArray preserves nested arrays; avito.controller does NOT adopt respondError. **Не трогаем:** 0 src/ файлы изменены; avito.service.ts split (deferred to AVITO-FEED-EXTRACT-1 + ... per BL-196 plan); OAuth/token code; token storage/encryption (queued AVITO-TOKEN-ENCRYPT-AT-REST-1); feed XML output; message ingest behavior; controller behavior; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (per BL-198 queued); property thumbnails. Validation: backend **994 → 1120/1120 (+126)**, gateway 31/31, frontend build clean 623ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** AVITO-TOKEN-TEST-GAPS-1 OR AVITO-INGEST-TEST-GAPS-1 — owner choice. | tests-only | P1 | ✔️ done (2026-06-05) |
| BL-196 | AVITO-SERVICE-SPLIT-PLAN-1: planning/audit block — 0 source code edits, 0 docs edits, 0 commits. Produced full split plan for `avito.service.ts` (846 LOC God-object) per owner request after BL-195. **Deliverables (in BL-196 final report):** (1) Avito service map table — 24 entries (8 internal helpers + 11 exported async funcs + 4 mapper helpers) classified into 8 areas: OAuth/connect, token refresh/persistence, account status, feed XML generation, property mapping, stats/analytics, inbound messages, utility helpers. (2) Controller usage map — 11 routes (3 public + 8 authenticated) with per-handler status codes (8 distinct semantic-error → status mappings) and per-handler 500 message texts. (3) Current test coverage summary — 25 source-scan tests in `avito.contract.test.ts`, 0 behavior tests, gap analysis identified 11 coverage gaps. (4) Proposed module structure — `backend/src/services/avito/` with 15 files (avito-shared/helpers/xml.utils/oauth.config/token.service/account.repo+service/oauth.service/publications.repo+service/import.mapper+service/feed.service/stats.service/messages.service/index.ts barrel). (5) Future split sequence — 12 implementation blocks (3 test-only + 9 extraction): AVITO-TEST-GAPS-1/AVITO-TOKEN-TEST-GAPS-1/AVITO-INGEST-TEST-GAPS-1, then AVITO-XML-EXTRACT-1/AVITO-FEED-EXTRACT-1/AVITO-IMPORT-EXTRACT-1/AVITO-PUBLICATIONS-EXTRACT-1/AVITO-STATS-EXTRACT-1/AVITO-MESSAGES-EXTRACT-1, finally AVITO-OAUTH-EXTRACT-1/AVITO-TOKEN-EXTRACT-1 (security-sensitive, owner approval required) and AVITO-BARREL-CLEANUP-1. (6) Tests-first recommendations — exact test files + content for each future extraction block. (7) Security-sensitive deferred items — AVITO-TOKEN-ENCRYPT-AT-REST-1, token rotation strategy, OAuth scope changes, feed token rotation, webhook secret rotation. (8) Do-not-touch list — Prisma schema/migrations, token encryption, OAuth callback URL contract, XML public feed contract, frontend, env vars, AI/Telegram/EU gateway. (9) Recommended next block — **AVITO-TEST-GAPS-1** (chosen over AVITO-FEED-SPLIT-1A) because existing 25 source-scan tests don't lock behavior. (10) Questions for owner — 8 questions covering test bundling, compatibility barrel strategy, OAuth+token order, getAccount defensive design pin, mixed content type pin, 500 text byte-for-byte pin, OAuth state TTL queue, AVITO-TOKEN-ENCRYPT-AT-REST-1 timing. **Owner answered all 8 questions** (decisions logged in BL-197 prompt context). 0 runtime/schema/code changes. | planning+audit | P1 | ✔️ done (2026-06-05) |
| BL-195 | SCHEDULER-UNIT-TESTABILITY-1: backend testability refactor block (backend refactor 8/10). **Extract cron job handler bodies из inline scheduler.ts callbacks в named exports `backend/src/services/scheduler.service.ts`.** Cron schedule literals не изменены; runtime behavior byte-for-byte preserved. **NEW `backend/src/services/scheduler.service.ts`** (~140 LOC): exports 3 async `Promise<void>` functions — `sendShowingRemindersJob` (hourly window math + dealShowing.findMany+update + telegramService.showingReminderNotification + idempotency reminderSent toggle) + `sendNoContactRemindersJob` (3 * 86_400_000 cutoff + Hot client filter + telegramService.noContactNotification) + `sendPropertyMatchingJob` (24h since + ±30% bounds + Hot/Warm client filter + telegramService.matchingReadyNotification). Каждый owns свой try/catch + identical `logger.error('[cron] <job> failed', err)` prefix (preserved для existing log filters). Bodies byte-for-byte copy из inline cron callbacks. **UPDATED `backend/src/scheduler.ts`** (118 → 33 LOC, **−85 LOC**) — cron wiring only. Drops `prisma` + `telegramService` imports. Imports 3 extracted jobs. Registers 3 cron via `cron.schedule('<literal>', <jobName>)` reference-form (NO inline `async () => {}` body). Boot-time `logger.info` registration line preserved verbatim. Cron literals preserved: `'0 * * * *'` / `'0 10 * * *'` / `'0 9 * * *'`. **Не трогаем:** cron schedules / timing / reminder windows / daily digest timing; Telegram message text (delegation calls byte-for-byte preserved); Prisma queries (where/include/select preserved); Telegram bot runtime; Prisma schema/migrations/deps; frontend; auth; AI ledger; EU gateway; Redis/Arq/AI runtime (per BL-198 queued — source-scan negative pin covers `bullmq|ioredis|redis|@redis/|arq|kue|bee-queue|bull`); property thumbnails; queues/workers (not introduced). **Tests:** UPDATED `test/scheduler.behavior.test.ts` (22 → 36, **+14 tests**). 12 BL-188 mirror tests stay (pure date logic). 3 cron-literal pins stay on `SCHEDULER_SRC`. 7 body-pin tests **moved** from `SCHEDULER_SRC` to `SCHEDULER_SERVICE_SRC` (window math, reminderSent filter/toggle, telegram delegations, 3-day + 24h cutoffs, Hot filter). 1 try/catch test moved + **strengthened**: pins ≥3 logger.error AND each per-job prefix verbatim. **NEW 14 BL-195 source-scan pins:** scheduler.ts no prisma/telegram import/call; imports 3 jobs from `./services/scheduler.service`; cron import + exactly 3 `cron.schedule(` calls; each `cron.schedule('<literal>', <jobName>)` reference-form; scheduler.service exports 3 named async `Promise<void>`; scheduler.service owns prisma access (dealShowing.findMany/update + client.findMany + property.findMany); **no queue dependency** introduced; ±30% bounds `price * 0.7` + `price * 1.3`; `status: { in: ['Hot', 'Warm'] }` filter; matchingReady call shape `(property.userId, { address: property.address }, matched)`; address fallback chain `showing.deal.property?.address ?? showing.address ?? null`; noContact call shape `(client.userId, { fullName, phone })`. Validation: backend **980 → 994/994 (+14)**, gateway 31/31, frontend build clean 613ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** AVITO-SERVICE-SPLIT-PLAN-1 (BL-196 — planning-only block; no code). | refactor | P1 | ✔️ done (2026-06-05) |
| BL-194 | ANALYTICS-SERVICE-AUDIT-1: tests-only audit block (backend refactor 7/10). **0 runtime source changes.** Extended `backend/test/analytics.behavior.test.ts` (17 → 42, **+25 tests**) поверх BL-188 mirror baseline. **Behavior pins** (12): avgDeal current-month semantic + zero-div (2); avgDays excludes closed-without-closedAt (1); dealStage fallback to status (1); funnel by status (cancelled excluded из всех buckets) (2); revenueChart bucketing (6 entries, current-month last, closedAt-based bucketing, excludes non-closed + closed-without-closedAt, end-of-month 23:59:59.999 inclusive) (5); top-level `{kpi, revenueChart, funnel}` "exactly 3 keys" (2). **Documented inconsistency pin** (1): emptyAnalytics revenueChart 2-key vs buildAnalytics 3-key divergence — recorded, NOT fixed (would change formula → constraint forbids without owner approval + frontend audit; future EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1). **Signature pin** (1): `getAnalytics(userId: string)` no date-range overload. **Ownership pins** (2): Supabase ≥3 `.eq('user_id', userId)` (deals primary + retry + deal_showings); Prisma `where: { userId }`; no `findMany({})` / `findMany({ where: {} })`. **Graceful degradation pins** (3): `isMissingSchemaFeature` + retry select без `pipeline_stage` для legacy Supabase schemas; Monday-start week math `getDay() || 7` + `setDate(-day + 1)`; Prisma fallback `viewingsWeek=0` hardcoded (no DB read). **Controller pins** (3): no prisma import/call; `await getAnalytics(req.userId!)` delegation; **defensive empty-state fallback** `res.json(emptyAnalytics())` on error → never 4xx/5xx (zero status-4/5 emitted — pinned so future agent must coordinate). **Routes pins** (2): authMiddleware mounted; GET / only; exactly 1 verb. **Не трогаем:** analytics formulas (audit-only); API routes/payloads/shapes; existing controller defensive design; existing error envelopes; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (per BL-198 queued); property thumbnails; Avito/Admin/Settings large services. Validation: backend **955 → 980/980 (+25)**, gateway 31/31, frontend build clean 767ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Documented follow-up: **EMPTY-ANALYTICS-REVENUE-CHART-SHAPE-1** (requires frontend audit + owner approval). Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** SCHEDULER-UNIT-TESTABILITY-1 (BL-195). | tests-only audit | P1 | ✔️ done (2026-06-05) |
| BL-193 | ERROR-CATCH-CLEANUP-1: small, controlled cleanup в `tasks.controller.ts` only (backend refactor 6/10). **Strategy: Option B (helper, NO `next(err)`)** per prompt — routing 500s через `errorMiddleware` would change per-handler text (`'Failed to fetch tasks'` etc.) → generic `'Внутренняя ошибка сервера'`, что forbidden. **Implementation:** new local helper `handleUnexpectedTaskError(res: Response, message: string, err: unknown): void` (10 LOC inside tasks.controller) calls `logger.error(message, { error: err instanceof Error ? err.message : err })` (preserves exact payload shape) + `respondError(res, 500, message)` (preserves byte-for-byte 500 envelope). Каждый из 4 catch tail'ов (list/create/update/remove) теперь использует `handleUnexpectedTaskError(res, '<per-handler text>', err)` instead of duplicated 2-line boilerplate. **Semantic branches untouched** — TaskValidationError → `respondValidationError(res, err.details)` (BL-190/191), TITLE_REQUIRED → 400 'Title required', DEAL_NOT_OWNED → 404 'Deal not found', CLIENT_NOT_OWNED → 404 'Client not found', TASK_NOT_FOUND → 404 'Task not found'. **`next(err)` НЕ used** anywhere in tasks.controller code (pinned by source-scan after stripping comments). **errorMiddleware (BL-192) NOT modified** — pinned that `respondError(res, 500, 'Внутренняя ошибка сервера')` + `headersSent → next(err)` guard remain intact. **Не трогаем:** API routes/payloads/shapes; existing semantic error envelopes (400/404/validation byte-for-byte preserved); per-handler 500 message texts (byte-for-byte preserved); Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (per BL-198 queued); property thumbnails; **10 other controllers untouched** (pinned by scope-guard test: auth/clients/deals/properties/admin/settings/analytics/ai/telegram/avito don't import helper and don't call next(err)); errorMiddleware. **Tests:** NEW `test/error-catch-cleanup.contract.test.ts` (21 tests: helper signature + logger.error shape + respondError(500, message) shape + no next(err) in helper 4 + each catch tail uses helper with exact text 4 + zero direct `respondError(res, 500, "Failed to ...")` remain 1 + TaskValidationError + TITLE_REQUIRED + DEAL/CLIENT/TASK_NOT_FOUND semantic envelopes unchanged 3 + no next(err) in controller code (after stripping comments) 1 + errorMiddleware unchanged 2 + scope guard 1 + BL-189/190/191/192 carry-overs 5); UPDATED `test/controller-error-envelope.contract.test.ts` (15→15; "per-handler 500 messages emit verbatim" pin upgraded — accepts BOTH direct `respondError(res, 500, '<msg>')` AND helper-wrapped `handleUnexpectedTaskError(res, '<msg>', err)` forms); UPDATED `test/global-error-middleware.contract.test.ts` (18→18; "BL-191 carry-over list 500" pin upgraded same way). Validation: backend **934 → 955/955 (+21)**, gateway 31/31, frontend build clean 641ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** ANALYTICS-SERVICE-AUDIT-1 (BL-194). | refactor | P1 | ✔️ done (2026-06-05) |
| BL-192 | GLOBAL-ERROR-MIDDLEWARE-1: defensive backend error-handling foundation block (backend refactor 5/10). **Formalise inline `app.ts` catch-all (`app.use((err: Error, req, res, _next) => …)` at app.ts:171-179) as named middleware**, preserving wire format byte-for-byte and без введения семантической маппинга или удаления controller try/catch. **Implementation:** NEW `backend/src/middleware/error.middleware.ts` (~50 LOC) — exports `errorMiddleware(err, req, res, next)`; reuses BL-191 `respondError`; preserves `logger.error({ message, stack, url, method })` call верба­тим; NEW defensive `if (res.headersSent) return next(err)` guard (предотвращает "Cannot set headers after they are sent" crashes); response — `respondError(res, 500, 'Внутренняя ошибка сервера')` (helper default emits bare envelope → byte-for-byte equal to previous `res.status(500).json({error: 'Внутренняя ошибка сервера'})`). Stack trace logs only — никогда не leak в response (pinned by 3 source-scan tests). UPDATED `backend/src/app.ts` — adds `import { errorMiddleware } from './middleware/error.middleware'`, replaces 9-line inline catch-all with `app.use(errorMiddleware)` mounted **последним** (после static + SPA fallback — pinned by index-position test), drops now-unused `type Request, type Response, type NextFunction` express imports. **Controllers untouched** — try/catch structure preserved across all 11 controller files (pinned: each must have ≥1 `try {` AND ≥1 `catch (` или `catch {` — regex covers ES2019 parameter-less catch в ai.controller); per-handler error mappings unchanged; tasks.controller's BL-191 `respondError`/`respondValidationError` adoption preserved. **Не трогаем:** API routes/payloads/shapes; existing controller error messages/envelopes; controller try/catch blocks; no new required fields on existing handled errors; Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (per BL-198 queued); property thumbnails; rate limiters/security/CORS; 404/static/frontend fallback. **Tests:** NEW `test/global-error-middleware.contract.test.ts` (18 tests: middleware file exists + named 4-arg export + respondError/logger imports + logger.error call shape + headersSent → next(err) + respondError(500, "Внутренняя ошибка сервера") + no `{ code }` on 500 + stack-not-in-response + discipline + app.ts errorMiddleware import + mount exactly once + no inline 4-arg remaining + mount-after-SPA-fallback position + unused express types dropped + BL-191 carry-over + BL-189 auth allowlist carry-over + no controller try/catch removed scanning all 11 controller files); UPDATED `test/controller-error-envelope.contract.test.ts` (15→15; "exactly ONE 4-arg" pin upgraded to count BOTH inline AND `app.use(errorMiddleware)` forms, total=1); UPDATED `test/backend-contract-hardening.contract.test.ts` (0 net; anchor relocated app.ts → error.middleware.ts, response-call regex extended to match `respondError`/`respondValidationError`); UPDATED `test/properties-photo-save.contract.test.ts` (0 net; same anchor relocation + regex extension). Validation: backend **916 → 934/934 (+18)**, gateway 31/31, frontend build clean 643ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** ERROR-CATCH-CLEANUP-1 (BL-193) — selectively remove duplicate per-handler try/catch in 3-4 cleanest controllers после exercise в prod. | refactor | P1 | ✔️ done (2026-06-05) |
| BL-191 | CONTROLLER-ERROR-ENVELOPE-1: small backend error-envelope foundation block (backend refactor 4/10). **Introduce shared helper, adopt в narrowest safe scope (tasks.controller only), preserve wire format byte-for-byte, NO global error middleware.** **Audit**: 4+ envelope patterns across 7 controllers — tasks (bare `{error}` + validation `{error,code,details}`) ✅ adopt; auth (`{error,code}`) ❌ do-not-touch; clients/deals/properties (inline `validationMessage()` indirection) ⚠️ defer to BL-191B; telegram/avito (bot/integration runtime, mixed JSON/text) ❌ do-not-touch. **Implementation:** NEW `backend/src/utils/respond-error.ts` (~70 LOC) — exports `respondError(res, status, message, opts?: { code? })` (default emits bare `{ error: message }`; with `opts.code` emits `{ error: message, code }` — auth-style envelope ready для future) + `respondValidationError(res, details: string[])` (emits exact tasks envelope `400 { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details }`). Helper LOCKS оба literal envelope strings в одном файле — drift impossible without editing this file. UPDATED `backend/src/controllers/tasks.controller.ts` — все 7 hand-written `res.status(NNN).json({ error: ... })` calls → `respondError(...)`, два validation paths → `respondValidationError(res, err.details)`. Success responses (`res.status(201).json(task)`, `res.json({ success: true })`, `res.json(tasks)`) untouched. try/catch structure unchanged. **Wire format byte-for-byte preserved**: all 4 per-handler 500 messages ("Failed to fetch tasks"/"Failed to create task"/"Failed to update task"/"Failed to delete task"), TITLE_REQUIRED → 400 "Title required", DEAL_NOT_OWNED → 404 "Deal not found", CLIENT_NOT_OWNED → 404 "Client not found", TASK_NOT_FOUND → 404 "Task not found", validation 400 envelope. **Tests:** NEW `test/controller-error-envelope.contract.test.ts` (15 tests: helper exports/default-shape/validation-literal/discipline 4 + tasks.controller adoption per-handler 5 + **no NEW global middleware** assertion (app.ts still has exactly 1 four-arg `app.use((err,req,res,next))`) 1 + BL-189 thin-controller carry-over 1 + BL-190 validator imports carry-over 1 + auth.controller direct-prisma allowlist unchanged 1 + remaining-scope guard "other 6 controllers must not import helper yet" 1 + success preservation 1); UPDATED `test/tasks.service.test.ts` (0 net — TaskValidationError envelope regex updated from literal `res.status(400).json({error,code,details})` to `return respondValidationError(res, err.details)`); UPDATED `test/tasks.ownership.test.ts` (0 net — 4 status mapping regexes updated from `res.status(NNN)` to `respondError(res, NNN, ...)`). **Не трогаем:** API routes/payloads/shapes; existing error messages/fields; no new required fields (helper's `code` only attached when caller asks); Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime; property thumbnails; **global error middleware NOT introduced** (BL-192 territory); controller try/catch structure; tasks.service/tasks.validator; other 6 controllers (BL-191B / future). Validation: backend **901 → 916/916 (+15)**, gateway 31/31, frontend build clean 657ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** GLOBAL-ERROR-MIDDLEWARE-1 (BL-192). | refactor | P1 | ✔️ done (2026-06-05) |
| BL-190 | TASKS-VALIDATOR-EXTRACT-1: small validator-pattern alignment block (backend refactor 3/10). **Move task request validation из route-level `validate(Schema)` middleware в dedicated `backend/src/validators/tasks.validator.ts`** matching the clients/deals/properties slot. **Implementation:** NEW `tasks.validator.ts` (~70 LOC) — re-uses `CreateTaskSchema` / `UpdateTaskSchema` из `schemas.ts` (no schema duplication, source-scan-pinned); exports `TaskValidationError extends Error` (carries `details: string[]` Zod issue messages), `validateCreateTaskBody(body)` / `validateUpdateTaskBody(body)` returning Zod-normalized body. Routes simplified — drop `validate()` middleware + `validate/CreateTaskSchema/UpdateTaskSchema` imports; POST/PATCH now point directly at `tasksController.create`/`update`; authMiddleware unchanged. Controller +10 net LOC — imports validator helpers, calls `const body = validate*Body(req.body)` в `create`/`update` handlers, passes validated `body` to service, catches `instanceof TaskValidationError` and emits **byte-for-byte identical envelope** `{ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: [...] }` HTTP 400 (тот же, что `schemas.validate()` middleware emit-ил раньше). **Ambiguity preserved:** clients/deals/properties используют `throw Error('FIELD_INVALID')` + Russian `validationMessage()` envelope — tasks **не** adopt это потому что would change wire-format from `code: 'VALIDATION_ERROR'` к bare `error` (violates "Do NOT change validation error messages or codes"). Tasks keeps `VALIDATION_ERROR` envelope and uses Zod-native `TaskValidationError` carrying `details`. Hybrid documented в architecture handbook Section 6. **tasks.service unchanged** — defensive `TITLE_REQUIRED` check stays as belt-and-braces для direct service callers (тесты, потенциальные будущие). **Tests:** NEW `test/tasks.validator.test.ts` (22 tests: validateCreateTaskBody success 6 + failure 5 + validateUpdateTaskBody success 4 + failure 3 + TaskValidationError shape 1 + source-scan pins на schema reuse / exports / discipline 3); UPDATED `test/tasks.service.test.ts` (34 → 37, +3: controller import-from-validator pin + no-Schema-safeParse regression guard + TaskValidationError → 400 envelope emitted in 2 handlers pin); UPDATED `test/tasks.ownership.test.ts` (route Zod test rewritten in place — strips comments, asserts `validate(...)` calls + `CreateTaskSchema/UpdateTaskSchema` references removed, pins simple `router.post`/`router.patch` signatures); BL-189 thin-controller guards preserved (no prisma import, no prisma.*, no ownership imports). **Не трогаем:** API routes URLs/methods; payload shape; response shape; accepted/rejected input set (schemas re-used); validation error messages/codes (envelope identical); Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (per BL-198 queued); property thumbnails; global error middleware (separate BL-191/192/193); `tasks.service` business logic. Validation: backend **876 → 901/901 (+25)**, gateway 31/31, frontend build clean 627ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** CONTROLLER-ERROR-ENVELOPE-1 (BL-191). | refactor | P1 | ✔️ done (2026-06-05) |
| BL-189 | TASKS-SERVICE-EXTRACT-1: first real backend refactor block after tests-first safety net. **Extract tasks logic from controller → new service; API behavior unchanged.** Tasks был единственный controller с direct prisma + owned mapTask + ownership imports (F3 pinned tech debt в `backend-contract-hardening`). **Implementation:** NEW `backend/src/services/tasks.service.ts` (147 LOC: shared constants `TASK_INCLUDE`/`TASK_ORDER_BY`/`PRIORITY_VALUES` + exported `mapTask` + `listTasks(userId)`/`createTask(userId, input)`/`updateTask(userId, id, input)`/`deleteTask(userId, id)`; throws semantic `Error('TITLE_REQUIRED'|'DEAL_NOT_OWNED'|'CLIENT_NOT_OWNED'|'TASK_NOT_FOUND')`). Controller rewritten thin (140 → 78 LOC, **0 prisma calls, 0 ownership imports**): parse req → `tasksService.<method>(...)` → respond + HTTP status mapping. **Ambiguity preserved:** original prompt mentioned `completeTask` but live API has NO separate complete endpoint (status='done' toggle via updateTask) — `completeTask` omitted to preserve API surface. **API surface byte-for-byte preserved:** same routes, same payloads, same response shapes (mapTask output identical 14 keys), same status codes (201/200/400/404/500), same 500 message texts verbatim ("Failed to fetch tasks" etc.), same Prisma where/include/orderBy/data semantics. **Tests:** NEW `test/tasks.service.test.ts` (34 tests: mapTask 7 + listTasks 4 + createTask 8 + updateTask 5 + deleteTask 1 + controller thin-form guards 7 + carry-overs 2 + discipline 2); UPDATED `test/tasks.ownership.test.ts` (15→17, +2: source-scan redirected to service for prisma/ownership/mapTask invariants, controller scans kept for HTTP mapping, +TASK_NOT_FOUND/TITLE_REQUIRED 404/400 pins); UPDATED `test/tasks.controller.test.ts` (mapTask mirror replaced by `import { mapTask } from '../src/services/tasks.service'` — tests now exercise REAL impl); UPDATED `test/backend-contract-hardening.contract.test.ts`: **F3 RESOLVED** — ALLOWED_DIRECT_PRISMA `{tasks.controller.ts, auth.controller.ts}` → `{auth.controller.ts}`, "PINNED F3" test inverted to assert 0 direct prisma calls + no prisma import, header comment + routes.ts reason text updated. **Не трогаем:** API routes/payloads/shapes/codes (unchanged); Prisma schema/migrations/deps; frontend; auth; AI ledger; Telegram bot runtime; EU gateway; Redis/Arq/AI runtime (per BL-198 queued); property thumbnails; global error middleware (separate BL-191/192/193); validation strategy (inline title check kept as belt-and-braces; dedicated validator BL-190). Validation: backend **841 → 876/876 (+35)**, gateway 31/31, frontend build clean 500ms (untouched), backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** TASKS-VALIDATOR-EXTRACT-1 (BL-190). | refactor | P1 | ✔️ done (2026-06-05) |
| BL-188 | BACKEND-TEST-GAPS-2: tests-only behavior safety net перед TASKS-SERVICE-EXTRACT-1 и backend refactor sequence из BACKEND-REFACTOR-PLAN-1. **Pattern:** mirror tests + source-scan pins (как `tasks.controller.test.ts` mapTask, `audit-log.service.test.ts` scrubAuditMetadata). 4 новых test файла, **0 src/ files modified**: (1) `analytics.behavior.test.ts` 17 tests — `emptyAnalytics()` shape pin + `mirrorBuildAnalytics` covering startOfMonth bound / revenue / conversion / avgDays / isActiveDeal exclusion `[closed,cancelled,move_in,rejected]` / dealsInThinking / coldDeals (>5 days) / funnel; source-scan pins на dealStage/isActiveDeal/commissionAmount helpers, exclusion set literal, `.eq('user_id', userId)` ownership, 11 KPI keys. (2) `scheduler.behavior.test.ts` 22 tests — `mirrorTomorrowWindow` (start 0,0,0,0; end 23,59,59,999; month/year rollover; today/day-after excluded), `mirrorThreeDaysAgo` (3 * 86_400_000 ms), `mirrorSince24h` (24 * 60 * 60 * 1000); source-scan pins **на cron schedule literals** `'0 * * * *'` / `'0 10 * * *'` / `'0 9 * * *'` (owner constraint: cron timing must not change), `setHours(0,0,0,0)`/`setHours(23,59,59,999)`, `reminderSent: false`/`reminderSent: true` (idempotency), `telegramService.showingReminderNotification`/`noContactNotification` delegation, Hot client filter, ≥3 `logger.error(`. (3) `settings.team.behavior.test.ts` 21 tests — `mirrorApiKeyToken`/`mirrorApiKeyHash`/`mirrorLastFour`/`mirrorMaskedKey` byte-for-byte: `rlt_live_` prefix + 36-char hex body + 64-char sha256 + deterministic/distinct + maskedKey shape; **API key sha256 regression guards** (owner "do-not-touch-yet"): `rlt_live_` literal ≥3×, `createHash('sha256').update(token).digest('hex')` preserved, `randomBytes(18)` entropy, bcrypt NOT silently introduced near api_key; team-member ops: `role: 'admin' | 'agent'` signature, `.neq('role','owner')` defensive clause (Supabase), `.eq('user_id', userId)` ownership, Prisma fallback `where: { id: memberId, ownerId: userId }`; getSettings 7-section shape; `[owner, ...members]` fallback. (4) `deals.csv.behavior.test.ts` 28 tests — `mirrorCsvEscape` covering always-quote + comma + LF/CRLF + doubled interior quotes (RFC 4180) + null/undefined → `""` + numbers/booleans + empty string; `mirrorBuildCsv` shape pinning 9-col header + column order + null client/property → empty quoted cells + embedded \n preserved; source-scan pins: csvEscape body verbatim, 9 header labels (`Название`...`Создано`), cell-join `","`/row-join `"\n"`, `exportDealsCsv` calls `listDeals(userId)`, ownership; controller pins: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="deals.csv"`, `"﻿" + csv` (UTF-8 BOM for Excel Cyrillic). **Не трогаем:** src/, Prisma, mocks, Jest/Vitest, auth, AI ledger, Telegram runtime, EU gateway, property thumbnails; API key hash algorithm pinned as regression guard not changed; cron timing literals pinned not changed; scheduler handler bodies NOT extracted (separate later block SCHEDULER-UNIT-TESTABILITY-1). Validation: backend **753 → 841/841 (+88)**, gateway 31/31, frontend build clean 643ms, backend build clean tsc, predeploy ✅, `git diff --check` clean. Carry-overs: REAL-DEVICE-QA-1 owner-deferred; PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred. **Next:** TASKS-SERVICE-EXTRACT-1 (BL-189). | tests-only | P1 | ✔️ done (2026-06-05) |
| BL-187 | PROD-ROLLOUT-1 v2: production rollout execution — brings BL-164..BL-186 fix train + 1 additive Prisma migration на comisio.ru (production live с 2026-05-29 PROD-ROLLOUT-1 v1). **Owner explicitly approved** proceeding после BL-186 audit READY verdict. **Agent side ✅ completed:** Preflight ✅ (branch `dev`, synced с `origin/dev`, 165 commits ahead of `main` `6987116`, working tree clean except pre-existing `.DS_Store` + `*.docx`); Final validation suite ✅ (backend **753/753**, gateway 31/31, frontend build clean 658ms, backend build clean tsc, predeploy ✅, `git diff --check` clean); Merge `dev → main` ✅ fast-forward (`6987116 → ea851f2`); Push `origin/main` ✅ (`6987116..ea851f2`, 0/0 synced); Public health checks via curl ✅ (HTTP 200 на всех 4 endpoints — `https://api.comisio.ru/api/health` JSON healthy с uptime ~6.2 дней **указывает что Coolify ещё не подхватил `main` push**, `https://comisio.ru/`, `https://comisio.ru/tg/auth`, `https://www.comisio.ru/`). **Status 🟡 PARTIAL — owner actions remaining:** (1) wait for Coolify production deploy of `main @ ea851f2` (uptime indicator); (2) `npx prisma migrate deploy && npx prisma migrate status` on prod backend host — additive nullable migration `20260531062404_add_task_client_id` (clientId TEXT + index + FK ON DELETE SET NULL — safe под live traffic but mandatory); (3) re-run health checks (uptime должен быть < 1h); (4) browser smoke ~5 min: login → Dashboard → AI Command Strip filled-star (BL-184) → Dashboard block hover (BL-183 grip clear of arrow) → FAB "Новая задача"/"Новый клиент" modals (BL-181/BL-182) → PropertyQuickView photo viewer (BL-171) → Calendar (BL-167/BL-168); (5) Telegram smoke ~3 min: `/start`, `/ai_balance`, Mini App opens (BL-180 buttons OK, BL-179 synthetic emails hidden); (6) monitor logs ~5-10 min для 5xx spike. **Rollback (destructive force-push, requires owner explicit "rollback approved"):** `git reset --hard 6987116 && git push --force-with-lease origin main`; migration safe leave deployed (column nullable, old code ignores). **Не трогаем:** no destructive Prisma (`migrate reset` / `db push`); no force-push main; no history rewrite; no code changes; no `.DS_Store`/`.docx`/`.env`/logs/dist/node_modules committed; no auth/AI ledger/Telegram bot runtime/EU gateway/dependencies; no backend refactor start. **No code changes — release execution + docs only.** Docs touched: `current-status.md`, `history/completed-work.md`, `backlog.md`, `next-execution-plan.md`, `product-roadmap.md`. Carry-overs: REAL-DEVICE-QA-1 (BL-128) owner-deferred (not closed); PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred (не блокер). **Owner-side completion 2026-06-05:** Coolify deploy ✅ (uptime reset); production Prisma migration ✅ executed on prod backend from `/app/backend` via `./node_modules/.bin/prisma`, no destructive commands, `migrate status` before/after "Database schema is up to date", `migrate deploy` "No pending migrations to apply" (auto-applied earlier либо во время Coolify build), DATABASE_URL exists; production smoke ✅ passed (login/Dashboard/AI star/Dashboard block hover/FAB modals/PropertyQuickView photo viewer/Calendar/Telegram bot/Mini App; no 500); rollback не понадобился. | release | P0 | ✅ done (2026-06-05) |
| BL-186 | PROD-ROLLOUT-READINESS-1: production rollout readiness audit/prep block (no deploy; no merge to main). **Inputs:** BROWSER-UI-SMOKE-1 code-level closed (BL-185); owner вручную проверил продукт достаточно и решил отложить REAL-DEVICE-QA-1 (BL-128); PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 остаётся deferred (hero + viewer работают, не блокер). **Audit findings:** git — `dev` @ e00a9c9 (BROWSER-UI-SMOKE-1-FINALIZE), синхронизирован с `origin/dev` (0/0), 164 commits впереди `main` @ 6987116, working tree clean (только pre-existing untracked `.DS_Store` + 2 `*.docx`); validation suite — backend **753/753**, gateway 31/31, frontend build clean (676ms; main `index` 202.59 kB; gzip 56.85 kB), backend build clean (tsc), `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean; Prisma — 1 migration в dev не в main (`20260531062404_add_task_client_id` — additive `ALTER TABLE "deal_tasks" ADD COLUMN "clientId" TEXT` + `CREATE INDEX` + `ADD FOREIGN KEY ... ON DELETE SET NULL`; nullable, backwards-compatible, safe для prod DB с running queries); schema delta 16 lines; no destructive migrations; no DROP COLUMN; no NOT NULL добавлений на existing tables; Telegram bot env gotchas зафиксированы в memory (`CRM_API_URL` обязан содержать `/api`, `CRM_APP_URL=https://comisio.ru`); production уже жив с 2026-05-29 (PROD-ROLLOUT-1 v1 / `main` @ 6987116). **No P0/P1 blockers found.** **Verdict: READY** for PROD-ROLLOUT-1 v2 (bringing BL-164..BL-185 fix train на comisio.ru) pending explicit owner approval. **Не трогаем:** code; Prisma; backend runtime; auth; AI ledger; Telegram bot runtime; EU gateway; dependencies; main branch; production deploy; backend refactor. **0 code changes — docs/audit only.** Docs touched: `current-status.md`, `history/completed-work.md`, `qa/browser-ui-smoke-1-report.md`, `qa/real-device-qa-1-report.md` (owner-deferred banner), `tasks-drafts/backlog.md`, `tasks-drafts/next-execution-plan.md`, `tasks-drafts/product-roadmap.md`. | audit+docs | P1 | ✔️ done (2026-06-05) |
| BL-185 | BROWSER-UI-SMOKE-1-FINALIZE: docs/QA finalization block (no feature code). После BL-184 закрыл AI-ICON-CONSISTENCY-1, зафиксирован финальный status BROWSER-UI-SMOKE-1 в проектных docs: **16 owner findings closed by scoped fix-blocks** (BL-164/165/167/168/170/171/172/173/175/178/179/180/181/182/183/184; BL-178 supersedes BL-176+BL-177); **0 findings still open**; `PROPERTY-THUMBNAIL-RAIL-DEFERRED-1` explicitly **deferred** (hero BL-175 + viewer BL-171 работают, не блокер); BROWSER-UI-SMOKE-1 **code-level closed**; staging visual owner re-smoke ⬜ pending after dev deploy полного набора BL-170..BL-184; **REAL-DEVICE-QA-1 (BL-128) — NEXT REQUIRED QA STAGE** (physical iPhone Safari / Android Chrome / Telegram WebView, ~2-4 hours per `real-device-qa-1-report.md` Section 10); **PROD-ROLLOUT-1 ⬜ NOT STARTED** — requires owner approval после re-smoke + REAL-DEVICE-QA-1 closure. **0 code changes** — docs/QA/status only. Lightweight validation: backend 753/753 (BL-184 baseline preserved); `git diff --check` clean. Docs touched: `current-status.md`, `history/completed-work.md`, `qa/browser-ui-smoke-1-report.md`, `backlog.md`, `next-execution-plan.md`, `product-roadmap.md`. | qa+docs | P1 | ✔️ done (2026-06-05) |
| BL-184 | AI-ICON-CONSISTENCY-1: AI иконка визуально inconsistent across user-facing surfaces. **Diagnosis:** InsightBanner (shared primitive, used by Calendar/Settings/Integrations/Clients/Tasks/Deals/Properties) renderил inline filled 5-point star SVG внутри `.dk-ai-mark` rotating circle. Dashboard `AiCommandStrip` (".ai-cs-dot" squircle) renderил lightning bolt polygon (stroke-based). AdminPage "AI Финансы" nav item renderил heart-rate / pulse polyline через generic `<Icon>` stroke wrapper — **полностью wrong icon**. Three surfaces, three different SVGs, no shared primitive. AiCoinExplain 🪙 — intentionally distinct (Coin currency ≠ AI agent — это разные концепты). Telegram Mini App labels ("AI временно отключён", "AI-штаб") — text only, brand `LOGO_SVG` это Comisio "C" boxes (product logo, not AI icon). **Fix (frontend-only, ~30 net lines):** (1) NEW `frontend/src/components/comisio/AiIcon.tsx` (~30 lines) — рендерит canonical filled 5-point star path (тот же что был в InsightBanner) с `viewBox="0 0 24 24" fill="currentColor"`; caller controls size + colour через className / parent CSS; поддерживает decorative (`aria-hidden`) и labelled (`role="img" + aria-label` через optional `title` prop) usage. (2) `components/comisio/index.ts` re-export AiIcon. (3) `InsightBanner.tsx` импортирует AiIcon, заменяет inline `<svg><path .../></svg>` на `<AiIcon />` — DOM produced остаётся identical (`<svg viewBox="0 0 24 24"><path d="..."/></svg>` внутри `.dk-ai-mark`), CSS `.dk-ai-mark svg { width: 13px; height: 13px; fill: currentColor }` still matches → **7 InsightBanner consumers visually unchanged**. (4) `DashboardPage.tsx` AICommandStrip — заменяет lightning bolt polygon SVG на `<AiIcon className="h-3.5 w-3.5" />`; `.ai-cs-dot` squircle container + `has-alerts` pulse animation preserved. (5) `AdminPage.tsx` ai-finance nav — заменяет `<Icon><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></Icon>` (pulse) на `<AiIcon className="h-4 w-4" />`; AdminNavItem container preserved. **Не трогаем:** AiCoinExplain (🪙 — Coin marker, не AI; pinned by test); Telegram Mini App labels (text-only); `.ai-mark` CSS class в dashboard.css (defined but unused — "while-I'm-here" не делаем); container chrome (`.dk-ai-mark`, `.ai-cs-dot`, AdminNavItem styling); business logic; routing; data fetching; AI ledger; AI pricing/policy copy; Telegram bot runtime. **Token discipline:** AiIcon uses only `fill="currentColor"`; no #2D5BFF / Tailwind blue introduced. NEW `backend/test/ai-icon-consistency.contract.test.ts` (15 source-scan tests): (A) AiIcon primitive exists + exports canonical star path + currentColor + viewBox + a11y modes; (A) barrel re-export; (B) InsightBanner imports AiIcon + renders `<AiIcon />` + no longer contains inline star path + `.dk-ai-mark`/`.dk-ai-text`/`.dk-ai-pills` markup preserved; (C) DashboardPage imports AiIcon + `.ai-cs-dot` renders `<AiIcon className="h-3.5 w-3.5" />` + lightning bolt polygon gone + `.ai-cs-dot has-alerts` toggle preserved + "AI · что важно" label preserved; (D) AdminPage imports AiIcon + ai-finance nav renders `<AiIcon className="h-4 w-4" />` + pulse polyline gone; (E) AiCoinExplain still has 🪙 + does NOT import AiIcon (regression guard against future confusion); (F) AiIcon source has no hardcoded blue (token discipline); (G) no native dialogs/console in touched files; (G) BL-183 .dash-grid-block + .dash-card-head classes preserved (carry-over); (G) BL-181 onCreateTask + BL-182 onCreateClient FAB props preserved (carry-over); (H) no backend file mentions AI-ICON-CONSISTENCY-1 (frontend-only). **0 backend / Prisma / API contract / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений.** Validation: backend 738 → **753/753** (+15 новых), gateway 31/31, frontend build clean 650ms (main `index` 202.40 → 202.59 kB +0.19 kB primitive; DashboardPage 33.73 → 33.52 kB −0.21 kB; AdminPage 61.09 → 61.04 kB −0.05 kB → net ≈ 0), predeploy ✅. **Staging owner verification pending.** **BROWSER-UI-SMOKE-1 fully closed.** | qa+impl | P2/P3 | ✔️ done (2026-06-05) |
| BL-183 | DASHBOARD-ACTION-OVERLAP-FIX-1: на Dashboard CTA action arrow ("Все →") в правом верхнем углу draggable-блока визуально перекрыт desktop drag-grip (`absolute top-2.5 right-2.5 z-20`, ~28×28). **Geometry:** grip's left edge ≈ 38px от внешнего края wrapper'a, action's right edge ≈ 22px (`.dash-liquid-card` padding-right) → overlap ≈ 16px на hover (`opacity-0 group-hover:opacity-100`). **Fix (CSS-only, scoped to `.dash-*` namespace):** (1) JSX — 2 marker classes (zero behavior change): `dash-grid-block` на outer draggable block wrapper (тот же element что owns `relative group ${BLOCK_SPANS[id]}` + DnD handlers), `dash-card-head` на CHead function's flex header `<div>`. (2) CSS — 1 scoped rule в dashboard.css: `@media (min-width: 1024px) { .dash-grid-block .dash-card-head { padding-right: 36px } }` (28px grip width + 8px breathing). Mobile (<1024px) не затронут — grip там `hidden lg:block` per MOBILE-FIX-1A M5. **Scope leak-proof:** AI Command Strip + KPI rows также используют CHead но без `.dash-grid-block` wrapper class — fix не протекает за пределы draggable grid. **DnD handlers (`onDragStart`/`onDragEnd`/`onDragOver`) + grip position (`absolute top-2.5 right-2.5 z-20`) + grip mobile-hide rule (`hidden lg:block`) + `opacity-0 group-hover:opacity-100` reveal + `.dash-mobile-hint` MOBILE-FIX-1A indicator — все byte-for-byte preserved.** NEW `backend/test/dashboard-action-overlap.contract.test.ts` (10 source-scan tests): scoped lg+ rule + selector pair + value (36px); CHead marker class; draggable wrapper marker class; grip hidden lg:block + absolute top-2.5 right-2.5 z-20 preserved; DnD handlers preserved; no native dialogs/console в DashboardPage; scoped rule не вводит #2D5BFF / Tailwind blue (token discipline); MOBILE-FIX-1A `.dash-mobile-hint` carry-over regression guard; FAB BL-181 `onCreateTask` + BL-182 `onCreateClient` props carry-over guards; no backend file mentions DASHBOARD-ACTION-OVERLAP-FIX-1 (frontend-only marker). **0 backend / Prisma / API contract / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений.** Validation: backend 728 → **738/738** (+10 новых), gateway 31/31, frontend build clean (main `index` 202.40 kB unchanged; CSS-only fix lives in lazy DashboardPage chunk 33.73 kB), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2 | ✔️ done (2026-06-05) |
| BL-182 | CLIENT-CREATE-MODAL-1: modal-first client creation. **Diagnosis:** "Новый клиент" navigated к `/app/dashboard/clients/new` (heavy ClientNewPage с verbose progress UX) instead of opening modal. Three entry points: ClientsListPage primary `<Link>`, EmptyState button navigate, FAB navigate. **No existing CreateClientModal** (unlike BL-181 task case) — но есть shared `ClientForm` (RHF+Zod, ~115 lines, used by ClientEditPage). **Fix (frontend-only, reuses existing primitives):** (1) NEW `CreateClientModal` (~80 lines) — wraps existing ClientForm в ModalShell, uses clientsApi.create с byte-for-byte same ClientFormData payload как ClientNewPage (включая email.trim().toLowerCase() normalization), saving-state guard blocks close mid-request, onCreated callback. (2) ClientsListPage — `<Link>`→`<button setCreateOpen>`, EmptyState onButtonClick→setCreateOpen, render gated modal с `onCreated: close + setNotice('Клиент создан') + setReloadKey((k) => k+1)` (existing refetch path reused — no new wiring). (3) FAB получил `onCreateClient?: () => void` prop mirroring onCreateDeal/onCreateTask; client action `onCreateClient ? onCreateClient() : navigate('/app/dashboard/clients/new')` (deep-link fallback). **(4) DashboardLayout intentionally NOT wired** per prompt's explicit bundle hygiene caution — main bundle stays effectively unchanged (+0.06 kB only from FAB prop); modal weight lives on lazy ClientsListPage chunk (10.87 → 15.35 kB +4.48 kB). (5) `/app/dashboard/clients/new` route + ClientNewPage preserved as deep-link fallback. **Reuses everything** — existing ClientForm (no validation duplication), clientsApi.create, ModalShell, reloadKey refetch pattern, setNotice + NoticeBanner. NEW `backend/test/client-create-modal.contract.test.ts` (15 source-scan tests): CreateClientModal + ModalShell + reuses ClientForm; clientsApi.create + email normalization; onClose/onCreated + saving guard; **ClientForm shape preserved** (regression guard for ClientEditPage); ClientsListPage primary button + EmptyState + modal render + reloadKey bump; FAB onCreateClient + deep-link fallback; **FAB task + deal regression guards** (BL-181 carry-over); Router route preserved; ClientNewPage не модифицирован; no native dialogs/console; backend clients.routes.ts не модифицирован. **0 backend / Prisma / API contract / payload / dependency / data mutation изменений; 0 new patterns; 0 new test infrastructure.** Validation: backend 713 → **728/728** (+15 новых), gateway 31/31, frontend build clean (main 202.34 → 202.40 kB +0.06 kB; ClientsListPage chunk +4.48 kB on lazy chunk — main bundle hygiene preserved), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2/P3 | ✔️ done (2026-06-04) |
| BL-181 | TASK-CREATE-MODAL-1: modal-first task creation from mobile FAB. **Diagnosis:** TasksPage primary "Новая задача" button уже opens `<CreateTaskPanel>` (ModalShell-based modal). DealQuickView/ClientQuickView/Calendar также modal-first. **Single outlier:** `FloatingActionButton.tsx:32` task action — `onClick: () => navigate('/app/tasks')` (route hop вместо modal). **Fix (frontend-only, ~50 net lines, mirrors `onCreateDeal` pattern exactly):** (1) `FloatingActionButton` получил `onCreateTask?: () => void` prop; task action `onCreateTask ? onCreateTask() : navigate('/app/tasks')` (deep-link fallback); (2) `DashboardLayout` добавил host state (createTaskOpen + lazy-fetched taskModalClients + taskModalSaving), `openCreateTaskModal()` lazy-fetches clients on first open via existing `clientsApi.getAll` pattern, `createTaskFromHostModal()` calls `tasksApi.create` с **byte-for-byte same payload shape как TasksPage** + dispatches `tasks-changed` event (TasksPage already listens → automatic refresh) + on-error `showToast`, wires `onCreateTask={() => void openCreateTaskModal()}` на FAB, рендерит `<CreateTaskPanel>` gated на createTaskOpen. **Reuses everything** — existing CreateTaskPanel (already ModalShell), tasksApi.create, showToast, tasks-changed event, clientsApi.getAll pattern. Все existing surfaces (TasksPage page-button, DealQuickView, ClientQuickView, Calendar) preserved байт-в-байт. `/app/tasks` route + page-level button deep-link safety preserved. NEW `backend/test/task-create-modal.contract.test.ts` (15 source-scan tests): CreateTaskPanel + ModalShell + title; FAB onCreateTask prop + task action ternary; FAB deal action regression guard; DashboardLayout imports + state mirror + lazy-fetch + tasksApi.create payload shape + tasks-changed dispatch + both callbacks wired + CreateTaskPanel render gated; **TasksPage primary button regression guard** + tasks-changed listener preserved; no native dialogs/console; backend tasks.routes/controller не модифицированы. **0 backend / Prisma / API contract / payload / data mutation / dependency изменений; 0 new components; 0 new patterns.** Validation: backend 698 → **713/713** (+15 новых), gateway 31/31, frontend build clean (main 198.35 → 202.34 kB +4 kB — CreateTaskPanel + clientsApi wired into eager layout bundle), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2/P3 | ✔️ done (2026-06-04) |
| BL-180 | TELEGRAM-MINIAPP-UI-FIX-1: Mini App action button squeeze fix. **Root cause:** `.tg-primary-btn` имел `height: 48px` (fixed) + `padding: 0 20px` (zero vertical breathing) + no built-in gap/line-height/text-align. На narrow Telegram WebView (iPhone SE-class 320–360 px) длинные русские labels вроде "Открыть полную карточку в Comisio" + icon crash против друг друга. **Fix (scoped CSS-only, .tg-* namespace):** (1) `.tg-primary-btn { height: 48px }` → `min-height: 48px` (preserves WCAG-friendly tap target, allows graceful growth); (2) `padding: 0 20px` → `padding: 6px 20px` (vertical breathing); (3) gap: 8px baked default; (4) line-height: 1.25; (5) text-align: center; (6) same pattern на `.tg-primary-btn-sm` (40 px). **JSX (TgDashboardPage, TgDealPage, TgClientPage, TgNotLinkedPage, TelegramLayout) NOT touched.** Все BL-179 invariants preserved (regression guard pinned). Telegram safe-area / 100dvh / accent token / box-shadow / hover/active transitions сохранились. NEW `backend/test/telegram-miniapp-ui.contract.test.ts` (10 source-scan tests): min-height на base + sm variant (regression guard `!height: 48px/40px` через negative-lookbehind `(?<!min-)`), vertical padding > 0 + `!padding: 0 Npx` regression guard, gap/line-height/text-align defaults, JSX usages preserved, TelegramLayout safe-area preserved, **BL-179 formatEmail regression guard**, .tg-* token discipline, no native dialogs/console. **0 backend / Prisma / API contract / payload / data mutation / dependency изменений.** Validation: backend 688 → **698/698** (+10 новых), gateway 31/31, frontend build clean (main 198.35 kB unchanged), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2 | ✔️ done (2026-06-04) |
| BL-179 | TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1: hide synthetic Telegram emails в Mini App deal detail. Telegram-origin clients/deals exposed `telegram-…@rieltcrm.local` raw в TgDealPage.tsx:226. **Diagnosis:** existing canonical helper `formatEmail()` в `frontend/src/utils/formatContact.ts` already returns null для всех synthetic patterns (@rieltcrm.local, @comisio.local, telegram-prefix); 6 из 7 client/deal email render surfaces уже корректно используют helper; **TgDealPage был единственным outlier**. **Fix (frontend-only, 1 import + 4-line JSX):** import formatEmail; route email через helper; render Row только когда truthy. In Mini App context Telegram source already implicit → silently hide row (no placeholder). Matches pattern уже used by DealQuickView/ClientQuickView. **Scope intentionally minimal:** SpotlightSearch имеет local duplicate isTechnicalEmail (functionally equivalent) — documented carry-over, refactor would be "while-I'm-here". NEW `backend/test/telegram-synthetic-email-display.contract.test.ts` (13 source-scan tests): formatContact shape, 3 synthetic patterns, TgDealPage uses formatEmail + regression guard (no raw email render, no hardcoded literal), carry-over regression guards на 6 других surfaces, telegram.service.ts generator preserved, formatContact exports preserved, no native dialogs/console. **0 backend / Prisma / API contract / data mutation изменений** — synthetic emails остаются in storage, фильтрация только на display layer. Validation: backend 675 → **688/688** (+13 новых), gateway 31/31, frontend build clean (main 198.35 kB unchanged), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2/P3 | ✔️ done (2026-06-04) |
| BL-178 | PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3 (supersedes BL-176 + BL-177 — both CSS-only attempts didn't work; escape hatch): owner DevTools screenshot после BL-177 deploy показал что `<button class="pqv-thumb">` правильно sized 48×48 mobile, `<img>` имеет валидный data URL src, BL-177 CSS `.pqv-thumb-img { position: absolute; inset: 0 }` присутствует в compiled bundle — НО img рендерится как tiny diagonal/strip внутри 48×48 box, не filling. **Real root cause:** browser quirk where `<img>` как DIRECT child of `<button>` имеет свой `position: absolute` **silently overridden by button-element UA content layout** (Safari/WebKit notably). CSS ships правильно, но rendered img falls back to button-content flow. No CSS-only fix на сам img может это решить. **Real fix (JSX + CSS escape hatch suggested by prompt, minimal):** (1) JSX wrap each `<img>` in `<span className="pqv-thumb-frame">` внутри button — span is normal element, absolute positioning works reliably, img inside span fills normally. (2) CSS new `.pqv-thumb-frame { position: absolute; inset: 0; display: block; overflow: hidden }` — single shared class for BOTH thumb and viewer-thumb (no class duplication). (3) `.pqv-thumb-img` + `.pqv-viewer-thumb-img` simplified to `display: block + 100% × 100% + object-fit cover` (dropped position: absolute + inset: 0 — wrapper handles). (4) Mobile @540 cleanup — removed BL-176 leftover img min-* (redundant). Click bubbles through span. role/aria-label/active highlight preserved on button. BL-175 hero invariants intact (regression guards still active in test). UPDATED `backend/test/property-quickview-thumbnail-rail.contract.test.ts` — 21 tests (was 19; +2 wrapper assertions): new `.pqv-thumb-frame` test, new JSX wrapper test (both thumb + viewer-thumb), `.pqv-thumb-img` regression guard `!position: absolute`, mobile @540 img min-* regression guard. BL-175 + BL-173 + BL-171 tests все green. Validation: backend **675/675** (673 baseline + 2 new), gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.43 → 223.36 kB −0.07 kB net), predeploy ✅. **Staging owner verification pending.** | qa+impl | P1 | ✔️ done (2026-06-04) |
| BL-177 | PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-2 (supersedes BL-176 — wrong theory): owner staging re-smoke confirmed BL-176 did not fix thumbnails. **Why BL-176 failed:** built on wrong root-cause theory (identical Safari `<button>` quirk as BL-175 hero). `.pqv-thumb` was never `display: flex/grid` — `display: block` was no-op in flex children; `min-*` floors on img don't kick in because `<img>` direct child of `<button>` is sized via intrinsic baseline through button content-area before min-* applies. **Real root cause:** `<img>` direct child of `<button>` with `height: 100%` cannot reliably resolve `%` against button content-area. **Real fix (CSS-only, ~8 net lines, reuses existing project pattern):** `.pqv-thumb { position: relative }` + `.pqv-thumb-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block }` — absolute fill bypasses button content-area layout entirely. **Same proven pattern already in the project:** `.pr-hero-empty` (line 88), `.pe-hero-placeholder` (line 469), `.pqv-viewer-stage` (line 1405) — no new pattern introduced. Same fix preventively applied to `.pqv-viewer-thumb` / `.pqv-viewer-thumb-img`. JSX `PropertyQuickView.tsx` NOT touched. BL-175 hero invariants preserved (regression guards still active). Mobile @540 button min-* preserved (img min-* harmless belt-and-braces remain). **UPDATED** `backend/test/property-quickview-thumbnail-rail.contract.test.ts` (in place, no new file) — 19 tests now pin actual real structure: `position: relative` on `.pqv-thumb`/`.pqv-viewer-thumb`, `position: absolute + inset: 0` on `.pqv-thumb-img`/`.pqv-viewer-thumb-img` (replacing BL-176's wrong `min-*` floor assertions on img), BL-175 regression guards intact. Validation: backend **673/673** (count unchanged), gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.41 → 223.43 kB +0.02 kB net), predeploy ✅. **Staging owner verification pending.** | qa+impl | P1 | ✔️ done (2026-06-04) |
| BL-176 | PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-1 (follow-up to BL-175): owner staging re-smoke confirmed main hero photo fixed by BL-175, но thumbnail rail под hero показывает thumbnails как тонкие horizontal strips. **Root cause:** identical Safari `<button>` content-area quirk как BL-175, scaled к thumb dimensions. `.pqv-thumb` (`<button>` 56×56) с `<img height: 100%>` — Safari не пробрасывает explicit button height в % basis → img коллапсируется к intrinsic baseline (~3-6px). Same bug class как hero. **Preventive scope:** `.pqv-viewer-thumb` (внутри viewer modal) — same pattern; preventive same-pattern fix. **Fix (CSS-only, mirrors BL-175 на thumb scale, ~30 lines):** (a) `.pqv-thumb` + `appearance: none` + `display: block` + `min-width: 56px; min-height: 56px` defensive floor; (b) `.pqv-thumb-img` + `min-width: 56px; min-height: 56px`; (c) `.pqv-viewer-thumb` + same preventive pattern на 64×48; (d) `.pqv-viewer-thumb-img` + min-* floor 64×48; (e) mobile @540 extended с min-* overrides matching bumped sizes (.pqv-thumb 48×48, .pqv-viewer-thumb 56×42). JSX `PropertyQuickView.tsx` НЕ тронут — thumb rail gating, onClick, role/aria-label, viewer behavior preserved. BL-175 hero invariants все preserved (regression guards). NEW `backend/test/property-quickview-thumbnail-rail.contract.test.ts` (19 source-scan tests). BL-175 16 tests все ещё green. Validation: backend 654 → 673/673, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.06 → 223.41 kB +0.35 kB), predeploy ✅. **Staging owner verification pending.** | qa+impl | P1 | ✔️ done (2026-06-04) |
| BL-175 | PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1 (follow-up to BL-173): owner staging re-smoke confirmed hero для «Казань Мамадышский тракт 8» по-прежнему thin strip. **Root cause (двойной):** (1) Primary: `.pqv-hero { display: flex }` применяется к `<button>` element; Safari ignores `display: flex/grid` на `<button>` → native button-content algorithm → `<img height: 100%>` коллапсирует к intrinsic baseline ~5-15px. PropertyCard `.pr-hero` (тоже button) использует `display: block` без проблем. (2) Secondary (BL-173 regression): `.pqv-hero-button { min-height: inherit }` cascade-overrides `.pqv-hero { min-height: 180px }` (same specificity, declared later → wins; inherit от parent без explicit min-height = 0). **Fix (CSS-only, ~10 lines):** (a) `.pqv-hero { display: flex; align-items: center; justify-content: center }` → `display: block` (matches `.pr-hero` proven pattern); (b) `.pqv-hero-empty` repositioned `display: inline-flex` → `position: absolute; inset: 0; display: grid; place-items: center` чтобы placeholder home icon центрировался без flex parent (mirrors `.pr-hero-empty`); (c) `.pqv-hero-button { min-height: inherit }` удалён — defensive `.pqv-hero { min-height: 180px }` теперь honored. JSX `PropertyQuickView.tsx` НЕ тронут — viewer + heroPhotoSrc + count chip + alt + CreateDealModal + related deals + openFull + photo viewer + ArrowLeft/Right preserved. NEW `backend/test/property-quickview-hero-preview.contract.test.ts` (16 source-scan tests). BL-173 24 tests все ещё green. Validation: backend 638 → 654/654, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 223.13 → 223.06 kB), predeploy ✅. **Staging owner verification pending.** | qa+impl | P1 | ✔️ done (2026-06-04) |
| BL-173 | PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1: property category/status filter correctness + PropertyQuickView photo visibility — **2 real owner-found bugs.** **(Bug 1)** `backend/src/services/properties.service.ts:listProperties` silently dropped `listingCategory` query param (validator принимал, service ignore-ил) → каждый category tab возвращал full pool → property `Жилая` появлялась под «Коммерция»; counts identical. **Fix (backend, 6 lines, no schema):** добавлен `listingCategory` → `where.type` mapping (commercial → commercial, residential → { not: commercial }, rent → sentinel `__rent_not_persisted__` → empty by design до schema fix; explicit `type` wins). **Fix (frontend defense):** новый `matchesCategory`/`matchesStatus`/`getPhotoSrc` helpers; PropertiesListPage applies `properties.filter(matchesCategory(p, category))` defensively через единый `visibleProperties` для cards + stats + pagination + empty-state — no drift. **(Bug 2)** `.pqv-hero-button { display: block }` (added in BL-171) overrides `.pqv-hero { display: flex }` — Safari schлопывает button content-area, фото рендерится как thin strips. **Fix (CSS):** `.pqv-hero-button` `display: block` дропнут (теперь inherit flex от `.pqv-hero`); `.pqv-hero` + `.pqv-hero-img` получили `min-height: 180px` defensive floor; mobile @540 override 150px. PropertyQuickView refactor: viewablePhotos через `.map(getPhotoSrc).filter(non-null)`, новый `heroPhotoSrc = thumbnail ?? viewablePhotos[0] ?? null`, hero gated на `viewableCount > 0 && heroPhotoSrc`, img alt включает address. CreateDealModal/related deals/openFull/photo viewer/PropertyCard/PropertyForm/PhotoUpload (BL-164)/propertiesApi/backend routes/validator/auth/AI ledger/Telegram/EU gateway/dependencies — не тронуты. NEW `backend/test/property-filter-and-photo-visibility.contract.test.ts` (24 source-scan tests) + updated `property-quickview-photo-viewer.contract.test.ts` (BL-171) accept-ит new helper form. Validation: backend 614 → 638/638, gateway 31/31, frontend build clean (main 198.35 kB unchanged; PropertiesListPage chunk 27.91 → 31.60 kB; CSS 223.02 → 223.13 kB), predeploy ✅. **Future:** PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 (schema change, separate approval). **Staging owner verification pending.** | qa+impl | P1 | ✔️ done (2026-06-04) |
| BL-174 | PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 (documented follow-up из BL-173) — добавить `listingCategory` enum column в Prisma `Property` schema + миграцию + backend filter switch с sentinel-rent на реальный column. Без этого «Аренда» tab возвращает empty result by design. Требует Block 3 backend approval; schema change + миграция. | architecture | P2 | ⬜ planned (deferred) |
| BL-172 | TASKS-MOBILE-CHECKBOX-FIX-1: mobile task checkbox/cards squeeze fix — CSS-only fix в `tasks.css`. Square invariant guards добавлены на base `.tk-check` + `.tk-act-btn` (`min-width`/`min-height` ≡ explicit width/height, `aspect-ratio: 1 / 1`, `flex-shrink: 0`, `flex-grow: 0`) — защита от любых flex-edge cases распрямления в прямоугольник. Mobile `@media (max-width: 639px)` extended: `.tk-check` 24→32 + SVG 14→16 (visual balance с .tk-act-btn 36×36, остаётся one step меньше для hierarchy); `.tk-act-btn` mobile получил explicit `min-width:36`/`min-height:36` (MOBILE-FIX-1A не регрессирует); `.tk-row.tk-row-overdue` mobile padding-left 12→15 (room для 3px rose stripe). NEW `@media (max-width: 430px)` block: `.tk-main` padding 14→10, `.tk-row` padding 11→10 + gap 10→8, overdue padding-left 13, `.tk-meta` gap 5→4, `.tk-actions` gap 4→2, `.tk-context` gap 6→4, `.tk-badge` 22→20 height + 11→10.5px + 9→7 padding — освобождает горизонтальное пространство без потери controls. **TasksPage.tsx NOT touched** — card click→TaskQuickView, checkbox stopPropagation+onStatus, edit/delete buttons stopPropagation+handlers, ConfirmDialog для destructive delete (CONFIRM-DIALOG-ADOPTION-1), tasksApi/TaskStatus/TaskPriority/CreateTaskPanel/TaskQuickView/group filters — байт-в-байт preserved. NEW `backend/test/tasks-mobile-ui.contract.test.ts` (18 source-scan tests): square invariants, body min-width 0, title line-clamp + word-break, mobile 32×32 + SVG 16, mobile actions 36 + min-width/min-height, overdue padding-left 15, @430 block + row padding/gap + actions gap ≤4, preserved JSX (card onClick, checkbox stopPropagation+onStatus, delete stopPropagation+onDelete, ≥3 stopPropagation calls, ConfirmDialog tone="danger"+gated на pendingDeleteId, TaskQuickView wiring), no native dialogs, no console, no #2D5BFF/Tailwind blue. Validation: backend 596 → 614/614, gateway 31/31, frontend build clean (main 198.35 kB unchanged; CSS 222.42 → 223.02 kB +0.59 kB), predeploy ✅. **Staging owner verification pending.** | qa+impl | P2/P3 | ✔️ done (2026-06-04) |
| BL-103 | FLOW-QA-1: End-to-end QA рабочих сценариев риэлтора — lead → client → deal → task → showing → result; Telegram lead intake; Dashboard daily workflow; Mobile (390/430/768). **✅ done 2026-06-02 (audit-only).** Артефакт: [`ai-workspace/qa/flow-qa-1-report.md`](../qa/flow-qa-1-report.md). Baseline `predeploy:local` pass (396 tests). Top P1 findings: bot `/unlink` advertised в IntegrationsPage но не реализован; 3 placeholder routes `/app/reports`+`/help`+`/notifications` в навигации; legacy edit/new страницы (Deal/Client/Property) — raw Tailwind, не Comisio 2.0; нет onboarding для нового риэлтора; AI Coins explanation missing в 5+ surfaces; auth errors generic. 0 runtime changes. Next: FLOW-FIX-1 batch. | qa | P1 | ✔️ done (2026-06-02 audit) |
| BL-114 | FLOW-FIX-1 (parent) ✅ done 2026-06-02 — все 4 sub-блока завершены. **1A** DEAD-ACTIONS-1 + TELEGRAM-UX-1: bot `/unlink` + `/help` text matchers; nav скрывает /app/reports; notification bells removed; PropertyEditPage `alert()` → `setServerError`; landing `href="#"` → `/`. **1B** AUTH-UX-1: стабильные backend error-коды (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED / INVALID_CURRENT_PASSWORD / SERVER_ERROR / VALIDATION_ERROR) + ветвление по `code` на фронте + RU копии + лёгкие подсказки; backend 396 → 406 tests; защита от email enumeration сохранена. **1C** ONBOARDING-1 + EMPTY-STATES-1: `OnboardingCard` рефактор на 3 шага по ТЗ + dismiss + `localStorage('comisio.onboarding.seen.v1')`; `EmptyState` расширен опциональным secondary CTA; пересобраны empty-states на 5 страницах с двойными CTA где это имеет смысл. **1D** AI-HINTS-1: новый `frontend/src/components/comisio/AiCoinExplain.tsx` (варианты card + compact, pure-presentational) → размещён в 4 frontend surfaces (DashboardLayout user-dropdown coins block, IntegrationsPage Telegram card, SettingsPage Telegram card connected + disconnected branches); bot copy: `/ai_balance` ответ + `buildLeadCardLines` fallback ветка расширены explicit-policy строками. **0 изменений в `spendAiCredits` / `refundAiCredits` / AI ledger / провайдере / EU gateway / лид-парсинге / auth / Prisma / migrations / dependencies во всех 4 подблоках.** Final validation: backend 406/406, gateway 31/31, builds clean; frontend bundle 951.60 → 959.96 kB (+8.4 kB по всем 4 подблокам, ожидаемо: новый OnboardingCard + EmptyState extension + AiCoinExplain + 4 describeXxxError функции + auth helper + RU копии). | qa+impl | P1 | ✔️ done (2026-06-02 — все 4 подблока) |
| BL-115 | DEAL-EDIT-POLISH-1 ✅ done 2026-06-02 — legacy `DealEditPage` (628 строк raw Tailwind) переписан на Comisio 2.0 без изменений бизнес-логики. Использованы shared primitives: `PageHead` (crumbs + title + inline `StatusBadge` для этапа/типа/probability + subtitle + `GlassControlCluster` actions), `KpiStrip × KpiCube` (4 ячейки), `StatusBadge` (для тонов этапа/типа/результата показа), `NoticeBanner` (вместо custom error/notice div). Добавлено ~160 строк новых `.de-*` token-based feature CSS правил в `deals.css` (`.de-shell`, `.de-tabs/.de-tab.is-active`, `.de-input/.de-textarea` с accent focus-ring, `.de-summary-card`, `.de-rent-card`, `.de-task-row/.de-task-check.is-done`, `.de-showing-row`, `.de-history-row`, `.de-stage-btn.is-active`, `.de-rent-action-btn` с `is-positive`/`is-negative` intent-вариантами, `.de-loading`). **Поведение байт-в-байт сохранено**: все `dealsApi.*` вызовы с теми же payload-shape, `statusFromStage` mapping, `window.prompt('Причина отказа')` и `confirm('Удалить сделку?')`, `ScheduleShowingModal` (уже на ModalShell от 1B), 5 tabs (overview/tasks/showings/history/documents), 6 rent actions. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.** Validation: backend 406/406, gateway 31/31, builds clean; CSS bundle +6 kB, JS bundle −3.7 kB (raw Tailwind заменён на компактные token-классы). Файлы: `DealEditPage.tsx` (полный rewrite), `deals.css` (+~160 строк). | architecture | P1 | ✔️ done (2026-06-02) |
| BL-116 | CLIENT-EDIT-POLISH-1 ✅ done 2026-06-02 — legacy `ClientEditPage` (397 строк raw Tailwind с **6 хардкод-литералами `[#2D5BFF]`** + custom avatar gradient `from-[#9CB2FF] to-[#4F6BFF]` + хардкод rose/amber/sky/violet/emerald тонами для status/source badges) переписан на Comisio 2.0 без изменений бизнес-логики. Использованы shared primitives: `PageHead` (crumbs + title с inline `StatusBadge` для статуса и источника + subtitle phone/email/status + `GlassControlCluster` actions; 3-dot menu заменён на explicit «Удалить» danger-button — функционально эквивалентно), `KpiStrip × KpiCube × 4` (Статус / Бюджет / Сделки / Ближайший этап), `StatusBadge` (status tones: Hot→rose, Warm→amber, Cold→slate, Closed→green; source tones: Telegram/ЦИАН→cyan, Авито→accent, Рекомендация→amber, Звонок→violet, CRM→slate), `NoticeBanner` (вместо custom error блока). Добавлено ~140 строк новых `.ce-*` token-based feature CSS правил в `clients.css` (`.ce-shell`, `.ce-tabs/.ce-tab.is-active`, `.ce-aside-card`, `.ce-avatar` с token-based gradient `var(--c-accent)` + `var(--c-accent-2)`, `.ce-info-row`/`.ce-info-label`/`.ce-info-value`, `.ce-tg-link`, `.ce-link-btn` + `is-tg` cyan вариант, `.ce-input/.ce-textarea` + `.is-readonly`, `.ce-deal-row/.ce-deal-stage/.ce-deal-amount`, `.ce-comment-row`, `.ce-history-row/.ce-history-dot` accent-token, `.ce-empty`, `.ce-loading`). **Поведение байт-в-байт сохранено**: все `clientsApi.*` + `dealsApi.getAll` вызовы с теми же payload-shape, `?mode=edit` URL search-param toggle, `addComment` timestamp format `[stamp] text`, `isTechnicalEmail` email-validation, phone preservation для `tg:`-prefixed контактов, `tg://`/`tel:` deeplinks, `CreateDealModal` integration с `defaultClientId`, 3 tabs (deals/comments/history), `confirm` сохранён. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений.** Validation: backend 406/406, gateway 31/31, builds clean; CSS bundle +5.3 kB (201.13 → 206.40 kB), JS bundle −0.87 kB (956.22 → 955.35 kB). Файлы: `ClientEditPage.tsx` (rewrite ~397 → ~509 строк), `clients.css` (+~140 строк). | architecture | P1 | ✔️ done (2026-06-02) |
| BL-117 | PROPERTY-EDIT-POLISH-1 ✅ done 2026-06-03 — legacy `PropertyEditPage` (563 строки raw Tailwind с 5 `blue-Tailwind` references + hero `bg-gradient-to-br from-blue-100 via-slate-100 to-indigo-100` + хардкод `STATUS_BADGES` Tailwind-strings + `bg-emerald-500` activity dot + `bg-white` page bg) переписан на Comisio 2.0 без изменений бизнес-логики. Использованы shared primitives: `PageHead` (crumbs + title с inline `StatusBadge` для статуса и типа объекта + subtitle тип/статус/цена + `GlassControlCluster` actions back/edit/import/delete), `KpiStrip × KpiCube × 4` (Цена / Площадь / Цена за м² / Фото), `StatusBadge` (status tones: draft→slate, active→green, reserved→amber, sold→slate, archived→slate; type → accent), `NoticeBanner` (consolidated notice/error/importNotice с автотоном). Добавлено ~180 строк новых `.pe-*` token-based feature CSS правил в `properties.css` (`.pe-hero-card`/`.pe-hero` с token gradient placeholder, `.pe-hero-meta` glass overlay, `.pe-aside-card`/`.pe-status-grid`/`.pe-status-btn.is-active`, `.pe-stat`, `.pe-tabs/.pe-tab.is-active`, `.pe-overview-card`/`.pe-card-title`/`.pe-detail-row`, `.pe-avito-card` композит с `.pe-avito-connected`/`.pe-avito-publication`/`.pe-avito-stats-grid` (green-token для подключённого), `.pe-edit-card` glass shell, `.pe-photos-grid`/`.pe-photo-tile` responsive 2→3→4 col, `.pe-activity-list`/`.pe-history-row`/`.pe-history-dot.is-success`, `.pe-activity-hint`, `.pe-empty`, `.pe-loading`). **Поведение байт-в-байт сохранено**: все `propertiesApi.*` + `avitoApi.*` вызовы с теми же payload-shape; **photos mapping** `photos.map((p) => ({ storagePath: p.storagePath, publicUrl: p.publicUrl }))` в `handleSubmit` И `handleStatus` — байт-в-байт; 4 tabs (overview/edit/photos/activity); `?avitoConnected=1`/`?avitoError` URL OAuth-redirect; все Avito-flows (connect/disconnect/publish/sync/stats/import); `confirm` сохранён; **PropertyForm не тронут** (обёртка `.pe-edit-card` стилизована, props контракт сохранён); **PhotoUpload не тронут** (внутри PropertyForm). **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / PropertyForm / PhotoUpload изменений.** Validation: backend 406/406, gateway 31/31, builds clean; CSS bundle +5.3 kB (206.40 → 211.72 kB), JS bundle −2.16 kB (955.35 → 953.19 kB). Файлы: `PropertyEditPage.tsx` (rewrite ~563 → ~573 строки), `properties.css` (+~180 строк). | architecture | P1 | ✔️ done (2026-06-03) |
| BL-118 | MOBILE-PASS-1 ✅ done 2026-06-03 (audit-only) — системный mobile audit всего полированного `/app/*` surface на 390/430/768 px. Метод: code inspection + targeted CSS scans + browser devtools simulation; real-device QA отложен к follow-up. Артефакт: [`ai-workspace/qa/mobile-pass-1-report.md`](../qa/mobile-pass-1-report.md). Baseline `npm run predeploy:local` ✅ (backend 406/406, gateway 31/31, builds clean). Покрыты: App shell (PASS), ModalShell + 10 модалов (PASS code-level), Dashboard (PASS), Clients (PASS), ClientEditPage (PASS), Deals (PARTIAL — kanban work-by-design horizontal scroll), DealEditPage (PASS), Tasks (PARTIAL — touch targets), Properties (PASS), PropertyEditPage (PASS), Calendar (PARTIAL — week view horizontal scroll), Integrations (PASS), Settings (PASS), Auth (PARTIAL — dual brand block), Mini App (NOT TESTED). **0 P0 находок.** P2: tasks 24×24 touch targets ниже WCAG 44×44 (M1); auth dual brand block на 390 (M2); Vite >500 kB warning (M6). P3: kanban hint (M3); calendar week scroll cue (M4); dashboard drag-drop docs (M5). NOT TESTED real-device: iOS virtual keyboard (M7), PhotoUpload native picker (M8), Spotlight mobile (M9). DEFERRED: Telegram Mini App theme migration (M10). Recommended order: MOBILE-FIX-1A (BL-119) → AUTH-VISUAL-POLISH-1 (BL-120, parallel) → real-device QA → MOBILE-FIX-1B → PERF-1 → TELEGRAM-MINIAPP-POLISH-1. **0 runtime изменений в этом блоке.** | qa | P1 | ✔️ done (2026-06-03 audit) |
| BL-119 | MOBILE-FIX-1A ✅ done 2026-06-03 — закрыты M1 + M3 + M5 из MOBILE-PASS-1 одним низкорисковым CSS-only batch. **M1 (P2):** `.tk-act-btn` mobile size 24×24 → 36×36 + radius 8px + actions gap 4px внутри существующего `@media (max-width: 639px)` в `tasks.css` (теперь align с WCAG 2.5.5). Desktop 26×26 и SVG icon 13×13 не тронуты. **M3 (P3):** новый class `.dk-kanban-hint` в `deals.css` — mobile-only (`display: none` default → `display: block` на `<1024px`); markup в `DealsKanbanPage.tsx` рендерит copy «Проведите вбок, чтобы увидеть все этапы.» только когда `viewMode === 'kanban' && pipelineFilter === 'rent'` (sales-layout не имеет horizontal-scroll). **M5 (P3):** grip handle получил explicit `hidden lg:block` (раньше de-facto через `group-hover` который не fires на touch); новый class `.dash-mobile-hint` в `dashboard.css` (`display: block` на <1024px) показывает «Перестановка блоков удобнее на компьютере. На телефоне блоки отображаются в оптимальном порядке.» **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений; 0 изменений в task/kanban/drag-drop логике; 0 новых зависимостей.** Validation: backend 406/406, gateway 31/31, builds clean; CSS 211.72 → 212.24 kB (+0.5 kB), JS 953.19 → 953.64 kB (+0.45 kB). Файлы: `tasks.css`, `deals.css`, `dashboard.css`, `DealsKanbanPage.tsx`, `DashboardPage.tsx`. | qa+impl | P1 | ✔️ done (2026-06-03) |
| BL-120 | AUTH-VISUAL-POLISH-1 ✅ done 2026-06-03 — закрыт M2 (P2) из MOBILE-PASS-1 одним CSS-only fix-ом. Добавлен `@media (max-width: 639px)` блок в `frontend/src/features/auth/auth.css`: `.auth-layout { grid-template-columns: 1fr; }` + `.auth-brand { display: none; }` + `.auth-form { padding: 24px 16px; min-height: 100vh; }`. На <640px aside-блок (logo + 42px h1 + benefits list + `.auth-next-step` + social-proof, суммарно ~600px вертикали) скрыт, форма видна сверху. Card-внутренний mini-brand (`<span>comisio</span>` + `<h1>Вход</h1>`/`<h1>Регистрация</h1>`) — единственный brand-идентификатор на мобайле. Затронуты: **LoginPage** + **RegisterPage**. ForgotPasswordPage + ResetPasswordPage не affected (centered Tailwind card без aside). **0 JSX-изменений** во всех 4 auth pages, **0 backend / Prisma / auth controller / service / validators / JWT / cookies / hashing / reset-flow изменений**. Все стабильные backend error codes (EMAIL_TAKEN / INVALID_CREDENTIALS / RESET_TOKEN_INVALID / RESET_TOKEN_EXPIRED / VALIDATION_ERROR / SERVER_ERROR) и `getApiErrorCode`/`describeXxxError` helpers из AUTH-UX-1 — preserved байт-в-байт (verified 16 references). AUTH-UX-1 hints («Забыли пароль?», «Уже есть аккаунт? Войти») — без изменений. Validation: backend 406/406, gateway 31/31, builds clean; CSS 212.24 → 212.38 kB (+0.14 kB — один media query block), JS 953.64 kB unchanged. Файл: `auth.css` (+~10 строк). Pre-existing `text-blue-600` Link hover states (5 hits в 4 auth-pages) — carry-over tech debt, out of scope per ТЗ; возможно AUTH-LINKS-POLISH-1 отдельно. | qa+impl | P1 | ✔️ done (2026-06-03) |
| BL-121 | MOBILE-FIX-1B (audit-only / code-deep review) 🔍 partial done 2026-06-03 — real-device session **не выполнена** (нет доступа к реальным устройствам); вместо этого проведён глубокий code-deep review всех NOT TESTED областей MOBILE-PASS-1 (M7 ModalShell+keyboard, M8 PhotoUpload, M9 Spotlight) + Mini App scope. Артефакт: [`ai-workspace/qa/mobile-real-device-qa-report.md`](../qa/mobile-real-device-qa-report.md) (~310 строк). Baseline `npm run predeploy:local` ✅. **0 runtime изменений** (per spec default). **Главная находка — U1 (P1, CODE-CONFIRMED):** PhotoUpload remove ✕ button (`PhotoUpload.tsx:126-132`) использует `opacity-0 group-hover:opacity-100` — на touch `group-hover` не fires → кнопка удаления фото невидима на iPhone/Android. Точно тот же паттерн что MOBILE-FIX-1A починил для M5 dashboard grip. **Не требует device verification — fix очевиден.** Hypotheses (требуют device): K1 (P1) ModalShell `92vh` не учитывает iOS virtual keyboard; U2 (P2) no `capture` attr; U3 (P2) `URL.createObjectURL` без revoke; S1 (P2) Spotlight same vh issue; U4 (NOT TESTED) HEIC upload; S2 (NOT TESTED) Spotlight tap; M10 (DEFERRED) Mini App. Recommended order: BL-123 MOBILE-FIX-1B.2-trim (fast-track U1 fix без device) → PERF-1 (parallel) → real-device session → BL-124 MOBILE-FIX-1B.1 (K1 dvh) + BL-125 MOBILE-FIX-1B.3 (S1) после device. | qa | P1 | 🔍 partial (2026-06-03) |
| BL-123 | MOBILE-FIX-1B.2-trim ✅ done 2026-06-03 — закрыт **U1 (P1 code-confirmed)** из MOBILE-FIX-1B report: PhotoUpload `PhotoUpload.tsx:126-135` remove ✕ button className change `opacity-0 group-hover:opacity-100` → `opacity-100 lg:opacity-0 lg:group-hover:opacity-100` — кнопка теперь видна на touch (<1024px), hover-reveal сохранён на desktop. Same pattern что MOBILE-FIX-1A применил для M5 dashboard drag-grip и `.dash-onboarding-dismiss`. Размер 20×20 → 32×32 (WCAG 2.5.5 incremental). Position `-top-1.5 -right-1.5` → `-top-2 -right-2` для визуального баланса. Glyph `text-xs` → `text-sm`. Добавлен `shadow-sm` + `aria-label="Удалить фото"`. **PhotoUpload контракт сохранён байт-в-байт**: `UploadedPhoto` interface, props (`photos`/`onChange`/`maxPhotos`/`maxSizeMb`), `removePhoto`/`uploadFiles`/`handleFiles` handlers, storage mapping `{storagePath, publicUrl}`, drag-drop, validation, consumers (`CreatePropertyModal:73`/`PropertyEditPage`) — ничего не тронуто. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth изменений; 0 изменений в propertiesApi payload.** Validation: backend 406/406, gateway 31/31, builds clean; CSS 212.54 → 212.61 kB (+0.07 kB — длиннее className), JS 953.82 → 953.88 kB (+0.06 kB — длиннее className + aria-label). Файл: `PhotoUpload.tsx` (1 line change). | qa+impl | P1 | ✔️ done (2026-06-03) |
| BL-124 | MOBILE-FIX-1B.1 — после real-device QA: ModalShell mobile bottom-sheet `max-height: 92vh` → `92dvh` (K1 hypothesis из MOBILE-FIX-1B report); `.cm-shell-body max-height` тоже. iOS Safari 15.4+ supports `dvh`. Требует device verification для confirmation + check iOS target version. | qa+impl | P1 | ⬜ todo (после device session) |
| BL-125 | MOBILE-FIX-1B.3 — после real-device QA: Spotlight mobile virtual keyboard fix (S1 hypothesis — possibly same dvh swap). + S2 verification (touch result-row tap). + targeted fix для M9. | qa+impl | P2 | ⬜ todo (после device session) |
| BL-122 | MOBILE-FIX-1C ✅ done 2026-06-03 — закрыт M4 (P3) из MOBILE-PASS-1 одним CSS-only fix-ом + минимальным JSX в WeekView. Добавлен новый class `.cal-week-hint` в `calendar.css` (`display: none` default, `display: block` в существующем `@media (max-width: 639px)`) + в `WeekView.tsx` обёрнут return в Fragment + добавлен `<p className="cal-week-hint" role="note">Проведите вбок, чтобы увидеть всю неделю.</p>` как первый sibling **перед** `.cal-week-shell` (НЕ внутри shell — shell имеет fixed `height: 640px` flex column, hint внутри сжал бы time grid). Месячный view не рендерит hint (markup живёт в WeekView). **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / calendar logic / event generation / view switch / CreateEventModal / GoogleSyncModal изменений.** Pre-existing `bg-blue-500`/`bg-blue-400` в `utils.ts` priority color map (3 hits) — carry-over tech debt, NOT introduced; out of scope per ТЗ («не редизайнить Calendar»). Optional fade affordance (TASK 4) пропущен per spec — text hint достаточен. Validation: backend 406/406, gateway 31/31, builds clean; CSS 212.38 → 212.54 kB (+0.16 kB), JS 953.64 → 953.82 kB (+0.18 kB). Файлы: `calendar.css` (+~12 строк), `WeekView.tsx` (Fragment wrap + 3-line `<p>`). | qa+impl | P3 | ✔️ done (2026-06-03) |
| BL-126 | PERF-1 ✅ done 2026-06-03 — route-level frontend code splitting в `frontend/src/router/index.tsx` для закрытия **M6 (P2)** из MOBILE-PASS-1 (pre-existing Vite `Some chunks are larger than 500 kB` warning, baseline 953.88 kB single chunk). 18 page imports переведены на `React.lazy(() => import('@/features/.../...'))` + helper `lazyRoute(element)` оборачивает каждый lazy `element` в `<Suspense fallback={<RouteFallback />}>`. `RouteFallback` — простой spinner с `role="status"` + `aria-live="polite"` + `aria-label="Загрузка раздела"` (Russian). **Lazy (18):** DashboardPage, ClientsListPage/New/Edit, DealsKanbanPage/New/Edit, PropertiesListPage/New/Edit, CalendarPage, TasksPage, SettingsPage, IntegrationsPage, AdminPage, TelegramLayout + 5 `/tg/*` страниц. **Eager:** LandingPage (public landing, first paint), 4 auth страницы (Login/Register/Forgot/Reset — entry path, тонкие), DashboardLayout (app shell, parent route), AppSectionPage (wrapper для inline placeholder-routes Reports/Help/Notifications). **Контракт сохранения:** все route paths × 28 идентичны; `PrivateRoute`/`AdminRoute` guards без изменений; page exports не редактировались (все `export default` сохранены); `DashboardLayout` shell не тронут; API клиенты, auth store, бэкенд, Prisma, AI ledger, Telegram bot, EU gateway — **нулевые изменения**; никаких новых зависимостей (`React.lazy` + `Suspense` — stdlib React 19); `vite.config.ts` не тронут. **Build result:** main chunk **953.88 → 581.71 kB (−372 kB, −39%)**; gzip **258.40 → 175.49 kB (−83 kB, −32%)**; 22 отдельных route chunk-а (AdminPage 60.74 kB, DashboardPage 37.28 kB, SettingsPage 30.30 kB, PropertiesListPage 22.22 kB, DealEditPage 21.01 kB, DealsKanbanPage 18.07 kB, CalendarPage 17.92 kB, PropertyEditPage 16.43 kB, TasksPage 14.63 kB, ClientNewPage 14.53 kB, ClientEditPage 14.07 kB, IntegrationsPage 13.39 kB + 10 более мелких); CSS 212.61 → 212.66 kB (+0.05 kB фон RouteFallback); HTML +0.32 kB (Vite добавил `<link rel="modulepreload">` для main chunk). **Vite warning остаётся** — main всё ещё 581.71 kB > 500 kB лимита (vendor: React + react-dom + react-router-dom + axios + i18next + react-i18next + zod + react-hook-form + zustand ≈ 400–450 kB raw; app shell: Landing + 4 auth + DashboardLayout + shared comisio primitives + utils + i18n ≈ 130–180 kB raw). Routes-level split не может сжать main ниже этого уровня — эти модули обязаны быть eager. Warning **не fatal** — predeploy passed. **PERF-2 кандидат (BL-127):** `build.rollupOptions.output.manualChunks` для выделения vendor chunk-а в `vite.config.ts`. Source scans: `rg "from '@/features/.+/pages/" frontend/src/components frontend/src/features` empty — нет cross-feature page imports. Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean. Файл: `frontend/src/router/index.tsx` (полная переписка структуры импортов, без логики). **Closes M6** (улучшено: warning остаётся, но 953→581 kB — meaningful reduction). | impl | P2 | ✔️ done (2026-06-03) |
| BL-127 | PERF-2 ✅ done 2026-06-03 — vendor manualChunks split в `frontend/vite.config.ts` для устранения остаточного Vite >500 kB warning после PERF-1 (main 581.71 kB). Добавлен `build.rollupOptions.output.manualChunks` блок с id-based matching по `/node_modules/<pkg>/`. **3 vendor группы:** `react-vendor` (react + react-dom + react-router-dom + react-router + scheduler), `forms-vendor` (react-hook-form + @hookform/resolvers + zod), `i18n-vendor` (i18next + react-i18next). Axios + zustand остались в main — маленькие, везде используются. Recharts — dead code (не импортируется), tree-shaken out. Порядок проверок важен: react-router-dom перед react-dom перед react чтобы избежать substring-collisions. **Build result (vs post-PERF-1):** Main `index` **581.71 → 193.93 kB (−387 kB, −67%)**; gzip **175.49 → 54.84 kB (−120 kB, −69%)**; `react-vendor` 247.76 kB / gzip 78.58 kB; `forms-vendor` 99.81 kB / gzip 29.68 kB; `i18n-vendor` 47.81 kB / gzip 15.61 kB; 22 route chunks из PERF-1 unchanged; CSS unchanged; HTML +0.25 kB (modulepreload links). **Vite >500 kB warning УСТРАНЕН** — largest chunk react-vendor 247.76 kB. **Cumulative PERF-1+PERF-2: main 953.88 → 193.93 kB (−80%); gzip 258.40 → 54.84 kB (−79%).** Vendor chunks cacheable отдельно — repeat visitors при деплое новой версии app-кода грузят только обновлённый index (~55 kB gzip) + page chunk вместо всех 580+ kB; критично для slow networks. **Контракт сохранения:** plugins / alias / server / preview не тронуты; chunkFileNames / chunkSizeWarningLimit не добавлены (избегаем over-engineering); package.json без изменений; router/index.tsx с PERF-1 lazy логикой полностью сохранён; никаких изменений в page компонентах, API клиентах, auth store, AI ledger, Telegram bot, EU gateway, Prisma, backend, dependencies. Validation: backend 406/406, gateway 31/31, builds clean, **no warning**. Файл: `frontend/vite.config.ts` (+~32 строки `build.rollupOptions.output.manualChunks` блок). **Closes M6 fully.** | impl | P2 | ✔️ done (2026-06-03) |
| BL-128 | REAL-DEVICE-QA-1 — реальная физическая mobile QA session на iPhone (iOS Safari 17+) и Android (Chrome Mobile) с верификацией hypothesises из MOBILE-FIX-1B audit: **K1** (ModalShell `92vh` под iOS virtual keyboard — footer уходит), **U2** (capture attr для direct camera), **U3** (URL.revokeObjectURL memory leak), **U4** (HEIC photo upload), **S1** (Spotlight `100vh`/`11vh` под keyboard), **S2** (Spotlight result-row touch), **M10** (Telegram Mini App real WebView visual sanity после TELEGRAM-MINIAPP-POLISH-1), **Landing real mobile sanity** (после LANDING-POLISH-1). **🟡 prep-only progress 2026-06-03:** создан `ai-workspace/qa/real-device-qa-1-report.md` (~250 строк) — honest NOT-TESTED disclosure для всех device rows + baseline validation passed (backend 406/406, gateway 31/31, builds clean, no Vite warning) + code-level cross-check гипотез (static observations подтвердили: K1 modals.css `92vh` не менялся, U2 PhotoUpload без `capture`, U3 без `revokeObjectURL`, U4 HEIC не в accept, S1 Spotlight `11vh` padding в layout.css) + **step-by-step чеклист** (Section 10, ~80 step items по категориям: iPhone Safari / Android Chrome / Telegram Mini App iOS / Telegram Mini App Android / iPad). **Owner explicitly approved** approach «honest checklist + NOT TESTED» — не fabrication false-positive test results. **0 runtime changes** в этой prep-сессии. **BL-128 остаётся ⬜ OPEN** — требуется реальная QA-сессия на физических devices для верификации каждой гипотезы; после прохождения чеклиста — заполнить Section 5/6/7/9 (results+findings) в том же документе → создать MOBILE-FIX-REAL-1A (BL-141, K1) / 1B (BL-142, U2/U3/U4 PhotoUpload) / 1C (BL-143, S1/S2 Spotlight) / TELEGRAM-MINIAPP-FIX-1 (BL-144) / LANDING-MOBILE-FIX-1 (BL-145) как targeted fix blocks. | qa | P1 | ⬜ OPEN (prep-doc done 2026-06-03; реальное device-тестирование требует owner action) |
| BL-141 | MOBILE-FIX-REAL-1A — после REAL-DEVICE-QA-1 device-теста: если K1 confirmed (footer ModalShell уходит под iOS keyboard) → replace `max-height: 92vh` / `calc(92vh - 140px)` в `frontend/src/styles/modals.css:600,604` на `92dvh` / `calc(92dvh - 140px)`. iOS Safari 15.4+ поддерживает `dvh`. Возможно fallback `92dvh, 92vh` для старых. Проверить minimum iOS target version в product. | qa+impl | P1 | ⬜ todo (после BL-128) |
| BL-142 | MOBILE-FIX-REAL-1B — после REAL-DEVICE-QA-1 device-тестов: PhotoUpload mobile improvements. (U2) Добавить `capture="environment"` для quick-camera flow ИЛИ отдельная "Take photo" button рядом с "Choose file". (U3) Добавить `URL.revokeObjectURL` при удалении фото из массива + cleanup на unmount (`useEffect` cleanup). (U4) Если confirmed HEIC отклоняется — добавить `image/heic,image/heif` к `accept`; возможно server-side conversion если нужна consistent storage format. **PhotoUpload контракт preserve** — props/handlers/storage mapping без изменений. | qa+impl | P2 | ⬜ todo (после BL-128) |
| BL-143 | MOBILE-FIX-REAL-1C — после REAL-DEVICE-QA-1 device-тестов S1/S2: Spotlight mobile fixes. (S1) Если confirmed что `padding: 11vh` в `.spotlight-overlay` пушит input под keyboard → swap на `dvh` или explicit `bottom` positioning. (S2) Если touch tap не fires на result rows → check pointer-events / touch-action / event handler. | qa+impl | P2 | ⬜ todo (после BL-128) |
| BL-144 | TELEGRAM-MINIAPP-FIX-1 — после REAL-DEVICE-QA-1 теста M10 в реальном Telegram WebView (iOS+Android, Light+Dark themes): targeted fixes если найдены WebView-specific issues. Возможные scope: `window.Telegram.WebApp.colorScheme` reactivity, `themeParams` API integration с `--accent` token, safe-area для Telegram-specific bottom bar, viewport overflow, accent color binding. | impl | P2 | ⬜ todo (после BL-128) |
| BL-145 | LANDING-MOBILE-FIX-1 — после REAL-DEVICE-QA-1 теста Landing на real mobile (после LANDING-POLISH-1 token migration): targeted fixes если найдены mobile-specific issues. Возможные scope: hero CTA stack tightening, pricing card mobile breakpoints, FAQ touch targets, header nav hamburger, scroll anchor offsets. **Copy не менять** (только visual/responsive). | impl | P3 | ⬜ todo (после BL-128) |
| BL-146 | ADMIN-AI-FINANCE-QA-1 ✅ done 2026-06-03 — comprehensive QA admin AI Finance layer (owner money-control audit). **Architecture mapped:** backend `ai-credits.service.ts` (547 lines — single financial ledger: spendAiCredits/refundAiCredits/grantMonthlyCredits/grantPurchasedCredits/updateLedgerProviderUsage) + `adminAiFinance.service.ts` (288 lines — admin read-only: getAiFinanceSummary/getAiFinanceUsage/getAiFinanceCsvRows/buildCsvContent + pure helpers buildWhere/csvEscape/buildCsvRow); 3 admin routes `/api/admin/ai-finance/{summary,usage,export.csv}` все защищены двойным guard (`authMiddleware` router-level + `isAdminMiddleware` per-route); frontend `AdminAiFinanceSection.tsx` (519 lines — 7 KPI cards: totalRequests/successCount/totalProviderCostRub/totalCoinsCharged/**avgCostRubPerSuccess**/avgDurationMs/grossMarginPercent + filters + paginated table + CSV button с legacy fallback). **Backend endpoint QA:** 3 endpoints, все double-guarded (no ownership bypass); date filters parameterized (no SQL injection); pagination clamped (pageSize 1-100, page ≥1, DoS-safe); pure DTO responses (Decimal→Number via serializeRow); try/catch с generic Russian error message (no stack trace leak). **CSV export QA:** 17 columns (id/createdAt/userId/userEmail/userName/actionType/provider/model/inputTokens/outputTokens/cachedInputTokens/providerCostUsd/providerCostRub/durationMs/callStatus/creditsDelta/creditsBalanceAfter); forbidden fields verified absent (test L175-180: prompt/rawText/messageContent/apiKey/secret/key/password — ANTHROPIC_API_KEY никогда не серилизуется); csvEscape handles comma/quote/newline/null correctly; UTF-8 safe (русские имена test L97); numeric not localized; null fields → empty cells (no NaN/undefined). **Frontend UI QA:** legacy null rows через единый `isLegacy = callStatus == null` guard → `<LegacyCell>` («нет данных») для provider/model/tokens/cost/duration/status columns; user column drawer trigger via `onOpenUser(userId)`; filters preserved при pagination; CSV button uses current filter scope; empty/loading/error states present; **no fake data, no console.log/alert/href=#/dead handlers** (scan empty); frontend CSV download (`api/admin.ts:83-95`) uses `URL.revokeObjectURL` after click — **no memory leak** (contrast с PhotoUpload BL-142 future fix). **AI ledger invariants coverage:** `ai-ledger.contract.test.ts` 29 tests lock all 5 mutation paths (spend/refund/monthly_grant/topup/updateLedgerProviderUsage) shape + Decimal precision + anti-race updateMany + transaction wrapping + audit log discipline; combined с `adminAiFinance.service.test.ts` (35 tests) + `ai-credits.service.test.ts` (22 tests) = **86 tests** покрывают AI ledger/finance layer; **no coverage gap identified**. **Source scans:** `rg console.log|alert|href=#|window.confirm|window.prompt` в admin frontend — empty; `rg ANTHROPIC|DATABASE_URL|process.env.\w*KEY|SECRET|TOKEN` в admin frontend — empty (no secret references); `rg rawText|prompt|messageContent` в adminAiFinance.service — only 1 comment hit «// CSV export (no prompts, no secrets)»; `rg isAdminMiddleware` в admin routes — confirmed на каждом route. **0 P0/P1/P2 findings.** **2 P3 cosmetic findings** (НЕ bugs, future candidates): **F1** CSV `createdAt` через `String(date)` locale-dependent `Date.toString()` (e.g. "Wed Jun 03 2026 10:00:00 GMT+0000 (UTC)"), не ISO 8601; existing test L87 prescribes current behavior — **намеренный выбор** (accountant может прочесть либо формат) — future BL-147 ADMIN-AI-FINANCE-CSV-ISO-1 если accountant prefers ISO; **F2** `getAiFinanceCsvRows` hardcoded `take: 10_000` silently truncates без UI warning при больших экспортах; current production volume ниже cap — future BL-148 ADMIN-AI-FINANCE-CSV-LIMIT-1 (chunked download / UI warning / date-range chunking) when volume approaches cap. **Validation:** backend tests **406/406** pass, EU gateway HMAC 31/31 pass, backend build clean, frontend build clean **no Vite warning** (PERF-1+PERF-2 preserved), `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅. **0 runtime/backend/Prisma/AI ledger/Telegram/auth/payload/dependency изменений** в этом QA-first блоке. Артефакт: `ai-workspace/qa/admin-ai-finance-qa-1-report.md` (~340 строк, 12 sections). **Admin AI Finance layer production-ready** для owner reliance (ledger correctness через 86 tests, admin endpoint security через двойной guard, CSV safety через no-secrets verification + escaping tests, UI graceful fallback для legacy rows). | qa | P2 | ✔️ done (2026-06-03) |
| BL-147 | ADMIN-AI-FINANCE-CSV-ISO-1 (new F1 candidate из ADMIN-AI-FINANCE-QA-1) — swap `csvEscape(date)` поведение с `String(d)` (locale-dependent `Date.toString()`) на `d.toISOString()` для machine-readable consistency. Простой change: `adminAiFinance.service.ts:86` либо в `buildCsvRow`, либо в `csvEscape`; обновить existing test L87 `csvEscape(d) === String(d)` → `csvEscape(d) === d.toISOString()`. **Требует UX decision от accountant** — нужен ли ISO формат для CSV consumers (BI tools / accountant Excel templates) или текущий human-readable формат проще читать. Если ISO confirmed — 5-line change + test update. **Не P0/P1/P2** — accountant может работать с обоими форматами. | impl | P3 | ⬜ todo (future, requires accountant input) |
| BL-148 | ADMIN-AI-FINANCE-CSV-LIMIT-1 (new F2 candidate из ADMIN-AI-FINANCE-QA-1) — `getAiFinanceCsvRows` имеет hardcoded `take: 10_000` (line 275) который silently truncates большие экспорты без UI warning. Current production AI usage volume ниже cap, но через 6-12 месяцев на growth scale — actual risk truncation без warning. **Three options для решения:** (1) UI warning в AdminAiFinanceSection — после CSV download если `total > 10_000`, показать notice «Экспортированы первые 10 000 строк из {total}; используйте фильтр по датам для polного экспорта»; (2) chunked download — backend streams CSV в multiple requests, frontend склеивает; (3) date-range chunking в UI — admin pre-selects date ranges под 10k cap. Recommend option (1) первым (минимальный change, immediate value). Revisit когда production volume приближается к 5,000+ ledger rows/month. **Не P0/P1/P2 сейчас** — premature optimization без actual hit на cap. | impl | P3 | ⬜ todo (future, monitor volume) |
| BL-129 | AUTH-LINKS-POLISH-1 ✅ done 2026-06-03 (в SMALL-VISUAL-TOKEN-CLEANUP-1 batch) — pre-existing `text-blue-600 hover:underline` Link styles в 4 auth-pages заменены. **Изменения:** new `.auth-link` class в `auth.css` (~11 строк: `color: var(--c-accent)`, `font-weight: 600`, hover underline, active opacity 0.85, transition 120ms ease). **5 callsites updated:** LoginPage.tsx (forgot-password + signup links via replace_all), RegisterPage.tsx (login link), ForgotPasswordPage.tsx (resend button + back-to-login link). ResetPasswordPage.tsx — без изменений (нет text-blue Link hits). **Контракт сохранения:** auth submit/error/redirect — без изменений; AUTH-UX-1 hints (showForgotHint rose-styled forgot link, EMAIL_TAKEN suggestion в RegisterPage) — preserved; error code handling (`getApiErrorCode`/`describeXxxError`) — без изменений; form submit + redirect logic — без изменений; user-facing copy — без изменений. CSS +0.04 kB (только `.auth-link`); 0 JS impact. 0 backend/auth controller/Prisma/dependency изменений. | impl | P3 | ✔️ done (2026-06-03) |
| BL-130 | CALENDAR-COLORS-POLISH-1 ✅ done 2026-06-03 (в SMALL-VISUAL-TOKEN-CLEANUP-1 batch) — pre-existing `bg-blue-500` (medium priority), `bg-blue-400` (inquiry deal status), и fallback `bg-blue-500` в `frontend/src/features/calendar/utils.ts` заменены на `bg-[var(--c-accent)] text-white` через arbitrary Tailwind values. Другие категориальные Tailwind anchors (`bg-red-500`/`bg-orange-400`/`bg-yellow-400`/`bg-green-500`/`bg-slate-400`/`bg-purple-500`/`bg-amber-500`) preserved — это semantic event categories, не привязанные к бренду. **Изменения:** 3 string swaps в `PRIORITY_COLORS.medium` + `DEAL_STATUS_COLORS.inquiry` + `eventColor()` fallback; добавлен explanatory comment про reasoning (только blue replaced, semantic anchors preserved). **Контракт сохранения:** calendar event logic / priority/status semantics / GoogleSync behavior / CreateEventModal / view switch / API calls — все без изменений; event rendering string-map architecture unchanged (только values updated). 0 backend/Prisma/dependency изменений. | impl | P3 | ✔️ done (2026-06-03) |
| BL-137 | FORM-TOKENS-POLISH-1 ✅ done 2026-06-03 (новый mini-block обнаруженный в SMALL-VISUAL-TOKEN-CLEANUP-1 audit) — заменены 11 active hits `focus:ring-blue-500` / `focus:border-blue-300 focus:ring-blue-50` в форменных компонентах на token-based equivalents: `focus:ring-[var(--c-accent)]` / `focus:border-[var(--c-accent)] focus:ring-[var(--c-accent-soft)]`. **Затронуты 6 файлов:** `components/ui/Input.tsx` (shared form primitive, 1 hit), `components/ui/Select.tsx` (shared form primitive, 1 hit), `features/properties/components/PropertyForm.tsx` (1 textarea), `features/deals/components/DealForm.tsx` (1 inputClass constant используется across all DealForm fields), `features/clients/components/ClientForm.tsx` (1 textarea), `features/properties/components/CreatePropertyModal.tsx` (7 inputs via replace_all). **Контракт сохранения:** all form validation / field lists / state / submit payloads / redirects — без изменений; shared Input/Select primitive props API — unchanged; CreatePropertyModal API call (propertiesApi.create + photos mapping) — байт-в-байт; PhotoUpload — не тронут; modal behavior — unchanged. 0 backend/Prisma/AI ledger/dependency изменений. | impl | P3 | ✔️ done (2026-06-03) |
| BL-138 | LANDING-POLISH-1 ✅ done 2026-06-03 — last major visual-token debt closed. Публичная `features/landing/LandingPage.tsx` (984 строки) переведена с hardcoded brand hex literals на token-based equivalents через arbitrary Tailwind values (`bg-[var(--c-accent)]` / `text-[var(--c-accent)]` / `border-[var(--c-accent)]` / `bg-[var(--c-accent-soft)]` / `from-[var(--c-accent-2)] to-[var(--c-accent)]`). **~40 hits replaced via 6 replace_all + 2 targeted Edits:** `bg-[#2D5BFF]` × ~12 (primary CTA buttons, kanban demo tone column, logo squares, ✓ bullets, badges, hover-progress bars), `text-[#2D5BFF]` × ~10 (kicker labels, brand text, accent words in headlines, plan price, FAQ open state), `border-[#2D5BFF]` × ~5 (featured plan card border, FAQ open border, hover card border, kanban card drag border, step border-t), `hover:bg-[#1f43c7]` × 2 → `hover:opacity-90` (hover-darker accent variant — base теперь token), `bg-[#E6ECFF]` × ~4 → `bg-[var(--c-accent-soft)]` (soft accent pills, icon containers, feature icon bg), avatar gradient `from-[#C4CDF5] to-[#2D5BFF]` → token gradient (`from-[var(--c-accent-soft)] to-[var(--c-accent)]`), hero CTA section gradient `bg-[linear-gradient(135deg,#1a3fc7_0%,#2D5BFF_60%,#4d77ff_100%)]` → token-based gradient (`var(--c-accent-2)` + `var(--c-accent)` stops). **6 carry-overs documented:** (1) hero section line 480 `bg-[radial-gradient(...,#DEE6FF_0%,transparent_60%),linear-gradient(180deg,#EEF1F8_0%,#F4F6FB_100%)]` — single brand-tinted `#DEE6FF` stop interleaved с pure neutrals; isolated swap нарушил бы color harmony complex multi-stop gradient; требует coordinated landing neutral palette decision; defer to potential `LANDING-NEUTRAL-PALETTE-1` future. (2-6) **5 inline SVG infographic chart attributes** (lines 706-727): `<defs><linearGradient><stop stopColor="#2D5BFF" stopOpacity="0.28">`, `<stop stopColor="#2D5BFF" stopOpacity="0">`, `<path stroke="#2D5BFF">`, `<g fill="#fff" stroke="#2D5BFF">`, `<circle fill="#2D5BFF">`. **SVG attributes не поддерживают CSS variables напрямую** (только через `currentColor` + parent CSS, требует structural rewrite); это illustrated chart artwork (analytics revenue line visualization), не UI chrome. Documented как technical carry-over; potential future `LANDING-SVG-INFOGRAPHIC-1` если illustrative chart будет redesigned. **Pure neutral hex не тронуты:** `#F4F6FB` (section bg neutral, used в 3+ places + hero linear-gradient stop), `#EFF2F8` (hero border-b), `#E6E9F0` (card borders × 2), `#F1F3F8` (muted plan item bg), `#EEF1F8` (hero linear-gradient stop), `#8A93A6` (FAQ + text gray) — все pure neutrals, не brand accent; замена требует отдельной decision на landing neutral palette tokens. **Контракт сохранения:** все CTA destinations `to="/auth/login"` (1) + `to="/auth/signup"` (2 callsites, lines 471 + 905) — без изменений; section anchor IDs (`#features`, `#kanban`, `#pricing`, `#faq`) — без изменений; nav anchor links — без изменений; copy / marketing text / заголовки / descriptions — без изменений; layout / grid / flex structure / responsive classes (`md:`, `lg:`) — без изменений; component structure (sections, KanbanColumn demo с dragging state, FAQ details/summary, pricing cards, hero CTA grid) — без изменений; dragging demo state (`card.dragging` для "Пентхаус Якиманка") — без изменений; pricing tiers (`plan.featured`, `plan.price`, `plan.items`) — без изменений; auth flow / routing / global tokens / dependencies / backend / Prisma / AI ledger / Telegram bot / EU gateway — нулевые изменения; LandingPage **остаётся eager-loaded в main bundle** (PERF-1 router config keeps landing eager — public landing first-paint). **Source scans:** `rg #2D5BFF frontend/src/features/landing` returns 5 hits — все SVG attrs (documented deferrals); `rg href=\"#\"|alert\(|console\.log` empty; `rg to=\"/auth/(login|signup)\"` 3 hits preserved. **Build:** CSS 216.16 → **215.32 kB (−0.84 kB)** — Tailwind JIT больше не emit unused `#2D5BFF` arbitrary values (только в landing были still consumed); main `index` 197.87 → **198.25 kB (+0.38 kB)** — `var(--c-accent)` строки немного длиннее `#2D5BFF` literals (LandingPage eager-bundled в main shell per PERF-1). Net total **−0.46 kB**. No Vite warning. Validation: backend 406/406, gateway 31/31, builds clean. **Block 2.4 VISUAL-BUG-PASS-1 окончательно закрыт** — все visual-token cleanup blocks завершены: AUTH-LINKS ✅ + CALENDAR-COLORS ✅ + FORM-TOKENS ✅ + router spinner ✅ + ADMIN ✅ + DEAL-STAGE-PALETTE ✅ + LANDING ✅. Файл: `LandingPage.tsx` (~40 className/style brand-hex swaps, no copy/layout/CTA changes). | impl | P3 | ✔️ done (2026-06-03) |
| BL-139 | ADMIN-POLISH-1 ✅ done 2026-06-03 (в ADMIN-TOKEN-POLISH-1 batch) — admin section (`features/admin/AdminPage.tsx` + `AdminUserBillingDrawer.tsx` + `AdminAiFinanceSection.tsx`) ~11 active hits `bg-blue-100`/`text-blue-600`/`text-blue-700`/`bg-blue-50`/`border-blue-100`/`from-blue-200 to-blue-600`/`bg-blue-500` заменены на arbitrary-value Tailwind tokens. **AdminPage.tsx (6 swaps):** planBadgeClass `pro` tone + Kpi tone map `blue:` + tenant avatar gradient `bg-gradient-to-br from-blue-200 to-blue-600` → `from-[var(--c-accent-soft)] to-[var(--c-accent)]` + table plan pill `bg-blue-50 text-blue-600` + dashboard chart bars `bg-blue-500/100` (normal-tier + base) + callout box `border-blue-100`. **AdminUserBillingDrawer.tsx (4 swaps):** planBadgeClass `pro` + usage bar `bg-blue-500` (normal tier; рядом с `bg-rose-400/bg-amber-400` для warning tiers preserved) + 2× action button `border-blue-200 bg-blue-50 px-3 py-1.5 text-[12px] font-bold text-blue-700 transition hover:bg-blue-100` → `border-[var(--c-accent-soft)] bg-[var(--c-accent-soft)] text-[var(--c-accent)] hover:opacity-80` (via replace_all). **AdminAiFinanceSection.tsx (1 swap):** KPI tone map `blue:` `bg-blue-50 text-blue-600` → token equivalent. **Контракт сохранения:** admin route guards (`isAdminMiddleware` backend + `AdminRoute` frontend component) — без изменений; `isAdmin` checks — без изменений; admin API calls (`adminApi.access/getTenants/getUsers/getAccess/getBilling/getAiFinance/getSupport`) — без изменений; AI Finance calculations (`adminAiFinance.service.ts` provider cost, revenue estimate via `AI_COIN_SELL_PRICE_RUB`, exchange rate `AI_USD_RUB_RATE`) — без изменений; CSV export logic (`adminAiFinanceApi.exportCsv`) — без изменений; user drawer billing/access/preferences/usage behavior — без изменений; tenant table filters/pagination — без изменений; other categorical Tailwind anchors (slate/amber/violet/emerald/rose) preserved. 0 backend/Prisma/AI ledger/Telegram/auth/payload/dependency изменений. | impl | P3 | ✔️ done (2026-06-03) |
| BL-140 | DEAL-STAGE-PALETTE-1 ✅ done 2026-06-03 (в ADMIN-TOKEN-POLISH-1 batch) — `features/deals/constants.ts` SALES_COLUMNS `offer` stage + RENT_COLUMNS `documents` stage `dot: 'bg-blue-600', badge: 'bg-blue-600 text-white'` (2 hits) → `dot: 'bg-[var(--c-accent)]', badge: 'bg-[var(--c-accent)] text-white'`. `features/deals/pages/DealsKanbanPage.tsx:424` `SHOWING_RESULT_STYLES.offer: 'bg-blue-100 text-blue-700'` (1 hit) → `bg-[var(--c-accent-soft)] text-[var(--c-accent)]`. **Semantic consistency check:** `deals/constants.ts:85-98` `STAGE_COLORS` map уже использует `cm-tone-accent` для `offer` и `documents` stages — kanban-column палитра теперь aligned с semantic accent (raw Tailwind blue была inconsistency, не новая дизайн-решение). Other stage colors (slate для inquiry/new_lead, amber для viewing, emerald для closed/move_in, rose для cancelled/rejected, cyan для call, violet для thinking, indigo для contract) — **preserved**, не нужен coordinated redesign всех ~12 stages поскольку только blue был отклонением. **Контракт сохранения:** stage IDs/labels — байт-в-байт; `statusFromStage()` mapping — без изменений; deal pipeline behavior — без изменений; drag-drop persistence — без изменений; CreateDealModal stage pills (consume SALES/RENT_COLUMNS) — visually consistent (теперь accent для offer/documents); DealsKanbanPage filters/view switch — без изменений; SHOWING_RESULT semantics — preserved (только visual color для `offer`); other SHOWING_RESULT_STYLES entries (planned/liked/not_liked/thinking) — не тронуты. 0 backend/Prisma/dependency изменений. | impl | P3 | ✔️ done (2026-06-03) |
| BL-131 | CONFIRM-DIALOG-ADOPTION-1 ✅ done 2026-06-03 — global migration `window.confirm()` callsites → `<ConfirmDialog>` primitive (был экспортирован из ARCH-REFACTOR-1B без adoption; теперь adopted). **Audit найдено 13 callsites** в product code; **12 replaced**: PropertiesListPage:139 (delete property), TasksPage:323 (delete task), ClientsListPage:170 (delete client), PropertyEditPage:199 (delete property с фото), SettingsPage:306 (delete team member) + :332 (revoke API key) + :358 (disconnect Telegram), IntegrationsPage:102 (disconnect Avito) + :161 (revoke Telegram), ClientEditPage:227 (delete client), DealsKanbanPage:308 (delete deal), DealEditPage:325 (delete deal). **1 DEFERRED** в новый **BL-136 CONFIRM-DIALOG-ADOPTION-1B**: DealEditPage:307 `window.prompt('Причина отказа')` — материально отличается от confirm replacement (требует text-input modal с empty-string handling, null/cancel handling, validation, async flow integration с quickActionSaving). Comment в коде обновлён с reference на 1B. **Pattern per callsite:** existing handler split на `requestX(id?)` (set state) + `confirmX(id?)` (existing body); state — `pendingDeleteId: string|null` для list pages (PropertiesListPage/TasksPage/ClientsListPage/DealsKanbanPage), `confirmDeleteOpen: boolean` для edit pages (PropertyEditPage/ClientEditPage/DealEditPage), discriminated union для multi-action pages (SettingsPage — `{kind:'member'\|'apiKey'\|'telegram', id?} \| null` + единая ConfirmDialog с derived title/description/confirmLabel/onConfirm; IntegrationsPage — `'avito' \| 'telegram' \| null`). Existing loading flags (`deletingId`/`isDeleting`/`isSubmitting`/`telegramLoading`/`avitoDisconnecting`/`saving`) reused для ConfirmDialog `loading={...}`; double-submit guard через `disabled={loading}` уже в primitive. **Контракт сохранения:** все 12 delete/revoke/disconnect API calls (`propertiesApi.delete`/`tasksApi.delete`/`clientsApi.delete`/`dealsApi.delete`/`settingsApi.deleteTeamMember`/`settingsApi.revokeApiKey`/`telegramApi.revoke`/`avitoApi.disconnect`) — байт-в-байт; payloads без изменений; success notices ('Объект удалён', 'Задача удалена', 'Клиент удалён', 'Сделка удалена', 'Авито отключён', 'Telegram отключён', 'Telegram отвязан') — без изменений; success navigations (`/app/dashboard/clients`, `/app/properties`, `/app/deals`) — без изменений; error handlers (setError/showToast) — без изменений; stopPropagation на delete buttons сохранён. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / payload / dependency / route changes.** Mobile: ConfirmDialog inherits bottom-sheet от ModalShell на mobile; footer buttons (`cm-action ghost` + `cm-spacer` + `cm-action danger`) wrap корректно через flex. Nested не вводится — ConfirmDialog рендерится как sibling rest of page. **Build:** CSS unchanged 216.53 kB (reused existing `.cm-action ghost/primary/danger` + `.cm-spacer`); 9 page chunks +0.3 до +1.16 kB (SettingsPage largest +1.16 — 3 confirms + discriminated union); main `index` 197.23 → 197.91 kB (+0.68 kB — ConfirmDialog hoisted в main shell поскольку 9 chunks share). Total ~+5.8 kB. No Vite warning. Validation: backend 406/406, gateway 31/31, builds clean. **Source scan after:** `rg window.confirm|confirm\(` — zero product-code hits; только JSDoc reference в ConfirmDialog primitive (intended) + deferred prompt в DealEditPage:307 (documented). | impl | P3 | ✔️ done (2026-06-03) |
| BL-136 | CONFIRM-DIALOG-ADOPTION-1B ✅ done 2026-06-03 — last `window.prompt('Причина отказа')` в `frontend/src/features/deals/pages/DealEditPage.tsx:308` (rent reject flow) заменён на inline ModalShell-based text-input modal. **Подход:** local ModalShell в DealEditPage (single callsite — не выделять reusable `<TextPromptDialog>` пока не появится 2-й use case). **Изменения:** +`ModalShell` import (из `@/components/comisio`), +2 useState (`rejectDialogOpen: boolean` + `rejectReason: string`), `runRentAction()` reject-branch теперь early-returns после `setRejectReason('') + setRejectDialogOpen(true)` без window.prompt, новый `confirmReject()` async handler extracts existing API-call body байт-в-байт (`dealsApi.rentAction(id, {action:'reject', reason: rejectReason.trim() || 'Отказ арендатора'})` + applyDeal + setNotice + close modal + clear input), новый `<ModalShell>` JSX рядом с ConfirmDialog в render. **Empty handling preserved:** `rejectReason.trim() || 'Отказ арендатора'` — same fallback что был. **Modal content:** title «Причина отказа», subtitle «Укажите короткую причину, чтобы сохранить контекст по сделке. Можно оставить пустым — сохраним стандартную причину.», `.dm-field` с label «Комментарий», textarea (id="reject-reason-input", rows 4, maxLength 500, placeholder «Например: клиент выбрал другой объект», disabled во время save), footer «Отмена» (cm-action ghost) + cm-spacer + «Сохранить отказ» (cm-action danger, autoFocus, shows «…» when saving), onClose guard `if (quickActionSaving === 'reject') return` — backdrop/ESC не закрывают modal во время API-call (double-submit + lost-state protection). **Контракт сохранения:** `dealsApi.rentAction` payload/signature без изменений; `quickActionSaving` reused для loading + double-submit guard; other rent actions (`schedule_showing`/`showing_liked`/`thinking`/`ready_deposit`/etc.) идут через тот же `runRentAction()` без диалога — не тронуты; ConfirmDialog primitive + ModalShell + ConfirmDialog из 1-А unchanged. **0 backend / Prisma / AI ledger / Telegram bot / EU gateway / auth / payload / dependency / route / business-logic изменений.** Mobile: ModalShell auto bottom-sheet inherits через `styles/modals.css` media queries; textarea full-width; footer flex-wrap. Source scan after: `rg window.confirm|confirm\(|window.prompt|prompt\(` — only JSDoc reference в ConfirmDialog primitive + new explanatory comment в DealEditPage:300 (mentions window.prompt в documentation капасити, не call). **Zero native browser dialogs в product code.** Build: CSS unchanged 216.53 kB (reused `.dm-field/.dm-input/.cm-action/.cm-spacer`); DealEditPage chunk 21.45 → 22.83 kB (+1.38 kB — ModalShell + textarea + 2 handlers); main `index` unchanged 197.91 kB (ModalShell shared). No Vite warning. Validation: backend 406/406, gateway 31/31, builds clean. **CONFIRM-DIALOG-ADOPTION (1 + 1B) полностью закрыт** — 13/13 native dialogs replaced. | impl | P3 | ✔️ done (2026-06-03) |
| BL-132 | NEW-PAGES-POLISH-1 ✅ done 2026-06-03 — 3 legacy `/new` страницы полированы до Comisio 2.0. **Reachability audit findings:** ClientNewPage — **active** (5+ UI-links: FAB, ClientsListPage header + empty, DealsKanbanPage empty, TgDashboardPage, DashboardPage); DealNewPage — **effectively orphaned** (FAB всегда передаёт `onCreateDeal` callback из DashboardLayout, fallback path unreachable; reachable только direct URL); PropertyNewPage — **orphaned** (нет ни одного UI-link; всё через `CreatePropertyModal`). **(1) ClientNewPage** (438 строк raw Tailwind с 6× `[#2D5BFF]` literals + raw `bg-rose-500/amber-500/sky-500/slate-400` status-dots + custom `border-[#2D5BFF]` focus rings) — full rewrite (~310 строк) на `PageHead` (crumbs «CRM › Клиенты › Новый» + title + subtitle) + `GlassControlCluster` (Отмена + Сохранить клиента) + `NoticeBanner` для server errors + `StatusBadge` (reuse `STATUS_TONE` из constants) для status indicator + новый `.cn-*` namespace в clients.css (~225 строк): `.cn-page/.cn-grid` (1fr/360px responsive), `.cn-shell` glass card, `.cn-fields` (2-col responsive), `.cn-input-shell` с focus-ring `var(--c-accent)` + error state `var(--c-rose)`, `.cn-textarea`, side aside «Прогресс» (live counter required-полей) + «Дальше» (3 numbered steps), mobile breakpoints 1100px (1-col grid) и 640px (compact padding). **Валидация байт-в-байт сохранена** (regex для phone/email/budget/notes 500 chars); payload `{fullName, phone, email, status, budget|null, notes|null}` без изменений (`clientType/leadSource/utm` остаются display-only); success `navigate('/app/dashboard/clients', {state:{notice:'Клиент создан'}})` без изменений; cancel `navigate('/app/dashboard/clients')` без изменений. **(2) DealNewPage** (43 строки, tiny shell + shared DealForm) — light shell rewrite (~65 строк) с `PageHead` + back-button `GlassControlCluster` + новый `.dn-page/.dn-shell` (~25 строк в deals.css); **DealForm НЕ тронут** (277 lines, shared with DealEditPage); dealsApi.create / props / success navigate байт-в-байт. **(3) PropertyNewPage** (53 строки, tiny shell + shared PropertyForm + PhotoUpload) — light shell rewrite (~75 строк) с `PageHead` + back-button + новый `.pn-page/.pn-shell` (~25 строк в properties.css); **PropertyForm + PhotoUpload НЕ тронуты** (209 lines + dependency); propertiesApi.create + photos mapping (`photos.map((p) => ({storagePath, publicUrl}))`) байт-в-байт. **Контракт сохранения:** все 3 API calls + payloads + validation + redirects + cancel button без изменений; backend, Prisma, AI ledger, Telegram bot, EU gateway, auth — нулевые изменения; route paths без изменений; никаких новых dependencies; PhotoUpload / DealForm / PropertyForm / Avito flows / CreatePropertyModal / CreateDealModal / ClientForm — нулевые изменения. **Build:** CSS 214.49 → **216.53 kB** (+2.04 kB combined `.cn-*`/`.dn-*`/`.pn-*`); ClientNewPage chunk 14.53 → **12.02 kB (−2.51 kB net saving)** — raw Tailwind заменён на shorter token classes; DealNewPage chunk 6.77 → 7.25 kB (+0.48 kB PageHead+GlassControlCluster imports); PropertyNewPage chunk 1.34 → 1.85 kB (+0.51 kB same); main `index` 197.19 → 197.23 kB (+0.04 kB negligible). Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warnings. **Comisio 2.0 visual standard теперь покрывает 100% authenticated `/app/*` страниц** (Dashboard, Clients list/new/edit, Deals kanban/new/edit, Properties list/new/edit, Tasks, Calendar, Settings, Integrations, Admin). | architecture | P3 | ✔️ done (2026-06-03) |
| BL-133 | TELEGRAM-MINIAPP-POLISH-1 ✅ done 2026-06-03 (code-level / no real-device QA) — closes M10 из MOBILE-PASS-1. Frontend-only, scope строго ограничен `/tg/*` surface. **Audit findings:** 5 страниц + TelegramLayout; главный visual cliff — **12 hardcoded `#2D5BFF` literals** разбросаны по 5 файлам + 1 spinner border-color literal — бренд-инконсистенция с уже существующим `--accent` legacy Telegram token (`#2563eb` light / `#3b82f6` dark в `tokens.css`). Legacy Telegram tokens (`--bg-primary/--bg-secondary/--bg-tertiary/--text-primary/--text-secondary/--text-tertiary/--accent/--accent-soft/--info-soft/--warning-soft/--border-default`) **должны остаться** per AGENTS.md spec («Do NOT touch Telegram legacy tokens — Telegram Mini App still consumes them»). TelegramLayout (19 lines) уже корректный: `minHeight: '100dvh'` + `paddingBottom/Top: env(safe-area-inset-*)` + legacy tokens — не тронут. **Изменения:** **NEW** `frontend/src/features/telegram/telegram.css` (~85 строк) с scoped `.tg-*` namespace: `.tg-primary-btn` (replaces `inline-flex h-12 rounded-xl bg-[#2D5BFF] shadow-[0_4px_14px_-4px_rgba(45,91,255,0.5)] text-[14px] font-semibold text-white` pattern; default 48px height для WCAG 2.5.5 touch target) + `.tg-primary-btn-sm` (40px variant для inline retry buttons); `.tg-accent-square` (base accent-colored logo container) + `.tg-accent-square-lg` (64×64, rounded-18, для auth page logos) + `.tg-accent-square-md` (44×44, rounded-12, для dashboard header); `.tg-spinner` (replaces `border-[3px] border-slate-200 border-t-[#2D5BFF]`; token-based border + border-top + `@keyframes spin`). Все колоры через `var(--accent)` + `color-mix(in oklab, var(--accent) 55%, transparent)` для shadow — auto-adapts на Telegram theme switches. Wired в `index.css` import chain после settings.css. **Per-file replacements (12 total):** TgAuthPage 6 swaps (3× logo square `tg-accent-square tg-accent-square-lg` + 2× CTA `tg-primary-btn tg-primary-btn-sm` + 1× spinner `tg-spinner`), TgDashboardPage 2 swaps (1× header logo `tg-accent-square tg-accent-square-md` + 1× retry `tg-primary-btn tg-primary-btn-sm`), TgNotLinkedPage 1× CTA `tg-primary-btn`, TgClientPage 1× CTA `tg-primary-btn`, TgDealPage 1× CTA `tg-primary-btn`. **Контракт сохранения:** TelegramLayout (safe-area + 100dvh + legacy tokens) — не тронут; Telegram WebApp init data handling в TgAuthPage (`window.Telegram?.WebApp?.initData`, `tg.ready()`, `tg.expand()`, `tg.close()`) — без изменений; auth fetch `/api/auth/telegram-miniapp` + redirect logic (`/tg/dashboard` ↔ `/tg/not-linked`) — без изменений; `useAuthStore.setAuth` — без изменений; Diagnostics block в TgAuthPage (`window.Telegram` presence checks) — без изменений; все API calls (analyticsApi, dealsApi, tasksApi, aiApi) — без изменений; loading/error states в TgAuthPage (3 states: loading/not_in_telegram/error) и TgDashboardPage (Skeleton + allFailed error block) preserved; все legacy Telegram tokens preserved per AGENTS.md; route paths × 28 идентичны; 0 backend/Prisma/Telegram bot runtime/EU gateway/AI ledger/auth middleware/payloads/dependencies изменений. Main `/app/*` shell — не тронут. **Source scans clean:** `rg #2D5BFF frontend/src/features/telegram --glob '*.tsx'` — zero hits; `window.confirm/prompt` в telegram — zero; bad patterns (alert/console/href=#) — zero. **Real-device Telegram Mini App QA НЕ выполнена** — code-level visual cliff fix; physical Tg WebView тест (требует реального Telegram аккаунта с привязанным CRM, открытия Mini App через `/tg` бот команду, visual sanity check на iOS+Android Telegram в Light+Dark themes, verification что `--accent` token цепляется к Telegram themeParams) — остаётся в **REAL-DEVICE-QA-1** (BL-128) вместе с M10 и hypotheses K1/U2/U3/U4/S1/S2. **Build:** CSS 216.53 → 216.81 kB (+0.28 kB `.tg-*` namespace); 5 Tg chunks net **−1.07 kB JS saving** (token-классы короче inline literals; TgAuthPage largest saving −0.47 kB за счёт 6 replacements); TelegramLayout unchanged 0.37 kB; main `index` unchanged 197.91 kB. Total net −0.79 kB. No Vite warning. Validation: backend 406/406, gateway 31/31, builds clean. Файлы: `telegram.css` (NEW), `index.css` (+1 import), 5 `.tsx` files (className swaps). | impl | P2 | ✔️ done (2026-06-03, code-level) |
| BL-134 | PROPERTY-RELATED-DEALS-1 ✅ done 2026-06-03 — PropertyQuickView показывает связанные сделки для выбранного объекта. **Strategy decision: Option C (client-side filter)** для consistency с ClientQuickView pattern (`features/clients/components/ClientQuickView.tsx:55-66` уже использует `dealsApi.getAll().filter(d => d.clientId === client.id)` — established convention для related entities в QuickView). Zero backend changes; dataset bounded user ownership (~tens-to-hundreds deals per realtor); single fetch не создаёт DoS risk. **Изменения в `frontend/src/features/properties/components/PropertyQuickView.tsx`:** +3 imports (`useEffect`, `Deal` type, `STAGE_COLORS`/`STAGE_LABELS_COMPACT` из `features/deals/constants`, `dealsApi` из `api/deals`, `formatMoney` из `utils/money`); +4 useState (`relatedDeals: Deal[]`, `dealsLoading: boolean`, `dealsError: boolean`, `dealsReloadKey: number`); useEffect (depends on `[property.id, dealsReloadKey]`) с `active` cleanup flag — `dealsApi.getAll()` → `.filter(d => d.propertyId === property.id)` → setRelatedDeals; setLoading/setError gating; новая «Связанные сделки» section между metrics grid и details list с tally в title (`(N)`); loading state «Загружаем сделки…», error state «Не удалось загрузить сделки.», empty state «По этому объекту пока нет сделок.»; filled state — `.pqv-deal-list` с up to `RELATED_LIMIT = 5` deals в `<button>` rows (title from `deal.title || deal.client?.fullName || 'Сделка'` + sub `deal.client?.fullName + expectedCloseDate` + `<StatusBadge>` через `STAGE_COLORS[stage]` + `STAGE_LABELS_COMPACT[stage]` + amount через `formatMoney(deal.amount)` если >0); `+ ещё N` hint если `relatedTotal > 5`; click row → новая `openDeal(dealId)` callback (по аналогии с `openFull`) → `onClose() → navigate(/app/deals/:id)`. **CreateDealModal `onCreated` теперь:** `setCreateDealOpen(false) + setDealsReloadKey((k) => k + 1)` → triggers useEffect refetch → новая сделка появляется в списке без full page reload. **CSS `frontend/src/features/properties/properties.css` +~80 lines `.pqv-deal-*` namespace:** `.pqv-deals-empty` (italic muted, 8px vertical padding) + `.pqv-deals-empty-err` (rose color override, no italic), `.pqv-deal-list` (flex column, gap 6px), `.pqv-deal-row` (button: glass-hi bg + border + hover → accent border + accent-soft bg, transition 120ms), `.pqv-deal-main` (flex column ellipsis), `.pqv-deal-title` / `.pqv-deal-sub` (ellipsis truncation на overflow), `.pqv-deal-meta` (status + amount, no shrink), `.pqv-deal-amount` (12px bold ink-2), `.pqv-deals-more` (muted hint). **Контракт сохранения:** PropertyCard click → PropertyQuickView (unchanged); edit action `<Link>` stopPropagation → PropertyEditPage (unchanged); delete button + ConfirmDialog (unchanged); CreateDealModal `defaultPropertyId` flow (unchanged; только `onCreated` теперь triggers refetch — additive); other `dealsApi.getAll()` consumers (DealsKanbanPage, ClientQuickView, DashboardPage, etc.) — unchanged; deal create/update payloads — unchanged; ownership/auth — unchanged (backend `listDeals(userId)` already filters); **0 Prisma schema/migration changes**; **0 backend changes** (Strategy C); **0 route path changes**; **0 dependencies**; **0 deal pipeline business logic changes**. STAGE_COLORS / STAGE_LABELS_COMPACT reused (already token-based `cm-tone-*` strings из ADMIN-TOKEN-POLISH-1). **Bundle:** CSS 215.32 → 216.43 kB (+1.11 kB `.pqv-deal-*`); PropertiesListPage chunk 27.62 → 29.55 kB (+1.93 kB related-deals fetch + render + Deal type + constants imports; PropertyQuickView bundled в PropertiesListPage chunk per PERF-1 lazy split); main `index` unchanged 198.25 kB. No Vite warning. Validation: backend 406/406 (unchanged — 0 backend changes), gateway 31/31, builds clean. **Object-centered CRM flow strengthened** — object → deals → clients → showings/tasks pipeline теперь visible inside QuickView (bidirectional с existing Client → related Deals из ClientQuickView). | impl | P3 | ✔️ done (2026-06-03) |
| BL-149 | PROPERTY-RELATED-DEALS-2-BACKEND-FILTER (new follow-up из PROPERTY-RELATED-DEALS-1) — если production scale вырастет beyond ~500 deals per realtor, current client-side filter (`dealsApi.getAll().filter(d => d.propertyId === property.id)`) станет heavy network call. Swap на server-side filter: (1) Backend `listDeals(userId, options?)` принимает optional `propertyId?: string` filter, добавляется в Prisma `where` clause `{ userId, ...(propertyId ? { propertyId } : {}) }` — additive, preserves ownership; (2) Backend tests: regression test что userId guard preserved when propertyId present, новый test для propertyId filter; (3) Backend controller reads `req.query.propertyId` (если existing pattern supports); (4) Frontend `dealsApi.getAll(params?: { propertyId?: string })` adds query param when provided; existing callers (DealsKanbanPage, ClientQuickView без params, DashboardPage без params) — unchanged backward-compatible; (5) PropertyQuickView swap to `dealsApi.getAll({ propertyId: property.id })` — no filter в memory. **Не P0/P1/P2 сейчас** — current production scale handles client-side fine. Revisit когда AI Finance / billing analytics показывает >5,000 ledger rows OR users complain about open-PropertyQuickView latency. | impl | P3 | ⬜ todo (future, monitor scale) |
| BL-135 | CREATE-DEAL-FROM-PROPERTY-1 ✅ done 2026-06-03 — small follow-up к PROPERTY-QUICKVIEW-1. **`CreateDealModal.tsx` extended:** новый опциональный prop `defaultPropertyId?: string` (по аналогии с `defaultClientId`); в load `useEffect` Promise.all clients+properties добавлен branch — если `defaultPropertyId` передан AND содержится в `propertiesRes.data`, выбирается preselected property + auto-fill amount из его price; иначе fallback на существующее поведение «first property selected». Dependency array `[defaultClientId]` → `[defaultClientId, defaultPropertyId]`. Никаких изменений в submit payload (используется existing `propertyId: propertyId \|\| null` field), validation (clientId required, propertyId optional), title-auto-fill (rent-only через selectedClient), rent-details, finance fields, или property select UI. **`PropertyQuickView.tsx` extended:** +1 import `CreateDealModal`, +1 `useState` для `createDealOpen`, Fragment wrap (`<>...</>`), новая кнопка «Создать сделку» в footer (между «Закрыть» и «Открыть карточку →»; стиль `dm-btn dm-btn-ghost` с border `var(--c-line-2)` + plus-icon — паттерн идентичен ClientQuickView), conditional render `<CreateDealModal defaultPropertyId={property.id} onClose={() => setCreateDealOpen(false)} onCreated={() => setCreateDealOpen(false)} />`. **Nested modal:** ModalShell module-level `modalStack` корректно обрабатывает topmost ESC/backdrop — паттерн уже работает с ClientQuickView → CreateDealModal в продакшене. PropertyQuickView остаётся открытой позади CreateDealModal. **Контракт сохранения:** существующие 4 callers `CreateDealModal` (`DashboardPage:1127`, `DealsKanbanPage:744`, `ClientEditPage:596`, `ClientQuickView:319`) — байт-в-байт; deals payload shape без изменений; никаких изменений в `dealsApi.create/clientsForSelect/propertiesForSelect`, PropertyCard, PropertyEditPage, CreatePropertyModal, PhotoUpload, propertiesApi, avitoApi, backend, Prisma, AI ledger, Telegram bot, EU gateway, auth, route paths, package.json, dependencies. State `createDealOpen` живёт внутри PropertyQuickView (не в PropertiesListPage) для consistency с ClientQuickView паттерном. **Build:** CSS unchanged 214.49 kB; PropertiesListPage chunk 26.89 → 27.25 kB (+0.36 kB); DealsKanbanPage 18.07 → 18.12 kB (effectively unchanged); main `index` 193.93 → 197.19 kB (+3.26 kB — **net win**: CreateDealModal теперь shared между 5 chunks → Rollup hoist-ит его в main shell вместо duplicate-bundling в каждом route chunk). Validation: `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ — backend 406/406, gateway 31/31, builds clean, no Vite warning (PERF-1+PERF-2 preserved). Файлы: `CreateDealModal.tsx` (+1 prop, +6 lines), `PropertyQuickView.tsx` (+1 import, +1 useState, Fragment wrap, +1 footer button, +1 conditional render). | impl | P3 | ✔️ done (2026-06-03) |
| BL-104 | PRODUCT-STRENGTH-AUDIT-1: Полный продуктовый аудит силы продукта (после refactor + QA) — конкуренты, фичи, конверсия onboarding, ретеншн, монетизация | product | P1 | 💡 idea — позже |
| BL-105 | SEO-BASE-1: SEO foundation — meta tags, sitemap.xml, robots.txt, OG-теги, structured data, Yandex Metrica, базовая семантика на лендинге | implementation | P2 | 📋 planned (после ARCH/QA core) |
| BL-106 | SEO-LANDING-TEMPLATE-1: Reusable SEO landing template — компонент `<SeoLanding>` с hero/features/pricing/faq slots, MDX или JSON-driven контент, единый layout для будущих landing-страниц | implementation | P2 | 📋 planned (после SEO-BASE-1) |
| BL-107 | SEO-PAGES-1: Первые 10 landing-страниц через SEO-LANDING-TEMPLATE-1 (по сегментам: новостройки / вторичка / коммерция / агентство / частный риэлтор / Москва / Петербург / ...) | implementation | P2 | 📋 planned |
| BL-108 | SEO-PAGES-2: Расширение до 30 landing-страниц — города + сегменты + сценарии использования; внутренние ссылки между страницами; sitemap update | implementation | P2 | 📋 planned (после SEO-PAGES-1) |
| BL-109 | REFERRAL-FOUNDATION-1: Архитектура реферальной программы — модель `Referral`/`ReferralRedemption` в Prisma, генерация кодов, tracking источника, защита от self-referral. Только архитектура и схема, без UI | architecture | P2 | 📋 planned |
| BL-110 | REFERRAL-MVP-1: Referral MVP — UI «Пригласи друга», личный код в Settings, страница приземления `/r/:code`, начисление Coins при регистрации приведённого, admin-обзор | implementation | P2 | 📋 planned (после REFERRAL-FOUNDATION-1) |

---

### BL-085 — ARCH-REFACTOR-1: Global architecture cleanup and maintainability checkpoint

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Миссия:**  
До финального крупного `dev → main` production rollout бета-версии — выполнить полный архитектурный обзор и очистку. Цель: реальный разработчик должен уметь открыть репозиторий, понять структуру, добавить кнопку, создать модал, добавить API-route, изменить поведение Telegram-бота — **не переписывая половину приложения**.

Это не косметическая уборка. Это инженерный safety checkpoint перед масштабированием.

**Когда выполнять:**  
После завершения основных фаз CRM-UX-1 (модалки, страницы, мобильный пас). Обязательно до следующего крупного `dev → main` rollout. Нельзя пропустить ради удобства.

**Предупреждение для агентов:**  
AI-assisted разработка на `dev` допустима и полезна для скорости. Но `main/prod` не должен получать крупный UI/product rollout, пока architecture debt не проверен. Не позволяй agent-созданному коду накапливаться в неподдерживаемое spaghetti.

**Область #1 — Frontend:**
- [ ] Аудит: AppShell, DashboardLayout, dashboard components, deals, clients, tasks/showings, SpotlightSearch, modal system
- [ ] Извлечь shared UI primitives в `frontend/src/components/ui/`: ComisioButton, ComisioCard, ComisioBadge, ComisioModal / ModalShell, ComisioInput, ComisioSelect, EmptyState, SectionHeader
- [ ] Feature components → `frontend/src/features/<feature>/components/`
- [ ] **Извлечь `CreateDealModal` из `DealsKanbanPage.tsx`** → `frontend/src/features/deals/components/CreateDealModal.tsx` (сейчас импортируется из page-файла в 3 других компонента)
- [ ] **Shared `<ModalShell>`** — объединить паттерн overlay/backdrop/Escape/stopPropagation, который сейчас дублирован в 5+ модалах (`DealQuickView`, `ClientQuickView`, `TaskQuickView`, `CreateDealModal`, `CreateTaskModal`)
- [ ] **`formatMoney`** — создать `frontend/src/utils/formatMoney.ts`; удалить 6+ inline копий
- [ ] **`isTechnicalEmail`** — удалить локальные копии в `ClientEditPage.tsx` и `SpotlightSearch.tsx`; использовать `formatContact.ts`
- [ ] Formatting helpers → `frontend/src/utils/` (formatMoney, formatPhone, timeAgo — не inline в page файлах)
- [ ] `index.css` — только токены, global utilities, app-level primitives. Убрать feature-specific стили в scoped modules
- [ ] Нет файлов >400-500 строк с mixed concerns. Разбить где нужно (`DealsKanbanPage` 1151 строк, `DashboardPage` 1107 строк — первоочередные)
- [ ] Новые модалы используют shared ModalShell/ComisioModal — не copy-paste
- [ ] **Backend validators / API contract drift** — добавить комментарий в каждый Zod schema файл указывающий связанные frontend типы; никогда не менять одну сторону без другой

**Область #2 — Backend:**
- [ ] Routes: thin — только чтение req + вызов сервиса + mapping ошибок
- [ ] Controllers: не содержат тяжёлую бизнес-логику
- [ ] Services: focused, testable, без дублирования
- [ ] Admin endpoints: все защищены `isAdminMiddleware`
- [ ] Ownership checks: явные и безопасные во всех data service методах
- [ ] Нет секретов в логах

**Область #3 — Prisma/DB:**
- [ ] Обзор организации схемы
- [ ] История миграций: нет деструктивных операций без одобрения
- [ ] Nullable/additive field patterns соблюдены
- [ ] Индексы достаточны
- [ ] Запрещено: migrate reset, DROP без одобрения, TRUNCATE без одобрения

**Область #4 — Telegram bot:**
- [ ] Env gotchas задокументированы и соблюдаются: `CRM_API_URL` включает `/api`, `CRM_APP_URL` указывает на frontend
- [ ] `NODE_OPTIONS=--dns-result-order=ipv4first` — documented and set
- [ ] `TELEGRAM_BOT_TOKEN` и `TELEGRAM_BOT_SECRET` — никогда не логируются
- [ ] Если бот молчит после редеплоя → drainPendingUpdates() by design + check logs

**Область #5 — EU AI Gateway:**
- [ ] RU backend использует gateway mode в production (`AI_PROVIDER_MODE=gateway`)
- [ ] `ANTHROPIC_API_KEY` — только на EU VPS, никогда в RU production env
- [ ] AI finance поля сохраняются во всех spend paths: provider, model, inputTokens, outputTokens, providerCostUsd/Rub, durationMs, callStatus
- [ ] Тесты AI cost accounting покрыты

**Область #6 — Deployment/env:**
- [ ] `dev` → staging; `main` → production — правила соблюдаются
- [ ] Домены: comisio.ru (primary), api.comisio.ru (backend), ai-gateway.evometr.ru (EU AI gateway)
- [ ] `app.comisio.ru` — не primary; primary = `https://comisio.ru`
- [ ] Нет hardcoded доменов в runtime коде — только env vars
- [ ] Push в `main` — только с explicit approval от product owner

**Область #7 — Tests и builds:**
- [ ] Все backend тесты pass (baseline 193)
- [ ] Frontend build clean (no errors; chunk-size warning pre-existing — acceptable)
- [ ] Нет скрытых broken scripts
- [ ] Явно задокументировать gap: отсутствующие тесты (frontend, e2e, gateway integration)

**Область #8 — Документация / agent context:**
- [ ] AGENTS.md отражает текущую архитектуру
- [ ] current-status.md актуален
- [ ] planning docs отражают что выполнено, что следующее, что нельзя трогать
- [ ] Все production gotchas задокументированы

**Область #9 — Security / maintainability review:**
- [ ] Нет секретов в логах
- [ ] Нет hardcoded production secrets
- [ ] Admin endpoints защищены
- [ ] Ownership checks сохранены
- [ ] Нет `telegram-...@rieltcrm.local` и аналогичных technical emails в user-facing UI
- [ ] `SpotlightSearch.tsx` и все client-facing отображения используют `formatClientSubtitle`

**Критерии приёмки:**
После ARCH-REFACTOR-1:
- Разработчик понимает структуру репо за 30 минут
- Добавление одной кнопки не требует переписывания страницы
- Добавление одного модала использует shared ModalShell primitive
- Добавление одного API route следует паттерну route/controller/service
- Добавление одного Prisma поля использует safe additive migration workflow
- Добавление одного Telegram bot behavior имеет чёткие env/API границы
- Добавление одного AI feature имеет чёткие gateway/cost/security границы
- Крупные файлы не являются mixed-responsibility гигантами
- Дублированная логика извлечена в helpers
- Docs отражают текущую реальность
- Тесты/builds pass

**Зависимости:** CRM-UX-1 (BL-081) основные фазы выполнены

**Связанные:** AGENTS.md секция ARCH-REFACTOR-1; product-roadmap ARCH-REFACTOR-1

---

---

## AI Workspace задачи

---

### BL-001 — Стратегия ребрендинга → Comisio

**Тип:** documentation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
Продукт публично будет называться Comisio / comisio.ru. Внутри кода всё остаётся
как RieltCRM — переменные, имена схем, пакетов, папок. Ребрендинг начинается
с маркетинга и UI-строк, не с кода.

**Что нужно создать:**

- [ ] `ai-workspace/decisions/rebrand-comisio.md`

**Содержимое файла должно включать:**

- [ ] Определение: Comisio — продуктовый бренд, не технический
- [ ] Что меняется в первую очередь:
  - UI-строки (заголовки, приветствия)
  - Telegram-бот: сообщение при подключении
  - Meta title / description
  - README
  - Лендинг
- [ ] Что НЕ меняется сейчас:
  - `package.json` name
  - папки `rielt_crm_mvp/`
  - имена переменных окружения
  - схема Supabase
  - внутренние идентификаторы
- [ ] Список конкретных строк которые нужно поменять и где они живут
- [ ] Правило: запрещён глобальный blind rename — только точечные изменения
- [ ] Создание task-файла для поэтапной реализации

**Промпт для создания файла:**
```
Прочитай AGENTS.md и ai-workspace/decisions/architecture-decisions.md (ADR-006).
Это задача только для документации.
Создай ai-workspace/decisions/rebrand-comisio.md согласно плану из BL-001 в backlog.md.
Не меняй ни одного runtime-файла.
```

**Связанные ADR:** ADR-006

---

### BL-002 — Снимок текущей архитектуры для AI-агентов

**Тип:** documentation  
**Приоритет:** P1  
**Статус:** ✔️ done — `ai-workspace/agent-training/current-architecture-snapshot.md` создан 2026-05-21  

**Контекст:**  
AI-агент приходящий в проект впервые тратит время на изучение структуры. Нужен
один файл который даёт полную картину: сервисы, домены, переменные, команды, риски.

**Что нужно создать:**

- [ ] `ai-workspace/agent-training/current-architecture-snapshot.md`

**Содержимое файла должно включать:**

- [ ] Схема сервисов (текстовая диаграмма)
- [ ] Frontend:
  - технологии, точка входа, порт в dev
  - команды: dev, build, preview
- [ ] Backend:
  - технологии, точка входа, порт
  - команды: dev, build, start
  - ключевые маршруты API
- [ ] Telegram-bot:
  - как работает (webhook vs polling)
  - как соединяется с backend
- [ ] База данных:
  - Prisma + PostgreSQL
  - Supabase legacy layer
  - что где хранится
- [ ] Домены и окружения:
  - production
  - staging (test.evometr.ru)
  - localhost
- [ ] Переменные окружения — список без значений
- [ ] Dockerfile / docker-compose: что делает каждый шаг
- [ ] Coolify deployment flow
- [ ] Интеграции: Avito, Telegram Bot API, Claude API
- [ ] Зоны риска: что нельзя трогать без понимания
- [ ] Известные ограничения / технический долг

**Промпт для создания файла:**
```
Прочитай AGENTS.md, backend/src/app.ts, Dockerfile, docker-compose.yml,
ai-workspace/decisions/architecture-decisions.md.
Это задача только для документации. Не меняй runtime-файлы.
Создай ai-workspace/agent-training/current-architecture-snapshot.md
согласно плану из BL-002 в backlog.md.
```

---

### BL-003 — Security checklist перед слиянием в main

**Тип:** documentation  
**Приоритет:** P1  
**Статус:** ✔️ done — `ai-workspace/security/pre-main-security-checklist.md` создан 2026-05-21  

**Контекст:**  
Несколько раз Docker build или TypeScript компиляция падали уже после деплоя.
Нужен повторяемый ручной checklist который выполняется до `git push origin main`.

**Что нужно создать:**

- [ ] `ai-workspace/security/pre-main-security-checklist.md`

**Содержимое файла должно включать:**

- [ ] Блок 1 — Git состояние:
  ```bash
  git status --short
  git diff --stat main...dev
  ```
  Что проверять: нет ли изменений в запрещённых файлах

- [ ] Блок 2 — Сборка:
  ```bash
  npm run build --workspace backend
  npm run build --workspace frontend
  npm ci
  ```

- [ ] Блок 3 — Тесты:
  ```bash
  npm test --workspace backend
  ```

- [ ] Блок 4 — Security checks (ручной ревью):
  - [ ] Auth изменения: authMiddleware, JWT, cookies
  - [ ] userId isolation: каждый DB-запрос фильтрует по userId?
  - [ ] Утечка токенов: access_token, refresh_token, feedToken в ответах?
  - [ ] Публичные эндпоинты без authMiddleware — намеренно?
  - [ ] Prisma/Supabase симметрия: обе ветки обновлены?
  - [ ] Telegram bot secret: hasBotAccess проверяется?
  - [ ] Avito feedToken: возвращается ли фронтенду?
  - [ ] Новые зависимости в package.json: зачем, не вредоносные?
  - [ ] Миграции: schema и lockfile закоммичены вместе?

- [ ] Блок 5 — Промпт для QA перед main:
  ```
  [Готовый промпт для ChatGPT — вставь git diff и попроси QA]
  ```

- [ ] Чек-лист Definition of Done перед merge

**Связанные ADR:** ADR-008

---

### BL-004 — Разбор реальных ошибок агентов

**Тип:** documentation / agent-training  
**Приоритет:** P2  
**Статус:** ✔️ done — `ai-workspace/agent-training/common-mistakes.md` создан 2026-05-21  

**Контекст:**  
Несколько реальных ошибок уже произошли в этом проекте. Их нужно задокументировать
чтобы не повторять и чтобы агенты учились на них.

**Что нужно создать:**

- [ ] `ai-workspace/agent-training/common-mistakes.md`

**Случаи для включения:**

- [ ] **node-cron не закоммичен в lockfile**
  - Что: `npm install node-cron` обновил `package-lock.json`, но файл не попал в коммит
  - Почему: `git add backend/package.json` без `git add package-lock.json`
  - Последствие: Docker `npm ci` падал с exit code 1
  - Профилактика + промпт

- [ ] **cookieParser после telegram routes**
  - Что: `cookieParser()` зарегистрирован на строке 117, telegram routes на строке 66
  - Почему: при рефакторинге порядка middleware агент не учёл зависимость
  - Последствие: все `/api/telegram/*` возвращали 401
  - Профилактика + промпт

- [ ] **tsc --noEmit vs tsc -b**
  - Что: `npx tsc --noEmit` прошёл без ошибок, `npm run build` (tsc -b) упал
  - Почему: разные tsconfig и поведение project references
  - Последствие: Docker build падал уже в Coolify
  - Профилактика: всегда запускать `npm run build`, не только `--noEmit`

- [ ] **git add . с лишними файлами**
  - Что: в git status были `??` файлы (.env.local, debug.log, артефакты)
  - Почему: промпт не запрещал `git add .`
  - Последствие: чувствительные данные едва не попали в репозиторий
  - Профилактика + промпт

- [ ] **Промпт без Forbidden → слишком много изменений**
  - Что: промпт «улучши сервис» без явного списка файлов
  - Почему: агент трогал всё что казалось ему «улучшаемым»
  - Последствие: 8 изменённых файлов вместо 1
  - Профилактика + промпт

---

---

## Product задачи

---

### BL-005 — Urgency-статусы клиентов: hot / warm / cold

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-22. 005a: `clients.service.ts` write isolation. 005b: `clientSubtitle` заменён реальными данными. Build: ✅ backend + frontend.  

**Контекст:**  
Сейчас у клиента есть поле `status: Hot | Warm | Cold | Closed`. Нужно сделать
urgency-статус более явным: вычисляемый или задаваемый вручную, с визуальным
индикатором в списке и карточке клиента.

**Что нужно сделать:**

- [ ] Определить: urgency вычисляемый (по давности контакта) или задаётся вручную?
- [ ] Backend: добавить поле или вычислять в сервисе (без schema change если возможно)
- [ ] Frontend: цветовой индикатор в ClientsListPage и ClientCard
- [ ] Фильтрация по urgency в списке клиентов
- [ ] Если вычисляемый — определить пороговые значения (например: hot < 2 дня, warm 2-7, cold > 7)

**Что НЕ менять:**
- существующее поле `status` — это отдельный статус (не urgency)
- Prisma schema — если можно вычислять на лету

**Связанные ADR:** ADR-005

---

### BL-006 — Matching клиентов и объектов MVP

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
Базовый matching уже реализован в `scheduler.ts` (ежедневный cron, ±30% бюджета).
Нужно добавить возможность запускать matching вручную и видеть результаты в UI.

**Что нужно сделать:**

- [ ] Endpoint `POST /api/clients/:id/match` — найти подходящие объекты для клиента
- [ ] Endpoint `GET /api/clients/:id/matches` — список совпадений
- [ ] Frontend: кнопка «Найти объекты» в карточке клиента
- [ ] Показать список подходящих объектов с адресом и ценой
- [ ] Ручной запуск matching не должен дублировать cron-уведомления

**Что НЕ менять:**
- существующий cron-scheduler — он остаётся как есть
- алгоритм matching — ±30% без изменений для MVP

**Связанные ADR:** ADR-004

---

### BL-007 — Lead inbox

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 💡 idea  

**Контекст:**  
Лиды приходят из разных источников: Telegram-бот, Avito, ручной ввод. Сейчас они
сразу создаются как клиенты. Нужен промежуточный этап — «входящие» где можно
проверить лида до добавления в CRM.

**Что нужно продумать:**

- [ ] Нужна ли отдельная модель `Lead` или это свойство `Client` (status: 'new')?
- [ ] Какие действия доступны: принять, отклонить, дублировать?
- [ ] Откуда приходят лиды: Telegram, Avito webhook, форма на сайте
- [ ] Уведомления о новых лидах в Telegram

**Статус:** требует design-only задачи перед реализацией

---

### BL-008 — Telegram notification triggers

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
Базовые уведомления уже подключены в коде (`newClientNotification`,
`dealClosedNotification`, `showingReminderNotification`). Но они не всегда
срабатывают — нужно проверить все точки подключения и дописать недостающие.

**Что нужно сделать:**

- [ ] Аудит: где вызываются notification-функции сейчас?
- [ ] Проверить: `newClientNotification` вызывается из `clients.controller.ts`?
- [ ] Проверить: `dealClosedNotification` вызывается во всех local-close-путях?
- [ ] Добавить: уведомление когда задача просрочена (dueDate < today, status: open)
- [ ] Добавить: уведомление когда клиент получает статус Hot
- [ ] Убедиться что fire-and-forget (`void`) не ломает основной flow при ошибке сети

**Что НЕ менять:**
- логику отправки сообщений (`sendTelegramMessage`) — она уже правильная

---

### BL-009 — Dashboard «что горит»

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 💡 idea  

**Контекст:**  
Текущий дашборд показывает KPI-цифры. Не хватает секции «что нужно сделать
прямо сейчас»: просроченные задачи, горячие клиенты без контакта, показы сегодня.

**Что нужно продумать:**

- [ ] Виджет «Горит сегодня»:
  - задачи с dueDate = сегодня
  - показы сегодня
  - горячие клиенты без контакта 3+ дня
- [ ] Максимум 5-7 элементов — не перегружать
- [ ] Клик → переход в соответствующую сущность
- [ ] Данные из существующих endpoints или нужен новый?

**Статус:** требует design-only задачи перед реализацией

---

### BL-010 — Avito / Cian adapter design

**Тип:** design-only  
**Приоритет:** P2  
**Статус:** 💡 idea  

**Контекст:**  
Avito интеграция сделана напрямую в `avito.service.ts`. Если добавить Cian или
другой источник — придётся дублировать логику. Нужно спроектировать абстракцию.

**Что нужно продумать:**

- [ ] Интерфейс `ListingAdapter`: `importItems()`, `publishProperty()`, `getStats()`
- [ ] Как хранить токены/аккаунты для разных провайдеров (отдельные таблицы?)
- [ ] Что является общим: нормализация объявлений, matching с `Property`
- [ ] Риски: Cian API гораздо сложнее Avito, нет официального SDK

**Статус:** требует design-only задачи, не implementation  
**Ограничение:** не трогать существующий `avito.service.ts` до принятия решения

---

### BL-011 — Лендинг Comisio

**Тип:** product  
**Приоритет:** Later  
**Статус:** 💡 idea  

**Контекст:**  
Нужна публичная страница для comisio.ru. Ориентирована на риэлторов и агентства.
Подчёркивает: быстрый старт, Telegram-бот, воронка аренды, Avito-интеграция.

**Что нужно продумать:**

- [ ] Основной месседж: «CRM для риэлтора которая не требует обучения»
- [ ] Ключевые блоки: hero, features, screenshots, pricing, CTA
- [ ] Технология: отдельная страница или `/frontend/src/features/landing/`?
- [ ] SEO: meta title/description на русском языке
- [ ] Связь с ребрендингом: ждать пока Comisio будет определён (BL-001)

**Зависимость:** ждать BL-001 (rebrand strategy)

---

### BL-012 — Telegram T4/T5: E2E тест и фикс команд

**Тип:** test-fix  
**Приоритет:** P0  
**Статус:** ✔️ done — 2026-05-25. /mydeals, /stats, /add_client, /rent, /lead работают E2E через staging. /start linking полностью протестирован.  

**Контекст:**  
T1 (Prisma migration), T2 (notifications), T3 (cron) выполнены. Команды `/mydeals`, `/stats`,
`/add_client` реализованы в `telegram.service.ts`, но не прошли E2E-проверку через реальный webhook.
Также: `Settings → Telegram connection` (T5) — UI готов, полная цепочка не протестирована.

**Что нужно сделать:**

- [ ] T4: Проверить каждую команду через реальный Telegram-бот (webhook dev или ngrok)
- [ ] T4: Убедиться что `TELEGRAM_BOT_SECRET` проверяется жёстко (не только `if (secret && ...)`)
- [ ] T5: Пройти полный flow link-token: получить токен → `/start [token]` → `telegramChatId` в БД
- [ ] T5: Проверить disconnect и expiry токена через 10 минут
- [ ] Исправить найденные баги

**Связанные файлы:**  
`backend/src/services/telegram.service.ts`, `backend/src/controllers/telegram.controller.ts`,  
`frontend/src/features/settings/SettingsPage.tsx`

---

### BL-013 — Монетизация: тарифы, middleware лимитов, billing UI

**Тип:** design-only → implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
Starter/Pro/Enterprise тарифы. Нужны: модель в БД, middleware для проверки лимитов (клиенты,
сделки, пользователи в команде), YooKassa интеграция, страница `/app/billing`.

**Что нужно продумать:**

- [ ] Модель `Subscription` или `UserPlan` в Prisma: поля, лимиты, даты
- [ ] Middleware: как внедряется, какие 402-ответы возвращает
- [ ] YooKassa: webhook безопасность, idempotency
- [ ] Billing UI: текущий план, лимиты, кнопка upgrade

**Ограничение:** сначала design-only задача (B1), потом реализация поэтапно (B2 → B3 → B4)  
**Зависимость:** B1 → B2 → B3; B1 → B4

---

### BL-014 — S6: SSH только по ключам

**Тип:** infra  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
На VPS Timeweb доступ по паролю потенциально уязвим. Fail2ban есть (S5 done), но
password auth должен быть отключён полностью.

**Что нужно сделать:**

- [ ] Убедиться что SSH-ключ добавлен в `authorized_keys`
- [ ] Выполнить: `PasswordAuthentication no` в `/etc/ssh/sshd_config`
- [ ] Перезапустить sshd, проверить подключение по ключу не закрывая текущую сессию
- [ ] Создать checklist в `ai-workspace/security/ssh-hardening.md`

**Риск:** если ключ не добавлен до отключения пароля — потеря доступа к серверу.

---

### BL-015 — S7: Cloudflare Proxy

**Тип:** infra  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
Для comisio.ru нужна защита от DDoS и WAF. Cloudflare Proxy скрывает IP VPS.

**Что нужно продумать:**

- [ ] DNS comisio.ru → Cloudflare → VPS (NGINX → Coolify)
- [ ] SSL mode: Full (strict) чтобы не ломать httpOnly cookies
- [ ] Проверить что `app.set('trust proxy', 1)` уже есть (есть — ADR-007)
- [ ] WAF: минимальный managed ruleset
- [ ] Rate limiting на Cloudflare vs rate limiting в приложении

**Зависимость:** R9 (Coolify domains plan), R2 (comisio.ru DNS)

---

### BL-016 — R4: PWA manifest: имя Comisio + иконки

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
PWA manifest сейчас содержит «RieltCRM» или дефолтное имя. После rebrand strategy (R0)
нужно обновить manifest.json и добавить branded иконки.

**Что нужно сделать:**

- [ ] `frontend/public/manifest.json`: name → «Comisio», short_name → «Comisio»
- [ ] Добавить иконки 192x192 и 512x512 PNG
- [ ] Проверить PWA install prompt на iOS Safari и Android Chrome

**Зависимость:** R0 (rebrand strategy), R3 (логотип/иконки готовы)

---

### BL-017 — F1: Расширение модели Client

**Тип:** design-only  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Контекст:**  
Текущая модель Client слишком простая для smart workflows. Нужно добавить поля для
точного matching и приоритизации.

**Предполагаемые новые поля:**

- [ ] `budgetMin / budgetMax` (Float) — диапазон вместо одного budget
- [ ] `propertyType` (String) — квартира, дом, коммерция
- [ ] `districts` (String[]) — желаемые районы
- [ ] `rooms` (Int) — количество комнат
- [ ] `urgency` (String) — отдельное поле или оставить status?
- [ ] `deadline` (DateTime) — до когда нужно найти
- [ ] `source` (String) — откуда пришёл лид

**Ограничение:** это Schema change — нужен ADR + design-only задача перед реализацией.  
**Зависимость:** сначала BL-005 закрыт (F3 done), потом это

---

### BL-018 — F5: Lead parsing через Claude API

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 💡 idea  

**Контекст:**  
AI-помощник уже частично реализован. Парсинг лида из Telegram-сообщения через Claude API.
Текущая проблема: неверное имя модели, cache-заголовок не отправляется.

**Что нужно продумать:**

- [ ] Исправить имя модели: `claude-sonnet-4-6` (текущий Sonnet)
- [ ] Добавить `cache_control` заголовок для снижения стоимости
- [ ] Fallback: если Claude возвращает невалидный JSON — graceful degradation
- [ ] Лимиты использования через `ai-limits.service.ts` (уже есть)

**Связан с:** BL-007 (Lead inbox)

---

### BL-019 — D1-D5: Custom dashboard drag/drop виджеты

**Тип:** design-only  
**Приоритет:** P2  
**Статус:** 💡 idea  

**Контекст:**  
Дашборд сейчас статичный. Хотим: drag/drop виджеты, сохранение layout в БД,
библиотека из 10+ виджетов включая Avito/Cian inbox.

**Что нужно продумать:**

- [ ] Библиотека: `react-grid-layout` — новая зависимость, нужен ADR
- [ ] Schema: `UserDashboardLayout` — где хранить, как версионировать
- [ ] Виджеты: список 10+, API данных для каждого
- [ ] Авто-fallback если layout повреждён

**Ограничение:** большая задача, требует design-only + ADR перед реализацией

---

### BL-020 — A1-A6: Admin panel реальные функции

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 💡 idea  

**Контекст:**  
Admin panel существует, но метрики — хардкод, управление пользователями — заглушка.

**Что нужно:**

- [ ] A1: Реальные метрики (users count, deals, revenue) из БД
- [ ] A2: Управление пользователями: block/unblock, смена роли
- [ ] A3: Audit log — `AuditEvent` модель, логирование ключевых действий
- [ ] A4: Управление тарифами пользователей (зависит от BL-013)
- [ ] A5/A6: Micro changes UI, support tickets — later

**Ограничение:** A4 зависит от BL-013 (монетизация)

---

### BL-021 — TG-UX-4: Open Comisio / deep links

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-25; только `telegram-bot/src/bot.js`

**Что сделано:**
- Все 10 точек отправки сообщений включают `🌐 Открыть в Comisio` с `/app/deals/:id`:
  - `/start` connected menu → `/app/dashboard`
  - bottom keyboard `🌐 Открыть Comisio` → `/app/dashboard`
  - `/rent` deal detail card → `/app/deals/:id`
  - `/add_client` success → `/app/deals/:id`
  - `/lead` create success → `/app/deals/:id`
  - `ai:save` success → `/app/deals/:id`
  - showing scheduled confirmation → `/app/deals/:id` *(TG-UX-4b)*
  - `post:thinking` / `post:contract` → `/app/deals/:id` *(TG-UX-4b)*
  - `stage:call` success → `/app/deals/:id` *(TG-UX-4b)*
  - `rent:action` success → `/app/deals/:id` *(TG-UX-4b)*
- Frontend routes verified: `/app/dashboard` ✅, `/app/deals/:id` ✅
- Client links (`/app/clients/:id`) — nice-to-have later; route exists but no clientId in rent list response

---

### BL-022 — TG-UX-5: Качество текстов ошибок бота

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-25 в рамках TG-UX-5 + P1 hardening

**Что сделано:**
- `getUserFriendlyError(err, context)` — единая функция дружелюбных ошибок
- Покрывает: phone errors (RU+EN паттерны), token errors (scope=start only), 400/401/403/404/5xx, network errors
- `[telegram-bot] <context> failed:` формат логов с полным `err` объектом
- Применено ко всем catch-блокам в bot.js

---

### BL-023 — TG-UX-6: Telegram MVP финальный E2E чек-лист

**Тип:** test-fix  
**Приоритет:** P1  
**Статус:** ✔️ done — manual staging E2E пройден 2026-05-25, все сценарии PASS

**Что сделано:**
- Static code audit: `ai-workspace/audits/telegram-mvp-final-e2e.md`
- TG-BUG-1 исправлен (F-02 / isPhoneError)
- TG-BUG-2 исправлен (showing.date + showing.deal?.title)
- P1 hardening F-01..F-05 выполнен (BL-025)
- TG-UX-5 выполнен (BL-022)
- **Manual staging E2E — все сценарии 2.1–2.14 пройдены, все PASS**

**Аудит:** `ai-workspace/audits/telegram-mvp-final-e2e.md`

---

### BL-024 — Admin / Bot Studio

**Тип:** design-only  
**Приоритет:** Later  
**Статус:** 💡 idea  

**Контекст:**  
Сейчас все тексты бота (приветствия, вопросы в /lead, кнопки меню, шаблоны уведомлений)
хардкодированы в `bot.js`. Для масштабирования нужна возможность редактировать их из UI
без деплоя.

**Что нужно продумать:**

- [ ] Модель в БД: `BotConfig` — ключ → значение, версионирование
- [ ] Admin UI: редактор текстов, preview
- [ ] Управление slash command меню через BotFather API
- [ ] Управление inline кнопками сделок
- [ ] Редактор вопросов в /lead flow
- [ ] Шаблоны Telegram уведомлений
- [ ] Telegram Web App / Mini App design settings

**Статус:** требует design-only задачи + ADR перед реализацией.  
**Зависимость:** после стабилизации Telegram MVP (TG-UX-4, TG-UX-5, TG-UX-6)

### BL-025 — Telegram preprod P1 hardening (F-01..F-05)

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-25; только `telegram-bot/src/bot.js`

| Код | Что сделано |
|---|---|
| F-01 | `drainPendingUpdates()`: при старте два `getUpdates({timeout:0})` дропают очередь; `poll()` начинает с `maxId+1` |
| F-02 | `isPhoneError(err)` helper: 6 паттернов (PHONE_INVALID, phone, Телефон должен быть, формате +7, номер телефона, телефон); используется в `getUserFriendlyError` и `lead:create` catch |
| F-03 | `if (type === 'noop')` в `handleCallback`: `call/tg/sleep` → конкретные тексты toast; без backend вызовов |
| F-04 | `isChatLinked()` вызывается ДО `handleFreeTextLead`; незарегистрированные получают инструкцию по подключению |
| F-05 | `ensurePollingMode()` в `poll()`: `getWebhookInfo` + `deleteWebhook({drop_pending_updates:false})` если webhook активен |

**Аудит:** `ai-workspace/audits/telegram-preprod-hardening-audit.md`

---

### BL-026 — TG-APP-1: Telegram Mini App — архитектурный план

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** ✔️ done — архитектурный документ создан 2026-05-25

**Что сделано:**
- `ai-workspace/decisions/telegram-mini-app-architecture.md` — полный ADR-011
- Описаны различия Bot vs Mini App vs PWA
- Предложена архитектура: Mini App = тонкий слой поверх существующего React frontend
- Auth flow: `initData` (HMAC) → `POST /api/auth/telegram-miniapp` → JWT cookie
- Роуты: `/tg/auth`, `/tg/not-linked`, `/tg/dashboard`, `/tg/deals/:id`, `/tg/clients/:id`
- 5 фаз реализации (TG-APP-2..TG-APP-5)
- Таблица безопасности: HMAC verify, replay protection, unlinked 401

**Аудит:** `ai-workspace/decisions/telegram-mini-app-architecture.md`

---

### BL-027 — TG-APP-3: Backend auth + frontend /tg/auth + CSP

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано и проверено на staging 2026-05-25  
**Аудит:** `ai-workspace/audits/telegram-miniapp-auth-audit.md`

**Что сделано:**

**TG-APP-3a — backend:**
- [x] Создан `backend/src/utils/telegramInitData.ts` — `verifyTelegramInitData()`: HMAC-SHA256 + `timingSafeEqual`, auth_date < 24h
- [x] Добавлен `telegramMiniAppAuth` в `backend/src/controllers/auth.controller.ts`
- [x] Добавлен `POST /api/auth/telegram-miniapp` в `backend/src/routes/auth.routes.ts`
- [x] `authLimiter` (5/15min) добавлен в `backend/src/app.ts`
- [x] 4 unit-теста в `backend/test/telegramInitData.test.ts`; 11/11 pass

**TG-APP-3b — frontend:**
- [x] `frontend/src/features/telegram/TgAuthPage.tsx` переписан: native `fetch` + `credentials:include`; 200→/tg/dashboard; 404→/tg/not-linked; DiagBlock (без вывода initData)

**CSP + SDK:**
- [x] `backend/src/app.ts`: `https://telegram.org` добавлен в `scriptSrc`
- [x] `frontend/index.html`: `<script src="https://telegram.org/js/telegram-web-app.js">` в `<head>`

**Staging E2E:** window.Telegram ✅ · WebApp ✅ · initData present ✅ · /tg/dashboard ✅

---

### BL-028 — TG-APP-2: Frontend `/tg/*` router + shell

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-25; только `frontend/src/`  
**Примечание:** переименован с TG-APP-3 → TG-APP-2 (frontend shell реализован до backend auth)

**Что сделано:**

- [x] `frontend/src/router/index.tsx` — `/tg` parent + 5 children (без PrivateRoute/DashboardLayout)
- [x] `TelegramLayout.tsx` — mobile-first shell, CSS vars, safe-area insets
- [x] `TgAuthPage.tsx` — `/tg/auth`: spinner + note о TG-APP-3 + link `/app/dashboard`
- [x] `TgNotLinkedPage.tsx` — `/tg/not-linked`: 4-шаговая инструкция + link `/app/integrations`
- [x] `TgDashboardPage.tsx` — `/tg/dashboard`: Comisio header + 4 tappable cards
- [x] `TgDealPage.tsx` — `/tg/deals/:id`: placeholder + link `/app/deals/:id`
- [x] `TgClientPage.tsx` — `/tg/clients/:id`: placeholder + link `/app/clients/:id`

**Staging:** все 5 роутов верифицированы на staging.evometr.ru ✅  
**Build:** 252 модуля, 0 ошибок ✅  
**Следующий шаг:** BL-027 / TG-APP-3 — backend HMAC auth endpoint

---

### BL-029 — TG-APP-4: Telegram Mini App dashboard MVP

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-25

**План реализации:** `ai-workspace/audits/tg-app4-dashboard-plan.md`

**Контекст:**  
TG-APP-3 ✅ — auth работает, cookie установлен. Нужно заменить shell на реальный дашборд.
Frontend-only через существующие API: `analyticsApi + dealsApi + tasksApi` (`Promise.allSettled`).
Новый backend-эндпоинт не нужен.

**Что сделано:**

- [x] `TgDashboardPage.tsx` — `Promise.allSettled([analyticsApi, dealsApi, tasksApi])`, 4 секции + skeleton + all-failed error
- [x] Секция "Сегодня": задачи (dueAt=today||overdue, max 4) + показы (result='planned', today) с временем
- [x] Секция "Активные сделки": filter !inactive, sort updatedAt desc, slice(0,4), Link → `/tg/deals/:id`; "Все сделки →" если total > 4
- [x] Секция "Статистика": `kpi.activeDeals`, `kpi.commissionMonth` (formatMoney), `kpi.viewingsWeek`
- [x] Greeting: `useAuthStore.user.fullName` + дата в ru-RU locale
- [x] Loading (animate-pulse skeleton) / Error (inline + retry + "Войти заново") / Empty states
- [x] `TgDealPage.tsx` — `dealsApi.getById(id)`: клиент + tel: link, стадия badge, сумма, следующая задача, следующий показ
- [x] Устаревший footer удалён, build чистый (0 TS ошибок, 252 модулей)

**Scope:** `frontend/src/features/telegram/TgDashboardPage.tsx`, `TgDealPage.tsx`

---

### BL-030 — TG-APP-5: Bot integration — web_app кнопки

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** ✔️ done — реализовано 2026-05-25  

**Что сделано:**

- [x] Добавлена `buildMiniAppLink()` — возвращает `CRM_APP_URL + '/tg/auth'`
- [x] `sendConnectedMenu()` — два inline-button блока: `📱 Открыть Mini App` (`web_app`) + `🌐 Открыть полную версию` (`url`)
- [x] Обработчик `'🌐 Открыть Comisio'` — те же два блока (keyboard + inline)
- [x] `configureBotMenuButton()` — `setChatMenuButton` с `type:'web_app'`, text: 'Comisio', url: miniAppLink; fire-and-forget в `poll()`
- [x] Fallback: оба типа кнопок присутствуют (url fallback для полной версии)

**Scope:** `telegram-bot/src/bot.js`

### BL-031 — TODAY-1: Аудит /today и дизайн «что горит»

**Тип:** audit  
**Приоритет:** P2  
**Статус:** ✔️ done — аудит выполнен 2026-05-25

**Что сделано:**
- Инспектированы: `telegram-bot/src/bot.js` (handleToday), `backend/src/controllers/telegram.controller.ts` (botToday), `backend/src/services/telegram.service.ts` (getTodayForChat), `backend/prisma/schema.prisma`
- Задокументированы текущие данные (tasks today + showings today only)
- Выявлены гэпы: overdue tasks, showings tomorrow, hot clients без контакта, stuck deals
- Спроектированы секции v2 с urgency-скорингом (6 секций, приоритет 1–6)
- Разработаны промпты для TODAY-2a (backend) и TODAY-2b (bot)
- Принято решение: split TODAY-2a + TODAY-2b (bot-only невозможно)

**Аудит:** `ai-workspace/audits/telegram-today-audit.md`

---

### BL-032 — TODAY-2a: Backend расширение getTodayForChat

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** ✔️ done — реализовано 2026-05-25

**Что сделано:**

- [x] Расширить `getTodayForChat` в `telegram.service.ts`
- [x] 6 параллельных Prisma-запросов в `Promise.all` (все userId-scoped, take: 5):
  - `showingsToday`: `DealShowing.date` сегодня, `result = 'planned'`
  - `showingsTomorrow`: `DealShowing.date` завтра, `result = 'planned'`
  - `overdueTasks`: `DealTask.dueDate < today && status = 'open'`
  - `tasksToday`: `DealTask.dueDate` сегодня, `status = 'open'`
  - `staleDeals`: `Deal.updatedAt < 3 дня назад`, активные стадии (proxy для lastContact)
  - `stuckDeals`: `Deal.stage IN ['call','thinking','viewing','documents'] && updatedAt < 7d`
- [x] Возвращает типизированный `TodayDashboard` с 6 полями
- [x] Экспортированные интерфейсы: `TodayShowing`, `TodayTask`, `TodayDealSummary`, `TodayDashboard`
- [x] Backend build clean (tsc 0 ошибок), тесты 11/11 pass

**Scope:** только `backend/src/services/telegram.service.ts`  
**Запрещено:** не менять controller, route, schema, Dockerfile  
**Зависимость:** ничего — TODAY-2b зависит от этой задачи

---

### BL-033 — TODAY-2b: Bot handleToday formatting

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** ✔️ done — реализовано 2026-05-25

**Что сделано:**

- [x] Переписать `handleToday(chatId)` в `bot.js`
- [x] 6 секций с иконками, только непустые показываются:
  - 🏠 Показы сегодня · 🗓 Показы завтра
  - ⚠️ Просроченные задачи · 📋 Задачи сегодня
  - 📞 Без контакта 3+ дней · 🤔 Зависшие сделки 7+ дней
- [x] Лимит 3 элемента на секцию + `…ещё N` если больше
- [x] Показывать только непустые секции
- [x] Пустое состояние: `✅ Всё спокойно` + `/lead` подсказка
- [x] Заголовок: `🔥 Что горит сегодня`
- [x] Inline кнопки: `🌐 Открыть Comisio` (url) + `📱 Mini App` (web_app) через `buildAppLink`/`buildMiniAppLink`
- [x] Деструктуризация с дефолтами `= []` — безопасно при partial backend response

**Scope:** только `telegram-bot/src/bot.js`, функция `handleToday`  
**Запрещено:** не менять backend, schema, Dockerfile  
**Зависимость:** TODAY-2a (backend must return new fields)

---

## Как перевести задачу из бэклога в /tasks/

Когда задача готова к реализации:

1. Смени статус на `✅ ready`
2. Скопируй шаблон из `ai-workspace/tasks-drafts/task-template.md`
3. Создай `/tasks/NNN-название.md` с заполненным шаблоном
4. В этом файле добавь ссылку на task-файл: `Задача → tasks/NNN-название.md`
5. Отправь Claude Code промпт:

```
Прочитай AGENTS.md.
Прочитай tasks/NNN-название.md.
[Тип задачи]-задача. [Покажи план перед изменениями / только анализ / и т.д.]
```

---

### BL-034 — AI-ARCH-1: Архитектура AI credits, лимитов и видимости

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** ✔️ done — документ создан 2026-05-25

**Документ:** `ai-workspace/decisions/ai-usage-credits-architecture.md`

**Охватывает:**
- Текущее состояние ai-limits.service.ts и claude.service.ts
- Продуктовая терминология: AI кредиты (не токены)
- Тарифные планы: Free / Pro / Business с included monthly кредитами
- Таблица стоимости AI-действий (1–5 кредитов)
- Новые Supabase-таблицы: `ai_credit_accounts`, `ai_usage_ledger`, `ai_credit_purchases`, `plan_entitlements`
- Backend сервис: `checkBalance`, `reserveCredits`, `commitUsage`, `refundUsage`, `getUsageSummary`
- Правила списания (charge/refund/no-charge)
- UX видимости: CRM header chip, /app/billing, Telegram /stats, Mini App chip
- Риски: двойное списание, stale balance, expiration

---

### BL-035 — AI-PARSE-1: Lead parsing hardening

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** AI-ARCH-1 (документ — этот файл)  
**Подробный план:** `ai-workspace/audits/bl018-ai-lead-parsing-plan.md` (создать перед реализацией)

**Что нужно сделать:**

Backend (`claude.service.ts`):
- [ ] Исправить модель: `'claude-haiku-4-5-20251001'` → `'claude-sonnet-4-6'`
- [ ] Добавить поле `phone: string | null` в `ParsedLead` интерфейс
- [ ] Добавить phone в Claude-промпт + `normalizeParsedLead`
- [ ] Propagate `aiUsed` через `parseLeadTextFromTelegram`

Backend (`telegram.service.ts`):
- [ ] `createParsedLeadFromTelegram`: использовать `parsed.phone` если есть, иначе `formatPhoneFallback`

Bot (`bot.js`):
- [ ] Исправить aiSkipped сообщение (убрать "Текст сохранен в CRM")
- [ ] Добавить `aiInputStates` Set + `/lead` AI-кнопку (callback `lead:mode:ai`)
- [ ] Добавить индикатор AI vs fallback в confirmation card
- [ ] Добавить phone в confirmation card + reminder после save

**Scope:** `backend/src/services/claude.service.ts`, `backend/src/services/telegram.service.ts`, `telegram-bot/src/bot.js`  
**Запрещено:** не менять schema, не добавлять зависимости

---

### BL-036 — AI-LIMITS-1: Ledger + ai_credit_accounts в Supabase

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** AI-ARCH-1  

**Что нужно сделать:**
- [ ] Создать Supabase-таблицы: `ai_credit_accounts`, `ai_usage_ledger`, `ai_credit_purchases`, `plan_entitlements`
- [ ] Создать Supabase RPC: `reserve_ai_credits`, `refund_ai_credits`, `grant_plan_credits`
- [ ] Написать `backend/src/services/ai-credits.service.ts` с `checkBalance`, `reserveCredits`, `commitUsage`, `refundUsage`, `getUsageSummary`
- [ ] Мигрировать `parseLeadTextFromTelegram` на новый сервис (backward-compatible период)
- [ ] Добавить admin endpoint `GET /api/admin/ai-usage` для сводки

**Scope:** Supabase SQL (migrations), `backend/src/services/ai-credits.service.ts` (новый)  
**Запрещено:** не менять Prisma schema, не ломать текущий `checkAiLimit`

---

### BL-037 — AI-LIMITS-2: Видимость AI-баланса для пользователей

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** AI-LIMITS-1 (BL-036)  

**Что нужно сделать:**
- [ ] Backend: `GET /api/user/ai-balance` → `{ planCredits, paidCredits, total, period, usageByFeature }`
- [ ] Frontend: chip в header `[⚡ N AI кредитов]` → клик открывает /app/settings/billing
- [ ] Frontend `/app/settings/billing`: plan info + balance breakdown + usage this month
- [ ] Telegram `/stats`: добавить строку `⚡ AI кредитов: N / limit`
- [ ] Mini App `TgDashboardPage`: маленький chip с балансом

**Scope:** `backend/src/controllers/`, `frontend/src/`, `telegram-bot/src/bot.js`

---

### BL-038 — AI-ACTIONS-1: AI-рекомендации /today

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** AI-LIMITS-1 (BL-036)  

**Что нужно сделать:**
- [ ] Backend: новый Claude-вызов `generateTodayRecommendations(userId, todayDashboard)` — 2 кредита
- [ ] Возвращает: top 3 рекомендуемых действия в виде текста
- [ ] Bot: добавить секцию `🤖 AI рекомендует` в `/today` (только если есть баланс)
- [ ] Mini App: секция `AI insights` в `TgDashboardPage`

**Запрещено:** не менять schema  
**Scope:** `backend/src/services/`, `telegram-bot/src/bot.js`, `frontend/src/features/telegram/`

---

### BL-039 — BILLING-1: Credit top-up пакеты + YooKassa

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** AI-LIMITS-1 (BL-036)  

**Что нужно сделать:**
- [ ] Backend: `POST /api/billing/create-payment` → создать YooKassa платёж, вернуть payment URL
- [ ] Backend: `POST /api/billing/webhook/yookassa` → подтвердить платёж, вызвать `confirmCreditPurchase`
- [ ] Webhook security: HMAC проверка YooKassa подписи
- [ ] Frontend: кнопки пополнения на /app/billing
- [ ] Admin: список всех покупок + ручное начисление

**Scope:** новый файл `backend/src/services/billing.service.ts`, webhook route

---

### BL-040 — AI-INTAKE-1: Intake Router — текст + forwarded message

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-27 (AI-INTAKE-1 + AI-INTAKE-1b)

**Зависимость:** AI-LIMITS-1 (BL-036) — нужен баланс-чек до вызова  

**Что сделано:**
- `backend/src/services/ai-intake.service.ts` (новый): `parseIntakeMessage`, `looksLikeLead`, `detectSourceLabel`, `normalizeIntakeText`, `countMeaningfulFields`
- `backend/src/services/claude.service.ts`: `SUSPICIOUS_NAMES`, `isSuspiciousName()`, `fallbackParse` фильтрует подозрительные имена
- `backend/src/services/telegram.service.ts`: `parseIntakeFromTelegram` — resolvesUserId + вызов `parseIntakeMessage`
- `backend/src/controllers/telegram.controller.ts`: `botParseLead` ветвится по наличию `source` поля
- `telegram-bot/src/bot.js`: `detectForwardedSource`, `handleIntakeLead`, `buildLeadCardLines`, `countLeadFields`; fallback-карточка показывает «📝 Черновик по шаблону», не «🤖 Распознано AI»
- Canonical actionType: `lead_parsing` (ghost aliases removed from `ACTION_CREDIT_COSTS`)
- 132 тестов pass; backend build clean; bot syntax clean

**Контекст:**  
Риэлтор пересылает боту сообщение от клиента или вводит описание свободным текстом.  
Бот определяет тип входа (free text vs forwarded), извлекает метаданные источника у forwarded,  
передаёт в text parser, показывает черновик лида с кнопкой подтверждения.  
Это продолжение AI-PARSE-1: унифицированная точка входа вместо разрозненных обработчиков.

**Что нужно сделать:**

Backend:
- [ ] Создать `backend/src/services/ai-intake.service.ts` с `routeIntake(userId, input)`
- [ ] Добавить `AiDraft` интерфейс (тип, payload, confidence, creditsCharged, forwardMeta)
- [ ] `extractForwardMeta(message)` — достать `forward_from.first_name`, `forward_date`
- [ ] Маршрут `text` и `forwarded_message` → `parseLeadText` (claude.service.ts)
- [ ] Новый backend endpoint `POST /api/telegram/bot/intake` принимает `{ chatId, inputType, text, forwardMeta }`
- [ ] Заменить (или обернуть) существующий `/parse-lead` через intake router

Bot:
- [ ] В `handleMessage`: определять `message.forward_from` / `message.forward_origin` → передать `inputType: 'forwarded_message'`
- [ ] Показывать forwarded source в confirmation card: `↩️ Источник: Имя · дата`
- [ ] Показывать `⚡ -1 AI кредит · Осталось N` в confirmation card (после AI-LIMITS-2)

**Scope:** `backend/src/services/ai-intake.service.ts` (новый), `backend/src/controllers/telegram.controller.ts`, `telegram-bot/src/bot.js`  
**Запрещено:** не менять Prisma schema, не добавлять npm зависимости

---

### BL-041 — AI-INTAKE-2: Intake Router — скриншот / vision parse

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** AI-INTAKE-1 (BL-040), AI-LIMITS-1 (BL-036)  

**Контекст:**  
Риэлтор отправляет скриншот переписки с клиентом.  
Бот показывает typing indicator, вызывает Claude vision API, извлекает данные,  
показывает черновик лида. Стоимость: 3 кредита (дороже текстового парсинга).

**Что нужно сделать:**

Backend:
- [ ] Создать `backend/src/services/ai-vision.service.ts` с `parseImageToText(base64)`
- [ ] Вызов Claude messages API с `content: [{ type: 'image', source: { type: 'base64', ... } }]`
- [ ] Добавить в `routeIntake` маршрут `screenshot` → `ai-vision.service` → `parseLeadText`
- [ ] Endpoint для загрузки изображения: принять base64 или Telegram file_id, скачать через Telegram File API
- [ ] Проверка: размер ≤ 10 MB, MIME-type = image/*; отклонить иначе
- [ ] confidence < 0.5 → fallback с предупреждением "Плохое качество скриншота"

Bot:
- [ ] Обрабатывать `message.photo[]` — брать последний (самый высокого качества) photo.file_id
- [ ] Показывать typing indicator пока идёт запрос
- [ ] "📷 Читаю скриншот..." → через 2–5 сек → confirmation card
- [ ] Показывать `📷 Я прочитал скриншот` в заголовке confirmation
- [ ] Показать стоимость: `⚡ -3 AI кредита · Осталось N`
- [ ] Предупреждение если balance < 3: "Недостаточно AI кредитов. Введите текстом (1 кр)"

**Safeguards:**
- [ ] Не хранить изображение — process-and-discard
- [ ] Не логировать base64 или содержимое изображения
- [ ] Логировать только: `{ userId, type: 'screenshot', fileSizeKb, durationMs, confidence }`

**Scope:** `backend/src/services/ai-vision.service.ts` (новый), `ai-intake.service.ts`, `telegram-bot/src/bot.js`

---

### BL-042 — AI-INTAKE-3: Intake Router — голосовая записка / STT

**Тип:** implementation  
**Приоритет:** P3  
**Статус:** 📋 planned  

**Зависимость:** AI-INTAKE-2 (BL-041), AI-LIMITS-1 (BL-036)  

**Контекст:**  
Риэлтор отправляет голосовую записку с описанием клиента или разговором с клиентом.  
Бот транскрибирует через STT API (Whisper или аналог), передаёт текст в text parser.  
Стоимость: 2 кредита. Лимит: 3 минуты.

**Что нужно сделать:**

Backend:
- [ ] Выбрать STT-провайдер (OpenAI Whisper API — первый кандидат, поддерживает русский)
- [ ] Создать `backend/src/services/ai-transcription.service.ts` с `transcribeVoice(telegramFileId)`
- [ ] Шаги: скачать файл через Telegram File API → отправить в STT → вернуть транскрипт + длительность
- [ ] Добавить в `routeIntake` маршрут `voice` → `ai-transcription` → `parseLeadText`
- [ ] Проверка: duration ≤ 180 сек; иначе reject с понятным сообщением

Bot:
- [ ] Обрабатывать `message.voice` — брать `file_id` и `duration`
- [ ] Если `duration > 180` — сразу: "🎤 Голосовое слишком длинное (>3 мин). Введите текстом."
- [ ] Показывать typing indicator + "🎤 Транскрибирую..."
- [ ] Показывать транскрипт (кратко, первые 150 символов) в confirmation card
- [ ] `⚡ -2 AI кредита · Осталось N`
- [ ] Если STT провайдер недоступен → "Голосовой парсинг временно недоступен. Введите текстом." + refund

**Открытые вопросы:**
- [ ] STT провайдер: OpenAI Whisper vs AssemblyAI — решить при реализации
- [ ] Хранить транскрипт? — предложение: нет, только во время обработки
- [ ] Обрабатывать `message.video_note` (кружки)? — отложить

**Scope:** `backend/src/services/ai-transcription.service.ts` (новый), `ai-intake.service.ts`, `telegram-bot/src/bot.js`

---

### BL-043 — ADMIN-AI-1: AI Admin Control Center — архитектура

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** ✔️ done — документ создан 2026-05-25

**Документ:** `ai-workspace/decisions/ai-admin-control-center-architecture.md`

**Охватывает:**
- 9 секций Admin AI Control Center (overview, users, ledger, actions, models, providers, abuse, adjustments, kill switches)
- Суpabase-таблицы: `ai_action_configs`, `ai_provider_configs`, `ai_provider_status`, `ai_user_overrides`, `admin_audit_log`, `ai_risk_thresholds`
- Backend сервисы: `adminAiDashboard`, `aiCreditAdjustment`, `aiActionConfig`, `aiProviderMonitor`
- Все admin API routes (`/api/admin/ai/*`)
- AI Gross Margin расчёт и пороги
- Права доступа (roles: superadmin, admin, finance, support)
- Risk score автоблокировка (порог 80)
- Фазы: ADMIN-AI-1 → AI-LIMITS-1 → ADMIN-AI-2 → ADMIN-AI-3 → ADMIN-AI-4 → ADMIN-AI-5

---

### BL-044 — ADMIN-AI-2: Read-only AI admin dashboard

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** AI-LIMITS-1 (BL-036) — нужен `ai_usage_ledger`

**Что нужно сделать:**

Supabase:
- [ ] Создать таблицы: `ai_action_configs`, `ai_provider_configs`, `ai_provider_status`, `ai_risk_thresholds`
- [ ] Заполнить начальными данными (INSERT из документа ADMIN-AI-1)

Backend:
- [ ] Создать `backend/src/services/adminAiDashboard.service.ts`
  - [ ] `getAiOverview(params)` — KPI cards + trends
  - [ ] `listUserAiUsage(params)` — таблица с AI-метриками
  - [ ] `getUserAiLedger(userId, params)` — транзакции юзера
  - [ ] `getAiMarginReport(params)` — margin по периодам/срезам
  - [ ] `getProviderMetrics(params)` — статистика провайдеров
- [ ] Создать `backend/src/routes/adminAi.routes.ts` с GET endpoints
- [ ] Подключить к `admin.routes.ts` или отдельным файлом

Frontend:
- [ ] Добавить `'ai'` секцию в `AdminPage.tsx` sidebar (group "AI Control")
- [ ] Секция 1: AI Обзор (KPI + графики)
- [ ] Секция 2: Пользователи AI Usage (таблица, фильтры)
- [ ] Секция 3: Ledger (таблица, фильтры по userId)
- [ ] Секция 6: Провайдеры (метрики)

**Scope:** `admin.service.ts` → новый `adminAiDashboard.service.ts`, `adminAi.routes.ts`, `AdminPage.tsx`  
**Запрещено:** не изменять Prisma schema; все данные из Supabase

---

### BL-045 — ADMIN-AI-3: Ручные корректировки кредитов + блокировка

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** ADMIN-AI-2 (BL-044)

**Что нужно сделать:**

Supabase:
- [ ] Создать таблицы: `ai_user_overrides`, `admin_audit_log`
- [ ] RLS: `admin_audit_log` — только INSERT и SELECT, нет DELETE/UPDATE
- [ ] RLS: `ai_user_overrides` — только через backend service

Backend:
- [ ] Создать `backend/src/services/aiCreditAdjustment.service.ts`
  - [ ] `grantCredits(input)` — зачислить кредиты с reason
  - [ ] `revokeCredits(input)` — списать кредиты с reason
  - [ ] `blockUserAi(input)` — заблокировать AI для юзера
  - [ ] `unblockUserAi(input)` — снять блокировку
  - [ ] `setUserAiOverride(input)` — персональный лимит / override
- [ ] Добавить POST routes в `adminAi.routes.ts`
- [ ] Интегрировать `ai_user_overrides` в `checkAiLimit` / `checkBalance`

Frontend (Admin):
- [ ] Секция 8: Ручные корректировки (форма с preview)
- [ ] Секция 7 (частично): кнопки блокировки из таблицы юзеров
- [ ] Форма: поле reason обязательно (мин. 10 символов)
- [ ] Preview изменения до применения
- [ ] Audit log просмотр (`GET /api/admin/ai/audit-log`)

**Safety:** reason обязателен; лимит +1000 кр за раз; двойное подтверждение для global operations

---

### BL-046 — ADMIN-AI-4: Action/model config management

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** ADMIN-AI-3 (BL-045)

**Что нужно сделать:**

Backend:
- [ ] Создать `backend/src/services/aiActionConfig.service.ts`
  - [ ] `listActionConfigs()` — все action types
  - [ ] `updateActionCost(input)` — изменить кол-во кредитов
  - [ ] `updateActionModel(input)` — изменить модель для plan × action
  - [ ] `setActionEnabled(input)` — enable/disable action type
- [ ] Создать `backend/src/services/aiModelRouter.service.ts`
  - [ ] `resolveModel(actionType, plan)` — читает из `ai_action_configs`
  - [ ] Кэш: TTL 60 сек на чтение конфига (не ходить в Supabase на каждый вызов)
- [ ] Мигрировать `claude.service.ts` на `aiModelRouter.resolveModel()` вместо хардкода
- [ ] PATCH routes в `adminAi.routes.ts`

Frontend:
- [ ] Секция 4: Типы действий (таблица + инлайн редактирование стоимости и модели)
- [ ] Секция 5: Маршрутизация моделей (матрица plan × action)
- [ ] Секция 6: обновление ставок провайдеров (форма)

---

### BL-047 — ADMIN-AI-5: Kill switches + abuse monitoring

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** ADMIN-AI-4 (BL-046)

**Что нужно сделать:**

Backend:
- [ ] Создать `backend/src/services/aiProviderMonitor.service.ts`
  - [ ] `setGlobalAiEnabled(input)` — глобальный kill switch
  - [ ] `setProviderEnabled(input)` — отключить модель/провайдера
  - [ ] `listRiskUsers(params)` — пользователи с risk_score > threshold
  - [ ] `calculateRiskScore(userId)` — автоматический пересчёт risk score
- [ ] Фоновый job (cron): пересчёт risk scores каждые 15 минут
- [ ] Автоблокировка: risk_score ≥ 80 → `blockUserAi` + уведомление admin

Frontend:
- [ ] Секция 9: Kill Switches (toggle список с reason обязателен)
- [ ] Секция 7: Риск / Злоупотребления (таблица с risk score + actions)
- [ ] Badge: "Kill switch активен" в sidebar + header предупреждение
- [ ] Global AI disabled banner в CRM header (если global_ai_enabled = false)

---

### BL-048 — SEC-OPS-1: Product Safety & Ops — архитектура

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** ✔️ done — документ создан 2026-05-25

**Документ:** `ai-workspace/decisions/product-safety-ops-architecture.md`

**Охватывает:**
- Аудит существующих защит (helmet, JWT, HMAC, rate limit, userId scope, CORS)
- 8 принципов безопасности продукта
- Модели угроз + текущие пробелы
- Иммутабельный `platform_audit_log` (Supabase RLS, только INSERT)
- Таксономия audit events (auth/billing/ai/admin/data/security/system)
- Feature flags + kill switch иерархия (4 уровня)
- Abuse/risk scoring: AI, referral, payment, Telegram spam, media upload
- Billing safety: `payment_events` + `subscription_history` (иммутабельные)
- Grace period модель (3 дня)
- Webhook idempotency + replay protection
- Ownership/security: userId scope rule, admin middleware, Telegram chatId protection
- Secrets/logging policy (что никогда не логируем)
- Admin roles: owner, admin, finance, support, developer
- Operational dashboards: health, billing events, security, failed jobs

---

### BL-049 — SEC-AUDIT-1: Иммутабельный platform_audit_log

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** SEC-OPS-1 (BL-048)

**Что нужно сделать:**

Supabase:
- [ ] Создать `platform_audit_log` по схеме из SEC-OPS-1 документа
- [ ] Настроить RLS: только INSERT и SELECT; нет UPDATE/DELETE
- [ ] Создать все индексы (actor, target, category, action, result)

Backend:
- [ ] Создать `backend/src/services/auditLog.service.ts`
  - [ ] `writeAudit(entry)` — fire-and-forget; fallback в winston `[AUDIT]`
  - [ ] `queryAuditLog(params)` — SELECT с фильтрами для admin
  - [ ] `auditMiddleware(action, category)` — Express middleware
- [ ] Интегрировать `writeAudit` в существующие критические точки:
  - [ ] `auth.controller.ts` — login, register, logout
  - [ ] `admin.service.ts` — checkAdminAccess failures
  - [ ] `telegramInitData.ts` — failed HMAC verification
  - [ ] `ai-limits.service.ts` — AI blocked events

Admin dashboard:
- [ ] `GET /api/admin/audit-log` endpoint с фильтрами
- [ ] Секция "Аудит" в AdminPage.tsx (просмотр, фильтры)

**Scope:** `backend/src/services/auditLog.service.ts` (новый), интеграция в 4+ существующих файла  
**Запрещено:** не изменять Prisma schema; не хранить secrets в payload

---

### BL-050 — SEC-FLAGS-1: Feature flags + kill switches

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  

**Зависимость:** SEC-AUDIT-1 (BL-049)

**Что нужно сделать:**

Supabase:
- [ ] Создать `feature_flags` по схеме из SEC-OPS-1
- [ ] Заполнить начальными данными (INSERT всех 10 flags)

Backend:
- [ ] Создать `backend/src/services/featureFlags.service.ts`
  - [ ] `isFeatureEnabled(flagKey, { userId, plan })` — с 30-сек кэшем
  - [ ] `setKillSwitch(flagKey, enabled, reason, adminId)` — инвалидирует кэш
  - [ ] `listFeatureFlags()` — для admin dashboard
- [ ] Мигрировать AI action configs kill switch на `feature_flags` (или интегрировать оба слоя)
- [ ] Заменить хардкод "enabled/disabled" в `ai_action_configs` → `featureFlags.isFeatureEnabled`

Admin dashboard:
- [ ] Секция Kill Switches в AdminPage.tsx читает из `feature_flags`
- [ ] Toggle включить/выключить с reason обязательным

**Scope:** `backend/src/services/featureFlags.service.ts` (новый), интеграция в AI сервисы

---

### BL-051 — SEC-RISK-1: Risk scoring (AI + referral + payment + spam)

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** SEC-AUDIT-1 (BL-049), AI-LIMITS-1 (BL-036)

**Что нужно сделать:**

Backend:
- [ ] Создать `backend/src/services/riskScoring.service.ts`
  - [ ] `recalculateRiskScores()` — batch пересчёт для всех активных юзеров
  - [ ] `getRiskProfile(userId)` — текущий risk profile + сигналы
  - [ ] `applyRiskSignal(userId, signal, weight)` — добавить конкретный сигнал
- [ ] AI signals: daily calls, consecutive failures, multi-chatId, duplicate inputs
- [ ] Telegram signals: commands/min rate, /lead frequency
- [ ] Payment signals: failed payment count, chargeback detection
- [ ] Auto-block при risk_score ≥ 80: `blockUserAi` + `writeAudit`
- [ ] Scheduler job: `recalculateRiskScores` каждые 15 минут

Admin dashboard:
- [ ] Секция "Риск / Злоупотребления" — таблица юзеров с risk_score > 40
- [ ] Risk breakdown по сигналам для каждого юзера
- [ ] Кнопки: заблокировать, сбросить score, добавить примечание

**Scope:** `backend/src/services/riskScoring.service.ts` (новый), `backend/src/scheduler.ts`

---

### BL-052 — BILLING-LEDGER-1: Payment ledger + webhook safety

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  

**Зависимость:** SEC-AUDIT-1 (BL-049)

**Что нужно сделать:**

Supabase:
- [ ] Создать `payment_events` по схеме из SEC-OPS-1
- [ ] Создать `subscription_history`
- [ ] RLS: только INSERT и SELECT; нет DELETE/UPDATE

Backend:
- [ ] Создать `backend/src/services/billingLedger.service.ts`
  - [ ] `processPaymentWebhook(event)` — idempotency check + INSERT + credits grant
  - [ ] `refundPayment(paymentId, reason)` — новая reversal запись
  - [ ] `getUserPaymentHistory(userId)` — для user billing page
  - [ ] `getSubscriptionHistory(userId)` — история смен плана
  - [ ] `recordGracePeriod(userId)` — при истечении подписки
- [ ] YooKassa webhook: HMAC verify (`verifyYooKassaWebhook`)
- [ ] Idempotency: `external_id` UNIQUE → дубли игнорируются (return 'duplicate')
- [ ] Replay protection: проверка `external_id` при каждом webhook
- [ ] Grace period job: проверять истёкшие подписки каждые 6 часов

**Интеграция с BILLING-1:** `billingLedger.service.ts` — фундамент; `billing.service.ts` (BILLING-1) использует его для обработки реальных YooKassa платежей.

**Scope:** `backend/src/services/billingLedger.service.ts` (новый), webhook route

---

---

### BL-056 — ADMIN-PLAN-1: Admin plan assignment and Comisio Coins management

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-27 (ADMIN-PLAN-1a/b/c/d)  
**Обновлён:** 2026-05-27  

**Зависимости:** AI-LIMITS-1 ✅ (BL-036), AI-LIMITS-2 ✅ (BL-037), AI-PARSE-2 ✅  
**Заменяет:** ADMIN-AI-3 (BL-045) — та версия ссылалась на Supabase-таблицы, которые не используются

**Что сделано:**
- `backend/src/services/adminBilling.service.ts` (новый): `grantPlan`, `revokePlan`, `grantCoins`, `revokeAvailableCoins`, `blockUserAi`, `unblockUserAi`, `getUserAiLedger`, `getUserAuditLog`
- 8 новых admin endpoints в `admin.routes.ts`: plan assign/revoke, coins grant/revoke, ai block/unblock, ledger, audit-log
- Zod-схемы для всех входных данных; `reason` ≥ 10 символов обязателен
- Frontend: `AdminUserDetailPage.tsx` — вкладка «Монеты и AI» с формами
- `PlatformAuditLog` пишется на каждую операцию (append-only)
- `AiUsageLedger`: `monthly_grant`, `topup`, `refund` типы; ledger не удаляется
- Unit-тесты для всех service-функций

**Контекст:** владелец/администратор должен управлять планами и балансом Comisio Coins через admin panel, а не через terminal-скрипты. Основа — Prisma `AiCreditAccount`, `AiUsageLedger`, `PlatformAuditLog`.

**Что нужно реализовать:**

Backend (`backend/src/routes/admin.routes.ts` + новый `adminBilling.service.ts`):
- [ ] `POST /api/admin/users/:userId/plan` — назначить Trial / Pro / Business
  - Вызывает `grantMonthlyCredits(userId, plan, periodStart, periodEnd)`
  - Пишет `AiUsageLedger` (тип `monthly_grant`)
  - Пишет `PlatformAuditLog` (eventType `admin.plan.assign`, reason required)
- [ ] `DELETE /api/admin/users/:userId/plan` — отозвать план → установить free
- [ ] `POST /api/admin/users/:userId/coins/grant` — зачислить Comisio Coins
  - Вызывает `grantPurchasedCredits(userId, amount, metadata)`
  - `AiUsageLedger` тип `topup`; `PlatformAuditLog` eventType `admin.coins.grant`
- [ ] `POST /api/admin/users/:userId/coins/revoke` — списать монеты через reversal entry
  - Вызывает `refundAiCredits` с отрицательным amount (или новую `revokeCredits`)
  - `AiUsageLedger` тип `adjustment`; `PlatformAuditLog` eventType `admin.coins.revoke`
- [ ] `POST /api/admin/users/:userId/ai/block` — заблокировать AI (`isAiBlocked = true`)
  - Prisma update `AiCreditAccount`; `PlatformAuditLog` eventType `admin.ai.block`
- [ ] `POST /api/admin/users/:userId/ai/unblock` — снять блокировку
  - `PlatformAuditLog` eventType `admin.ai.unblock`
- [ ] `GET /api/admin/users/:userId/coins/ledger` — просмотр `AiUsageLedger` (пагинация)
- [ ] `GET /api/admin/users/:userId/audit-log` — просмотр `PlatformAuditLog` для юзера

**Инварианты безопасности:**
- [ ] Все endpoints: `reason` (строка мин. 10 символов) — обязательный параметр
- [ ] Все endpoints: только owner/admin роль (middleware isAdmin)
- [ ] Нельзя удалять строки из `AiUsageLedger` — только reversal entries
- [ ] Нельзя редактировать `PlatformAuditLog` — append-only
- [ ] Нельзя напрямую писать в `AiCreditAccount.monthlyCreditsUsed` — только через сервисные функции
- [ ] Зачисление монет: максимум +5000 за одну операцию (safeguard)

**Frontend (Admin Panel):**
- [ ] Страница `/admin/users/:id` — вкладка «Тариф и монеты»
  - Текущий план + период + остаток
  - Кнопки: Назначить план / Заблокировать AI / Зачислить монеты / Списать монеты
  - Форма с `reason` обязательным полем
  - Preview изменения до подтверждения
- [ ] Таблица `AiUsageLedger` для пользователя (read-only)
- [ ] Таблица `PlatformAuditLog` для пользователя (read-only)

**Scope:**  
- `backend/src/services/adminBilling.service.ts` (новый)  
- `backend/src/routes/admin.routes.ts` (новые endpoints)  
- `frontend/src/features/admin/` (UserDetailPage → вкладка Billing)  
- `backend/test/adminBilling.service.test.ts`

**Запрещено:** не использовать Supabase; не удалять ledger-строки; не хардкодить userId; не создавать migrations без необходимости

---

### BL-057 — AI-FINANCE-1: AI cost & margin reporting — архитектура

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-27 (AI-FINANCE-1)  
**Обновлён:** 2026-05-27

**Что сделано:**
- `ai-workspace/decisions/ai-finance-reporting-architecture.md` создан
- Gap-анализ: `AiUsageLedger.providerCostUsd/providerCostRub` существуют, но NULL; нужны `durationMs` + `callStatus`
- Стоимость вычисляется on-the-fly из токенов + статического прайс-листа (не хранится в ledger)
- Определены 20+ метрик, дизайн dashboard (4 KPI + 4 таблицы), CSV-экспорт
- Roadmap AI-FINANCE-2 → AI-FINANCE-6 расписан по BL-058..BL-062

**Связанные документы:** `ai-finance-reporting-architecture.md`

---

### BL-058 — AI-FINANCE-2: Аддитивная миграция durationMs + callStatus + logAiCall

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** AI-FINANCE-1 ✅ (BL-057)

**Что нужно сделать:**
- Аддитивная Prisma-миграция: добавить `durationMs Int?` и `callStatus String?` в `AiUsageLedger`
- Обновить `logAiCall` в `ai-limits.service.ts`: принимать и писать `durationMs`, `callStatus`
- Обновить `claude.service.ts` `parseLeadText`: передавать `durationMs = Date.now() - started`, `callStatus = 'success'|'fallback'|'error'`
- Тесты: `logAiCall` с новыми полями; fallback path устанавливает `callStatus='fallback'`

**Scope:** `backend/prisma/schema.prisma` + новая миграция + `ai-limits.service.ts` + `claude.service.ts`  
**Запрещено:** не трогать Supabase; не менять другие поля ledger

---

### BL-059 — AI-FINANCE-3: aiProviderCost.service.ts — статический прайс-лист

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** AI-FINANCE-2 (BL-058)

**Что нужно сделать:**
- Новый файл `backend/src/services/aiProviderCost.service.ts`
- Экспортировать `computeProviderCost(model, inputTokens, outputTokens): { costUsd: number; estimatedPrice: boolean }`
- Прайс-лист (в коде, не в БД): opus-4-7 ($15/$75 per MTok), sonnet-4-6 ($3/$15), haiku-4-5 ($0.80/$4)
- Неизвестная модель: fallback на sonnet-4-6 цены + `estimatedPrice: true`
- Env var: `EXCHANGE_RATE_USD_TO_RUB` (default 90), `COIN_INTERNAL_PRICE_RUB` (default 5.0)
- Тесты: 4 теста — известные модели × корректный USD; неизвестная модель; zero tokens → 0

---

### BL-060 — AI-FINANCE-4: aiFinanceReport.service.ts + admin endpoints

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** AI-FINANCE-3 (BL-059)

**Что нужно сделать:**
- Новый файл `backend/src/services/aiFinanceReport.service.ts`
- Функции: `getFinanceReport(from, to, groupBy)` → агрегация из `AiUsageLedger`
- Новые admin endpoints в `admin.routes.ts`:
  - `GET /api/admin/ai/finance?from=&to=&groupBy=` → JSON report
  - `GET /api/admin/ai/finance/kpi?from=&to=` → 4 KPI числа
- Тесты: агрегация, нулевые периоды, деление на 0 → 0%, auth 401

---

### BL-061 — AI-FINANCE-5: Admin UI — «AI Финансы» вкладка

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned

**Зависимости:** AI-FINANCE-4 (BL-060)

**Что нужно сделать:**
- Добавить `'ai_finance'` в `Section` union type в `AdminPage.tsx`
- Новый компонент `AiFinanceSection.tsx`: 4 KPI cards + 4 таблицы + period filter
- Период: кнопки 7д / 30д / 90д + custom DatePicker
- Данные из `GET /api/admin/ai/finance`

---

### BL-062 — AI-FINANCE-6: CSV export endpoint

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned

**Зависимости:** AI-FINANCE-4 (BL-060)

**Что нужно сделать:**
- Endpoint `GET /api/admin/ai/finance/export?from=&to=&groupBy=`
- Content-Type: `text/csv; charset=utf-8`
- Content-Disposition: `attachment; filename="ai-finance-YYYY-MM.csv"`
- Колонки: createdAt, userId, feature, model, actionType, callStatus, success, inputTokens, outputTokens, cachedInputTokens, tokensUsed, durationMs, creditsSpent, costUsd, costRub, revenueRub, marginRub
- Auth: requireAdmin middleware

---

---

### BL-063 — ADMIN-INTEGRATIONS-ARCH-1: Platform integrations — архитектура

**Тип:** architecture  
**Приоритет:** P1  
**Статус:** ✔️ done — реализовано 2026-05-27 (ADMIN-INTEGRATIONS-ARCH-1)  
**Обновлён:** 2026-05-27

**Что сделано:**
- `ai-workspace/decisions/admin-integrations-architecture.md` создан
- Определены 2 категории: платформенные (admin-managed) и пользовательские (user-managed)
- Платформенные: Anthropic, OpenAI, YooKassa, Telegram Bot, Email/SMTP, Avito, Supabase
- MVP: read-only status page + `GET /api/admin/integrations/status` + `POST .../test`
- Правила маскирования: Anthropic first6+last4; Telegram token — никогда; SMTP pass — никогда
- Test results sanitization pipeline (strip sk-/long strings/truncate 200 chars)
- Rate limit: 1 test/provider/minute (in-memory)
- Audit log на каждый test call через PlatformAuditLog
- RBAC dependency: редактирование ключей заблокировано до ADMIN-RBAC-1 (BL-066)
- Roadmap: BL-063→BL-064→BL-066→BL-065

---

### BL-064 — ADMIN-INTEGRATIONS-1: Read-only integration status page + test endpoint

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** ADMIN-INTEGRATIONS-ARCH-1 ✅ (BL-063)

**Что нужно сделать:**

Backend:
- Новый `backend/src/services/integrationStatus.service.ts`: `buildIntegrationStatus()`, `testIntegration(provider)`, in-memory rate limit + test cache
- Новый `backend/src/controllers/admin.integrations.controller.ts`: `getStatus`, `test`
- В `admin.routes.ts`: `GET /integrations/status`, `POST /integrations/:provider/test`
- `maskApiKey(key)` — маскирует согласно правилам в архитектуре
- `sanitizeTestError(err)` — strip sk-/длинные строки/truncate 200
- `auditLogFireAndForget` на каждый test call

Frontend:
- Добавить `'integrations'` в `Section` type в `AdminPage.tsx`
- Новый `IntegrationsSection.tsx`: категории AI / Payments / Messaging / Infrastructure
- IntegrationCard: статус-индикатор + maskedKey + extraInfo + [Проверить] кнопка
- Test button: loading → OK latencyMs / ✗ sanitizedError

Tests:
- `buildIntegrationStatus()`: present → connected; missing → missing; masked key shape
- `maskApiKey()`: длинный ключ → корректная маска; короткий → `•••`
- `sanitizeTestError()`: паттерны sk- и длинные строки удалены
- Rate limiter: 2-й вызов → 429
- Integration: 401 без auth; 200 + cards array с auth; 400 unknown provider

**Scope:** `integrationStatus.service.ts` (новый) + `admin.integrations.controller.ts` (новый) + `admin.routes.ts` + `AdminPage.tsx` + `IntegrationsSection.tsx` (новый) + тесты  
**Запрещено:** редактирование ключей из UI; раскрытие полных значений секретов; логирование ключей

---

### BL-065 — ADMIN-INTEGRATIONS-2: Encrypted IntegrationSecret storage

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned

**Зависимости:** ADMIN-INTEGRATIONS-1 (BL-064), ADMIN-RBAC-1 (BL-066)

**Что нужно сделать:**
- Новая Prisma-модель `IntegrationSecret`: `provider`, `encryptedKey` (AES-256-GCM), `keyHint` (маска), `category`, `updatedBy`
- Аддитивная миграция (только CREATE TABLE)
- Env var `INTEGRATION_SECRETS_ENCRYPTION_KEY` (32 bytes base64)
- `integrationSecrets.service.ts`: `encryptKey()`, `decryptKey()`, `getKeyHint()` — никогда не возвращает plaintext
- `PUT /api/admin/integrations/:provider/secret` — owner only (ADMIN-RBAC-1 dependency)
- `DELETE /api/admin/integrations/:provider/secret` — owner only
- `PlatformAuditLog` на create/update/delete
- Приоритет при чтении: IntegrationSecret DB > env var

---

### BL-066 — ADMIN-RBAC-1: Role-based access control

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** ADMIN-INTEGRATIONS-1 (BL-064)

**Что нужно сделать:**
- Расширить механизм admin access: `owner` | `admin` | `support` | `finance` (stub уже есть в `admin.service.ts`)
- Новый middleware `requireRole('owner')` — для secret editing
- `GET /api/admin/integrations/status`: любой admin
- `POST /api/admin/integrations/:provider/test`: любой admin  
- `PUT /api/admin/integrations/:provider/secret`: только `owner`
- Миграция от `ADMIN_EMAILS` (flat list) к role-aware структуре
- PlatformAuditLog на role grant/revoke

**Примечание:** ADMIN-RBAC-1 блокирует ADMIN-INTEGRATIONS-2 — без него секреты нельзя редактировать из UI.

---

---

### BL-067 — INFRA-AI-TUNNEL-PROOF: Диагностика 403 Anthropic

**Тип:** infra-diagnostics  
**Приоритет:** P0  
**Статус:** ✔️ done — выполнено 2026-05-27

**Результат:**  
- RU/Timeweb → Anthropic: **403 Request not allowed**  
- EU/Amsterdam → Anthropic: **200 OK** (claude-sonnet-4-6, usage returned)  
- **Вывод:** outbound RU IP заблокирован Anthropic geo-filter. Ключ и workspace валидны.

---

### BL-068 — INFRA-EU-AI-GATEWAY: RU Core + EU AI Gateway — архитектура

**Тип:** architecture  
**Приоритет:** P0  
**Статус:** ✔️ done — 2026-05-27

**Документ:** `ai-workspace/decisions/ru-core-eu-ai-gateway-architecture.md`

**Ключевые решения:**
- RU Core (Timeweb) — источник правды: PostgreSQL, пользователи, coins, ledger, audit
- EU Gateway (Amsterdam VPS) — stateless proxy: no DB, no raw logs, no coin logic
- MVP: Anthropic-compatible proxy (`/anthropic/v1/messages`), HMAC-SHA256 auth
- HMAC: `x-gateway-signature = HMAC-SHA256(GATEWAY_SHARED_SECRET, requestBody)`
- `ANTHROPIC_API_KEY` переезжает на EU gateway; RU backend получает `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET`
- Rollback: если gateway недоступен → fallback parse, 0 Coins (без изменений UX)

---

### BL-069 — AI-GATEWAY-1: Реализация EU gateway сервиса

**Тип:** implementation  
**Приоритет:** P0  
**Статус:** ✔️ done — 2026-05-27

**Зависимости:** BL-068 ✅

**Что нужно сделать:**
- Создать `eu-gateway/` директорию в репозитории (или отдельный репозиторий)
- `src/index.ts`: Fastify app, `POST /anthropic/*` (HMAC verify → forward), `GET /health`
- `src/hmac.ts`: `verifySignature(body, sig, secret)` с `timingSafeEqual`
- `Dockerfile`: Node 22 alpine, multi-stage build
- `Caddyfile`: TLS termination для домена gateway
- `.env.example`: `ANTHROPIC_API_KEY`, `GATEWAY_SHARED_SECRET`, `PORT`
- Деплой на Amsterdam VPS: `docker build + docker run`
- Smoke test: `curl https://eu-gateway/health` → `{"status":"ok"}`
- Full test: `curl POST /anthropic/v1/messages` с правильной HMAC → 200 от Anthropic

**Env на EU VPS:**
```
ANTHROPIC_API_KEY=<переносится с Coolify>
GATEWAY_SHARED_SECRET=<random 32+ байт hex>
PORT=3100
```

---

### BL-070 — AI-GATEWAY-2: RU backend → EU gateway wiring

**Тип:** implementation  
**Приоритет:** P0  
**Статус:** ✔️ done — 2026-05-27

**Зависимости:** AI-GATEWAY-1 ✅ (BL-069)

**Что нужно сделать:**
- `backend/src/services/claude.service.ts`: заменить прямой вызов `api.anthropic.com` на вызов через `AI_GATEWAY_URL`
- Добавить `createHmac` из `node:crypto` для подписи тела
- Приоритет: если `AI_GATEWAY_URL` задан → gateway; иначе → fallback parse (0 coins)
- `AbortSignal.timeout(25_000)` на запрос к gateway
- В Coolify (RU): добавить `AI_GATEWAY_URL` + `AI_GATEWAY_SHARED_SECRET`
- Staging test: `🤖 Распознано AI` + `/ai_balance` падает на 1
- После успешного теста: убрать `ANTHROPIC_API_KEY` из Coolify RU env

**Env на RU backend (Coolify):**
```
AI_GATEWAY_URL=https://eu-ai.comisio.internal
AI_GATEWAY_SHARED_SECRET=<same as EU gateway>
# ANTHROPIC_API_KEY — удалить после верификации
```

**Тесты:**
- Unit: `computeGatewaySignature(body, secret)` — корректная HMAC
- Unit: `parseLeadText` без `AI_GATEWAY_URL` → fallback (0 coins)
- Integration: mock gateway 200 → `aiUsed: true`
- Integration: mock gateway 5xx → fallback, 0 coins

---

### BL-071 — AI-REDACTION-1: PII redaction перед EU gateway

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** AI-GATEWAY-2 ✅ (BL-070), SEC-GATEWAY-1 ✅ (BL-072)

**Что нужно сделать:**
- Запустить local phone/name extractor на тексте лида: `phone_regex`, `name_heuristic`
- Заменить найденные данные в тексте: `"+79001234567"` → `"PHONE_1"`, `"Иван"` → `"NAME_1"`
- Отправить redacted text на EU gateway → Anthropic
- Получить parsed JSON с плейсхолдерами: `{phone: "PHONE_1", name: "NAME_1", ...}`
- Подставить реальные значения обратно из step 1 результата
- Не хранить mapping на gateway — gateway stateless, mapping живёт только в RU backend request context
- Написать тесты: `redactLeadText(text)` → заменяет, `mergeRedactedResult(parsed, map)` → восстанавливает

**Цель:** предотвратить трансграничную передачу ПД (152-ФЗ) и снизить legal риск.  
**Блокирует:** широкое production использование при отсутствии DPA с Anthropic (SEC-LEGAL-1)

---

### BL-072 — SEC-GATEWAY-1: MVP security hardening

**Тип:** security  
**Приоритет:** P0  
**Статус:** ✔️ done — 2026-05-28

**Зависимости:** AI-GATEWAY-1 ✅ (BL-069), AI-GATEWAY-2 ✅ (BL-070)

**Что сделано:**

*EU gateway (`eu-gateway/src/`):*
- `hmac.ts`: `verifySignature` обновлён — message = `timestamp + "." + rawBody`; добавлен `isTimestampFresh()` с `Math.abs` защитой от clock skew; добавлен `signMessage()` helper; добавлен `toBodyString()` — нормализует `req.body` (string passthrough или JSON.stringify для object)
- `index.ts`: `x-gateway-timestamp` верификация через `isTimestampFresh`; `toBodyString(req.body)` вместо `req.body as string`; Fastify `parseAs:'string'` content type parser; TIMESTAMP_TOLERANCE_SEC=300; MAX_RPS=20
- `test/hmac.test.ts`: 31 тест — `isTimestampFresh` (10), `signMessage` (5), `verifySignature` (8), `toBodyString` (7), cross-side (1) — все pass

*RU backend (`claude.service.ts`):*
- `x-gateway-timestamp` header добавлен в gateway request
- `computeGatewaySignature(timestamp, body, secret)` — HMAC-SHA256(secret, `${timestamp}.${body}`)
- `backend/test/gateway-signing.test.ts`: 8 тестов — 152/152 pass

**Security invariants выполнены:**
- Replay attack: перехваченный запрос отклоняется через 5 мин
- Tampered body: `verifySignature` → false (timingSafeEqual)
- Old body-only format: регрессия-тест подтверждает rejection
- `toBodyString` fix: `req.body as JS object` больше не вызывает HMAC mismatch

**E2E результат (2026-05-28):**
- `https://ai-gateway.evometr.ru/health` → 200 ✅
- Gateway logs: `POST /v1/messages status=200 latencyMs=265` ✅
- Telegram → 🤖 Распознано AI → `/ai_balance` -1 Coin ✅

---

### BL-073 — AI-GATEWAY-STRUCTURED: Structured /ai/lead-parse endpoint

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned

**Зависимости:** SEC-GATEWAY-1 ✅ (BL-072), AI-REDACTION-1 ✅ (BL-071)

**Что нужно сделать:**
- EU gateway: добавить `POST /ai/lead-parse` endpoint
  - Input: `{requestId, model, maxTokens, systemPrompt, text}`
  - Output: `{requestId, content, model, inputTokens, outputTokens, durationMs, provider}`
  - Внутри: вызов Anthropic с перелаженными параметрами
- RU backend: добавить путь `callStructuredGateway()` в provider client
- Переключение: `AI_GATEWAY_ENDPOINT_MODE=proxy|structured` env var (default: proxy)
- После перехода на structured: RU backend не зависит от Anthropic wire format

---

### BL-074 — SEC-GATEWAY-2: IP allowlist + firewall + SSH hardening

**Тип:** security  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** SEC-GATEWAY-1 ✅ (BL-072)

**Что нужно сделать:**

*EU VPS:*
- SSH: `PasswordAuthentication no`, `PermitRootLogin no`; SSH key-only
- Создать non-root service user для gateway process
- UFW: `ufw allow from <admin_IPs> to any port 22`, `ufw allow 80`, `ufw allow 443`, `ufw deny default`
- Настроить `unattended-upgrades` для автообновлений безопасности

*Gateway code:*
- Реализовать `ALLOWED_BACKEND_IPS` env var (comma-separated): если задан — проверять `x-forwarded-for` / `req.socket.remoteAddress`; если IP не в списке → 403

*Docs:*
- Создать `ai-workspace/decisions/eu-gateway-server-hardening.md` с полным чеклистом
- Включить Docker hardening: `--restart unless-stopped`, pinned base images

---

### BL-075 — SEC-GATEWAY-3: mTLS research

**Тип:** research  
**Приоритет:** P3  
**Статус:** 💡 idea

**Зависимости:** SEC-GATEWAY-2 ✅ (BL-074)

**Что нужно сделать:**
- Исследовать возможность mTLS между RU backend и EU gateway
- Оценить сложность: cert generation, Coolify support, rotation
- Сравнить с текущим HMAC+timestamp: аналогичная защита, но разная реализация
- Вынести recommendation: нужно ли mTLS или HMAC достаточно

---

### BL-076 — SEC-SECRETS-1: Secret rotation runbook

**Тип:** security  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** SEC-GATEWAY-2 ✅ (BL-074)

**Что нужно сделать:**
- Создать `ai-workspace/security/secret-rotation-runbook.md`
- Сценарии ротации:
  - `GATEWAY_SHARED_SECRET` утечка → шаги с zero-downtime swap
  - `ANTHROPIC_API_KEY` утечка → revoke в Anthropic Console + новый ключ + deploy EU gateway
  - Staging vs production secrets — явно разделённые, никогда не пересекаются
- Задокументировать: где хранятся секреты (Coolify env), кто имеет доступ, как audit access
- Incident response checklist: leaked key → revoke → new secret → deploy → verify → audit

---

### BL-077 — SEC-OBS-1: Monitoring + spend anomaly alerts

**Тип:** infra  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** SEC-GATEWAY-1 ✅ (BL-072)

**Что нужно сделать:**
- Gateway healthcheck мониторинг: Coolify healthcheck + внешний uptime monitor (UptimeRobot бесплатный tier)
- Alert если `/health` не отвечает > 2 минуты
- Provider spend anomaly: мониторинг Anthropic Console spend — alert при >N USD/day (задать threshold)
- AiUsageLedger spend rate: запрос к PostgreSQL — если creditsSpent > X за час → alert в Telegram/email
- Логи gateway: centralized log collection (Loki + Grafana или Coolify built-in logs достаточно для MVP)

---

### BL-078 — SEC-LEGAL-1: Cross-border AI/privacy legal review

**Тип:** legal  
**Приоритет:** P1  
**Статус:** 📋 planned

**Зависимости:** AI-REDACTION-1 (BL-071) или explicit risk acceptance

**Что нужно сделать:**
- Составить чеклист для правовой оценки:
  - Соответствие 152-ФЗ при трансграничной передаче ПД через EU gateway → Anthropic
  - GDPR implications (если есть EU клиенты)
  - DPA (Data Processing Agreement) с Anthropic — получить и подписать Enterprise DPA
  - Consent basis для AI обработки текстов клиентов-риэлторов
  - Retention policy: Anthropic не хранит данные (если zero-data-retention включён)
- Задокументировать принятое решение: risk accepted / redaction required / DPA подписан
- Статус: 📋 planned — выполнить до массового production онбординга

---

### BL-079 — ADMIN-AI-FINANCE-1: Admin AI Finance dashboard + CSV export

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  
**Обновлён:** 2026-05-28

**Зависимости:** AI-FINANCE-2 ✅ (BL-058) — нужны заполненные поля в AiUsageLedger

**Что объединяет:** BL-059 (AI-FINANCE-3) + BL-060 (AI-FINANCE-4) + BL-061 (AI-FINANCE-5) + BL-062 (AI-FINANCE-6)

**Backend:**
- Новый `backend/src/services/aiFinanceReport.service.ts`:
  - `getFinanceKpi(from, to)` → 4 числа: totalRequests, totalCostUsd, totalCostRub, totalCoinsCharged, grossMarginPct
  - `getFinanceLedger(params)` → таблица с пагинацией + фильтры: dateRange, userId, model, actionType, callStatus
  - `exportFinanceCsv(from, to)` → CSV stream
- Новые endpoints в `admin.routes.ts`:
  - `GET /api/admin/ai/finance/kpi?from=&to=`
  - `GET /api/admin/ai/finance/ledger?from=&to=&userId=&model=&actionType=&callStatus=&page=&limit=`
  - `GET /api/admin/ai/finance/export?from=&to=` → `text/csv`

**Frontend:**
- Добавить `'ai_finance'` в `Section` union type в `AdminPage.tsx`
- Новый компонент `AiFinanceSection.tsx`:
  - 4 KPI cards: AI-запросы · провайдер $ · провайдер ₽ · монеты списаны · маржа %
  - Таблица: createdAt, user, actionType, model, inputTokens, outputTokens, costUsd, costRub, coins, callStatus
  - Фильтры: dateRange (7д/30д/90д/custom), userId, model, actionType, callStatus
  - Кнопка «CSV экспорт» → `GET /api/admin/ai/finance/export`
- Период: кнопки 7д / 30д / 90д + DatePicker

**Тесты:**
- `getFinanceKpi`: агрегация, пустой период → нули, деление на 0 → 0%
- `getFinanceLedger`: фильтр по callStatus, пагинация
- CSV: заголовки + строки + charset utf-8
- API: 401 без auth; 200 с данными; 400 при невалидных датах

**Scope:** `aiFinanceReport.service.ts` (новый) + 3 endpoints в `admin.routes.ts` + `AdminPage.tsx` + `AiFinanceSection.tsx` (новый)  
**Запрещено:** не менять Prisma schema (нет миграций); не раскрывать userId/email в CSV без маскирования; не логировать финансовые данные в plaintext

---

### BL-080 — PROD-ROLLOUT-1: Production rollout

**Тип:** deployment  
**Приоритет:** P1  
**Статус:** 📋 planned  
**Обновлён:** 2026-05-28

**Зависимости:** AI-FINANCE-2 ✅ (BL-058) — слепой деплой без финансовой видимости нежелателен

**Цель:** перенести все подтверждённые на staging изменения в production (evometr.ru).

**Чеклист:**
1. Все тесты pass (backend 152+, eu-gateway 31+)
2. `npm run build` чист на обоих пакетах
3. AI-FINANCE-2 задеплоен и верифицирован на staging — `durationMs`, `callStatus`, `providerCostUsd` заполняются
4. `git merge dev → main` (на локальной машине или через PR)
5. Coolify автодеплой production запущен
6. EU gateway уже деплоен — `curl https://ai-gateway.evometr.ru/health` → 200
7. Coolify production env: `AI_GATEWAY_URL=https://ai-gateway.evometr.ru` задан
8. `ANTHROPIC_API_KEY` удалён из RU production env (если ещё есть)
9. E2E: Telegram лид → `🤖 Распознано AI` → `/ai_balance` -1 → AiUsageLedger запись с заполненными полями
10. Admin panel: раздел «AI Финансы» показывает реальные данные

**Запрещено:** не делать `git push --force`; не пушить секреты; не деплоить пока тесты красные; не делать merge без явного подтверждения пользователя

---

---

### BL-086 — FOUNDER-LAB-v0.1: Founder-only visual sandbox

**Тип:** implementation  
**Приоритет:** Later  
**Статус:** ✅ done (2026-05-30)

v0.1 реализован: `frontend/src/components/internal/FounderVisualSandbox.tsx`, CSS `[data-founder-lab="on"]` overrides, DashboardLayout wiring. 8 ползунков, ⌘⇧D, localStorage auto-save.

> ⚠️ Этот инструмент — только для `me@samirgb.ru`. Не расширять доступ и не добавлять новые контролы без явного запроса product owner.

**Миссия:**  
После того как основное визуальное направление CRM-UX-1 определится — создать приватный визуальный sandbox только для Samir (me@samirgb.ru), чтобы он мог экспериментировать вживую с ощущением Comisio: шрифты, цвета, акцентный оттенок, radius карточек, прозрачность поверхностей, интенсивность glass, тени, glow, плотность, отступы, ширина дашборда, ощущение KPI карточек, glow AI-карточки и уровень motion.

**Это НЕ:**
- фича для пользователей
- настройки для всех adminов
- страница настроек пользователя
- billing/тарифы или маркетплейс тем
- публичный редактор дизайна

**Это ДА:**
- приватный инструмент основателя
- только для `me@samirgb.ru`
- локальные эксперименты
- в первую очередь localStorage-only
- скрыт за env-флагом
- быстрый путь к финальному премиум-виду Comisio

**Будущие требования доступа (все условия должны выполняться):**
1. `VITE_ENABLE_FOUNDER_LAB=true` (env-флаг)
2. Email аутентифицированного пользователя точно `me@samirgb.ru`
3. Пользователь аутентифицирован

**Будущее направление реализации:**
- Frontend-only первоначально. Без backend/DB.
- localStorage ключ: `comisio.founderVisualSandbox.v1`
- Скрытый shortcut: `Cmd/Ctrl + Shift + D`
- Опциональный маленький пункт «Lab» в user dropdown (только founder)
- Кнопка «Copy JSON» — экспорт выбранных значений для последующей вшивки в CSS-токены
- Кнопка Reset — восстановить дефолты
- Легко удалить — не влияет на обычных пользователей

**Возможные контролы (в будущем):**
- Accent color / hue
- Background darkness/lightness
- Surface opacity
- Glass blur / intensity
- Card radius
- Border opacity
- Shadow strength
- Glow strength
- AI card glow
- KPI card padding/density
- Font scale
- Dashboard max width
- Motion level

**Приоритет и порядок:**  
Добавлять после того как:
- CRM-UX-1 визуальное направление дашборда в основном определено
- Основные UX workflows стабильны
- Не приоритизировать выше текущей beta-стабильности UI
- Может выполняться до или после ARCH-REFACTOR-1 в зависимости от контекста

**Зависимости:** CRM-UX-1 (BL-081) — основные фазы выполнены

**Связанные:** AGENTS.md секция FOUNDER-LAB-1; product-roadmap FOUNDER-LAB-1 (P4.8)

---

---

### BL-087 — CLIENT-QUICKVIEW-1: Client quick-view модал

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  
**Зависимости:** CRM-UX-1 (BL-081) основные фазы завершены; ARCH-REFACTOR-1 (BL-085) желательно до

**Миссия:** реализовать MODAL-FIRST принцип для сущности «Клиент». Клик по клиенту в любом месте CRM открывает контекстный quick-view модал — без перехода на полную страницу.

**Содержимое модала:**
- Компактная карточка клиента: имя, телефон (форматированный), urgency, тип (покупатель/арендатор), источник
- Активные сделки клиента (компактный список)
- Последние задачи по клиенту (2-3 штуки)
- Быстрые действия: позвонить, написать в Telegram, создать задачу, создать показ
- Кнопка «Открыть полную карточку →» → `/app/dashboard/clients/:id`

**Технические ограничения:**
- Frontend-only логика; только существующие API endpoints
- Использовать shared ModalShell / ComisioModal примитив (из ARCH-REFACTOR-1)
- Не создавать новые backend routes для этой задачи
- Не менять Prisma схему

**Связанные:** MODAL-FIRST принцип в AGENTS.md; product-roadmap P4.9; BL-088, BL-089, BL-090

---

### BL-088 — TASK-QUICKVIEW-1: Task quick-view/edit модал

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  
**Зависимости:** CRM-UX-1 (BL-081) основные фазы завершены; CLIENT-QUICKVIEW-1 (BL-087) желательно первым

**Миссия:** реализовать MODAL-FIRST принцип для сущности «Задача». Клик по задаче открывает quick-view/edit модал. Задача — высокочастотное ежедневное действие: статус, детали, дедлайн.

**Содержимое модала:**
- Заголовок задачи, статус, приоритет, дедлайн
- Связанная сделка / клиент (если есть) — ссылка
- Описание (если есть)
- Быстрые действия: отметить выполненной, изменить дедлайн, изменить приоритет
- Inline редактирование заголовка и описания
- Кнопка «Открыть полную карточку →» → `/app/tasks/:id` (или задачи страница)

**Технические ограничения:**
- Frontend-only; только существующие API endpoints (tasksApi.updateStatus + patch)
- Использовать shared ModalShell
- Не создавать новые backend routes

**Связанные:** MODAL-FIRST принцип; BL-087, BL-089, BL-090

---

### BL-089 — SHOWING-QUICKVIEW-1: Showing quick-view/edit модал

**Тип:** implementation  
**Приоритет:** P1  
**Статус:** 📋 planned  
**Зависимости:** CRM-UX-1 (BL-081) основные фазы завершены; BL-087 желательно первым

**Миссия:** реализовать MODAL-FIRST принцип для сущности «Показ». Клик по показу открывает контекстный модал с деталями и быстрыми действиями.

**Содержимое модала:**
- Дата/время показа, объект, клиент
- Статус (planned/done/cancelled/no_show)
- Связанная сделка
- Быстрые действия: отметить результат (был/не был/отменён), перенести, комментарий
- Кнопка «Открыть полную карточку →» → `/app/calendar` или страница показа

**Технические ограничения:**
- Frontend-only; только существующие API endpoints
- Использовать shared ModalShell

**Связанные:** MODAL-FIRST принцип; BL-087, BL-088, BL-090

---

### BL-090 — PROPERTY-QUICKVIEW-1: Property quick-view модал

**Тип:** implementation  
**Приоритет:** P2  
**Статус:** 📋 planned  
**Зависимости:** CRM-UX-1 (BL-081) завершён; BL-087 и BL-088 реализованы; ARCH-REFACTOR-1 (BL-085)

**Миссия:** реализовать MODAL-FIRST принцип для сущности «Объект недвижимости». Клик по объекту открывает quick-view модал — адрес, характеристики, статус, связанные сделки.

**Содержимое модала:**
- Адрес, тип объекта, площадь, цена
- Статус (активный, под договором, продан/сдан)
- Связанные сделки (компактный список)
- Фото (первое, если есть)
- Быстрые действия: создать показ, прикрепить к сделке
- Кнопка «Открыть полную карточку →» → `/app/properties/:id`

**Технические ограничения:**
- Frontend-only; только существующие API endpoints
- Использовать shared ModalShell

**Приоритет P2 (не P1):** объекты кликают реже чем клиентов и задачи ежедневно. Реализовывать после BL-087 и BL-088.

**Связанные:** MODAL-FIRST принцип; BL-087, BL-088, BL-089

---

### BL-150 — DEPLOY-HARDENING-1: Согласовать CORS allowlist + проверить CSP

**Тип:** backend hardening (small runtime)  
**Приоритет:** P1  
**Статус:** ✅ done 2026-06-03  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R2, R18  
**Закрывает R2.** Полный retrospective: `ai-workspace/history/completed-work.md` → «DEPLOY-HARDENING-1 ✅ 2026-06-03».

**Миссия:** устранить расхождение между захардкоженным `https://test.evometr.ru` в `backend/src/app.ts:62` и документированным staging host (`staging.evometr.ru` в AGENTS.md и current-status.md). Проверить, что CSP wildcard `https://*.evometr.ru` достаточно покрывает staging+prod, либо сузить.

**Содержимое:**
- Перенести CORS allowlist в env (`CORS_ALLOWED_ORIGINS=...`) или хотя бы выровнять hardcoded хост с реальным staging
- Снять путаницу test.evometr.ru vs staging.evometr.ru — синхронизировать код и доки
- Добавить тест на CORS allowlist
- Проверить `resolveFrontendDistPath` corner cases (frontend-dist tests уже есть)

**Технические ограничения:**
- НЕ менять рантайм Telegram-бота
- Никаких новых зависимостей
- Owner approval перед merge (это affects production CORS)

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R2, R18); deployment doc

---

### BL-151 — SETTINGS-CONTRACT-1: Тесты для settings endpoints

**Тип:** backend test-only  
**Приоритет:** P1  
**Статус:** ✅ done 2026-06-03  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R3  
**Закрывает R3.** Добавлено 19 source-scan contract tests (backend 412 → 431/431 pass). Защищены: auth глобально + userId-scoping в каждом prisma/Supabase call + reveal-once API key contract + TeamMember owner-protection + module/role whitelist + 0 console-secrets. Known divergence Prisma plaintext API key storage задокументирована как **APIKEY-HASH-AT-REST-1** кандидат (часть SECURITY-HARDENING-1). Полный retrospective: `ai-workspace/history/completed-work.md` → «SETTINGS-CONTRACT-1 ✅ 2026-06-03».

**Миссия:** покрыть тестами `backend/src/services/settings.service.ts` (428 строк) и 8 routes — team CRUD, API key CRUD (reveal-once lifetime), notifications, modules, avatar upload.

**Содержимое:**
- Создать `backend/test/settings.test.ts` (или несколько файлов)
- Ownership tests: каждый endpoint доступен только владельцу
- API key lifecycle: создание → один показ → дальше hash-only
- Avatar upload: MIME/size limits (см. BL-152)
- Notifications/modules: формат payload, persistence

**Технические ограничения:**
- Только тесты, никаких изменений сервиса (если найден баг — отдельный микро-фикс)
- Использовать существующий source-scan + integration pattern

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R3, R8); test gaps

---

### BL-152 — AVITO-INTEGRATION-QA-1: Аудит + тесты Avito layer

**Тип:** backend audit + tests  
**Приоритет:** P1  
**Статус:** ✅ done 2026-06-03  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R1  
**Закрывает R1.** Добавлено 25 source-scan contract tests (backend 431 → 456/456). Защищены: 3 public + 8 authenticated routes boundaries; controller secret hygiene (никаких access/refresh tokens в API responses); OAuth flow (crypto.randomBytes state + lookup-before-exchange + one-time delete); webhook secret check; service ownership (sliding-window scan каждого Supabase chain user-scoped, с whitelisted indirect patterns); `ingestIncomingMessage` derives userId через `account.user_id` lookup (type-level защита); feed XML escapeXml на 5 entities + всех dynamic fields; logging hygiene (service 0 console.*, controller ≤1). **3 P3 findings documented (not fixed, out of scope):** F1 controller console.error → `AVITO-LOGGER-MIGRATE-1`; F2 plaintext tokens at-rest → `AVITO-TOKEN-ENCRYPT-AT-REST-1` часть SECURITY-HARDENING-1; F3 feed_token rotation → future. **0 P0/P1**, **0 runtime изменений**. Полный retrospective: `ai-workspace/history/completed-work.md` → «AVITO-INTEGRATION-QA-1 ✅ 2026-06-03».

**Миссия:** Avito-сервис — 846 строк + 3 публичных route (feed XML, incoming-message, oauth/callback) **без unit-тестов**. Сначала audit (OAuth state verification, public-route auth mechanisms, publication lifecycle, error handling), затем тесты.

**Содержимое:**
- Audit-отчёт `ai-workspace/reports/avito-integration-audit-1.md`
- Описать OAuth flow, state proof, callback validation
- Описать как защищены публичные routes (signature? secret? rate-limit?)
- Test file `backend/test/avito-*.test.ts`
- Тиньи фиксы если audit найдёт баги (с явным согласованием)

**Технические ограничения:**
- Не менять Avito wire format без owner approval
- Не логировать secrets/токены
- Никаких новых deps

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R1); integrations map

---

### BL-153 — SECURITY-HARDENING-1: Cookie flags + JWT + CSP

**Тип:** backend hardening (multi-phase)  
**Приоритет:** P2  
**Статус:** 🟡 partial — 1A done 2026-06-04 (logger migration + audit posture + PINNED deferred items); 1B+ deferred  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R9, R10, R14

**1A done 2026-06-04:** Backend security audit (cookie/JWT/bcrypt/CORS/CSP/rate-limit posture verified — все P0 уже correct); 4 tiny logger migrations (analytics + avito + telegram × 2 controllers — все console.error → logger.error по convention `logger.error('[scope] message', err)`); 12 new contract tests в `backend/test/security-hardening.contract.test.ts` + 2 existing tests tightened (≤N console.* → strict 0); 3 PINNED DEFERRED tests fail-when-regressed для APIKEY-HASH/AVITO-TOKEN-ENCRYPT/CSP-tightening. Backend tests 477 → 490/490. **0 schema/payload/auth изменений.** Retrospective: `completed-work.md` → «SECURITY-HARDENING-1A ✅ 2026-06-04».

**Deferred (требуют schema или broad policy):**
- **1B SECURITY-HARDENING-1B** — CSP wildcard tightening (per-env explicit connectSrc list; test matrix staging+prod+Mini App WebView)
- **APIKEY-HASH-AT-REST-1** — schema change + dual-write migration
- **AVITO-TOKEN-ENCRYPT-AT-REST-1** — encryption strategy + key management + migration
- **AVITO-FEED-TOKEN-ROTATION-1** — rotation API + UI

**Миссия:** проверить и при необходимости подтянуть security-настройки auth/JWT/CSP.

**Содержимое:**
- Cookie flags в production: `httpOnly` + `Secure` + `SameSite=Lax` (или `Strict`) — verify в `backend/src/utils/jwt.ts`
- JWT expiration / rotation policy — задокументировать; решить про refresh
- Production CSP — сузить `https://*.evometr.ru` wildcard если можно
- Avatar upload MIME/size guard (если не покрыто BL-151)
- Тесты на найденные изменения

**Технические ограничения:**
- Owner approval перед изменением cookie flags (может разлогинить активных)
- Не трогать JWT secret rotation без отдельного runbook
- Никаких новых зависимостей

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R8, R9, R10, R14)

---

### BL-154 — TELEGRAM-BACKEND-QA-1: Тесты bot endpoints + webhook design review

**Тип:** backend tests + design review  
**Приоритет:** P2  
**Статус:** ✅ done 2026-06-04  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R4, R13  
**Закрывает R4.** Добавлено 21 source-scan contract tests (backend 456 → 477/477) для Telegram backend layer (20 endpoints: 3 user-auth + 16 bot-secret + 2 webhook). Защищены: webhook auth с другим header `x-telegram-bot-api-secret-token` + sendStatus(200)-before-async-handler pattern (anti-block Telegram retry) + handleBotWebhook @deprecated marker (ADR-009 — polling bot заменил commands); rate-limit bypass design lock (app.ts mount order + explanatory comment); cross-tenant pending endpoints (3) под bot secret + response shape whitelist + filter подключённых users; AI balance response shape без provider secrets; Mini App auth controller (initData type guard + SAFE_INIT_DATA_ERRORS whitelist + server-resolved userSettings.telegramChatId + safe response shape); bot rent actions используют settings.userId (не chatId) + closed BOT_RENT_ACTIONS enum; logging hygiene (service 0 console.*, controller ≤2 documented F1). **3 P3 findings documented (not fixed, out of scope):** F1 controller 2× console.error → `TELEGRAM-LOGGER-MIGRATE-1`; F2 pending endpoints cross-tenant by trusted-server design → no fix; F3 mark-before-delivery idempotency trade-off → optional `TELEGRAM-REMINDER-RETRY-1`. **0 P0/P1**, **0 runtime изменений**. Avoided duplication с `telegram-intake.contract.test.ts` (28+ existing tests на AI ledger + linkToken). Полный retrospective: `ai-workspace/history/completed-work.md` → «TELEGRAM-BACKEND-QA-1 ✅ 2026-06-04».

**Миссия:** покрыть тестами bot endpoints, не покрытые intake-тестом; пересмотреть design webhook rate-limit (сейчас он намеренно отключён — нужен формальный design review).

**Содержимое:**
- Тесты для `pending-reminders`, `pending-post-showing`, `pending-follow-ups`, `ai-balance`, `schedule-showing`, `rent-action`, `rent-stage`
- Webhook rate-limit design: нужен ли per-`x-telegram-bot-secret` лимит? Per-user? Какие alerts?
- Краткий design note в audit-отчёт

**Технические ограничения:**
- НЕ менять production telegram-bot env без отдельного task (CRM_API_URL должен включать `/api`; NODE_OPTIONS=--dns-result-order=ipv4first)
- Не логировать bot secret
- Никаких новых зависимостей

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R4, R13); production rollout gotchas

---

### BL-155 — BACKEND-TEST-GAPS-1: analytics + deals CSV export + properties photo delete

**Тип:** backend tests only  
**Приоритет:** P2  
**Статус:** ✅ done 2026-06-04  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R6, R12  
**Закрывает R6 + R12.** Добавлено 17 source-scan contract tests в `backend/test/backend-test-gaps.contract.test.ts` (backend 503 → 520/520). Защищены: **analytics** route+controller+service (authMiddleware, req.userId!, oба paths user-scoped, response shape only numeric aggregates); **deals CSV export** (Content-Type/Disposition/UTF-8 BOM, csvEscape null+quote+wrap, 9-column whitelist, 0 forbidden fields, routing order /export.csv ПЕРЕД /:id); **property photo delete** (auth, no body storagePath trust, ownership check `fetchProperty` ПЕРЕД deleteMany, double-scoped `{id, propertyId}`). **3 P3 findings (PINNED DEFERRED, not fixed):** F1 csvEscape always-quote strategy (standard-compliant) → future DEALS-CSV-ESCAPE-EXPLICIT-1; F2 exportDealsCsv без row limit → future DEALS-CSV-EXPORT-LIMIT-1; F3 deletePhoto не cleanup external storage → future PROPERTY-PHOTO-STORAGE-CLEANUP-1. **0 P0/P1**, **0 runtime изменений**. Полный retrospective: `ai-workspace/history/completed-work.md` → «BACKEND-TEST-GAPS-1 ✅ 2026-06-04».

**Миссия:** добить gaps в test coverage backend-а.

**Содержимое:**
- `backend/test/analytics.test.ts` — endpoint /api/analytics, ownership, форматы
- `backend/test/deals-csv.test.ts` — `/api/deals/export.csv` (ownership + формат + escape)
- Property photo delete (если не покрыт)

**Технические ограничения:**
- Тесты only; никаких изменений сервисов
- Source-scan + integration pattern по существующим примерам

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R6, R12)

---

### BL-156 — LEGACY-SUPABASE-CLEANUP-1: Удалить остатки Supabase auth

**Тип:** removal cleanup  
**Приоритет:** P2  
**Статус:** 📋 planned (требуется owner confirm)  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R11

**Миссия:** убрать `USE_SUPABASE_AUTH=true` branch из auth middleware и legacy миграции `backend/scripts/supabase/`, если owner подтвердит, что они больше не нужны.

**Содержимое:**
- Owner confirm: prod не использует Supabase auth ни в каком виде
- Удалить ветку из `auth.middleware.ts:12`
- Удалить `backend/scripts/supabase/` (или перенести в archive)
- Удалить упоминания из env-доков
- Тесты на то, что middleware работает без флага

**Технические ограничения:**
- НЕ запускать в prod до owner confirm
- Не удалять, если есть хоть один deployment, который читает Supabase
- Никаких db push / migrate

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R11); legacy cleanup

---

### BL-157 — BACKEND-DOCS-1: Backend developer handbook

**Тип:** docs only  
**Приоритет:** P3  
**Статус:** ✅ done 2026-06-04 (как BACKEND-DEVELOPER-HANDBOOK-1)  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R15  
**Закрывает R15 + BL-157.** NEW `ai-workspace/architecture/comisio-backend-developer-handbook.md` (~1100 строк, 20 секций) — practical handbook для developer/agent (daily work focus, не theoretical). Содержит: local setup; env tables (3 verified .env.example); commands в 4 классах (safe daily / validation / approval / forbidden); Prisma workflow + 2-step removal; 10-step add-endpoint checklist; how-to-add-test с 5 типов + templates; contract-tests explanation (table 9 файлов); ownership/auth/AI ledger/integrations checklists; deploy/staging flow; pre-commit checklist; 15-item forbidden top-list; troubleshooting table (15+ failures); where-to-read-more table; copy-paste handoff. **3 documentation gaps documented как "needs follow-up"** (FU1 backend/.env.example legacy ANTHROPIC_API_KEY; FU2 AI_GATEWAY_ORIGIN/SHARED_SECRET не документированы; FU3 Telegram bot prod env gotchas только в handbook не в .env.example). Источник истины — verified package.json + */.env.example + existing architecture doc; никаких выдуманных commands/env vars. **0 runtime изменений.** Retrospective: `ai-workspace/history/completed-work.md` → «BACKEND-DEVELOPER-HANDBOOK-1 ✅ 2026-06-04».

**Миссия:** собрать единый backend handbook: инвентарь one-off scripts, таблица env vars, deploy flow, ссылки на audit-отчёт.

**Содержимое:**
- `ai-workspace/docs/backend-handbook.md` (или подобный путь)
- Список scripts в `backend/scripts/` с описанием каждого (`fix-deal-types.ts`, `grant-ai-credits.ts`, `reset-password.ts`, ...)
- Таблица env vars (verified) — из `backend-architecture-audit-1.md` Section 3
- Deploy flow на staging/prod (ссылка на existing деплой-доки)
- Линки на audit + Section 12 rules

**Технические ограничения:**
- Только docs; никаких runtime изменений
- Никаких новых зависимостей

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R15); developer onboarding

---

### BL-160 — BACKEND-CONTRACT-HARDENING-1: Validation discipline pinned source-scan тестами

**Тип:** backend test-only + handbook update  
**Приоритет:** P2  
**Статус:** ✅ done 2026-06-04  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R5

**Закрывает R5.** 13 новых contract tests в `backend/test/backend-contract-hardening.contract.test.ts` (backend 490 → 503/503). Pin discipline: каждая mutating route либо validation pattern (A/B/C) либо documented exception с rationale (37 documented exceptions); controllers НЕ trust req.body.userId/ownerId; routes НЕ импортируют prisma; controllers импортируют prisma напрямую только в 2 whitelisted (`tasks`, `auth`); global error handler не leak stack/err.* в response; 13 CRM core schemas присутствуют в `validators/schemas.ts`. **3 PINNED DEFERRED tests** для F1 (settings notifications без Zod → future SETTINGS-NOTIFICATIONS-SCHEMA-1), F2 (dealsController.updateShowing inline-only → DEALS-SHOWING-SCHEMA-1), F3 (tasks.controller direct prisma — legacy exception, future TASKS-SERVICE-EXTRACT-1). Architecture handbook Section 6 расширен "Discipline" + "Known gaps" sub-sections, Section 17 — 3 новых approval-required правила (удаление validate() / новый exception без rationale / новый controller с direct prisma). **0 runtime изменений, 0 P0/P1 findings.** Полный retrospective: `ai-workspace/history/completed-work.md` → «BACKEND-CONTRACT-HARDENING-1 ✅ 2026-06-04».

---

### BL-159 — BACKEND-ARCHITECTURE-DOCS-1: Стабильные backend architecture rules

**Тип:** docs-only  
**Приоритет:** P2  
**Статус:** ✅ done 2026-06-03  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 + DEPLOY-HARDENING-1

**Миссия:** конвертировать audit-снимок в living rules для будущих агентов. Артефакт: `ai-workspace/architecture/comisio-backend-architecture.md` (~800 строк, 18 секций) — backend stack, request lifecycle, route→controller→service pattern, validation patterns, ownership rules, auth/admin, Prisma rules, AI ledger money-critical, settings rules, integrations boundaries, error handling, tests strategy, deploy assumptions, 10-step how-to-add-feature checklist, do-not-touch list, 16 known inconsistencies → hardening blocks mapping. **0 runtime изменений.** Полный retrospective: `ai-workspace/history/completed-work.md` → «BACKEND-ARCHITECTURE-DOCS-1 ✅ 2026-06-03».

**Связанные:** BL-150 (DEPLOY-HARDENING-1 done), BL-151 (SETTINGS-CONTRACT-1 next P1), BL-157 (BACKEND-DEVELOPER-HANDBOOK-1 natural follow-up)

---

### BL-166 — FRONTEND-DEPENDENCY-AUDIT-FIX-1: Close GHSA-2j2x-hqr9-3h42 (react-router)

**Тип:** dependency patch (security)  
**Приоритет:** Quality gate blocker  
**Статус:** ✅ done 2026-06-04  
**Источник:** owner reported Quality pipeline failure from `npm audit --omit=dev`

**Root cause:** `react-router-dom@6.30.3` (transitively `react-router@6.30.3`) had moderate vulnerability **GHSA-2j2x-hqr9-3h42** (open redirect via path starting `//` — protocol-relative URL reinterpretation). Vulnerable range `6.7.0 - 6.30.3`. **Resolution:** updated only `react-router-dom` от `^6.30.3` до `^6.30.4` (latest v6 release; single patch increment; v7 explicitly **NOT** upgraded per owner approval requirement). Used `npm install react-router-dom@6.30.4 --workspace frontend --save` (NOT `npm audit fix` — avoided blind transitive bumps). **Diff surgical:** 2 files (frontend/package.json + package-lock.json), 3 packages (react-router-dom 6.30.3→6.30.4, react-router 6.30.3→6.30.4, transitive @remix-run/router 1.23.2→1.23.3). **0 unrelated churn.** **Post-fix `npm audit --omit=dev` → 0 vulnerabilities**. Route paths preserved (все `/`, `/auth/*`, `/tg/*`, `/admin`, `/app/*` unchanged); PERF-1 lazy + PERF-2 manualChunks intact (`react-vendor` chunk 247.76→247.72 kB, marginally smaller). 0 backend/Prisma/API payload/auth/AI ledger/Telegram/EU gateway/CI changes. Validation: audit ✅, frontend build ✅ no Vite warning, backend 536/536 ✅, gateway 31/31 ✅, predeploy ✅. Полный retrospective: `ai-workspace/history/completed-work.md` → «FRONTEND-DEPENDENCY-AUDIT-FIX-1 ✅ 2026-06-04».

---

### BL-167 — CALENDAR-INTERACTION-FIX-1: Calendar event clicks + future empty state

**Тип:** frontend fix + source-scan regression
**Приоритет:** P1
**Статус:** ✅ done 2026-06-04
**Источник:** owner manual browser UI smoke findings

**Root cause #1:** `MonthView`/`WeekView` event chips only called `e.stopPropagation()` and never opened entity detail/quickview.
**Root cause #2:** `CalendarPage` replaced the whole month/week grid with global `EmptyState` when `events.length === 0`, so a future empty period looked broken.

**Fix:** frontend-only. Added `onEventClick` wiring through `CalendarPage` → `MonthView`/`WeekView`; event chips now open existing `TaskQuickView`, `ShowingQuickView`, or `DealQuickView`. Showing events now carry both `showing.id` (`entityId`) and parent `dealId`. Empty future month/week keeps the calendar grid and renders compact `.cal-period-empty` CTA inside `.cal-shell`. Month/week switching, routes, APIs, payloads, and event colors preserved. `scripts/pre-deploy.sh` now has a lightweight Calendar interaction invariant source-scan.

**Validation:** frontend build ✅; backend 536/536 ✅; backend build ✅; gateway 31/31 ✅ via `npm --prefix eu-gateway test` (root `--workspace eu-gateway` is unavailable); predeploy ✅.

**Files:** `frontend/src/features/calendar/{CalendarPage.tsx,utils.ts,calendar.css}`, `frontend/src/features/calendar/components/{MonthView.tsx,WeekView.tsx}`, `scripts/pre-deploy.sh`, docs sync.

---

### BL-168 — CALENDAR-EVENT-UX-FIX-1: Compact Calendar event chips + robust click controls

**Тип:** frontend UX fix + source-scan regression  
**Приоритет:** P1  
**Статус:** ✅ done 2026-06-04  
**Источник:** owner re-check after CALENDAR-INTERACTION-FIX-1

**Root cause:** event opening data path existed, but month day cells were `<button>` elements containing clickable event `<div>`s, creating weak interactive semantics. Long chip text also had incomplete shrink guards: grid tracks used `1fr`, child title spans lacked `min-width: 0`, and event chips lacked full `max-width` / fixed compact height constraints.

**Fix:** frontend-only. Month/week event chips are semantic buttons with `aria-label`; month day cells are `div role="button" tabIndex={0}` with Enter/Space handling so empty-day create still works. CalendarPage adds defensive route fallbacks for missing in-memory entities and removes calendar console logging. CSS keeps chips compact/truncated via `minmax(0, 1fr)`, `.cal-event-title`, `min-width: 0`, `max-width: 100%`, compact fixed height, and ellipsis. Empty future grid behavior from BL-167 preserved. Event colors/month-week switching/routes/APIs/payloads preserved.

**Regression:** NEW `backend/test/calendar-ui.contract.test.ts` source-scan pins click path, semantic buttons, compact CSS, shrinkable grid tracks, and no native dialogs/console in calendar files.

**Staging:** owner verification pending after dev deploy; BROWSER-UI-SMOKE-1 remains partial, REAL-DEVICE-QA-1 open.

---

### BL-182 — CLIENT-CREATE-MODAL-1: modal-first client creation

**Тип:** frontend-only minimal new component + page wiring + source-scan contract test
**Приоритет:** P2/P3 modal-first consistency
**Статус:** ✅ done 2026-06-04
**Источник:** owner browser UI smoke — "Новый клиент" navigated to heavy ClientNewPage instead of opening modal

**Diagnosis:** unlike BL-181 (task), there was no existing `CreateClientModal`. But the shared `ClientForm` (RHF+Zod, used by ClientEditPage) is the right primitive to wrap. Three entry points affected: ClientsListPage primary `<Link>`, EmptyState button navigate, FAB navigate.

**Fix (frontend-only, reuses existing primitives):**
- NEW `CreateClientModal` (~80 lines) — wraps existing `ClientForm` in `ModalShell`, uses `clientsApi.create` with byte-for-byte same `ClientFormData` payload as `ClientNewPage` (including email lowercase normalization), saving-state close guard, `onCreated` callback.
- `ClientsListPage` — `<Link>`→`<button setCreateOpen>`, EmptyState `onButtonClick`→`setCreateOpen`, gated modal render with `onCreated`: close + `setNotice('Клиент создан')` + bump existing `reloadKey` (existing refetch `useEffect` reused — no new wiring).
- `FloatingActionButton` — `onCreateClient?: () => void` prop mirroring `onCreateDeal`/`onCreateTask` pattern; client action `onCreateClient ? onCreateClient() : navigate('/app/dashboard/clients/new')` (deep-link fallback).
- **`DashboardLayout` intentionally NOT wired** per prompt's explicit bundle hygiene caution — main bundle stays effectively unchanged (+0.06 kB only from FAB prop type); modal weight lives on the lazy `ClientsListPage` chunk.
- `/app/dashboard/clients/new` route + `ClientNewPage` (heavy verbose UX) preserved as deep-link fallback.

**Reuses everything** — existing `ClientForm` (no validation duplication), `clientsApi.create`, `ModalShell`, `reloadKey` refetch pattern, `setNotice` + `NoticeBanner`, `getApiErrorMessage`.

**Контракт сохранения:** 0 backend / Prisma / API / payload / dependency / data mutation изменений; 0 new patterns; 0 new test infrastructure. `ClientForm` / `ClientNewPage` / `ClientEditPage` / `clientsApi` / `DealQuickView` / `ClientQuickView` / task client-select flows / FAB deal+task actions — все unchanged.

**Tests:** NEW `backend/test/client-create-modal.contract.test.ts` (15 source-scan tests): CreateClientModal + ModalShell + reuses ClientForm; clientsApi.create + email normalization; onClose/onCreated + saving guard; **ClientForm shape preserved** (regression guard for ClientEditPage); ClientsListPage primary button (`<button>` not `<Link>` regression guard) + EmptyState modal wiring + reloadKey bump; FAB onCreateClient prop + deep-link fallback; **FAB task + deal regression guards** (BL-181 carry-over); Router `/app/dashboard/clients/new` preserved; ClientNewPage not modified; no native dialogs/console; backend `clients.routes.ts` not modified.

**Validation:** frontend build ✅ 661ms (main 202.34 → 202.40 kB +0.06 kB; ClientsListPage chunk 10.87 → 15.35 kB +4.48 kB on lazy chunk — **main bundle hygiene preserved**), backend **728/728** (713 baseline + 15 new), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → `/app/clients` primary "Новый клиент" button opens modal in-place; client created → list refreshes via `reloadKey` + "Клиент создан" notice; Cancel works; mobile usable; EmptyState path opens modal; `/app/dashboard/clients/new` deep-link still works; Deal/task flows that select existing clients unbroken; FAB navigates to fallback (DashboardLayout intentionally not wired per bundle hygiene).

**Open browser smoke findings, НЕ закрыты этим fix:** DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open. PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred.

---

### BL-183 — DASHBOARD-ACTION-OVERLAP-FIX-1: Dashboard CTA action arrow vs desktop drag-grip overlap

**Тип:** frontend-only CSS-only scoped fix + 2 marker classes + source-scan contract test
**Приоритет:** P2 visual polish
**Статус:** ✅ done 2026-06-05
**Источник:** owner browser UI smoke — CTA action arrow ("Все →") в правом верхнем углу draggable Dashboard-блока перекрыт desktop drag-grip на hover

**Diagnosis:** Каждый draggable grid block рендерит wrapper (`relative group ${BLOCK_SPANS[id]}` + DnD handlers) с двумя children: (a) drag grip — `<div class="hidden lg:block absolute top-2.5 right-2.5 z-20 ...">` (28×28 box, `opacity-0 group-hover:opacity-100`); (b) `<div class="dash-liquid-card">` с padding 20px 22px содержащий CHead row с action `<Link>Все →</Link>` в правом краю. Geometry: card padding-right = 22px → action's right edge at 22px от wrapper edge; grip's right-offset = 10px + width 28px → grip's left edge at 38px. Overlap ≈ 16px на hover. Mobile (<1024px) unaffected — grip там `hidden lg:block`.

**Fix (CSS-only, scoped to `.dash-*` namespace, zero behavior change):**
- JSX: 2 marker classes — `dash-grid-block` на outer draggable block wrapper, `dash-card-head` на CHead function's flex header `<div>` (для CSS selector anchor).
- CSS: 1 scoped rule в dashboard.css — `@media (min-width: 1024px) { .dash-grid-block .dash-card-head { padding-right: 36px } }` (28px grip width + 8px breathing → action's right edge перемещается с 22px до 36px, clear от grip's left edge at 38px).
- **Scope leak-proof:** AI Command Strip + KPI rows используют ту же `CHead` функцию но они над draggable grid и не получают `.dash-grid-block` wrapper class — fix scoped strictly to draggable blocks.

**Не трогаем:** DnD JSX (`draggable`/`onDragStart`/`onDragEnd`/`onDragOver`), grip position (`absolute top-2.5 right-2.5 z-20`), grip mobile-hide (`hidden lg:block`), `opacity-0 group-hover:opacity-100` reveal pattern, `.dash-mobile-hint` MOBILE-FIX-1A indicator, `KPI` row, `AICommandStrip`, `DashboardWidget` content, dashboard data fetching / suggestion logic, other `CHead` usages outside draggable blocks. Token discipline preserved (no `#2D5BFF` / Tailwind blue introduced).

**Контракт сохранения:** 0 backend / Prisma / API contract / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений.

**Tests:** NEW `backend/test/dashboard-action-overlap.contract.test.ts` (10 source-scan tests): A. scoped lg+ rule with selector pair + value (36px) + `.dash-mobile-hint` MOBILE-FIX-1A regression guard; B. CHead marker class on header div + draggable wrapper marker class on `${BLOCK_SPANS[id]}` element; C. grip retains `hidden lg:block absolute top-2.5 right-2.5 z-20` + `onDragStart`/`onDragEnd`/`onDragOver` handlers preserved verbatim; D. no native dialogs/console in DashboardPage + scoped rule не вводит #2D5BFF / Tailwind blue (token discipline); E. FAB BL-181 `onCreateTask` + BL-182 `onCreateClient` props carry-over regression guards + no backend file mentions DASHBOARD-ACTION-OVERLAP-FIX-1 (frontend-only).

**Validation:** backend **738/738** (728 baseline + 10 new), backend build ✅ tsc, gateway 31/31 ✅, frontend build ✅ 470ms (main `index` 202.40 kB **unchanged** — CSS-only fix on lazy `DashboardPage` chunk 33.73 kB), `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** deploy dev → reload Dashboard at desktop (≥1024px) → hover draggable block → grip visible top-right, "Все →" clearly to left of grip (no overlap, ≥8px breathing); click "Все →" → navigation works (no dead-clicks in former overlap zone); drag block by grip → DnD identical; <1024px → grip hidden, `.dash-mobile-hint` shown, no padding shift on CHead rows; KPI row + AI Command Strip — no unintended padding shift (rule scoped to `.dash-grid-block`).

**Open browser smoke findings, НЕ закрыты этим fix:** AI-ICON-CONSISTENCY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open. PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred.

---

### BL-186 — PROD-ROLLOUT-READINESS-1: production rollout readiness audit (no deploy, no merge)

**Тип:** audit/docs/status (no feature code; no merge to main; no deploy)
**Приоритет:** P1 gate before PROD-ROLLOUT-1 v2
**Статус:** ✅ done 2026-06-05 (audit completed; rollout itself remains pending owner approval)
**Источник:** owner request after BL-185 закрыл BROWSER-UI-SMOKE-1 code-level + owner manually проверил продукт

**Контекст:** Owner проверил продукт вручную в браузере после BL-184/BL-185 и решил перейти к PROD-ROLLOUT-1 v2 без physical device QA session — REAL-DEVICE-QA-1 (BL-128) **owner-deferred**, не closed. Нужен честный readiness audit с verdict READY/BLOCKED + rollout/rollback plan.

**Audit results:**

1. **Git state:**
   - Branch: `dev` (correct).
   - Tip: `e00a9c9 docs(qa): finalize BROWSER-UI-SMOKE-1 status` (BL-185).
   - `dev` vs `origin/dev`: 0 ahead / 0 behind (synced).
   - `dev` vs `main` (`6987116 docs: mark production rollout complete`): 164 commits ahead, 0 behind (clean fast-forward possible).
   - Working tree: clean except pre-existing untracked `ai-workspace/.DS_Store` + 2 `*.docx` (not introduced by recent blocks).

2. **Validation suite (all green):**
   - `git diff --check` clean.
   - `npm run build --workspace frontend` clean in 676ms (main `index` 202.59 kB; gzip 56.85 kB).
   - `npm test --workspace backend`: **753/753 pass**, 0 fail, duration ~7s.
   - `npm run build --workspace backend` clean (`tsc`).
   - `npm --prefix eu-gateway test`: 31/31 pass.
   - `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅ passed.

3. **Prisma drift dev vs main:**
   - 1 new migration: `backend/prisma/migrations/20260531062404_add_task_client_id/migration.sql`.
   - Contents: `ALTER TABLE "deal_tasks" ADD COLUMN "clientId" TEXT;` + `CREATE INDEX "deal_tasks_clientId_idx" ON "deal_tasks"("clientId");` + `ADD CONSTRAINT "deal_tasks_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;`.
   - Safety: **additive, nullable, backwards-compatible**. No `DROP COLUMN`, no `NOT NULL` adds, no data backfill required. Existing rows get `NULL`. ON DELETE SET NULL → no cascade delete risk.
   - `schema.prisma` delta: 16 lines (+10/-6) — adds `clientId String?` + relation на `Task` model.

4. **Production state (per memory):**
   - PROD-ROLLOUT-1 v1 completed **2026-05-29**; comisio.ru live.
   - Primary frontend: https://comisio.ru; primary API: https://api.comisio.ru/api; Mini App: https://comisio.ru/tg/auth.
   - main @ `6987116` (`docs: mark production rollout complete`).
   - **Bot env gotchas (carry-over from PROD-ROLLOUT-1 v1):**
     - `CRM_API_URL` **MUST** include `/api`: `https://api.comisio.ru/api` — без `/api` все bot→backend calls дают 404.
     - `CRM_APP_URL=https://comisio.ru` (отдельная env var для Mini App link generation).
   - This rollout is **PROD-ROLLOUT-1 v2** — bringing BL-164..BL-185 fix train (164 commits + 1 Prisma migration) to prod.

5. **Known deferred (non-blocker):**
   - `PROPERTY-THUMBNAIL-RAIL-DEFERRED-1` — hero (BL-175) + photo viewer (BL-171) работают; BL-178 закрыл thumbnail rail thin-strip; deferred carry-over покрывает потенциальную дальнейшую rail polish exploration. **Не блокер** для PROD-ROLLOUT-1 v2.
   - `REAL-DEVICE-QA-1 (BL-128)` — owner-deferred. Не closed. Post-rollout mobile issues → отдельные fix-blocks.
   - F-PROD-1 / F-TASK-1 / F-AI-1 / F-CSP-1 P3 carry-overs — no change.

6. **No P0/P1 blockers found:**
   - 0 failing tests.
   - 0 uncommitted runtime changes.
   - 0 destructive Prisma migrations.
   - 0 main drift conflicts (clean fast-forward path).
   - 0 dangerous untracked files (only macOS `.DS_Store` + binary `*.docx` docs).

**Verdict: READY** for PROD-ROLLOUT-1 v2 pending explicit owner approval.

**Не трогаем (compliance с PROD-ROLLOUT-READINESS-1 constraints):** no merge dev → main; no push main; no production deploy; no Prisma schema change; no migrations added; no backend/frontend behavior change; no auth / AI ledger / Telegram bot runtime / EU gateway / dependencies; no property thumbnails; no backend refactor; no "while-I'm-here" refactors.

**Rollout plan for PROD-ROLLOUT-1 v2 (next block, with owner approval):**

Pre-merge checks (CLI, on dev):
1. Re-run validation suite (this audit's baseline).
2. Verify `dev` is at expected tip + `git diff --check` clean.
3. Verify Prisma migration list matches dev expectations (only the additive `add_task_client_id` is new).
4. Snapshot env vars list for prod (especially `CRM_API_URL`, `CRM_APP_URL`).

Merge:
1. `git fetch origin && git checkout main && git pull --ff-only origin main`.
2. `git merge --ff-only dev` (fast-forward only — fail if not possible).
3. Final pre-push sanity: `git log --oneline -3`, confirm tip matches dev tip.
4. `git push origin main`.

Production deploy + DB migration:
1. Wait for CI/CD deploy (or run owner-controlled deploy command) to complete.
2. On prod backend host: `npx prisma migrate deploy` (applies the additive `add_task_client_id` migration; safe even под live traffic because column is nullable).
3. Verify `prisma migrate status` shows clean.

Health checks (in order):
1. `curl -fsS https://api.comisio.ru/api/health` → 200 JSON.
2. `curl -fsSI https://comisio.ru/` → 200 (or 304) SPA HTML.
3. `curl -fsSI https://comisio.ru/tg/auth` → 200 Mini App HTML.
4. Browser smoke (owner, ~5 минут): login → Dashboard → AI Command Strip filled-star icon (BL-184) → одна draggable block hover (BL-183 grip clear of arrow) → FAB "Новая задача" opens modal (BL-181) → FAB "Новый клиент" opens modal (BL-182) → PropertyQuickView photo viewer (BL-171) → Telegram Mini App (BL-180 button OK).
5. Check `https://api.comisio.ru/api/health` shows no error spike в последующие 5 минут.

Telegram/Mini App smoke (owner, ~3 минут):
1. Send `/start` к bot → ответ корректный.
2. Send `/ai_balance` → coin policy строка показывается (FLOW-FIX-1D).
3. Open Mini App из bot button → loads, `tg/auth` flow работает.

Rollback plan (если что-то пошло не так):
1. **Quick rollback (no DB):** `git checkout main && git reset --hard 6987116 && git push --force-with-lease origin main` (revert main to pre-rollout tip; redeploy will pick up). NB: **destructive force-push to main — only with owner explicit "rollback approved"**.
2. **DB rollback (if migration applied и нужно revert):** the migration is additive (column nullable), so safe leave it deployed even при code rollback — old code просто игнорирует новую колонку. Если really нужно — manual `ALTER TABLE "deal_tasks" DROP CONSTRAINT "deal_tasks_clientId_fkey"; DROP INDEX "deal_tasks_clientId_idx"; ALTER TABLE "deal_tasks" DROP COLUMN "clientId";` (data loss минимальный — поле новое, не критично).
3. Notify owner; gather logs / error traces; open new BL-187+ fix block for root cause.

**0 code changes в этом блоке — audit/docs only.**

**Files touched:** `ai-workspace/current-status.md`, `ai-workspace/history/completed-work.md`, `ai-workspace/qa/browser-ui-smoke-1-report.md`, `ai-workspace/qa/real-device-qa-1-report.md`, `ai-workspace/tasks-drafts/backlog.md`, `ai-workspace/tasks-drafts/next-execution-plan.md`, `ai-workspace/tasks-drafts/product-roadmap.md`.

---

### BL-185 — BROWSER-UI-SMOKE-1-FINALIZE: docs/QA closure of browser smoke; handoff to REAL-DEVICE-QA-1

**Тип:** docs/QA finalization block (no feature code)
**Приоритет:** P1 status hygiene
**Статус:** ✅ done 2026-06-05
**Источник:** owner request after BL-184 closed the last open finding

**Контекст:** После BL-184 AI-ICON-CONSISTENCY-1 закрыл последний open browser smoke finding, нужно зафиксировать финальный status BROWSER-UI-SMOKE-1 в проектных docs.

**Final classification:**
- **16 owner browser findings closed** (BL-164/165/167/168/170/171/172/173/175/178/179/180/181/182/183/184; BL-178 supersedes BL-176+BL-177).
- **0 owner browser findings still open.**
- **PROPERTY-THUMBNAIL-RAIL-DEFERRED-1** — explicitly **deferred** (hero BL-175 + photo viewer BL-171 работают; BL-178 закрыл thumbnail rail thin-strip; этот deferred carry-over покрывает потенциальную дальнейшую rail polish exploration; **не блокирует BROWSER-UI-SMOKE-1 closure**; owner может re-open отдельным fix-block если staging re-smoke выявит regression).
- BROWSER-UI-SMOKE-1 **code-level closed**; staging visual owner re-smoke ⬜ pending after dev deploy полного набора BL-170..BL-184.

**Honest gate separation:**
| Gate | Status |
|---|---|
| Code validation (backend tests, builds, gateway, predeploy) | ✅ **PASSED** — backend 753/753, gateway 31/31, frontend build clean, predeploy ✅, `git diff --check` clean |
| Source-scan contract tests (BL-164..BL-184) | ✅ pinned (each fix-block has dedicated contract test) |
| Staging HTTP/infrastructure | ✅ verified live (FINAL-BETA-SMOKE-1) |
| Staging HTTP/API interactive | ✅ verified live (INTERACTIVE-STAGING-SMOKE-1) |
| **Staging visual owner re-smoke after dev deploy** | ⬜ **PENDING** (~30 минут по checklist Section 4-17 в `browser-ui-smoke-1-report.md`) |
| Telegram bot interactive в Telegram app | ⬜ NOT TESTED (часть REAL-DEVICE-QA-1 scope) |
| **REAL-DEVICE-QA-1 (BL-128)** | ⬜ **NEXT REQUIRED QA STAGE** — physical iPhone Safari / Android Chrome / Telegram WebView session (~2-4 hours per `real-device-qa-1-report.md` Section 10) |
| **PROD-ROLLOUT-1** | ⬜ **NOT STARTED** — requires owner explicit approval **после** staging re-smoke + REAL-DEVICE-QA-1 closure |

**Не трогаем (compliance с FINALIZE block constraints):** no feature code; no Prisma / migrations / backend runtime / auth / AI ledger / Telegram bot runtime / EU gateway / dependencies; no property thumbnails work (PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 stays deferred); no backend refactor; no PROD-ROLLOUT-1 start; no merge to main; no "while-I'm-here" refactors.

**Validation (lightweight):** backend 753/753 (BL-184 baseline preserved; no test deltas); `git diff --check` clean; working tree untracked: `ai-workspace/.DS_Store` + two `*.docx` (pre-existing carry-over, not introduced).

**Files touched (docs only):** `ai-workspace/current-status.md`, `ai-workspace/history/completed-work.md`, `ai-workspace/qa/browser-ui-smoke-1-report.md`, `ai-workspace/tasks-drafts/backlog.md`, `ai-workspace/tasks-drafts/next-execution-plan.md`, `ai-workspace/tasks-drafts/product-roadmap.md`.

**Next:** owner re-smoke staging after dev deploy → REAL-DEVICE-QA-1 → PROD-ROLLOUT-1 (with owner approval).

---

### BL-184 — AI-ICON-CONSISTENCY-1: AI icon visual consistency across user-facing surfaces

**Тип:** frontend-only — NEW shared primitive + replacement в 3 surfaces + source-scan contract test
**Приоритет:** P2/P3 visual consistency
**Статус:** ✅ done 2026-06-05
**Источник:** owner browser UI smoke — AI иконка визуально inconsistent (3 different SVGs across surfaces)

**Diagnosis:** AI mark был представлен 3 разными SVG paths на 3 surface families без shared primitive:
- `InsightBanner` (shared, 7 страниц) — inline filled 5-point star (canonical, но duplicate inside one file).
- Dashboard `AiCommandStrip` — lightning bolt polygon, stroke-based, в `.ai-cs-dot` squircle.
- AdminPage "AI Финансы" nav — heart-rate / pulse polyline через generic `<Icon>` stroke wrapper (полностью wrong icon — pulse не имеет связи с AI).

`AiCoinExplain` 🪙 — intentionally distinct (Coin currency ≠ AI agent — разные концепты, не унифицируем). Telegram Mini App labels — text-only, brand `LOGO_SVG` это Comisio "C" boxes (product logo, не AI icon).

**Fix (frontend-only, ~30 net lines):**
- NEW `frontend/src/components/comisio/AiIcon.tsx` (~30 lines): рендерит canonical filled 5-point star path (тот же что был в InsightBanner) с `viewBox="0 0 24 24" fill="currentColor"`. Caller controls size + colour через className/parent CSS. Decorative по умолчанию (`aria-hidden`); optional `title` prop включает `role="img" + aria-label + <title>`.
- `components/comisio/index.ts` re-export `AiIcon`.
- `InsightBanner.tsx` — импортирует AiIcon, заменяет inline `<svg><path .../></svg>` на `<AiIcon />`. Resulting DOM identical (`<svg viewBox="0 0 24 24"><path d="..."/></svg>` внутри `.dk-ai-mark`); CSS `.dk-ai-mark svg { width: 13px; height: 13px; fill: currentColor }` still matches → **7 InsightBanner consumers visually unchanged**.
- `DashboardPage.tsx` `AiCommandStrip` — заменяет lightning bolt polygon SVG на `<AiIcon className="h-3.5 w-3.5" />`. `.ai-cs-dot` squircle container + `has-alerts` pulse animation preserved.
- `AdminPage.tsx` ai-finance nav — заменяет `<Icon><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></Icon>` на `<AiIcon className="h-4 w-4" />`. AdminNavItem container + label "AI Финансы" preserved.

**Не трогаем:** AiCoinExplain (🪙 — Coin marker, не AI agent; pinned by test); Telegram Mini App labels + brand LOGO_SVG; `.ai-mark` dead CSS в dashboard.css (lines 14–28 — defined but unused; "while-I'm-here" не делаем); container chrome (`.dk-ai-mark` rotating circle, `.ai-cs-dot` squircle + has-alerts animation, AdminNavItem styling); business logic; routing; data fetching; AI ledger; AI pricing/coins policy; copy (только labels-for-accessibility ничего не менялось); Telegram bot runtime.

**Token discipline:** `AiIcon` использует только `fill="currentColor"` (colour cascades from parent — `var(--c-accent)` в `.dk-ai-mark`/`.ai-cs-dot`, `currentColor` of nav item в AdminPage). 0 hardcoded `#2D5BFF` / Tailwind blue.

**Контракт сохранения:** 0 backend / Prisma / API contract / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений; 0 new patterns (расширяет existing `@/components/comisio` primitives folder); no new icon library; no copy/policy change.

**Tests:** NEW `backend/test/ai-icon-consistency.contract.test.ts` (15 source-scan tests):
- (A) AiIcon primitive exists at expected path; exports named function `AiIcon`; contains canonical 5-point star path; `fill="currentColor"`; `viewBox="0 0 24 24"`; supports decorative (`aria-hidden`) и labelled (`role="img" + aria-label`) usage; barrel re-export.
- (B) InsightBanner imports AiIcon (relative `./AiIcon`); renders `<AiIcon />`; no longer contains inline star path (single source of truth); `.dk-ai-banner`/`.dk-ai-mark`/`.dk-ai-text`/`.dk-ai-pills` markup preserved.
- (C) DashboardPage imports AiIcon from `@/components/comisio`; `.ai-cs-dot` renders `<AiIcon className="h-3.5 w-3.5" />`; lightning bolt polygon (begins `"13 2 3 14"`) gone; `.ai-cs-dot has-alerts` toggle preserved; "AI · что важно" label preserved.
- (D) AdminPage imports AiIcon; `section === 'ai-finance'` AdminNavItem renders `<AiIcon className="h-4 w-4" />`; pulse polyline (begins `"22 12 18 12 15 21"`) gone.
- (E) AiCoinExplain still contains 🪙 emoji; does NOT import AiIcon (regression guard against future confusion).
- (F) AiIcon source has no `#2D5BFF` / Tailwind blue classes (token discipline).
- (G) Touched files (AiIcon, InsightBanner, DashboardPage, AdminPage) have no `window.confirm/prompt/alert` / `console.*` (discipline carry-over).
- (G) BL-183 `.dash-grid-block` wrapper + `.dash-card-head` CHead marker classes preserved.
- (G) BL-181 `onCreateTask` + BL-182 `onCreateClient` FAB props preserved.
- (H) No backend file under `backend/src` mentions `AI-ICON-CONSISTENCY-1` marker (frontend-only).

**Validation:** backend **753/753** (738 baseline + 15 new), backend build ✅ tsc, gateway 31/31 ✅, frontend build ✅ 650ms (main `index` 202.40 → 202.59 kB +0.19 kB primitive on eager comisio barrel; DashboardPage 33.73 → 33.52 kB −0.21 kB lightning bolt removed; AdminPage 61.09 → 61.04 kB −0.05 kB pulse removed; net ≈ 0), `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):**
1. Open `/app/clients` / `/app/deals` / `/app/tasks` / `/app/properties` / `/app/calendar` / `/app/settings` / `/app/integrations` — InsightBanner AI mark rotates clockwise inside circle, looks identical to before (no visual regression).
2. Open `/app` (Dashboard) — AI Command Strip "AI · что важно" badge shows **filled 5-point star** (was lightning bolt) inside accent-soft squircle; `has-alerts` pulse animation still triggers when there are overdue tasks; star is `var(--c-accent)` (no random blue).
3. Open `/app/admin` (if superadmin) → AI Финансы sidebar item shows **filled 5-point star** (was pulse line); selection highlight + label preserved.
4. AI Coin balance dropdown still shows 🪙 + "AI Coin списывается только при успешном распознавании заявки." — intentionally unchanged.
5. Open Telegram Mini App — no visual changes (text-only labels, brand logo preserved).
6. No layout shift across any surface.
7. Dashboard BL-183 fix still holds (action arrow clear of grip on hover).
8. Task/client modals from BL-181/BL-182 still open in-place.

**Open browser smoke findings, НЕ закрыты этим fix:** **0.** BROWSER-UI-SMOKE-1 **fully closed.** REAL-DEVICE-QA-1 still open. PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred.

---

### BL-181 — TASK-CREATE-MODAL-1: modal-first task creation from mobile FAB

**Тип:** frontend-only minimal wiring + source-scan contract test
**Приоритет:** P2/P3 modal-first consistency
**Статус:** ✅ done 2026-06-04
**Источник:** owner browser/mobile smoke — FAB "Новая задача" navigated to `/app/tasks` instead of opening modal in-place

**Diagnosis:** TasksPage primary button уже modal-first (`<CreateTaskPanel>` via `setCreateOpen(true)`). DealQuickView/ClientQuickView/Calendar также modal-first. **Single outlier:** `FloatingActionButton.tsx:32` task action — `navigate('/app/tasks')`. Compare с deal action which uses `onCreateDeal ? onCreateDeal() : navigate('/app/deals/new')` (callback from host).

**Fix (frontend-only, ~50 net lines, mirrors `onCreateDeal` pattern exactly):**
- `FloatingActionButton` получил `onCreateTask?: () => void` prop; task action `onCreateTask ? onCreateTask() : navigate('/app/tasks')` (`/app/tasks` fallback preserved for deep-link safety).
- `DashboardLayout` добавил host state (`createTaskOpen` + lazy-fetched `taskModalClients` + `taskModalSaving`), `openCreateTaskModal()` lazy-fetches clients on first open via existing `clientsApi.getAll({ limit: 100, sortBy: 'fullName', ... })`, `createTaskFromHostModal()` calls `tasksApi.create` with **byte-for-byte same payload shape** as TasksPage + dispatches `tasks-changed` event (TasksPage already listens → automatic refresh) + on error `showToast`, wires `onCreateTask={() => void openCreateTaskModal()}` on FAB, renders `<CreateTaskPanel>` gated on `createTaskOpen`.

**Why structurally clean:** reuses **existing `CreateTaskPanel`** (already ModalShell-based), existing `tasksApi.create`, existing `showToast`, existing `tasks-changed` event, existing `clientsApi.getAll` pattern. Mirrors `onCreateDeal` pattern exactly. Both modals coexist (TasksPage page-level + host-level are independent). Deep-link safety preserved.

**Контракт сохранения:** 0 backend / Prisma / API / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений; 0 new components; 0 new patterns. TasksPage primary button + DealQuickView/ClientQuickView/Calendar entry points unchanged. `/app/tasks` route + page-level button deep-link safety preserved.

**Tests:** NEW `backend/test/task-create-modal.contract.test.ts` (15 source-scan tests):
- CreateTaskPanel uses ModalShell + title "Новая задача".
- FAB accepts `onCreateTask?: () => void` + task action ternary; FAB deal action preserved (regression guard).
- DashboardLayout imports + state mirrors `createDealOpen` + lazy-fetch clients only when empty + `tasksApi.create` payload shape pinned + `tasks-changed` event dispatched + both callbacks wired to FAB + `<CreateTaskPanel>` rendered gated.
- **TasksPage primary button regression guard** + `tasks-changed` listener preserved.
- No native dialogs/console; backend `tasks.routes.ts`/`tasks.controller.ts` NOT modified.

**Validation:** frontend build ✅ 629ms (main 198.35 → 202.34 kB +4 kB — CreateTaskPanel + clientsApi wired into eager layout bundle; gzip 55.92 → 56.78 kB), backend **713/713** (+15 new), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → desktop `/app/tasks` primary button still opens modal; mobile/narrow FAB "Новая задача" tap opens modal **in-place** (no route navigation); task created → list refreshes via `tasks-changed` event; modal closes on submit; Cancel works; existing `/app/tasks` direct route works as fallback; deal/client/calendar entry points unbroken.

**Open browser smoke findings, НЕ закрыты этим fix:** CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open. PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred.

---

### BL-180 — TELEGRAM-MINIAPP-UI-FIX-1: Mini App action button squeeze fix

**Тип:** frontend-only scoped CSS fix + source-scan contract test
**Приоритет:** P2 mobile UI polish (Mini App layout hygiene on narrow Telegram WebView widths)
**Статус:** ✅ done 2026-06-04
**Источник:** owner mobile smoke — `.tg-primary-btn` action buttons appear visually squeezed on iPhone SE-class 320–360 px viewports; long Russian labels + icon crash against each other

**Root cause:** `.tg-primary-btn` originally had `height: 48px` (fixed) + `padding: 0 20px` (zero vertical breathing) + no built-in `gap`/`line-height`/`text-align`. On narrow viewport content had zero ability to grow or breathe.

**Fix (scoped CSS-only, `.tg-*` namespace):**
- `.tg-primary-btn { height: 48px }` → `min-height: 48px` (preserves WCAG 2.5.5 tap target, allows graceful growth).
- `padding: 0 20px` → `padding: 6px 20px` (vertical breathing for multi-line edge cases).
- Baked `gap: 8px` default (consumers no longer need inline `gap-2`; Tailwind class still wins via same-specificity cascade if specified — harmless overlap).
- Added `line-height: 1.25` (readable multi-line).
- Added `text-align: center` (explicit center).
- Same pattern applied to `.tg-primary-btn.tg-primary-btn-sm` (40 px compact variant).

**Контракт сохранения:** 0 backend / Prisma / API / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений; 0 JSX touched (TgDashboardPage, TgDealPage, TgClientPage, TgNotLinkedPage, TelegramLayout unchanged); WCAG tap target ≥ 48 px preserved; accent token + box-shadow + hover/active opacity transitions preserved; TelegramLayout safe-area / 100dvh / theme tokens untouched; **BL-179 formatEmail filter in TgDealPage preserved** (regression guard pinned in new tests).

**Tests:** NEW `backend/test/telegram-miniapp-ui.contract.test.ts` — 10 source-scan tests pin: min-height defenses + regression guards using negative-lookbehind `(?<!min-)` to avoid matching `height: 48px` substring inside `min-height: 48px`; vertical padding > 0 + zero-vertical regression guard; gap/line-height/text-align defaults; JSX usages preserved across 4 surfaces; TelegramLayout safe-area preserved; BL-179 formatEmail regression guard; .tg-* token discipline; no native dialogs/console.

**Validation:** frontend build ✅ 668ms (main 198.35 kB unchanged), backend **698/698** (688 baseline + 10 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → Telegram Mini App (Telegram WebView или mobile-like viewport) → dashboard buttons + deal detail "Open full card" CTA не squeezed; icon/text не collide; tappable ≥ 48 px; no horizontal overflow; existing actions работают; **BL-179 synthetic email filter intact** (cross-check на deal с Telegram-origin client).

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open. PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 deferred (separate scope).

---

### BL-179 — TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1: hide synthetic Telegram emails в Mini App deal detail

**Тип:** frontend-only display fix + source-scan contract test
**Приоритет:** P2/P3 product polish (UI hygiene)
**Статус:** ✅ done 2026-06-04
**Источник:** owner browser smoke — Telegram Mini App deal detail exposed synthetic technical emails (`telegram-123456789-…@rieltcrm.local`) raw

**Diagnosis:** existing canonical helper `formatEmail()` в `frontend/src/utils/formatContact.ts` already returns null для всех synthetic patterns (`@rieltcrm.local`, `@comisio.local`, `telegram-` prefix). 6 of 7 user-facing client/deal email render surfaces already use this helper correctly. Single outlier: **`TgDealPage.tsx:226`** rendered `{deal.client.email && <Row label="Email" value={deal.client.email} />}` raw.

**Fix (frontend-only, 1 import + 4-line JSX):**
- Import `formatEmail` from `@/utils/formatContact`.
- Route email через helper IIFE:
  ```tsx
  {(() => {
    const email = formatEmail(deal.client.email)
    return email ? <Row label="Email" value={email} /> : null
  })()}
  ```
- In Mini App context Telegram source already implicit → silently hide row when synthetic (no placeholder needed). Matches established pattern used by DealQuickView/ClientQuickView.

**Scope intentionally minimal:** SpotlightSearch has local duplicate `isTechnicalEmail` (functionally equivalent — endsWith/startsWith vs includes). It does NOT leak synthetic emails. Refactor to shared helper is explicitly "while-I'm-here" scope creep forbidden by prompt — documented carry-over.

**Контракт сохранения:** 0 Prisma / API / payload / auth / AI ledger / Telegram bot runtime / EU gateway / dependency / data mutation изменений. Synthetic emails remain in storage; only display layer filters. Real emails display unchanged in all surfaces.

**Tests:** NEW `backend/test/telegram-synthetic-email-display.contract.test.ts` (13 source-scan tests):
- `formatContact.ts` exports + 3 synthetic patterns + null/passthrough returns
- `TgDealPage` imports + uses `formatEmail`; **regression guard** — no raw `deal.client.email` render, no `@rieltcrm.local` literal
- **Carry-over regression guards** на 6 других surfaces (DealQuickView, DealEditPage, ClientQuickView, ClientsListPage, ClientForm, ClientEditPage) — все all still use `formatEmail`
- `telegram.service.ts` generator preserved; `formatContact.ts` shape preserved (3 exports)
- No native dialogs / console.*

**Validation:** frontend build ✅ 627ms (main 198.35 kB unchanged), backend **688/688** (675 baseline + 13 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → Telegram Mini App → deal с Telegram-origin client → email line должна быть скрыта (no `telegram-…@rieltcrm.local` raw) → deal с real-email client → email displays normally → main app cross-check (ClientQuickView, DealQuickView, ClientsListPage) — все continue hiding synthetic emails.

**Documented carry-overs (deferred):**
- SpotlightSearch local `isTechnicalEmail` duplicate (functionally correct, refactor "while-I'm-here").
- PROPERTY-THUMBNAIL-RAIL-DEFERRED-1 (deeper visual issue from BL-178, separate scope).

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-178 — PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3: `<span>` wrapper escape hatch (supersedes BL-176 + BL-177)

**Тип:** minimal JSX + CSS fix + updated contract test (in place)
**Приоритет:** P1 (both BL-176 and BL-177 CSS-only attempts didn't fix rendering per owner DevTools screenshot from staging)
**Статус:** ✅ done 2026-06-04
**Источник:** owner staging re-smoke after BL-177 with DevTools screenshot — thumbnails still broken, button correctly sized 48×48 but img renders as tiny diagonal/strip

**Why BL-176 and BL-177 both failed:**
- BL-176 added `min-*` floors — don't kick in before intrinsic image sizing.
- BL-177 declared `.pqv-thumb-img { position: absolute; inset: 0 }` — CSS verified in deployed build, but **rendered img is not absolute-positioned**.

**Real root cause:** browser quirk where `<img>` as a DIRECT child of `<button>` has its `position: absolute` declaration **silently overridden by button-element UA content layout** (Safari/WebKit notably). CSS ships correctly, but the rendered img falls back to button-content flow at intrinsic-baseline scale. No CSS-only fix on the img alone can solve this.

**Real fix (JSX + CSS, minimal, escape hatch suggested by prompt):**
- (1) JSX wrap each `<img>` in `<span className="pqv-thumb-frame">` inside the button. Span is a normal element where absolute positioning works reliably; img inside span fills via standard percentages.
- (2) CSS new `.pqv-thumb-frame { position: absolute; inset: 0; display: block; overflow: hidden }` — single shared class used by BOTH `.pqv-thumb` AND `.pqv-viewer-thumb` (no duplication).
- (3) `.pqv-thumb-img` + `.pqv-viewer-thumb-img` simplified to `display: block + 100% × 100% + object-fit cover` (dropped `position: absolute + inset: 0` — wrapper handles).
- (4) Mobile @540 cleanup — removed BL-176 leftover `min-width`/`min-height` on img rules (redundant with wrapper-driven fill).

**Контракт сохранения:** 0 backend / Prisma / API / auth / AI ledger / Telegram / EU gateway / dependency изменений; JSX changes minimal (2 `<span>` wrappers — one per rail); same wrapper class for both rails (no duplication); button retains onClick, role, aria-label, `.is-active` highlight; click bubbles through span normally; photo viewer (BL-171), heroPhotoSrc fallback chain (BL-173), hero `display: block + min-height: 180px` (BL-175), hero-img `min-height: 180px + object-fit cover` (BL-175), hero-button no `min-height: inherit` (BL-175) — all preserved.

**Tests:** UPDATED `backend/test/property-quickview-thumbnail-rail.contract.test.ts` in place — 21 tests (was 19; +2 wrapper tests). New: `.pqv-thumb-frame` CSS assertion, JSX wrapper assertion (both rails). Regression guards: `.pqv-thumb-img` must NOT have `position: absolute` (wrapper handles), mobile @540 img min-* must NOT be re-added. BL-175 + BL-173 + BL-171 tests all green.

**Validation:** frontend build ✅ 672ms (main 198.35 kB unchanged, CSS 223.43 → 223.36 kB −0.07 kB net), backend **675/675** (673 baseline + 2 new), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → property с фото → main hero photo still displays correctly (BL-175 intact) → thumbnail rail under hero shows REAL image previews 56×56 desktop / 48×48 mobile (not thin diagonal/strip) → click → viewer на правильное фото → viewer internal rail тоже 64×48 / 56×42 previews + .is-active highlight → mobile ≤540: hero 150 + thumbs 48×48 / 56×42 без overflow → property без фото placeholder.

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-177 — PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-2: real fix using existing absolute-fill project pattern (supersedes BL-176)

**Тип:** frontend-only CSS-only fix + updated contract test (in-place, no new file)
**Приоритет:** P1 (BL-176 did not actually solve the issue per owner staging re-smoke)
**Статус:** ✅ done 2026-06-04
**Источник:** owner staging re-smoke after BL-176 — thumbnails still NOT OK; previous fix was based on wrong root-cause theory

**Why BL-176 didn't fix the issue:**

BL-176 was built on a **wrong root-cause theory** — assumed identical Safari `<button>` content-area quirk as BL-175 hero. Two facts make this theory wrong:
1. `.pqv-thumb` was **never `display: flex/grid` container** — adding `display: block` to it was a **no-op** in flex children context (flex layout overrides child `display`).
2. `min-width: 56px` / `min-height: 56px` on the img don't kick in because the browser sizes `<img>` direct children of `<button>` via **intrinsic baseline** through the button content-area algorithm. The image's `height: 100%` resolves against an indeterminate basis before `min-height` floors apply.

**Real root cause:** `<img>` as a **direct child of `<button>`** with `height: 100%` cannot reliably use `%`-against-button-content resolution. Button content-area indirection breaks % resolution and `min-*` defenses.

**Real fix (CSS-only, ~8 net lines change, reuses existing project pattern):**
- (a) `.pqv-thumb { position: relative }` (positioning context for absolute img).
- (b) `.pqv-thumb-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block }` (absolute fill bypasses button content-area).
- (c) `.pqv-viewer-thumb` + `.pqv-viewer-thumb-img` — same pattern at 64×48 scale.
- (d) Mobile @540 unchanged — button min-* defenses preserved; img min-* mobile rules harmless belt-and-braces remain.

**Same proven pattern already in the project (no new pattern introduced):**
- `.pr-hero-empty` (PropertyCard placeholder, properties.css:88) — `position: absolute; inset: 0; display: grid; place-items: center`.
- `.pe-hero-placeholder` (PropertyEditPage placeholder, properties.css:469) — same.
- `.pqv-viewer-stage` (photo viewer stage, properties.css:1405) — `position: relative` parent + absolute-positioned content.

**Контракт сохранения:** 0 Prisma / API / auth / AI ledger / Telegram / EU gateway / dependency изменений; 0 JSX touch (`PropertyQuickView.tsx` unchanged); все BL-171/BL-173/BL-175/BL-176 invariants preserved (photo viewer nested ModalShell + ArrowLeft/Right + counter, `.pqv-viewer-thumb.is-active` highlight, hero `display: block + min-height: 180px`, hero-img `min-height: 180px + object-fit cover`, hero-button no `min-height: inherit`, thumb rail gating + a11y attributes); 0 new files; 0 new test infrastructure.

**Tests:** UPDATED `backend/test/property-quickview-thumbnail-rail.contract.test.ts` (in place) — 19 tests now pin actual real bulletproof structure: `position: relative` on `.pqv-thumb` / `.pqv-viewer-thumb`, `position: absolute + inset: 0` on `.pqv-thumb-img` / `.pqv-viewer-thumb-img` (replacing BL-176's wrong-theory `min-*` floor assertions on img). BL-175 regression guards intact. BL-171 + BL-173 tests all green.

**Validation:** frontend build ✅ 669ms (main 198.35 kB unchanged, CSS 223.41 → 223.43 kB +0.02 kB net), backend **673/673** (count unchanged), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → property с фото → main hero photo все ещё displays correctly (BL-175 intact) → thumbnail rail под hero показывает NORMAL 56×56 image previews (не thin strips/empty/collapsed) → click → viewer на правильное фото → viewer internal rail тоже 64×48 previews + .is-active highlight → mobile ≤540: hero 150 + thumbs 48×48 / 56×42 без overflow → property без фото placeholder.

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-176 — PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-1: thumbnail rail thin-strip fix (follow-up to BL-175)

**Тип:** frontend-only CSS-only fix + source-scan contract test
**Приоритет:** P1 (real owner-confirmed bug; BL-175 closed only main hero, thumb rail still affected)
**Статус:** ✅ done 2026-06-04
**Источник:** owner staging re-smoke после BL-175 — main hero photo fixed; thumb rail под hero показывает thumbnails как тонкие horizontal strips вместо normal 56×56 image previews

**Root cause:** идентичный Safari `<button>` content-area quirk как BL-175 hero, но scaled к thumb dimensions. `.pqv-thumb` (`<button>` 56×56) с `<img height: 100%>` внутри — Safari не пробрасывает explicit button height (56 px) в % basis для img height → коллапсируется к intrinsic image baseline (~3-6 px для wide aspect фото). Owner видит thumbnails как тонкие horizontal strips. **Same bug class как BL-175 hero, same fix family.**

**Preventive scope:** `.pqv-viewer-thumb` (внутри photo viewer modal, 64×48) имеет идентичный pattern. Хотя owner не упомянул его, preventive same-pattern fix защищает от того же quirk.

**Fix (CSS-only, mirrors BL-175 на thumb scale, ~30 lines):**
- (a) `.pqv-thumb` получил `appearance: none` (UA button reset) + `display: block` (Safari button content layout safeguard) + `min-width: 56px; min-height: 56px` (defensive floor matching explicit width/height).
- (b) `.pqv-thumb-img` получил `min-width: 56px; min-height: 56px` (если Safari button не пробрасывает % basis, min-* тянет img к 56×56 минимуму, object-fit: cover croperies aspect).
- (c) `.pqv-viewer-thumb` + same preventive button reset + 64×48 dimensions + min-* floor.
- (d) `.pqv-viewer-thumb-img` + min-* defensive floor 64×48.
- (e) Mobile `@media (max-width: 540px)` extended: min-* overrides matching bumped sizes (`.pqv-thumb` 48×48 + img min-* 48, `.pqv-viewer-thumb` 56×42 + img min-* 56/42).

**Контракт сохранения:** 0 Prisma / API / auth / AI ledger / Telegram / EU gateway / dependency изменений; 0 JSX touch (`PropertyQuickView.tsx` unchanged); все BL-171/BL-173/BL-175 invariants preserved (photo viewer nested ModalShell + ArrowLeft/Right + counter, `.pqv-viewer-thumb.is-active` highlight, heroPhotoSrc fallback chain, hero `display: block + min-height: 180px`, hero-img `min-height: 180px + object-fit: cover`, hero-button no min-height: inherit, CreateDealModal flow, related deals, openFull, footer, thumb rail gating + a11y); PropertyCard / PropertyForm / PropertyEditPage / PropertyNewPage / CreatePropertyModal / propertiesApi / PhotoUpload (BL-164/BL-165) не тронуты.

**Tests:** NEW `backend/test/property-quickview-thumbnail-rail.contract.test.ts` — 19 source-scan tests pin-ят thumb + viewer-thumb invariants (button reset hygiene, min-* defensive floors, button styling, img properties, active highlight preserved, mobile overrides, parent rails остаются flex, BL-175 regression guards, JSX preservations, no native dialogs / console / hardcoded blue). BL-175 16 tests все ещё green.

**Validation:** frontend build ✅ 628ms (main 198.35 kB unchanged, CSS 223.06 → 223.41 kB +0.35 kB), backend **673/673** (654 baseline + 19 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → property с фото → main hero photo по-прежнему displays correctly (BL-175 не сломан) → thumbnail rail под hero показывает NORMAL 56×56 image previews (не thin strips) → клик на thumb открывает viewer на правильное фото → viewer internal rail тоже показывает 64×48 previews + .is-active highlight → mobile ≤540: hero 150 + thumbs 48×48 (main) / 56×42 (viewer) без overflow → property без фото placeholder.

**Why BL-175 didn't fix the rails:** BL-175 was scoped strictly to main `.pqv-hero` (large 180 px button). The thumb rail markup uses separate `.pqv-thumb` / `.pqv-viewer-thumb` classes with the same `<button>` + flex + img-height-100% pattern, but lived outside BL-175's diagnosis. Same root cause, applied at thumb scale.

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-175 — PROPERTY-QUICKVIEW-HERO-PREVIEW-FIX-1: hero preview thin-strip fix (follow-up to BL-173)

**Тип:** frontend-only CSS-only fix + source-scan contract test
**Приоритет:** P1 (real owner-confirmed bug; BL-173 fix was incomplete)
**Статус:** ✅ done 2026-06-04
**Источник:** owner staging re-smoke после BL-173 — hero для «Казань Мамадышский тракт 8» по-прежнему thin blue/purple strip вместо реального фото; click открывает viewer корректно → данные/viewer работают, bug чисто markup/CSS

**Root cause (двойной — BL-173 не закрыл ни один):**

(1) **Primary:** `.pqv-hero { display: flex }` применяется к `<button>` element (composed `.pqv-hero pqv-hero-button` class). **Safari long-standing quirk:** `<button>` ignores `display: flex/grid`, falls back на native button-content algorithm. `<img height: 100%>` resolves height против indeterminate button content-area → коллапсирует к intrinsic baseline ~5-15px. PropertyCard `.pr-hero` (тоже `<button>`) использует `display: block` — proven cross-browser pattern.

(2) **Secondary (regression introduced by BL-173):** `.pqv-hero-button { min-height: inherit }` cascade-overrides `.pqv-hero { min-height: 180px }`. Same specificity (0,1,0). `.pqv-hero-button` declared LATER (line 1338 vs `.pqv-hero` line 994). Cascade: later wins per property. `inherit` resolves к parent's computed `min-height`; parent `.cm-shell-body` (ModalShell body) has NO explicit min-height → computes к `0`. **Defensive `min-height: 180px` floor silently neutralized.**

**Fix (CSS-only, ~10 lines, no JSX touch):**
- (a) `.pqv-hero { display: flex; align-items: center; justify-content: center }` → `display: block` (matches `.pr-hero` working pattern).
- (b) `.pqv-hero-empty { display: inline-flex; align-items/justify-content: center }` → `{ position: absolute; inset: 0; display: grid; place-items: center }` чтобы placeholder home icon центрировался без flex parent (mirrors `.pr-hero-empty`).
- (c) `.pqv-hero-button { min-height: inherit }` удалён — defensive `.pqv-hero { min-height: 180px }` теперь honored.

**Контракт сохранения:** 0 Prisma / API / auth / AI ledger / Telegram / EU gateway / dependency изменений; 0 JSX touch (`PropertyQuickView.tsx` unchanged); все BL-171 + BL-173 invariants preserved (photo viewer nested ModalShell + ArrowLeft/Right keyboard + counter + thumb rail, heroPhotoSrc fallback chain, count chip в обеих branches, alt с address, CreateDealModal flow, related deals, openFull, footer, placeholder branch markup); PropertyCard / PropertyForm / PropertyEditPage / PropertyNewPage / CreatePropertyModal / propertiesApi / PhotoUpload (BL-164/BL-165) не тронуты.

**Tests:** NEW `backend/test/property-quickview-hero-preview.contract.test.ts` — 16 source-scan tests pin-ят все CSS invariants + JSX preservations + button reset hygiene + mobile @540 + token discipline + no native dialogs. BL-173 24 tests все ещё green.

**Validation:** frontend build ✅ 618ms (main 198.35 kB unchanged, CSS 223.13 → 223.06 kB), backend **654/654** (638 baseline + 16 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → property «Казань Мамадышский тракт 8» → QuickView показывает РЕАЛЬНОЕ ВИДИМОЕ фото 180px desktop (не thin strip) → count chip 3 → click открывает viewer → prev/next + ArrowLeft/Right work → property без фото показывает placeholder home icon (центрирован) → mobile ≤540 показывает 150 px preview без overflow.

**Why BL-173 didn't fix it:** BL-173 theory was wrong direction — добавил `min-height: inherit` thinking it would help, и не тронул `display: flex` на `<button>`. Both moves now corrected.

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-173 — PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1: property filter correctness + QuickView photo visibility

**Тип:** frontend + minimal backend behavior-only fix + source-scan contract test
**Приоритет:** P1 (real owner-found bugs)
**Статус:** ✅ done 2026-06-04
**Источник:** owner manual browser smoke — 2 real bugs after photo upload/save flow и PropertyQuickView photo viewer rollouts

**Bug 1 (Filter wrong):** property `Квартира · Жилая` появляется под вкладкой «Коммерция»; все 3 category counts identical.

**Bug 2 (Photo strips):** PropertyQuickView показывает photo count = 3, но hero показывает thin cropped strips вместо реального фото.

**Root cause:**
- **Bug 1 (backend):** `properties.service.ts:listProperties` destructure-нул `type, status, minPrice, maxPrice, search` из validated query, но silently dropped `listingCategory`. Validator уже принимал поле, service игнорировал. Backend возвращал full pool на каждый category call. Frontend верил без re-filtering.
- **Bug 2 (CSS regression from BL-171):** `.pqv-hero-button { display: block }` overrides `.pqv-hero { display: flex }`. В Safari `<button>` с `<img height: 100%>` schлопывает content-area под UA button-baseline rules без min-height chain.

**Fix:**
- **Backend (6 lines, no schema):** добавлен listingCategory → where.type mapping в listProperties: commercial → commercial, residential → { not: commercial }, rent → sentinel `__rent_not_persisted__` (empty by design до schema fix); explicit type wins.
- **Frontend helpers** (`helpers.ts`): `matchesCategory(p, c)` + `matchesStatus(p, s)` + `getPhotoSrc(photo)`.
- **PropertiesListPage:** единый `visibleProperties = useMemo(properties.filter(matchesCategory))`; grid/list/stats/pagination/empty-state используют один visibleProperties — no drift.
- **PropertyQuickView:** viewablePhotos через `.map(getPhotoSrc).filter(non-null)`, новый `heroPhotoSrc = thumbnail ?? viewablePhotos[0] ?? null`, hero gated на `viewableCount > 0 && heroPhotoSrc`, img alt включает property.address.
- **CSS:** `.pqv-hero-button` `display: block` дропнут (inherit flex от `.pqv-hero`) + `min-height: inherit`; `.pqv-hero` + `.pqv-hero-img` получили `min-height: 180px` defensive floor; mobile @540 override 150px.

**Контракт сохранения:** 0 Prisma schema / migration / API contract / payload shape / auth / AI ledger / Telegram / EU gateway / dependency / routes изменений; 0 изменений в CreateDealModal flow / related deals / openFull / photo viewer (BL-171) / PropertyCard / PropertyForm / PropertyEditPage / PropertyNewPage / CreatePropertyModal / propertiesApi / PhotoUpload (BL-164) / backend mapProperty projection / backend create-update-delete-getById service methods / backend validator / ConfirmDialog для destructive delete.

**Tests:** NEW `backend/test/property-filter-and-photo-visibility.contract.test.ts` (24 source-scan tests) + updated `property-quickview-photo-viewer.contract.test.ts` (BL-171) accept-ит new `getPhotoSrc` form.

**Validation:** frontend build ✅ 620ms (main 198.35 kB unchanged; PropertiesListPage chunk 27.91 → 31.60 kB; CSS 223.02 → 223.13 kB), backend **638/638** (614 baseline + 24 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → Properties → property `Жилая` ТОЛЬКО под «Жилая» вкладкой → counts разные → status filter Все/Продаётся/Бронь/Продан/Архив фильтрует правильный subset → counters match cards → QuickView hero показывает РЕАЛЬНОЕ ФОТО (не thin strips) → клик открывает viewer с visible large photo + working prev/next + counter → mobile bottom-sheet hero 150px без overflow → property без фото показывает placeholder.

**Documented follow-up (BL-174):** PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — добавить `listingCategory` enum column в Prisma schema + миграцию + switch backend rent gate с sentinel на реальный column. Требует Block 3 approval.

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-172 — TASKS-MOBILE-CHECKBOX-FIX-1: mobile task checkbox/card squeeze fix

**Тип:** frontend-only CSS-only fix + source-scan contract test
**Приоритет:** P2/P3 mobile UI polish
**Статус:** ✅ done 2026-06-04
**Источник:** owner mobile/browser smoke — task checkbox/cards выглядят сжатыми в вертикальные прямоугольники на phone; overdue cards cramped; mobile rhythm не Comisio 2.0 polish

**Root cause:**
1. MOBILE-FIX-1A bump-нул только `.tk-act-btn` 24→36 на mobile; `.tk-check` остался 24×24 — на 390 px row с многострочным content (2-line title + 2-line description + 3 wrapping badges + context links, row ~120-160 px высотой) checkbox выглядит крошечной точкой рядом с массивным 36×36 action кластером — perceived squeeze.
2. Не было defensive square invariants на `.tk-check` / `.tk-act-btn` (`min-width`/`min-height`/`aspect-ratio`).
3. Не было `@media (max-width: 430px)` rhythm — на iPhone SE-class устройствах badges wrap-ились ещё больше, усиливая imbalance.
4. Overdue cards: 3px rose `::before` stripe + 12px left padding → только 9px gap от stripe до checkbox на mobile, визуально cramped.

**Fix (CSS-only, без JSX):**
- **Square invariant guards** (base rule):
  - `.tk-check`: `min-width: 24px`, `min-height: 24px`, `aspect-ratio: 1 / 1`, `flex-shrink: 0`, `flex-grow: 0`.
  - `.tk-act-btn`: `min-width: 26px`, `min-height: 26px`, `aspect-ratio: 1 / 1`, `flex-shrink: 0`, `flex-grow: 0`.
- **Mobile @media (max-width: 639px) extended:**
  - `.tk-check`: 24×24 → 32×32 + radius 7→8 + min-width/min-height 32 + margin-top 0 + SVG 14→16 (visual balance с .tk-act-btn 36×36, остаётся one step меньше для hierarchy — primary action = row click, checkbox = secondary status toggle).
  - `.tk-act-btn`: explicit min-width: 36px + min-height: 36px добавлены (защита от регрессии MOBILE-FIX-1A).
  - `.tk-row.tk-row-overdue`: padding-left 12→15 (room для 3px rose stripe).
- **NEW @media (max-width: 430px) narrow-phone block:**
  - `.tk-main` padding 14→10.
  - `.tk-row` padding 11→10 + gap 10→8.
  - `.tk-row.tk-row-overdue` padding-left 13.
  - `.tk-meta` gap 5→4 + margin-top 8→6.
  - `.tk-actions` gap 4→2.
  - `.tk-context` gap 6→4 + margin-top 8→6.
  - `.tk-badge` 22→20 height + 11→10.5 px font + 9→7 padding-x.

**Контракт сохранения:** 0 backend / Prisma / API payload / auth / AI ledger / Telegram bot / EU gateway / dependency изменений; 0 изменений в `TasksPage.tsx` (card click → TaskQuickView, checkbox stopPropagation + onStatus, edit/delete buttons stopPropagation + handlers, ConfirmDialog с tone="danger" для delete — CONFIRM-DIALOG-ADOPTION-1); 0 изменений в `TaskQuickView` / `CreateTaskPanel` / `constants.ts`; 0 изменений в tasksApi / TaskStatus / TaskPriority / STATUS_LABELS / PRIORITY_LABELS / task groups (overdue/today/soon/later/no-due) / client-side filters (isOverdue/isSameDay/matchesSearch) / `tasks-changed` window event flow.

**Tests:** NEW `backend/test/tasks-mobile-ui.contract.test.ts` — 18 source-scan tests pin-ят все invariants (square guards, body/title responsive, mobile 32+actions 36, overdue padding-left 15, @430 block, JSX behavior preserved, no native dialogs / console / hardcoded blue).

**Validation:** frontend build ✅ 621ms (main 198.35 kB unchanged, CSS 222.42 → 223.02 kB +0.59 kB), backend **614/614** (596 baseline + 18 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → mobile / responsive 390/430 → Tasks → checkbox 32×32 + actions 36×36 визуально сбалансированы → overdue cards не cramped (3px stripe + 15px padding) → no horizontal overflow → checkbox toggle status (без открытия TaskQuickView) → card click open TaskQuickView → edit/delete с ConfirmDialog.

**Open browser smoke findings, НЕ закрыты этим fix:** TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-171 — PROPERTY-QUICKVIEW-PHOTO-VIEWER-1: гламерея фотографий в PropertyQuickView

**Тип:** frontend-only feature add + source-scan contract test
**Приоритет:** P2/P3 media UX gap
**Статус:** ✅ done 2026-06-04
**Источник:** owner browser smoke — фотографии открываются/сохраняются (BL-164 + BL-165), но в PropertyQuickView нет способа развернуть фото в большом viewer-е

**Root cause:** PropertyQuickView рендерил только `property.thumbnail` как hero `<img>` + decorative count chip + meta-card «Фото N» — ничего из этого не было interactive; гламерея отсутствовала.

**Fix:**
- JSX (`PropertyQuickView.tsx`): добавлены local `viewerOpen`/`viewerIndex` state + `viewablePhotos` derive (`publicUrl ?? storagePath` fallback + filter empty) + `safeIndex` math-safe clamp + `activePhoto` + handlers `openPhotoViewer(index)` (early-return при `viewableCount === 0`, clamp index в [0, N-1]) / `closePhotoViewer()` / `showPrevPhoto()` (wrap `(i - 1 + N) % N`) / `showNextPhoto()` (wrap `(i + 1) % N`). Hero становится `<button class="pqv-hero pqv-hero-button">` с `onClick={() => openPhotoViewer(0)}` + `aria-label` когда `viewableCount > 0`; non-clickable fallback сохранён для объектов без фото. Optional thumb rail `.pqv-thumb-rail` под hero, gated `viewableCount > 1`. Viewer modal — sibling к existing CreateDealModal: `<ModalShell open nested size="lg" title="Фотографии объекта">` (nested → z-index 240), subtitle counter `i+1 / N`, body `.pqv-viewer-stage` + `.pqv-viewer-img` (object-fit contain, max-height 72vh) + `.pqv-viewer-nav` prev/next (gated N>1) + `.pqv-viewer-rail` с `.is-active`. Document-level keydown для ArrowLeft/ArrowRight, gated `viewerOpen`, cleanup on unmount/close.
- CSS (`properties.css`): новый `.pqv-viewer-*` namespace ~155 строк (hero-button focus-ring, thumb rail horizontal scroll, viewer stage dark glass + dark-mode override, viewer img object-fit contain max-height 72vh, floating nav arrows 40×40, viewer rail thumbs 64×48 с is-active highlight + box-shadow accent-soft, `@media (max-width: 540px)` block: stage 60vh, nav 36×36, thumbs 56×42, hero thumbs 48×48).
- Tests: NEW `backend/test/property-quickview-photo-viewer.contract.test.ts` — 23 source-scan tests (viewer state, viewablePhotos shape, openPhotoViewer guard, wrap-around prev/next math, ArrowLeft/ArrowRight + cleanup, ModalShell + nested z-index, counter, prev/next gated N>1, src+alt invariants, hero button wiring, thumb rail gated, preserved invariants — CreateDealModal/related deals/openFull/no native dialogs/no console, CSS namespace + responsive @540 + object-fit contain + no #2D5BFF/Tailwind blue, PhotoUpload BL-164 + MIME/size preserved).

**Контракт сохранения:** 0 backend / Prisma / API payload / auth / AI ledger / Telegram bot / EU gateway / dependency изменений; PhotoUpload (BL-164/BL-165 data URL flow) не тронут; propertiesApi / dealsApi не тронуты; CreatePropertyModal / PropertyEditPage / PropertyNewPage / PropertyForm не тронуты; PropertyQuickView props (`property`, `onClose`) preserved байт-в-байт; CreateDealModal flow (defaultPropertyId + setDealsReloadKey), related deals (dealsApi.getAll + propertyId filter), «Открыть карточку» navigate preserved; ESC + backdrop close via ModalShell module-level stack (topmost-only) preserved; RELATED_LIMIT/STAGE_COLORS/CATEGORY_CONFIG semantics — байт-в-байт.

**Validation:** frontend build ✅ 692ms (main 198.35 kB unchanged, CSS 218.34 → 222.42 kB +4.08 kB), backend **596/596** (573 baseline + 23 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → открыть property с >=2 фото → клик на hero / thumb открывает viewer → counter `1/N` → prev/next wrap-around → ArrowLeft/Right → ESC + backdrop close viewer (PQV остаётся open) → mobile bottom-sheet (≤540) → property без фото → hero non-clickable; CreateDealModal/related deals/«Открыть карточку» работают без регрессии.

**Open browser smoke findings, НЕ закрыты этим fix:** TASKS-MOBILE-CHECKBOX-FIX-1, TASK-CREATE-MODAL-1, CLIENT-CREATE-MODAL-1, DASHBOARD-ACTION-OVERLAP-FIX-1, AI-ICON-CONSISTENCY-1, TELEGRAM-MINIAPP-UI-FIX-1, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1. BROWSER-UI-SMOKE-1 partial; REAL-DEVICE-QA-1 open.

---

### BL-170 — PROPERTY-CREATE-MODAL-RESPONSIVE-POLISH-1: «Добавить жильё» Comisio 2.0 polish

**Тип:** frontend-only UI polish + source-scan contract test
**Приоритет:** P2/P3 visual consistency
**Статус:** ✅ done 2026-06-04
**Источник:** owner browser UI smoke — модал выглядел оверсайз и инконсистент с остальной Comisio 2.0 modal-системой

**Root cause:** `CreatePropertyModal` использовал raw Tailwind sizes/colors (`h-12` 48px inputs, `text-base font-semibold` 16px поля, `text-lg font-extrabold` 18px section headers, `border-slate-200`, `text-slate-950`, `bg-red-50`, кастомный `shellStyle={{ maxWidth: 880 }}` inline override). Все остальные Comisio 2.0 модалы (CreateDealModal/ScheduleShowingModal/CreateTaskModal/CreateEventModal) используют `.dm-*` + `.cm-*` token primitives: 38px inputs, 10.5px mono uppercase section titles, 36px footer buttons, token цвета. Результат — модал выглядел на ~30% крупнее остальных и не следовал token-палитре.

**Fix:**
- JSX: 4 секции переведены на новый scoped `.pcm-*` namespace (`pcm-section`/`pcm-section-title`/`pcm-grid`/`pcm-grid-2`/`pcm-grid-full`/`pcm-field`/`pcm-label`/`pcm-input`/`pcm-select`/`pcm-textarea`/`pcm-error`/`pcm-photos`). Footer на shared `.dm-btn .dm-btn-ghost` + `.dm-btn .dm-btn-primary` + `.dm-footer-right`. ModalShell `size="xl" shellStyle={{ maxWidth: 880 }}` → `size="lg"` (cm-shell.lg = 720px, token-based). Loading state spinner inline в primary button. Добавлены `htmlFor`/`id` пары a11y.
- CSS: `.pcm-*` namespace (~110 строк) в конце `properties.css` — Comisio 2.0 typography/spacing mirror `.dm-*` / `.cm-*`. `@media (max-width: 540px)` коллапсит `.pcm-grid-2` в 1-col.
- Tests: NEW `backend/test/property-create-modal-ui.contract.test.ts` — 18 source-scan tests (ModalShell + PhotoUpload preserved, submit payload shape, no api/axios import, no native dialogs/console, .pcm-* primitives used, .dm-btn footer, **oversized Tailwind regression guard для h-12/text-base font-semibold/text-lg font-extrabold/border-slate-200/shellStyle 880**, .pcm-error, CSS invariants для .pcm-section-title 10.5px uppercase + .pcm-input 38px/9px + .pcm-grid-2 collapse + focus-ring var(--c-accent-soft) + no #2D5BFF, PhotoUpload readAsDataURL preserved BL-164, MIME/size guard preserved, PropertyForm onSubmit signature preserved).

**Контракт сохранения:** 0 backend / Prisma / API payload / auth / AI ledger / Telegram / EU gateway / dependency изменений; 0 изменений в PhotoUpload (BL-164/BL-165 flow preserved); 0 изменений в PropertyForm / PropertyEditPage / PropertyNewPage / PropertyQuickView; submit payload (propertiesApi.create + `photos.map(({storagePath, publicUrl}))`) — байт-в-байт; CATEGORY_CONFIG/TYPE_OPTIONS + RU копии (Сдаётся/Продаётся/Бронь/Черновик/Архив) — байт-в-байт; address+price validation сохранены.

**Validation:** frontend build ✅ 737ms (main 198.35 kB + CSS 218.34 kB +1.1 kB новые .pcm-* rules), backend tests **573/573** (+18 новых), backend build ✅ tsc, gateway 31/31 ✅, `PREDEPLOY_ALLOW_DIRTY=1 npm run predeploy:local` ✅, `git diff --check` clean.

**Staging owner verification (pending):** push dev → открыть «Добавить жильё» (Sale/Rent/Commercial) → проверить desktop ≥1100, 768, 430, 390 widths → создать тестовый объект без фото + с одним фото (BL-164/BL-165 regression check) → footer кнопки 36px, section headers компактные uppercase mono.

**Open browser smoke findings, НЕ закрыты этим fix:** CALENDAR-INTERACTION-FIX-1 ✅, CALENDAR-EVENT-UX-FIX-1 ✅, TASKS-MOBILE-CHECKBOX-FIX-1 ⬜, TASK-CREATE-MODAL-1 ⬜, CLIENT-CREATE-MODAL-1 ⬜, DASHBOARD-ACTION-OVERLAP-FIX-1 ⬜, AI-ICON-CONSISTENCY-1 ⬜, TELEGRAM-MINIAPP-UI-FIX-1 ⬜, TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1 ⬜. BROWSER-UI-SMOKE-1 остаётся partial; REAL-DEVICE-QA-1 open.

---

### BL-169 — FRONTEND-ARCHITECTURE-GUARD-1: Protect Block 2 frontend refactor

**Тип:** docs + source-scan guard
**Приоритет:** P1 architecture guard
**Статус:** ✅ done 2026-06-04
**Источник:** Block 2 frontend/UI refactor completion + risk of future agent regressions

**Миссия:** зафиксировать frontend architecture rules после Block 2 так, чтобы future agents не вернули raw Tailwind visual cliffs, hardcoded brand blue, native browser dialogs, direct entity-card navigation вместо QuickViews, broken lazyRoute/manualChunks, global CSS dumping, or broad "while-I’m-here" rewrites.

**Что сделано:** updated `ai-workspace/architecture/comisio-frontend-architecture.md` as Russian living guard handbook: current stack from `frontend/package.json`, directory map, Comisio 2.0 visual standard, modal-first command center, `ModalShell`/`ConfirmDialog`, token colors and exceptions, CSS namespaces, lazy route rules, PERF-2 manualChunks, add-page/add-modal/entity-action/UI-bugfix checklists, forbidden list, known open findings, source-scan scope, future-agent handoff.

**Regression:** NEW `backend/test/frontend-architecture-guard.contract.test.ts` (13 source-scan tests, no DB/network/browser) pins: no native `confirm/prompt/alert`, `ConfirmDialog`/`ModalShell` existence/export, all 5 QuickViews exist and use ModalShell, main list/dashboard/calendar surfaces reference QuickViews, `#2D5BFF` and raw blue Tailwind stay outside small allowlist, `React.lazy` + `lazyRoute`, key `/app` and `/tg` routes lazy-loaded, `vite.config.ts` manualChunks split, representative feature CSS namespaces, architecture doc guard topics.

**Контракт сохранения:** 0 runtime UI behavior changes; 0 backend runtime changes; 0 Prisma schema/migration changes; 0 API payload/route/auth/security changes; 0 AI ledger / Telegram bot runtime / EU gateway runtime changes; 0 dependency changes. Open UI findings remain open; BROWSER-UI-SMOKE-1 remains partial; REAL-DEVICE-QA-1 remains open.

---

### BL-165 — PROPERTY-PHOTO-SAVE-500-FIX-1: Photo save 500 fix (body limit)

**Тип:** runtime fix + regression test  
**Приоритет:** P1 (real bug, owner re-smoke after BL-164)  
**Статус:** ✅ done 2026-06-04  
**Источник:** owner re-smoke nashёл что save-with-photo still 500 после BL-164 closed upload 404

**Root cause:** `backend/src/app.ts:91` имел `express.json({ limit: '2mb' })`. Property submit body с base64 data URL photo (2MB raw → ~2.67MB data URL string) превышал 2mb limit → Express `PayloadTooLargeError` → global error handler возвращал generic 500. **Minimal fix (1 line):** `'2mb'` → `'10mb'` + inline documenting comment block. Realistic capacity после fix: 3-5 photos × 2MB = 8-13MB body fits 10mb с margin. Theoretical 20 × 2MB = ~53MB всё ещё превысит (documented limitation). **NEW** `backend/test/properties-photo-save.contract.test.ts` (~140 строк, 8 tests, 5 групп): body limit ≥ 5mb pin + rationale comment present + PropertyPhoto.url plain String + parsePhotos accepts data URIs (no URL regex / no `new URL()`) + frontend MAX_MB bounded 1-3 + MAX_PHOTOS bounded 1-50 + global error handler still generic 500 (no stack leak). **Architecture handbook Section 12** updated: размерные расчёты + base64 math + realistic capacity table. **0 Prisma/dependency/payload-shape/auth/AI ledger/Telegram/EU gateway/CI изменений.** Backend 528 → 536/536. **Staging verification:** local ready; owner verifies после next dev push. **Combined со BL-164 — photo flow полностью работает** (upload не 404 + save не 500). Полный retrospective: `ai-workspace/history/completed-work.md` → «PROPERTY-PHOTO-SAVE-500-FIX-1 ✅ 2026-06-04».

---

### BL-164 — PROPERTY-PHOTO-UPLOAD-404-FIX-1: Photo upload 404 fix

**Тип:** runtime fix + regression test  
**Приоритет:** P1 (real bug found by owner в browser UI smoke)  
**Статус:** ✅ done 2026-06-04  
**Источник:** BROWSER-UI-SMOKE-1 owner finding

**Root cause (A):** Frontend `PhotoUpload.tsx:54` вызывал `POST /api/properties/upload`, но backend route **никогда не существовал** (`git log -S "properties/upload" backend/src` = 0 commits). Architecture insight: avatar upload уже использует data URL at-rest pattern (verified live в INTERACTIVE-STAGING-SMOKE-1: `user.avatarUrl: "data:image/jpeg;base64,..."`); `PropertyPhoto.url` — plain String column принимающий любые URLs включая data URLs. **Minimal fix (Option F):** заменили axios upload call на `FileReader.readAsDataURL(file)` Promise wrapper — client-side полностью, **0 backend changes**, matches established avatar pattern. Existing 2MB/MIME/20-photos guards preserved. **NEW** `backend/test/properties-photo-upload.contract.test.ts` (~140 строк, 8 tests) pin регрессию: no `/upload` route, no axios call, FileReader pattern, validation preserved, DELETE photo path preserved. **Architecture handbook Section 12** расширен: documented data-URL-at-rest pattern + `PROPERTY-PHOTO-STORAGE-BACKEND-1` future block (Supabase/S3 migration). Backend 520 → 528/528 pass. 0 Prisma/schema/dependency changes. **Staging verification status:** local fix ready; owner verifies после next dev push (Coolify auto-deploys dev→staging). Полный retrospective: `ai-workspace/history/completed-work.md` → «PROPERTY-PHOTO-UPLOAD-404-FIX-1 ✅ 2026-06-04».

---

### BL-163 — BROWSER-UI-SMOKE-1: Real browser UI smoke (BLOCKED prep doc)

**Тип:** QA / browser UI smoke prep doc  
**Приоритет:** P2 (gate перед production beta)  
**Статус:** ⬜ BLOCKED 2026-06-04 (CLI среда не имеет browser; owner manual session pending)  
**Источник:** INTERACTIVE-STAGING-SMOKE-1 upgrade after API-level smoke completed

**Что сделано:** baseline re-verified (520/520 + builds clean + gateway 31/31 + predeploy ✅); создан prep doc `ai-workspace/qa/browser-ui-smoke-1-report.md` (~620 строк, 21 секция) с **ready-to-execute UI checklist** — все 22 TASK блока разложены на step items (Auth 7 + Navigation 14 + Dashboard 8 + Clients 12 + Properties 14 + Deals 15 + Tasks 8 + Showings 8 + 5 QuickViews coverage + 14 ConfirmDialog/ModalShell callsites + CSV via UI + Admin UI + responsive 4 widths × 9 surfaces + console/network monitoring 8 categories). Каждый item с Expected behaviour + Owner notes columns. Critical checks pin-нуты: NO native window.confirm/prompt, branded ConfirmDialog (13 callsites), rent reject через ModalShell text-input, nested modals, scroll hints, touch targets. **0 P0/P1/P2 findings** из CLI-доступных layers (HTTP+API+code уже covered ранее). **0 runtime fixes.** **Honest disclosure:** 22 UI scenarios все ⬜ TO BE TESTED BY OWNER; не fake testing. **Recommendation:** на code+API+infra уровне ready к main-merge sync (verified live в INTERACTIVE-STAGING-SMOKE-1); для production deploy trigger нужны 3 manual gates — этот browser UI smoke ~30 мин + Telegram interactive + REAL-DEVICE-QA-1 physical + owner approval. **REAL-DEVICE-QA-1 (BL-128) STILL OPEN** — responsive DevTools ≠ real device. Полный retrospective: `ai-workspace/history/completed-work.md` → «BROWSER-UI-SMOKE-1 ⬜ BLOCKED 2026-06-04».

---

### BL-162 — INTERACTIVE-STAGING-SMOKE-1: HTTP/API interactive smoke

**Тип:** QA / interactive staging smoke  
**Приоритет:** P2  
**Статус:** ✅ done 2026-06-04 (HTTP/API level — login + cookie + 13 reads + 5 entities CRUD + CSV + admin + Telegram backend + cleanup)  
**Источник:** FINAL-BETA-SMOKE-1 (BL-161) upgrade after owner credentials

**Что verified live:** auth flow, 5 entities CRUD, deals CSV (DEPLOY-HARDENING-1 + BACKEND-TEST-GAPS-1 invariants verified live), admin AI Finance (ADMIN-AI-FINANCE-QA-1 invariants live), Telegram backend (link-token + Mini App auth fake-initData 401 INVALID_TELEGRAM_INIT_DATA — SAFE_INIT_DATA_ERRORS whitelist verified live), AI balance shape. **0 P0/P1/P2 findings**, 4 P3 documented (F-PROD-1 silent normalize, F-TASK-1 status enum docs gap, F-AI-1 staging cron diagnostic, F-CSP-1 known PINNED). **0 runtime fixes**, 0 schema/dep, всё cleaned up, credentials never written в docs/коммиты. **Backend верифицирован LIVE ready к main-merge на code level.** Remaining: browser UI smoke + REAL-DEVICE-QA-1 + Telegram interactive + owner approval. Артефакт: `ai-workspace/qa/interactive-staging-smoke-1-report.md` (~580 строк, 19 sections). Полный retrospective: `ai-workspace/history/completed-work.md` → «INTERACTIVE-STAGING-SMOKE-1 ✅ 2026-06-04».

---

### BL-161 — FINAL-BETA-SMOKE-1: Staging smoke перед beta/main решением

**Тип:** QA / staging verification  
**Приоритет:** P2  
**Статус:** 🟡 partial done 2026-06-04 (HTTP infrastructure ✅; interactive ⬜ NOT TESTED) → **upgraded by BL-162 INTERACTIVE-STAGING-SMOKE-1 ✅ 2026-06-04**  
**Источник:** BLOCK-3-BACKEND-SNAPSHOT Section 9 main-merge readiness

**Что выполнено:** local baseline (backend 520/520 + builds clean + gateway 31/31 + predeploy ✅), staging HTTP smoke 5/5 endpoints (`bash backend/scripts/smoke-check.sh BASE_URL=https://staging.evometr.ru`), CORS preflight verified (DEPLOY-HARDENING-1 working live), security headers verified (helmet CSP + HSTS + X-Frame + X-CTO), auth gate verified (401 на unauthenticated `/api/auth/me`, `/api/clients`, `/api/deals/export.csv`), production sanity (comisio.ru/api/health 200 OK + uptime 5.5+ days). **Что НЕ выполнено:** 13 interactive scenarios (auth flow / onboarding / CRUD flows / Telegram / AI / admin / CSV download / mobile real-device) — все honestly помечены ⬜ NOT TESTED по причине отсутствия credentials/devices. **0 P0/P1 findings**, **0 runtime fixes**, **0 test users created**. **Recommendation:** main-merge OK для sync-only; для production deploy trigger требуется interactive smoke session + REAL-DEVICE-QA-1 + owner approval. Артефакт: `ai-workspace/qa/final-beta-smoke-1-report.md` (~520 строк, 20 секций с honest NOT-TESTED matrix). **REAL-DEVICE-QA-1 (BL-128) остаётся OPEN** — не fabricated. Полный retrospective: `ai-workspace/history/completed-work.md` → «FINAL-BETA-SMOKE-1 🟡 2026-06-04».

---

### BL-158 — EMAIL-AUDIT-1: Аудит nodemailer + SMTP usage

**Тип:** backend audit (+ tests if used)  
**Приоритет:** P2 (если email реально используется), иначе P3  
**Статус:** 📋 planned  
**Источник:** BACKEND-ARCHITECTURE-AUDIT-1 → R7

**Миссия:** понять, что именно отправляет backend через nodemailer, какие SMTP env vars нужны, нет ли leaks в логах.

**Содержимое:**
- Audit-отчёт: какие сценарии шлют email (password reset? notifications?)
- SMTP env vars (host/port/user/pass) — verified list
- Audit логов: нет ли credentials/preview в plaintext
- Если email активно используется — тесты + sanity checks
- Если не используется — рассмотреть удаление nodemailer dep

**Технические ограничения:**
- Не логировать SMTP credentials
- Никаких новых зависимостей без согласования
- Не отправлять реальные email в тестах

**Связанные:** BACKEND-ARCHITECTURE-AUDIT-1 (R7)

---

---

## ADMIN-AI-RUNTIME-CONTROLS-1 ✅ done 2026-06-10

Soft, admin-level AI Runtime switches ON TOP of the hard env/Coolify gates — admin can only **NARROW**, never override hard env OFF. **Owner-approved additive schema:** `ai_runtime_control` single-row table + migration `20260610120000_add_ai_runtime_control` (CREATE TABLE only; lazy row; reads default to all-on). NEW `runtime-control.service.ts` (effective = hardEnv && soft && !emergencyStop). `safety.ts` status extended (hard/soft/effective/emergencyStop/generatedAt). `createJob` → 503 `AI_RUNTIME_ADMIN_DISABLED` before preflight/enqueue when soft-off/emergency; worker per-tick `shouldProcess()` gate → live soft pause without restart (queued jobs stay queued, no provider call). Admin `GET`/`PATCH /api/admin/ai/runtime-controls` (isAdminMiddleware; PATCH audited via `auditLog`). Admin UI "Управление AI Runtime (soft)" panel (read-only hard-env badges, effective status, soft toggles, emergency stop, hard-env-off + worker-paused warnings, "Env/Coolify остаётся верхним hard-выключателем" copy, ConfirmDialog on dangerous actions; read-only on render). No provider/billing change. +19 tests; backend 1808/1808; builds clean; gateway 31/31; predeploy ✅. Owner commits/pushes manually after review. See `next-execution-plan.md` §8v.

Follow-up idea: **ADMIN-AI-CONTROLS-AUDIT-VIEW-1** — surface the `ai_runtime_controls_updated` audit entries (actor/before/after/reason) in the admin panel.

---

## AI-RUNTIME-ROLLOUT-CHECKLIST-1 / DOCS-1 ✅ done 2026-06-10

Docs-only operating runbook for production enablement of AI Runtime. NEW `ai-workspace/qa/ai-runtime-production-rollout-checklist.md` — proven staging status, safety model, staging cleanup, production preflight, step-by-step enablement (1 job first), rollback (config-only gates), monitoring, owner/client demo script, caveats, next backlog. **Staging-validated end-to-end (real paid weekly_report smoke PASS); production rollout NOT done; prod gates stay OFF until owner-controlled rollout; no prod provider traffic run.** No code/schema/provider/billing change; tests/builds/gateway green. Owner commits/pushes manually after review. See `next-execution-plan.md` §8u.

### Recommended next blocks (AI Runtime)
- **AI-RUNTIME-PROD-ROLLOUT-1** — execute the rollout checklist §D→§E on production (owner-driven); record results.
- **ADMIN-FINANCE-PROVIDER-COST-VIEW-1** — richer admin `providerCostUsd` display (rounded; no raw usage/prompt).
- **AI-WEEKLY-REPORT-V2-PROMPT-QUALITY-1** — improve weekly_report prompt for more reliable structured output.
- **FRONTEND-STATUS/CANCEL** — optional cancel-from-UI button (DTO + DELETE route already exist).
- Later AI surfaces — lead analysis / follow-up suggestions, reusing the gated charge-on-success cached pattern.

---

## FRONTEND-STATUS-1 ✅ done 2026-06-10

User-facing AI job status UX for the dashboard weekly_report widget — **frontend-only; no backend/provider/billing behaviour changed.** NEW pure `aiJobStatus.ts` (all 7 `AiJobStatus` enum values → label/tone/polling/canRetry; `mapAiJobErrorCopy` safe codes incl. `invalid_provider_output`/`AI_PROVIDER_BUDGET_EXCEEDED`; `formatAttemptText`), NEW `AiJobStatusBadge` + `AiJobProgressNotice` (timeline + attempt + «Обычно занимает до 10–20 секунд.» + timeout copy). Widget shows queued/processing status, maps terminal non-success safely, keeps an existing report on a failed refresh; **job `result` never read/exposed**. Bounded polling / no-POST-on-render / one-job-per-click / runtime-off / STALE / 5-credit / normalizer-only preserved. Real provider smoke already passed. No schema/migration/deps/secret changes. NEW `ai-job-status.contract.test.ts` (+10); backend 1789/1789; frontend build clean; gateway 31/31. Owner commits/pushes manually after review. See `next-execution-plan.md` §8t.

---

## DASHBOARD-AI-WIDGET-POLISH-1 ✅ done 2026-06-10

Demo-ready UI/UX polish on the cached dashboard `weekly_report` widget — **visual only; no backend/provider/billing behaviour changed.** Premium indigo/purple direction; persuasive future-tense empty state + coverage chips + value-led CTA «Получить AI-анализ недели — 5 кредитов»; calm GENERATING (spinner/skeleton); non-technical FAILED preserving «Кредиты не списаны»; softened DISABLED (cached report readable). **Old «Сводка · что важно» strip fully de-AI'd** (AiIcon star → neutral glyph; import dropped). Page load stays read-only (no POST/enqueue/charge/provider on render); real provider smoke already passed. No schema/migration/deps/secret changes. Backend 1779/1779; frontend build clean; gateway 31/31. See `next-execution-plan.md` §8s.

---

## AI-CONTROLLER-DOCS-1 ✅ done 2026-06-10

Architecture/planning docs only — NEW `ai-workspace/architecture/ai-controller-architecture.md` defining the AI Controller platform direction, the AI block checklist, platform rules for new AI features, the recommended order, and the minimum "sellable wow" package. Docs-only; no code/schema/provider change; tests/builds/gateway green. See `next-execution-plan.md` §8x. Owner commits/pushes manually after review.

## AI Controller roadmap (платформа AI — planned)

> Канон: `ai-workspace/architecture/ai-controller-architecture.md`. Каждый новый AI taskType обязан иметь:
> cost policy · model policy · permissions · cache strategy · admin visibility · safe error mapping · tests.
> Правила платформы: все async/billable AI идут через AI Runtime; нет прямых вызовов провайдера из контроллеров/
> фронта; нет вызова провайдера на рендере; запись в ledger только из billing; никаких секретов/промптов/raw-output
> в UI; failed/cancelled/budget-blocked не списывают; admin может только СУЗИТЬ доступ, env — hard switch.

| ID | Задача | Тип | Приоритет | Статус |
|---|---|---|---|---|
| — | STAGING-AI-CONTROLS-SMOKE-1 — staging smoke для soft-контролей | qa | P1 | 🟡 prepared (owner-run) |
| — | ADMIN-AI-CONTROLLER-SHELL-1 — единая admin-секция "AI Controller" + Overview; перенос существующих под-секций | feature | P1 | ✅ done 2026-06-10 (shell: nav + tabs reuse Runtime/Finance; Overview + Roadmap placeholders; +6 tests; backend 1814/1814) |
| — | WEEKLY-REPORT-V2-PROMPT-QUALITY-1 — качество/надёжность структурированного отчёта | feature | P1 | ✅ done 2026-06-10 (prompt V2 + V2-структура + рендерер; back-compat V1; +9 тестов; backend 1823/1823) |
| — | AI-MODEL-POLICY-1 — модель per taskType/tariff/user | feature | P1 | 📋 planned |
| — | USER-AI-POLICY-1 — per-user AI enable/limits/blocks | feature | P1 | 📋 planned |
| — | AI-FINANCE-MARGIN-1 — cost vs credit-revenue маржа | feature | P2 | 📋 planned |
| — | AI-LEAD-ANALYSIS-1 — AI-анализ лида | feature | P1 | 📋 planned |
| — | AI-FOLLOW-UP-SUGGESTIONS-1 — подсказки следующих действий | feature | P1 | 📋 planned |
| — | AI-CLIENT-MESSAGE-DRAFTS-1 — черновики сообщений клиенту | feature | P2 | 💡 idea |
| — | AI-TASK-PRIORITIZER-1 — приоритизация задач | feature | P2 | 💡 idea |
| — | AI-OBJECT-MATCHING-1 — подбор объект↔клиент | feature | P2 | 💡 idea |
| — | AI-DAILY-DIGEST-1 — ежедневный дайджест | feature | P2 | 💡 idea |
| — | TELEGRAM-AI-OPERATOR-DOCS-1 — архитектура/продукт Telegram AI Operator | documentation | P1 | ✅ done 2026-06-10 (NEW telegram-ai-operator-architecture.md; приоритетное направление) |
| — | TELEGRAM-DRAFT-ACTION-FLOW-1 — фундамент Draft Action (confirm-before-save) для Telegram | feature | P1 | ✅ done 2026-06-10 (NEW `telegram-bot/src/draftActions.js`; intent registry + TTL + namespaced callbacks; NO-OP test intent; +15 bot + 7 backend тестов; backend 1830/1830) |
| — | TELEGRAM-TEXT-TO-TASK-1 — первый реальный intent: текст → черновик задачи → confirm → запись | feature | P1 | ✅ done 2026-06-10 (rules-based; NEW textToTask.js + taskIntent.js; additive `/bot/tasks` + `/bot/clients/search`; client choose-flow; +7 backend + bot 34/34; backend 1837/1837) |
| — | TELEGRAM-ADD-NOTE-1 — заметка/память по клиенту через Draft Action | feature | P1 | 📋 planned (next) |
| — | TELEGRAM-PARSE-FORWARDED-LEAD-1 — форвард → черновик клиента (через AI Runtime, source=telegram) | feature | P1 | 📋 planned |
| — | TELEGRAM-CREATE-SHOWING-1 — показ/выезд через Draft Action | feature | P1 | 📋 planned |
| — | AI-CONTROLLER-TELEGRAM-USAGE-COSTS-1 — usage/cost/segmentation Telegram AI в AI Controller | feature | P2 | 📋 planned |
| — | TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1 — переиспользуемая обработка неоднозначных связей (client; entity-agnostic) | feature | P1 | ✅ done 2026-06-10 (NEW ambiguousLinking.js; `link:` callbacks; no silent link; text-to-task refactored; +14 bot + 7 backend; bot 48/48; backend 1844/1844) |
| — | TELEGRAM-RUNTIME-RELIABILITY-1 — health/диагностика + non-silent fallbacks для бота | ops | P1 | ✅ done 2026-06-10 (NEW runtimeHealth.js; tg/crm/poll hooks; startup diagnostics; state-aware + capability fallback; optional /health; +8 bot + 8 backend; bot 56/56; backend 1852/1852) |
| — | TELEGRAM-BOT-RUNTIME-PORTABILITY-1 — standalone runtime / deploy readiness (низколатентный egress) | ops | P1 | ✅ done 2026-06-10 (бот уже standalone; NEW runbook + measure-latency.js + startup single-instance warning; env/network/latency/rollback задокументированы; bot 56/56) |
| — | TELEGRAM-BOT-EU-RUNTIME-DOCS-1 — canonical runbook для live staging бота на EU/Amsterdam | ops | P1 | ✅ done 2026-06-11 (staging бот живёт на ams-1-vm-3rua, health ok, RU pollers stopped; NEW telegram-bot-eu-runtime-runbook.md; docs-only) |
| — | TELEGRAM-BOT-LATENCY-BASELINE-1 — baseline-отчёт латентности EU staging бота | qa | P2 | 🟡 docs-only/partial 2026-06-11 (NEW telegram-bot-eu-latency-baseline.md; качественный health PASS; числа — owner-supplied, нет доступа к серверу) |
| — | TELEGRAM-BOT-ENV-DOCS-CLEANUP-1 — чистка env-доков/примеров бота (staging/prod, удалить OPENAI) | docs | P2 | ✅ done 2026-06-11 (rewrote .env.example + README; EU runbook "Environment files"; staging/prod conventions; docs-only) |
| — | TELEGRAM-BOT-PROD-RUNTIME-PLAN-1 — план prod EU-рантайма бота (docs) | ops | P1 | ✅ done 2026-06-11 (NEW telegram-bot-prod-eu-runtime-plan.md; separation/preflight/deploy/health/smoke/rollback/409/secret; docs-only, no deploy) |
| — | TELEGRAM-BOT-PROD-RUNTIME-DEPLOY-1 — выполнить prod-rollout по плану (owner-executed; отдельный token/container/port 3002) | ops | P1 | 📋 planned (next, owner) |
| — | TELEGRAM-RUNTIME-WATCHDOG-1 — авто-рестарт/алерт при длительном сбое polling | ops | P2 | 📋 planned |
| — | TELEGRAM-ACTIVE-PASSIVE-RUNTIME-1 — распределённый lease (один poller на BOT_TOKEN) | ops | P2 | 📋 planned |
| — | TELEGRAM-OUTBOX-RETRY-1 / TELEGRAM-INBOX-EVENT-LOG-1 / TELEGRAM-EGRESS-FALLBACK-1 — устойчивость доставки/egress | ops | P2 | 💡 idea |
| — | MAX-RUNTIME-RELIABILITY-1 / MAX-RESERVE-NOTIFICATION-CHANNEL-1 — контур MAX + резервный канал | feature | Later | 💡 idea |
| — | TELEGRAM-PROPERTY-LINKING-1 — безопасный поиск/связывание объектов поверх ambiguity foundation (нужен `/bot/properties/search`) | feature | P2 | 💡 idea |
| — | TELEGRAM-PARSE-FORWARDED-LEAD-1 — детерминированный Draft-Action разбор лида из текста/форварда (через AI Runtime, source=telegram) | feature | P1 | 📋 planned |
| — | AI-CONTROLLER-TELEGRAM-RUNTIME-STATUS-1 / Admin Bot Status card — показать health бота (polling/telegram/backend/last error) в админке; watchdog/restart/alerting | feature | P2 | 💡 idea |
| — | TELEGRAM-AI-OPERATOR Wave 2 — voice-to-task, property-from-photos, generate-3-descriptions, showing/visit, travel buffer | feature | P1 | 📋 planned |
| — | TELEGRAM-AI-OPERATOR Wave 3 — matching (object↔client), Telegram daily digest, post-show follow-up, suggested message | feature | P2 | 📋 planned |
| — | TELEGRAM-AI-OPERATOR Wave 4 — Telegram AI в AI Controller, Model/User/Cost Policy, margin, audit, agency limits | feature | P2 | 📋 planned |
| — | AI-AUDIT-VIEW-1 — admin-просмотр AI audit (`ai_runtime_controls_updated` и др.) | feature | P2 | 📋 planned |
| — | AI-RUNTIME-PROD-ROLLOUT-1 — контролируемый prod-rollout (по чеклисту) | ops | P1 | 📋 planned |

---

*Обновляй этот файл когда берёшь задачу в работу или добавляешь новую идею.*
