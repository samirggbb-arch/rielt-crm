import type { ReactNode } from 'react'

interface InsightBannerProps {
  /** Strong-styled prefix, default "AI ·" */
  label?: ReactNode
  /** Body text or nodes shown after the label. */
  children?: ReactNode
  /** Optional pill action area (right side). Accepts <button class="dk-ai-pill"> or any nodes. */
  actions?: ReactNode
  className?: string
}

/**
 * Shared AI / system insight banner used at the top of each page after the KPI strip.
 *
 * Renders the same .dk-ai-banner markup with rotating mark, label and pills slot.
 * Copy and pill actions stay the responsibility of the calling page.
 */
export function InsightBanner({ label = 'AI ·', children, actions, className }: InsightBannerProps) {
  return (
    <div className={`dk-ai-banner${className ? ' ' + className : ''}`}>
      <span className="dk-ai-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
        </svg>
      </span>
      <span className="dk-ai-text">
        <strong>{label}</strong>{children !== undefined && children !== null ? <> {children}</> : null}
      </span>
      {actions ? <div className="dk-ai-pills">{actions}</div> : null}
    </div>
  )
}
