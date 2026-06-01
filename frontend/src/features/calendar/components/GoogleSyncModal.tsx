import { ModalShell } from '@/components/comisio'

interface Props { onClose: () => void }

export function GoogleSyncModal({ onClose }: Props) {
  return (
    <ModalShell
      open
      onClose={onClose}
      size="sm"
      title="Google Calendar"
      subtitle="Синхронизация календаря"
      icon={
        <span style={{
          display: 'grid', placeItems: 'center', width: '100%', height: '100%',
          background: 'linear-gradient(135deg, #4285F4 0%, #1a73e8 100%)',
          color: '#fff', borderRadius: 10,
        }}>
          <svg viewBox="0 0 24 24" fill="currentColor" style={{ width: 16, height: 16 }}>
            <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z" />
          </svg>
        </span>
      }
      footer={
        <>
          <button type="button" className="cm-action ghost" onClick={onClose}>Закрыть</button>
          <div className="cm-spacer" />
          <button type="button" className="cm-action primary" disabled>
            Подключить Google
          </button>
        </>
      }
    >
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
    </ModalShell>
  )
}
