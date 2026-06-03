import { type FormEvent, useEffect, useState } from 'react'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import type { Client } from '@/types/client'
import type { Deal, DealFormData, DealRentDetails, DealStage, DealType, PropertySelectOption } from '@/types/deal'
import { parseNumberInput } from '@/utils/numbers'
import { RENT_COLUMNS, SALES_COLUMNS, statusFromStage } from '@/features/deals/constants'
import { ModalShell } from '@/components/comisio'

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

export function CreateDealModal({
  defaultStage = 'inquiry',
  defaultType = 'purchase',
  defaultClientId,
  defaultPropertyId,
  onClose,
  onCreated,
}: {
  defaultStage?: DealStage
  defaultType?: DealType
  defaultClientId?: string
  defaultPropertyId?: string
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
        const preselected = defaultPropertyId
          ? propertiesRes.data.find((property) => property.id === defaultPropertyId)
          : null
        const initialProperty = preselected ?? propertiesRes.data[0]
        if (initialProperty) {
          setPropertyId(initialProperty.id)
          setAmount(String(initialProperty.price))
        }
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Не удалось загрузить клиентов и объекты')))
      .finally(() => { if (alive) setLoadingOptions(false) })

    return () => { alive = false }
  }, [defaultClientId, defaultPropertyId])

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
    <ModalShell
      open
      onClose={onClose}
      size="md"
      shellStyle={{ maxWidth: 540 }}
      title="Новая сделка"
      subtitle={
        <>
          {isRentDeal ? 'Аренда · поля со ' : 'Поля со '}
          <span style={{ color: 'var(--c-accent)' }}>*</span>
          {' '}обязательны
        </>
      }
      icon={
        <Icon className="h-4 w-4">
          <rect x="3" y="4" width="5" height="16" rx="1.5" />
          <rect x="10" y="4" width="5" height="11" rx="1.5" />
          <rect x="17" y="4" width="4" height="7" rx="1.5" />
        </Icon>
      }
      footer={
        <div className="dm-footer-right">
          <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" form="create-deal-form" className="dm-btn dm-btn-primary" disabled={saving}>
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
      }
    >
      <form id="create-deal-form" onSubmit={handleSubmit}>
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
      </form>
    </ModalShell>
  )
}
