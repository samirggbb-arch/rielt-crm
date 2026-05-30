import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { Button } from '@/components/ui/Button'
import { formatLocalDate, formatLocalDateTime, toUTC } from '@/utils/date'
import { formatEmail, formatPhone, getTelegramId } from '@/utils/formatContact'
import type { Deal, DealRentDetails, DealShowingResult, DealStage, DealStatus, DealTaskPriority, DealType, RentAction } from '@/types/deal'
import ScheduleShowingModal from '@/features/deals/components/ScheduleShowingModal'

type Tab = 'overview' | 'tasks' | 'showings' | 'history' | 'documents'

const STAGES: { value: DealStage; label: string; tone: string }[] = [
  { value: 'inquiry', label: 'Запрос', tone: 'bg-slate-100 text-slate-700' },
  { value: 'viewing', label: 'Показ', tone: 'bg-amber-100 text-amber-700' },
  { value: 'offer', label: 'Офер', tone: 'bg-blue-100 text-blue-700' },
  { value: 'closed', label: 'Закрыто', tone: 'bg-emerald-100 text-emerald-700' },
  { value: 'cancelled', label: 'Отменено', tone: 'bg-rose-100 text-rose-700' },
]

const RENT_STAGES: { value: DealStage; label: string; tone: string }[] = [
  { value: 'new_lead', label: 'Новый лид', tone: 'bg-slate-100 text-slate-700' },
  { value: 'call', label: 'Созвон', tone: 'bg-cyan-100 text-cyan-700' },
  { value: 'viewing', label: 'Показ', tone: 'bg-amber-100 text-amber-700' },
  { value: 'thinking', label: 'Думает', tone: 'bg-violet-100 text-violet-700' },
  { value: 'documents', label: 'Документы', tone: 'bg-blue-100 text-blue-700' },
  { value: 'contract', label: 'Договор', tone: 'bg-indigo-100 text-indigo-700' },
  { value: 'move_in', label: 'Заселён', tone: 'bg-emerald-100 text-emerald-700' },
  { value: 'rejected', label: 'Отказ', tone: 'bg-rose-100 text-rose-700' },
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

const RENT_DECISIONS: Record<string, string> = {
  new: 'Новый',
  thinking: 'Думает',
  ready_deposit: 'Готов внести депозит',
  docs: 'Собирает документы',
  rejected: 'Отказ',
}

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value)
}

const formatDate = formatLocalDate
const formatDateTime = formatLocalDateTime

function stageTone(stageValue: DealStage, dealType: DealType) {
  return (dealType === 'rent' ? RENT_STAGES : STAGES).find((stage) => stage.value === stageValue)?.tone || 'bg-slate-100 text-slate-700'
}

function stageLabel(stageValue: DealStage, dealType: DealType) {
  return (dealType === 'rent' ? RENT_STAGES : STAGES).find((stage) => stage.value === stageValue)?.label || stageValue
}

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

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
      <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-slate-400">{label}</div>
      <div className="mt-1 font-display text-[18px] font-extrabold tracking-normal text-slate-950">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] font-semibold text-slate-400">{hint}</div> : null}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-extrabold text-slate-800">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  )
}

const fieldClass = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50'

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
    if (probability === null || Number.isNaN(probability) || probability < 0 || probability > 100) return setError('Вероятность должна быть от 0 до 100')
    setSavingDetails(true)
    setError('')
    try {
      const res = await dealsApi.update(id, {
        title: form.title.trim() || null,
        dealType: form.dealType,
        pipelineStage: form.pipelineStage,
        status: statusFromStage(form.pipelineStage),
        amount,
        commissionPercent: commissionPercent === null || Number.isNaN(commissionPercent) ? null : commissionPercent,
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
      setNotice('Этап сделки обновлен')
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
      await dealsApi.createTask(id, { title: taskTitle.trim(), dueDate: taskDueDate || null, priority: taskPriority })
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
    const payload: { action: RentAction; scheduledAt?: string | null; notes?: string | null; reason?: string | null } = { action }

    if (action === 'schedule_showing') {
      if (!quickShowingAt) return setError('Укажите дату и время показа')
      payload.scheduledAt = toUTC(quickShowingAt)
    }

    if (action === 'reject') {
      const reason = window.prompt('Причина отказа')
      if (reason === null) return
      payload.reason = reason.trim() || 'Отказ арендатора'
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

  async function deleteDeal() {
    if (!id || !confirm('Удалить сделку?')) return
    try {
      await dealsApi.delete(id)
      navigate('/app/deals', { state: { notice: 'Сделка удалена' } })
    } catch {
      setError('Не удалось удалить сделку')
    }
  }

  const openTasks = useMemo(() => deal?.tasks.filter((task) => task.status === 'open') ?? [], [deal])

  if (loading) return <div className="p-5 text-sm font-semibold text-slate-400">Загрузка сделки...</div>

  if (loadError || !deal) {
    return (
      <div className="p-5">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">{loadError || 'Сделка не найдена'}</div>
        <Link to="/app/deals" className="mt-4 inline-flex text-sm font-semibold text-blue-600 hover:underline">Назад к сделкам</Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F4F6FB] text-[13px]">
      <div className="border-b border-slate-100 bg-white px-5 py-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Link to="/app/deals" className="text-slate-500 hover:text-blue-600">Сделки</Link>
              <span className="text-slate-300">›</span>
              <span className="text-slate-950">Карточка</span>
            </div>
            <h1 className="mt-2 font-display text-[26px] font-extrabold tracking-normal text-slate-950">{deal.title}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold ${stageTone(deal.pipelineStage, deal.dealType)}`}>{stageLabel(deal.pipelineStage, deal.dealType)}</span>
              <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-extrabold text-blue-600">{DEAL_TYPE_LABELS[deal.dealType]}</span>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold text-slate-500">{deal.probability}%</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="h-9 px-3 text-xs" onClick={() => navigate('/app/deals')}>К воронке</Button>
            <Button type="button" variant="danger" className="h-9 px-3 text-xs" onClick={deleteDeal}>Удалить</Button>
          </div>
        </div>
      </div>

      <main className="px-5 py-4">
        {(notice || error) ? (
          <div className={`mb-4 rounded-xl border px-3 py-2 text-sm font-semibold ${error ? 'border-red-200 bg-red-50 text-red-600' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
            {error || notice}
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-4">
          <Metric label="Сумма" value={formatMoney(deal.amount)} />
          <Metric label="Комиссия" value={deal.commissionAmount !== null ? formatMoney(deal.commissionAmount) : 'Не указана'} hint={deal.commissionPercent !== null ? `${deal.commissionPercent}%` : undefined} />
          <Metric label="План закрытия" value={formatDate(deal.expectedCloseDate)} />
          <Metric label="Задачи / показы" value={`${openTasks.length} / ${deal.showings.length}`} />
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_300px]">
          <section className="rounded-xl border border-slate-100 bg-white shadow-sm">
            <div className="flex gap-1 border-b border-slate-100 px-4 pt-3">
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
                  onClick={() => setTab(value as Tab)}
                  className={`border-b-2 px-3 py-2.5 text-xs font-bold ${tab === value ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'overview' ? (
              <form onSubmit={saveDetails} className="p-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl bg-[#F8FAFF] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Клиент</div>
                    <div className="mt-1.5 text-[15px] font-extrabold text-slate-950">{deal.client?.fullName || 'Не выбран'}</div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-500">{
                      (() => {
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
                      })()
                    }</div>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFF] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Объект</div>
                    <div className="mt-1.5 text-[15px] font-extrabold text-slate-950">{deal.property?.address || 'Не выбран'}</div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-500">{deal.property ? formatMoney(deal.property.price) : 'Цена не указана'}</div>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <Field label="Название"><input className={fieldClass} value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} /></Field>
                  <Field label="Тип сделки">
                    <select className={fieldClass} value={form.dealType} onChange={(e) => {
                      const nextType = e.target.value as DealType
                      setForm((p) => ({ ...p, dealType: nextType, pipelineStage: nextType === 'rent' ? 'new_lead' : 'inquiry' }))
                    }}>
                      <option value="purchase">Покупка</option>
                      <option value="sale">Продажа</option>
                      <option value="rent">Аренда</option>
                      <option value="commercial">Коммерция</option>
                    </select>
                  </Field>
                  <Field label="Этап">
                    <select className={fieldClass} value={form.pipelineStage} onChange={(e) => setForm((p) => ({ ...p, pipelineStage: e.target.value as DealStage }))}>
                      {(form.dealType === 'rent' ? RENT_STAGES : STAGES).map((stage) => <option key={stage.value} value={stage.value}>{stage.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Сумма, ₽"><input className={fieldClass} value={form.amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} /></Field>
                  <Field label="Комиссия, %"><input className={fieldClass} value={form.commissionPercent} onChange={(e) => setForm((p) => ({ ...p, commissionPercent: e.target.value }))} /></Field>
                  <Field label="Вероятность, %"><input className={fieldClass} value={form.probability} onChange={(e) => setForm((p) => ({ ...p, probability: e.target.value }))} /></Field>
                  <Field label="Дата закрытия"><input type="date" className={fieldClass} value={form.expectedCloseDate} onChange={(e) => setForm((p) => ({ ...p, expectedCloseDate: e.target.value }))} /></Field>
                  {form.dealType === 'rent' ? (
                    <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-3 md:col-span-2">
                      <div className="mb-3">
                        <div className="text-sm font-extrabold text-teal-900">Арендатор и условия аренды</div>
                        <div className="mt-0.5 text-xs font-semibold text-teal-700">Быстрые поля для частной аренды.</div>
                      </div>
                      <div className="grid gap-3 md:grid-cols-3">
                        <Field label="Дата заезда"><input type="date" className={fieldClass} value={form.rentDetails.moveInDate || ''} onChange={(e) => setForm((p) => ({ ...p, rentDetails: { ...p.rentDetails, moveInDate: e.target.value } }))} /></Field>
                        <Field label="Срок аренды"><input className={fieldClass} value={form.rentDetails.leaseTerm || ''} onChange={(e) => setForm((p) => ({ ...p, rentDetails: { ...p.rentDetails, leaseTerm: e.target.value } }))} placeholder="11 месяцев" /></Field>
                        <Field label="Депозит"><input className={fieldClass} value={form.rentDetails.deposit || ''} onChange={(e) => setForm((p) => ({ ...p, rentDetails: { ...p.rentDetails, deposit: e.target.value } }))} placeholder="85 000 ₽" /></Field>
                        <Field label="Жильцы"><input className={fieldClass} value={form.rentDetails.residents || ''} onChange={(e) => setForm((p) => ({ ...p, rentDetails: { ...p.rentDetails, residents: e.target.value } }))} placeholder="2 взрослых" /></Field>
                        <Field label="Животные"><input className={fieldClass} value={form.rentDetails.pets || ''} onChange={(e) => setForm((p) => ({ ...p, rentDetails: { ...p.rentDetails, pets: e.target.value } }))} placeholder="без животных" /></Field>
                        <Field label="Решение">
                          <select className={fieldClass} value={form.rentDetails.tenantDecision || 'new'} onChange={(e) => setForm((p) => ({ ...p, rentDetails: { ...p.rentDetails, tenantDecision: e.target.value } }))}>
                            {Object.entries(RENT_DECISIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        </Field>
                      </div>
                    </div>
                  ) : null}
                  <label className="block md:col-span-2">
                    <span className="text-xs font-extrabold text-slate-800">Заметки</span>
                    <textarea className="mt-1.5 min-h-[92px] w-full rounded-lg border border-slate-200 px-3 py-2 text-[13px] font-medium text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
                  </label>
                </div>
                <div className="mt-4 flex justify-end">
                  <Button type="submit" loading={savingDetails} className="h-9 px-4 text-xs">Сохранить</Button>
                </div>
              </form>
            ) : null}

            {tab === 'tasks' ? (
              <div className="p-4">
                <form onSubmit={createTask} className="grid gap-2 rounded-xl border border-slate-100 bg-[#F8FAFF] p-3 md:grid-cols-[1fr_145px_130px_auto]">
                  <input value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Следующий шаг" className={fieldClass} />
                  <input type="date" value={taskDueDate} onChange={(event) => setTaskDueDate(event.target.value)} className={fieldClass} />
                  <select value={taskPriority} onChange={(event) => setTaskPriority(event.target.value as DealTaskPriority)} className={fieldClass}>
                    <option value="low">Низкий</option>
                    <option value="normal">Обычный</option>
                    <option value="high">Высокий</option>
                  </select>
                  <Button type="submit" loading={taskSaving} className="h-9 text-xs">Добавить</Button>
                </form>
                <div className="mt-3 space-y-2">
                  {deal.tasks.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm font-semibold text-slate-400">Задач пока нет</div> : null}
                  {deal.tasks.map((task) => (
                    <div key={task.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3">
                      <button type="button" disabled={task.status === 'done'} onClick={() => void completeTask(task.id)} className={`grid h-6 w-6 place-items-center rounded-md border ${task.status === 'done' ? 'border-emerald-300 bg-emerald-100 text-emerald-700' : 'border-slate-300 text-slate-300 hover:border-emerald-400 hover:text-emerald-600'}`}>
                        <Icon className="h-3.5 w-3.5"><path d="m5 12 4 4L19 6" /></Icon>
                      </button>
                      <div className="flex-1">
                        <div className={`text-sm font-extrabold ${task.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-950'}`}>{task.title}</div>
                        <div className="mt-0.5 text-xs font-semibold text-slate-400">{task.dueDate ? formatDate(task.dueDate) : 'Без даты'} · {task.priority}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {tab === 'showings' ? (
              <div className="p-4">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-500">
                    {deal.showings.length > 0 ? `${deal.showings.length} показ${deal.showings.length === 1 ? '' : deal.showings.length < 5 ? 'а' : 'ов'}` : 'Показов пока нет'}
                  </div>
                  <Button
                    type="button"
                    className="h-9 px-4 text-xs"
                    onClick={() => setShowingModalOpen(true)}
                  >
                    + Назначить показ
                  </Button>
                </div>
                <div className="space-y-2">
                  {deal.showings.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
                      <div className="text-sm font-semibold text-slate-400">Показов пока нет</div>
                      <button
                        type="button"
                        onClick={() => setShowingModalOpen(true)}
                        className="mt-3 text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Назначить первый показ →
                      </button>
                    </div>
                  ) : null}
                  {deal.showings.map((showing) => (
                    <div key={showing.id} className="rounded-xl border border-slate-100 bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold text-slate-950">{formatDateTime(showing.scheduledAt)}</div>
                        <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-extrabold text-blue-600">{SHOWING_LABELS[showing.result]}</span>
                      </div>
                      {showing.notes ? <p className="mt-1.5 text-sm font-medium text-slate-500">{showing.notes}</p> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {tab === 'history' ? (
              <div className="space-y-3 p-4">
                {deal.activities.length === 0 ? <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm font-semibold text-slate-400">История пока пустая</div> : null}
                {deal.activities.map((activity) => (
                  <div key={activity.id} className="flex gap-3 border-b border-slate-100 pb-3 last:border-b-0">
                    <span className="mt-1 h-2.5 w-2.5 rounded-full bg-blue-500" />
                    <div>
                      <div className="text-sm font-extrabold text-slate-950">{activity.title}</div>
                      <div className="mt-0.5 text-xs font-semibold text-slate-400">{formatDate(activity.createdAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {tab === 'documents' ? (
              <div className="p-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="text-sm font-extrabold text-amber-800">Заглушка документов</div>
                  <p className="mt-1.5 text-sm font-medium leading-6 text-amber-700">Таблица `deal_documents` уже есть в базе. Сейчас блок показывает будущую точку загрузки договоров и актов.</p>
                </div>
              </div>
            ) : null}
          </section>

          <aside className="space-y-3">
            {deal.dealType === 'rent' ? (
              <div className="rounded-xl border border-teal-100 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-extrabold">Арендные действия</h2>
                    <p className="mt-1 text-xs font-semibold leading-5 text-slate-500">Двигают этап, создают задачи, показы и историю.</p>
                  </div>
                  <span className="rounded-md bg-teal-50 px-2 py-1 text-[11px] font-extrabold text-teal-700">Аренда</span>
                </div>

                <div className="mt-3 rounded-lg border border-slate-100 bg-[#F8FAFF] p-2">
                  <label className="text-[11px] font-extrabold uppercase tracking-[0.04em] text-slate-400">Показ</label>
                  <input
                    type="datetime-local"
                    value={quickShowingAt}
                    onChange={(event) => setQuickShowingAt(event.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="mt-2 h-8 w-full text-xs"
                    loading={quickActionSaving === 'schedule_showing'}
                    onClick={() => void runRentAction('schedule_showing')}
                  >
                    Запланировать показ
                  </Button>
                </div>

                <div className="mt-2 grid gap-2">
                  <button type="button" disabled={quickActionSaving !== null} onClick={() => void runRentAction('showing_liked')} className="rounded-lg border border-slate-100 px-3 py-2 text-left text-xs font-extrabold text-slate-700 transition hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-60">
                    Понравилось после показа
                  </button>
                  <button type="button" disabled={quickActionSaving !== null} onClick={() => void runRentAction('ready_deposit')} className="rounded-lg border border-slate-100 px-3 py-2 text-left text-xs font-extrabold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60">
                    Готов внести депозит
                  </button>
                  <button type="button" disabled={quickActionSaving !== null} onClick={() => void runRentAction('to_contract')} className="rounded-lg border border-slate-100 px-3 py-2 text-left text-xs font-extrabold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-60">
                    Перевести в договор
                  </button>
                  <button type="button" disabled={quickActionSaving !== null} onClick={() => void runRentAction('move_in')} className="rounded-lg border border-emerald-100 px-3 py-2 text-left text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-60">
                    Заселён
                  </button>
                  <button type="button" disabled={quickActionSaving !== null} onClick={() => void runRentAction('reject')} className="rounded-lg border border-rose-100 px-3 py-2 text-left text-xs font-extrabold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60">
                    Отказ
                  </button>
                </div>
              </div>
            ) : null}

            <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
              <h2 className="font-display text-base font-extrabold">Этап</h2>
              <div className="mt-3 space-y-1.5">
                {(deal.dealType === 'rent' ? RENT_STAGES : STAGES).map((stage) => (
                  <button key={stage.value} type="button" disabled={savingStage} onClick={() => void changeStage(stage.value)} className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-extrabold transition ${deal.pipelineStage === stage.value ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-100 text-slate-600 hover:bg-slate-50'}`}>
                    {stage.label}
                    {deal.pipelineStage === stage.value ? <Icon><path d="m5 12 4 4L19 6" /></Icon> : null}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
              <h2 className="font-display text-base font-extrabold">Ближайший шаг</h2>
              {openTasks[0] ? (
                <div className="mt-3 rounded-xl bg-amber-50 p-3">
                  <div className="text-sm font-extrabold text-amber-800">{openTasks[0].title}</div>
                  <div className="mt-0.5 text-xs font-semibold text-amber-700">{formatDate(openTasks[0].dueDate)}</div>
                </div>
              ) : (
                <p className="mt-2 text-sm font-medium text-slate-500">Открытых задач нет.</p>
              )}
            </div>
          </aside>
        </div>
      </main>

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
    </div>
  )
}
