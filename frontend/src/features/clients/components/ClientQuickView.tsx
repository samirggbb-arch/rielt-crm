import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Client, ClientStatus } from '@/types/client'
import type { Deal, DealShowing, DealStage } from '@/types/deal'
import type { Task } from '@/types/task'
import { dealsApi } from '@/api/deals'
import { tasksApi } from '@/api/tasks'
import { formatPhone, formatEmail, getTelegramId } from '@/utils/formatContact'
import CreateTaskModal from '@/features/deals/components/CreateTaskModal'
import { CreateDealModal } from '@/features/deals/pages/DealsKanbanPage'
import TaskQuickView from '@/features/tasks/components/TaskQuickView'

const STATUS_LABELS: Record<ClientStatus, string> = {
  Hot: 'Горячий',
  Warm: 'Тёплый',
  Cold: 'Холодный',
  Closed: 'Закрыт',
}

const STATUS_COLORS: Record<ClientStatus, string> = {
  Hot: 'bg-rose-100 text-rose-700',
  Warm: 'bg-amber-100 text-amber-700',
  Cold: 'bg-slate-100 text-slate-600',
  Closed: 'bg-emerald-100 text-emerald-700',
}

const STAGE_LABELS: Record<DealStage, string> = {
  inquiry: 'Запрос',
  viewing: 'Показ',
  offer: 'Офер',
  closed: 'Закрыто',
  cancelled: 'Отменено',
  new_lead: 'Новый лид',
  call: 'Созвон',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  rejected: 'Отказ',
}

const STAGE_COLORS: Record<DealStage, string> = {
  inquiry: 'bg-slate-100 text-slate-700',
  viewing: 'bg-amber-100 text-amber-700',
  offer: 'bg-blue-100 text-blue-700',
  closed: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-rose-100 text-rose-700',
  new_lead: 'bg-slate-100 text-slate-700',
  call: 'bg-cyan-100 text-cyan-700',
  thinking: 'bg-violet-100 text-violet-700',
  documents: 'bg-blue-100 text-blue-700',
  contract: 'bg-indigo-100 text-indigo-700',
  move_in: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-rose-100 text-rose-700',
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value)
}

function formatShortDate(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }).replace('.', '')
}

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function clientInitials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || 'К'
}

interface Props {
  client: Client
  onClose: () => void
}

type ShowingWithContext = DealShowing & { dealTitle: string }

export default function ClientQuickView({ client, onClose }: Props) {
  const navigate = useNavigate()
  const [createTaskOpen, setCreateTaskOpen] = useState(false)
  const [createDealOpen, setCreateDealOpen] = useState(false)
  const [quickViewTask, setQuickViewTask] = useState<Task | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !createTaskOpen && !createDealOpen && !quickViewTask) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, createTaskOpen, createDealOpen, quickViewTask])

  useEffect(() => {
    let active = true
    setLoading(true)
    void Promise.allSettled([dealsApi.getAll(), tasksApi.getAll()]).then(([dealsResult, tasksResult]) => {
      if (!active) return
      if (dealsResult.status === 'fulfilled') {
        setDeals(dealsResult.value.data.filter((d) => d.clientId === client.id))
      }
      if (tasksResult.status === 'fulfilled') {
        setTasks(tasksResult.value.filter((t) => t.clientId === client.id))
      }
      setLoading(false)
    })
    return () => { active = false }
  }, [client.id])

  const openFull = useCallback(() => {
    onClose()
    navigate(`/app/clients/${client.id}`)
  }, [client.id, navigate, onClose])

  const openCreateDeal = useCallback(() => setCreateDealOpen(true), [])

  const activeDeals = deals.filter((d) => !['closed', 'cancelled'].includes(d.status))
  const openTasks = tasks.filter((t) => t.status === 'open' || t.status === 'in_progress')
  const pipelineAmount = activeDeals.reduce((sum, d) => sum + d.amount, 0)

  const recentShowings: ShowingWithContext[] = deals
    .flatMap((d) => d.showings.map((s) => ({
      ...s,
      dealTitle: d.title || d.property?.address || 'Сделка',
    })))
    .sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime())
    .slice(0, 4)

  const phone = formatPhone(client.phone)
  const email = formatEmail(client.email)
  const tgId = getTelegramId(client.phone, client.email)
  const hasAnyContact = !!(phone || email || tgId)

  return (
    <>
      <div
        className="deal-modal-overlay"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={client.fullName}
      >
        <div className="deal-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>

          {/* Header */}
          <div className="dm-header">
            <div className="cqv-avatar" aria-hidden="true">
              {clientInitials(client.fullName)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="dm-htitle" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {client.fullName}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                <span className={`rounded-[5px] px-2 py-0.5 text-[11px] font-semibold ${STATUS_COLORS[client.status]}`}>
                  {STATUS_LABELS[client.status]}
                </span>
                {client.budget && (
                  <span style={{ fontSize: 11, color: 'var(--c-muted)' }}>
                    до {formatMoney(client.budget)}
                  </span>
                )}
              </div>
            </div>
            <button className="dm-hclose" onClick={onClose} aria-label="Закрыть">
              <Icon><path d="M18 6L6 18M6 6l12 12" /></Icon>
            </button>
          </div>

          {/* Body */}
          <div className="dm-body">

            {/* Contacts */}
            <div className="dm-section">
              <div className="dm-section-title">Контакты</div>
              <div className="cqv-contact-block">
                {phone && (
                  <div className="cqv-contact-row">
                    <Icon className="h-3.5 w-3.5 cqv-contact-icon">
                      <path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 4.2 2 2 0 0 1 5.1 2h3a2 2 0 0 1 2 1.7 12.7 12.7 0 0 0 .7 2.8 2 2 0 0 1-.5 2.1L9.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4 12.7 12.7 0 0 0 2.8.7A2 2 0 0 1 22 16.9z" />
                    </Icon>
                    <span className="cqv-contact-value">{phone}</span>
                  </div>
                )}
                {email && (
                  <div className="cqv-contact-row">
                    <Icon className="h-3.5 w-3.5 cqv-contact-icon">
                      <rect x="2" y="4" width="20" height="16" rx="2" />
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                    </Icon>
                    <span className="cqv-contact-value">{email}</span>
                  </div>
                )}
                {tgId && (
                  <div className="cqv-contact-row">
                    <Icon className="h-3.5 w-3.5 cqv-contact-icon">
                      <path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />
                    </Icon>
                    <span className="cqv-contact-value">Telegram</span>
                  </div>
                )}
                {!hasAnyContact && (
                  <div style={{ fontSize: 12.5, color: 'var(--c-muted)', fontStyle: 'italic' }}>
                    Контакты не указаны
                  </div>
                )}
              </div>
            </div>

            {/* Summary grid */}
            {loading ? (
              <div style={{ textAlign: 'center', padding: '16px 0', fontSize: 12.5, color: 'var(--c-muted)' }}>
                Загружаем данные…
              </div>
            ) : (
              <div className="dv-meta-grid">
                <div className="dv-meta-card">
                  <div className="dv-meta-label">Сделок</div>
                  <div className="dv-meta-value">{activeDeals.length || '—'}</div>
                  <div className="dv-meta-hint">{activeDeals.length > 0 ? 'активных' : 'нет активных'}</div>
                </div>
                <div className="dv-meta-card">
                  <div className="dv-meta-label">Воронка</div>
                  <div className="dv-meta-value" style={{ fontSize: pipelineAmount > 9_999_999 ? 12 : undefined }}>
                    {pipelineAmount > 0 ? formatMoney(pipelineAmount) : '—'}
                  </div>
                </div>
                <div className="dv-meta-card">
                  <div className="dv-meta-label">Задач</div>
                  <div className="dv-meta-value">{openTasks.length || '—'}</div>
                  <div className="dv-meta-hint">{openTasks.length > 0 ? 'открытых' : 'нет открытых'}</div>
                </div>
                <div className="dv-meta-card">
                  <div className="dv-meta-label">Добавлен</div>
                  <div className="dv-meta-value" style={{ fontSize: 13 }}>
                    {formatShortDate(client.createdAt)}
                  </div>
                </div>
              </div>
            )}

            {/* Active deals */}
            {!loading && activeDeals.length > 0 && (
              <div className="dm-section">
                <div className="dm-section-title">
                  Активные сделки{activeDeals.length > 1 ? ` (${activeDeals.length})` : ''}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {activeDeals.slice(0, 4).map((deal) => (
                    <div key={deal.id} className="cqv-deal-row">
                      <div className="cqv-deal-title">
                        {deal.title || deal.property?.address || 'Сделка'}
                      </div>
                      <span className={`rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold flex-none ${STAGE_COLORS[deal.pipelineStage]}`}>
                        {STAGE_LABELS[deal.pipelineStage]}
                      </span>
                      <span className="cqv-deal-amount">{formatMoney(deal.amount)}</span>
                    </div>
                  ))}
                  {activeDeals.length > 4 && (
                    <div style={{ fontSize: 11, color: 'var(--c-muted)', paddingLeft: 4 }}>
                      + ещё {activeDeals.length - 4}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Open tasks */}
            {!loading && openTasks.length > 0 && (
              <div className="dm-section">
                <div className="dm-section-title">
                  Задачи{openTasks.length > 1 ? ` (${openTasks.length})` : ''}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {openTasks.slice(0, 4).map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      className="dv-task-item w-full text-left"
                      onClick={() => setQuickViewTask(task)}
                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                    >
                      <span className="dv-task-dot" />
                      <div>
                        <div className="dv-task-title">{task.title}</div>
                        {task.dueAt && (
                          <div className="dv-task-meta">{formatShortDate(task.dueAt)}</div>
                        )}
                      </div>
                    </button>
                  ))}
                  {openTasks.length > 4 && (
                    <div style={{ fontSize: 11, color: 'var(--c-muted)', paddingLeft: 4 }}>
                      + ещё {openTasks.length - 4}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Recent showings */}
            {!loading && recentShowings.length > 0 && (
              <div className="dm-section">
                <div className="dm-section-title">Показы</div>
                <div>
                  {recentShowings.map((showing) => (
                    <div key={showing.id} className="dv-showing-item">
                      <span className="dv-showing-date">
                        {new Date(showing.scheduledAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}
                      </span>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--c-muted-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {showing.dealTitle}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Notes */}
            {client.notes && (
              <div className="dm-section">
                <div className="dm-section-title">Заметки</div>
                <div className="dv-notes-text">{client.notes}</div>
              </div>
            )}

          </div>

          {/* Footer */}
          <div className="dm-footer">
            <div style={{ display: 'flex', gap: 8, width: '100%', alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
                Закрыть
              </button>
              <button
                type="button"
                className="dm-btn dm-btn-ghost"
                onClick={() => setCreateTaskOpen(true)}
                style={{ borderColor: 'var(--c-line-2)' }}
              >
                <Icon className="h-3.5 w-3.5">
                  <path d="M9 11l3 3 8-8" />
                  <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
                </Icon>
                Задача
              </button>
              <button
                type="button"
                className="dm-btn dm-btn-ghost"
                onClick={openCreateDeal}
                style={{ borderColor: 'var(--c-line-2)' }}
              >
                <Icon className="h-3.5 w-3.5">
                  <path d="M12 5v14M5 12h14" />
                </Icon>
                Сделка
              </button>
              <button type="button" className="dv-open-btn" onClick={openFull}>
                Открыть карточку →
              </button>
            </div>
          </div>

        </div>
      </div>

      {createTaskOpen && (
        <CreateTaskModal
          clientId={client.id}
          clientName={client.fullName}
          onClose={() => setCreateTaskOpen(false)}
          onCreated={() => setCreateTaskOpen(false)}
        />
      )}

      {createDealOpen && (
        <CreateDealModal
          defaultClientId={client.id}
          onClose={() => setCreateDealOpen(false)}
          onCreated={() => setCreateDealOpen(false)}
        />
      )}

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
    </>
  )
}
