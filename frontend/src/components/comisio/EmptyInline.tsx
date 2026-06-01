import type { CSSProperties, ReactNode } from 'react'

interface EmptyInlineProps {
  children: ReactNode
  className?: string
  style?: CSSProperties
}

/**
 * Compact inline "no rows / loading…" placeholder. For full empty-states
 * with icon + CTA use `<EmptyState>` from `components/EmptyState.tsx`.
 *
 * Default styling matches the muted single-line look used by
 * `pr-inline-empty` / similar inline placeholders.
 */
export function EmptyInline({ children, className, style }: EmptyInlineProps) {
  const classes = ['cm-empty-inline', className].filter(Boolean).join(' ')
  return (
    <div
      className={classes}
      style={{
        padding: '24px 16px',
        textAlign: 'center',
        fontSize: 13,
        color: 'var(--c-muted)',
        ...style,
      }}
    >
      {children}
    </div>
  )
}
