import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import type { Deal, DealShowing, DealShowingUpdateStatus } from '@/types/deal'

type ExtendedShowing = DealShowing & { deal: Deal }

const RESULT_LABELS: Record<string, string> = {
  planned:   'Запланирован',
  liked:     'Понравилось',
  not_liked: 'Не подошло',
  thinking:  'Думает',
  offer:     'Офер',
  completed: 'Проведён',
  cancelled: 'Отменён',
}

const RESULT_COLORS: Record<string, { bg: string; color: string }> = {
  planned:   { bg: 'var(--c-accent-soft)', color: 'var(--c-accent)' },
  liked:     { bg: '#D1FAE5',              color: '#059669' },
  not_liked: { bg: 'var(--c-rose-soft)',   color: 'var(--c-rose)' },
  thinking:  { bg: 'var(--c-amber-soft)',  color: 'var(--c-amber)' },
  offer:     { bg: 'var(--c-accent-soft)', color: 'var(--c-accent)' },
  completed: { bg: '#D1FAE5',              color: '#059669' },
  cancelled: { bg: 'var(--c-surface-2)',   color: 'var(--c-muted)' },
}

const UPDATE_OPTIONS: { value: DealShowingUpdateStatus; label: string }[] = [
  { value: 'planned',   label: 'Запланирован' },
  { value: 'completed', label: 'Проведён' },
  { value: 'cancelled', label: 'Отменён' },
]

const DEAL_TYPE_LABELS: Record<string, string> = {
  purchase:  'Покупка',
  sale:      'Продажа',
  rent:      'Аренда',
  commercial: 'Коммерция',
}

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

interface Props {
  showing: ExtendedShowing
  onClose: () => void
  onUpdated: () => void
}

export default function ShowingQuickView({ showing, onClose, onUpdated }: Props) {
  const navigate = useNavigate()
  const [selectedResult, setSelectedResult] = useState<DealShowingUpdateStatus>('planned')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const deal = showing.deal
  const dt = new Date(showing.scheduledAt)
  const dateLabel = dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
  const timeLabel = dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  const resultStyle = RESULT_COLORS[showing.result] ?? RESULT_COLORS.planned

  async function handleUpdate() {
    setSaving(true)
    setError('')
    try {
      await dealsApi.updateShowing(showing.dealId, showing.id, selectedResult)
      setSaved(true)
      onUpdated()
      setTimeout(onClose, 600)
    } catch {
      setError('Не удалось обновить показ')
      setSaving(false)
    }
  }

  return (
    <div
      className="deal-modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Показ"
    >
      <div
        className="deal-modal"
        style={{ maxWidth: 460 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="dm-header">
          <div className="dm-hicon">
            <Icon className="h-4 w-4">
              <rect x="3" y="4" width="18" height="17" rx="2" />
              <path d="M3 9h18M8 2v4M16 2v4" />
            </Icon>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dm-htitle">{dateLabel}</div>
            <div className="dm-hsub">{timeLabel} · {DEAL_TYPE_LABELS[deal.dealType] ?? deal.dealType}</div>
          </div>
          <button className="dm-hclose" onClick={onClose} aria-label="Закрыть">
            <Icon><path d="M18 6L6 18M6 6l12 12" /></Icon>
          </button>
        </div>

        {/* Body */}
        <div className="dm-body">

          {/* Deal + Client + Property */}
          <div className="dm-section">
            <div className="dm-section-title">Сделка</div>
            <div className="dv-info-grid">
              <div className="dv-info-row">
                <div className="dv-info-label">Название</div>
                <div className="dv-info-value">
                  {deal.title || `${DEAL_TYPE_LABELS[deal.dealType] ?? deal.dealType} · ${deal.client?.fullName ?? '—'}`}
                </div>
              </div>
              {deal.client && (
                <div className="dv-info-row">
                  <div className="dv-info-label">Клиент</div>
                  <div className="dv-info-value">{deal.client.fullName}</div>
                </div>
              )}
              {deal.property?.address && (
                <div className="dv-info-row">
                  <div className="dv-info-label">Объект</div>
                  <div className="dv-info-value">{deal.property.address}</div>
                </div>
              )}
            </div>
          </div>

          {/* Current result */}
          <div className="dm-section">
            <div className="dm-section-title">Текущий статус</div>
            <span style={{
              display: 'inline-block',
              padding: '4px 10px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 600,
              background: resultStyle.bg,
              color: resultStyle.color,
            }}>
              {RESULT_LABELS[showing.result] ?? showing.result}
            </span>
          </div>

          {/* Notes */}
          {showing.notes && (
            <div className="dm-section">
              <div className="dm-section-title">Заметки</div>
              <div className="dv-notes-text">{showing.notes}</div>
            </div>
          )}

          {/* Update result */}
          <div className="dm-section">
            <div className="dm-section-title">Обновить статус</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {UPDATE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSelectedResult(opt.value)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 500,
                    border: selectedResult === opt.value
                      ? '1.5px solid var(--c-accent)'
                      : '1px solid var(--c-line-2)',
                    background: selectedResult === opt.value ? 'var(--c-accent-soft)' : 'var(--c-surface-2)',
                    color: selectedResult === opt.value ? 'var(--c-accent)' : 'var(--c-ink-2)',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {error && (
              <div style={{ marginTop: 8, fontSize: 12, color: 'var(--c-rose)' }}>{error}</div>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="dm-footer">
          <div style={{ display: 'flex', gap: 8, width: '100%', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
              Закрыть
            </button>
            <button
              type="button"
              className="dm-btn dm-btn-ghost"
              onClick={handleUpdate}
              disabled={saving || saved}
              style={{ borderColor: 'var(--c-line-2)' }}
            >
              {saved ? '✓ Сохранено' : saving ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button
              type="button"
              className="dv-open-btn"
              style={{ marginLeft: 'auto' }}
              onClick={() => { onClose(); navigate(`/app/deals/${deal.id}`) }}
            >
              К сделке →
            </button>
          </div>
        </div>

      </div>
    </div>
  )
}
