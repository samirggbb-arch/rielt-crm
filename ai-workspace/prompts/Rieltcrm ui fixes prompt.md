# RieltCRM — UI Fixes Before Deploy

Это точечные правки UI. Не трогай бизнес-логику, бэкенд и миграции.
Стек: тот же что в проекте (React/JS + Tailwind или CSS-модули).

---

## FIX 1 — Скрыть технический email из списка клиентов (КРИТИЧНО)

**Проблема:** В таблице клиентов отображается email вида
`telegram-364405232-1778589316117@rieltcrm.local`
Это внутренний технический идентификатор — пользователь его не должен видеть.

**Что сделать:**
В компоненте таблицы клиентов (Clients list) добавь функцию-фильтр:

```js
function formatEmail(email) {
  if (!email) return null;
  if (email.includes('@rieltcrm.local') || email.includes('telegram-')) {
    return null; // не показывать вообще
  }
  return email;
}
```

В ячейке email:
- Если `formatEmail(client.email)` возвращает `null` — показывай бейдж
  `<span class="badge-tg">через Telegram</span>` с иконкой Telegram вместо email
- Иначе — показывай реальный email как обычно

Добавь стиль для бейджа: небольшой серый pill с иконкой телеграма.

---

## FIX 2 — Статусы клиентов на русский язык

**Проблема:** Фильтры и бейджи статусов показывают Hot / Warm / Cold / Closed
при полностью русском интерфейсе.

**Что сделать:**
Добавь маппинг везде где отображается статус клиента:

```js
const STATUS_LABELS = {
  hot:    'Горячий',
  warm:   'Тёплый',
  cold:   'Холодный',
  closed: 'Закрыт',
};

const STATUS_COLORS = {
  hot:    'text-red   bg-red-50   border-red-200',
  warm:   'text-amber bg-amber-50 border-amber-200',
  cold:   'text-blue  bg-blue-50  border-blue-200',
  closed: 'text-gray  bg-gray-50  border-gray-200',
};
```

Применить к: кнопкам-фильтрам вверху списка, бейджу в строке таблицы,
бейджу в карточке клиента.

---

## FIX 3 — Тип клиента по умолчанию для аренды

**Проблема:** Клиенты созданные через Telegram /lead получают тип
"Покупатель · ипотека" — неправильно для арендного риэлтора.

**Что сделать:**
В логике создания клиента через бота (и в форме создания вручную
когда выбрана воронка "Аренда") — установить дефолты:

```js
// дефолт для арендной сделки
const defaultClientType = 'renter';      // Арендатор
const defaultDealSubtype = null;         // убрать "ипотека"
```

Добавь в маппинг типов:
```js
const CLIENT_TYPE_LABELS = {
  buyer:   'Покупатель',
  renter:  'Арендатор',
  seller:  'Продавец',
  owner:   'Собственник',
};
```

---

## FIX 4 — Канбан-карточка: компактный "Следующий шаг"

**Проблема:** Жёлтый блок "Следующий шаг: Созвониться с арендатором из Telegram"
занимает ~40% высоты карточки. Карточки выглядят раздутыми.

**Что сделать:**
Заменить блок на однострочную строку:

```jsx
{/* Было: большой жёлтый блок */}
{/* Стало: компактная строка */}
{deal.next_step && (
  <div className="next-step-compact">
    <span className="next-step-icon">→</span>
    <span className="next-step-text">{deal.next_step}</span>
  </div>
)}
```

Стили:
```css
.next-step-compact {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--amber-700);  /* или #92400e */
  background: var(--amber-50);
  border-radius: 4px;
  padding: 3px 7px;
  margin-top: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.next-step-icon {
  flex-shrink: 0;
  font-size: 10px;
}
```

---

## FIX 5 — Канбан-карточка: подпись к комиссии

**Проблема:** На карточке написано "Дата не указана  30%" — непонятно что 30%.

**Что сделать:**
Найди блок где отображается процент комиссии и добавь подпись:

```jsx
{/* Было */}
<span>{deal.commission_percent}%</span>

{/* Стало */}
<span className="commission-label">
  Комиссия {deal.commission_percent}%
  {deal.commission_amount && (
    <span className="commission-amount">
      = {formatPrice(deal.commission_amount)} ₽
    </span>
  )}
</span>
```

Если дата заезда не указана — вместо "Дата не указана" показывай:
```jsx
<span className="text-warning">⚠ Укажите дату заезда</span>
```
с кликабельной ссылкой открывающей поле редактирования.

---

## FIX 6 — Дашборд: empty state вместо нулей

**Проблема:** Новый пользователь видит все KPI = 0 без объяснения что делать.
"Средний чек 6,5 млн ₽" при нулях везде — логическое противоречие.

**Что сделать:**

**6a. Средний чек:** скрыть или показывать прочерк если нет закрытых сделок:
```jsx
{stats.avg_deal > 0
  ? <span>{formatPrice(stats.avg_deal)} ₽</span>
  : <span className="text-muted">—</span>
}
```

**6b. Empty state для KPI-карточек:** если значение 0 И пользователь
зарегистрировался менее 7 дней назад — показывать подсказку:

```jsx
// Комиссия месяца = 0
{stats.commission_month === 0 && (
  <div className="empty-hint">
    Закройте первую сделку
    <a href="/deals">→ К сделкам</a>
  </div>
)}

// Показы недели = 0
{stats.viewings_week === 0 && (
  <div className="empty-hint">
    Запланируйте показ
    <a href="/calendar">→ Календарь</a>
  </div>
)}
```

**6c. Заголовок дашборда:** поменяй "Dashboard" на "Дашборд"

```jsx
// Было
<h1>Dashboard</h1>

// Стало
<h1>Дашборд</h1>
```

---

## FIX 7 — Канбан: индикатор застрявшей сделки

**Проблема:** Сделки без движения 5+ дней не выделены визуально.

**Что сделать:**
В компоненте канбан-карточки добавь вычисление:

```js
const daysSinceUpdate = Math.floor(
  (Date.now() - new Date(deal.updated_at)) / (1000 * 60 * 60 * 24)
);
const isStuck = daysSinceUpdate >= 5 &&
  !['settled', 'rejected'].includes(deal.stage);
```

Добавь индикатор в заголовок карточки:
```jsx
{isStuck && (
  <span
    className="stuck-dot"
    title={`Без движения ${daysSinceUpdate} дней`}
  />
)}
```

```css
.stuck-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #E24B4A;
  display: inline-block;
  flex-shrink: 0;
}
```

---

## FIX 8 — Таймер "в этапе N дней" на канбан-карточке

**Дополнительная фича** — показывает сколько сделка в текущем этапе.

В карточке снизу мелким текстом:
```jsx
<span className="stage-timer text-muted">
  {daysSinceUpdate === 0
    ? 'сегодня'
    : `${daysSinceUpdate} ${pluralDays(daysSinceUpdate)} в этапе`}
</span>
```

```js
function pluralDays(n) {
  if (n % 10 === 1 && n % 100 !== 11) return 'день';
  if ([2,3,4].includes(n % 10) && ![12,13,14].includes(n % 100)) return 'дня';
  return 'дней';
}
```

---

## Порядок выполнения

1. FIX 1 — технический email (блокер для демо)
2. FIX 6c — заголовок Дашборд (1 минута)
3. FIX 6a — убрать средний чек при нулях
4. FIX 2 — статусы на русский
5. FIX 4 — компактный "Следующий шаг"
6. FIX 5 — подпись к комиссии
7. FIX 7 — красная точка застрявших
8. FIX 3 — тип клиента по умолчанию
9. FIX 8 — таймер в этапе
10. FIX 6b — empty state подсказки

После каждого фикса: npm run build проверяй что сборка чистая.
Не трогай: бизнес-логику, API endpoints, Supabase схему, Telegram бота.