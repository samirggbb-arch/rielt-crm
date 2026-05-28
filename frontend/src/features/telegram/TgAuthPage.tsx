import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready(): void
        expand(): void
        initData: string
        close(): void
        platform?: string
        version?: string
      }
    }
  }
}

type AuthState = 'loading' | 'not_in_telegram' | 'error'

interface Diag {
  hasTelegram: boolean
  hasWebApp: boolean
  hasInitData: boolean
  platform: string
  version: string
}

const LOGO_SVG = (
  <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8" aria-hidden="true">
    <rect x="4" y="8" width="11" height="16" rx="2" fill="white" fillOpacity="0.9" />
    <rect x="17" y="8" width="11" height="9" rx="2" fill="white" fillOpacity="0.55" />
    <rect x="17" y="19" width="11" height="5" rx="2" fill="white" fillOpacity="0.55" />
  </svg>
)

function DiagBlock({ diag }: { diag: Diag }) {
  return (
    <div
      className="mt-4 w-full max-w-xs rounded-xl px-4 py-3 text-left font-mono text-[11px] leading-5"
      style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', border: '1px solid var(--border-default)' }}
    >
      <div className="mb-1 font-sans text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>
        diagnostics
      </div>
      <div>window.Telegram: <span style={{ color: diag.hasTelegram ? '#22c55e' : '#ef4444' }}>{diag.hasTelegram ? 'found' : 'missing'}</span></div>
      <div>WebApp: <span style={{ color: diag.hasWebApp ? '#22c55e' : '#ef4444' }}>{diag.hasWebApp ? 'found' : 'missing'}</span></div>
      <div>initData: <span style={{ color: diag.hasInitData ? '#22c55e' : '#ef4444' }}>{diag.hasInitData ? 'present' : 'empty'}</span></div>
      {diag.platform ? <div>platform: {diag.platform}</div> : null}
      {diag.version ? <div>version: {diag.version}</div> : null}
    </div>
  )
}

export default function TgAuthPage() {
  const [state, setState] = useState<AuthState>('loading')
  const [diag, setDiag] = useState<Diag>({ hasTelegram: false, hasWebApp: false, hasInitData: false, platform: '', version: '' })
  const navigate = useNavigate()
  const setAuth = useAuthStore((s) => s.setAuth)

  useEffect(() => {
    const tgObj = window.Telegram
    const tg = tgObj?.WebApp

    const snapshot: Diag = {
      hasTelegram: !!tgObj,
      hasWebApp: !!tg,
      hasInitData: !!(tg?.initData),
      platform: tg?.platform ?? '',
      version: tg?.version ?? '',
    }
    setDiag(snapshot)

    if (!tg || !tg.initData) {
      setState('not_in_telegram')
      return
    }

    tg.ready()
    tg.expand()

    const initData = tg.initData

    fetch('/api/auth/telegram-miniapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ initData }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { userId?: string; email?: string; fullName?: string; error?: string }
        if (res.ok && data.userId && data.email) {
          setAuth({ id: data.userId, fullName: data.fullName ?? '', email: data.email })
          navigate('/tg/dashboard', { replace: true })
          return
        }
        if (res.status === 404 && data.error === 'TELEGRAM_NOT_LINKED') {
          navigate('/tg/not-linked', { replace: true })
          return
        }
        setState('error')
      })
      .catch(() => setState('error'))
  }, [navigate, setAuth])

  if (state === 'not_in_telegram') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2D5BFF] shadow-[0_8px_24px_-8px_rgba(45,91,255,0.55)]">
          {LOGO_SVG}
        </div>
        <h1 className="font-display text-[26px] font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Comisio
        </h1>
        <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          AI-штаб частного риэлтора по аренде
        </p>

        <div
          className="mt-8 w-full max-w-xs rounded-xl px-4 py-4 text-left text-[14px] leading-6"
          style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-default)' }}
        >
          <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>Откройте через Telegram-бота</p>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Откройте Comisio через Telegram-бота, чтобы войти в Mini App.
          </p>
        </div>

        <DiagBlock diag={diag} />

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

  if (state === 'error') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2D5BFF] shadow-[0_8px_24px_-8px_rgba(45,91,255,0.55)]">
          {LOGO_SVG}
        </div>
        <h1 className="font-display text-[26px] font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Comisio
        </h1>

        <div
          className="mt-8 w-full max-w-xs rounded-xl px-4 py-4 text-left text-[14px] leading-6"
          style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-default)' }}
        >
          <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>Не удалось войти</p>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Не удалось подтвердить вход через Telegram. Закройте Mini App и откройте его заново из бота.
          </p>
        </div>

        <DiagBlock diag={diag} />

        <button
          type="button"
          onClick={() => window.Telegram?.WebApp?.close()}
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#2D5BFF] px-6 text-[14px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(45,91,255,0.5)]"
        >
          Закрыть Mini App
        </button>
      </div>
    )
  }

  // loading state
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2D5BFF] shadow-[0_8px_24px_-8px_rgba(45,91,255,0.55)]">
        {LOGO_SVG}
      </div>
      <h1 className="font-display text-[26px] font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
        Comisio
      </h1>
      <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        AI-штаб частного риэлтора по аренде
      </p>

      <div className="my-8 flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-slate-200 border-t-[#2D5BFF]" />
        <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
          Входим через Telegram…
        </p>
      </div>
    </div>
  )
}
