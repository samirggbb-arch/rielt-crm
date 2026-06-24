import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Feature = {
  title: string
  description: string
  icon: ReactNode
}

type DealCard = {
  title: string
  meta: string
  price: string
  tag: string
  tone?: 'default' | 'warm' | 'hot' | 'win'
  dragging?: boolean
}

type KanbanColumnData = {
  title: string
  count: number
  tone: string
  cards: DealCard[]
}

type PlanFeature = {
  label: string
  muted?: boolean
}

type PlanData = {
  name: string
  price: string
  period: string
  featured: boolean
  cta: { label: string; variant: 'ghost' | 'primary'; to?: string; href?: string }
  items: PlanFeature[]
}

const navItems = [
  { href: '#features', label: 'Возможности' },
  { href: '#kanban', label: 'Воронка' },
  { href: '#analytics', label: 'Аналитика' },
  { href: '#pricing', label: 'Тарифы' },
  { href: '#faq', label: 'FAQ' },
]

const trustBrands = ['NorthEstate', 'МосДом', 'Capital Realty', 'Дом+', 'УрбанКлюч', 'Этажи Pro']

const features: Feature[] = [
  {
    title: 'Канбан-воронка',
    description:
      'Drag & drop по этапам: Запрос → Показ → Оффер → Закрыто. Видите статус каждой сделки с первого взгляда.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="5" height="16" rx="1.5" />
        <rect x="10" y="4" width="5" height="11" rx="1.5" />
        <rect x="17" y="4" width="4" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    title: 'База клиентов',
    description: 'История общения, документы и предпочтения в одной карточке. Никогда не забудете, о чём договорились.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
      </svg>
    ),
  },
  {
    title: 'Объекты недвижимости',
    description: 'Добавляйте объекты с фото, адресом, ценой и статусом за 2 минуты. Привязывайте к клиентам и сделкам.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />
      </svg>
    ),
  },
  {
    title: 'Аналитика и KPI',
    description: 'Дашборд с выручкой, конверсией и активными сделками в реальном времени. Знайте, где теряете деньги.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17l6-6 4 4 8-9" />
        <path d="M14 6h7v7" />
      </svg>
    ),
  },
  {
    title: 'Telegram-уведомления',
    description: 'Новые лиды и задачи — мгновенно в мессенджер. Реагируйте быстрее конкурентов, не открывая браузер.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 4L3 11l7 3 3 7 8-17z" />
      </svg>
    ),
  },
  {
    title: 'Безопасность',
    description: '2FA, шифрование данных и раздельные права доступа. Ваши клиенты под надёжной защитой.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
]

const heroColumns: KanbanColumnData[] = [
  {
    title: 'Запрос',
    count: 5,
    tone: 'bg-slate-400',
    cards: [
      { title: '2-к. Хамовники', meta: 'Семья · до 25 млн ₽', price: '25 000 000 ₽', tag: 'Новый' },
      { title: 'Студия Арбат', meta: 'Инвестор', price: '12 400 000 ₽', tag: 'Новый' },
      { title: '3-к. Тверская', meta: 'Покупатель', price: '38 000 000 ₽', tag: 'Новый' },
    ],
  },
  {
    title: 'Показ',
    count: 4,
    tone: 'bg-amber-500',
    cards: [
      { title: '2-к. Патрики', meta: 'Завтра, 14:00', price: '31 200 000 ₽', tag: 'Тёплый', tone: 'warm' },
      { title: 'Лофт Сокол', meta: 'Сегодня, 18:30', price: '22 900 000 ₽', tag: 'Тёплый', tone: 'warm' },
    ],
  },
  {
    title: 'Оффер',
    count: 3,
    tone: 'bg-[var(--c-accent)]',
    cards: [
      { title: 'Пентхаус Якиманка', meta: 'Ждёт ответ банка', price: '94 500 000 ₽', tag: 'Горячий', tone: 'hot', dragging: true },
      { title: 'Дом Барвиха', meta: 'Согласование', price: '120 000 000 ₽', tag: 'Оффер' },
    ],
  },
  {
    title: 'Закрыто',
    count: 6,
    tone: 'bg-emerald-500',
    cards: [
      { title: '3-к. Замоскворечье', meta: 'Сделка ✓', price: '42 000 000 ₽', tag: 'Win', tone: 'win' },
      { title: '2-к. Маяковская', meta: 'Сделка ✓', price: '28 700 000 ₽', tag: 'Win', tone: 'win' },
    ],
  },
]

const kanbanColumns: KanbanColumnData[] = [
  {
    title: 'Запрос',
    count: 5,
    tone: 'bg-slate-400',
    cards: [
      { title: '2-к. Хамовники', meta: 'Семья · до 25 млн', price: '25,0 млн ₽', tag: 'Новый' },
      { title: 'Студия Арбат', meta: 'Инвестор', price: '12,4 млн ₽', tag: 'Новый' },
      { title: '3-к. Тверская', meta: 'Покупатель', price: '38,0 млн ₽', tag: 'Новый' },
      { title: 'Дом, Жуковка', meta: 'Загород', price: '68,0 млн ₽', tag: 'Новый' },
    ],
  },
  {
    title: 'Показ',
    count: 4,
    tone: 'bg-amber-500',
    cards: [
      { title: '2-к. Патрики', meta: 'Завтра, 14:00', price: '31,2 млн ₽', tag: 'Тёплый', tone: 'warm' },
      { title: 'Лофт Сокол', meta: 'Сегодня, 18:30', price: '22,9 млн ₽', tag: 'Тёплый', tone: 'warm' },
      { title: '3-к. Маяковская', meta: 'Чт, 11:00', price: '28,7 млн ₽', tag: 'Запланирован' },
    ],
  },
  {
    title: 'Оффер',
    count: 3,
    tone: 'bg-[var(--c-accent)]',
    cards: [
      { title: 'Пентхаус Якиманка', meta: 'Ипотека · Сбер', price: '94,5 млн ₽', tag: 'Горячий', tone: 'hot' },
      { title: 'Дом Барвиха', meta: 'Согласование', price: '120 млн ₽', tag: 'Оффер' },
      { title: '2-к. Чистые пруды', meta: 'Торг', price: '34,0 млн ₽', tag: 'Оффер' },
    ],
  },
  {
    title: 'Закрыто',
    count: 6,
    tone: 'bg-emerald-500',
    cards: [
      { title: '3-к. Замоскворечье', meta: '12 сент.', price: '42,0 млн ₽', tag: 'Win', tone: 'win' },
      { title: '2-к. Маяковская', meta: '8 сент.', price: '28,7 млн ₽', tag: 'Win', tone: 'win' },
      { title: 'Студия Сокольники', meta: '3 сент.', price: '11,2 млн ₽', tag: 'Win', tone: 'win' },
    ],
  },
]

const workflowSteps = [
  {
    title: 'Импорт за 1 клик',
    description: 'Загружайте клиентов и объекты из Excel, ЦИАН или Авито. Сохраняем все поля и историю.',
  },
  {
    title: 'Настройте воронку',
    description: 'Выберите этапы под ваш процесс: от классической 4-ступенчатой до своей с 8 этапами.',
  },
  {
    title: 'Закрывайте сделки',
    description: 'Двигайте карточки, получайте уведомления, видите аналитику. Всё остальное — на автомате.',
  },
]

const testimonials = [
  {
    initials: 'МК',
    name: 'Мария Колесникова',
    role: 'Агентство NorthEstate, Москва',
    quote:
      '«Перешли с Excel — не верится, что работали так раньше. За первый месяц закрыли на 32% больше сделок просто потому, что перестали забывать о клиентах.»',
    avatarClass: 'from-[#FFB199] to-[#FF6B6B]',
  },
  {
    initials: 'ИП',
    name: 'Илья Поляков',
    role: 'Частный риэлтор, СПб',
    quote:
      '«Канбан-воронка — лучшее, что случалось с нашей командой. Видно горящие сделки, никто не теряется. Telegram-уведомления спасают, когда я в полях.»',
    avatarClass: 'from-[#A8E6CF] to-[#10B981]',
  },
  {
    initials: 'ВТ',
    name: 'Виктор Тарасов',
    role: 'МосДом, руководитель отдела',
    quote:
      '«Раньше отчёты для собственника я готовил полдня. Теперь всё в дашборде — конверсия, выручка, средний чек. Отдаём ссылку и всё.»',
    avatarClass: 'from-[#FDE68A] to-[#F59E0B]',
  },
]

const plans: PlanData[] = [
  {
    name: 'Starter',
    price: '0 ₽',
    period: '/ мес · навсегда',
    featured: false,
    cta: { label: 'Начать бесплатно', to: '/auth/signup', variant: 'ghost' as const },
    items: [
      { label: 'До 50 клиентов' },
      { label: 'До 20 объектов' },
      { label: '10 активных сделок' },
      { label: 'Базовая аналитика' },
      { label: 'Email-поддержка' },
      { label: 'Канбан-воронка', muted: true },
      { label: 'Telegram-интеграция', muted: true },
      { label: 'Экспорт данных', muted: true },
    ],
  },
  {
    name: 'Pro',
    price: '1 490 ₽',
    period: '/ мес · за пользователя',
    featured: true,
    cta: { label: 'Выбрать Pro', to: '/auth/signup', variant: 'primary' as const },
    items: [
      { label: 'Безлимит клиентов' },
      { label: 'Безлимит объектов' },
      { label: 'Безлимит сделок' },
      { label: 'Канбан-воронка' },
      { label: 'Расширенная аналитика' },
      { label: 'Telegram-интеграция' },
      { label: 'Экспорт в Excel / PDF' },
      { label: 'Приоритетная поддержка' },
    ],
  },
  {
    name: 'Enterprise',
    price: 'от 4 900 ₽',
    period: '/ мес · за пользователя',
    featured: false,
    cta: { label: 'Связаться с нами', href: '#footer', variant: 'ghost' as const },
    items: [
      { label: 'Мультипользователи (до 20)' },
      { label: 'API-доступ' },
      { label: 'White-label (свой домен)' },
      { label: 'Персональный менеджер' },
      { label: 'SLA 99.9%' },
      { label: 'Обучение команды' },
      { label: 'Индивидуальные интеграции' },
      { label: 'Поддержка 24 / 7' },
    ],
  },
]

const faqs = [
  {
    question: 'Можно ли перенести данные из Excel или другой CRM?',
    answer:
      'Да. Импортируем CSV, XLSX, выгрузки из ЦИАН и Авито. На больших объёмах помогает наша команда — бесплатно для тарифа Pro и выше.',
    open: true,
  },
  {
    question: 'Сколько риэлторов можно подключить?',
    answer:
      'На Starter — 1 пользователь, на Pro — без ограничений с оплатой за каждого, на Enterprise — до 20 в одной команде с раздельными правами.',
  },
  {
    question: 'Где хранятся данные?',
    answer: 'В дата-центрах в России, по требованиям ФЗ-152. Данные шифруются и в базе, и при передаче.',
  },
  {
    question: 'Есть ли мобильное приложение?',
    answer: 'Да, iOS и Android. Все функции синхронизируются с веб-версией в реальном времени.',
  },
  {
    question: 'Что будет с моими данными после окончания пробного периода?',
    answer:
      'Аккаунт переходит на Starter. Ничего не пропадает: лишние объекты и клиенты можно выгрузить или дождаться апгрейда.',
  },
  {
    question: 'Можно ли отказаться в любой момент?',
    answer: 'Да, без штрафов. Подписку можно отменить в личном кабинете, а неиспользованные дни пересчитаются.',
  },
]

function cn(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(' ')
}

function SectionHeader({
  kicker,
  title,
  accent,
  description,
}: { kicker: string; title: string; accent?: string; description?: string }) {
  return (
    <div className="mx-auto mb-14 max-w-[720px] text-center">
      <span className="mb-4 inline-block text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--c-accent)]">{kicker}</span>
      <h2 className="font-display text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#0B1020] md:text-[44px]">
        {title} {accent ? <span className="text-[var(--c-accent)]">{accent}</span> : null}
      </h2>
      {description ? <p className="mt-4 text-[17px] text-[#5B6478]">{description}</p> : null}
    </div>
  )
}

function LogoMark() {
  return (
    <span className="relative grid h-7 w-7 place-items-center rounded-[8px] bg-[var(--c-accent)] shadow-[0_4px_10px_rgba(45,91,255,0.35)] before:absolute before:left-[6px] before:top-[9px] before:h-[2px] before:w-[10px] before:rounded-[2px] before:bg-white before:content-[''] after:absolute after:left-[13px] after:top-[8px] after:h-[14px] after:w-[2px] after:rounded-[2px] after:bg-white after:content-['']" />
  )
}

function PrimaryButton({ children, className = '', to = '/auth/signup', href }: { children: ReactNode; className?: string; to?: string; href?: string }) {
  const classes =
    `inline-flex h-[52px] items-center justify-center rounded-xl bg-[var(--c-accent)] px-5 text-[15px] font-semibold text-white shadow-[0_6px_16px_-4px_rgba(45,91,255,0.45),inset_0_-1px_0_rgba(0,0,0,0.12)] transition hover:-translate-y-px hover:opacity-90 ${className}`

  if (href) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    )
  }

  return (
    <Link to={to} className={classes}>
      {children}
    </Link>
  )
}

function GhostButton({ children, className = '', to, href }: { children: ReactNode; className?: string; to?: string; href?: string }) {
  const classes =
    `inline-flex h-[52px] items-center justify-center rounded-xl border border-[#E6E9F0] bg-white px-5 text-[15px] font-semibold text-[#0B1020] transition hover:border-[#1F2638] ${className}`

  if (href) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    )
  }

  return (
    <Link to={to ?? '/auth/login'} className={classes}>
      {children}
    </Link>
  )
}

function DealCardView({ card }: { card: DealCard }) {
  const tagClass =
    card.tone === 'warm'
      ? 'bg-[#FEF3C7] text-[#B45309]'
      : card.tone === 'hot'
        ? 'bg-[#FEE2E2] text-[#BE123C]'
        : card.tone === 'win'
          ? 'bg-[#D1FAE5] text-[#065F46]'
          : 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]'

  return (
    <div
      className={cn(
        'rounded-[9px] border border-[#EFF2F8] bg-white px-[10px] py-[9px] shadow-[0_1px_2px_rgba(15,20,40,0.04)]',
        card.dragging && 'rotate-[-2deg] border-[var(--c-accent)] shadow-[0_16px_30px_-12px_rgba(45,91,255,0.35)]',
      )}
    >
      <div className="mb-1 text-[12.5px] font-semibold text-[#0B1020]">{card.title}</div>
      <div className="flex items-center gap-1.5 text-[11px] text-[#8A93A6]">{card.meta}</div>
      <div className="mt-1.5 flex items-center justify-between gap-3 font-display text-[12.5px] font-bold text-[#0B1020]">
        <span>{card.price}</span>
        <span className={cn('rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold', tagClass)}>{card.tag}</span>
      </div>
    </div>
  )
}

function KanbanColumn({
  title,
  count,
  tone,
  cards,
}: {
  title: string
  count: number
  tone: string
  cards: DealCard[]
}) {
  return (
    <div className="flex min-h-0 flex-col gap-2 rounded-xl bg-[#F6F8FC] p-2.5">
      <div className="flex items-center justify-between px-1 pt-0.5 text-[12px] font-semibold text-[#1F2638]">
        <span className="flex items-center gap-1.5">
          <span className={cn('inline-block h-[7px] w-[7px] rounded-full', tone)} />
          {title}
        </span>
        <span className="font-medium text-[#8A93A6]">{count}</span>
      </div>
      {cards.map((card) => (
        <DealCardView key={`${title}-${card.title}`} card={card} />
      ))}
    </div>
  )
}

export default function LandingPage() {
  return (
    <div className="landing-root min-h-screen bg-white text-[#0B1020]">
      <header className="landing-header sticky top-0 z-50 border-b border-[#EFF2F8] bg-white/80 backdrop-blur-md backdrop-saturate-150">
        <div className="mx-auto flex h-[68px] max-w-[1200px] items-center justify-between px-5 md:px-8">
          <a href="/" className="flex items-center gap-2.5 font-display text-[19px] font-extrabold tracking-[-0.02em] text-[#0B1020] no-underline">
            <LogoMark />
            <span>
              Rielt<span className="text-[var(--c-accent)]">CRM</span>
            </span>
          </a>

          <nav className="hidden items-center gap-8 text-[14.5px] font-medium text-[#1F2638] lg:flex">
            {navItems.map((item) => (
              <a key={item.href} href={item.href} className="transition hover:text-[var(--c-accent)]">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/auth/login"
              className="hidden h-11 items-center rounded-[10px] border border-[#E6E9F0] bg-white px-[18px] text-[14.5px] font-semibold text-[#0B1020] transition hover:border-[#1F2638] sm:inline-flex"
            >
              Войти
            </Link>
            <Link
              to="/auth/signup"
              className="inline-flex h-11 items-center rounded-[10px] bg-[var(--c-accent)] px-[18px] text-[14.5px] font-semibold text-white shadow-[0_6px_16px_-4px_rgba(45,91,255,0.45),inset_0_-1px_0_rgba(0,0,0,0.12)] transition hover:-translate-y-px hover:opacity-90"
            >
              Начать бесплатно
            </Link>
          </div>
        </div>
      </header>

      <section className="landing-hero relative overflow-hidden border-b border-[#EFF2F8] bg-[radial-gradient(1200px_600px_at_80%_-10%,#DEE6FF_0%,transparent_60%),linear-gradient(180deg,#EEF1F8_0%,#F4F6FB_100%)] py-12 md:py-[72px] lg:py-24">
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 md:px-8 lg:grid-cols-[minmax(0,480px)_minmax(0,1fr)] lg:gap-14">
          <div>
            <span className="mb-[22px] inline-flex items-center gap-2 rounded-full border border-[#E6E9F0] bg-white px-3 py-1.5 pr-4 text-[12.5px] font-medium text-[#1F2638] shadow-[0_1px_2px_rgba(15,20,40,0.04),0_1px_1px_rgba(15,20,40,0.03)]">
              <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-emerald-500 text-[10px] font-bold text-white">✓</span>
              Новое: интеграция с Авито и ЦИАН
            </span>

            <h1 className="font-display text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-[#0B1020] md:text-[52px] lg:text-[64px]">
              Закрывайте <span className="text-[var(--c-accent)]">сделки</span> быстрее
            </h1>

            <p className="mt-[22px] max-w-[460px] text-[17px] leading-[1.55] text-[#5B6478]">
              CRM для риэлторов: клиенты, объекты и сделки — в одном окне. Забудьте про Excel и разрозненные мессенджеры.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <PrimaryButton>Начать бесплатно — 14 дней</PrimaryButton>
              <GhostButton href="#kanban">▶ Смотреть демо</GhostButton>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3.5 text-[13px] text-[#5B6478]">
              <div className="flex">
                {[
                  ['МК', 'from-[#FFB199] to-[#FF6B6B]'],
                  ['ИП', 'from-[#A8E6CF] to-[#10B981]'],
                  ['АС', 'from-[var(--c-accent-soft)] to-[var(--c-accent)]'],
                  ['ВТ', 'from-[#FDE68A] to-[#F59E0B]'],
                ].map(([label, gradient], index) => (
                  <span
                    key={label}
                    className={cn(
                      'grid h-7 w-7 place-items-center rounded-full border-2 border-[#F4F6FB] bg-gradient-to-br text-[11px] font-bold text-white',
                      gradient,
                      index > 0 && '-ml-2',
                    )}
                  >
                    {label}
                  </span>
                ))}
              </div>
              <div>
                <span className="tracking-[1px] text-[#F59E0B]">★★★★★</span>
                <span className="ml-1.5">4.9 · 1 200+ риэлторов уже работают в RieltCRM</span>
              </div>
            </div>
          </div>

          <div className="relative">
            <div className="overflow-hidden rounded-[22px] border border-[#EFF2F8] bg-white shadow-[0_30px_60px_-20px_rgba(20,30,70,0.25),0_12px_24px_-12px_rgba(20,30,70,0.18)]">
              <div className="flex items-center gap-2 border-b border-[#EFF2F8] bg-[#fafbfd] px-4 py-3">
                <span className="h-[11px] w-[11px] rounded-full bg-[#FF6058]" />
                <span className="h-[11px] w-[11px] rounded-full bg-[#FFBE2E]" />
                <span className="h-[11px] w-[11px] rounded-full bg-[#29C941]" />
                <span className="font-mono-ui ml-3 flex-1 rounded-lg border border-[#E6E9F0] bg-white px-2.5 py-[5px] text-[12px] font-medium text-[#5B6478]">
                  app.rieltcrm.ru / dashboard
                </span>
                <span className="font-mono-ui text-[11px] text-[#8A93A6]">⌘K</span>
              </div>

              <div className="grid h-auto min-h-[480px] grid-cols-1 md:grid-cols-[200px_1fr]">
                <aside className="flex flex-col gap-1 border-b border-[#EFF2F8] bg-[#FAFBFE] p-3 md:border-b-0 md:border-r">
                  <div className="mb-1 flex items-center gap-2 border-b border-[#EFF2F8] px-2 py-1 pb-3 font-display text-[14px] font-bold">
                    <span className="h-[22px] w-[22px] rounded-md bg-[var(--c-accent)]" />
                    Rielt<span className="text-[var(--c-accent)]">CRM</span>
                  </div>
                  {['Дашборд', 'Сделки', 'Клиенты', 'Объекты', 'Задачи', 'Аналитика'].map((item, index) => (
                    <div
                      key={item}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-[#1F2638]',
                        index === 0 && 'bg-[var(--c-accent-soft)] font-semibold text-[var(--c-accent)]',
                      )}
                    >
                      <span className="h-[14px] w-[14px] rounded-[4px] bg-current opacity-55" />
                      {item}
                      {item === 'Сделки' ? (
                        <span className="ml-auto rounded-md bg-[var(--c-accent)] px-1.5 py-0.5 text-[11px] text-white">24</span>
                      ) : null}
                    </div>
                  ))}
                  <div className="mt-auto flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-[#1F2638]">
                    <span className="h-[14px] w-[14px] rounded-[4px] bg-current opacity-55" />
                    Настройки
                  </div>
                </aside>

                <div className="flex min-w-0 flex-col overflow-hidden p-4 md:p-[18px]">
                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
                    <h4 className="font-display text-[17px] font-bold text-[#0B1020]">Воронка сделок</h4>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex h-[30px] items-center gap-1.5 rounded-lg border border-[#E6E9F0] bg-white px-2.5 text-[12px] text-[#8A93A6]">
                        <span className="relative h-[11px] w-[11px] rounded-full border-[1.5px] border-[#8A93A6] after:absolute after:-right-[3px] after:bottom-[-3px] after:h-[5px] after:w-[5px] after:rounded-full after:border-r-[1.5px] after:border-t-[1.5px] after:border-[#8A93A6] after:content-['']" />
                        Поиск по клиентам, объектам…
                      </div>
                      <span className="inline-flex h-[26px] items-center rounded-full bg-[var(--c-accent)] px-2.5 text-[12px] font-semibold text-white">
                        + Сделка
                      </span>
                    </div>
                  </div>

                  <div className="grid min-w-0 gap-2.5 lg:grid-cols-4">
                    {heroColumns.map((column) => (
                      <KanbanColumn key={column.title} {...column} />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="absolute -left-3 bottom-12 hidden items-center gap-3 rounded-[14px] border border-[#EFF2F8] bg-white px-[14px] py-3 shadow-[0_4px_14px_rgba(15,20,40,0.06),0_2px_4px_rgba(15,20,40,0.04)] lg:flex">
              <div className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--c-accent-soft)] font-display font-extrabold text-[var(--c-accent)]">₽</div>
              <div>
                <div className="text-[11.5px] text-[#5B6478]">Закрыто за месяц</div>
                <div className="font-display text-[16px] font-bold text-[#0B1020]">142,8 млн ₽</div>
              </div>
            </div>

            <div className="absolute -right-3 top-7 hidden items-center gap-3 rounded-[14px] border border-[#EFF2F8] bg-white px-[14px] py-3 shadow-[0_4px_14px_rgba(15,20,40,0.06),0_2px_4px_rgba(15,20,40,0.04)] lg:flex">
              <div className="grid h-9 w-9 place-items-center rounded-[10px] bg-[#D1FAE5] font-display font-extrabold text-[#065F46]">↑</div>
              <div>
                <div className="text-[11.5px] text-[#5B6478]">Конверсия в сделку</div>
                <div className="font-display text-[16px] font-bold text-[#0B1020]">
                  28% <span className="text-[12px] text-emerald-500">+4,2</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-[#EFF2F8] bg-white py-9">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-5 md:px-8">
          <span className="text-[12px] font-medium uppercase tracking-[0.04em] text-[#8A93A6]">Используют агентства</span>
          {trustBrands.map((brand) => (
            <span key={brand} className="font-display text-[18px] font-bold text-[#8A93A6]">
              {brand}
            </span>
          ))}
        </div>
      </section>

      <section id="features" className="py-[72px] md:py-[110px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <SectionHeader kicker="Возможности" title="Всё что нужно —" accent="в одном инструменте" description="Никаких лишних вкладок. Всё на месте, с первого дня." />

          <div className="grid gap-[18px] md:grid-cols-2 xl:grid-cols-3">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="rounded-[14px] border border-[#E6E9F0] bg-white p-6 transition hover:-translate-y-0.5 hover:border-[var(--c-accent)] hover:shadow-[0_4px_14px_rgba(15,20,40,0.06),0_2px_4px_rgba(15,20,40,0.04)]"
              >
                <div className="mb-[18px] grid h-11 w-11 place-items-center rounded-[10px] bg-[var(--c-accent-soft)] text-[var(--c-accent)]">{feature.icon}</div>
                <h3 className="font-display mb-1.5 text-[18px] font-bold text-[#0B1020]">{feature.title}</h3>
                <p className="text-[14.5px] leading-[1.55] text-[#5B6478]">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="kanban" className="bg-[#F4F6FB] py-[72px] md:py-[90px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div>
              <span className="mb-4 inline-block text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--c-accent)]">Воронка сделок</span>
              <h2 className="font-display text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#0B1020] md:text-[38px]">
                Перетащил карточку — изменил статус сделки
              </h2>
              <p className="mt-[18px] text-[16.5px] text-[#5B6478]">
                Каждая сделка — карточка с клиентом, объектом, суммой и сроком. Фильтры по этапу, риэлтору, дате. Никаких раскопок в Excel.
              </p>
              <ul className="mt-[22px] space-y-3">
                {[
                  'Drag & drop между 4 этапами воронки',
                  'Цветовая индикация «температуры» сделки',
                  'Автонапоминания о следующем шаге',
                  'История изменений по каждой карточке',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[14.5px] text-[#1F2638]">
                    <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-[var(--c-accent)] text-[11px] text-white">✓</span>
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-7">
                <PrimaryButton href="#pricing" className="h-11 rounded-[10px] px-[18px] text-[14.5px]">
                  Попробовать воронку
                </PrimaryButton>
              </div>
            </div>

            <div className="rounded-[22px] border border-[#E6E9F0] bg-white p-[18px] shadow-[0_4px_14px_rgba(15,20,40,0.06),0_2px_4px_rgba(15,20,40,0.04)]">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {kanbanColumns.map((column) => (
                  <KanbanColumn key={column.title} {...column} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="analytics" className="py-[72px] md:py-[110px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div className="order-2 lg:order-1 rounded-[22px] border border-[#E6E9F0] bg-white p-6 shadow-[0_4px_14px_rgba(15,20,40,0.06),0_2px_4px_rgba(15,20,40,0.04)]">
              <div className="mb-[22px] grid gap-[14px] md:grid-cols-3">
                {[
                  { label: 'Выручка / месяц', value: '142,8 млн ₽', delta: '↑ 18,4% к прошлому' },
                  { label: 'Активных сделок', value: '24', delta: '↑ 6 за неделю' },
                  { label: 'Конверсия', value: '28%', delta: '↑ 4,2 п.п.' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-[#EFF2F8] bg-[#FAFBFE] px-4 py-[14px]">
                    <div className="mb-1.5 text-[12px] text-[#5B6478]">{stat.label}</div>
                    <div className="font-display text-[24px] font-extrabold tracking-[-0.02em] text-[#0B1020]">{stat.value}</div>
                    <div className="mt-1 text-[12px] font-semibold text-emerald-500">{stat.delta}</div>
                  </div>
                ))}
              </div>

              <div className="mb-2.5 text-[13px] font-semibold text-[#1F2638]">Выручка по неделям</div>
              <div className="relative mb-[30px] ml-1 mr-1 h-[220px] border-b border-l border-[#EFF2F8]">
                <svg viewBox="0 0 600 220" preserveAspectRatio="none" className="h-full w-full">
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2D5BFF" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#2D5BFF" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="55" x2="600" y2="55" stroke="#EFF2F8" />
                  <line x1="0" y1="110" x2="600" y2="110" stroke="#EFF2F8" />
                  <line x1="0" y1="165" x2="600" y2="165" stroke="#EFF2F8" />
                  <path d="M0,170 L60,150 L120,160 L180,120 L240,130 L300,90 L360,100 L420,70 L480,80 L540,40 L600,55 L600,220 L0,220 Z" fill="url(#g1)" />
                  <path
                    d="M0,170 L60,150 L120,160 L180,120 L240,130 L300,90 L360,100 L420,70 L480,80 L540,40 L600,55"
                    fill="none"
                    stroke="#2D5BFF"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <g fill="#fff" stroke="#2D5BFF" strokeWidth="2">
                    <circle cx="60" cy="150" r="3.5" />
                    <circle cx="180" cy="120" r="3.5" />
                    <circle cx="300" cy="90" r="3.5" />
                    <circle cx="420" cy="70" r="3.5" />
                    <circle cx="540" cy="40" r="4.5" fill="#2D5BFF" stroke="#fff" strokeWidth="3" />
                  </g>
                </svg>
                <div className="absolute -bottom-[22px] left-0 right-0 flex justify-between text-[11px] text-[#8A93A6]">
                  <span>Нед 1</span>
                  <span>Нед 2</span>
                  <span>Нед 3</span>
                  <span>Нед 4</span>
                  <span>Нед 5</span>
                  <span>Нед 6</span>
                </div>
              </div>

              <div className="mb-2.5 text-[13px] font-semibold text-[#1F2638]">Воронка</div>
              <div className="space-y-2">
                {[
                  ['Запрос', '100%', '412'],
                  ['Показ', '62%', '256'],
                  ['Оффер', '34%', '142'],
                  ['Закрыто', '18%', '74'],
                ].map(([label, width, value], index) => (
                  <div key={label} className="grid grid-cols-[110px_1fr_60px] items-center gap-3 text-[13px]">
                    <span>{label}</span>
                    <span className="h-2.5 rounded-md bg-[var(--c-accent)]" style={{ width, opacity: 1 - index * 0.18 }} />
                    <span className="text-right font-display font-bold">{value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="order-1 lg:order-2">
              <span className="mb-4 inline-block text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--c-accent)]">Аналитика</span>
              <h2 className="font-display text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#0B1020] md:text-[38px]">
                Цифры, которые говорят, где заработать ещё
              </h2>
              <p className="mt-[18px] text-[16.5px] text-[#5B6478]">
                Дашборд показывает выручку, конверсию воронки, активные сделки и продуктивность каждого риэлтора. Принимайте решения на цифрах, а не на ощущениях.
              </p>
              <ul className="mt-[22px] space-y-3">
                {[
                  'Конверсия по каждому этапу воронки',
                  'Сравнение менеджеров и районов',
                  'Прогноз выручки на 30 / 60 / 90 дней',
                  'Экспорт отчётов в Excel и PDF',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[14.5px] text-[#1F2638]">
                    <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-[var(--c-accent)] text-[11px] text-white">✓</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#F4F6FB] py-[72px] md:py-[90px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <SectionHeader kicker="Как это работает" title="Готово к работе" accent="за 10 минут" description="Никаких внедрений и обучения по 3 месяца. Импортируйте контакты — и продавайте." />
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {workflowSteps.map((step, index) => (
              <div key={step.title} className="border-t-2 border-[var(--c-accent)] pt-[22px]">
                <div className="font-mono-ui mb-2.5 text-[14px] font-bold text-[var(--c-accent)]">{String(index + 1).padStart(2, '0')}</div>
                <h3 className="font-display mb-2 text-[19px] font-bold text-[#0B1020]">{step.title}</h3>
                <p className="text-[14.5px] text-[#5B6478]">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-[72px] md:py-[110px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <SectionHeader kicker="Отзывы" title="Что говорят" accent="риэлторы" />
          <div className="grid gap-[18px] md:grid-cols-2 xl:grid-cols-3">
            {testimonials.map((item) => (
              <div key={item.name} className="flex flex-col gap-4 rounded-[14px] border border-[#E6E9F0] bg-white p-6">
                <div className="text-[14px] tracking-[1px] text-[#F59E0B]">★★★★★</div>
                <blockquote className="text-[15.5px] leading-[1.55] text-[#1F2638]">{item.quote}</blockquote>
                <div className="mt-auto flex items-center gap-3">
                  <div className={cn('grid h-[38px] w-[38px] place-items-center rounded-full bg-gradient-to-br text-[14px] font-bold text-white', item.avatarClass)}>
                    {item.initials}
                  </div>
                  <div>
                    <b className="block text-[14px] text-[#0B1020]">{item.name}</b>
                    <span className="text-[12.5px] text-[#5B6478]">{item.role}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="bg-[#F4F6FB] py-[72px] md:py-[110px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <SectionHeader kicker="Тарифы" title="Тарифы —" accent="начните бесплатно" description="Начните с бесплатного плана, перейдите на Pro когда вырастете." />
          <div className="grid gap-[18px] md:grid-cols-2 xl:grid-cols-3">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={cn(
                  'relative flex flex-col rounded-[22px] border border-[#E6E9F0] bg-white px-[26px] py-7',
                  plan.featured && 'translate-y-[-4px] border-[var(--c-accent)] shadow-[0_0_0_4px_rgba(45,91,255,0.10),0_4px_14px_rgba(15,20,40,0.06),0_2px_4px_rgba(15,20,40,0.04)]',
                )}
              >
                {plan.featured ? <span className="absolute right-[18px] top-[18px] rounded-full bg-[var(--c-accent)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.04em] text-white">Популярный</span> : null}
                <div className="font-display text-[16px] font-bold text-[#1F2638]">{plan.name}</div>
                <div className="font-display mt-2 text-[44px] font-extrabold leading-none tracking-[-0.03em] text-[var(--c-accent)]">{plan.price}</div>
                <div className="mb-[22px] mt-1 text-[13px] text-[#8A93A6]">{plan.period}</div>
                <ul className="mb-6 flex flex-col gap-[11px] border-t border-[#EFF2F8] pt-[18px]">
                  {plan.items.map((item) => (
                    <li key={item.label} className={cn('flex items-start gap-2.5 text-[13.5px] text-[#1F2638]', item.muted && 'text-[#8A93A6] line-through')}>
                      <span
                        className={cn(
                          'mt-0.5 grid h-4 w-4 flex-none place-items-center rounded-full text-[10px]',
                          item.muted ? 'bg-[#F1F3F8] text-transparent' : 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]',
                        )}
                      >
                        ✓
                      </span>
                      {item.label}
                    </li>
                  ))}
                </ul>
                {'to' in plan.cta ? (
                  plan.cta.variant === 'primary' ? (
                    <PrimaryButton to={plan.cta.to} className="w-full">
                      {plan.cta.label}
                    </PrimaryButton>
                  ) : (
                    <GhostButton to={plan.cta.to} className="w-full">
                      {plan.cta.label}
                    </GhostButton>
                  )
                ) : (
                  <GhostButton href={plan.cta.href} className="w-full">
                    {plan.cta.label}
                  </GhostButton>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="py-[72px] md:py-[110px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <SectionHeader kicker="Вопросы" title="Часто" accent="спрашивают" />
          <div className="mx-auto flex max-w-[760px] flex-col gap-2">
            {faqs.map((item) => (
              <details
                key={item.question}
                open={item.open}
                className="rounded-xl border border-[#E6E9F0] bg-white px-[22px] py-[18px] open:border-[var(--c-accent)]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between text-[15.5px] font-semibold text-[#0B1020] [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <span className="font-display text-2xl font-normal text-[#8A93A6] group-open:text-[var(--c-accent)]">+</span>
                </summary>
                <p className="mt-3.5 text-[14.5px] leading-[1.6] text-[#5B6478]">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="pb-[72px] pt-0 md:pb-[110px]">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <div className="relative grid gap-8 overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,var(--c-accent-2)_0%,var(--c-accent)_60%,var(--c-accent)_100%)] px-7 py-10 text-white shadow-[0_30px_60px_-20px_rgba(45,91,255,0.45)] md:grid-cols-[1.4fr_1fr] md:px-16 md:py-14 before:absolute before:right-[-120px] before:top-[-120px] before:h-[360px] before:w-[360px] before:rounded-full before:bg-[radial-gradient(circle,rgba(255,255,255,0.18)_0%,transparent_70%)] before:content-['']">
            <div className="relative">
              <h2 className="font-display text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] text-white md:text-[38px]">
                Перестаньте терять клиентов на бумажках
              </h2>
              <p className="mt-3.5 max-w-[520px] text-[16px] text-white/80">14 дней бесплатно, без карты. Перенесём данные за вас.</p>
            </div>
            <div className="relative flex flex-wrap items-center gap-3 md:justify-end">
              <Link
                to="/auth/signup"
                className="inline-flex h-[52px] items-center justify-center rounded-xl bg-white px-5 text-[15px] font-semibold text-[var(--c-accent)] transition hover:bg-[#F4F6FB]"
              >
                Начать бесплатно
              </Link>
              <a
                href="#footer"
                className="inline-flex h-[52px] items-center justify-center rounded-xl border border-white/40 px-5 text-[15px] font-semibold text-white transition hover:border-white"
              >
                Заказать демо
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer id="footer" className="bg-[#0B1020] pb-9 pt-16 text-white/70">
        <div className="mx-auto max-w-[1200px] px-5 md:px-8">
          <div className="grid gap-8 border-b border-white/10 pb-10 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <a href="/" className="flex items-center gap-2.5 font-display text-[19px] font-extrabold tracking-[-0.02em] text-white no-underline">
                <LogoMark />
                <span>
                  Rielt<span className="text-[#7E97FF]">CRM</span>
                </span>
              </a>
              <p className="mt-3.5 max-w-[280px] text-[13.5px] leading-[1.6] text-white/55">
                CRM для риэлторов и агентств недвижимости. Клиенты, объекты, сделки — в одном окне.
              </p>
            </div>

            <div>
              <h5 className="mb-[18px] text-[13px] font-bold uppercase tracking-[0.08em] text-white">Продукт</h5>
              <ul className="space-y-2.5 text-[13.5px]">
                {navItems.slice(0, 4).map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="text-white/70 transition hover:text-white">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h5 className="mb-[18px] text-[13px] font-bold uppercase tracking-[0.08em] text-white">Компания</h5>
              <ul className="space-y-2.5 text-[13.5px]">
                {['О нас', 'Блог', 'Контакты', 'Карьера'].map((item) => (
                  <li key={item}>
                    <a href="#footer" className="text-white/70 transition hover:text-white">
                      {item}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h5 className="mb-[18px] text-[13px] font-bold uppercase tracking-[0.08em] text-white">Поддержка</h5>
              <ul className="space-y-2.5 text-[13.5px]">
                {['База знаний', 'Документация', 'API', 'Статус сервиса'].map((item) => (
                  <li key={item}>
                    <a href="#footer" className="text-white/70 transition hover:text-white">
                      {item}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-col gap-3 pt-6 text-[13px] text-white/55 md:flex-row md:items-center md:justify-between">
            <div>© 2026 RieltCRM · Политика конфиденциальности · Условия использования</div>
            <div>Telegram · VK · Email</div>
          </div>
        </div>
      </footer>
    </div>
  )
}
