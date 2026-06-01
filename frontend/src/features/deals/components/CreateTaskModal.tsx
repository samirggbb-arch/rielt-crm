import { type FormEvent, useState } from 'react'
import { tasksApi } from '@/api/tasks'
import { localYMD } from '@/utils/date'
import type { Deal } from '@/types/deal'
import type { TaskPriority } from '@/types/task'
import { ModalShell } from '@/components/comisio'

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Низкий' },
  { value: 'medium', label: 'Средний' },
  { value: 'high', label: 'Высокий' },
]

const HEAD_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 11l3 3 8-8" />
    <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
  </svg>
)

function Icon({ children, className = 'h-3.5 w-3.5' }: { children: React.ReactNode; className?: string }) {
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

const FORM_ID = 'deal-create-task-form'

export default function CreateTaskModal({ dealId, deal, clientId, clientName, onClose, onCreated }: Props) {
  const todayYMD = localYMD(new Date())

  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayYMD)
  const [time, setTime] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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
  const subtitle = dealTitle ?? resolvedClientName ?? undefined

  return (
    <ModalShell
      open
      onClose={onClose}
      nested
      size="md"
      title="Создать задачу"
      subtitle={subtitle}
      icon={HEAD_ICON}
      footer={
        <>
          <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <div className="dm-footer-right">
            <button
              type="submit"
              form={FORM_ID}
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
                  <Icon><path d="M5 12l4 4 10-10" /></Icon>
                  Создать задачу
                </>
              )}
            </button>
          </div>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit}>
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
      </form>
    </ModalShell>
  )
}
