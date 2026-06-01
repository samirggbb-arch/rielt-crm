import type { CSSProperties, ReactNode } from 'react'

interface LiquidCardProps {
  children: ReactNode
  className?: string
  onClick?: () => void
  active?: boolean
  /** Render as `<article>` (default), `<div>`, or `<button>`. */
  as?: 'article' | 'div' | 'button'
  style?: CSSProperties
  title?: string
}

/**
 * Thin wrapper for Comisio "liquid glass" card surfaces. Pages that already
 * use `cl-card` / `pr-card` / `tk-row` / `dk-card` should keep their classes
 * and pass them through `className` — visuals come from those existing
 * stylesheets. This primitive standardizes the element + click semantics.
 *
 * Intentionally minimal — broader card unification is deferred to ARCH-REFACTOR-1F.
 */
export function LiquidCard({
  children,
  className,
  onClick,
  active,
  as = 'article',
  style,
  title,
}: LiquidCardProps) {
  const classes = ['cm-liquid-card', active ? 'is-active' : '', className]
    .filter(Boolean)
    .join(' ')

  if (as === 'button') {
    return (
      <button type="button" className={classes} onClick={onClick} style={style} title={title}>
        {children}
      </button>
    )
  }

  if (as === 'div') {
    return (
      <div className={classes} onClick={onClick} style={style} title={title}>
        {children}
      </div>
    )
  }

  return (
    <article className={classes} onClick={onClick} style={style} title={title}>
      {children}
    </article>
  )
}
