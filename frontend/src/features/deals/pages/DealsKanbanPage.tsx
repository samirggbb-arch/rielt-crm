import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { Button } from '@/components/ui/Button'
import type { Client } from '@/types/client'
import type { Deal, DealFormData, DealRentDetails, DealStage, DealStatus, DealType, PropertySelectOption } from '@/types/deal'

interface LocationState { notice?: string }

type ViewMode = 'kanban' | 'list' | 'table'
type PipelineFilter = 'all' | DealType

const SALES_COLUMNS: {
  stage: DealStage
  label: string
  dot: string
  badge: string
  title: string
}[] = [
  { stage: 'inquiry', label: 'Запрос', dot: 'bg-slate-500', badge: 'bg-slate-500 text-white', title: 'Запрос' },
  { stage: 'viewing', label: 'Показ', dot: 'bg-amber-500', badge: 'bg-amber-500 text-white', title: 'Показ' },
  { stage: 'offer', label: 'Предложение', dot: 'bg-blue-600', badge: 'bg-blue-600 text-white', title: 'Предложение' },
  { stage: 'closed', label: 'Закрыта', dot: 'bg-emerald-500', badge: 'bg-emerald-500 text-white', title: 'Закрыта' },
  { stage: 'cancelled', label: 'Отменена', dot: 'bg-rose-500', badge: 'bg-rose-500 text-white', title: 'Отменена' },
]

const RENT_COLUMNS: typeof SALES_COLUMNS = [
  { stage: 'new_lead', label: 'Новый лид', dot: 'bg-slate-500', badge: 'bg-slate-500 text-white', title: 'Новый лид' },
  { stage: 'call', label: 'Созвон', dot: 'bg-cyan-500', badge: 'bg-cyan-500 text-white', title: 'Созвон' },
  { stage: 'viewing', label: 'Показ', dot: 'bg-amber-500', badge: 'bg-amber-500 text-white', title: 'Показ' },
  { stage: 'thinking', label: 'Думает', dot: 'bg-violet-500', badge: 'bg-violet-500 text-white', title: 'Думает' },
  { stage: 'documents', label: 'Документы', dot: 'bg-blue-600', badge: 'bg-blue-600 text-white', title: 'Документы' },
  { stage: 'contract', label: 'Договор', dot: 'bg-indigo-600', badge: 'bg-indigo-600 text-white', title: 'Договор' },
  { stage: 'move_in', label: 'Заселён', dot: 'bg-emerald-500', badge: 'bg-emerald-500 text-white', title: 'Заселён' },
  { stage: 'rejected', label: 'Отказ', dot: 'bg-rose-500', badge: 'bg-rose-500 text-white', title: 'Отказ' },
]

const STATUS_LABELS: Record<DealStatus, string> = {
  inquiry: 'Запрос',
  viewing: 'Показ',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
}

const STATUS_PILLS: Record<DealStatus, string> = {
  inquiry: 'bg-slate-100 text-slate-600',
  viewing: 'bg-amber-100 text-amber-700',
  offer: 'bg-blue-100 text-blue-700',
  closed: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-rose-100 text-rose-700',
}

const DEAL_TYPE_LABELS: Record<DealType, string> = {
  purchase: 'Покупка',
  sale: 'Продажа',
  rent: 'Аренда',
  commercial: 'Коммерция',
}

const STAGE_LABELS: Record<DealStage, string> = {
  inquiry: 'Запрос',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
  new_lead: 'Новый лид',
  call: 'Созвон',
  viewing: 'Показ',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  rejected: 'Отказ',
}

function statusFromStage(stage: DealStage): DealStatus {
  if (stage === 'new_lead' || stage === 'call') return 'inquiry'
  if (stage === 'thinking') return 'viewing'
  if (stage === 'documents' || stage === 'contract') return 'offer'
  if (stage === 'move_in') return 'closed'
  if (stage === 'rejected') return 'cancelled'
  return stage
}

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

function formatAmount(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value) + ' ₽'
}

function parseNumberInput(value: string) {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  return normalized ? Number(normalized) : null
}

function formatDate(dateStr: string | null) {
  if (!dateStr) return 'Дата не указана'
  return new Date(dateStr).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })
}

function stuckDays(deal: Deal) {
  if (deal.pipelineStage === 'move_in' || deal.pipelineStage === 'rejected' || deal.status === 'closed' || deal.status === 'cancelled') return 0
  return Math.floor((Date.now() - new Date(deal.updatedAt).getTime()) / 86_400_000)
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '—'
}

function matchesSearch(deal: Deal, search: string) {
  const query = search.trim().toLowerCase()
  if (!query) return true
  return [
    deal.client?.fullName,
    deal.client?.phone,
    deal.client?.email,
    deal.property?.address,
    String(deal.amount),
    deal.notes,
    STATUS_LABELS[deal.status],
    STAGE_LABELS[deal.pipelineStage],
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(query))
}

function DealCard({
  deal,
  onOpen,
  onDelete,
  onDragStart,
  deleting,
}: {
  deal: Deal
  onOpen: () => void
  onDelete: () => void
  onDragStart: () => void
  deleting: boolean
}) {
  const clientName = deal.client?.fullName ?? 'Без клиента'
  const objectName = deal.property?.address ?? 'Объект не указан'
  const commission = deal.commissionAmount
  const openTask = deal.tasks?.find((task) => task.status === 'open')
  const idleDays = stuckDays(deal)
  const isStuck = idleDays >= 5

  return (
    <article
      draggable
      onDragStart={onDragStart}
      className="cursor-grab rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition hover:border-blue-200 hover:shadow-md active:cursor-grabbing"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <span className={`inline-flex rounded-md px-2 py-0.5 text-[10.5px] font-extrabold ${STATUS_PILLS[deal.status]}`}>
            <span className="inline-flex items-center gap-1.5">
              {isStuck ? <span className="h-2 w-2 rounded-full bg-red-500" title={`Без движения ${idleDays} дней`} /> : null}
              {STAGE_LABELS[deal.pipelineStage] || DEAL_TYPE_LABELS[deal.dealType]}
            </span>
          </span>
          <h3 className="mt-2 line-clamp-2 text-[13px] font-extrabold leading-snug text-slate-950">
            {deal.title || objectName}
          </h3>
          <div className="mt-1.5 flex items-center gap-1.5 text-[12px] font-bold text-slate-500">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-[8px] text-white">
              {initials(clientName)}
            </span>
            <span className="line-clamp-1">{clientName}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
          title="Удалить"
        >
          <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /></Icon>
        </button>
      </div>

      <div className="border-t border-slate-100 pt-2.5">
        <div className="flex items-baseline gap-2">
          <div className="text-base font-extrabold text-slate-950">{formatAmount(deal.amount)}</div>
          {deal.commissionPercent !== null ? (
            <div className="text-[11px] font-bold text-emerald-500">+{deal.commissionPercent}%</div>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18" /></Icon>
            {deal.status === 'closed' ? `Закрыта ${formatDate(deal.closedAt)}` : formatDate(deal.expectedCloseDate)}
          </span>
          {commission !== null ? (
            <span className="text-emerald-500">= {formatAmount(commission)}</span>
          ) : null}
          <span>{deal.probability}%</span>
        </div>
        {openTask ? (
          <div className="next-step-inline" title={openTask.title}>
            <span className="next-step-arrow">→</span>
            <span className="next-step-text">{openTask.title}</span>
          </div>
        ) : null}
        {deal.dealType === 'rent' && deal.rentDetails?.moveInDate ? (
          <div className="mt-2 rounded-lg bg-teal-50 px-2.5 py-2 text-[11.5px] font-bold text-teal-700">
            Заезд: {formatDate(String(deal.rentDetails.moveInDate))}
          </div>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-indigo-300 to-blue-600 text-[10px] font-bold text-white">
            {initials(clientName)}
          </span>
          <span className="text-[12px] font-bold text-slate-500">{clientName}</span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onOpen}
            className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600"
            title="Открыть сделку"
          >
            <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
          </button>
        </div>
      </div>
    </article>
  )
}

export function CreateDealModal({
  defaultStage = 'inquiry',
  defaultType = 'purchase',
  defaultClientId,
  onClose,
  onCreated,
}: {
  defaultStage?: DealStage
  defaultType?: DealType
  defaultClientId?: string
  onClose: () => void
  onCreated: (deal: Deal) => void
}) {
  const [clients, setClients] = useState<Client[]>([])
  const [properties, setProperties] = useState<PropertySelectOption[]>([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [pipelineStage, setPipelineStage] = useState<DealStage>(defaultStage)
  const [title, setTitle] = useState('')
  const [dealType, setDealType] = useState<DealType>(defaultType)
  const [probability, setProbability] = useState('25')
  const [clientId, setClientId] = useState('')
  const [propertyId, setPropertyId] = useState('')
  const [amount, setAmount] = useState('')
  const [commissionPercent, setCommissionPercent] = useState('')
  const [expectedCloseDate, setExpectedCloseDate] = useState('')
  const [notes, setNotes] = useState('')
  const [rentDetails, setRentDetails] = useState<DealRentDetails>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)

  const isRentDeal = dealType === 'rent'
  const selectedClient = clients.find((client) => client.id === clientId)
  const amountLabel = isRentDeal ? 'Арендная плата, ₽/мес' : 'Сумма сделки, ₽'
  const amountPlaceholder = isRentDeal ? '85 000' : '25 000 000'
  const titlePlaceholder = isRentDeal
    ? `Аренда квартиры для ${selectedClient?.fullName || '[Клиент]'}`
    : 'Покупка квартиры для семьи Кузнецовых'
  const closeDateLabel = isRentDeal ? 'Дата заезда' : 'Планируемая дата закрытия'

  useEffect(() => {
    let alive = true
    Promise.all([dealsApi.clientsForSelect(), dealsApi.propertiesForSelect()])
      .then(([clientsRes, propertiesRes]) => {
        if (!alive) return
        setClients(clientsRes.data.data)
        setProperties(propertiesRes.data)
        if (defaultClientId && clientsRes.data.data.some((client) => client.id === defaultClientId)) setClientId(defaultClientId)
        else if (clientsRes.data.data[0]) setClientId(clientsRes.data.data[0].id)
        if (propertiesRes.data[0]) {
          setPropertyId(propertiesRes.data[0].id)
          setAmount(String(propertiesRes.data[0].price))
        }
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Не удалось загрузить клиентов и объекты')))
      .finally(() => { if (alive) setLoadingOptions(false) })

    return () => { alive = false }
  }, [defaultClientId])

  useEffect(() => {
    if (!isRentDeal || titleTouched) return
    setTitle(selectedClient ? `Аренда · ${selectedClient.fullName}` : '')
  }, [isRentDeal, selectedClient, titleTouched])

  useEffect(() => {
    if (isRentDeal && commissionPercent === '') setCommissionPercent('50')
    if (!isRentDeal && commissionPercent === '50') setCommissionPercent('')
  }, [isRentDeal, commissionPercent])

  function handlePropertyChange(id: string) {
    setPropertyId(id)
    const property = properties.find((item) => item.id === id)
    if (property && !amount) setAmount(String(property.price))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    const parsedAmount = parseNumberInput(amount)
    const parsedCommission = parseNumberInput(commissionPercent)
    const parsedProbability = parseNumberInput(probability)

    if (!clientId) {
      setError('Выберите клиента')
      return
    }
    if (parsedAmount === null || Number.isNaN(parsedAmount) || parsedAmount < 0) {
      setError('Укажите корректную сумму сделки')
      return
    }
    if (parsedCommission !== null && (Number.isNaN(parsedCommission) || parsedCommission < 0 || parsedCommission > 100)) {
      setError('Комиссия должна быть от 0 до 100%')
      return
    }

    const payload: DealFormData = {
      title: title.trim() || null,
      dealType,
      clientId,
      propertyId: propertyId || null,
      amount: parsedAmount,
      commissionPercent: parsedCommission,
      status: statusFromStage(pipelineStage),
      pipelineStage,
      probability: isRentDeal || parsedProbability === null || Number.isNaN(parsedProbability) ? 25 : parsedProbability,
      expectedCloseDate: expectedCloseDate || null,
      rentDetails: isRentDeal ? { ...rentDetails, moveInDate: expectedCloseDate || undefined } : {},
      notes: notes.trim() || null,
    }

    // eslint-disable-next-line no-console
    console.log('[CreateDeal] payload:', JSON.stringify({ dealType: payload.dealType, pipelineStage: payload.pipelineStage, status: payload.status }))
    setSaving(true)
    try {
      const res = await dealsApi.create(payload)
      // eslint-disable-next-line no-console
      console.log('[CreateDeal] response dealType:', res.data.dealType)
      onCreated(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось создать сделку'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 px-4 py-6 backdrop-blur-[1px]">
      <div className="mx-auto flex min-h-full max-w-3xl items-start justify-center">
        <div className="w-full overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <h2 className="text-xl font-extrabold tracking-normal text-slate-950">Новая сделка</h2>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition hover:bg-slate-50 hover:text-slate-700"
              title="Закрыть"
            >
              <Icon className="h-5 w-5"><path d="M18 6 6 18M6 6l12 12" /></Icon>
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="max-h-[calc(100vh-172px)] overflow-y-auto px-6 py-4">
              <section>
                <h3 className="text-base font-extrabold text-slate-950">Этап воронки</h3>
                <div className={`mt-2.5 grid gap-2 border-t border-slate-100 pt-3 ${dealType === 'rent' ? 'sm:grid-cols-4' : 'sm:grid-cols-5'}`}>
                  {(dealType === 'rent' ? RENT_COLUMNS : SALES_COLUMNS).map((column) => (
                    <button
                      key={column.stage}
                      type="button"
                      onClick={() => setPipelineStage(column.stage)}
                      className={`rounded-lg border px-2.5 py-2.5 text-center transition ${
                        pipelineStage === column.stage
                          ? 'border-blue-600 bg-blue-50 text-blue-600 ring-1 ring-blue-600'
                          : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`mx-auto mb-1.5 block h-2.5 w-2.5 rounded-full ${column.dot}`} />
                      <span className="text-xs font-extrabold">{column.label}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="mt-5">
                <h3 className="text-base font-extrabold text-slate-950">Основное</h3>
                <div className="mt-2.5 grid gap-3.5 border-t border-slate-100 pt-3 md:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">Тип сделки</span>
                    <select
                      value={dealType}
                      onChange={(event) => {
                        const nextType = event.target.value as DealType
                        setDealType(nextType)
                        setPipelineStage(nextType === 'rent' ? 'new_lead' : 'inquiry')
                      }}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-950 outline-none disabled:opacity-100"
                    >
                      <option value="purchase">Покупка</option>
                      <option value="sale">Продажа</option>
                      <option value="rent">Аренда</option>
                      <option value="commercial">Коммерция</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">Название сделки</span>
                    <input
                      value={title}
                      onChange={(event) => {
                        setTitleTouched(true)
                        setTitle(event.target.value)
                      }}
                      placeholder={titlePlaceholder}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">{amountLabel}</span>
                    <input
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      inputMode="decimal"
                      placeholder={amountPlaceholder}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">Клиент</span>
                    <select
                      value={clientId}
                      onChange={(event) => setClientId(event.target.value)}
                      disabled={loadingOptions}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50"
                    >
                      <option value="">{loadingOptions ? 'Загрузка...' : 'Выберите клиента'}</option>
                      {clients.map((client) => (
                        <option key={client.id} value={client.id}>{client.fullName}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">Объект</span>
                    <select
                      value={propertyId}
                      onChange={(event) => handlePropertyChange(event.target.value)}
                      disabled={loadingOptions}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50"
                    >
                      <option value="">{loadingOptions ? 'Загрузка...' : 'Не выбран'}</option>
                      {properties.map((property) => (
                        <option key={property.id} value={property.id}>{property.address}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">Комиссия, %</span>
                    <input
                      value={commissionPercent}
                      onChange={(event) => setCommissionPercent(event.target.value)}
                      inputMode="decimal"
                      placeholder={isRentDeal ? '50' : '3'}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </label>
                  <label className={isRentDeal ? 'hidden' : 'block'}>
                    <span className="text-xs font-extrabold text-slate-900">Вероятность, %</span>
                    <input
                      value={probability}
                      onChange={(event) => setProbability(event.target.value)}
                      inputMode="numeric"
                      placeholder="25"
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-extrabold text-slate-900">{closeDateLabel}</span>
                    <input
                      type="date"
                      value={expectedCloseDate}
                      onChange={(event) => setExpectedCloseDate(event.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </label>

                  {dealType === 'rent' ? (
                    <div className="md:col-span-2 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-extrabold text-teal-900">Быстрый сценарий аренды</h4>
                          <p className="mt-0.5 text-xs font-semibold text-teal-700">Поля для частника: заезд, депозит, жильцы и решение арендатора.</p>
                          <p className="mt-0.5 text-xs font-semibold text-teal-700">Дата заезда теперь задаётся в основном блоке формы.</p>
                        </div>
                      </div>
                      <div className="grid gap-3 md:grid-cols-3">
                        <label className="block">
                          <span className="text-xs font-extrabold text-teal-900">Срок аренды</span>
                          <input value={rentDetails.leaseTerm || ''} onChange={(event) => setRentDetails((current) => ({ ...current, leaseTerm: event.target.value }))} placeholder="11 месяцев" className="mt-1.5 h-10 w-full rounded-lg border border-teal-200 bg-white px-3 text-sm font-semibold outline-none" />
                        </label>
                        <label className="block">
                          <span className="text-xs font-extrabold text-teal-900">Депозит</span>
                          <input value={rentDetails.deposit || ''} onChange={(event) => setRentDetails((current) => ({ ...current, deposit: event.target.value }))} placeholder="85 000 ₽" className="mt-1.5 h-10 w-full rounded-lg border border-teal-200 bg-white px-3 text-sm font-semibold outline-none" />
                        </label>
                        <label className="block">
                          <span className="text-xs font-extrabold text-teal-900">Жильцы</span>
                          <input value={rentDetails.residents || ''} onChange={(event) => setRentDetails((current) => ({ ...current, residents: event.target.value }))} placeholder="2 взрослых" className="mt-1.5 h-10 w-full rounded-lg border border-teal-200 bg-white px-3 text-sm font-semibold outline-none" />
                        </label>
                        <label className="block">
                          <span className="text-xs font-extrabold text-teal-900">Животные / дети</span>
                          <input value={[rentDetails.pets, rentDetails.children].filter(Boolean).join(' · ')} onChange={(event) => setRentDetails((current) => ({ ...current, pets: event.target.value }))} placeholder="кот · без детей" className="mt-1.5 h-10 w-full rounded-lg border border-teal-200 bg-white px-3 text-sm font-semibold outline-none" />
                        </label>
                        <label className="block">
                          <span className="text-xs font-extrabold text-teal-900">Решение</span>
                          <select value={rentDetails.tenantDecision || 'new'} onChange={(event) => setRentDetails((current) => ({ ...current, tenantDecision: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-teal-200 bg-white px-3 text-sm font-semibold outline-none">
                            <option value="new">Новый</option>
                            <option value="thinking">Думает</option>
                            <option value="ready_deposit">Готов внести депозит</option>
                            <option value="docs">Собирает документы</option>
                            <option value="rejected">Отказ</option>
                          </select>
                        </label>
                      </div>
                    </div>
                  ) : null}

                  <label className="block md:col-span-2">
                    <span className="text-xs font-extrabold text-slate-900">Заметки</span>
                    <textarea
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      rows={3}
                      maxLength={2000}
                      placeholder="Ключевые договоренности, особенности..."
                      className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    />
                  </label>
                </div>
              </section>

              {error && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-600">
                  {error}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 bg-white px-6 py-4">
              <Button type="button" variant="secondary" className="h-10 rounded-lg px-6 text-sm" onClick={onClose}>
                Отмена
              </Button>
              <Button type="submit" loading={saving} className="h-10 rounded-lg bg-[#2D5BFF] px-6 text-sm shadow-lg shadow-blue-500/25">
                <Icon className="h-5 w-5"><path d="m5 12 4 4L19 6" /></Icon>
                Создать сделку
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default function DealsKanbanPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('kanban')
  const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>('rent')
  const [createOpen, setCreateOpen] = useState(false)
  const [createStage, setCreateStage] = useState<DealStage>('new_lead')
  const [createType, setCreateType] = useState<DealType>('rent')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const draggedId = useRef<string | null>(null)

  useEffect(() => {
    const state = location.state as LocationState | null
    if (state?.notice) {
      setNotice(state.notice)
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    void load()
  }, [])

  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = await dealsApi.getAll()
      setDeals(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить сделки'))
      setDeals([])
    } finally {
      setLoading(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Удалить сделку?')) return
    setDeletingId(id)
    try {
      await dealsApi.delete(id)
      setDeals((prev) => prev.filter((deal) => deal.id !== id))
      setNotice('Сделка удалена')
    } catch (err) {
      alert(getApiErrorMessage(err, 'Не удалось удалить сделку'))
    } finally {
      setDeletingId(null)
    }
  }

  function onDragStart(id: string) {
    draggedId.current = id
  }

  async function onDrop(stage: DealStage) {
    const id = draggedId.current
    draggedId.current = null
    if (!id) return
    const deal = deals.find((item) => item.id === id)
    if (!deal || deal.pipelineStage === stage) return

    const status = statusFromStage(stage)
    setDeals((prev) => prev.map((item) => (item.id === id ? { ...item, pipelineStage: stage, status } : item)))
    try {
      const res = await dealsApi.patchStage(id, stage)
      setDeals((prev) => prev.map((item) => (item.id === id ? res.data : item)))
    } catch {
      setDeals((prev) => prev.map((item) => (item.id === id ? deal : item)))
      alert('Не удалось обновить этап')
    }
  }

  function openCreate(stage: DealStage = pipelineFilter === 'rent' ? 'new_lead' : 'inquiry') {
    const type = pipelineFilter === 'all' ? 'purchase' : pipelineFilter
    setCreateType(type)
    setCreateStage(type === 'rent' && SALES_COLUMNS.some((item) => item.stage === stage) ? 'new_lead' : stage)
    setCreateOpen(true)
  }

  function handleCreated(deal: Deal) {
    setCreateOpen(false)
    setDeals((prev) => [deal, ...prev])
    setNotice('Сделка создана')
  }

  async function exportCsv() {
    setExporting(true)
    try {
      const res = await dealsApi.exportCsv()
      const url = URL.createObjectURL(res.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `deals-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      alert(getApiErrorMessage(err, 'Не удалось выгрузить CSV'))
    } finally {
      setExporting(false)
    }
  }

  const filteredDeals = useMemo(
    () => deals.filter((deal) => (pipelineFilter === 'all' || deal.dealType === pipelineFilter) && matchesSearch(deal, search)),
    [deals, pipelineFilter, search],
  )

  const totalAmount = filteredDeals.reduce((sum, deal) => sum + deal.amount, 0)
  const columns = pipelineFilter === 'rent' ? RENT_COLUMNS : SALES_COLUMNS
  const byStage = (stage: DealStage) => filteredDeals.filter((deal) => pipelineFilter === 'rent' ? (deal.pipelineStage || deal.status) === stage : deal.status === statusFromStage(stage))
  const typeCounts = {
    all: deals.length,
    purchase: deals.filter((deal) => deal.dealType === 'purchase').length,
    sale: deals.filter((deal) => deal.dealType === 'sale').length,
    rent: deals.filter((deal) => deal.dealType === 'rent').length,
    commercial: deals.filter((deal) => deal.dealType === 'commercial').length,
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-2.5 sm:px-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="text-slate-500">CRM</span>
          <span className="text-slate-300">›</span>
          <span className="text-slate-950">Сделки</span>
        </div>
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row xl:max-w-3xl">
          <div className="relative flex-1">
            <Icon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </Icon>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск по сделкам..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm font-medium text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:bg-white focus:ring-4 focus:ring-blue-50"
            />
          </div>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm"
            title="Уведомления"
          >
            <span className="relative">
              <Icon className="h-5 w-5"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7" /><path d="M10 21h4" /></Icon>
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 shadow-sm transition hover:border-blue-200 hover:text-blue-600 disabled:opacity-60"
          >
            <Icon className="h-4 w-4"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
            CSV
          </button>
          <div>
            <Button
              type="button"
              onClick={() => openCreate()}
              className="h-10 w-full rounded-lg bg-[#2D5BFF] px-4 text-sm shadow-lg shadow-blue-500/25 sm:w-auto"
            >
              <Icon className="h-5 w-5"><path d="M12 5v14M5 12h14" /></Icon>
              Новая сделка
            </Button>
          </div>
        </div>
      </div>

      <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 sm:px-5">
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-2.5">
            <div className="flex rounded-lg bg-white p-1 shadow-sm ring-1 ring-slate-200">
              {[
                ['rent', 'Аренда'],
                ['purchase', 'Покупка'],
                ['sale', 'Продажа'],
                ['commercial', 'Коммерция'],
                ['all', 'Все'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPipelineFilter(value as PipelineFilter)}
                  className={`rounded-md px-3 py-1.5 text-sm font-bold transition ${
                    pipelineFilter === value ? 'bg-[#2D5BFF] text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label} <span className={pipelineFilter === value ? 'text-white/80' : 'text-slate-400'}>{typeCounts[value as keyof typeof typeCounts]}</span>
                </button>
              ))}
            </div>
            <div className="flex rounded-lg bg-slate-100 p-1">
              {[
                ['kanban', 'Канбан'],
                ['list', 'Список'],
                ['table', 'Таблица'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setViewMode(value as ViewMode)}
                  className={`rounded-md px-3.5 py-1.5 text-sm font-bold transition ${
                    viewMode === value ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {pipelineFilter === 'rent' ? (
              <div className="inline-flex h-9 items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 text-sm font-bold text-teal-800">
                <Icon><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" /><circle cx="12" cy="10" r="3" /></Icon>
                Частная аренда: лид → заселение
              </div>
            ) : (
              <button className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700">
                <Icon><path d="M3 4h18l-7 9v7l-4-2v-5Z" /></Icon>
                Агент <span className="rounded bg-blue-100 px-2 py-0.5 text-blue-600">Все</span>
              </button>
            )}
            <button className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700">
              <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18" /></Icon>
              Период <span className="rounded bg-blue-100 px-2 py-0.5 text-blue-600">Все</span>
            </button>
            <button className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700">
              <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></Icon>
              Клиент
            </button>
          </div>
          <div className="text-sm font-extrabold text-slate-950">
            <span className="mr-2 text-xs font-semibold text-slate-500">Итого воронка:</span>
            {formatAmount(totalAmount)}
          </div>
        </div>
      </div>

      <main className="px-4 py-4 sm:px-5">
        {notice && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
            <span>{notice}</span>
            <button type="button" className="hover:underline" onClick={() => setNotice('')}>Скрыть</button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
            {error}
            <button type="button" className="ml-3 underline" onClick={() => void load()}>
              Повторить
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border border-slate-100 bg-white py-20 text-center text-sm font-semibold text-slate-400">
            Загрузка сделок...
          </div>
        ) : filteredDeals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-16 text-center">
            <div className="text-lg font-extrabold text-slate-800">Сделок нет</div>
            <p className="mt-2 text-sm font-medium text-slate-500">
              {search ? 'По текущему поиску ничего не найдено.' : 'Создай первую сделку, и она появится в воронке.'}
            </p>
            {!search && (
              <div className="mt-5 inline-flex">
                <Button type="button" onClick={() => openCreate()}>Новая сделка</Button>
              </div>
            )}
          </div>
        ) : viewMode === 'kanban' ? (
          <div className={`${pipelineFilter === 'rent' ? 'flex min-h-[450px] gap-3 overflow-x-auto pb-2' : 'grid min-h-[450px] grid-cols-1 gap-3 xl:grid-cols-5'}`}>
            {columns.map((column) => {
              const cards = byStage(column.stage)
              const amount = cards.reduce((sum, deal) => sum + deal.amount, 0)
              return (
                <section
                  key={column.stage}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => void onDrop(column.stage)}
                  className={`${pipelineFilter === 'rent' ? 'w-[235px] shrink-0' : ''} flex min-h-[430px] flex-col rounded-xl bg-[#F4F6FB] p-2.5`}
                >
                  <div className="mb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${column.dot}`} />
                        <h2 className="text-[13px] font-extrabold text-slate-950">{column.title}</h2>
                      </div>
                      <span className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${column.badge}`}>
                        {cards.length}
                      </span>
                    </div>
                    <div className="mt-2 text-[12px] font-bold text-slate-400">{formatAmount(amount)}</div>
                  </div>

                  <div className="flex flex-1 flex-col gap-2">
                    {cards.map((deal) => (
                      <DealCard
                        key={deal.id}
                        deal={deal}
                        deleting={deletingId === deal.id}
                        onOpen={() => navigate(`/app/deals/${deal.id}`)}
                        onDelete={() => void handleDelete(deal.id)}
                        onDragStart={() => onDragStart(deal.id)}
                      />
                    ))}

                    <button
                      type="button"
                      onClick={() => openCreate(column.stage)}
                      className="mt-auto flex h-10 items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 text-sm font-extrabold text-slate-500 transition hover:border-blue-200 hover:bg-white hover:text-blue-600"
                    >
                      <Icon><path d="M12 5v14M5 12h14" /></Icon>
                      Добавить сделку
                    </button>
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="border-b border-slate-100 bg-slate-50">
                  <tr>
                    {['Сделка', 'Клиент', 'Статус', 'Дата', 'Комиссия', 'Сумма', ''].map((head) => (
                      <th key={head} className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDeals.map((deal) => (
                    <tr key={deal.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-extrabold text-slate-950">{deal.title || deal.property?.address || 'Объект не указан'}</div>
                        <div className="mt-1 text-xs font-medium text-slate-400">{deal.notes || 'Без заметок'}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-600">{deal.client?.fullName ?? 'Без клиента'}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_PILLS[deal.status]}`}>
                          {STATUS_LABELS[deal.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-500">{formatDate(deal.expectedCloseDate)}</td>
                      <td className="px-4 py-3 font-semibold text-slate-500">
                        {deal.commissionPercent !== null ? `${deal.commissionPercent}%` : '—'}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-slate-950">{formatAmount(deal.amount)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/app/deals/${deal.id}`)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-blue-600 hover:bg-blue-50"
                        >
                          Открыть
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {createOpen && (
        <CreateDealModal
          defaultStage={createStage}
          defaultType={createType}
          onClose={() => setCreateOpen(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  )
}
