import { NavLink } from 'react-router-dom'

function SmallRosette() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id="rosG-footer" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9091F0" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      <circle cx="12"    cy="5"    r="2.4" fill="url(#rosG-footer)" />
      <circle cx="18.06" cy="8.5"  r="2.4" fill="url(#rosG-footer)" />
      <circle cx="18.06" cy="15.5" r="2.4" fill="url(#rosG-footer)" />
      <circle cx="12"    cy="19"   r="2.4" fill="url(#rosG-footer)" />
      <circle cx="5.94"  cy="15.5" r="2.4" fill="url(#rosG-footer)" />
      <circle cx="5.94"  cy="8.5"  r="2.4" fill="url(#rosG-footer)" />
    </svg>
  )
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

export function AppFooter() {
  return (
    <footer className="app-footer" aria-label="Подвал приложения">
      <div className="app-footer-shell">

        {/* Brand */}
        <div className="app-footer-brand">
          <SmallRosette />
          <span className="font-display app-footer-wordmark">comisio</span>
          <span className="app-footer-sep" aria-hidden="true">·</span>
          <span className="app-footer-descriptor">CRM для риэлторов</span>
          <span className="app-footer-sep" aria-hidden="true">·</span>
          <span className="app-footer-descriptor">© 2026</span>
        </div>

        {/* Right: nav links + scroll-to-top */}
        <div className="app-footer-right">
          <nav className="app-footer-nav" aria-label="Ссылки подвала">
            <NavLink to="/app/settings"     className="app-footer-link">Настройки</NavLink>
            <NavLink to="/app/integrations" className="app-footer-link">Интеграции</NavLink>
            <span className="app-footer-static" aria-hidden="true">Поддержка</span>
          </nav>

          <div className="app-footer-vdivider" aria-hidden="true" />

          <button
            type="button"
            className="app-footer-top-btn"
            onClick={scrollToTop}
            aria-label="Наверх"
            title="Наверх"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>

      </div>
    </footer>
  )
}
