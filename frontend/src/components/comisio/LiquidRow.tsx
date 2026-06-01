import type { CSSProperties, ReactNode } from 'react'

interface LiquidRowProps {
  children: ReactNode
  className?: string
  onClick?: () => void
  active?: boolean
  as?: 'div' | 'button' | 'li'
  style?: CSSProperties
  title?: string
}

/**
 * Thin wrapper for Comisio horizontal "row" surfaces (task row, property
 * list row, deal table row). Like `LiquidCard`, this primitive does not
 * impose visuals — callers pass through their feature-specific classes
 * (`tk-row`, `pr-row`, etc).
 *
 * Broader row unification is deferred to ARCH-REFACTOR-1F.
 */
export function LiquidRow({
  children,
  className,
  onClick,
  active,
  as = 'div',
  style,
  title,
}: LiquidRowProps) {
  const classes = ['cm-liquid-row', active ? 'is-active' : '', className]
    .filter(Boolean)
    .join(' ')

  if (as === 'button') {
    return (
      <button type="button" className={classes} onClick={onClick} style={style} title={title}>
        {children}
      </button>
    )
  }

  if (as === 'li') {
    return (
      <li className={classes} onClick={onClick} style={style} title={title}>
        {children}
      </li>
    )
  }

  return (
    <div className={classes} onClick={onClick} style={style} title={title}>
      {children}
    </div>
  )
}
