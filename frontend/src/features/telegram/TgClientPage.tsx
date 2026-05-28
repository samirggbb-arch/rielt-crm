import { Link, useParams } from 'react-router-dom'

export default function TgClientPage() {
  const { id } = useParams<{ id: string }>()

  return (
    <div className="flex min-h-dvh flex-col px-4 pb-8 pt-8">
      {/* Back */}
      <Link
        to="/tg/dashboard"
        className="mb-6 inline-flex items-center gap-1.5 text-[13px] font-medium"
        style={{ color: 'var(--accent)' }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        Назад
      </Link>

      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl"
          style={{ background: 'var(--info-soft)' }}
          aria-hidden="true"
        >
          👤
        </div>
        <div>
          <h1 className="font-display text-[19px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
            Карточка клиента
          </h1>
          <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            ID: {id}
          </p>
        </div>
      </div>

      {/* Placeholder card */}
      <div
        className="rounded-2xl border p-5"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}
      >
        <p className="text-[13px] leading-6" style={{ color: 'var(--text-secondary)' }}>
          Карточка клиента будет доступна в Mini App после подключения Telegram-аутентификации
          (TG-APP-3). Пока откройте полную версию ниже.
        </p>
      </div>

      {/* CTA to full app */}
      <Link
        to={`/app/clients/${id}`}
        className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2D5BFF] text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(45,91,255,0.5)]"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
          <polyline points="15 3 21 3 21 9" />
          <line x1="10" y1="14" x2="21" y2="3" />
        </svg>
        Открыть полную карточку в Comisio
      </Link>
    </div>
  )
}
