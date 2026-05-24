# Разбор реальных ошибок агентов — RieltCRM / Comisio

**Создан:** 2026-05-21  
**Аудитория:** product owner и AI-агенты (Claude Code, GPT)  
**Назначение:** учиться на реальных ошибках, не повторять их

---

## Как пользоваться этим файлом

Читай **перед задачей** если она касается:
- установки или обновления зависимостей
- порядка middleware в `app.ts`
- сборки и деплоя
- широких рефакторингов
- git-операций
- Avito, Telegram, data layer

Читай **после того как что-то пошло не так** — найди похожий кейс и используй Fix prompt.

Каждый кейс структурирован одинаково: что случилось → почему → как обнаружить → 
как предотвратить → промпт до задачи → промпт для исправления.

---

---

## Кейс 1: node-cron добавлен, package-lock.json не обновлён

### Что случилось

`npm install node-cron @types/node-cron` выполнился в `backend/` директории.
Команда обновила:
- `backend/package.json` ← добавила зависимость
- корневой `package-lock.json` ← обновила resolved entries

В коммит попал только `backend/package.json`. Корневой `package-lock.json` остался
в рабочей директории не закоммиченным.

Docker build (Stage 1) запускает `npm ci --ignore-scripts` используя
**корневой** `package-lock.json` из репозитория. `npm ci` обнаружил расхождение между
`backend/package.json` (есть `node-cron`) и `package-lock.json` (нет `node-cron`) — 
упал с exit code 1.

Сообщение в логах Coolify:
```
npm ci did not complete successfully: exit code 1
```

### Почему это произошло

`npm ci` — строгий режим. Он требует что `package-lock.json` точно соответствует
всем `package.json` во всех workspaces. Малейшее расхождение = отказ.

Разработчик закоммитил `backend/package.json` с новой зависимостью, но забыл что
npm workspace при установке обновляет **корневой** `package-lock.json`, а не
`backend/package-lock.json`.

### Как обнаружить

```bash
# До коммита — проверь есть ли несинхронизированный lockfile
git status --short

# Типичный симптом:
#  M backend/package.json   ← добавлена зависимость
#  M package-lock.json      ← ВОТ ОН, должен быть в коммите
```

Если видишь `M package-lock.json` в рабочей директории (не staged) — это и есть проблема.

### Как предотвратить

**Правило:** изменение любого `package.json` в workspace = корневой `package-lock.json`
тоже должен попасть в тот же коммит.

```bash
# После npm install всегда добавляй оба файла
git add backend/package.json
git add package-lock.json         ← не забыть!
git commit -m "feat: add node-cron scheduler dependency"
```

### Safe prompt перед добавлением зависимости

```
Прочитай AGENTS.md.

Мне нужна зависимость [название] в backend/.

Перед установкой:
1. Проверь нет ли уже похожего пакета в backend/package.json.
2. Если нужно устанавливать — используй: cd backend && npm install [пакет].
3. После установки запусти git status и покажи все изменённые файлы.
4. Не делай git add и git commit — я сделаю сам.
5. Проверь что package-lock.json в корне тоже изменился.
```

### Fix prompt если уже случилось

```
Docker build упал с "npm ci exit code 1".

Запусти git status --short и покажи какие файлы не закоммичены.

Скорее всего package-lock.json не попал в последний коммит.

Если это так:
1. Покажи git diff package-lock.json (только первые 30 строк).
2. Предложи команды для добавления package-lock.json в коммит.
3. Не делай ничего — только покажи план.
```

### Связанные файлы

- `package-lock.json` (корневой)
- `backend/package.json`
- `Dockerfile` Stage 1

### Связанные ADR / правила

- ADR-008: security gate перед main включает `npm ci` проверку

---

---

## Кейс 2: cookieParser зарегистрирован после Telegram routes

### Что случилось

При рефакторинге порядка middleware в `backend/src/app.ts` `cookieParser()` был
зарегистрирован на строке 117, а `/api/telegram` routes — на строке 66.

Express обрабатывает middleware строго сверху вниз. Когда приходил запрос на
`GET /api/telegram/connection`:

1. `express.json()` ✓ — зарегистрирован раньше
2. `/api/telegram` routes — запускается, попадает в `authMiddleware`
3. `authMiddleware` пытается читать `req.cookies.token`
4. Но `req.cookies` = `undefined` — `cookieParser()` ещё не запустился
5. `token = undefined`, `if (!token) res.status(401)` — возвращает 401

Итог: **все аутентифицированные Telegram-endpoints возвращали 401** независимо от
того, был ли пользователь залогинен.

Симптом в браузере: страница Integrations редиректила на `/auth/login` при каждом
открытии — axios interceptor видел 401 и вызывал `logout()`.

### Почему это произошло

Telegram routes были перемещены **перед** rate limiter (для webhook).
При этом `cookieParser` и `cors` остались на старом месте — после rate limiter.
Агент не заметил что `cookieParser` теперь стоит позже чем нужные ему routes.

Это классическая ловушка Express: middleware применяются только к тем запросам
которые проходят через них **к моменту регистрации handler'а**.

### Как обнаружить

```bash
# Проверь порядок в app.ts
grep -n "app\.use\|app\.set" backend/src/app.ts

# Правильный порядок:
# 1. trust proxy
# 2. helmet
# 3. cors()          ← ДО всех routes
# 4. cookieParser()  ← ДО всех routes
# 5. express.json()  ← ДО всех routes
# 6. /api/telegram   ← можно до rate limiter (для webhook)
# 7. rateLimit
# 8. остальные routes
```

Если видишь что `cookieParser` стоит НИЖЕ любого route — это баг.

### Как предотвратить

Перед любым изменением порядка middleware — прочитай текущий порядок целиком.

**Правило:** `cors`, `cookieParser`, `express.json` должны быть зарегистрированы
ДО любого route handler который их использует.

### Safe prompt для изменений в app.ts

```
Прочитай AGENTS.md.
Прочитай ai-workspace/agent-training/current-architecture-snapshot.md раздел
"Порядок middleware в app.ts".

Задача: [что нужно изменить в app.ts]

Перед изменениями:
1. Покажи текущий порядок: grep -n "app\.use\|app\.set" backend/src/app.ts
2. Объясни как изменение влияет на порядок.
3. Убедись что cors, cookieParser, express.json остаются ДО всех routes.
4. Жди моего подтверждения.
```

### Fix prompt если уже случилось

```
/api/telegram/* endpoints возвращают 401 несмотря на валидный JWT.

Проверь порядок middleware в backend/src/app.ts:
1. Покажи: grep -n "app\.use\|app\.set" backend/src/app.ts
2. Найди где зарегистрированы cookieParser() и cors() относительно /api/telegram.
3. Если cookieParser стоит ПОСЛЕ /api/telegram — это причина.
4. Предложи исправление: переместить cookieParser и cors выше /api/telegram.
5. Жди подтверждения перед изменением.
```

### Связанные файлы

- `backend/src/app.ts`
- `backend/src/middleware/auth.middleware.ts`

### Связанные ADR / правила

- ADR-007: Coolify deployment → trust proxy + cookies
- `ai-workspace/agent-training/current-architecture-snapshot.md` раздел 3

---

---

## Кейс 3: tsc --noEmit прошёл, tsc -b / Docker build упал

### Что случилось

После изменения `SettingsPage.tsx` локальный TypeScript check:

```bash
cd frontend && npx tsc --noEmit
# Вышел без ошибок
```

Но Docker build (Stage 2 и реальная сборка фронтенда):

```bash
npm run build --workspace frontend
# > tsc -b && vite build
# src/features/settings/SettingsPage.tsx(224,160): error TS2554:
#   Expected 1 arguments, but got 2.
# exit code 2
```

В результате Docker image не собрался, Coolify не задеплоил.

### Почему это произошло

`npx tsc --noEmit` без дополнительных флагов использует `tsconfig.json` но может
не учитывать `project references` и `composite` настройки.

`tsc -b` (build mode) — то что реально вызывает `npm run build`:
- читает `tsconfig.json` с поддержкой `references`
- использует `tsconfig.app.json` для frontend
- применяет более строгие проверки
- может поймать ошибки которые `--noEmit` пропустил

В данном случае `setAuth({...}, token)` вызывался с 2 аргументами, но функция
принимала только 1. `--noEmit` с loose config не поймал, `tsc -b` поймал.

### Как обнаружить

Всегда используй `npm run build` — не `tsc --noEmit` — как финальную проверку.

```bash
# ❌ Не достаточно для финальной проверки
cd frontend && npx tsc --noEmit

# ✅ Эквивалентно тому что делает Docker
npm run build --workspace frontend   # tsc -b && vite build
npm run build --workspace backend    # tsc → dist/
```

### Как предотвратить

**Правило:** перед любым коммитом который трогает TypeScript файлы — запускать
`npm run build`, не `tsc --noEmit`.

Добавь это в свой чек-лист:

```bash
npm run build --workspace backend   # после backend изменений
npm run build --workspace frontend  # после frontend изменений
```

### Safe prompt перед задачей с TypeScript

```
После завершения изменений запусти:
- npm run build --workspace backend  (если трогал backend)
- npm run build --workspace frontend (если трогал frontend)

НЕ используй только tsc --noEmit — это не эквивалентно production сборке.
Если build упал — покажи полный вывод ошибки.
```

### Fix prompt если уже случилось

```
Docker build упал с TypeScript ошибкой:

[вставь полный вывод ошибки]

Найди причину:
1. В каком файле и строке ошибка?
2. Что конкретно неправильно?
3. Связана ли с последними изменениями?

Предложи минимальное исправление — только строки которые вызывают ошибку.
Не рефактори соседний код.
Жди подтверждения перед изменением.
```

### Связанные файлы

- `frontend/tsconfig.json`, `frontend/tsconfig.app.json`
- `backend/tsconfig.json`
- `Dockerfile` Stage 2

### Связанные ADR / правила

- ADR-008: security gate — `npm run build` перед main

---

---

## Кейс 4: Размытый промпт вызвал изменения в лишних файлах

### Что случилось

Промпт: *«Улучши сервис клиентов, сделай код надёжнее»*

Агент интерпретировал «улучши» как разрешение на:
- рефакторинг `clients.service.ts` (нужно)
- обновление `clients.controller.ts` (может быть нужно)
- изменение `prisma/schema.prisma` (НЕ нужно — «для надёжности»)
- обновление `frontend/src/types/client.ts` (НЕ нужно в этой задаче)
- добавление `@types/...` в `package.json` (НЕ нужно)

В итоге `git diff --stat` показал 8 изменённых файлов вместо 1-2.

Некоторые изменения были полезны, некоторые создавали новые риски, некоторые
затрагивали защищённые файлы (schema, package.json).

### Почему это произошло

Агент не знает что важно именно тебе. Без чёткой границы `Allowed`/`Forbidden`
он оптимизирует по своему усмотрению — и это может быть разумно с его точки зрения,
но опасно для production.

«Надёжнее» = неизмеримо. «Улучши» = нет конкретики. Агент угадывает.

### Как обнаружить

```bash
git diff --stat HEAD

# Тревожный сигнал: изменений больше чем файлов в Allowed секции задачи
# Тревожный сигнал: в списке есть prisma/schema.prisma, package.json, .env
```

### Примеры плохих и хороших промптов

| ❌ Плохой | ✅ Хороший |
|---|---|
| «Улучши clients.service.ts» | «Добавь userId в where-clause в функции updateClient» |
| «Сделай код надёжнее» | «Оберни prisma.client.delete в try/catch и верни NOT_FOUND» |
| «Почини всё что нашёл» | «Исправь только строки 218 и 238 из аудит-отчёта» |
| «Рефактори сервис» | «Вынеси строки 45–67 в отдельную функцию mapClientRow» |
| «Обнови зависимости» | НЕ ДАВАТЬ без явного task-файла |

### Как предотвратить

Каждый промпт должен содержать явный список `Allowed` и `Forbidden`.

```
Разрешено менять:
- backend/src/services/clients.service.ts

Запрещено трогать:
- backend/prisma/schema.prisma
- package.json
- frontend/
- любые другие файлы
```

### Safe prompt перед широкой задачей

```
Прочитай AGENTS.md.
Прочитай tasks/[XXX-название].md.

Изменяй ТОЛЬКО файлы из секции Allowed в task-файле.
Перед изменениями перечисли что планируешь менять.
Если видишь потенциальные улучшения вне скоупа — упомяни, но НЕ реализуй.
Жди моего подтверждения.
```

### Fix prompt если уже случилось

```
СТОП. Агент изменил файлы вне скоупа задачи.

Запусти git diff --stat HEAD и покажи список всех изменённых файлов.

Для каждого файла вне скоупа задачи [название] скажи:
1. Что изменилось?
2. Можно ли безопасно откатить: git checkout HEAD -- [файл]?
3. Есть ли зависимость между нужными и ненужными изменениями?

Не откатывай ничего без моего решения.
```

### Связанные файлы

- Любой файл проекта потенциально

### Связанные ADR / правила

- AGENTS.md раздел «Protected areas»
- `ai-workspace/agent-operating-manual.md` правило 17: «никогда улучши всё»
- `ai-workspace/tasks-drafts/task-template.md` секция Scope

---

---

## Кейс 5: git add . случайно добавил ненужные файлы

### Что случилось

После нескольких сессий с агентами в рабочей директории накопились:
- `AUDIT_REPORT.md` (временный отчёт)
- `backend/.env` (credentials!)
- `backend/dev.db` (локальная SQLite БД)
- `ai-workspace/chats/session-log.md` (лог чата)

Команда `git add .` добавила бы **всё это** в следующий коммит.

Реальные последствия если бы произошло:
- `.env` с JWT_SECRET и Avito токенами попал бы в публичный репозиторий
- `dev.db` с тестовыми данными попал бы в историю git навсегда

### Почему это происходит

`git add .` добавляет всё что не исключено `.gitignore`. Если `.gitignore` неполный
или файл создан агентом в нестандартном месте — он попадёт в staging.

`.env` файлы обычно в `.gitignore`, но если агент создал `.env.local` или
`backend/.env.new` — этого файла может не быть в `.gitignore`.

### Как обнаружить

```bash
# ВСЕГДА проверяй перед git add
git status --short

# Символы:
# ?? = untracked file (не отслеживается, не в .gitignore)
# M  = modified tracked file
# D  = deleted tracked file
```

Все `??` файлы — кандидаты на случайное добавление.

### Как предотвратить

```bash
# ❌ НИКОГДА не делать вслепую
git add .
git add -A

# ✅ Всегда явно
git add backend/src/services/clients.service.ts
git add backend/src/controllers/clients.controller.ts

# ✅ Проверить staged изменения перед коммитом
git diff --cached
```

**Правило:** если не можешь назвать каждый файл который добавляешь — остановись
и разберись с `git status` сначала.

### Safe prompt для git операций

```
Запусти git status --short и покажи результат.

Для каждого ?? (untracked) файла объясни:
1. Откуда он появился?
2. Нужен ли он в репозитории?
3. Нужно ли его добавить в .gitignore?

Не делай git add пока мы не разберёмся со списком.
```

### Fix prompt если файл уже попал в staged

```
Запусти git diff --cached и покажи что попало в staging.

Если в staging оказались файлы которых там не должно быть:
1. Перечисли их.
2. Покажи команду git restore --staged [файл] для каждого.
3. Не выполняй — только покажи.

Если .env или secrets попали — немедленно скажи об этом.
```

### Связанные файлы

- `.gitignore` (корень и в backend/)
- `backend/.env`

### Связанные ADR / правила

- `ai-workspace/agent-operating-manual.md` правило 16: «никогда git add . вслепую»
- ADR-008: security gate

---

---

## Кейс 6: Avito getAccount вернул 500 — axios редиректил на /auth/login

### Что случилось

Пользователь открыл страницу Integrations. При загрузке страница делала два запроса:
- `GET /api/telegram/connection` 
- `GET /api/avito/account`

`/api/avito/account` упал с HTTP 500 потому что `avito.service.ts` вызвал
`supabase()` который бросил `SUPABASE_NOT_CONFIGURED` — Supabase не был настроен
в данном окружении.

Глобальный 401-interceptor в `frontend/src/api/axios.ts` НЕ был причиной.
Но: старый код возвращал `res.status(500)`, что триггерило toast и обрывал цепочку.
В другом варианте ошибки: если авторизация давала 401 — interceptor вызывал
`logout()` + `window.location.href = '/auth/login'`.

Пользователь видел редирект на login и думал что сессия слетела.

### Почему это произошло

Два разных механизма смешались:
1. **Ошибка интеграции** (Supabase не настроен) → HTTP 500 → toast «ошибка сервера»
2. **Истёкшая сессия** → HTTP 401 → logout + redirect на login

Визуально оба выглядели как «меня выкинуло из системы».

Дополнительная проблема: `STATUS_CHECK_URLS` в axios.ts не включали `/avito/account`
изначально, поэтому 401 от любого запроса к avito редиректил пользователя.

### Как обнаружить

```bash
# Открой DevTools → Network при загрузке страницы Integrations
# Найди запрос к /api/avito/account
# Смотри статус ответа: 401 vs 500

# На сервере:
# 401 = проблема аутентификации
# 500 = проблема в сервисе/интеграции
```

### Как предотвратить

**Правило 1:** status-check endpoints (опрос статуса подключения) должны возвращать
graceful ответ при любой ошибке:
```typescript
// ✅ Правильно: возвращаем { connected: false } при любой ошибке сервиса
} catch {
  res.json({ connected: false, ... })   // не 500!
}
```

**Правило 2:** `STATUS_CHECK_URLS` в axios interceptor должен включать все endpoints
которые могут вернуть 401 в фоновом режиме:
```typescript
const STATUS_CHECK_URLS = ['/telegram/connection', '/avito/account']
```

### Safe prompt для изменения integration error handling

```
Прочитай AGENTS.md.

Задача: изменить обработку ошибок в [название endpoint].

Правила:
1. Status-check endpoints (опрос состояния) должны возвращать graceful ответ
   (200 с { connected: false }) вместо 500 при ошибке сервиса.
2. Не трогать axios interceptor в frontend/src/api/axios.ts
   если задача только про бэкенд.
3. Если нужно изменить interceptor — покажи план отдельно.
```

### Fix prompt если уже случилось

```
Страница [название] редиректит на /auth/login при открытии.

Диагностика:
1. Открой DevTools → Network. Какой endpoint вернул 401?
2. Это /api/avito/account, /api/telegram/connection или другой?
3. Это реальная ошибка авторизации или ошибка интеграции (Supabase/Avito не настроен)?

Проверь:
- backend/src/controllers/[название].controller.ts — что возвращает при ошибке?
- frontend/src/api/axios.ts — есть ли этот URL в STATUS_CHECK_URLS?

Покажи диагноз. Не меняй код пока не поставим диагноз.
```

### Связанные файлы

- `frontend/src/api/axios.ts` — `STATUS_CHECK_URLS`
- `backend/src/controllers/avito.controller.ts` — `getAccount`

### Связанные ADR / правила

- ADR-001: Prisma/Supabase hybrid — Supabase может быть не настроен

---

---

## Кейс 7: Путаница в Prisma/Supabase гибридном data layer

### Что случилось

При добавлении нового поля в функцию `getClient` агент обновил только Prisma-ветку:

```typescript
// Prisma path
const client = await prisma.client.findFirst({ where: { id, userId } })
if (!client) throw new Error('NOT_FOUND')
return { ...client, daysSinceContact: ... }  // ← добавлено
```

Но Supabase-ветку не тронул:

```typescript
// Supabase path — ветка использована когда isSupabaseConfigured() = true
const { data, error } = await supabaseAdmin.from('clients').select('*').eq('id', id)...
return mapClientRow(data as ClientRow)  // ← daysSinceContact отсутствует
```

В staging (где `SUPABASE_URL` был задан) — поле всегда возвращало `undefined`.
Локально (только Prisma) — всё работало.

### Почему это произошло

Агент не видел что функция содержит две ветки выполнения. Он изменил Prisma-ветку
и посчитал задачу выполненной.

Гибридный слой — главная архитектурная ловушка проекта. Без знания ADR-001 агент
не понимает почему функция работает по-разному в разных окружениях.

### Как обнаружить

```bash
# Перед изменением любого сервиса — проверь есть ли обе ветки
grep -n "isSupabaseConfigured\|supabaseAdmin\|prisma\." backend/src/services/[файл].ts | head -20

# Если видишь и supabaseAdmin и prisma. в одном файле — ты в hybrid сервисе
```

### Как предотвратить

**Правило:** в hybrid сервисах (`clients`, `deals`, `analytics`, `settings`) любое
изменение должно применяться к **обеим** веткам.

Перед изменением сервиса — запусти аудит-промпт.

### Safe prompt перед изменением data access

```
Прочитай AGENTS.md и ai-workspace/decisions/architecture-decisions.md (ADR-001).

Задача: изменить функцию [название] в [файл].

Сначала проверь:
1. Есть ли в этой функции Prisma-ветка И Supabase-ветка?
2. Покажи обе ветки (grep: isSupabaseConfigured).
3. Изменение нужно применить к ОБЕИМ веткам.

Если функция только Prisma — скажи об этом.
Если только Supabase — уточни у меня нужно ли это (Supabase не расширяем).
```

### Fix prompt если уже случилось

```
Функция [название] работает по-разному в staging и локально.

Проверь backend/src/services/[файл].ts:
1. Есть ли в функции if (isSupabaseConfigured()) ветка?
2. Последнее изменение применялось к обеим веткам?
3. Если нет — покажи Supabase-ветку и предложи как добавить то же самое.

Жди подтверждения перед изменением.
```

### Связанные файлы

- `backend/src/services/clients.service.ts`
- `backend/src/services/deals.service.ts`
- `backend/src/services/analytics.service.ts`
- `backend/src/services/settings.service.ts`
- `backend/src/utils/supabase.ts`

### Связанные ADR / правила

- **ADR-001:** Prisma как основной runtime, Supabase как legacy/fallback

---

---

## Кейс 8: feedToken попал во фронтенд / неправильно понят

### Что случилось

`GET /api/avito/account` возвращал:

```json
{
  "connected": true,
  "profileName": "Иван Иванов",
  "avitoUserId": "123456",
  "feedToken": "abc123xyz789...",   ← это был секрет
  "hasToken": true
}
```

`feedToken` — это capability URL: `GET /api/avito/feed/abc123xyz789.xml`
возвращает все опубликованные объявления пользователя **без авторизации**.

Проблема: если пользователь сделает скриншот DevTools или произойдёт XSS —
атакующий получит постоянный публичный доступ к данным объектов пользователя.
Токен никогда не ротируется.

Агент, не читавший ADR-002, мог добавить отображение этого токена в UI «для удобства».

### Почему это произошло

`feedToken` выглядит как безобидное поле в ответе API. Без знания архитектурного
контекста (ADR-002) непонятно почему его нельзя показывать.

### Как обнаружить

```bash
# Проверь что возвращает getAccountStatus
grep -n "feedToken\|feed_token" backend/src/services/avito.service.ts
```

### Как предотвратить

**Правило (ADR-002):** `feedToken` не должен возвращаться в ответе `getAccount`.
Фронтенд должен получать только `hasFeed: boolean`.

Любое изменение в Avito feed логике требует прочтения ADR-002.

### Safe prompt перед задачей с Avito feed

```
Прочитай AGENTS.md и ai-workspace/decisions/architecture-decisions.md (ADR-002).

Задача: [что нужно изменить в Avito интеграции]

Правила:
1. feedToken не должен возвращаться в ответе getAccount к фронтенду.
2. GET /api/avito/feed/:token.xml остаётся публичным (это требование Avito autoload).
3. Если задача требует показать URL фида — предложи временную подписанную ссылку,
   а не сам токен.
4. Не меняй модель аутентификации feed endpoint.
```

### Fix prompt если уже случилось

```
feedToken попал в API ответ или отображается во фронтенде.

Проверь:
1. backend/src/services/avito.service.ts функция getAccountStatus — что возвращает?
2. Возвращается ли feedToken в ответе?
3. Если да — покажи план замены на { hasFeed: boolean }.
4. Проверь frontend/src/features/integrations/ — не отображается ли токен в UI?

ADR-002 говорит: feedToken не должен быть виден пользователю.
```

### Связанные файлы

- `backend/src/services/avito.service.ts` — `getAccountStatus`
- `backend/src/controllers/avito.controller.ts` — `getAccount`
- `frontend/src/features/integrations/IntegrationsPage.tsx`

### Связанные ADR / правила

- **ADR-002:** feedToken security model

---

## Кейс 9: Агент добавил поле в Prisma и сгенерировал деструктивную миграцию

### Что случилось

Задача: добавить поле `urgency String @default("Warm")` к модели `Client`.  
Агент изменил `schema.prisma`, запустил `prisma migrate dev`, не проверил SQL.  
Сгенерированная миграция содержала `DROP TABLE clients` + `CREATE TABLE clients` вместо `ALTER TABLE clients ADD COLUMN urgency TEXT NOT NULL DEFAULT 'Warm'`.  
Причина: Prisma иногда генерирует recreate вместо ALTER при определённых комбинациях изменений (смена типа, добавление constraint, изменение @@map).  
В staging — все данные clients потеряны. В production — не применено только потому что был ручной ревью.

### Почему опасно

- `DROP TABLE` + `CREATE TABLE` необратимо уничтожает все строки таблицы
- В production это означает потерю всех клиентов, сделок с их FK, истории
- `prisma migrate dev` применяет SQL автоматически без паузы на ревью
- Агент не видит разницы между «additive» и «destructive» миграцией если не смотрит SQL явно
- Rollback возможен только из резервной копии — если она есть

### Как обнаружить до применения

```bash
# Шаг 1: создать SQL файл БЕЗ применения
npx prisma migrate dev --create-only --name add_urgency_to_clients

# Шаг 2: прочитать сгенерированный SQL
cat backend/prisma/migrations/<timestamp>_add_urgency_to_clients/migration.sql
```

Красные флаги в SQL:
```sql
DROP TABLE "clients";          -- СТОП
CREATE TABLE "clients" (...);  -- СТОП (если таблица уже существует)
TRUNCATE "clients";            -- СТОП
DROP COLUMN urgency;           -- СТОП (если нужно только добавить)
```

Безопасный SQL выглядит так:
```sql
ALTER TABLE "clients" ADD COLUMN "urgency" TEXT NOT NULL DEFAULT 'Warm';
```

### Как предотвратить

1. **Всегда** использовать `--create-only` перед применением
2. **Всегда** читать `.sql` файл в `migrations/` перед `prisma migrate deploy`
3. Добавлять новое поле как nullable или с default value — это позволяет Prisma генерировать `ALTER TABLE ADD COLUMN`
4. Никогда не менять тип существующего поля (`String` → `Int`) и добавлять constraint в одной миграции без ревью
5. `prisma migrate reset` — **запрещено** без явного одобрения: сбрасывает всю БД
6. Если SQL содержит `DROP TABLE` на production-таблицу — **остановиться, не применять, спросить**

### Безопасный промпт для задачи с schema change

```
Задача: добавить поле urgency к модели Client в Prisma schema.

Разрешено:
- backend/prisma/schema.prisma
- backend/prisma/migrations/ (только после ревью SQL)

Запрещено:
- prisma migrate reset
- любые frontend файлы
- package.json

Порядок:
1. Измени schema.prisma: добавь поле как nullable или с default value
2. Запусти: npx prisma migrate dev --create-only --name add_urgency_to_client
3. Покажи мне содержимое сгенерированного .sql файла
4. Жди моего подтверждения что SQL безопасен
5. Только после подтверждения: npx prisma migrate dev (или migrate deploy)

Если SQL содержит DROP TABLE, DROP COLUMN или TRUNCATE — остановись и сообщи.
```

### Связанные правила

- AGENTS.md — раздел «Prisma migration safety»
- `ai-workspace/security/pre-main-security-checklist.md` — блок 4.8
- ADR-010 в `ai-workspace/decisions/architecture-decisions.md`

---

---

## Финальный чек-лист ДО того как разрешить агенту редактировать

Выполни перед отправкой любого промпта который ведёт к изменению кода:

- [ ] Промпт содержит список `Allowed` файлов?
- [ ] Промпт содержит список `Forbidden` (минимум: schema, package.json, .env)?
- [ ] Промпт содержит «Покажи план перед изменениями»?
- [ ] Промпт содержит «Жди моего подтверждения»?
- [ ] Если задача про data access — прочитал ли агент ADR-001?
- [ ] Если задача про Avito feed — прочитал ли агент ADR-002?
- [ ] Если задача про middleware — учтён ли порядок cookieParser / cors?
- [ ] Если задача добавляет зависимость — знаешь ли ты что lockfile тоже изменится?
- [ ] Если задача широкая («улучши», «рефактори») — есть ли конкретный scope?

---

## Финальный чек-лист ПОСЛЕ того как агент закончил

Выполни перед коммитом:

```bash
# 1. Что изменилось?
git status --short

# 2. Масштаб адекватен задаче?
git diff --stat HEAD

# 3. Нет ли запрещённых файлов?
# Смотришь: prisma/schema.prisma, package.json, .env, Dockerfile
```

- [ ] Изменены только файлы из `Allowed` секции?
- [ ] Нет изменений в `prisma/schema.prisma`?
- [ ] Нет изменений в `package.json` или `package-lock.json` (если не ставили зависимость)?
- [ ] Нет изменений в `.env` файлах?
- [ ] Нет случайных `??` untracked файлов?
- [ ] `npm run build --workspace backend` прошёл?
- [ ] `npm run build --workspace frontend` прошёл (если трогал frontend)?
- [ ] Если установлена новая зависимость — `package-lock.json` тоже в коммите?
- [ ] QA-ревью diff в ChatGPT проведено?

---

## Стоп-слова: фразы которые требуют осторожности

Если агент или ты сам произносишь эти слова — **остановись и уточни scope**:

| Стоп-слово / фраза | Почему опасно | Что сделать |
|---|---|---|
| `install` / `npm install` | Изменит package.json и lockfile | Убедись что это в Allowed, закоммить оба файла |
| `migrate` / `migration` | Изменит БД — необратимо в production | Проверь schema, проверь что миграция называется правильно |
| `migrate reset` | Уничтожает ВСЕ данные в БД | Запрещено без явного одобрения product owner |
| `DROP TABLE` / `DROP COLUMN` в SQL | Безвозвратная потеря данных | Показать SQL до применения, дождаться одобрения |
| `--create-only` не использовался | Миграция применена без ревью SQL | Всегда preview сначала, потом apply |
| `rename all` / `переименуй везде` | Затронет десятки файлов, легко сломать imports | Только точечные замены с явным списком файлов |
| `refactor everything` / `рефактори всё` | Нет ограничений — агент угадывает что «всё» | Выбери одну конкретную вещь |
| `update schema` / `обнови схему` | Prisma schema требует миграции | Только с ADR-согласованием и явным task-файлом |
| `change env` / `измени переменные` | Credentials и production config | Никогда через агента без твоего прямого участия |
| `improve all` / `улучши всё` | Агент сам решает что «всё» | Заменить на конкретное изменение |
| `cleanup project` / `почисти проект` | Агент удалит что считает лишним | Только с явным списком что удалять |
| `fix everything` / `почини всё что нашёл` | Агент реализует свои находки без приоритетов | Дать список из 1-2 конкретных проблем |
| `just make it work` | Агент обойдёт логику ради результата | Описать что именно должно работать |
| `update dependencies` | Обновит пакеты, может сломать совместимость | Только конкретный пакет с причиной |
