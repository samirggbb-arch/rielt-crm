import { type FormEvent, useEffect, useState } from 'react'
import { tasksApi } from '@/api/tasks'
import { localYMD } from '@/utils/date'
import type { Deal } from '@/types/deal'
import type { TaskPriority } from '@/types/task'

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Низкий' },
  { value: 'medium', label: 'Средний' },
  { value: 'high', label: 'Высокий' },
]

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

interface Props {
  dealId?: string | null
  deal?: Pick<Deal, 'title' | 'client'>
  clientId?: string | null
  clientName?: string | null
  onClose: () => void
  onCreated: () => void
}

export default function CreateTaskModal({ dealId, deal, clientId, clientName, onClose, onCreated }: Props) {
  const todayYMD = localYMD(new Date())

  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayYMD)
  const [time, setTime] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Укажите название задачи')

    const dueAt = date ? `${date}T${time || '00:00'}:00` : null

    setSaving(true)
    setError('')
    try {
      await tasksApi.create({
        title: title.trim(),
        description: notes.trim() || null,
        priority,
        dueAt,
        dealId: dealId ?? null,
        clientId: deal?.client?.id ?? clientId ?? null,
      })
      window.dispatchEvent(new Event('tasks-changed'))
      onCreated()
    } catch {
      setError('Не удалось создать задачу. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  const resolvedClientName = deal?.client?.fullName ?? clientName ?? null
  const dealTitle = deal?.title ?? null

  return (
    <div className="deal-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Создать задачу">
      <div className="deal-modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className="dm-header">
          <div className="dm-hicon">
            <Icon className="h-4 w-4">
              <path d="M9 11l3 3 8-8" />
              <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
            </Icon>
          </div>
          <div>
            <div className="dm-htitle">Создать задачу</div>
            {(dealTitle || resolvedClientName) && (
              <div className="dm-hsub">{dealTitle ?? resolvedClientName}</div>
            )}
          </div>
          <button className="dm-hclose" onClick={onClose} aria-label="Закрыть">
            <Icon><path d="M18 6L6 18M6 6l12 12" /></Icon>
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit}>
          <div className="dm-body">

            {/* Context: deal / client */}
            {(dealTitle || resolvedClientName) && (
              <div className="ss-context-grid">
                {dealTitle && (
                  <div className="ss-context-card">
                    <div className="ss-context-label">Сделка</div>
                    <div className="ss-context-value">{dealTitle}</div>
                  </div>
                )}
                {resolvedClientName && (
                  <div className="ss-context-card">
                    <div className="ss-context-label">Клиент</div>
                    <div className="ss-context-value">{resolvedClientName}</div>
                  </div>
                )}
              </div>
            )}

            {/* Task title */}
            <div className="dm-section">
              <div className="dm-section-title">Задача</div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="dm-input"
                placeholder="Например: Перезвонить покупателю"
                required
                autoFocus
              />
            </div>

            {/* Due date + time */}
            <div className="dm-section">
              <div className="dm-section-title">Срок</div>
              <div className="dm-grid dm-grid-2">
                <input
                  type="date"
                  value={date}
                  min={todayYMD}
                  onChange={(e) => setDate(e.target.value)}
                  className="dm-input"
                />
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="dm-input"
                  placeholder="--:--"
                />
              </div>
            </div>

            {/* Priority */}
            <div className="dm-section">
              <div className="dm-section-title">Приоритет</div>
              <div className="ss-result-grid">
                {PRIORITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`ss-result-pill${priority === opt.value ? ' active' : ''}`}
                    onClick={() => setPriority(opt.value)}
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
                placeholder="Контекст или следующий шаг..."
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
              <button type="submit" className="dm-btn dm-btn-primary" disabled={saving || !title.trim()}>
                {saving ? (
                  <>
                    <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Сохраняем...
                  </>
                ) : (
                  <>
                    <Icon className="h-3.5 w-3.5"><path d="M5 12l4 4 10-10" /></Icon>
                    Создать задачу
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
