import type { CSSProperties } from 'react'

interface AiIconProps {
  className?: string
  style?: CSSProperties
  /** When set, renders role="img" with an accessible name; default decorative. */
  title?: string
}

/**
 * Canonical AI icon mark — filled 5-point star, single shared primitive
 * (AI-ICON-CONSISTENCY-1). Use everywhere an "AI" concept needs a visual
 * mark: InsightBanner header, Dashboard AI Command Strip, Admin AI Finance
 * nav, future AI surfaces. Container chrome (the rotating circle in
 * `.dk-ai-mark`, the accent-soft squircle in `.ai-cs-dot`, the nav-item box
 * in AdminPage) stays the caller's responsibility — this component renders
 * the icon path only so size and colour cascade from the parent (`width`/
 * `height` and `currentColor`).
 *
 * Note: the *coin* mark (🪙 in AiCoinExplain) is intentionally distinct —
 * it represents the Comisio Coins currency, not the AI agent itself.
 */
export function AiIcon({ className, style, title }: AiIconProps) {
  const a11y = title
    ? { role: 'img' as const, 'aria-label': title }
    : { 'aria-hidden': true as const }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={style} {...a11y}>
      {title ? <title>{title}</title> : null}
      <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
    </svg>
  )
}
