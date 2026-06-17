import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { Button } from '@/components/ui/Button'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  StatusBadge,
  NoticeBanner,
  ConfirmDialog,
  ModalShell,
  type StatusBadgeTone,
} from '@/components/comisio'
import { formatLocalDate, formatLocalDateTime, toUTC } from '@/utils/date'
import { formatEmail, formatPhone, getTelegramId } from '@/utils/formatContact'
import type {
  Deal,
  DealRentDetails,
  DealShowingResult,
  DealStage,
  DealStatus,
  DealTaskPriority,
  DealType,
  RentAction,
} from '@/types/deal'
// DEMO-READY-CRM-FLOW-1 — shared deal-task priority labels (no raw "low/normal/high" leak).
import { DEAL_TASK_PRIORITY_LABELS } from '@/features/deals/constants'
import ScheduleShowingModal from '@/features/deals/components/ScheduleShowingModal'

// ─── Local types & constants ─────────────────────────────────────────────────
type Tab = 'overview' | 'tasks' | 'showings' | 'history' | 'documents'

interface StageOption {
  value: DealStage
  label: string
  tone: StatusBadgeTone
}

const STAGES: StageOption[] = [
  { value: 'inquiry', label: 'Запрос', tone: 'slate' },
  { value: 'viewing', label: 'Показ', tone: 'amber' },
  { value: 'offer', label: 'Офер', tone: 'accent' },
  { value: 'closed', label: 'Закрыто', tone: 'green' },
  { value: 'cancelled', label: 'Отменено', tone: 'rose' },
]

const RENT_STAGES: StageOption[] = [
  { value: 'new_lead', label: 'Новый лид', tone: 'slate' },
  { value: 'call', label: 'Созвон', tone: 'cyan' },
  { value: 'viewing', label: 'Показ', tone: 'amber' },
  { value: 'thinking', label: 'Думает', tone: 'violet' },
  { value: 'documents', label: 'Документы', tone: 'accent' },
  { value: 'contract', label: 'Договор', tone: 'indigo' },
  { value: 'move_in', label: 'Заселён', tone: 'green' },
  { value: 'rejected', label: 'Отказ', tone: 'rose' },
]

const DEAL_TYPE_LABELS: Record<DealType, string> = {
  purchase: 'Покупка',
  sale: 'Продажа',
  rent: 'Аренда',
  commercial: 'Коммерция',
}

const SHOWING_LABELS: Record<DealShowingResult, string> = {
  planned: 'Запланирован',
  liked: 'Понравилось',
  not_liked: 'Не подошло',
  thinking: 'Думает',
  offer: 'Офер',
}

const SHOWING_TONES: Record<DealShowingResult, StatusBadgeTone> = {
  planned: 'accent',
  liked: 'green',
  not_liked: 'rose',
  thinking: 'violet',
  offer: 'indigo',
}

const RENT_DECISIONS: Record<string, string> = {
  new: 'Новый',
  thinking: 'Думает',
  ready_deposit: 'Готов внести депозит',
  docs: 'Собирает документы',
  rejected: 'Отказ',
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(value)
}

const formatDate = formatLocalDate
const formatDateTime = formatLocalDateTime

function findStage(stageValue: DealStage, dealType: DealType): StageOption | undefined {
  return (dealType === 'rent' ? RENT_STAGES : STAGES).find((s) => s.value === stageValue)
}

function stageLabel(stageValue: DealStage, dealType: DealType): string {
  return findStage(stageValue, dealType)?.label ?? stageValue
}

function stageTone(stageValue: DealStage, dealType: DealType): StatusBadgeTone {
  return findStage(stageValue, dealType)?.tone ?? 'slate'
}

// statusFromStage: business mapping preserved byte-for-byte from the pre-polish page.
function statusFromStage(stage: DealStage): DealStatus {
  if (stage === 'new_lead' || stage === 'call') return 'inquiry'
  if (stage === 'thinking') return 'viewing'
  if (stage === 'documents' || stage === 'contract') return 'offer'
  if (stage === 'move_in') return 'closed'
  if (stage === 'rejected') return 'cancelled'
  return stage
}

function numberInput(value: string) {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  return normalized ? Number(normalized) : null
}

// ─── Page ────────────────────────────────────────────────────────────────────
export default function DealEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [deal, setDeal] = useState<Deal | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [savingStage, setSavingStage] = useState(false)
  const [savingDetails, setSavingDetails] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDueDate, setTaskDueDate] = useState('')
  const [taskPriority, setTaskPriority] = useState<DealTaskPriority>('normal')
  const [taskSaving, setTaskSaving] = useState(false)
  const [showingModalOpen, setShowingModalOpen] = useState(false)
  const [quickShowingAt, setQuickShowingAt] = useState('')
  const [quickActionSaving, setQuickActionSaving] = useState<RentAction | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [form, setForm] = useState({
    title: '',
    dealType: 'purchase' as DealType,
    pipelineStage: 'inquiry' as DealStage,
    amount: '',
    commissionPercent: '',
    probability: '25',
    expectedCloseDate: '',
    notes: '',
    rentDetails: {} as DealRentDetails,
  })

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  function applyDeal(nextDeal: Deal) {
    setDeal(nextDeal)
    setForm({
      title: nextDeal.title,
      dealType: nextDeal.dealType,
      pipelineStage: nextDeal.pipelineStage,
      amount: String(nextDeal.amount),
      commissionPercent: nextDeal.commissionPercent === null ? '' : String(nextDeal.commissionPercent),
      probability: String(nextDeal.probability),
      expectedCloseDate: nextDeal.expectedCloseDate ?? '',
      notes: nextDeal.notes ?? '',
      rentDetails: nextDeal.rentDetails ?? {},
    })
  }

  async function load() {
    if (!id) return
    setLoading(true)
    try {
      const res = await dealsApi.getById(id)
      applyDeal(res.data)
      setLoadError('')
    } catch {
      setLoadError('Сделка не найдена')
    } finally {
      setLoading(false)
    }
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id || !deal) return
    const amount = numberInput(form.amount)
    const commissionPercent = numberInput(form.commissionPercent)
    const probability = numberInput(form.probability)
    if (amount === null || Number.isNaN(amount)) return setError('Укажите корректную сумму сделки')
    if (probability === null || Number.isNaN(probability) || probability < 0 || probability > 100)
      return setError('Вероятность должна быть от 0 до 100')
    setSavingDetails(true)
    setError('')
    try {
      const res = await dealsApi.update(id, {
        title: form.title.trim() || null,
        dealType: form.dealType,
        pipelineStage: form.pipelineStage,
        status: statusFromStage(form.pipelineStage),
        amount,
        commissionPercent:
          commissionPercent === null || Number.isNaN(commissionPercent) ? null : commissionPercent,
        probability,
        expectedCloseDate: form.expectedCloseDate || null,
        rentDetails: form.dealType === 'rent' ? form.rentDetails : {},
        notes: form.notes.trim() || null,
      })
      applyDeal(res.data)
      setNotice('Сделка сохранена')
    } catch {
      setError('Не удалось сохранить сделку')
    } finally {
      setSavingDetails(false)
    }
  }

  async function changeStage(pipelineStage: DealStage) {
    if (!id || !deal || deal.pipelineStage === pipelineStage) return
    setSavingStage(true)
    setError('')
    try {
      const res = await dealsApi.patchStage(id, pipelineStage)
      applyDeal(res.data)
      setNotice('Этап сделки обновлён')
    } catch {
      setError('Не удалось изменить этап')
    } finally {
      setSavingStage(false)
    }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id || !taskTitle.trim()) return
    setTaskSaving(true)
    setError('')
    try {
      await dealsApi.createTask(id, {
        title: taskTitle.trim(),
        dueDate: taskDueDate || null,
        priority: taskPriority,
      })
      setTaskTitle('')
      setTaskDueDate('')
      setTaskPriority('normal')
      await load()
      setNotice('Задача добавлена')
    } catch {
      setError('Не удалось добавить задачу')
    } finally {
      setTaskSaving(false)
    }
  }

  async function completeTask(taskId: string) {
    if (!id) return
    try {
      await dealsApi.completeTask(id, taskId)
      await load()
    } catch {
      setError('Не удалось закрыть задачу')
    }
  }

  async function runRentAction(action: RentAction) {
    if (!id) return

    // CONFIRM-DIALOG-ADOPTION-1B: reject opens a text-input modal instead of
    // window.prompt. The actual API call lives in confirmReject() below;
    // input behavior (empty → 'Отказ арендатора' fallback) is preserved.
    if (action === 'reject') {
      setRejectReason('')
      setRejectDialogOpen(true)
      return
    }

    const payload: { action: RentAction; scheduledAt?: string | null; notes?: string | null; reason?: string | null } = {
      action,
    }

    if (action === 'schedule_showing') {
      if (!quickShowingAt) return setError('Укажите дату и время показа')
      payload.scheduledAt = toUTC(quickShowingAt)
    }

    setQuickActionSaving(action)
    setError('')
    try {
      const res = await dealsApi.rentAction(id, payload)
      applyDeal(res.data)
      if (action === 'schedule_showing') setQuickShowingAt('')
      setNotice('Арендное действие выполнено')
    } catch {
      setError('Не удалось выполнить действие')
    } finally {
      setQuickActionSaving(null)
    }
  }

  async function confirmReject() {
    if (!id) return
    setQuickActionSaving('reject')
    setError('')
    try {
      const res = await dealsApi.rentAction(id, {
        action: 'reject',
        reason: rejectReason.trim() || 'Отказ арендатора',
      })
      applyDeal(res.data)
      setNotice('Арендное действие выполнено')
      setRejectDialogOpen(false)
      setRejectReason('')
    } catch {
      setError('Не удалось выполнить действие')
    } finally {
      setQuickActionSaving(null)
    }
  }

  function deleteDeal() {
    if (!id) return
    setConfirmDeleteOpen(true)
  }

  async function confirmDeleteDeal() {
    if (!id) return
    setDeleting(true)
    try {
      await dealsApi.delete(id)
      navigate('/app/deals', { state: { notice: 'Сделка удалена' } })
    } catch {
      setError('Не удалось удалить сделку')
      setConfirmDeleteOpen(false)
    } finally {
      setDeleting(false)
    }
  }

  const openTasks = useMemo(() => deal?.tasks.filter((task) => task.status === 'open') ?? [], [deal])

  // ─── Render ──────────────────────────────────────────────────────────────
  if (loading) {
    return <div className="de-loading">Загрузка сделки…</div>
  }

  if (loadError || !deal) {
    return (
      <div className="de-page">
        <PageHead
          crumbs="CRM › Сделки › Карточка"
          title="Сделка не найдена"
          actions={
            <GlassControlCluster>
              <Button type="button" variant="secondary" onClick={() => navigate('/app/deals')}>
                К воронке
              </Button>
            </GlassControlCluster>
          }
        />
        <div className="de-banner-spacer">
          <NoticeBanner tone="err">{loadError || 'Сделка не найдена'}</NoticeBanner>
        </div>
      </div>
    )
  }

  const subtitle = [
    DEAL_TYPE_LABELS[deal.dealType],
    stageLabel(deal.pipelineStage, deal.dealType),
    deal.client?.fullName ?? 'клиент не выбран',
  ].join(' · ')

  return (
    <div className="de-page">
      <PageHead
        crumbs="CRM › Сделки › Карточка"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {deal.title || '—'}
            <StatusBadge tone={stageTone(deal.pipelineStage, deal.dealType)}>
              {stageLabel(deal.pipelineStage, deal.dealType)}
            </StatusBadge>
            <StatusBadge tone="accent">{DEAL_TYPE_LABELS[deal.dealType]}</StatusBadge>
            <StatusBadge tone="slate">{deal.probability}%</StatusBadge>
          </span>
        }
        subtitle={subtitle}
        actions={
          <GlassControlCluster>
            <Button type="button" variant="secondary" onClick={() => navigate('/app/deals')}>
              К воронке
            </Button>
            <Button type="button" variant="danger" onClick={deleteDeal}>
              Удалить
            </Button>
          </GlassControlCluster>
        }
      />

      {(notice || error) && (
        <div className="de-banner-spacer">
          <NoticeBanner tone={error ? 'err' : 'ok'}>{error || notice}</NoticeBanner>
        </div>
      )}

      <KpiStrip>
        <KpiCube label="Сумма" value={formatMoney(deal.amount)} />
        <KpiCube
          label="Комиссия"
          value={deal.commissionAmount !== null ? formatMoney(deal.commissionAmount) : '—'}
          delta={deal.commissionPercent !== null ? `${deal.commissionPercent}%` : 'не указана'}
        />
        <KpiCube label="План закрытия" value={formatDate(deal.expectedCloseDate)} />
        <KpiCube label="Задачи · показы" value={`${openTasks.length} · ${deal.showings.length}`} />
      </KpiStrip>

      <div className="de-grid">
        <section className="de-shell">
          <div className="de-tabs" role="tablist" aria-label="Разделы сделки">
            {[
              ['overview', 'Обзор'],
              ['tasks', 'Задачи'],
              ['showings', 'Показы'],
              ['history', 'История'],
              ['documents', 'Документы'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value as Tab)}
                className={`de-tab${tab === value ? ' is-active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <form onSubmit={saveDetails} className="de-tab-body">
              <div className="de-summary-grid">
                <div className="de-summary-card">
                  <div className="de-summary-label">Клиент</div>
                  <div className="de-summary-title">{deal.client?.fullName || 'Не выбран'}</div>
                  <div className="de-summary-sub">
                    {(() => {
                      const c = deal.client
                      if (!c) return 'Контакты не указаны'
                      const phone = formatPhone(c.phone)
                      const email = formatEmail(c.email)
                      const isTg = !!getTelegramId(c.phone, c.email)
                      const parts: string[] = []
                      if (phone) parts.push(phone)
                      if (email) parts.push(email)
                      else if (isTg) parts.push('Telegram')
                      return parts.join(' · ') || 'Контакты не указаны'
                    })()}
                  </div>
                </div>
                <div className="de-summary-card">
                  <div className="de-summary-label">Объект</div>
                  <div className="de-summary-title">{deal.property?.address || 'Не выбран'}</div>
                  <div className="de-summary-sub">
                    {deal.property ? formatMoney(deal.property.price) : 'Цена не указана'}
                  </div>
                </div>
              </div>

              <div className="de-form-grid">
                <label className="block">
                  <span className="de-field-label">Название</span>
                  <input
                    className="de-input"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  />
                </label>
                <label className="block">
                  <span className="de-field-label">Тип сделки</span>
                  <select
                    className="de-input"
                    value={form.dealType}
                    onChange={(e) => {
                      const nextType = e.target.value as DealType
                      setForm((p) => ({
                        ...p,
                        dealType: nextType,
                        pipelineStage: nextType === 'rent' ? 'new_lead' : 'inquiry',
                      }))
                    }}
                  >
                    <option value="purchase">Покупка</option>
                    <option value="sale">Продажа</option>
                    <option value="rent">Аренда</option>
                    <option value="commercial">Коммерция</option>
                  </select>
                </label>
                <label className="block">
                  <span className="de-field-label">Этап</span>
                  <select
                    className="de-input"
                    value={form.pipelineStage}
                    onChange={(e) => setForm((p) => ({ ...p, pipelineStage: e.target.value as DealStage }))}
                  >
                    {(form.dealType === 'rent' ? RENT_STAGES : STAGES).map((stage) => (
                      <option key={stage.value} value={stage.value}>
                        {stage.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="de-field-label">Сумма, ₽</span>
                  <input
                    className="de-input"
                    inputMode="numeric"
                    value={form.amount}
                    onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                  />
                </label>
                <label className="block">
                  <span className="de-field-label">Комиссия, %</span>
                  <input
                    className="de-input"
                    inputMode="decimal"
                    value={form.commissionPercent}
                    onChange={(e) => setForm((p) => ({ ...p, commissionPercent: e.target.value }))}
                  />
                </label>
                <label className="block">
                  <span className="de-field-label">Вероятность, %</span>
                  <input
                    className="de-input"
                    inputMode="numeric"
                    value={form.probability}
                    onChange={(e) => setForm((p) => ({ ...p, probability: e.target.value }))}
                  />
                </label>
                <label className="block">
                  <span className="de-field-label">Дата закрытия</span>
                  <input
                    type="date"
                    className="de-input"
                    value={form.expectedCloseDate}
                    onChange={(e) => setForm((p) => ({ ...p, expectedCloseDate: e.target.value }))}
                  />
                </label>

                {form.dealType === 'rent' && (
                  <div className="de-rent-card">
                    <div className="de-rent-card-head">
                      <div>
                        <div className="de-rent-card-title">Арендатор и условия аренды</div>
                        <div className="de-rent-card-sub">Быстрые поля для частной аренды.</div>
                      </div>
                    </div>
                    <div className="de-rent-grid">
                      <label className="block">
                        <span className="de-field-label">Дата заезда</span>
                        <input
                          type="date"
                          className="de-input"
                          value={form.rentDetails.moveInDate || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              rentDetails: { ...p.rentDetails, moveInDate: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="de-field-label">Срок аренды</span>
                        <input
                          className="de-input"
                          placeholder="11 месяцев"
                          value={form.rentDetails.leaseTerm || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              rentDetails: { ...p.rentDetails, leaseTerm: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="de-field-label">Депозит</span>
                        <input
                          className="de-input"
                          placeholder="85 000 ₽"
                          value={form.rentDetails.deposit || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              rentDetails: { ...p.rentDetails, deposit: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="de-field-label">Жильцы</span>
                        <input
                          className="de-input"
                          placeholder="2 взрослых"
                          value={form.rentDetails.residents || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              rentDetails: { ...p.rentDetails, residents: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="de-field-label">Животные</span>
                        <input
                          className="de-input"
                          placeholder="без животных"
                          value={form.rentDetails.pets || ''}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              rentDetails: { ...p.rentDetails, pets: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="de-field-label">Решение</span>
                        <select
                          className="de-input"
                          value={form.rentDetails.tenantDecision || 'new'}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              rentDetails: { ...p.rentDetails, tenantDecision: e.target.value },
                            }))
                          }
                        >
                          {Object.entries(RENT_DECISIONS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                <label className="block de-form-row-full">
                  <span className="de-field-label">Заметки</span>
                  <textarea
                    className="de-textarea"
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                </label>
              </div>

              <div className="de-form-actions">
                <Button type="submit" loading={savingDetails}>
                  Сохранить
                </Button>
              </div>
            </form>
          )}

          {tab === 'tasks' && (
            <div className="de-tab-body">
              <form onSubmit={createTask} className="de-task-form">
                <input
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  placeholder="Следующий шаг"
                  className="de-input"
                />
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(event) => setTaskDueDate(event.target.value)}
                  className="de-input"
                />
                <select
                  value={taskPriority}
                  onChange={(event) => setTaskPriority(event.target.value as DealTaskPriority)}
                  className="de-input"
                >
                  {(Object.keys(DEAL_TASK_PRIORITY_LABELS) as DealTaskPriority[]).map((p) => (
                    <option key={p} value={p}>{DEAL_TASK_PRIORITY_LABELS[p]}</option>
                  ))}
                </select>
                <Button type="submit" loading={taskSaving}>
                  Добавить
                </Button>
              </form>

              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {deal.tasks.length === 0 ? (
                  <div className="de-task-empty">Задач пока нет</div>
                ) : null}
                {deal.tasks.map((task) => {
                  const isDone = task.status === 'done'
                  return (
                    <div key={task.id} className="de-task-row">
                      <button
                        type="button"
                        disabled={isDone}
                        onClick={() => void completeTask(task.id)}
                        aria-label={isDone ? 'Задача выполнена' : 'Отметить выполненной'}
                        className={`de-task-check${isDone ? ' is-done' : ''}`}
                      >
                        <Icon className="h-3.5 w-3.5">
                          <path d="m5 12 4 4L19 6" />
                        </Icon>
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className={`de-task-title${isDone ? ' is-done' : ''}`}>{task.title}</div>
                        <div className="de-task-meta">
                          {task.dueDate ? formatDate(task.dueDate) : 'Без даты'} · {DEAL_TASK_PRIORITY_LABELS[task.priority] ?? task.priority}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {tab === 'showings' && (
            <div className="de-tab-body">
              <div className="de-showings-head">
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--c-muted)' }}>
                  {deal.showings.length > 0
                    ? `${deal.showings.length} показ${deal.showings.length === 1 ? '' : deal.showings.length < 5 ? 'а' : 'ов'}`
                    : 'Показов пока нет'}
                </div>
                <Button type="button" onClick={() => setShowingModalOpen(true)}>
                  + Назначить показ
                </Button>
              </div>

              {deal.showings.length === 0 ? (
                <div className="de-task-empty">
                  Показов пока нет
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      onClick={() => setShowingModalOpen(true)}
                      style={{
                        appearance: 'none',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--c-accent)',
                        fontSize: 12.5,
                        fontWeight: 700,
                      }}
                    >
                      Назначить первый показ →
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  {deal.showings.map((showing) => (
                    <div key={showing.id} className="de-showing-row">
                      <div className="de-showing-head">
                        <span className="de-showing-time">{formatDateTime(showing.scheduledAt)}</span>
                        <StatusBadge tone={SHOWING_TONES[showing.result]}>
                          {SHOWING_LABELS[showing.result]}
                        </StatusBadge>
                      </div>
                      {showing.notes ? <p className="de-showing-notes">{showing.notes}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="de-tab-body">
              {deal.activities.length === 0 ? (
                <div className="de-task-empty">История пока пустая</div>
              ) : (
                <div>
                  {deal.activities.map((activity) => (
                    <div key={activity.id} className="de-history-row">
                      <span className="de-history-dot" aria-hidden="true" />
                      <div style={{ minWidth: 0 }}>
                        <div className="de-history-title">{activity.title}</div>
                        <div className="de-history-meta">{formatDate(activity.createdAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'documents' && (
            <div className="de-tab-body">
              <div className="de-info-card">
                <div className="de-info-card-title">Заглушка документов</div>
                <p className="de-info-card-text">
                  Таблица <code>deal_documents</code> уже есть в базе. Сейчас блок показывает будущую
                  точку загрузки договоров и актов.
                </p>
              </div>
            </div>
          )}
        </section>

        <aside className="de-aside">
          {deal.dealType === 'rent' && (
            <div className="de-aside-card">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <h2 className="de-aside-title">Арендные действия</h2>
                  <p className="de-aside-sub">Двигают этап, создают задачи, показы и историю.</p>
                </div>
                <StatusBadge tone="accent">Аренда</StatusBadge>
              </div>

              <div className="de-rent-action-block">
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--c-muted-2)',
                  }}
                >
                  Показ
                </span>
                <input
                  type="datetime-local"
                  value={quickShowingAt}
                  onChange={(event) => setQuickShowingAt(event.target.value)}
                  className="de-rent-action-input"
                />
                <div style={{ marginTop: 8 }}>
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    loading={quickActionSaving === 'schedule_showing'}
                    onClick={() => void runRentAction('schedule_showing')}
                  >
                    Запланировать показ
                  </Button>
                </div>
              </div>

              <div className="de-rent-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  disabled={quickActionSaving !== null}
                  onClick={() => void runRentAction('showing_liked')}
                  className="de-rent-action-btn"
                >
                  Понравилось после показа
                </button>
                <button
                  type="button"
                  disabled={quickActionSaving !== null}
                  onClick={() => void runRentAction('ready_deposit')}
                  className="de-rent-action-btn"
                >
                  Готов внести депозит
                </button>
                <button
                  type="button"
                  disabled={quickActionSaving !== null}
                  onClick={() => void runRentAction('to_contract')}
                  className="de-rent-action-btn"
                >
                  Перевести в договор
                </button>
                <button
                  type="button"
                  disabled={quickActionSaving !== null}
                  onClick={() => void runRentAction('move_in')}
                  className="de-rent-action-btn is-positive"
                >
                  Заселён
                </button>
                <button
                  type="button"
                  disabled={quickActionSaving !== null}
                  onClick={() => void runRentAction('reject')}
                  className="de-rent-action-btn is-negative"
                >
                  Отказ
                </button>
              </div>
            </div>
          )}

          <div className="de-aside-card">
            <h2 className="de-aside-title">Этап</h2>
            <div className="de-stage-list">
              {(deal.dealType === 'rent' ? RENT_STAGES : STAGES).map((stage) => {
                const isActive = deal.pipelineStage === stage.value
                return (
                  <button
                    key={stage.value}
                    type="button"
                    disabled={savingStage}
                    onClick={() => void changeStage(stage.value)}
                    className={`de-stage-btn${isActive ? ' is-active' : ''}`}
                  >
                    {stage.label}
                    {isActive ? (
                      <Icon>
                        <path d="m5 12 4 4L19 6" />
                      </Icon>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="de-aside-card">
            <h2 className="de-aside-title">Ближайший шаг</h2>
            {openTasks[0] ? (
              <div className="de-next-card">
                <div className="de-next-title">{openTasks[0].title}</div>
                <div className="de-next-meta">{formatDate(openTasks[0].dueDate)}</div>
              </div>
            ) : (
              <p className="de-empty-text">Открытых задач нет.</p>
            )}
          </div>
        </aside>
      </div>

      {showingModalOpen && deal && id && (
        <ScheduleShowingModal
          dealId={id}
          deal={deal}
          onClose={() => setShowingModalOpen(false)}
          onCreated={async () => {
            setShowingModalOpen(false)
            setNotice('Показ добавлен')
            await load()
          }}
        />
      )}
      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Удалить сделку?"
        description="Сделка и связанная история действий будут удалены. Действие нельзя отменить."
        tone="danger"
        confirmLabel="Удалить"
        onConfirm={confirmDeleteDeal}
        onCancel={() => setConfirmDeleteOpen(false)}
        loading={deleting}
      />
      <ModalShell
        open={rejectDialogOpen}
        onClose={() => {
          if (quickActionSaving === 'reject') return
          setRejectDialogOpen(false)
        }}
        size="sm"
        title="Причина отказа"
        subtitle="Укажите короткую причину, чтобы сохранить контекст по сделке. Можно оставить пустым — сохраним стандартную причину."
        footer={
          <>
            <button
              type="button"
              className="cm-action ghost"
              onClick={() => setRejectDialogOpen(false)}
              disabled={quickActionSaving === 'reject'}
            >
              Отмена
            </button>
            <div className="cm-spacer" />
            <button
              type="button"
              className="cm-action danger"
              onClick={() => void confirmReject()}
              disabled={quickActionSaving === 'reject'}
              autoFocus
            >
              {quickActionSaving === 'reject' ? '…' : 'Сохранить отказ'}
            </button>
          </>
        }
      >
        <div className="dm-field">
          <label htmlFor="reject-reason-input">Комментарий</label>
          <textarea
            id="reject-reason-input"
            className="dm-input"
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            rows={4}
            maxLength={500}
            placeholder="Например: клиент выбрал другой объект"
            disabled={quickActionSaving === 'reject'}
          />
        </div>
      </ModalShell>
    </div>
  )
}
