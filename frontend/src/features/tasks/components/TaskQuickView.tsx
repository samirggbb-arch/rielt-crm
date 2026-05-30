import { type FormEvent, useEffect, useState } from 'react'
import { tasksApi } from '@/api/tasks'
import type { Task, TaskPriority, TaskStatus } from '@/types/task'

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Низкий' },
  { value: 'medium', label: 'Средний' },
  { value: 'high', label: 'Высокий' },
]

const STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  done: 'Готово',
  cancelled: 'Отменена',
}

const STATUS_CSS: Record<TaskStatus, { bg: string; color: string }> = {
  open:        { bg: 'var(--c-accent-soft)', color: 'var(--c-accent)' },
  in_progress: { bg: 'var(--c-amber-soft)',  color: 'var(--c-amber)' },
  done:        { bg: '#D1FAE5',              color: '#059669' },
  cancelled:   { bg: 'var(--c-surface-2)',   color: 'var(--c-muted)' },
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
  task: Task
  onClose: () => void
  onUpdated: (task: Task) => void
}

export default function TaskQuickView({ task, onClose, onUpdated }: Props) {
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description ?? '')
  const [priority, setPriority] = useState<TaskPriority>(task.priority)
  const [date, setDate] = useState(task.dueAt ? task.dueAt.slice(0, 10) : '')
  const [time, setTime] = useState(() => {
    if (!task.dueAt || task.dueAt.includes('T00:00:00')) return ''
    return task.dueAt.slice(11, 16)
  })
  const [status, setStatus] = useState<TaskStatus>(task.status)
  const [saving, setSaving] = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)
  const [error, setError] = useState('')

  const isDirty =
    title.trim() !== task.title ||
    (description.trim() || null) !== task.description ||
    priority !== task.priority ||
    date !== (task.dueAt ? task.dueAt.slice(0, 10) : '') ||
    time !== (task.dueAt && !task.dueAt.includes('T00:00:00') ? task.dueAt.slice(11, 16) : '')

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Укажите название задачи')
    setSaving(true)
    setError('')
    const dueAt = date ? `${date}T${time || '00:00'}:00` : null
    try {
      const updated = await tasksApi.update(task.id, {
        title: title.trim(),
        description: description.trim() || null,
        priority,
        dueAt,
      })
      window.dispatchEvent(new Event('tasks-changed'))
      onUpdated(updated)
    } catch {
      setError('Не удалось сохранить изменения')
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus() {
    const nextStatus: TaskStatus = status === 'done' ? 'open' : 'done'
    setStatusSaving(true)
    setError('')
    try {
      const updated = await tasksApi.updateStatus(task.id, nextStatus)
      setStatus(updated.status)
      window.dispatchEvent(new Event('tasks-changed'))
      onUpdated(updated)
    } catch {
      setError('Не удалось изменить статус')
    } finally {
      setStatusSaving(false)
    }
  }

  const isDone = status === 'done'
  const statusStyle = STATUS_CSS[status]

  return (
    <div className="deal-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Задача">
      <div className="deal-modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="dm-header">
          <div className="dm-hicon">
            <Icon className="h-4 w-4">
              <path d="M9 11l3 3 8-8" />
              <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
            </Icon>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dm-htitle">Задача</div>
            <div style={{ marginTop: 5 }}>
              <span
                className="rounded-[5px] px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: statusStyle.bg, color: statusStyle.color }}
              >
                {STATUS_LABELS[status]}
              </span>
            </div>
          </div>
          <button className="dm-hclose" onClick={onClose} aria-label="Закрыть">
            <Icon><path d="M18 6L6 18M6 6l12 12" /></Icon>
          </button>
        </div>

        {/* Body */}
        <form id="tqv-form" onSubmit={handleSave}>
          <div className="dm-body">

            {/* Title */}
            <div className="dm-section">
              <div className="dm-section-title">Задача</div>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="dm-input"
                style={isDone ? { color: 'var(--c-muted-2)', textDecoration: 'line-through' } : undefined}
                placeholder="Название задачи"
                required
              />
            </div>

            {/* Description */}
            <div className="dm-section">
              <div className="dm-section-title">Заметка</div>
              <textarea
                className="dm-input"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Контекст или следующий шаг..."
                rows={3}
              />
            </div>

            {/* Due date + time */}
            <div className="dm-section">
              <div className="dm-section-title">Срок</div>
              <div className="dm-grid dm-grid-2">
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="dm-input"
                />
                <input
                  type="time"
                  value={time}
                  onChange={e => setTime(e.target.value)}
                  className="dm-input"
                  placeholder="--:--"
                />
              </div>
            </div>

            {/* Priority */}
            <div className="dm-section">
              <div className="dm-section-title">Приоритет</div>
              <div className="ss-result-grid">
                {PRIORITY_OPTIONS.map(opt => (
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

            {/* Context: client / deal */}
            {(task.client || task.deal) && (
              <div className="ss-context-grid" style={{ marginBottom: 0 }}>
                {task.client && (
                  <div className="ss-context-card">
                    <div className="ss-context-label">Клиент</div>
                    <div className="ss-context-value">{task.client.fullName}</div>
                  </div>
                )}
                {task.deal && (
                  <div className="ss-context-card">
                    <div className="ss-context-label">Сделка</div>
                    <div className="ss-context-value">
                      {new Intl.NumberFormat('ru-RU', {
                        style: 'currency', currency: 'RUB', maximumFractionDigits: 0,
                      }).format(task.deal.amount)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && <div className="dm-error">{error}</div>}
          </div>

          {/* Footer */}
          <div className="dm-footer">
            <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
              Закрыть
            </button>
            <div className="dm-footer-right">
              <button
                type="button"
                className="dm-btn dm-btn-ghost"
                onClick={toggleStatus}
                disabled={statusSaving}
              >
                {statusSaving ? (
                  <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : isDone ? (
                  <Icon className="h-3.5 w-3.5">
                    <path d="M1 4v6h6" /><path d="M3.51 15a9 9 0 1 0 .49-4.5" />
                  </Icon>
                ) : (
                  <Icon className="h-3.5 w-3.5"><path d="M5 12l4 4 10-10" /></Icon>
                )}
                {isDone ? 'Вернуть в работу' : 'Готово'}
              </button>
              {isDirty && (
                <button
                  type="submit"
                  form="tqv-form"
                  className="dm-btn dm-btn-primary"
                  disabled={saving || !title.trim()}
                >
                  {saving ? (
                    <>
                      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Сохраняем...
                    </>
                  ) : (
                    <>
                      <Icon className="h-3.5 w-3.5">
                        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                        <path d="M17 21v-8H7v8M7 3v5h8" />
                      </Icon>
                      Сохранить
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
