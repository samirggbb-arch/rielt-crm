import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import { tasksApi } from '@/api/tasks'
import { Button } from '@/components/ui/Button'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import TaskQuickView from '@/features/tasks/components/TaskQuickView'
import { SkeletonList } from '@/components/ui/Skeleton'
import type { Client } from '@/types/client'
import type { Task, TaskPriority, TaskStatus } from '@/types/task'

type Filter = 'active' | 'today' | 'overdue' | 'progress' | 'done' | 'all'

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

const STATUS_BADGE_CLASS: Record<TaskStatus, string> = {
  open: 'tk-badge tk-badge-status-open',
  in_progress: 'tk-badge tk-badge-status-progress',
  done: 'tk-badge tk-badge-status-done',
  cancelled: 'tk-badge tk-badge-status-cancelled',
}

const PRIORITY_BADGE_CLASS: Record<TaskPriority, string> = {
  low: 'tk-badge tk-badge-pri-low',
  medium: 'tk-badge tk-badge-pri-medium',
  high: 'tk-badge tk-badge-pri-high',
}

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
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

function matchesSearch(task: Task, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [task.title, task.description, task.client?.fullName].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
}

function TaskRow({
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
  const isDone = task.status === 'done'

  return (
    <article
      className={`tk-row${overdue ? ' tk-row-overdue' : ''}${isDone ? ' tk-row-done' : ''}`}
      onClick={() => onOpen?.(task)}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onStatus(task.id, isDone ? 'open' : 'done') }}
        className={`tk-check${isDone ? ' is-done' : ''}`}
        aria-label={isDone ? 'Вернуть задачу' : 'Закрыть задачу'}
      >
        <Icon><path d="M5 12l4 4 10-10" /></Icon>
      </button>

      <div className="tk-body">
        <div className="tk-title-row">
          <h3 className="tk-title">{task.title}</h3>
        </div>

        {task.description ? <p className="tk-desc">{task.description}</p> : null}

        <div className="tk-meta">
          <span className={STATUS_BADGE_CLASS[task.status]}>{STATUS_LABELS[task.status]}</span>
          <span className={PRIORITY_BADGE_CLASS[task.priority]}>{PRIORITY_LABELS[task.priority]}</span>
          <span className={`tk-badge tk-badge-due${overdue ? ' is-overdue' : ''}`}>
            <Icon><path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z" /></Icon>
            {overdue ? 'Просрочено · ' : ''}{formatDueDate(task.dueAt)}
          </span>
        </div>

        {(task.client || task.deal) ? (
          <div className="tk-context">
            {task.client ? (
              <Link
                to={`/app/clients/${task.client.id}`}
                className="tk-context-link"
                onClick={(e) => e.stopPropagation()}
              >
                {task.client.fullName}
              </Link>
            ) : null}
            {task.client && task.deal ? <span className="tk-context-sep" /> : null}
            {task.deal ? (
              <Link
                to={`/app/deals/${task.deal.id}`}
                className="tk-context-link"
                onClick={(e) => e.stopPropagation()}
              >
                Сделка · {task.deal.amount.toLocaleString('ru-RU')} ₽
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="tk-actions">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen?.(task) }}
          className="tk-act-btn"
          title="Открыть"
          aria-label="Открыть задачу"
        >
          <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDelete(task.id) }}
          className="tk-act-btn danger"
          title="Удалить"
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
    <form onSubmit={submit} className="cm-shell md" style={{ animation: 'none' }}>
      <div className="cm-shell-head">
        <div className="cm-shell-icon" aria-hidden="true">
          <Icon><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></Icon>
        </div>
        <div>
          <div className="cm-shell-title">Новая задача</div>
          <div className="cm-shell-sub">Появится в задачах, календаре и на дашборде</div>
        </div>
        {onClose ? (
          <button type="button" className="cm-shell-close" onClick={onClose} aria-label="Закрыть">
            <Icon><path d="M18 6 6 18M6 6l12 12" /></Icon>
          </button>
        ) : null}
      </div>
      <div className="cm-shell-body">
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
              <option value="low">Низкий</option>
              <option value="medium">Средний</option>
              <option value="high">Высокий</option>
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
      </div>
      <div className="cm-shell-footer">
        {onClose ? <button type="button" className="cm-action ghost" onClick={onClose} disabled={saving}>Отмена</button> : null}
        <div className="cm-spacer" />
        <Button type="submit" loading={saving} disabled={!title.trim()} className="justify-center">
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
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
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

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(searchInput.trim()), 250)
    return () => window.clearTimeout(timeout)
  }, [searchInput])

  const today = new Date()
  const stats = useMemo(() => {
    const active = tasks.filter((task) => task.status === 'open' || task.status === 'in_progress')
    const inProgress = tasks.filter((task) => task.status === 'in_progress').length
    const overdue = active.filter(isOverdue).length
    const doneCount = tasks.filter((task) => task.status === 'done').length
    const total = tasks.length
    const completionRate = total > 0 ? Math.round((doneCount / total) * 100) : 0
    return {
      active: active.length,
      inProgress,
      today: active.filter((task) => task.dueAt && isSameDay(new Date(task.dueAt), today)).length,
      overdue,
      done: doneCount,
      completionRate,
    }
  }, [tasks])

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((task) => task.title && task.title.trim().length > 2)
      .filter((task) => matchesSearch(task, search))
      .filter((task) => {
        if (filter === 'all') return true
        if (filter === 'done') return task.status === 'done'
        if (filter === 'overdue') return isOverdue(task)
        if (filter === 'progress') return task.status === 'in_progress'
        if (filter === 'today') return Boolean(task.dueAt && isSameDay(new Date(task.dueAt), today))
        return task.status === 'open' || task.status === 'in_progress'
      })
  }, [filter, tasks, search])

  const taskGroups = useMemo(() => {
    if (filter !== 'active') return null
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const in7days = new Date(todayStart.getTime() + 7 * 86_400_000)
    return [
      {
        key: 'overdue',
        kind: 'overdue' as const,
        label: 'Просрочено',
        tasks: visibleTasks.filter(isOverdue),
      },
      {
        key: 'today',
        kind: 'today' as const,
        label: 'Сегодня',
        tasks: visibleTasks.filter((t) => !isOverdue(t) && t.dueAt && isSameDay(new Date(t.dueAt), today)),
      },
      {
        key: 'soon',
        kind: 'soon' as const,
        label: 'Ближайшие 7 дней',
        tasks: visibleTasks.filter((t) => {
          if (!t.dueAt || isOverdue(t) || isSameDay(new Date(t.dueAt), today)) return false
          const due = new Date(t.dueAt)
          return due >= todayStart && due < in7days
        }),
      },
      {
        key: 'later',
        kind: 'later' as const,
        label: 'Позже',
        tasks: visibleTasks.filter((t) => {
          if (!t.dueAt || isOverdue(t) || isSameDay(new Date(t.dueAt), today)) return false
          return new Date(t.dueAt) >= in7days
        }),
      },
      {
        key: 'nodeal',
        kind: 'later' as const,
        label: 'Без срока',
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
    { value: 'progress', label: 'В работе', count: stats.inProgress },
    { value: 'done', label: 'Готово', count: stats.done },
    { value: 'all', label: 'Все', count: tasks.length },
  ]

  const aiText = stats.overdue > 0
    ? `${stats.overdue} задач${stats.overdue === 1 ? 'а' : ''} требуют follow-up`
    : stats.today > 0
      ? `На сегодня ${stats.today} задач${stats.today === 1 ? 'а' : ''} — держим фокус`
      : 'Просрочек нет — день под контролем'

  return (
    <div className="tk-page">
      {/* ── Page head ── */}
      <div className="dk-page-head">
        <div className="dk-page-crumbs">CRM › Задачи</div>
        <div className="dk-page-title-row">
          <h1 className="dk-page-h1">Задачи</h1>
          <div className="dk-ctrl-row">
            <div className="dk-search">
              <svg className="dk-search-ico" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
              <input
                className="dk-search-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Поиск задач..."
              />
            </div>
            <button
              type="button"
              onClick={loadTasks}
              className="dk-icon-btn"
              title="Обновить"
            >
              <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
            </button>
            <Link to="/app/calendar" className="dk-icon-btn" title="Календарь">
              <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Icon>
            </Link>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="dk-primary-btn"
            >
              <Icon><path d="M12 5v14M5 12h14" /></Icon>
              Новая задача
            </button>
          </div>
        </div>
      </div>

      {/* ── KPI strip ── */}
      <div className="dk-kpi-strip">
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Активные</div>
          <div className="dk-kpi-val">{stats.active > 0 ? stats.active : '—'}</div>
          <div className="dk-kpi-delta neutral">{stats.inProgress} в работе</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">На сегодня</div>
          <div className="dk-kpi-val">{stats.today > 0 ? stats.today : '—'}</div>
          <div className="dk-kpi-delta neutral">{stats.today > 0 ? 'требуют внимания' : 'свободно'}</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Просрочено</div>
          <div className="dk-kpi-val">{stats.overdue > 0 ? stats.overdue : '—'}</div>
          <div className="dk-kpi-delta neutral">{stats.overdue > 0 ? 'нужен follow-up' : 'нет просрочек'}</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Выполнено</div>
          <div className="dk-kpi-val">{stats.done > 0 ? stats.done : '—'}</div>
          <div className="dk-kpi-delta neutral">
            {tasks.length > 0 ? `${stats.completionRate}% завершено` : 'нет данных'}
          </div>
        </div>
      </div>

      {/* ── AI banner ── */}
      <div className="dk-ai-banner">
        <span className="dk-ai-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
          </svg>
        </span>
        <span className="dk-ai-text">
          <strong>AI ·</strong> {aiText}
        </span>
        <div className="dk-ai-pills">
          {stats.overdue > 0 ? (
            <button type="button" className="dk-ai-pill" onClick={() => setFilter('overdue')}>
              Просроченные →
            </button>
          ) : null}
          {stats.today > 0 ? (
            <button type="button" className="dk-ai-pill" onClick={() => setFilter('today')}>
              На сегодня →
            </button>
          ) : null}
        </div>
      </div>

      {/* ── Controls / filters ── */}
      <div className="cl-controls">
        <div className="cl-status-tabs">
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`cl-status-tab${filter === item.value ? ' active' : ''}`}
              onClick={() => setFilter(item.value)}
            >
              {item.label} <span className="cl-count">{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Inline banners ── */}
      {notice ? (
        <div className="cl-notice cl-notice-ok">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}>✕</button>
        </div>
      ) : null}
      {error ? (
        <div className="cl-notice cl-notice-err">
          <span>{error}</span>
        </div>
      ) : null}

      {/* ── Content ── */}
      <main className="tk-main">
        {loading ? (
          <SkeletonList count={5} />
        ) : visibleTasks.length === 0 ? (
          search || filter === 'overdue' || filter === 'today' || filter === 'done' || filter === 'progress' ? (
            <div className="tk-inline-empty">
              {search ? 'По текущему поиску ничего не найдено' : 'В этом фильтре задач нет'}
            </div>
          ) : (
            <EmptyState
              icon={EmptyIcons.tasks}
              title="Нет задач"
              text="Создайте первую задачу — она появится здесь и на дашборде"
              buttonText="+ Создать задачу"
              onButtonClick={() => setCreateOpen(true)}
            />
          )
        ) : taskGroups ? (
          <div>
            {taskGroups.map((group) => (
              <div key={group.key} className={`tk-group tk-group-${group.kind}`}>
                <div className="tk-group-head">
                  <span className="tk-group-dot" />
                  <span className="tk-group-label">{group.label}</span>
                  <span className="tk-group-count">{group.tasks.length}</span>
                </div>
                <div className="tk-list">
                  {group.tasks.map((task) => (
                    <TaskRow key={task.id} task={task} onStatus={updateStatus} onDelete={deleteTask} onOpen={setQuickViewTask} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="tk-list">
            {visibleTasks.map((task) => (
              <TaskRow key={task.id} task={task} onStatus={updateStatus} onDelete={deleteTask} onOpen={setQuickViewTask} />
            ))}
          </div>
        )}
      </main>

      {createOpen ? (
        <div className="cm-overlay" onClick={() => setCreateOpen(false)} role="dialog" aria-modal="true" aria-label="Новая задача">
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 520, margin: 'auto' }}>
            <CreateTaskPanel clients={clients} saving={saving} onCreate={createTask} onClose={() => setCreateOpen(false)} />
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
