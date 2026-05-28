# INFRA-AI-TUNNEL-PROOF — Диагностика 403 от Anthropic

**Документ:** INFRA-AI-TUNNEL-PROOF  
**Статус:** ✅ **ДОКАЗАНО** — 2026-05-27  
**Тип:** infrastructure diagnostics — completed  
**Связанные BL:** BL-067 ✅ → BL-068 ✅ → BL-069 ✅ → BL-070 ✅ → **BL-072 SEC-GATEWAY-1 (следующий)**

---

## 0. РЕЗУЛЬТАТ ДИАГНОСТИКИ ✅

| Тест | Источник запроса | HTTP-статус | Результат |
|---|---|---|---|
| Прямой запрос | RU/Timeweb backend | **403 Forbidden** | `"Request not allowed"` |
| Прямой запрос | EU Amsterdam VPS | **200 OK** | модель ответила, токены возвращены |

**Модель в тесте:** `claude-sonnet-4-6`  
**Вывод: причина 403 — geo/IP блокировка Anthropic для российских outbound IP.**

Ключ валиден. Кредиты есть. Модель работает. Проблема исключительно в outbound IP.  
**Выполнено:** BL-069 EU gateway сервис (Fastify + HMAC + TLS + Dockerfile). BL-070 RU backend wiring (claude.service.ts).  
**Следующий шаг: BL-072 SEC-GATEWAY-1** — timestamp anti-replay + max body size + sanitized errors audit. Документ: `ru-core-eu-ai-gateway-architecture.md` раздел 8.

---

## 1. Симптом (исходный)

```
POST https://api.anthropic.com/v1/messages   ← с RU/Timeweb IP
← HTTP 403  {"error": {"type": "forbidden", "message": "Request not allowed"}}

POST https://api.anthropic.com/v1/messages   ← с EU Amsterdam VPS
← HTTP 200  {"content":[...],"model":"claude-sonnet-4-6","usage":{...}}
```

| Факт | Значение |
|---|---|
| Ключ присутствует | ✅ `ANTHROPIC_API_KEY` задан в Coolify env |
| Кредиты есть | ✅ видны в Anthropic Console |
| Модель доступна | ✅ `claude-sonnet-4-6` отвечает с EU IP |
| Работает из Workbench | ✅ запросы из браузера проходят (браузер не на RU IP) |
| Outbound IP backend | ❌ Timeweb/RU — подтверждено заблокирован |

**Подтверждённый факт:** Anthropic применяет geo/IP ограничения. Российские IP заблокированы на уровне API.

---

## 2. Точный shape запроса от backend

Для воспроизведения в curl нужно повторить ровно то, что делает `claude.service.ts`:

```
POST https://api.anthropic.com/v1/messages
Content-Type: application/json
x-api-key: $ANTHROPIC_API_KEY
anthropic-version: 2023-06-01
anthropic-beta: prompt-caching-2024-07-31

{
  "model": "claude-sonnet-4-6",
  "max_tokens": 5,
  "system": [{"type":"text","text":"test","cache_control":{"type":"ephemeral"}}],
  "messages": [{"role":"user","content":"ping"}]
}
```

`max_tokens: 5` — минимальный токен лимит чтобы не тратить лишние деньги на диагностику.

---

## 3. SSH SOCKS5 туннель

### 3.1 Требования

- EU сервер с SSH-доступом (Hetzner DE/FI, OVH FR, DigitalOcean AMS, etc.)
- OpenSSH ≥ 7.0 на локальной машине (входит в macOS, Linux)
- Не нужно ничего устанавливать на EU сервере — только SSH

### 3.2 Поднять туннель

```bash
# Команда 1 — открыть SOCKS5 туннель (держать открытым в отдельном терминале)
ssh -N -D 127.0.0.1:1080 user@EU_SERVER_IP

# Флаги:
# -N  — не выполнять команды на сервере, только туннель
# -D  — dynamic port forwarding (SOCKS5 proxy) на локальном порту 1080
# user@EU_SERVER_IP — заменить на реальный логин и IP/hostname EU сервера
```

**Альтернатива — фоновый процесс:**
```bash
ssh -f -N -D 127.0.0.1:1080 user@EU_SERVER_IP
# -f — уйти в фон после установки туннеля
# Завершить: kill $(pgrep -f "ssh -f -N -D 127.0.0.1:1080")
```

**Проверка туннеля перед тестом:**
```bash
# Убедиться что локальный IP ≠ RU через туннель
curl --socks5 127.0.0.1:1080 https://ifconfig.me
# Должен вернуть EU IP — НЕ Timeweb
```

---

## 4. Тестовый curl через туннель

### 4.1 Настройка переменной (безопасно — значение не выводится)

```bash
# На локальной машине — прочитать ключ из менеджера секретов или ввести вручную
read -rs ANTHROPIC_API_KEY
# Введите ключ → Enter (не отображается в терминале)
# Проверить что задан (без значения):
echo "Key set: $([[ -n $ANTHROPIC_API_KEY ]] && echo YES || echo NO)"
```

### 4.2 Тест 1 — через EU туннель (ожидаемый путь к успеху)

```bash
curl --socks5 127.0.0.1:1080 \
  -s -w "\n\nHTTP_STATUS: %{http_code}\nREMOTE_IP: %{remote_ip}\n" \
  -X POST https://api.anthropic.com/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "anthropic-beta: prompt-caching-2024-07-31" \
  -d '{
    "model": "claude-sonnet-4-6",
    "max_tokens": 5,
    "system": [{"type":"text","text":"test","cache_control":{"type":"ephemeral"}}],
    "messages": [{"role":"user","content":"ping"}]
  }'
```

### 4.3 Тест 2 — без beta header (исключить cache_control как причину)

```bash
curl --socks5 127.0.0.1:1080 \
  -s -w "\n\nHTTP_STATUS: %{http_code}\n" \
  -X POST https://api.anthropic.com/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -d '{
    "model": "claude-sonnet-4-6",
    "max_tokens": 5,
    "messages": [{"role":"user","content":"ping"}]
  }'
```

### 4.4 Тест 3 — без туннеля (прямой запрос, воспроизвести RU-поведение)

```bash
# БЕЗ --socks5 — через локальный прямой IP
curl \
  -s -w "\n\nHTTP_STATUS: %{http_code}\nREMOTE_IP: %{remote_ip}\n" \
  -X POST https://api.anthropic.com/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -d '{
    "model": "claude-sonnet-4-6",
    "max_tokens": 5,
    "messages": [{"role":"user","content":"ping"}]
  }'
```

Если этот тест выдаёт 200 (а не 403) — значит проблема НЕ в IP, и дополнительная диагностика нужна прямо здесь.

---

## 5. Ожидаемые результаты и интерпретация

| Тест 3 (без туннеля) | Тест 1 (EU туннель) | Интерпретация | Следующий шаг |
|---|---|---|---|
| **403** | **200** | ✅ **RU IP подтверждён** как причина | Перейти к EU AI Gateway (BL-068) |
| **403** | **403** | ❌ IP не причина — проблема в ключе/workspace | Проверить ключ, workspace, модель, поддержку |
| **200** | **200** | Прямой запрос работает с локальной машины | Проблема только на Timeweb сервере — нужна диагностика staging |
| **200** | **200** | Локально всё ок | Проверить ANTHROPIC_API_KEY на staging |
| 403 | 429 | Rate limit через туннель | Подождать 60 сек, повторить |
| 403 | 401 | Ключ не принят | Проверить полноту ключа, нет пробелов/переноса |

### 5.1 Детальная интерпретация HTTP кодов

```
200 → запрос принят, ответ в body (может быть пустой при max_tokens:5 — ok)
400 → плохой запрос (схема, параметры) — смотреть body error
401 → неверный API ключ
403 → доступ запрещён (IP geo block, workspace restriction, или key policy)
429 → rate limit
500/529 → Anthropic overloaded (редко)
```

---

## 6. Полный no-code checklist

```
[ ] 1. Получить доступ к EU серверу (Hetzner, OVH, DigitalOcean EU zone)
[ ] 2. Проверить SSH доступ: ssh user@EU_SERVER_IP — должен войти
[ ] 3. Открыть туннель: ssh -N -D 127.0.0.1:1080 user@EU_SERVER_IP
[ ] 4. Проверить EU IP туннеля: curl --socks5 127.0.0.1:1080 https://ifconfig.me
        → убедиться что ответ ≠ Timeweb IP
[ ] 5. Задать ANTHROPIC_API_KEY безопасно: read -rs ANTHROPIC_API_KEY
[ ] 6. Выполнить Тест 3 (без туннеля) → записать HTTP_STATUS
[ ] 7. Выполнить Тест 1 (с туннелем, с beta header) → записать HTTP_STATUS
[ ] 8. Выполнить Тест 2 (с туннелем, без beta header) → записать HTTP_STATUS
[ ] 9. Сравнить результаты по таблице раздела 5
[ ] 10. Записать результат: дата, статусы тестов, EU IP (без ключа)
[ ] 11. Завершить туннель: Ctrl+C или kill $SSH_PID
[ ] 12. Очистить переменную: unset ANTHROPIC_API_KEY
```

---

## 7. Почему туннель — только proof-of-cause, не production решение

| Аспект | Причина |
|---|---|
| **Надёжность** | SOCKS5 туннель — это SSH-сессия. Если сессия оборвётся — все запросы к Anthropic падают с Connection refused. Нет автовосстановления. |
| **Производительность** | Каждый запрос к Anthropic идёт: backend → SSH туннель → EU server → Anthropic → обратно. Добавляет 50–150 мс latency. |
| **Масштабируемость** | Один SSH туннель — один TCP-поток. Concurrent requests конкурируют за одно соединение. |
| **Deployment** | Нельзя задать `--socks5 127.0.0.1:1080` в Coolify env — нужен процесс автозапуска, health check, перезапуск при падении. |
| **Безопасность** | Открытый SSH-туннель — дополнительная attack surface. Требует управления ключами и ротации. |
| **Мониторинг** | Нет метрик, логов, alerting по туннелю. |

**Вывод:** туннельный тест отвечает на вопрос «почему 403», но не решает проблему в production. Production решение — EU AI Gateway или смена outbound IP.

---

## 8. Если результат 200 → EU AI Gateway (BL-068)

### 8.1 Варианты production решений

| Вариант | Сложность | Надёжность | Время реализации |
|---|---|---|---|
| **A. nginx reverse proxy на EU сервере** | низкая | высокая | 1-2 часа |
| **B. Node.js mini-gateway на EU** | средняя | высокая, с health check | 2-4 часа |
| **C. Coolify: переместить backend на EU ноду** | средняя | высокая (нативно) | 4-8 часов |
| **D. Cloudflare Workers proxy** | низкая | высокая (глобально) | 1-2 часа |
| **E. Hetzner Cloud с EU IP как primary** | средняя | высокая | 4-8 часов |

### 8.2 Рекомендуемый вариант A — nginx на EU сервере

**Если EU сервер уже есть (для туннельного теста):**

```nginx
# /etc/nginx/sites-available/ai-gateway
server {
    listen 443 ssl;
    server_name ai-gateway.internal;

    # Только с backend IP
    allow TIMEWEB_BACKEND_IP;
    deny all;

    location /anthropic/ {
        rewrite ^/anthropic/(.*) /$1 break;
        proxy_pass https://api.anthropic.com;
        proxy_set_header Host api.anthropic.com;
        proxy_ssl_server_name on;

        # НЕ пробрасываем x-api-key — он идёт от backend
        proxy_pass_request_headers on;

        # Не логировать Authorization/x-api-key headers
        access_log off;
    }
}
```

В `claude.service.ts` меняется только URL:
```
# Было:
https://api.anthropic.com/v1/messages
# Стало:
https://ai-gateway.internal/anthropic/v1/messages
```

Больше ничего не меняется — ключ, headers, body — всё то же самое.

### 8.3 Вариант D — Cloudflare Workers (если нет EU сервера)

```javascript
// worker.js
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    url.hostname = 'api.anthropic.com'
    return fetch(url.toString(), request)
  }
}
```

- Бесплатный tier: 100,000 requests/день
- EU routing из коробки (Cloudflare умеет выбирать EU ноду)
- Деплой через `wrangler deploy`

### 8.4 Вариант C — перенос backend в EU Coolify (самый чистый)

Если на Coolify есть возможность добавить EU сервер как node:
1. Провизировать EU ноду (Hetzner CX22 ~€4/мес)
2. Добавить в Coolify как destination
3. Переместить backend service на EU ноду
4. Outbound IP автоматически становится EU

Минус: потребует обновления `ADMIN_EMAILS`, проверки ENV vars, DNS.

---

## 9. Если результат 403 через EU тоже → диагностика ключа/workspace

### 9.1 Чеклист

```
[ ] 1. Войти в console.anthropic.com → API Keys → проверить что ключ Active (не Inactive/Revoked)
[ ] 2. Проверить что ключ от правильного workspace (workspace может быть на restricted plan)
[ ] 3. Проверить наличие конкретной модели в workspace: Settings → Models → должна быть claude-sonnet-4-6
[ ] 4. Проверить billing: Settings → Billing → Credit balance > 0
[ ] 5. Проверить Usage limits: есть ли Monthly spend limit = $0 (заблокирует все запросы)
[ ] 6. Попробовать новый ключ (Create key → Copy → тест)
[ ] 7. Проверить workspace Policies: некоторые enterprise workspace блокируют API
[ ] 8. Написать в Anthropic Support: "403 Request not allowed from API key, model visible in Workbench"
```

### 9.2 Дополнительный тест — модели endpoint

```bash
# Проверить /v1/models — если 200, ключ валиден, проблема в /v1/messages конфигурации
curl --socks5 127.0.0.1:1080 \
  -s -w "\nHTTP_STATUS: %{http_code}\n" \
  https://api.anthropic.com/v1/models \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01"
```

| /v1/models | /v1/messages | Интерпретация |
|---|---|---|
| 200 | 200 | Всё работает |
| 200 | 403 | Ключ валиден, проблема в параметрах messages или beta header |
| 403 | 403 | Ключ заблокирован или workspace restrictions |
| 401 | 401 | Неверный ключ |

---

## 10. Заметки безопасности

| Правило | Обоснование |
|---|---|
| Никогда не вставлять `$ANTHROPIC_API_KEY` в виде plain text в терминале | History сохраняется в `~/.bash_history` / `~/.zsh_history` |
| Использовать `read -rs` для ввода ключа | `-r` отключает backslash, `-s` скрывает ввод |
| После теста: `unset ANTHROPIC_API_KEY` | Удалить из env текущей сессии |
| Не писать ключ в файлы в репозитории | `.gitignore` не спасает если уже закоммичено |
| Не передавать ключ через EU сервер в plaintext | В `nginx` варианте ключ идёт от backend, не через gateway config |
| После теста закрыть туннель | `Ctrl+C` или `kill $(pgrep -f "ssh -N -D")` |
| Не логировать curl output если в нём есть headers с ключом | Использовать `-s` (silent) + `-w` (write-out) без `-v` |

**Опасная команда (не использовать):**
```bash
# НЕ ДЕЛАТЬ — ключ виден в ps aux и history
curl ... -H "x-api-key: sk-ant-api03-РЕАЛЬНЫЙ_КЛЮЧ" ...
```

**Безопасная команда:**
```bash
# ДЕЛАТЬ — ключ в переменной
read -rs ANTHROPIC_API_KEY
curl ... -H "x-api-key: $ANTHROPIC_API_KEY" ...
```

---

## 11. Roadmap

| BL | Код | Что | Приоритет |
|---|---|---|---|
| BL-067 | INFRA-AI-TUNNEL-PROOF | Эта диагностика (no code) | **P0** — блокирует AI в production |
| BL-068 | INFRA-EU-AI-GATEWAY | EU gateway если RU IP подтверждён | P0 — после теста |

**BL-068 создаётся только после подтверждения 200 через EU туннель.**  
Если 403 через EU тоже — BL-068 не нужен, нужна поддержка Anthropic.

---

## 12. Связанные документы

- `aiModelRouter.service.ts` — resolveModel; текущая модель `claude-sonnet-4-6`
- `claude.service.ts:113` — единственный вызов `api.anthropic.com/v1/messages`
- `admin-integrations-architecture.md` — ADMIN-INTEGRATIONS-1 test connection через EU gateway
- `ai-finance-reporting-architecture.md` — AI cost reporting зависит от рабочего AI pipeline
