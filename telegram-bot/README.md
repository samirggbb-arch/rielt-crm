# RieltCRM Telegram Bot

Бот работает отдельным процессом и общается с CRM через backend API.

## Переменные

Создайте `telegram-bot/.env`:

```env
TELEGRAM_BOT_TOKEN=токен_из_BotFather
TELEGRAM_BOT_SECRET=одинаковый_секрет_с_backend
CRM_API_URL=http://127.0.0.1:5001/api
```

В `backend/.env` добавьте тот же секрет:

```env
TELEGRAM_BOT_SECRET=одинаковый_секрет_с_bot_env
TELEGRAM_BOT_USERNAME=имя_бота_без_@
```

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
