# Аудит: TG-APP-3 — Telegram Mini App Auth Design

**Дата:** 2026-05-25  
**Статус:** planning only — runtime код не изменён  
**Предыдущий шаг:** TG-APP-2 (frontend shell) ✅  
**Следующий шаг:** TG-APP-3a (backend endpoint) → TG-APP-3b (frontend /tg/auth) → TG-APP-3d (E2E)

---

## 1. Current auth map

### Backend JWT/cookie flow

```
POST /api/auth/login
  └─ authService.login()
       └─ bcrypt.compare → signToken({userId, email}) → JWT HS256, 7d
            └─ res.cookie('token', jwt, { httpOnly, secure, sameSite:'strict', maxAge:7d })
```

**authMiddleware** (applied to all `/api/*` except bot endpoints):
- reads `req.cookies.token` (httpOnly) OR `Authorization: Bearer ...`
- `verifyToken(token)` → `jwt.verify(token, JWT_SECRET, {algorithms:['HS256']})`
- sets `req.userId`, `req.userEmail`
- 401 on any failure

**Cookie options:**
```ts
const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000,   // 7 days
}
```

**Supabase path:** exists in `auth.service.ts` / `auth.middleware.ts` but only active when `USE_SUPABASE_AUTH=true && isSupabaseConfigured()`. On staging: plain JWT path.

### Frontend session

- Zustand `authStore` persists `user` object to `sessionStorage` (key `auth-storage-v2`)
- `token` field is always `null` — auth state tracked by presence of `user`, not the JWT (cookie is httpOnly, JS cannot read it)
- axios: `withCredentials: true` — cookie sent automatically on every request
- 401 interceptor: `authStore.logout()` + `window.location.href = '/auth/login'`
- `App.tsx`: calls `setInitialized(true)` immediately — trusts sessionStorage, no server round-trip on startup
- `PrivateRoute`: guards `/app/*` and `/admin` only. **`/tg/*` has no auth guard** (correct for TG-APP-2 shell)

### Rate limits

- `/api/auth/login`, `/api/auth/signup`: `authLimiter` — 5 requests / 15 min / IP
- Global: 300 requests / 15 min / IP

---

## 2. Current Telegram linking map

### Where `telegramChatId` lives

```
UserSettings {
  userId        String  @unique
  telegramChatId String?     ← Telegram chat ID stored here
}
```

### How linking works (existing flow)

```
Bot /start [token]
  └─ linkChatByToken(token, { chatId: message.chat.id })
       └─ UserSettings.upsert({ where: {userId}, update: {telegramChatId: chat.chatId} })
```

The bot stores `message.chat.id` as `chatId`. For **private chats** (user ↔ bot), Telegram guarantees:

```
chat.id === message.from.id === Telegram user ID
```

### What initData provides

Telegram Mini App `initData` (URL-encoded string) contains:

```
auth_date=1716652800
&query_id=AAHGxxxxxx
&user={"id":123456789,"first_name":"Иван","last_name":"Петров","username":"ivan","language_code":"ru"}
&hash=abc123def...
```

`user.id` in initData = **Telegram user ID** = `chat.id` from private bot conversation.

**Conclusion:** `prisma.userSettings.findFirst({ where: { telegramChatId: String(initData.user.id) } })` maps Mini App user to Comisio user with **no schema change**. ✅

### Schema change needed?

**No.** `telegramChatId` already exists and stores the correct value.

---

## 3. Telegram initData HMAC verification — correct algorithm

Reference: [Telegram Bot API — Validating data received via the Mini App](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)

### Step-by-step

```ts
function verifyTelegramInitData(rawInitData: string, botToken: string): ParsedInitData {

  // 1. Parse URL-encoded string into a Map
  const params = new URLSearchParams(rawInitData)
  
  // 2. Extract and remove hash
  const receivedHash = params.get('hash')
  if (!receivedHash) throw new Error('MISSING_HASH')
  params.delete('hash')

  // 3. Sort remaining params by key, build data_check_string
  const sorted = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
  const dataCheckString = sorted.map(([k, v]) => `${k}=${v}`).join('\n')

  // 4. Derive secret key
  //    KEY = "WebAppData" (literal string)
  //    DATA = bot_token
  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest()                          // raw bytes, not hex

  // 5. Calculate HMAC of data_check_string
  //    KEY = secretKey (bytes from step 4)
  //    DATA = dataCheckString
  const calculatedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex')

  // 6. Constant-time compare (prevents timing attacks)
  const a = Buffer.from(calculatedHash, 'hex')
  const b = Buffer.from(receivedHash, 'hex')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('INVALID_TELEGRAM_INIT_DATA')
  }

  // 7. Replay protection: auth_date must be fresh
  const authDate = parseInt(params.get('auth_date') || '0', 10)
  const ageSeconds = Math.floor(Date.now() / 1000) - authDate
  if (ageSeconds > 600) {             // 10-minute window
    throw new Error('INIT_DATA_EXPIRED')
  }

  // 8. Parse user object
  const userJson = params.get('user')
  if (!userJson) throw new Error('MISSING_USER')
  const user = JSON.parse(userJson) as { id: number; first_name?: string; username?: string }
  if (!user.id) throw new Error('MISSING_USER_ID')

  return { telegramUserId: user.id, firstName: user.first_name, username: user.username, authDate }
}
```

### Critical implementation rules

| Rule | Reason |
|---|---|
| Use `crypto.timingSafeEqual` | Prevents timing side-channel attack on hash comparison |
| Check `receivedHash.length === calculatedHash.length` before `timingSafeEqual` | `timingSafeEqual` throws if lengths differ — must guard |
| Use raw bytes as `secretKey`, not hex string | Step 4 returns `.digest()` not `.digest('hex')` — step 5 uses raw bytes as key |
| `auth_date` max age 600 seconds | Telegram's own recommendation; balances freshness vs UX |
| Never log `initData`, `hash`, or `secretKey` | Leaks would allow session hijacking |
| Never store raw `initData` | No DB column, no redis, no logs |

---

## 4. Endpoint spec

### `POST /api/auth/telegram-miniapp`

**Location in routing:** `backend/src/routes/auth.routes.ts` → `backend/src/controllers/auth.controller.ts`

**Rate limiting:** apply existing `authLimiter` (5/15min) — add to `app.ts` before the route

```
app.use('/api/auth/telegram-miniapp', authLimiter)
```

**Request:**
```json
POST /api/auth/telegram-miniapp
Content-Type: application/json

{ "initData": "auth_date=...&user=...&hash=..." }
```

**Success (200):**
```json
Set-Cookie: token=<jwt>; HttpOnly; SameSite=Strict; Secure; Max-Age=604800

{ "userId": "cuid...", "email": "user@example.com", "fullName": "Иван Петров" }
```

**Not linked (401):**
```json
{ "error": "TELEGRAM_NOT_LINKED" }
```

**Invalid initData (401):**
```json
{ "error": "INVALID_TELEGRAM_INIT_DATA" }
```

**Expired auth_date (401):**
```json
{ "error": "INIT_DATA_EXPIRED" }
```

### Controller logic (pseudocode)

```ts
export async function telegramMiniAppAuth(req: Request, res: Response) {
  const { initData } = req.body ?? {}
  if (!initData || typeof initData !== 'string') {
    res.status(400).json({ error: 'initData is required' })
    return
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN
  if (!botToken) {
    res.status(500).json({ error: 'Bot token not configured' })
    return
  }

  let parsed: ParsedInitData
  try {
    parsed = verifyTelegramInitData(initData, botToken)
  } catch (err) {
    // NEVER log err.message (may contain hash fragments)
    const code = err instanceof Error ? err.message : 'INVALID_TELEGRAM_INIT_DATA'
    res.status(401).json({ error: code })
    return
  }

  // Map Telegram user ID → Comisio user
  const settings = await prisma.userSettings.findFirst({
    where: { telegramChatId: String(parsed.telegramUserId) },
    include: { user: { select: { id: true, email: true, fullName: true } } },
  })

  if (!settings?.user) {
    res.status(401).json({ error: 'TELEGRAM_NOT_LINKED' })
    return
  }

  const { user } = settings
  const token = signToken({ userId: user.id, email: user.email })

  // Reuse existing COOKIE_OPTS
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })

  res.json({ userId: user.id, email: user.email, fullName: user.fullName })
}
```

### Files to create/change (backend)

| File | Action |
|---|---|
| `backend/src/utils/telegramInitData.ts` | **Create** — `verifyTelegramInitData()` pure function |
| `backend/src/controllers/auth.controller.ts` | **Add** `telegramMiniAppAuth` export |
| `backend/src/routes/auth.routes.ts` | **Add** `router.post('/telegram-miniapp', telegramMiniAppAuth)` |
| `backend/src/app.ts` | **Add** `app.use('/api/auth/telegram-miniapp', authLimiter)` before existing routes |

---

## 5. Frontend integration spec (TG-APP-3b)

### TgAuthPage.tsx — full flow

```tsx
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready(): void
        expand(): void
        initData: string
        close(): void
      }
    }
  }
}

type AuthState = 'loading' | 'not_in_telegram' | 'not_linked' | 'error'

export default function TgAuthPage() {
  const [state, setState] = useState<AuthState>('loading')
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)

  useEffect(() => {
    const tg = window.Telegram?.WebApp
    if (!tg || !tg.initData) {
      setState('not_in_telegram')
      return
    }

    tg.ready()
    tg.expand()

    fetch('/api/auth/telegram-miniapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ initData: tg.initData }),
    })
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) {
          if (data.error === 'TELEGRAM_NOT_LINKED') {
            navigate('/tg/not-linked', { replace: true })
          } else {
            setState('error')
          }
          return
        }
        setAuth({ id: data.userId, fullName: data.fullName, email: data.email })
        navigate('/tg/dashboard', { replace: true })
      })
      .catch(() => setState('error'))
  }, [navigate, setAuth])

  // render loading / not_in_telegram / error states...
}
```

**Key points:**
- Use native `fetch` with `credentials: 'include'` — sets cookie from response
- Do NOT use the axios instance (it fires the 401→login redirect interceptor)
- `window.Telegram?.WebApp?.initData` — must check both truthy
- On `TELEGRAM_NOT_LINKED` → `/tg/not-linked`
- On auth success → `authStore.setAuth(user)` → `/tg/dashboard`
- On no Telegram context → show fallback link

### 401 interceptor concern in Mini App context

**Problem:** The axios interceptor redirects ALL 401s to `/auth/login`. In `/tg/*` pages making authenticated API calls, a session expiry would redirect the user to the login page inside Telegram, which is a bad UX.

**For TG-APP-3b:** Acceptable for MVP — the `/tg/auth` fetch uses native `fetch`, not axios. Subsequent API calls from `/tg/dashboard` (after login) use the regular cookie and work normally. 401 on expiry is an edge case.

**Future fix (TG-APP-4):** Add `/tg/` path detection to the 401 interceptor: redirect to `/tg/auth` instead of `/auth/login` when `window.location.pathname.startsWith('/tg/')`.

### authStore concern

`authStore` persists to `sessionStorage` — cleared when the tab closes. In Telegram Mini App, the WebView is typically alive per app session. Re-opens go through `/tg/auth` again (via `web_app` button or deep link), which re-authenticates. Acceptable for MVP.

---

## 6. Security checklist

| Rule | Implementation |
|---|---|
| ✅ Never trust frontend data | All initData verified on backend with HMAC |
| ✅ Never log initData / hash | Use generic error codes only in logs |
| ✅ Never store raw initData | Only store the resulting JWT cookie (same as regular login) |
| ✅ Constant-time hash compare | `crypto.timingSafeEqual` |
| ✅ Replay protection | `auth_date` max age 600 seconds |
| ✅ No new schema columns | `telegramChatId` already exists on `UserSettings` |
| ✅ Bot token per env | `TELEGRAM_BOT_TOKEN` already separate for staging/prod |
| ✅ Same JWT/cookie as regular auth | No new session type — identical security model |
| ✅ Rate limiting | Apply `authLimiter` (5/15min) to the new endpoint |
| ⚠️ `sameSite: 'strict'` in WebView | Cookie is set by a same-origin response — should work. Test on iOS Telegram. |
| ⚠️ Telegram user ID = chat ID assumption | True for private bot chats only. Document as invariant. |
| ⚠️ `initData` empty string outside Telegram | Frontend must guard: `if (!tg?.initData) → not_in_telegram` |

---

## 7. Schema change needed

**No.** `UserSettings.telegramChatId` already stores the correct value (Telegram user ID = private chat ID). No new fields, no new tables, no migrations.

---

## 8. Implementation tasks

### TG-APP-3a — Backend endpoint

**Scope:** `backend/` only  
**Files:**
- Create `backend/src/utils/telegramInitData.ts` — pure `verifyTelegramInitData()` function
- Add `telegramMiniAppAuth` to `backend/src/controllers/auth.controller.ts`
- Add route to `backend/src/routes/auth.routes.ts`
- Add rate limit to `backend/src/app.ts`

**Forbidden:** don't change `authMiddleware`, don't change Prisma schema, don't change frontend or bot

**Промпт:**
```
Прочитай AGENTS.md.
Прочитай ai-workspace/audits/telegram-miniapp-auth-audit.md полностью.
Backend-задача. Изменить только backend/.
Создать: backend/src/utils/telegramInitData.ts
  - Функция verifyTelegramInitData(rawInitData: string, botToken: string): { telegramUserId: number, firstName?: string, username?: string, authDate: number }
  - Точный алгоритм из раздела 3 аудита
  - Бросает INVALID_TELEGRAM_INIT_DATA / MISSING_HASH / INIT_DATA_EXPIRED
Добавить в backend/src/controllers/auth.controller.ts:
  - export async function telegramMiniAppAuth(req, res)
  - Логика из раздела 4 аудита
  - COOKIE_OPTS уже определён в файле — переиспользовать
Добавить в backend/src/routes/auth.routes.ts:
  - router.post('/telegram-miniapp', telegramMiniAppAuth)
Добавить в backend/src/app.ts:
  - app.use('/api/auth/telegram-miniapp', authLimiter) ПЕРЕД app.use('/api/auth', authRoutes)
Запустить npm run build --workspace backend перед завершением.
Не менять authMiddleware. Не менять Prisma schema. Не менять frontend. Не коммитить.
```

---

### TG-APP-3b — Frontend /tg/auth integration

**Scope:** `frontend/src/features/telegram/TgAuthPage.tsx` only  
**Dependencies:** TG-APP-3a backend endpoint must be deployed

**Промпт:**
```
Прочитай AGENTS.md.
Прочитай ai-workspace/audits/telegram-miniapp-auth-audit.md — раздел 5.
Frontend-задача. Изменить только frontend/src/features/telegram/TgAuthPage.tsx.
Добавить declare global для window.Telegram.WebApp (без новых пакетов).
Реализовать useEffect: проверить window.Telegram?.WebApp?.initData,
если отсутствует — показать состояние not_in_telegram.
POST /api/auth/telegram-miniapp с native fetch + credentials:'include'.
На успех: authStore.setAuth({id, fullName, email}) + navigate('/tg/dashboard').
На TELEGRAM_NOT_LINKED: navigate('/tg/not-linked').
На другие ошибки: показать состояние error с кнопкой retry.
НЕ использовать axios (обход 401-interceptor).
Запустить npm run build --workspace frontend перед завершением.
Не менять другие файлы. Не коммитить.
```

---

### TG-APP-3c — Bot web_app buttons (можно после 3d)

**Scope:** `telegram-bot/src/bot.js` only  
**Dependencies:** TG-APP-3b working + app deployed on HTTPS

Добавить `web_app: { url: CRM_APP_URL + '/tg/auth' }` кнопку в `sendConnectedMenu()` и/или BotFather Menu Button.

---

### TG-APP-3d — E2E test

Ручная проверка на staging:
1. Открыть Mini App через бота (кнопка web_app или `t.me/bot?startapp=...`)
2. `/tg/auth` → должна произойти авто-аутентификация → `/tg/dashboard`
3. Неподключённый пользователь → `/tg/not-linked`
4. Открыть `/tg/dashboard` → карточки работают, ссылки ведут в `/app/*`
5. Проверить cookie: `token` установлен, `httpOnly`
6. Проверить что `initData` нет в логах бэкенда

---

## 9. Risks and open questions

| Риск | Вероятность | Митигация |
|---|---|---|
| `sameSite: 'strict'` cookie не работает в Telegram iOS WebView | Средняя | Проверить на реальном устройстве в TG-APP-3d; fallback: `sameSite: 'lax'` только для этого endpoint |
| Telegram user.id ≠ chat.id (группа) | Низкая (бот личный) | Документировано; private bot linking только через private chat |
| `initData` пустая строка вне Telegram WebView | Высокая (staging browser тест) | Frontend guard: `if (!tg?.initData) → not_in_telegram` |
| `auth_date` replay window слишком короткий | Низкая | 600 сек стандарт Telegram; можно увеличить до 3600 если нужно |
| Axios 401 interceptor редиректит в `/auth/login` | Средняя для expired sessions | Для MVP приемлемо; fix в TG-APP-4 |
| Bot token staging vs prod | Низкая | `TELEGRAM_BOT_TOKEN` уже разделён по envs в Coolify |
| `window.Telegram.WebApp` не существует в dev | Высокая (local тест) | Показывать not_in_telegram fallback; не краш |

---

## 10. Files inspected

| Файл | Что проверено |
|---|---|
| `backend/src/middleware/auth.middleware.ts` | JWT/cookie flow, httpOnly, bearerToken fallback |
| `backend/src/controllers/auth.controller.ts` | COOKIE_OPTS, login/register pattern |
| `backend/src/services/auth.service.ts` | signToken, Supabase path, bcrypt |
| `backend/src/utils/jwt.ts` | signToken / verifyToken signatures |
| `backend/src/routes/auth.routes.ts` | Existing routes, rate limit wiring |
| `backend/src/app.ts` | CORS, cookieParser, rate limits, route order |
| `backend/src/services/telegram.service.ts` | telegramChatId lookup pattern, findSettingsByChatId |
| `backend/prisma/schema.prisma` | UserSettings.telegramChatId field |
| `frontend/src/store/authStore.ts` | Zustand persist, token=null, setAuth |
| `frontend/src/api/axios.ts` | withCredentials, 401 interceptor |
| `frontend/src/api/auth.ts` | authApi interface |
| `frontend/src/App.tsx` | setInitialized, no server session refresh |
| `frontend/src/features/telegram/TgAuthPage.tsx` | Current shell state |
| `ai-workspace/decisions/telegram-mini-app-architecture.md` | Architecture decisions |
