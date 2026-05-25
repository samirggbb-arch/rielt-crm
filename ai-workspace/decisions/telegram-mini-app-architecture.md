# ADR-011: Telegram Mini App — Архитектура

**Статус:** in progress — TG-APP-1 ✅, TG-APP-2 ✅, TG-APP-3 ✅, TG-APP-5 ✅, TG-APP-4 (dashboard) next  
**Дата:** 2026-05-25  
**Обновлён:** 2026-05-25  
**Автор:** AI architecture session (TG-APP-1)  
**Реализация:** Phase 1 (auth) done ✅, Phase 5 (bot integration) done ✅

---

## Контекст

Comisio уже имеет:
- Telegram bot (long polling, `telegram-bot/src/bot.js`) — текстовые команды, reply-клавиатура
- PWA web-app (`frontend/`) — полный CRM на React, установляется на homescreen
- Deep links в боте: `/app/deals/:id`, `/app/dashboard` — открывают внешний браузер

Telegram Mini App (Web App) — это встроенный браузер внутри Telegram, загружающий `window.Telegram.WebApp` SDK. Открывается кнопкой в боте без перехода во внешний браузер.

---

## Различия: Bot vs Mini App vs PWA

| Аспект | Telegram Bot | Telegram Mini App | PWA |
|---|---|---|---|
| Точка входа | Команды, текст | Кнопка в боте | Браузер / homescreen |
| Контекст | chatId + backend auth | `initData` (HMAC-подписанный) | httpOnly cookie |
| Интерфейс | Текст + inline-кнопки | Полноценный HTML/React UI | Полноценный HTML/React UI |
| Сессия | Backend хранит chatId → userId | Пересоздаётся через initData | JWT cookie, 7 дней |
| Offline | ❌ | ❌ | Service worker (planned) |
| Уведомления | ✅ (бот отправляет) | ❌ прямые | Push API (planned) |

---

## Текущее состояние кодовой базы

### Что есть
- `backend/src/middleware/auth.middleware.ts` — JWT через `httpOnly cookie 'token'` ИЛИ `Authorization: Bearer`
- `backend/src/controllers/telegram.controller.ts` — эндпоинты для бота, защищены `hasBotAccess` (internal bot secret)
- `frontend/src/router/index.tsx` — все `/app/*` роуты существуют; нет `/app/telegram` или Mini App роута
- `telegram-bot/src/bot.js` — комментарий: `// TODO: Telegram Mini App/Web App packaging — future task (TG-UX-4+). Not implemented here.`

### Чего нет
- Верификации `initData` (HMAC) нигде в коде
- Telegram Web App SDK (`window.Telegram.WebApp`) нигде не импортируется
- Отдельного роута или страницы для Mini App
- Backend endpoint для обмена `initData` → JWT

---

## Предложенная архитектура

### Принцип: Mini App = тонкий слой поверх существующего фронтенда

Не создавать отдельное приложение. Встроить Mini App в существующий React frontend:
1. Добавить роут `/app/telegram/*` (или `/tg/*`)
2. На этих страницах инициализировать `window.Telegram.WebApp`
3. Обменивать `initData` на JWT сессию через backend endpoint
4. После получения JWT — обычный CRM UI, те же компоненты

```
Telegram Bot
    │
    ▼ (WebApp кнопка / InlineKeyboardButton url=...)
Telegram Mini App container (встроенный браузер)
    │
    ▼ (загружает)
https://app.comisio.ru/tg/dashboard   ←── React Router
    │
    ├── window.Telegram.WebApp.initData  →  POST /api/auth/telegram-miniapp
    │                                               │
    │                                               ▼ (HMAC verify, найти userId по chatId)
    │                                         httpOnly cookie 'token' (JWT)
    │
    ▼
Обычный CRM UI (те же компоненты что и в браузере)
```

---

## Аутентификация: initData → JWT

### Backend flow (новый endpoint)

```
POST /api/auth/telegram-miniapp
Body: { initData: string }
```

1. Проверить HMAC подпись `initData` согласно Telegram документации:
   - `data_check_string = sort(all_fields except hash).join('\n')`
   - `secret_key = HMAC_SHA256(bot_token, "WebAppData")`
   - `expected_hash = HMAC_SHA256(secret_key, data_check_string)`
   - Сравнить с `hash` полем в initData (constant-time compare)
2. Проверить `auth_date` — не старше 10 минут (защита от replay)
3. Извлечь `user.id` из initData (это Telegram user ID)
4. Найти `User` в БД по `telegramChatId = user.id`
   - Если не найден → 401 (пользователь не связал аккаунт)
5. Выдать JWT (как `POST /api/auth/login`)
6. Установить httpOnly cookie `token`
7. Вернуть `{ userId, email }`

### Frontend flow

```typescript
// frontend/src/features/telegram/TelegramAuthPage.tsx
useEffect(() => {
  const tg = window.Telegram?.WebApp
  if (!tg) { navigate('/login'); return }
  tg.ready()
  tg.expand()
  
  fetch('/api/auth/telegram-miniapp', {
    method: 'POST',
    body: JSON.stringify({ initData: tg.initData }),
    credentials: 'include'
  }).then(res => {
    if (res.ok) navigate('/tg/dashboard')
    else navigate('/tg/not-linked')  // инструкция как связать
  })
}, [])
```

---

## MVP экраны (Phase 1)

| Роут | Компонент | Описание |
|---|---|---|
| `/tg/auth` | TelegramAuthPage | initData → JWT, редирект |
| `/tg/not-linked` | TelegramNotLinkedPage | Инструкция: CRM → Интеграции → Telegram |
| `/tg/dashboard` | TelegramDashboardPage | Компактный: задачи, показы, сделки |
| `/tg/deals/:id` | TelegramDealPage | Карточка сделки, смена статуса |
| `/tg/clients/:id` | TelegramClientPage | Карточка клиента |

Все `/tg/*` страницы:
- Используют те же API endpoints (через cookie)
- Могут переиспользовать существующие компоненты с Mobile-first layout
- Скрывают sidebar/desktop navigation
- Показывают Telegram-native кнопки через `tg.MainButton`, `tg.BackButton`

---

## Как открыть Mini App из бота

### Вариант A: WebApp Button в сообщении
```js
// bot.js — добавить кнопку открытия
{
  inline_keyboard: [[
    { text: '🌐 Открыть в Comisio', web_app: { url: `${CRM_APP_URL}/tg/dashboard` } }
  ]]
}
```

### Вариант B: Menu кнопка (BotFather)
BotFather → Bot Settings → Menu Button → URL = `https://app.comisio.ru/tg/dashboard`

### Вариант C: Deep link к конкретной сделке
```js
{ web_app: { url: `${CRM_APP_URL}/tg/deals/${deal.id}` } }
```

---

## Фазы реализации

### Phase 1 — Backend auth foundation (TG-APP-3)
> **Примечание о порядке:** фронтенд-шелл был реализован первым (TG-APP-2, 2026-05-25) без зависимости от backend auth, чтобы верифицировать роуты визуально. Backend HMAC auth — следующий шаг (TG-APP-3).
- `POST /api/auth/telegram-miniapp` endpoint
- HMAC verification утилита
- Тест: validdatа → JWT cookie; невалидная → 401; не связан → 401

**Scope:** `backend/src/controllers/auth.controller.ts`, `backend/src/middleware/auth.middleware.ts`, новый util файл

### Phase 2 — Frontend router + auth shell (TG-APP-2) ✅ done 2026-05-25
- Добавить `/tg/*` роуты в `frontend/src/router/index.tsx`
- `TelegramAuthPage` — initData → backend → cookie → redirect
- `TelegramNotLinkedPage` — инструкция
- Telegram WebApp SDK типы (пакет `@types/telegram-web-app` или inline declare)

**Scope:** `frontend/src/`, `frontend/src/router/index.tsx`

### Phase 3 — Mini App dashboard MVP (TG-APP-4)
- `TelegramDashboardPage` — задачи сегодня + показы + горячие сделки
- Переиспользовать существующие API hooks (`useTasks`, `useDeals`)
- Mobile-first layout, `tg.MainButton` для ключевых действий

### Phase 4 — Deal & Client cards (TG-APP-5)
- `TelegramDealPage` — карточка + смена статуса
- `TelegramClientPage` — карточка + звонок / WhatsApp deep link
- Deep link из бота: `web_app: { url: /tg/deals/:id }`

### Phase 5 — Bot integration (TG-APP-1 bot side)
- Добавить `web_app` кнопки в ключевые сообщения бота
- BotFather: настроить Menu button
- Заменить некоторые текстовые ответы на web_app ссылки

---

## Безопасность

| Риск | Митигация |
|---|---|
| Поддельный initData | HMAC verify с bot_token; constant-time compare |
| Replay attack | Проверка `auth_date` — не старше 600 сек |
| Пользователь не связан | 401 + инструкция; никаких данных не отдаётся |
| XSS в Mini App | Те же CSP что в основном frontend |
| initData в localStorage | Не хранить; обменять на JWT cookie сразу |
| CORS | Mini App домен должен совпадать с CRM_APP_URL в боте |

**Правило:** `initData` — одноразовый токен. Получили cookie — initData больше не нужен.

---

## Что не менять

- Существующий JWT/cookie auth для обычного браузера — не трогать
- `authMiddleware` — добавить только новый endpoint, middleware не менять
- `telegram-bot/src/bot.js` — Phase 1-4 не требуют изменений в боте
- Prisma schema — `telegramChatId` уже есть на модели `User`

---

## Зависимости и риски

| Зависимость | Риск |
|---|---|
| `CRM_APP_URL` должен быть HTTPS | Telegram не открывает HTTP в Mini App |
| `TELEGRAM_BOT_TOKEN` нужен для HMAC | Уже есть в env |
| `telegramChatId` должен быть заполнен | Пользователь должен пройти /start linking |
| Отдельный домен для Mini App | Нужен SSL; staging.evometr.ru уже HTTPS |

---

## Связанные документы

- [ADR-009](architecture-decisions.md#adr-009) — Long polling mode
- [product-vision-comisio.md](product-vision-comisio.md) — AI-first CRM vision
- [backlog.md](../tasks-drafts/backlog.md) — TG-APP-1..TG-APP-5
- [next-execution-plan.md](../tasks-drafts/next-execution-plan.md) — порядок выполнения

---

## Решение

Реализовать Telegram Mini App как тонкий слой поверх существующего React frontend:
- Новый роут `/tg/*`
- Backend endpoint `POST /api/auth/telegram-miniapp` с HMAC верификацией
- После auth — те же компоненты и API

**Не создавать** отдельный сервис, отдельный стек или новую БД.  
**Начать** с Phase 1 (backend auth), затем Phase 2 (frontend shell) — это даёт рабочее end-to-end без UI.
