import { Link } from 'react-router-dom'

export default function TgAuthPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
      {/* Logo */}
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2D5BFF] shadow-[0_8px_24px_-8px_rgba(45,91,255,0.55)]">
        <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8" aria-hidden="true">
          <rect x="4" y="8" width="11" height="16" rx="2" fill="white" fillOpacity="0.9" />
          <rect x="17" y="8" width="11" height="9" rx="2" fill="white" fillOpacity="0.55" />
          <rect x="17" y="19" width="11" height="5" rx="2" fill="white" fillOpacity="0.55" />
        </svg>
      </div>

      <h1 className="font-display text-[26px] font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
        Comisio
      </h1>
      <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        AI-штаб частного риэлтора по аренде
      </p>

      {/* Spinner */}
      <div className="my-8 flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-slate-200 border-t-[#2D5BFF]" />
        <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
          Открываем Comisio в Telegram…
        </p>
      </div>

      {/* Status note */}
      <div
        className="w-full max-w-xs rounded-xl px-4 py-3 text-left text-[12px] leading-5"
        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
      >
        <strong>TG-APP-2 Shell</strong> — аутентификация через Telegram initData будет подключена в следующем шаге (TG-APP-3).
      </div>

      {/* Fallback link */}
      <p className="mt-8 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        Уже есть аккаунт в Comisio?
      </p>
      <Link
        to="/app/dashboard"
        className="mt-2 inline-flex h-11 items-center rounded-xl bg-[#2D5BFF] px-6 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(45,91,255,0.5)]"
      >
        Открыть полную версию
      </Link>
    </div>
  )
}
