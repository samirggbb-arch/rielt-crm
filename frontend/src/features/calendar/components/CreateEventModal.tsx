import { useState } from 'react'
import { tasksApi } from '@/api/tasks'
import { getApiErrorMessage } from '@/api/errors'
import { Button } from '@/components/ui/Button'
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

const inputCls = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

export function CreateEventModal({ defaultDate, defaultTime, onCreated, onClose }: Props) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [time, setTime] = useState(defaultTime ?? '')
  const [priority, setPriority] = useState('medium')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-base font-semibold text-gray-900">Новая задача</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-6">
          <div>
            <input
              autoFocus
              type="text"
              placeholder="Название задачи *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500">Дата</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500">Время</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">Приоритет</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className={inputCls}>
              {PRIORITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          <div>
            <textarea
              rows={2}
              placeholder="Описание (необязательно)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
            />
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}

          <div className="flex gap-3 pt-1">
            <Button type="submit" loading={saving}>Создать</Button>
            <Button type="button" variant="secondary" onClick={onClose}>Отмена</Button>
          </div>
        </form>
      </div>
    </div>
  )
}
