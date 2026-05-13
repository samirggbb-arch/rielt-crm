RieltCRM — Оставшиеся правки + шапка
Точечные фиксы по скриншотам от 12 мая. Не трогай: бизнес-логику, API, миграции, Telegram-бота.


БЛОК 1 — Дашборд: таблица "Последние сделки"
Проблема 1: "Без объекта · Объект не привязан"
Три из шести строк показывают серый квадрат и текст "Без объекта" + "Объект не привязан".

Что сделать:

// Вместо серого квадрата-заглушки — показывай иконку

{deal.property ? (

  <img src={deal.property.photo} className="deal-thumb" />

) : (

  <div className="deal-no-property">

    <i className="icon-home" />

  </div>

)}

// Вместо "Объект не привязан" — просто тип сделки

{deal.property

  ? <span>{deal.property.address}</span>

  : <span className="text-muted">Объект не указан</span>

}

// Убрать подстроку "Объект не привязан" полностью

// Строка "Без объекта" как название — тоже убрать

// Показывать: deal.title или "Аренда · {client.name}"
Проблема 2: Задачи показывают мусор
Карточки задач: пустое название, "ыв", просроченные без контекста.

// Фильтр перед рендером

const visibleTasks = tasks

  .filter(t => t.title && t.title.trim().length > 2)

  .slice(0, 3); // показывать максимум 3 на дашборде

// Если visibleTasks пустой — показать empty state:

<div className="tasks-empty">

  <p>Нет задач на сегодня</p>

  <a href="/tasks">+ Создать задачу</a>

</div>
Проблема 3: Средний чек при нулевых данных
Когда нет закрытых сделок за месяц — скрывать KPI "Средний чек":

{stats.avg_deal > 0

  ? <MetricCard label="Средний чек" value={formatPrice(stats.avg_deal)} />

  : null

}


БЛОК 2 — Клиенты: скрыть технический email
Email вида telegram-364405232-1778595107117@rieltcrm.local и телефон tg:364405232 — технические идентификаторы, не должны отображаться пользователю.

// Утилита — добавь в src/utils/formatContact.js

export function formatPhone(phone) {

  if (!phone) return null;

  if (phone.startsWith('tg:')) return null; // скрыть

  return phone;

}

export function formatEmail(email) {

  if (!email) return null;

  if (email.includes('@rieltcrm.local')) return null; // скрыть

  if (email.includes('telegram-')) return null; // скрыть

  return email;

}

export function getTelegramId(phone, email) {

  // Извлечь TG id из поля phone или email

  if (phone?.startsWith('tg:')) return phone.replace('tg:', '');

  const match = email?.match(/telegram-(\d+)-/);

  return match ? match[1] : null;

}

В компоненте строки клиента:

const phone = formatPhone(client.phone);

const email = formatEmail(client.email);

const tgId  = getTelegramId(client.phone, client.email);

// Телефон

{phone

  ? <span>{phone}</span>

  : tgId

    ? <a href={`tg://user?id=${tgId}`} className="tg-link">

        <TelegramIcon /> Написать в TG

      </a>

    : <span className="text-muted">—</span>

}

// Email

{email

  ? <span>{email}</span>

  : tgId

    ? <span className="badge badge-tg">через Telegram</span>

    : <span className="text-muted">—</span>

}

Стиль бейджа:

.badge-tg {

  display: inline-flex;

  align-items: center;

  gap: 4px;

  font-size: 11px;

  padding: 2px 8px;

  border-radius: 20px;

  background: var(--info-soft, #EFF6FF);

  color: var(--info, #0284C7);

}

Применить: в таблице клиентов, в карточке клиента, в форме редактирования.


БЛОК 3 — Канбан: компактный "Следующий шаг"
Жёлтый блок занимает ~40% карточки. Заменить на однострочный:

// Было: большой блок

<div className="next-step-block">

  <p>Следующий шаг:</p>

  <p>{deal.next_step}</p>

</div>

// Стало: одна строка

{deal.next_step && (

  <div className="next-step-inline" title={deal.next_step}>

    <span className="next-step-arrow">→</span>

    <span className="next-step-text">{deal.next_step}</span>

  </div>

)}

.next-step-inline {

  display: flex;

  align-items: center;

  gap: 5px;

  font-size: 11px;

  color: #92400E;

  background: #FEF3C7;

  border-radius: 4px;

  padding: 3px 8px;

  margin-top: 6px;

  overflow: hidden;

}

[data-theme="dark"] .next-step-inline {

  color: #FCD34D;

  background: #2D1E00;

}

.next-step-text {

  white-space: nowrap;

  overflow: hidden;

  text-overflow: ellipsis;

}


БЛОК 4 — Календарь: скрыть задачу "01:22 ыв"
Та же логика что и в задачах дашборда:

// При загрузке событий календаря — фильтровать мусор

const calendarEvents = events.filter(e =>

  e.title && e.title.trim().length > 2

);

Добавь легенду цветов под кнопками Месяц/Неделя:

<div className="calendar-legend">

  <span className="leg-item">

    <span className="leg-dot" style={{background: '#3B82F6'}} />

    Задачи

  </span>

  <span className="leg-item">

    <span className="leg-dot" style={{background: '#F59E0B'}} />

    Показы

  </span>

  <span className="leg-item">

    <span className="leg-dot" style={{background: '#10B981'}} />

    Встречи

  </span>

</div>


БЛОК 5 — Шапка (Header): полная переработка
Текущее состояние
Шапка содержит: хлебные крошки | поиск | иконка ? | иконка луны | иконка колокольчика | аватар + имя | Выйти

Проблемы:

Кнопка "Выйти" торчит в шапке — нестандартно, выглядит как баг
Иконка луны — только тёмная тема, нет переключателя светлой/системной
Иконка ? (помощь) — ведёт куда? Непонятно
Аватар + имя занимают много места без пользы
Поиск слишком широкий на некоторых экранах
Новая шапка
┌──────────────────────────────────────────────────────────────────┐

│ [хлебные крошки]    [🔍 Поиск...]    [🔔] [ThemeSwitcher] [👤▾] │

└──────────────────────────────────────────────────────────────────┘

Убери: отдельную кнопку "Выйти" из шапки. Оставь: хлебные крошки, поиск, колокольчик, аватар-меню. Добавь: ThemeSwitcher и user-dropdown вместо текста имени.
ThemeSwitcher в шапке
// Компактный переключатель — три иконки в ряд

function ThemeSwitcherCompact({ theme, setTheme }) {

  return (

    <div className="theme-switcher-compact">

      <button

        className={theme === 'light' ? 'active' : ''}

        onClick={() => setTheme('light')}

        title="Светлая тема"

      >

        <SunIcon size={16} />

      </button>

      <button

        className={theme === 'dark' ? 'active' : ''}

        onClick={() => setTheme('dark')}

        title="Тёмная тема"

      >

        <MoonIcon size={16} />

      </button>

      <button

        className={theme === 'system' ? 'active' : ''}

        onClick={() => setTheme('system')}

        title="Системная"

      >

        <MonitorIcon size={16} />

      </button>

    </div>

  );

}

.theme-switcher-compact {

  display: flex;

  background: var(--bg-tertiary);

  border-radius: 8px;

  padding: 2px;

  gap: 1px;

}

.theme-switcher-compact button {

  width: 28px;

  height: 28px;

  border-radius: 6px;

  border: none;

  background: transparent;

  color: var(--text-secondary);

  cursor: pointer;

  display: flex;

  align-items: center;

  justify-content: center;

  transition: all .15s;

}

.theme-switcher-compact button.active {

  background: var(--bg-primary);

  color: var(--text-primary);

  box-shadow: var(--shadow-sm);

}
User dropdown (заменяет "имя + Выйти")
function UserMenu({ user }) {

  const [open, setOpen] = useState(false);

  return (

    <div className="user-menu" onClick={() => setOpen(!open)}>

      <Avatar name={user.name} size={32} />

      <ChevronDownIcon size={14} />

      {open && (

        <div className="user-dropdown">

          <div className="user-dropdown-header">

            <strong>{user.name}</strong>

            <span>{user.email}</span>

            <span className="plan-badge">{user.plan} план</span>

          </div>

          <div className="user-dropdown-divider" />

          <a href="/settings/profile">Настройки профиля</a>

          <a href="/settings/billing">Тариф и оплата</a>

          <div className="user-dropdown-divider" />

          <button onClick={logout} className="logout-btn">

            Выйти

          </button>

        </div>

      )}

    </div>

  );

}

.user-dropdown {

  position: absolute;

  top: calc(100% + 8px);

  right: 0;

  width: 220px;

  background: var(--bg-primary);

  border: .5px solid var(--border-default);

  border-radius: var(--radius-lg);

  box-shadow: var(--shadow-md);

  z-index: 100;

  overflow: hidden;

}

.user-dropdown-header {

  padding: 12px 14px;

  display: flex;

  flex-direction: column;

  gap: 2px;

}

.user-dropdown-header strong {

  font-size: 13px;

  color: var(--text-primary);

}

.user-dropdown-header span {

  font-size: 11px;

  color: var(--text-secondary);

}

.plan-badge {

  display: inline-block;

  margin-top: 4px;

  font-size: 10px;

  font-weight: 500;

  padding: 2px 7px;

  border-radius: 20px;

  background: var(--accent-soft);

  color: var(--accent);

  width: fit-content;

}

.user-dropdown a,

.user-dropdown .logout-btn {

  display: block;

  width: 100%;

  padding: 9px 14px;

  font-size: 13px;

  color: var(--text-primary);

  text-decoration: none;

  background: none;

  border: none;

  text-align: left;

  cursor: pointer;

}

.user-dropdown a:hover,

.user-dropdown .logout-btn:hover {

  background: var(--bg-secondary);

}

.logout-btn {

  color: var(--danger) !important;

}

.user-dropdown-divider {

  height: .5px;

  background: var(--border-default);

  margin: 2px 0;

}
Иконка помощи (?)
Заменить на ссылку на документацию или убрать до появления доки:

// Временно убрать или заменить:

<a

  href="https://docs.rieltcrm.ru"

  target="_blank"

  className="header-icon-btn"

  title="Документация"

>

  <HelpCircleIcon size={18} />

</a>
Итоговый порядок элементов в шапке (слева → вправо)
Хлебные крошки
Поиск (flex: 1, max-width: 480px)
Колокольчик с бейджем уведомлений
ThemeSwitcherCompact (три иконки)
UserMenu (аватар + шеврон + дропдаун)

Кнопка "Выйти" — только внутри UserMenu дропдауна.


Порядок выполнения
БЛОК 2 — email/телефон (критично, видно всем)
БЛОК 1 — дашборд, задачи и "без объекта"
БЛОК 3 — компактный "Следующий шаг" на канбане
БЛОК 5 — шапка (UserMenu + ThemeSwitcher)
БЛОК 4 — фильтр мусора в календаре + легенда

После каждого блока: проверить в светлой и тёмной теме. npm run build после всех блоков.

