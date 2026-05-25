# Telegram MVP — Pre-Production Hardening Audit

**Дата:** 2026-05-25  
**Тип:** static code inspection — NO runtime modifications  
**Архитектура:** long polling `telegram-bot/src/bot.js` + backend `telegram.controller.ts / telegram.service.ts`  
**Staging:** https://staging.evometr.ru (dev branch → Coolify)

---

## Executive Summary

| | |
|---|---|
| **Общий статус** | **P1 hardening complete** — все 5 P1 исправлены 2026-05-25. Осталось: финальный manual E2E на staging, P2 cleanup |
| **P0 блокеры** | 0 |
| **P1 — fix before first users** | 5 → **все исправлены** |
| **P2 — nice to have** | 7 (остаются, не блокируют) |

Безопасность MVP хорошая: изоляция пользователей по `chatId → userId` работает через весь стек. Все bot-endpoints защищены `hasBotAccess`. P1 resilience и UX-дыры закрыты 2026-05-25.

---

## Fix Status (2026-05-25)

| ID | Finding | Статус | Что сделано |
|---|---|---|---|
| F-01 | Polling offset reset → дубли | ✅ **fixed** | `drainPendingUpdates()` на старте: два `getUpdates({timeout:0})` при запуске дропают очередь, `poll()` начинает с `maxId+1` |
| F-02 | lead:create phone re-entry не срабатывает для русского phone error | ✅ **fixed** | Выделен `isPhoneError(err)` helper с 6 паттернами (RU+EN); `getUserFriendlyError` и `lead:create` catch оба его используют |
| F-03 | noop:* callbacks → «Неизвестное действие» | ✅ **fixed** | `if (type === 'noop')` handler добавлен в `handleCallback`; маппинг `call/tg/sleep` → конкретные тексты |
| F-04 | Незарегистрированный user видит «AI лимит исчерпан» | ✅ **fixed** | `isChatLinked()` вызывается ДО `handleFreeTextLead`; незарегистрированные получают инструкцию по подключению |
| F-05 | Активный webhook отключает polling | ✅ **fixed** | `ensurePollingMode()` вызывается при старте `poll()`; `getWebhookInfo` + `deleteWebhook({drop_pending_updates:false})` если webhook активен |

---

## Findings Table

| ID | Severity | Area | Finding | Evidence | Risk | Fix Scope |
|---|---|---|---|---|---|---|
| F-01 | **P1** | Reliability | Polling offset не сохраняется — на рестарте бот переобрабатывает старые обновления | `bot.js:1004` `let offset = 0` без персистентности | Дубли клиентов/сделок при crash/deploy | bot.js only |
| F-02 | **P1** | UX | `lead:create` phone re-entry не срабатывает для русского phone error | `bot.js:658` проверяет `PHONE_INVALID`/`phone`, но backend возвращает `'Телефон должен быть...'` | Пользователь не получает повторный prompt телефона | bot.js only |
| F-03 | **P1** | UX | `noop:*` callback buttons не обрабатываются — показывают «Неизвестное действие» | `sendAutomations` создаёт `noop:${id}:tg/call/sleep`; нет handler в `handleCallback` | Реальные пользователи нажимают кнопки follow-up уведомлений и получают бессмысленный toast | bot.js only |
| F-04 | **P1** | UX | Незарегистрированный пользователь с free-text видит «Лимит AI исчерпан» вместо «привяжите Telegram» | `handleFreeTextLead` → `botParseLead` возвращает 200 `{aiSkipped:true}` для любой ошибки, включая `TELEGRAM_NOT_LINKED`; `bot.js:484` | Ложное сообщение об ошибке сбивает с толку | bot.js only |
| F-05 | **P1** | Deployment | Webhook endpoint `/telegram/webhook` остаётся активным на production — случайная регистрация webhook отключит polling | `routes/telegram.routes.ts:27`; deprecated comment ADR-009 в `telegram.service.ts:493` | Если кто-то запустит `setWebhook`, polling перестанет получать обновления без видимого сигнала | ops/docs |
| F-06 | P2 | Code quality | Мёртвый код: `normalizeEmpty()` и `COMMAND_MENU` объявлены, никогда не используются | `bot.js:198-200` и `bot.js:317-324` | Maintenance confusion | bot.js only |
| F-07 | P2 | Observability | `sendAutomations` логирует `err.message`, не полный объект `err` — теряются stack traces | `bot.js:1000` `console.error('Automation polling error:', err.message)` | Сложнее дебажить automation ошибки | bot.js only |
| F-08 | P2 | UX | `/lead` или любая slash-команда во время `leadPhoneStates` active сохраняется как телефон | `handleMessage` order: `leadPhoneStates.has` перехватывает ДО проверки `/lead`. Только `/cancel` защищён | Пользователь застревает, вынужден отправить `/cancel` | bot.js only |
| F-09 | P2 | Config | `.env.example` содержит `OPENAI_API_KEY` которого бот не использует | `telegram-bot/.env.example` строка 4 | Вводит в заблуждение новых разработчиков | .env.example only |
| F-10 | P2 | Config | `CRM_APP_URL` отсутствует в `.env.example` — при пропуске deep link buttons тихо не появляются | `.env.example` — нет этой переменной; `bot.js:26-28` `buildAppLink` возвращает null | Деплоеры пропускают переменную, кнопки «🌐 Открыть в Comisio» не показываются | .env.example only |
| F-11 | P2 | Code quality | 6 callback handlers без try-catch — ошибки уходят в outer catch с контекстом `'update'`, теряется специфика | `bot.js:678,705,718,725,732,757` — `rentlist`, `showing`, `post:reschedule`, `post:rejected`, `post:thinking/contract`, `ai:save` | Если упадёт — правильный getUserFriendlyError, но лог без контекста | bot.js only |
| F-12 | P2 | UX | Pressing bottom keyboard button во время активного `leadStates` flow перехватывается как ответ на вопрос | `handleMessage` order: `leadStates.has` стоит до проверки клавиатуры | Пользователь нажал «🏘 Сделки» — бот сохраняет это как ответ шага | bot.js only |

---

## Security Findings (all PASS)

| Area | Finding | Status |
|---|---|---|
| Bot endpoint auth | Все `/bot/*` endpoints проверяют `hasBotAccess(req)` → `x-telegram-bot-secret` header | ✅ OK |
| Secret presence check | `hasBotAccess`: `Boolean(secret && ...)` — без secret всегда 401 | ✅ OK |
| Webhook auth | `telegramWebhookAuthorized`: возвращает false если secret не задан | ✅ OK |
| Ownership isolation | `findSettingsByChatId(chatId)` → `userId`; все операции записи передают `settings.userId` в service layer | ✅ OK |
| Cross-user access | `performRentActionFromTelegram`, `patchRentStageFromTelegram`, `scheduleShowingFromTelegram`, `listActiveRentDealsForChat` — все изолируют по userId | ✅ OK |
| Token reuse prevention | `linkChatByToken`: `if (linkToken.usedAt) throw TOKEN_INVALID` | ✅ OK |
| Token expiry | Токен действует 10 минут, проверяется в `linkChatByToken` | ✅ OK |
| Token atomicity | `prisma.$transaction([upsert settings, mark token used])` | ✅ OK |
| No direct DB from bot | `bot.js` вызывает только `crm()` HTTP, не Prisma напрямую | ✅ OK |
| Deep link auth | URL-кнопки ведут на `/app/*` — auth через web session, без bypass | ✅ OK |
| UserId/email exposure | Backend endpoints не возвращают userId/email в bot-ответах | ✅ OK |
| Empty string secret | `hasBotAccess`: `Boolean('' && ...)` = false — empty secret не пропускает | ✅ OK |

---

## Detailed Findings

### F-01 — Polling offset не сохраняется (P1)

**Файл:** `telegram-bot/src/bot.js`, строка 1004  
**Код:**
```js
async function poll() {
  let offset = 0  // ← сбрасывается при каждом запуске
  ...
  for (;;) {
    const updates = await tg('getUpdates', { timeout: 30, offset, ... })
    for (const update of updates) {
      offset = update.update_id + 1
```

**Проблема:** При перезапуске бота (crash, deploy, Coolify restart) `offset` начинается с 0. Telegram хранит очередь обновлений до 24 часов. Все необработанные за это время обновления будут доставлены повторно.

**Риск:** Один и тот же запрос `/add_client` или `lead:create` создаст двух клиентов и две сделки. Follow-up уведомления отправятся дважды.

**Фикс A (минимальный):** при старте сделать один вызов `getUpdates({timeout:0, limit:1})` и установить `offset = updates.at(-1).update_id + 1` чтобы дропнуть очередь.  
**Фикс B (надёжный):** сохранять offset в файл (`/tmp/tg_offset`) и восстанавливать при запуске.

---

### F-02 — lead:create phone re-entry не срабатывает (P1)

**Файл:** `telegram-bot/src/bot.js`, строка 658  
**Код:**
```js
} catch (err) {
  console.error('[telegram-bot] lead:create failed:', err)
  if (err.message.includes('PHONE_INVALID') || err.message.toLowerCase().includes('phone')) {
    // ← re-entry prompt
  } else {
    // ← user gets generic error
  }
}
```

**Проблема:** Backend `messageForError('PHONE_INVALID')` → `'Телефон должен быть в формате +7 (999) 000-00-00'`. Это строка попадает в `crm()` как `data.error` → `new Error('Телефон должен быть...')`. Проверка `PHONE_INVALID` и `phone` (lowercase) не совпадают.

**Эффект:** Пользователь, введший телефон с неверным форматом в `/lead` flow, видит generic error и попадает в главное меню вместо повторного prompt.

**Фикс (одна строка):**
```js
if (
  err.message.includes('PHONE_INVALID') ||
  err.message.toLowerCase().includes('phone') ||
  err.message.includes('Телефон должен быть') ||
  err.message.toLowerCase().includes('телефон')
) {
```

---

### F-03 — noop:* callbacks не обрабатываются (P1)

**Файл:** `telegram-bot/src/bot.js`, строки 993-995 (создание) / 582-793 (handleCallback — обработчика нет)

**Код (создание кнопок):**
```js
keyboard([
  [{ text: '💬 Написать в TG', callback_data: `noop:${item.dealId}:tg` },
   { text: '📞 Позвонить',     callback_data: `noop:${item.dealId}:call` }],
  [{ text: '😴 Не беспокоить', callback_data: `noop:${item.dealId}:sleep` }],
])
```

**Проблема:** В `handleCallback` нет блока `if (type === 'noop')`. Все три кнопки проваливаются до финального `answerCallbackQuery({text: 'Неизвестное действие'})`. Follow-up уведомления появляются автоматически каждые 5 минут для stale сделок — это реальный путь для первых пользователей.

**Фикс:**
```js
if (type === 'noop') {
  await tg('answerCallbackQuery', { callback_query_id: callback.id, text: '' })
  return
}
```
Или добавить конкретные ответы: «📞 Позвоните вручную» / «😴 Напомним через неделю».

---

### F-04 — Незарегистрированный пользователь: misleading AI error (P1)

**Файл:** `telegram-bot/src/bot.js:474` / `backend/src/controllers/telegram.controller.ts:223-234`

**Цепочка:**
1. Незарегистрированный пользователь отправляет свободный текст
2. `handleFreeTextLead` → `crm('/telegram/bot/parse-lead', ...)`
3. `botParseLead` controller: любая ошибка (включая `TELEGRAM_NOT_LINKED`) → `res.status(200).json({ aiSkipped: true, error: messageForError(err) })`
4. `crm()` видит HTTP 200 → не бросает исключение
5. `handleFreeTextLead`: `result.aiSkipped === true` → показывает «⚠️ Лимит AI-парсинга исчерпан. Текст сохранен в CRM. Создайте лида через /lead.»

**Риск:** Незарегистрированный пользователь видит неверное сообщение. Непонятно, что нужно сделать.

**Фикс:** В `botParseLead`: при `TELEGRAM_NOT_LINKED` вернуть `{ aiSkipped: true, reason: 'not_linked' }`. В bot.js: проверить `result.reason === 'not_linked'` и показать правильное сообщение.

---

### F-05 — Webhook endpoint остаётся активным (P1)

**Файл:** `backend/src/routes/telegram.routes.ts:27`  
**Код:** `router.post('/webhook', telegramController.botWebhook)`

**Проблема:** Endpoint активен в production. Согласно ADR-009, команды перенесены в polling и webhook-обработка deprecated. Если кто-то (по ошибке или намеренно) вызовет `setWebhook` с URL производственного backend, Telegram переключится на webhook, polling перестанет получать обновления, и весь бот замолчит без явного error сигнала.

**Риск:** Операционный. Endpoint сам по себе безопасен (hasBotAccess), но его присутствие — незакрытый вектор отказа.

**Фикс:** Задокументировать в AGENTS.md и CLAUDE.md, что webhook должен быть `""` на staging/prod. Опционально добавить `getWebhookInfo` проверку при старте бота. Для максимальной защиты — вызывать `deleteWebhook` при старте `poll()`.

---

### F-06 — Мёртвый код (P2)

```js
// bot.js:198 — НИКОГДА не вызывается
function normalizeEmpty(value) {
  return value.toLowerCase() === 'нет' ? '' : value
}

// bot.js:317 — НИКОГДА не используется
const COMMAND_MENU = [
  '/add_client Имя +79001234567 — добавить клиента',
  ...
].join('\n')
```

Удалить оба.

---

### F-07 — Automation лог теряет stack trace (P2)

```js
// bot.js:1000
} catch (err) {
  console.error('Automation polling error:', err.message)  // ← только message
}
```

Все остальные catch блоки: `console.error('[telegram-bot] X failed:', err)` — полный объект. Несоответствие.

**Фикс:** `console.error('[telegram-bot] automation failed:', err)`

---

### F-08 — leadPhoneStates перехватывает slash-команды (P2)

Когда бот ждёт телефон (`leadPhoneStates.has(chatId)`), пользователь может отправить `/lead` или `/rent`. Эти тексты не являются `normalizeSkip` null-значениями, поэтому обрабатываются как ввод телефона. Только `/cancel` безопасен (проверяется раньше).

**Фикс:** В блоке `leadPhoneStates` добавить проверку:
```js
if (text.startsWith('/') && text !== '/cancel') {
  await send(chatId, 'Введите номер телефона или нажмите /cancel для отмены.')
  return
}
```

---

### F-09 — Стальной OPENAI_API_KEY в .env.example (P2)

```
# telegram-bot/.env.example
OPENAI_API_KEY=sk-...
```

Бот не использует OpenAI напрямую. AI-парсинг идёт через backend (`claude.service.ts` → Anthropic). Ключ не нужен и не используется.

**Фикс:** Заменить на:
```
# CRM_APP_URL=https://your-domain.com
```

---

### F-10 — CRM_APP_URL отсутствует в .env.example (P2)

`buildAppLink` использует `CRM_APP_URL` для deep link кнопок. Переменная не документирована в `.env.example`. При пропуске кнопки «🌐 Открыть в Comisio» тихо не появляются — `buildAppLink` возвращает null, rows не добавляется. Никакого error. Трудно диагностировать.

**Фикс:** добавить в `.env.example`:
```
# Опционально: URL вашего CRM приложения. Используется для deep link кнопок.
# CRM_APP_URL=https://your-domain.com
```

---

### F-11 — Callback handlers без try-catch (P2)

Следующие handlers в `handleCallback` делают `crm()` вызовы без try-catch:

| Handler | Строка | callback_data |
|---|---|---|
| rentlist detail | 677 | `rentlist:*` |
| showing date prompt | 705 | `showing:*` |
| post:reschedule | 718 | `post:*:reschedule` |
| post:rejected | 725 | `post:*:rejected` |
| post:thinking/contract | 732 | `post:*:thinking/contract` |
| ai:save | 757 | `ai:*:save` |

Ошибки падают в outer poll catch (`getUserFriendlyError(err, 'update')`). Технически безопасно — пользователь не увидит raw error. Но лог будет без контекста, и token-scope ошибки не различаются.

---

### F-12 — Bottom keyboard во время lead flow (P2)

Если пользователь нажимает `🏘 Сделки` или `📊 Статистика` когда `leadStates.has(chatId)`, текст кнопки обрабатывается как ответ на текущий вопрос шага. `/cancel` работает корректно (проверяется первым). Это ожидаемое поведение для state-машины, но неочевидно для пользователя.

---

## Must-Fix Before Production

| ID | Action | Статус |
|---|---|---|
| **F-01** | Сохранять polling offset или дропать старую очередь при старте | ✅ done 2026-05-25 |
| **F-02** | Добавить русские паттерны в lead:create phone catch | ✅ done 2026-05-25 |
| **F-03** | Добавить `noop:*` handler (silent answerCallbackQuery) | ✅ done 2026-05-25 |
| **F-04** | Различать `not_linked` и `limit_exceeded` в parse-lead response | ✅ done 2026-05-25 (bot-side gate, без изменения backend) |
| **F-05** | Вызывать `deleteWebhook` при старте `poll()` | ✅ done 2026-05-25 |

---

## Should-Fix Before First Users (но не P0)

| ID | Action |
|---|---|
| **F-06** | Удалить `normalizeEmpty` и `COMMAND_MENU` |
| **F-07** | Исправить лог automation: `err.message` → `err` |
| **F-08** | Перехватывать slash-команды в `leadPhoneStates` |
| **F-09** | Убрать `OPENAI_API_KEY` из `.env.example` |
| **F-10** | Добавить `CRM_APP_URL` в `.env.example` |

---

## Nice-to-Have Later

| ID | Action |
|---|---|
| **F-11** | Обернуть 6 callback handlers в try-catch для точных логов |
| **F-12** | UX-улучшение: сообщение «вы в активном flow» при нажатии keyboard |

---

## Suggested Next Tasks

**P1 hardening завершён. Остатки:**

### Task 1 — TG-UX-6: Final manual E2E on staging (следующий приоритет)
Пройти все сценарии вручную через staging-бот (@ComisioBot dev). Зафиксировать результаты в `ai-workspace/audits/telegram-mvp-final-e2e.md`.

### Task 2 — P2 cleanup in bot.js (F-06..F-08)
**Scope:** только `telegram-bot/src/bot.js`  
**Содержание:**
- F-06: Удалить `normalizeEmpty()` и `COMMAND_MENU` (мёртвый код)
- F-07: Исправить automation лог: `err.message` → `err` (полный объект)
- F-08: Slash guard в `leadPhoneStates` — `/lead` во время phone re-entry

### Task 3 — Config: F-09/F-10 (.env.example)
**Scope:** `telegram-bot/.env.example`  
**Содержание:**
- F-09: Убрать `OPENAI_API_KEY` (бот не использует)
- F-10: Добавить `CRM_APP_URL` с комментарием

---

## Architecture Observations (no action required)

| Observation | Status |
|---|---|
| `handleBotWebhook` deprecated per ADR-009, but still exported and active | Acceptable — push notifications still use `sendTelegramMessage` |
| `Deal.stage` (DB) vs `deal.pipelineStage` (service layer) — aliased at `deals.service.ts:72` | Consistent — raw Prisma uses `stage`, service layer remaps to `pipelineStage` |
| `listPendingPostShowingPrompts` uses `s.deal.stage` (raw Prisma) correctly | ✅ No bug |
| `listPendingFollowUps` uses `where: { stage: 'thinking' }` (DB column) | ✅ No bug |
| `sendTelegramMessage` in service has `try/catch {}` swallowing errors | Intentional — notifications must not break calling flow |
| Automation runs every 5 min via `setInterval` — not persisted across restarts | Acceptable for MVP; idempotency maintained by `reminderSent`/`postShowingPromptSent` flags |

---

## Files Inspected

| File | Purpose |
|---|---|
| `telegram-bot/src/bot.js` | Full inspection (1037 lines) |
| `telegram-bot/Dockerfile` | Deployment configuration |
| `telegram-bot/.dockerignore` | Secret exclusion |
| `telegram-bot/.env.example` | Environment variable documentation |
| `backend/src/routes/telegram.routes.ts` | Route registration and auth scope |
| `backend/src/controllers/telegram.controller.ts` | All bot endpoint handlers |
| `backend/src/services/telegram.service.ts` | Business logic, ownership isolation |
| `backend/prisma/schema.prisma` | Deal.stage field verification |
| `backend/src/services/deals.service.ts` | stage ↔ pipelineStage aliasing |
| `ai-workspace/audits/telegram-mvp-final-e2e.md` | Previous audit cross-reference |
| `ai-workspace/tasks-drafts/next-execution-plan.md` | Task context |
