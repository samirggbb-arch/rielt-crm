# RieltCRM — Система тем + полный UI-аудит

Две части: сначала система тем (фундамент), потом точечные правки.
Не трогай: бизнес-логику, API, Supabase, Telegram-бота.

---

## ЧАСТЬ 1 — Система тем (Light / Dark / System)

### 1.1 CSS-переменные — основа всего

Создай файл `src/styles/themes.css` (или добавь в глобальный CSS):

```css
/* ─── Light theme (default) ─── */
:root,
[data-theme="light"] {
  --bg-primary:     #FFFFFF;
  --bg-secondary:   #F8F9FA;
  --bg-tertiary:    #F1F3F5;
  --bg-sidebar:     #1A1D23;

  --text-primary:   #0D0F11;
  --text-secondary: #5C6370;
  --text-tertiary:  #9BA3AF;
  --text-inverse:   #FFFFFF;

  --border-default: rgba(0,0,0,0.08);
  --border-hover:   rgba(0,0,0,0.15);
  --border-strong:  rgba(0,0,0,0.25);

  --accent:         #2563EB;
  --accent-hover:   #1D4ED8;
  --accent-soft:    #EFF6FF;

  --success:        #16A34A;
  --success-soft:   #F0FDF4;
  --warning:        #D97706;
  --warning-soft:   #FFFBEB;
  --danger:         #DC2626;
  --danger-soft:    #FEF2F2;
  --info:           #0284C7;
  --info-soft:      #F0F9FF;

  /* Статусы клиентов */
  --hot-color:      #DC2626;
  --hot-bg:         #FEF2F2;
  --warm-color:     #D97706;
  --warm-bg:        #FFFBEB;
  --cold-color:     #0284C7;
  --cold-bg:        #F0F9FF;
  --closed-color:   #6B7280;
  --closed-bg:      #F9FAFB;

  --shadow-sm: 0 1px 3px rgba(0,0,0,0.06);
  --shadow-md: 0 4px 12px rgba(0,0,0,0.08);
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
}

/* ─── Dark theme ─── */
[data-theme="dark"] {
  --bg-primary:     #1A1D23;
  --bg-secondary:   #22262E;
  --bg-tertiary:    #2A2F3A;
  --bg-sidebar:     #111318;

  --text-primary:   #F1F3F5;
  --text-secondary: #9BA3AF;
  --text-tertiary:  #6B7280;
  --text-inverse:   #0D0F11;

  --border-default: rgba(255,255,255,0.08);
  --border-hover:   rgba(255,255,255,0.15);
  --border-strong:  rgba(255,255,255,0.25);

  --accent:         #3B82F6;
  --accent-hover:   #60A5FA;
  --accent-soft:    #1E3A5F;

  --success:        #4ADE80;
  --success-soft:   #052E16;
  --warning:        #FCD34D;
  --warning-soft:   #2D1E00;
  --danger:         #F87171;
  --danger-soft:    #2D0A0A;
  --info:           #38BDF8;
  --info-soft:      #0C2A3D;

  --hot-color:      #F87171;
  --hot-bg:         #2D0A0A;
  --warm-color:     #FCD34D;
  --warm-bg:        #2D1E00;
  --cold-color:     #38BDF8;
  --cold-bg:        #0C2A3D;
  --closed-color:   #9BA3AF;
  --closed-bg:      #1F2937;

  --shadow-sm: 0 1px 3px rgba(0,0,0,0.3);
  --shadow-md: 0 4px 12px rgba(0,0,0,0.4);
}
```

### 1.2 Переключатель темы — компонент

Создай `src/components/ThemeSwitcher.jsx`:

```jsx
import { useEffect, useState } from 'react';

const THEMES = [
  { value: 'light',  label: 'Светлая',  icon: '☀️' },
  { value: 'dark',   label: 'Тёмная',   icon: '🌙' },
  { value: 'system', label: 'Системная', icon: '💻' },
];

export function ThemeSwitcher() {
  const [theme, setTheme] = useState(
    () => localStorage.getItem('theme') || 'system'
  );

  useEffect(() => {
    const apply = (t) => {
      const resolved = t === 'system'
        ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : t;
      document.documentElement.setAttribute('data-theme', resolved);
    };

    apply(theme);
    localStorage.setItem('theme', theme);

    if (theme === 'system') {
      const mq = matchMedia('(prefers-color-scheme: dark)');
      const handler = () => apply('system');
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [theme]);

  return (
    <div className="theme-switcher">
      {THEMES.map(t => (
        <button
          key={t.value}
          className={`theme-btn ${theme === t.value ? 'active' : ''}`}
          onClick={() => setTheme(t.value)}
          title={t.label}
        >
          {t.icon} {t.label}
        </button>
      ))}
    </div>
  );
}
```

### 1.3 Где разместить переключатель

Добавь `<ThemeSwitcher />` в двух местах:
- Настройки → Профиль: секция "Внешний вид" перед формой
- Шапка (header): иконка-кнопка рядом с колокольчиком, при клике — дропдаун с тремя вариантами

### 1.4 Применить переменные по всему коду

Замени все захардкоженные цвета на переменные:
```css
/* Было */
background: #FFFFFF;
color: #333333;
border: 1px solid #E5E7EB;

/* Стало */
background: var(--bg-primary);
color: var(--text-primary);
border: 1px solid var(--border-default);
```

Пройдись по всем компонентам. Особое внимание: сайдбар, карточки, таблицы, модалы, кнопки.

---

## ЧАСТЬ 2 — Точечные UI-правки

### FIX-A: Задачи — убрать сломанные записи

В списке задач: если `task.title` пустой, содержит только пробелы,
или длиннее 2 символов возвращает false — не показывать запись:

```js
const visibleTasks = tasks.filter(t =>
  t.title && t.title.trim().length > 2
);
```

Также: если `task.client_name` пустой — не показывать строку
"Клиент не привязан", просто скрыть это поле.

### FIX-B: Объекты — заменить иконки KPI-карточек

У всех 4 KPI-карточек сейчас иконка "$". Замени:
- "Всего объектов" → иконка дома (home)
- "Продаётся" → иконка тега (tag)
- "Средн. цена за м²" → иконка калькулятора (calculator) или "м²" текстом
- "Закрыто в этом мес." → иконка галочки (check-circle)

### FIX-C: Объекты — убрать информационный баннер

Удали синий баннер с текстом "Жилая. Показываются квартиры, дома..."
Пользователь сам выбрал раздел — он знает что там. Освободи место контенту.

### FIX-D: Логин и регистрация — добавить левую панель

Сделай split-layout на экранах входа/регистрации:

```
┌─────────────────────┬────────────────────┐
│  Левая панель       │  Правая панель     │
│  (брендинг)         │  (форма)           │
│                     │                    │
│  RieltCRM logo      │  [существующая     │
│                     │   форма входа]     │
│  "CRM для           │                    │
│   арендных          │                    │
│   риэлторов"        │                    │
│                     │                    │
│  3 тезиса:          │                    │
│  ✓ Не теряй лидов   │                    │
│  ✓ Показы в боте    │                    │
│  ✓ AI-матчинг       │                    │
│                     │                    │
│  "1 200+ риэлторов" │                    │
└─────────────────────┴────────────────────┘
```

Левая панель: тёмный фон (var(--bg-sidebar)), белый текст.
На мобильных — левая панель скрывается, только форма.

```jsx
// Auth layout
<div className="auth-layout">
  <div className="auth-brand">
    <div className="auth-logo">RieltCRM</div>
    <h1>CRM для арендных риэлторов</h1>
    <ul className="auth-benefits">
      <li>Не теряй лидов пока на показе</li>
      <li>Напоминания и показы прямо в Telegram</li>
      <li>AI-матчинг клиент ↔ объект</li>
    </ul>
    <div className="auth-social-proof">
      Уже 1 200+ риэлторов работают в RieltCRM
    </div>
  </div>
  <div className="auth-form">
    {/* существующая форма */}
  </div>
</div>
```

### FIX-E: Все языковые правки (один проход)

Найди и замени по всему коду:

| Было | Стало |
|------|-------|
| Dashboard (заголовок h1) | Дашборд |
| Hot (статус клиента) | Горячий |
| Warm | Тёплый |
| Cold | Холодный |
| Closed | Закрыт |
| Sync Google (кнопка) | Синхронизировать с Google |
| + Событие (кнопка) | оставить (понятно) |

### FIX-F: Блок "Обновитесь до Pro" в сайдбаре

Скрывать для пользователей у которых `subscription.plan === 'pro'`
или `subscription.plan === 'pro_ai'`:

```jsx
{user.plan === 'starter' && (
  <div className="upgrade-banner">
    <p>Безлимит сделок и Telegram-бот</p>
    <a href="/settings/billing">Перейти на Pro</a>
  </div>
)}
```

### FIX-G: Задачи — переместить форму создания

Убери постоянную форму "Быстрая задача" с левой половины экрана.
Замени на кнопку "+ Создать задачу" в правом верхнем углу рядом с "Обновить".
При клике — открывается модальное окно с той же формой.

Список задач растягивается на всю ширину страницы.

### FIX-H: Настройки — форматирование полей

В форме профиля:
- Placeholder для "Агентство": "ООО Название" (не оставлять "ooo samir")
- Placeholder для "Телефон": "+7 (900) 000-00-00"
- Placeholder для "Должность": "Риэлтор / Агент"
- Добавить авто-капитализацию первой буквы в полях Имя, Фамилия, Должность, Агентство

---

## Порядок выполнения

1. ЧАСТЬ 1 (темы) — сначала вся, потому что меняет весь CSS
2. FIX-A (сломанные задачи) — критично для демо
3. FIX-D (экран логина) — первое впечатление
4. FIX-E (язык) — быстро, один проход
5. FIX-F (Pro-блок) — 5 минут
6. FIX-C (баннер объектов) — удалить строку
7. FIX-B (иконки KPI) — заменить иконки
8. FIX-G (форма задач) — переместить компонент
9. FIX-H (настройки) — placeholders

После каждой части: npm run build, проверить светлую и тёмную темы.