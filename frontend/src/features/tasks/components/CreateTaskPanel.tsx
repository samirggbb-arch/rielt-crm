import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ModalShell } from '@/components/comisio'
import { getApiErrorMessage } from '@/api/errors'
import { localYMD } from '@/utils/date'
import type { Client } from '@/types/client'
import type { TaskPriority } from '@/types/task'
// TASK-LIST-DETAIL-UX-AUDIT-1 — shared priority labels (single source with the list/quick-view).
import { PRIORITY_OPTIONS } from '@/features/tasks/constants'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

const FORM_ID = 'create-task-panel-form'

interface CreateTaskPanelProps {
  clients: Client[]
  saving: boolean
  onCreate: (data: {
    title: string
    description: string
    priority: TaskPriority
    dueDate: string
    dueTime: string
    clientId: string
  }) => void | Promise<void>
  onClose?: () => void
}

export function CreateTaskPanel({
  clients,
  saving,
  onCreate,
  onClose,
}: CreateTaskPanelProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [dueDate, setDueDate] = useState(localYMD(new Date()))
  const [dueTime, setDueTime] = useState('')
  const [clientId, setClientId] = useState('')
  // TASK-CREATE-MODAL-1 — own the submit lifecycle so the modal stays OPEN on error
  // (await the create instead of closing optimistically); guards double-submit.
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const busy = submitting || saving

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return // no duplicate create on double submit
    if (!title.trim()) {
      setError('Укажите название задачи')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await onCreate({ title, description, priority, dueDate, dueTime, clientId })
      // success only → reset + close. On error we keep the form + values for retry.
      setTitle('')
      setDescription('')
      setPriority('medium')
      setDueDate(localYMD(new Date()))
      setDueTime('')
      setClientId('')
      onClose?.()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось создать задачу. Попробуйте ещё раз.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalShell
      open
      onClose={onClose ?? (() => {})}
      size="md"
      shellStyle={{ maxWidth: 520 }}
      title="Новая задача"
      subtitle="Появится в задачах, календаре и на дашборде"
      icon={
        <Icon>
          <path d="M9 11l3 3 8-8" />
          <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
        </Icon>
      }
      footer={
        <>
          {onClose ? (
            <button type="button" className="cm-action ghost" onClick={onClose} disabled={busy}>
              Отмена
            </button>
          ) : null}
          <div className="cm-spacer" />
          <Button
            type="submit"
            form={FORM_ID}
            loading={busy}
            disabled={!title.trim() || busy}
            className="justify-center"
          >
            + Создать задачу
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit}>
        <div className="cm-field">
          <label className="cm-label">Название</label>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Например: Перезвонить покупателю"
            className="cm-input"
          />
        </div>
        <div className="cm-field">
          <label className="cm-label">Заметка</label>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Контекст или следующий шаг"
            rows={3}
            className="cm-textarea"
          />
        </div>
        <div className="cm-grid cm-grid-2">
          <div className="cm-field">
            <label className="cm-label">Приоритет</label>
            <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)} className="cm-select">
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div className="cm-field">
            <label className="cm-label">Клиент</label>
            <select value={clientId} onChange={(event) => setClientId(event.target.value)} className="cm-select">
              <option value="">Без клиента</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>{client.fullName}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="cm-grid cm-grid-2">
          <div className="cm-field">
            <label className="cm-label">Дата</label>
            <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="cm-input" />
          </div>
          <div className="cm-field">
            <label className="cm-label">Время</label>
            <input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} className="cm-input" />
          </div>
        </div>
        {error && <div className="dm-error" role="alert">{error}</div>}
      </form>
    </ModalShell>
  )
}
