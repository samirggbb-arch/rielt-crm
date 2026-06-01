import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import type { Deal, DealShowing, DealShowingUpdateStatus } from '@/types/deal'
import { ModalShell } from '@/components/comisio'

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

const RESULT_TONE: Record<string, string> = {
  planned:   'cm-tone-accent',
  liked:     'cm-tone-green',
  not_liked: 'cm-tone-rose',
  thinking:  'cm-tone-amber',
  offer:     'cm-tone-accent',
  completed: 'cm-tone-green',
  cancelled: 'cm-tone-slate',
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

const HEAD_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="17" rx="2" />
    <path d="M3 9h18M8 2v4M16 2v4" />
  </svg>
)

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

  const deal = showing.deal
  const dt = new Date(showing.scheduledAt)
  const dateLabel = dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
  const timeLabel = dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  const resultTone = RESULT_TONE[showing.result] ?? RESULT_TONE.planned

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
    <ModalShell
      open
      onClose={onClose}
      size="md"
      shellStyle={{ maxWidth: 460 }}
      title={dateLabel}
      subtitle={`${timeLabel} · ${DEAL_TYPE_LABELS[deal.dealType] ?? deal.dealType}`}
      icon={HEAD_ICON}
      footer={
        <>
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
        </>
      }
    >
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
        <span
          className={`rounded-[6px] px-2.5 py-1 text-[12px] font-semibold ${resultTone}`}
          style={{ display: 'inline-block' }}
        >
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
      <div className="dm-section" style={{ marginBottom: 0 }}>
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
    </ModalShell>
  )
}
