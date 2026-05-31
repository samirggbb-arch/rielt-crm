import { useEffect } from 'react'

interface Props { onClose: () => void }

export function GoogleSyncModal({ onClose }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="cm-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Google Calendar">
      <div className="cm-shell sm" onClick={(e) => e.stopPropagation()}>
        <div className="cm-shell-head">
          <div
            className="cm-shell-icon"
            aria-hidden="true"
            style={{ background: 'linear-gradient(135deg, #4285F4 0%, #1a73e8 100%)', color: '#fff' }}
          >
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z" />
            </svg>
          </div>
          <div>
            <div className="cm-shell-title">Google Calendar</div>
            <div className="cm-shell-sub">Синхронизация календаря</div>
          </div>
          <button type="button" className="cm-shell-close" onClick={onClose} aria-label="Закрыть">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="cm-shell-body">
          <div className="cm-info-card is-warn">
            <div className="cm-info-title">Скоро будет доступно</div>
            <div>Синхронизация с Google Calendar в разработке и появится в следующем обновлении.</div>
          </div>

          <p style={{ fontSize: 12.5, color: 'var(--c-muted)', fontWeight: 600 }}>
            После подключения будут доступны:
          </p>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              'Двусторонняя синхронизация задач',
              'Импорт событий из Google Calendar',
              'Уведомления в Google Meet / Gmail',
              'Синхронизация показов объектов',
            ].map((item) => (
              <li key={item} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--c-ink-2)' }}>
                <span
                  style={{
                    width: 18, height: 18, display: 'grid', placeItems: 'center',
                    borderRadius: '50%', background: 'var(--c-accent-soft)', color: 'var(--c-accent)',
                    fontSize: 10, fontWeight: 800, flexShrink: 0,
                  }}
                  aria-hidden="true"
                >✓</span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="cm-shell-footer">
          <button type="button" className="cm-action ghost" onClick={onClose}>Закрыть</button>
          <div className="cm-spacer" />
          <button type="button" className="cm-action primary" disabled>
            Подключить Google
          </button>
        </div>
      </div>
    </div>
  )
}
