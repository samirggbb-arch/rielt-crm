import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { showToast } from '@/store/toastStore'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import type { Client } from '@/types/client'
import type { Deal, DealFormData, DealRentDetails, DealStage, DealStatus, DealType, PropertySelectOption } from '@/types/deal'
import DealQuickView from '@/features/deals/components/DealQuickView'

interface LocationState { notice?: string }

type ViewMode = 'kanban' | 'table' | 'showings'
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

const STAGE_VARS: Partial<Record<DealStage, string>> = {
  new_lead: 'var(--c-muted)',
  call: 'var(--c-cyan)',
  inquiry: 'var(--c-muted)',
  viewing: 'var(--c-amber)',
  thinking: 'var(--c-violet)',
  documents: 'var(--c-accent)',
  contract: 'var(--c-accent)',
  offer: 'var(--c-accent)',
  move_in: 'var(--c-green)',
  closed: 'var(--c-green)',
  rejected: 'var(--c-rose)',
  cancelled: 'var(--c-rose)',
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

function fmtKpi(value: number): string {
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(1).replace('.', ',') + ' млн'
  if (value >= 1_000) return Math.round(value / 1_000) + ' тыс'
  return String(value)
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
  onOpenQuickView,
  onDelete,
  onDragStart,
  deleting,
}: {
  deal: Deal
  onOpen: () => void
  onOpenQuickView?: () => void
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
  const riskClass = isStuck
    ? 'dk-risk-rose'
    : deal.status === 'closed' || deal.pipelineStage === 'move_in'
      ? 'dk-risk-green'
      : (deal.probability ?? 0) >= 75
        ? 'dk-risk-amber'
        : 'dk-risk-cyan'

  return (
    <article
      draggable
      onDragStart={onDragStart}
      onClick={onOpenQuickView}
      className={`dk-deal-card ${riskClass}`}
    >
      <div className="dk-d-top">
        <span className="dk-d-stage">{STAGE_LABELS[deal.pipelineStage] || DEAL_TYPE_LABELS[deal.dealType]}</span>
        {idleDays > 0 && (
          <span className={`dk-d-days${isStuck ? ' stuck' : ''}`}>{idleDays} дн</span>
        )}
      </div>

      <div className="dk-d-title">{deal.title || objectName}</div>

      <div className="dk-d-client">
        <span className="dk-d-av">{initials(clientName)}</span>
        <span className="dk-d-client-name">{clientName}</span>
      </div>

      <div className="dk-d-money">
        <span className="dk-price">{formatAmount(deal.amount)}</span>
        {commission !== null
          ? <span className="dk-com">→ {formatAmount(commission)}</span>
          : deal.commissionPercent !== null
            ? <span className="dk-com">+{deal.commissionPercent}%</span>
            : null}
      </div>

      {(deal.probability !== null && deal.probability > 0) || deal.status === 'closed' || deal.expectedCloseDate ? (
        <div className="dk-d-meta">
          {deal.probability !== null && deal.probability > 0 ? (
            <span className="dk-badge dk-badge-prob">{deal.probability}%</span>
          ) : null}
          {deal.status === 'closed' || deal.pipelineStage === 'move_in' ? (
            <span className="dk-badge dk-badge-green">✓ Закрыта</span>
          ) : deal.expectedCloseDate ? (
            <span className="dk-badge dk-badge-area">{formatDate(deal.expectedCloseDate)}</span>
          ) : null}
        </div>
      ) : null}

      {openTask ? (
        <div className="next-step-inline" title={openTask.title}>
          <span className="next-step-arrow">→</span>
          <span className="next-step-text">{openTask.title}</span>
        </div>
      ) : null}

      {deal.dealType === 'rent' && deal.rentDetails?.moveInDate ? (
        <div className="dk-rent-info">
          Заезд: {formatDate(String(deal.rentDetails.moveInDate))}
        </div>
      ) : null}

      <div className="dk-d-actions">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen() }}
          className="dk-act-btn"
          title="Открыть полную карточку"
        >
          <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDelete() }}
          disabled={deleting}
          className="dk-act-btn danger"
          title="Удалить"
        >
          <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /></Icon>
        </button>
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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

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

    setSaving(true)
    try {
      const res = await dealsApi.create(payload)
      onCreated(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось создать сделку'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="deal-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Новая сделка">
      <div className="deal-modal" onClick={e => e.stopPropagation()}>

        {/* ── Header ── */}
        <div className="dm-header">
          <div className="dm-hicon">
            <Icon className="h-4 w-4">
              <rect x="3" y="4" width="5" height="16" rx="1.5" />
              <rect x="10" y="4" width="5" height="11" rx="1.5" />
              <rect x="17" y="4" width="4" height="7" rx="1.5" />
            </Icon>
          </div>
          <div>
            <div className="dm-htitle">Новая сделка</div>
            <div className="dm-hsub">
              {isRentDeal ? 'Аренда · поля со ' : 'Поля со '}
              <span style={{ color: 'var(--c-accent)' }}>*</span>
              {' '}обязательны
            </div>
          </div>
          <button type="button" className="dm-hclose" onClick={onClose} aria-label="Закрыть">
            <Icon className="h-3 w-3"><path d="M18 6 6 18M6 6l12 12" /></Icon>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="dm-body">

            {/* ── Этап воронки ── */}
            <div className="dm-section">
              <div className="dm-section-title">Этап воронки</div>
              <div className="dm-stage-wrap">
                {(dealType === 'rent' ? RENT_COLUMNS : SALES_COLUMNS).map((col) => (
                  <button
                    key={col.stage}
                    type="button"
                    onClick={() => setPipelineStage(col.stage)}
                    className={`dm-stage-pill${pipelineStage === col.stage ? ' active' : ''}`}
                  >
                    <span className={`dm-sdot ${col.dot}`} />
                    {col.label}
                  </button>
                ))}
              </div>
            </div>

            {/* ── Основное ── */}
            <div className="dm-section">
              <div className="dm-section-title">Основное</div>
              <div className="dm-grid dm-grid-2">
                <div className="dm-field">
                  <label>Тип сделки</label>
                  <select
                    className="dm-input"
                    value={dealType}
                    onChange={(event) => {
                      const nextType = event.target.value as DealType
                      setDealType(nextType)
                      setPipelineStage(nextType === 'rent' ? 'new_lead' : 'inquiry')
                    }}
                  >
                    <option value="purchase">Покупка</option>
                    <option value="sale">Продажа</option>
                    <option value="rent">Аренда</option>
                    <option value="commercial">Коммерция</option>
                  </select>
                </div>
                <div className="dm-field">
                  <label>Название сделки</label>
                  <input
                    className="dm-input"
                    value={title}
                    onChange={(event) => {
                      setTitleTouched(true)
                      setTitle(event.target.value)
                    }}
                    placeholder={titlePlaceholder}
                  />
                </div>
              </div>
            </div>

            {/* ── Клиент и объект ── */}
            <div className="dm-section">
              <div className="dm-section-title">Клиент и объект</div>
              <div className="dm-grid dm-grid-2">
                <div className="dm-field">
                  <label>Клиент<span className="req">*</span></label>
                  <select
                    className="dm-input"
                    value={clientId}
                    onChange={(event) => setClientId(event.target.value)}
                    disabled={loadingOptions}
                  >
                    <option value="">{loadingOptions ? 'Загрузка...' : 'Выберите клиента'}</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>{client.fullName}</option>
                    ))}
                  </select>
                </div>
                <div className="dm-field">
                  <label>Объект</label>
                  <select
                    className="dm-input"
                    value={propertyId}
                    onChange={(event) => handlePropertyChange(event.target.value)}
                    disabled={loadingOptions}
                  >
                    <option value="">{loadingOptions ? 'Загрузка...' : 'Не выбран'}</option>
                    {properties.map((property) => (
                      <option key={property.id} value={property.id}>{property.address}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* ── Финансы и сроки ── */}
            <div className="dm-section">
              <div className="dm-section-title">Финансы и сроки</div>
              <div className="dm-grid dm-grid-2">
                <div className="dm-field">
                  <label>{amountLabel}</label>
                  <input
                    className="dm-input"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    inputMode="decimal"
                    placeholder={amountPlaceholder}
                  />
                </div>
                <div className="dm-field">
                  <label>Комиссия, %</label>
                  <input
                    className="dm-input"
                    value={commissionPercent}
                    onChange={(event) => setCommissionPercent(event.target.value)}
                    inputMode="decimal"
                    placeholder={isRentDeal ? '50' : '3'}
                  />
                </div>
                {!isRentDeal && (
                  <div className="dm-field">
                    <label>Вероятность, %</label>
                    <input
                      className="dm-input"
                      value={probability}
                      onChange={(event) => setProbability(event.target.value)}
                      inputMode="numeric"
                      placeholder="25"
                    />
                  </div>
                )}
                <div className="dm-field">
                  <label>{closeDateLabel}</label>
                  <input
                    type="date"
                    className="dm-input"
                    value={expectedCloseDate}
                    onChange={(event) => setExpectedCloseDate(event.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* ── Детали аренды ── */}
            {isRentDeal && (
              <div className="dm-section">
                <div className="dm-section-title">Детали аренды</div>
                <div className="dm-rent-box">
                  <div className="dm-rent-title">Быстрый сценарий аренды</div>
                  <div className="dm-rent-sub">Заезд — в блоке выше. Здесь: депозит, жильцы, решение.</div>
                  <div className="dm-grid dm-grid-2">
                    <div className="dm-field">
                      <label>Срок аренды</label>
                      <input
                        className="dm-input"
                        value={rentDetails.leaseTerm || ''}
                        onChange={(event) => setRentDetails((current) => ({ ...current, leaseTerm: event.target.value }))}
                        placeholder="11 месяцев"
                      />
                    </div>
                    <div className="dm-field">
                      <label>Депозит</label>
                      <input
                        className="dm-input"
                        value={rentDetails.deposit || ''}
                        onChange={(event) => setRentDetails((current) => ({ ...current, deposit: event.target.value }))}
                        placeholder="85 000 ₽"
                      />
                    </div>
                    <div className="dm-field">
                      <label>Жильцы</label>
                      <input
                        className="dm-input"
                        value={rentDetails.residents || ''}
                        onChange={(event) => setRentDetails((current) => ({ ...current, residents: event.target.value }))}
                        placeholder="2 взрослых"
                      />
                    </div>
                    <div className="dm-field">
                      <label>Животные / дети</label>
                      <input
                        className="dm-input"
                        value={[rentDetails.pets, rentDetails.children].filter(Boolean).join(' · ')}
                        onChange={(event) => setRentDetails((current) => ({ ...current, pets: event.target.value }))}
                        placeholder="кот · без детей"
                      />
                    </div>
                    <div className="dm-field dm-full">
                      <label>Решение арендатора</label>
                      <select
                        className="dm-input"
                        value={rentDetails.tenantDecision || 'new'}
                        onChange={(event) => setRentDetails((current) => ({ ...current, tenantDecision: event.target.value }))}
                      >
                        <option value="new">Новый</option>
                        <option value="thinking">Думает</option>
                        <option value="ready_deposit">Готов внести депозит</option>
                        <option value="docs">Собирает документы</option>
                        <option value="rejected">Отказ</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Заметка ── */}
            <div className="dm-section">
              <div className="dm-section-title">Заметка</div>
              <div className="dm-field">
                <textarea
                  className="dm-input"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  maxLength={2000}
                  placeholder="Ключевые договорённости, особенности..."
                />
              </div>
            </div>

            {error && <div className="dm-error">{error}</div>}

            <div style={{ height: 4 }} />
          </div>

          {/* ── Footer ── */}
          <div className="dm-footer">
            <div className="dm-footer-right">
              <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
                Отмена
              </button>
              <button type="submit" className="dm-btn dm-btn-primary" disabled={saving}>
                {saving ? (
                  <>
                    <Icon className="h-3.5 w-3.5 animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></Icon>
                    Создание...
                  </>
                ) : (
                  <>
                    <Icon className="h-3.5 w-3.5"><path d="m5 12 4 4L19 6" /></Icon>
                    Создать сделку
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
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
  const [quickViewDeal, setQuickViewDeal] = useState<Deal | null>(null)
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

  async function load(silent = false) {
    if (!silent) setLoading(true)
    setError('')
    try {
      const res = await dealsApi.getAll()
      setDeals(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить сделки'))
      if (!silent) setDeals([])
    } finally {
      if (!silent) setLoading(false)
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
      showToast(getApiErrorMessage(err, 'Не удалось удалить сделку'), 'error')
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
      showToast('Не удалось обновить этап', 'error')
    }
  }

  function openCreate(stage: DealStage = pipelineFilter === 'rent' ? 'new_lead' : 'inquiry') {
    const type = pipelineFilter === 'all' ? 'purchase' : pipelineFilter
    setCreateType(type)
    setCreateStage(type === 'rent' && SALES_COLUMNS.some((item) => item.stage === stage) ? 'new_lead' : stage)
    setCreateOpen(true)
  }

  function handleCreated(_deal: Deal) {
    setCreateOpen(false)
    setNotice('Сделка создана')
    void load(true)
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
      showToast(getApiErrorMessage(err, 'Не удалось выгрузить CSV'), 'error')
    } finally {
      setExporting(false)
    }
  }

  const filteredDeals = useMemo(
    () => deals.filter((deal) => (pipelineFilter === 'all' || deal.dealType === pipelineFilter) && matchesSearch(deal, search)),
    [deals, pipelineFilter, search],
  )

  const totalAmount = filteredDeals.reduce((sum, deal) => sum + deal.amount, 0)
  const totalCommission = filteredDeals.reduce((s, d) => s + (d.commissionAmount ?? 0), 0)
  const closedCount = filteredDeals.filter(d => d.status === 'closed' || d.pipelineStage === 'move_in').length
  const winRate = filteredDeals.length > 0 ? Math.round((closedCount / filteredDeals.length) * 100) : 0
  const stuckCount = filteredDeals.filter(d => stuckDays(d) >= 5).length
  const columns = pipelineFilter === 'rent' ? RENT_COLUMNS : SALES_COLUMNS
  const byStage = (stage: DealStage) => filteredDeals.filter((deal) => pipelineFilter === 'rent' ? (deal.pipelineStage || deal.status) === stage : deal.status === statusFromStage(stage))
  const typeCounts = {
    all: deals.length,
    purchase: deals.filter((deal) => deal.dealType === 'purchase').length,
    sale: deals.filter((deal) => deal.dealType === 'sale').length,
    rent: deals.filter((deal) => deal.dealType === 'rent').length,
    commercial: deals.filter((deal) => deal.dealType === 'commercial').length,
  }

  const SHOWING_RESULT_LABELS: Record<string, string> = {
    planned: 'Запланирован',
    liked: 'Понравилось',
    not_liked: 'Не понравилось',
    thinking: 'Думает',
    offer: 'Предложение',
  }

  const SHOWING_RESULT_STYLES: Record<string, string> = {
    planned: 'bg-slate-100 text-slate-600',
    liked: 'bg-emerald-100 text-emerald-700',
    not_liked: 'bg-rose-100 text-rose-600',
    thinking: 'bg-violet-100 text-violet-700',
    offer: 'bg-blue-100 text-blue-700',
  }

  const allShowings = useMemo(() => {
    const result: Array<{
      id: string
      dealId: string
      dealTitle: string
      clientName: string
      address: string
      scheduledAt: string
      result: string
      notes: string | null
    }> = []
    for (const deal of deals) {
      if (pipelineFilter !== 'all' && deal.dealType !== pipelineFilter) continue
      for (const s of deal.showings) {
        result.push({
          id: s.id,
          dealId: deal.id,
          dealTitle: deal.title || deal.property?.address || 'Без объекта',
          clientName: deal.client?.fullName || 'Без клиента',
          address: deal.property?.address || '—',
          scheduledAt: s.scheduledAt,
          result: s.result,
          notes: s.notes,
        })
      }
    }
    return result.sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime())
  }, [deals, pipelineFilter])

  return (
    <div className="dk-page">
      {/* ── Page head ── */}
      <div className="dk-page-head">
        <div className="dk-page-crumbs">CRM › Сделки</div>
        <div className="dk-page-title-row">
          <h1 className="dk-page-h1">Сделки</h1>
          <div className="dk-ctrl-row">
            <div className="dk-search">
              <svg className="dk-search-ico" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Поиск..."
                className="dk-search-input"
              />
            </div>
            <button
              type="button"
              onClick={() => void exportCsv()}
              disabled={exporting}
              className="dk-icon-btn"
              title="Экспорт CSV"
            >
              <Icon className="h-4 w-4"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
              CSV
            </button>
            <button
              type="button"
              onClick={() => openCreate()}
              className="dk-primary-btn"
            >
              <Icon className="h-4 w-4"><path d="M12 5v14M5 12h14" /></Icon>
              Новая сделка
            </button>
          </div>
        </div>
      </div>

      {/* ── KPI strip ── */}
      <div className="dk-kpi-strip">
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Объём воронки</div>
          <div className="dk-kpi-val">{fmtKpi(totalAmount)}<span className="dk-kpi-unit">₽</span></div>
          <div className="dk-kpi-delta neutral">{filteredDeals.length} сделок</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Активных сделок</div>
          <div className="dk-kpi-val">{filteredDeals.length}</div>
          <div className="dk-kpi-delta neutral">{allShowings.length} показов</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Комиссия · прогноз</div>
          <div className="dk-kpi-val">
            {totalCommission > 0 ? <>{fmtKpi(totalCommission)}<span className="dk-kpi-unit">₽</span></> : '—'}
          </div>
          <div className="dk-kpi-delta neutral">на активных</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Конверсия в win</div>
          <div className="dk-kpi-val">{winRate}<span className="dk-kpi-unit">%</span></div>
          <div className="dk-kpi-delta neutral">{closedCount} закрытых</div>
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
          <strong>AI-ассистент</strong>{' '}
          {stuckCount > 0
            ? `обнаружил ${stuckCount} сделок${stuckCount === 1 ? 'у' : ''} без движения >5 дней`
            : 'воронка в порядке — нет зависших сделок'}
        </span>
        <div className="dk-ai-pills">
          {stuckCount > 0 && (
            <button type="button" className="dk-ai-pill" onClick={() => setSearch('')}>
              Показать зависшие
            </button>
          )}
        </div>
      </div>

      {/* ── Controls ── */}
      <div className="dk-controls">
        <div className="dk-type-tabs">
          {([
            ['rent', 'Аренда'] as const,
            ['purchase', 'Покупка'] as const,
            ['sale', 'Продажа'] as const,
            ['commercial', 'Коммерция'] as const,
            ['all', 'Все'] as const,
          ]).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPipelineFilter(value as PipelineFilter)}
              className={`dk-type-tab${pipelineFilter === value ? ' active' : ''}`}
            >
              {label}
              <span className="dk-tab-cnt">{typeCounts[value as keyof typeof typeCounts]}</span>
            </button>
          ))}
        </div>
        <div className="dk-filter-bar">
          <button type="button" className="dk-filter-btn">
            <Icon className="h-3.5 w-3.5"><path d="M3 4h18l-7 9v7l-4-2v-5Z" /></Icon>
            Агент <span className="dk-fv">Все</span>
          </button>
          <button type="button" className="dk-filter-btn">
            <Icon className="h-3.5 w-3.5"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18" /></Icon>
            Период <span className="dk-fv">Все</span>
          </button>
          <button type="button" className="dk-filter-btn">
            <Icon className="h-3.5 w-3.5"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></Icon>
            Клиент
          </button>
          <div className="dk-view-switch">
            {([
              ['kanban', 'Канбан'] as const,
              ['table', 'Таблица'] as const,
              ['showings', 'Показы'] as const,
            ]).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setViewMode(value as ViewMode)}
                className={`dk-view-btn${viewMode === value ? ' active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="dk-main">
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
          <div className="rounded-xl border py-20 text-center text-sm font-semibold" style={{ borderColor: 'var(--c-line)', color: 'var(--c-muted)' }}>
            Загрузка сделок...
          </div>
        ) : filteredDeals.length === 0 ? (
          search ? (
            <div className="rounded-xl border border-dashed py-10 text-center text-sm font-semibold" style={{ borderColor: 'var(--c-line-strong)', color: 'var(--c-muted)' }}>
              По текущему поиску ничего не найдено.
            </div>
          ) : (
            <EmptyState
              icon={EmptyIcons.deals}
              title="Нет сделок"
              text="Создайте первую сделку и она появится в воронке"
              buttonText="+ Новая сделка"
              onButtonClick={() => openCreate()}
            />
          )
        ) : viewMode === 'showings' ? (
          allShowings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-14 text-center text-sm font-semibold text-slate-400">
              Показов пока нет — они появятся при добавлении сделок с объектами
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50">
                    <tr>
                      {['Дата', 'Объект / Сделка', 'Клиент', 'Статус', 'Заметки'].map((head) => (
                        <th key={head} className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allShowings.map((showing) => (
                      <tr key={showing.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">
                          {new Date(showing.scheduledAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}
                          {' '}
                          <span className="text-slate-400">
                            {new Date(showing.scheduledAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-extrabold text-slate-950">{showing.address}</div>
                          <div className="mt-0.5 text-xs font-medium text-slate-400">{showing.dealTitle}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-600">{showing.clientName}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${SHOWING_RESULT_STYLES[showing.result] ?? 'bg-slate-100 text-slate-600'}`}>
                            {SHOWING_RESULT_LABELS[showing.result] ?? showing.result}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-500">{showing.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : viewMode === 'kanban' ? (
          <div className={pipelineFilter === 'rent' ? 'dk-kanban-rent' : 'dk-kanban-sales'}>
            {columns.map((column) => {
              const cards = byStage(column.stage)
              const colAmount = cards.reduce((sum, deal) => sum + deal.amount, 0)
              return (
                <section
                  key={column.stage}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => void onDrop(column.stage)}
                  className="dk-col"
                >
                  <div className="dk-col-head">
                    <div className="dk-col-title-row">
                      <div className="dk-col-title-inner">
                        <span
                          className="dk-col-dot"
                          style={{ background: STAGE_VARS[column.stage] ?? 'var(--c-muted)' }}
                        />
                        <h2 className="dk-col-title">{column.title}</h2>
                      </div>
                      <span className="dk-col-count">{cards.length}</span>
                    </div>
                    <div className="dk-col-amount">{formatAmount(colAmount)}</div>
                  </div>

                  <div className="dk-col-body">
                    {cards.map((deal) => (
                      <DealCard
                        key={deal.id}
                        deal={deal}
                        deleting={deletingId === deal.id}
                        onOpen={() => navigate(`/app/deals/${deal.id}`)}
                        onOpenQuickView={() => setQuickViewDeal(deal)}
                        onDelete={() => void handleDelete(deal.id)}
                        onDragStart={() => onDragStart(deal.id)}
                      />
                    ))}

                    <button
                      type="button"
                      onClick={() => openCreate(column.stage)}
                      className="dk-add-btn"
                    >
                      <Icon><path d="M12 5v14M5 12h14" /></Icon>
                      Добавить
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
                          onClick={() => setQuickViewDeal(deal)}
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

      {quickViewDeal && (
        <DealQuickView
          deal={quickViewDeal}
          onClose={() => setQuickViewDeal(null)}
        />
      )}
    </div>
  )
}
