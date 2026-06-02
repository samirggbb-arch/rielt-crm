import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import type { AppModules } from '@/types/settings'

export type MobileMoreSheetProps = {
  open: boolean
  onClose: () => void
  onSearch: () => void
  modules: AppModules
  initials: string
  avatarUrl?: string
  displayName: string
  email: string
  onLogout: () => void
}

export function MobileMoreSheet({ open, onClose, onSearch, modules, initials, avatarUrl, displayName, email, onLogout }: MobileMoreSheetProps) {
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <div className="mms-backdrop lg:hidden" onClick={onClose} aria-hidden="true" />
      <div className="mms-sheet lg:hidden" role="dialog" aria-modal="true" aria-label="Дополнительное меню">
        <div className="mms-handle" />
        <div className="mms-grid">
          {modules.properties && (
            <NavLink to="/app/properties" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10z" />
              </svg>
              <span className="mms-tile-label">Объекты</span>
            </NavLink>
          )}
          {modules.calendar && (
            <NavLink to="/app/calendar" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <rect x="3" y="4" width="18" height="17" rx="2" />
                <path d="M3 9h18M8 2v4M16 2v4" />
              </svg>
              <span className="mms-tile-label">Календарь</span>
            </NavLink>
          )}
          {modules.reports && (
            <NavLink to="/app/reports" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <path d="M3 17l6-6 4 4 8-9" />
                <path d="M14 6h7v7" />
              </svg>
              <span className="mms-tile-label">Отчёты</span>
            </NavLink>
          )}
          {modules.integrations && (
            <NavLink to="/app/integrations" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
                <path d="M21 4L3 11l7 3 3 7 8-17z" />
              </svg>
              <span className="mms-tile-label">Интеграции</span>
            </NavLink>
          )}
          <NavLink to="/app/settings" onClick={onClose} className={({ isActive }) => isActive ? 'mms-tile active' : 'mms-tile'}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
            <span className="mms-tile-label">Настройки</span>
          </NavLink>
          <button type="button" onClick={() => { onClose(); onSearch() }} className="mms-tile">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mms-tile-icon" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span className="mms-tile-label">Поиск</span>
          </button>
        </div>
        <div className="mms-user-row">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="mms-avatar-img" />
          ) : (
            <span className="mms-avatar">{initials}</span>
          )}
          <div className="mms-user-info">
            <strong className="mms-user-name">{displayName}</strong>
            <span className="mms-user-email">{email}</span>
          </div>
          <button type="button" onClick={onLogout} className="mms-logout-btn">Выйти</button>
        </div>
      </div>
    </>
  )
}
