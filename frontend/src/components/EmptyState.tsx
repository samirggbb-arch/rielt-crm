import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface Props {
  icon: ReactNode
  title: string
  text: string
  buttonText?: string
  onButtonClick?: () => void
  // Optional secondary CTA — typically a "navigate elsewhere" suggestion
  // (e.g. «Подключить Telegram» on the empty clients page). Use either
  // `secondaryHref` for an internal route or `onSecondaryClick` for a
  // handler. The text-only ghost styling intentionally de-emphasises it
  // so the primary remains the obvious next step.
  secondaryText?: string
  secondaryHref?: string
  onSecondaryClick?: () => void
}

export function EmptyState({
  icon,
  title,
  text,
  buttonText,
  onButtonClick,
  secondaryText,
  secondaryHref,
  onSecondaryClick,
}: Props) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center"
      style={{ borderColor: 'var(--c-line-strong)', background: 'var(--c-surface)' }}
    >
      <div
        className="mb-4 grid h-16 w-16 place-items-center rounded-2xl"
        style={{ background: 'var(--c-accent-soft)', color: 'var(--c-accent)' }}
      >
        {icon}
      </div>
      <h3 className="text-lg font-extrabold" style={{ color: 'var(--c-ink)' }}>{title}</h3>
      <p className="mt-2 max-w-md text-sm font-medium leading-6" style={{ color: 'var(--c-muted)' }}>{text}</p>
      {buttonText && onButtonClick && (
        <button
          type="button"
          onClick={onButtonClick}
          className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-bold text-white transition hover:opacity-90 active:scale-[0.98]"
          style={{
            background: 'linear-gradient(180deg, var(--c-accent), #6366F1)',
            boxShadow: '0 4px 14px -4px var(--c-accent-glow)',
          }}
        >
          {buttonText}
        </button>
      )}
      {secondaryText && (secondaryHref || onSecondaryClick) && (
        secondaryHref ? (
          <Link
            to={secondaryHref}
            className="mt-3 text-sm font-semibold underline-offset-2 hover:underline"
            style={{ color: 'var(--c-accent)' }}
          >
            {secondaryText}
          </Link>
        ) : (
          <button
            type="button"
            onClick={onSecondaryClick}
            className="mt-3 text-sm font-semibold underline-offset-2 hover:underline"
            style={{ color: 'var(--c-accent)' }}
          >
            {secondaryText}
          </button>
        )
      )}
    </div>
  )
}

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" className="h-8 w-8" aria-hidden="true">
      {children}
    </svg>
  )
}

export const EmptyIcons = {
  clients: (
    <Svg>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    </Svg>
  ),
  deals: (
    <Svg>
      <path d="M17 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16l4-4h10a2 2 0 0 0 2-2v-2" />
      <path d="m16 16 2 2 4-4" />
    </Svg>
  ),
  properties: (
    <Svg>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h14V9.5" />
      <path d="M9 20v-6h6v6" />
    </Svg>
  ),
  tasks: (
    <Svg>
      <path d="M9 11l3 3 8-8" />
      <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" />
    </Svg>
  ),
  calendar: (
    <Svg>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M3 9h18M8 2v4M16 2v4" />
    </Svg>
  ),
}
