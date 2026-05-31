import type { ReactNode } from 'react'

interface PageHeadProps {
  crumbs?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}

/**
 * Shared Comisio 2.0 page header.
 *
 * Renders the same structure used across `/app/*` pages:
 *   .dk-page-head
 *     .dk-page-crumbs           ← crumbs ("CRM › Клиенты")
 *     .dk-page-title-row
 *       h1.dk-page-h1           ← title
 *       p (subtitle, optional)
 *       slot (actions)          ← right-side cluster
 *
 * Styling is intentionally driven by existing dk-* CSS classes in index.css.
 * Do not introduce new class names here.
 */
export function PageHead({ crumbs, title, subtitle, actions, className }: PageHeadProps) {
  return (
    <div className={`dk-page-head${className ? ' ' + className : ''}`}>
      {crumbs ? <div className="dk-page-crumbs">{crumbs}</div> : null}
      <div className="dk-page-title-row">
        <div>
          <h1 className="dk-page-h1">{title}</h1>
          {subtitle ? (
            <p style={{ marginTop: 6, fontSize: 13, color: 'var(--c-muted)', maxWidth: 560 }}>{subtitle}</p>
          ) : null}
        </div>
        {actions ?? null}
      </div>
    </div>
  )
}
