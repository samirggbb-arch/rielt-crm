import { Link } from 'react-router-dom'

export default function TgNotLinkedPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
      {/* Icon */}
      <div
        className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl"
        style={{ background: 'var(--warning-soft)' }}
        aria-hidden="true"
      >
        🔗
      </div>

      <h1 className="font-display text-[22px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
        Telegram не подключён
      </h1>
      <p className="mt-2 max-w-xs text-[14px] leading-6" style={{ color: 'var(--text-secondary)' }}>
        Чтобы открыть Comisio в Telegram, сначала привяжите аккаунт.
      </p>

      {/* Steps */}
      <div
        className="mt-6 w-full max-w-xs rounded-2xl border p-5 text-left"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}
      >
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-widest" style={{ color: 'var(--text-tertiary)' }}>
          Как подключить
        </p>
        {[
          'Откройте Comisio в браузере',
          'Перейдите в Интеграции → Telegram',
          'Создайте код привязки',
          'Отправьте /start [код] боту',
        ].map((step, i) => (
          <div key={i} className="flex items-start gap-3 py-2">
            <span
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ background: 'var(--accent)' }}
            >
              {i + 1}
            </span>
            <span className="text-[13px] leading-5" style={{ color: 'var(--text-primary)' }}>
              {step}
            </span>
          </div>
        ))}
      </div>

      {/* CTA */}
      <Link
        to="/app/integrations"
        className="mt-6 inline-flex h-12 w-full max-w-xs items-center justify-center rounded-xl bg-[#2D5BFF] text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(45,91,255,0.5)]"
      >
        Открыть Интеграции
      </Link>
      <Link
        to="/app/dashboard"
        className="mt-3 text-[13px] font-medium"
        style={{ color: 'var(--text-secondary)' }}
      >
        На главный экран
      </Link>
    </div>
  )
}
