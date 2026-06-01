import type { ReactNode } from 'react'

export type NoticeBannerTone = 'ok' | 'err'

interface NoticeBannerProps {
  /** Visual tone — maps to existing `.cl-notice-ok` / `.cl-notice-err`. */
  tone: NoticeBannerTone
  children: ReactNode
  /** Optional trailing action (close button, retry link). Right-aligned. */
  action?: ReactNode
  className?: string
}

/**
 * Inline page-level notice. Wraps the recurring `.cl-notice .cl-notice-{ok|err}`
 * markup used on Clients/Tasks/Properties/Settings/Integrations pages.
 *
 * The CSS lives in `index.css` (legacy `cl-*` layer) — this primitive does
 * not introduce a new visual style. It accepts an `action` slot for the
 * "dismiss ✕" or "Повторить" patterns that vary per page.
 */
export function NoticeBanner({ tone, children, action, className }: NoticeBannerProps) {
  const toneClass = tone === 'ok' ? 'cl-notice-ok' : 'cl-notice-err'
  const classes = ['cl-notice', toneClass, className].filter(Boolean).join(' ')
  return (
    <div className={classes}>
      <span>{children}</span>
      {action}
    </div>
  )
}
