# RieltCRM Telegram Bot

Бот работает отдельным процессом и общается с CRM через backend API.

## Переменные

Шаблон со всеми ключами и комментариями: **`telegram-bot/.env.example`** (без секретов).
Скопируйте его в реальный env-файл (НЕ коммитить; `chmod 600`):
- staging → `.env.telegram-bot.staging`
- prod → `.env.telegram-bot.prod`

| Переменная | Назначение |
|---|---|
| `TELEGRAM_BOT_TOKEN` | токен из @BotFather (секрет; **разный** для staging и prod) |
| `TELEGRAM_BOT_SECRET` | общий секрет, отправляется как `x-telegram-bot-secret`; **должен совпадать** с backend |
| `CRM_API_URL` | базовый URL backend API (staging `https://staging.evometr.ru/api`, prod `https://comisio.ru/api`, local `http://127.0.0.1:5001/api`) |
| `CRM_APP_URL` | базовый URL приложения для Mini-App/ссылок (staging `https://staging.evometr.ru`, prod `https://comisio.ru`) |
| `NODE_ENV` | `production` в развёрнутых рантаймах |
| `BOT_HEALTH_PORT` | опц. health-эндпоинт (staging `3001`, prod `3002`); держать внутренним |
| `NODE_OPTIONS` | рекомендуется `--dns-result-order=ipv4first` для EU-рантайма |

Staging и prod используют **разные** Telegram-токены и работают параллельно — не переиспользуйте staging-токен/env для prod.

В `backend/.env` должен быть тот же `TELEGRAM_BOT_SECRET` (+ `TELEGRAM_BOT_USERNAME=имя_бота_без_@`).

> ⚠️ `OPENAI_API_KEY` ботом **не используется** (бот не делает прямых вызовов провайдера/LLM) — не добавляйте его в env бота.

EU-рантайм и эксплуатация: `ai-workspace/qa/telegram-bot-eu-runtime-runbook.md`.

## Запуск

```bash
npm run dev:telegram
```

## Команды

- `/start RIELT-XXXXXX` — привязать Telegram к аккаунту CRM.
- `/lead` — создать арендного лида, клиента, сделку и задачу на созвон.
- `/today` — показать задачи и показы на сегодня.
- `/cancel` — сбросить текущий ввод.

Код привязки создаётся в CRM: `Интеграции -> Telegram-бот`.

## Поведение разбора (parser-first → AI fallback)

- Входящий текст сначала идёт через **детерминированный парсер** (быстро, дёшево, без вызова провайдера) для создания черновика.
- При неуспехе / низкой уверенности — **AI-fallback** (классификация выполняется в backend; бот сам в LLM не ходит).
- Видимые метки обработки (planned / in progress): `⚡ Быстрый разбор`, `🧠 ИИ-анализ`, `⚡ + 🧠 Быстрый разбор + ИИ-улучшение`.
- **Инвариант:** без явного подтверждения пользователя CRM-записей нет. AI создаёт/обновляет только **черновик**; реальная сущность создаётся только после **«✅ Создать»**.

## Голос (STT)

- Конвейер: голос → STT-транскрипция → текст → парсер / AI-fallback → черновик.
- STT выполняется в **backend** через **OpenAI Whisper** и требует `OPENAI_API_KEY` **на backend** (не в env бота).
- На **staging** сейчас `OPENAI_API_KEY` отсутствует → провайдер голосовой транскрипции не сконфигурирован, голос не работает (будущий блок **OPENAI-VOICE-STAGING-ENABLE-1**).
