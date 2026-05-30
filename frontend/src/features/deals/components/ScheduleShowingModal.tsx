import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { dealsApi } from '@/api/deals'
import { toUTC } from '@/utils/date'
import { localYMD } from '@/utils/date'
import type { Deal, DealShowingResult } from '@/types/deal'

const TIME_SLOTS = [
  '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00',
  '17:00', '18:00', '19:00', '20:00',
]

const RESULT_OPTIONS: { value: DealShowingResult; label: string }[] = [
  { value: 'planned', label: 'Запланирован' },
  { value: 'liked', label: 'Понравилось' },
  { value: 'not_liked', label: 'Не подошло' },
  { value: 'thinking', label: 'Думает' },
  { value: 'offer', label: 'Офер' },
]

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

interface Props {
  dealId: string
  deal?: Pick<Deal, 'title' | 'client' | 'property'>
  onClose: () => void
  onCreated: () => void
}

export default function ScheduleShowingModal({ dealId, deal, onClose, onCreated }: Props) {
  const todayYMD = localYMD(new Date())

  const [date, setDate] = useState(todayYMD)
  const [selectedSlot, setSelectedSlot] = useState('10:00')
  const [customTime, setCustomTime] = useState('')
  const [result, setResult] = useState<DealShowingResult>('planned')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const effectiveTime = customTime.trim() || selectedSlot

  const handleSlotClick = useCallback((slot: string) => {
    setSelectedSlot(slot)
    setCustomTime('')
  }, [])

  const handleCustomTimeChange = useCallback((val: string) => {
    setCustomTime(val)
    setSelectedSlot('')
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!date) return setError('Укажите дату показа')
    if (!effectiveTime) return setError('Укажите время показа')

    const localDT = `${date}T${effectiveTime}`
    setSaving(true)
    setError('')
    try {
      await dealsApi.createShowing(dealId, {
        scheduledAt: toUTC(localDT),
        result,
        notes: notes.trim() || null,
      })
      onCreated()
    } catch {
      setError('Не удалось создать показ. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  const clientName = deal?.client?.fullName ?? null
  const clientPhone = deal?.client?.phone ?? null
  const propertyAddress = deal?.property?.address ?? null
  const dealTitle = deal?.title ?? null

  return (
    <div className="deal-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Назначить показ">
      <div className="deal-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className="dm-header">
          <div className="dm-hicon">
            <Icon className="h-4 w-4">
              <rect x="3" y="4" width="18" height="17" rx="2" />
              <path d="M3 9h18M8 2v4M16 2v4" />
            </Icon>
          </div>
          <div>
            <div className="dm-htitle">Назначить показ</div>
            {(clientName || dealTitle) && (
              <div className="dm-hsub">
                {dealTitle ?? clientName}
              </div>
            )}
          </div>
          <button className="dm-hclose" onClick={onClose} aria-label="Закрыть">
            <Icon><path d="M18 6L6 18M6 6l12 12" /></Icon>
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit}>
          <div className="dm-body">

            {/* Context: client + property */}
            {(clientName || propertyAddress) && (
              <div className="ss-context-grid">
                {clientName && (
                  <div className="ss-context-card">
                    <div className="ss-context-label">Клиент</div>
                    <div className="ss-context-value">{clientName}</div>
                    {clientPhone && <div className="ss-context-sub">{clientPhone}</div>}
                  </div>
                )}
                {propertyAddress && (
                  <div className="ss-context-card">
                    <div className="ss-context-label">Объект</div>
                    <div className="ss-context-value">{propertyAddress}</div>
                  </div>
                )}
              </div>
            )}

            {/* Date */}
            <div className="dm-section">
              <div className="dm-section-title">Дата</div>
              <input
                type="date"
                value={date}
                min={todayYMD}
                onChange={(e) => setDate(e.target.value)}
                className="dm-input"
                required
              />
            </div>

            {/* Time slots */}
            <div className="dm-section">
              <div className="dm-section-title">Время</div>
              <div className="ss-slots-grid">
                {TIME_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    className={`ss-slot${selectedSlot === slot && !customTime ? ' active' : ''}`}
                    onClick={() => handleSlotClick(slot)}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 10 }}>
                <label style={{ fontSize: 11, color: 'var(--c-muted)', display: 'block', marginBottom: 5 }}>
                  Другое время
                </label>
                <input
                  type="time"
                  value={customTime}
                  onChange={(e) => handleCustomTimeChange(e.target.value)}
                  className="dm-input"
                  style={{ maxWidth: 140 }}
                  placeholder="--:--"
                />
              </div>
            </div>

            {/* Status */}
            <div className="dm-section">
              <div className="dm-section-title">Статус</div>
              <div className="ss-result-grid">
                {RESULT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`ss-result-pill${result === opt.value ? ' active' : ''}`}
                    onClick={() => setResult(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div className="dm-section" style={{ marginBottom: 0 }}>
              <div className="dm-section-title">Заметка</div>
              <textarea
                className="dm-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Дополнительные детали — адрес встречи, особенности объекта..."
                rows={3}
              />
            </div>

            {error && <div className="dm-error">{error}</div>}
          </div>

          {/* Footer */}
          <div className="dm-footer">
            <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose} disabled={saving}>
              Отмена
            </button>
            <div className="dm-footer-right">
              <button type="submit" className="dm-btn dm-btn-primary" disabled={saving || !date || !effectiveTime}>
                {saving ? (
                  <>
                    <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Сохраняем...
                  </>
                ) : (
                  <>
                    <Icon className="h-3.5 w-3.5"><path d="M20 20v-5h-5M4 4v5h5M20 4l-4 4-4-4M4 20l4-4 4 4" /></Icon>
                    Назначить показ
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  )
}
