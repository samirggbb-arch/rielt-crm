import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import { tasksApi } from '@/api/tasks'
import { Button } from '@/components/ui/Button'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import TaskQuickView from '@/features/tasks/components/TaskQuickView'
import type { Client } from '@/types/client'
import type { Task, TaskPriority, TaskStatus } from '@/types/task'

type Filter = 'active' | 'today' | 'overdue' | 'done' | 'all'

const STATUS_LABELS: Record<TaskStatus, string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  done: 'Готово',
  cancelled: 'Отменена',
}

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
}

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-amber-100 text-amber-700',
  high: 'bg-rose-100 text-rose-700',
}

const STATUS_STYLES: Record<TaskStatus, string> = {
  open: 'bg-[#E6ECFF] text-[#2D5BFF]',
  in_progress: 'bg-amber-100 text-amber-700',
  done: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-slate-100 text-slate-500',
}

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
      {children}
    </svg>
  )
}

function toDateInputValue(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isSameDay(date: Date, day: Date) {
  return date.getFullYear() === day.getFullYear()
    && date.getMonth() === day.getMonth()
    && date.getDate() === day.getDate()
}

function isOverdue(task: Task) {
  return Boolean(task.dueAt && task.status !== 'done' && task.status !== 'cancelled' && new Date(task.dueAt).getTime() < Date.now())
}

function formatDueDate(dueAt: string | null) {
  if (!dueAt) return 'Без срока'
  const date = new Date(dueAt)
  const hasTime = !dueAt.includes('T00:00:00')
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  if (!hasTime) return day
  return `${day}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
}

function TaskCard({
  task,
  onStatus,
  onDelete,
  onOpen,
}: {
  task: Task
  onStatus: (id: string, status: TaskStatus) => void
  onDelete: (id: string) => void
  onOpen?: (task: Task) => void
}) {
  const overdue = isOverdue(task)

  return (
    <article
      className="rounded-[14px] border border-slate-100 bg-white p-4 shadow-[0_12px_30px_-24px_rgba(15,23,42,0.45)] cursor-pointer transition-shadow hover:shadow-[0_12px_30px_-16px_rgba(15,23,42,0.2)]"
      onClick={() => onOpen?.(task)}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onStatus(task.id, task.status === 'done' ? 'open' : 'done') }}
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border ${
            task.status === 'done' ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-300 hover:text-[#2D5BFF]'
          }`}
          aria-label={task.status === 'done' ? 'Вернуть задачу' : 'Закрыть задачу'}
        >
          <Icon><path d="M5 12l4 4 10-10" /></Icon>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`text-[14px] font-bold ${task.status === 'done' ? 'text-slate-400 line-through' : 'text-[#0B1020]'}`}>
              {task.title}
            </h3>
            {overdue ? (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600">Просрочено</span>
            ) : null}
          </div>
          {task.description ? (
            <p className="mt-1 line-clamp-2 text-[12.5px] leading-5 text-slate-500">{task.description}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${STATUS_STYLES[task.status]}`}>
              {STATUS_LABELS[task.status]}
            </span>
            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${PRIORITY_STYLES[task.priority]}`}>
              {PRIORITY_LABELS[task.priority]}
            </span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${overdue ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-600'}`}>
              <Icon><path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z" /></Icon>
              {formatDueDate(task.dueAt)}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-slate-400">
            {task.client ? (
              <Link
                to={`/app/clients/${task.client.id}`}
                className="font-semibold text-[#2D5BFF] hover:underline"
                onClick={e => e.stopPropagation()}
              >
                {task.client.fullName}
              </Link>
            ) : null}
            {task.deal ? (
              <>
                <span>·</span>
                <Link
                  to={`/app/deals/${task.deal.id}`}
                  className="font-semibold text-[#2D5BFF] hover:underline"
                  onClick={e => e.stopPropagation()}
                >
                  Сделка {task.deal.amount.toLocaleString('ru-RU')} ₽
                </Link>
              </>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={e => { e.stopPropagation(); onDelete(task.id) }}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-rose-50 hover:text-rose-600"
          aria-label="Удалить задачу"
        >
          <Icon><path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15" /></Icon>
        </button>
      </div>
    </article>
  )
}

function CreateTaskPanel({
  clients,
  saving,
  onCreate,
  onClose,
}: {
  clients: Client[]
  saving: boolean
  onCreate: (data: { title: string; description: string; priority: TaskPriority; dueDate: string; dueTime: string; clientId: string }) => void
  onClose?: () => void
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [dueDate, setDueDate] = useState(toDateInputValue(new Date()))
  const [dueTime, setDueTime] = useState('')
  const [clientId, setClientId] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    onCreate({ title, description, priority, dueDate, dueTime, clientId })
    setTitle('')
    setDescription('')
    setPriority('medium')
    setDueDate(toDateInputValue(new Date()))
    setDueTime('')
    setClientId('')
    onClose?.()
  }

  return (
    <form onSubmit={submit} className="rounded-[14px] border border-slate-100 bg-white p-4 md:p-5">
      <div className="mb-4">
        <h2 className="font-display text-base font-bold">Новая задача</h2>
        <p className="mt-0.5 text-[12.5px] text-slate-500">Появится в задачах, календаре и на дашборде.</p>
      </div>
      <div className="space-y-3">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Например: Перезвонить покупателю"
          className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF]"
        />
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Контекст или следующий шаг"
          rows={3}
          className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF]"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF]">
            <option value="low">Низкий приоритет</option>
            <option value="medium">Средний приоритет</option>
            <option value="high">Высокий приоритет</option>
          </select>
          <select value={clientId} onChange={(event) => setClientId(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF]">
            <option value="">Без клиента</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.fullName}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF]" />
          <input type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#2D5BFF] focus:ring-2 focus:ring-[#E6ECFF]" />
        </div>
        <Button type="submit" loading={saving} disabled={!title.trim()} className="w-full justify-center">
          + Создать задачу
        </Button>
      </div>
    </form>
  )
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [filter, setFilter] = useState<Filter>('active')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [quickViewTask, setQuickViewTask] = useState<Task | null>(null)

  async function loadTasks() {
    setLoading(true)
    setError('')
    try {
      const [tasksData, clientsRes] = await Promise.all([
        tasksApi.getAll(),
        clientsApi.getAll({ limit: 100, sortBy: 'fullName', sortOrder: 'asc' }),
      ])
      setTasks(tasksData)
      setClients(clientsRes.data.data)
    } catch (err) {
      setTasks([])
      setClients([])
      setError(getApiErrorMessage(err, 'Не удалось загрузить задачи'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadTasks()
  }, [])

  useEffect(() => {
    const handler = () => { void loadTasks() }
    window.addEventListener('tasks-changed', handler)
    return () => window.removeEventListener('tasks-changed', handler)
  }, [])

  const today = new Date()
  const stats = useMemo(() => {
    const active = tasks.filter((task) => task.status === 'open' || task.status === 'in_progress')
    return {
      active: active.length,
      today: active.filter((task) => task.dueAt && isSameDay(new Date(task.dueAt), today)).length,
      overdue: active.filter(isOverdue).length,
      done: tasks.filter((task) => task.status === 'done').length,
    }
  }, [tasks])

  const visibleTasks = useMemo(() => {
    return tasks.filter((task) => task.title && task.title.trim().length > 2).filter((task) => {
      if (filter === 'all') return true
      if (filter === 'done') return task.status === 'done'
      if (filter === 'overdue') return isOverdue(task)
      if (filter === 'today') return Boolean(task.dueAt && isSameDay(new Date(task.dueAt), today))
      return task.status === 'open' || task.status === 'in_progress'
    })
  }, [filter, tasks])

  const taskGroups = useMemo(() => {
    if (filter !== 'active') return null
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const in7days = new Date(todayStart.getTime() + 7 * 86_400_000)
    return [
      {
        key: 'overdue',
        label: 'Просрочено',
        accent: 'text-rose-600 border-rose-200 bg-rose-50',
        tasks: visibleTasks.filter(isOverdue),
      },
      {
        key: 'today',
        label: 'Сегодня',
        accent: 'text-amber-700 border-amber-200 bg-amber-50',
        tasks: visibleTasks.filter((t) => !isOverdue(t) && t.dueAt && isSameDay(new Date(t.dueAt), today)),
      },
      {
        key: 'soon',
        label: 'Ближайшие 7 дней',
        accent: 'text-blue-700 border-blue-200 bg-blue-50',
        tasks: visibleTasks.filter((t) => {
          if (!t.dueAt || isOverdue(t) || isSameDay(new Date(t.dueAt), today)) return false
          const due = new Date(t.dueAt)
          return due >= todayStart && due < in7days
        }),
      },
      {
        key: 'later',
        label: 'Позже',
        accent: 'text-slate-600 border-slate-200 bg-slate-50',
        tasks: visibleTasks.filter((t) => {
          if (!t.dueAt || isOverdue(t) || isSameDay(new Date(t.dueAt), today)) return false
          return new Date(t.dueAt) >= in7days
        }),
      },
      {
        key: 'nodeal',
        label: 'Без срока',
        accent: 'text-slate-500 border-slate-100 bg-white',
        tasks: visibleTasks.filter((t) => !t.dueAt),
      },
    ].filter((group) => group.tasks.length > 0)
  }, [filter, visibleTasks])

  async function createTask(data: { title: string; description: string; priority: TaskPriority; dueDate: string; dueTime: string; clientId: string }) {
    setSaving(true)
    setError('')
    try {
      const dueAt = data.dueDate ? `${data.dueDate}T${data.dueTime || '00:00'}:00` : null
      const created = await tasksApi.create({
        title: data.title,
        description: data.description,
        priority: data.priority,
        dueAt,
        clientId: data.clientId || null,
      })
      setTasks((prev) => [created, ...prev])
      setNotice('Задача создана')
      window.dispatchEvent(new Event('tasks-changed'))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось создать задачу'))
    } finally {
      setSaving(false)
    }
  }

  async function updateStatus(id: string, status: TaskStatus) {
    setError('')
    try {
      const updated = await tasksApi.updateStatus(id, status)
      setTasks((prev) => prev.map((task) => (task.id === id ? updated : task)))
      window.dispatchEvent(new Event('tasks-changed'))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось обновить задачу'))
    }
  }

  async function deleteTask(id: string) {
    if (!confirm('Удалить задачу?')) return
    setError('')
    try {
      await tasksApi.delete(id)
      setTasks((prev) => prev.filter((task) => task.id !== id))
      setNotice('Задача удалена')
      window.dispatchEvent(new Event('tasks-changed'))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось удалить задачу'))
    }
  }

  const filters: { value: Filter; label: string; count: number }[] = [
    { value: 'active', label: 'Активные', count: stats.active },
    { value: 'today', label: 'Сегодня', count: stats.today },
    { value: 'overdue', label: 'Просрочено', count: stats.overdue },
    { value: 'done', label: 'Готово', count: stats.done },
    { value: 'all', label: 'Все', count: tasks.length },
  ]

  return (
    <div className="px-4 py-5 md:px-7 md:py-7">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#2D5BFF]">Задачи</p>
          <h1 className="mt-1 font-display text-[24px] font-extrabold tracking-normal sm:text-[28px]">Операционный день</h1>
          <p className="mt-1 text-sm text-slate-500">Активные действия по клиентам, сделкам и календарю.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={loadTasks} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-100 bg-white px-3 text-[12.5px] font-medium text-slate-700">
            <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
            Обновить
          </button>
          <Button type="button" onClick={() => setCreateOpen(true)} className="h-9 rounded-lg px-3 text-[12.5px]">
            + Создать задачу
          </Button>
          <Link to="/app/calendar" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2D5BFF] px-3 text-[12.5px] font-semibold text-white shadow-[0_6px_16px_-4px_rgba(45,91,255,0.45)]">
            <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Icon>
            Календарь
          </Link>
        </div>
      </div>

      {notice ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="hover:underline">Скрыть</button>
        </div>
      ) : null}

      {error ? (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-600">{error}</div>
      ) : null}

      <section className="mb-4 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[14px] border border-slate-100 bg-white p-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-slate-500">Активные</div><div className="mt-2 font-display text-2xl font-extrabold">{stats.active}</div></div>
        <div className="rounded-[14px] border border-slate-100 bg-white p-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-slate-500">Сегодня</div><div className="mt-2 font-display text-2xl font-extrabold">{stats.today}</div></div>
        <div className="rounded-[14px] border border-rose-100 bg-white p-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-rose-500">Просрочено</div><div className="mt-2 font-display text-2xl font-extrabold text-rose-600">{stats.overdue}</div></div>
        <div className="rounded-[14px] border border-slate-100 bg-white p-4"><div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-slate-500">Закрыто</div><div className="mt-2 font-display text-2xl font-extrabold">{stats.done}</div></div>
      </section>

      <div className="grid gap-3.5">
        <section className="rounded-[14px] border border-slate-100 bg-white/60 p-3 md:p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {filters.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setFilter(item.value)}
                className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[12.5px] font-semibold ${
                  filter === item.value ? 'bg-[#2D5BFF] text-white' : 'border border-slate-100 bg-white text-slate-600 hover:border-slate-200'
                }`}
              >
                {item.label}
                <span className={filter === item.value ? 'text-white/75' : 'text-slate-400'}>{item.count}</span>
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-100 bg-white py-20 text-center text-sm font-semibold text-slate-400">Загружаем задачи...</div>
          ) : visibleTasks.length === 0 ? (
            filter === 'all' || filter === 'active' ? (
              <EmptyState
                icon={EmptyIcons.tasks}
                title="Нет задач"
                text="Все задачи выполнены или создайте новую"
                buttonText="+ Новая задача"
                onButtonClick={() => setCreateOpen(true)}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center text-sm font-semibold text-slate-400">
                В этом фильтре задач нет
              </div>
            )
          ) : taskGroups ? (
            <div className="grid gap-5">
              {taskGroups.map((group) => (
                <div key={group.key}>
                  <div className={`mb-2.5 flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-extrabold uppercase tracking-[0.06em] ${group.accent}`}>
                    <span>{group.label}</span>
                    <span className="ml-auto rounded-full bg-white/80 px-2 py-0.5 font-extrabold">{group.tasks.length}</span>
                  </div>
                  <div className="grid gap-2.5">
                    {group.tasks.map((task) => (
                      <TaskCard key={task.id} task={task} onStatus={updateStatus} onDelete={deleteTask} onOpen={setQuickViewTask} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-3">
              {visibleTasks.map((task) => (
                <TaskCard key={task.id} task={task} onStatus={updateStatus} onDelete={deleteTask} onOpen={setQuickViewTask} />
              ))}
            </div>
          )}
        </section>
      </div>

      {createOpen ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 px-4 py-6 backdrop-blur-[1px]">
          <div className="mx-auto flex min-h-full max-w-xl items-start justify-center">
            <div className="w-full">
              <div className="mb-3 flex justify-end">
                <button type="button" onClick={() => setCreateOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg bg-white text-slate-500 shadow">×</button>
              </div>
              <CreateTaskPanel clients={clients} saving={saving} onCreate={createTask} onClose={() => setCreateOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}

      {quickViewTask && (
        <TaskQuickView
          task={quickViewTask}
          onClose={() => setQuickViewTask(null)}
          onUpdated={(updated) => {
            setTasks(prev => prev.map(t => t.id === updated.id ? updated : t))
            setQuickViewTask(updated)
          }}
        />
      )}
    </div>
  )
}
