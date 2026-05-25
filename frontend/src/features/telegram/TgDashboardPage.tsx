import { Link } from 'react-router-dom'

type TgCardProps = {
  emoji: string
  label: string
  to: string
  description?: string
  accent?: boolean
}

function TgCard({ emoji, label, to, description, accent }: TgCardProps) {
  return (
    <Link
      to={to}
      className="flex items-center gap-4 rounded-2xl border px-4 py-4 transition-opacity active:opacity-70"
      style={{
        background: accent ? 'var(--accent)' : 'var(--bg-secondary)',
        borderColor: accent ? 'transparent' : 'var(--border-default)',
        color: accent ? '#fff' : 'var(--text-primary)',
        minHeight: 64,
      }}
    >
      <span className="text-2xl" aria-hidden="true">
        {emoji}
      </span>
      <div className="min-w-0">
        <div className="text-[15px] font-semibold leading-snug">{label}</div>
        {description ? (
          <div
            className="mt-0.5 text-[12px] leading-4"
            style={{ color: accent ? 'rgba(255,255,255,0.75)' : 'var(--text-secondary)' }}
          >
            {description}
          </div>
        ) : null}
      </div>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="ml-auto h-4 w-4 shrink-0 opacity-40"
        aria-hidden="true"
      >
        <path d="m9 18 6-6-6-6" />
      </svg>
    </Link>
  )
}

export default function TgDashboardPage() {
  return (
    <div className="flex min-h-dvh flex-col px-4 pb-8 pt-10">
      {/* Header */}
      <div className="mb-8 flex items-center gap-3">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2D5BFF] shadow-[0_4px_12px_-4px_rgba(45,91,255,0.5)]"
          aria-hidden="true"
        >
          <svg viewBox="0 0 32 32" fill="none" className="h-6 w-6" aria-hidden="true">
            <rect x="4" y="8" width="11" height="16" rx="2" fill="white" fillOpacity="0.9" />
            <rect x="17" y="8" width="11" height="9" rx="2" fill="white" fillOpacity="0.55" />
            <rect x="17" y="19" width="11" height="5" rx="2" fill="white" fillOpacity="0.55" />
          </svg>
        </div>
        <div>
          <h1 className="font-display text-[20px] font-extrabold leading-none tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Comisio
          </h1>
          <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            AI-штаб частного риэлтора по аренде
          </p>
        </div>
      </div>

      {/* Quick actions */}
      <div className="space-y-3">
        <TgCard
          emoji="🔥"
          label="Что важно сегодня"
          description="Задачи, показы, горящие сделки"
          to="/app/dashboard"
          accent
        />
        <TgCard
          emoji="🏘"
          label="Сделки"
          description="Активные арендаторы"
          to="/app/deals"
        />
        <TgCard
          emoji="➕"
          label="Добавить клиента"
          description="Новый лид в воронку"
          to="/app/dashboard/clients/new"
        />
        <TgCard
          emoji="📊"
          label="Статистика"
          description="Сделки, клиенты, конверсия"
          to="/app/dashboard"
        />
      </div>

      {/* Footer note */}
      <div
        className="mt-8 rounded-xl px-4 py-3 text-[12px] leading-5"
        style={{ background: 'var(--bg-tertiary)', color: 'var(--text-tertiary)' }}
      >
        <strong style={{ color: 'var(--text-secondary)' }}>Mini App Shell</strong> — TG-APP-2.
        Telegram-аутентификация подключается в TG-APP-3.
        Карточки ведут в полную версию Comisio.
      </div>
    </div>
  )
}
