import { NavLink } from 'react-router-dom'

function SmallRosette() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id="rosG-footer" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9091F0" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="5"    r="2.4" fill="url(#rosG-footer)" />
      <circle cx="18.06" cy="8.5"  r="2.4" fill="url(#rosG-footer)" />
      <circle cx="18.06" cy="15.5" r="2.4" fill="url(#rosG-footer)" />
      <circle cx="12" cy="19"   r="2.4" fill="url(#rosG-footer)" />
      <circle cx="5.94" cy="15.5" r="2.4" fill="url(#rosG-footer)" />
      <circle cx="5.94" cy="8.5"  r="2.4" fill="url(#rosG-footer)" />
    </svg>
  )
}

export function AppFooter() {
  return (
    <footer className="app-footer px-4 md:px-6" aria-label="Подвал приложения">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">

        {/* Brand */}
        <div className="flex items-center gap-1.5">
          <SmallRosette />
          <span
            className="font-display font-bold tracking-[-0.03em]"
            style={{ fontSize: '12px', color: 'var(--c-ink-2)' }}
          >
            comisio
          </span>
          <span style={{ fontSize: '11px', color: 'var(--c-muted-2)' }}>
            · CRM для риэлторов · © 2026
          </span>
        </div>

        {/* Links */}
        <nav className="flex flex-wrap items-center gap-3" aria-label="Ссылки подвала">
          <NavLink
            to="/app/settings"
            className="app-footer-link"
            style={{ fontSize: '11px', color: 'var(--c-muted-2)' }}
          >
            Настройки
          </NavLink>
          <NavLink
            to="/app/integrations"
            className="app-footer-link"
            style={{ fontSize: '11px', color: 'var(--c-muted-2)' }}
          >
            Интеграции
          </NavLink>
          <span
            role="text"
            style={{ fontSize: '11px', color: 'var(--c-muted-2)', opacity: 0.6 }}
          >
            Поддержка
          </span>
        </nav>

      </div>
    </footer>
  )
}
