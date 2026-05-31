import { useEffect, useState } from 'react'
import { tasksApi } from '@/api/tasks'
import { getApiErrorMessage } from '@/api/errors'
import { toUTC } from '@/utils/date'

interface Props {
  defaultDate: string   // YYYY-MM-DD
  defaultTime?: string  // HH:MM
  onCreated: () => void
  onClose: () => void
}

const PRIORITY_OPTIONS = [
  { value: 'low',    label: 'Низкий' },
  { value: 'medium', label: 'Средний' },
  { value: 'high',   label: 'Высокий' },
]

export function CreateEventModal({ defaultDate, defaultTime, onCreated, onClose }: Props) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [time, setTime] = useState(defaultTime ?? '')
  const [priority, setPriority] = useState('medium')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) { setError('Введите название'); return }
    if (!date) { setError('Укажите дату'); return }

    setSaving(true)
    setError('')

    const dueAt = time ? toUTC(`${date}T${time}`) : `${date}T00:00:00`

    try {
      await tasksApi.create({
        title: title.trim(),
        description: description.trim() || null,
        priority: priority as 'low' | 'medium' | 'high',
        status: 'open',
        dueAt,
        clientId: null,
        dealId: null,
      })
      onCreated()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Ошибка создания события'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="cm-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Новая задача">
      <div className="cm-shell" onClick={(e) => e.stopPropagation()}>
        <div className="cm-shell-head">
          <div className="cm-shell-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 11l3 3 8-8" />
              <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
            </svg>
          </div>
          <div>
            <div className="cm-shell-title">Новая задача</div>
            <div className="cm-shell-sub">Появится в задачах и календаре</div>
          </div>
          <button type="button" className="cm-shell-close" onClick={onClose} aria-label="Закрыть">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="cm-shell-body">
            <div className="cm-field">
              <label className="cm-label">Название задачи *</label>
              <input
                autoFocus
                type="text"
                className="cm-input"
                placeholder="Например: Перезвонить покупателю"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="cm-grid cm-grid-2">
              <div className="cm-field">
                <label className="cm-label">Дата</label>
                <input type="date" className="cm-input" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="cm-field">
                <label className="cm-label">Время</label>
                <input type="time" className="cm-input" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
            </div>

            <div className="cm-field">
              <label className="cm-label">Приоритет</label>
              <select className="cm-select" value={priority} onChange={(e) => setPriority(e.target.value)}>
                {PRIORITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>

            <div className="cm-field">
              <label className="cm-label">Описание</label>
              <textarea
                rows={3}
                className="cm-textarea"
                placeholder="Контекст или следующий шаг"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {error && <p className="cm-inline-note">{error}</p>}
          </div>

          <div className="cm-shell-footer">
            <button type="button" className="cm-action ghost" onClick={onClose} disabled={saving}>Отмена</button>
            <div className="cm-spacer" />
            <button type="submit" className="cm-action primary" disabled={saving || !title.trim()}>
              {saving ? 'Создаём…' : 'Создать'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
