import { useEffect, useState } from 'react'
import { dealsApi } from '@/api/deals'
import { Button } from '@/components/ui/Button'
import type { Deal, DealFormData, DealStatus, DealType } from '@/types/deal'
import type { ClientStatus } from '@/types/client'
// DEMO-READY-CRM-FLOW-1 — shared client status labels (the client picker showed the raw
// "(Hot)" enum key instead of "(Горячий)").
import { STATUS_LABELS as CLIENT_STATUS_LABELS } from '@/features/clients/constants'

interface ClientOption { id: string; fullName: string; status: string }
interface PropertyOption { id: string; address: string; price: number }

interface Props {
  initial?: Deal
  onSubmit: (data: DealFormData) => void
  onCancel: () => void
  onDelete?: () => void
  isSubmitting: boolean
  isDeleting?: boolean
  submitLabel: string
  serverError: string
}

const STATUS_OPTIONS: { value: DealStatus; label: string }[] = [
  { value: 'inquiry', label: 'Запрос' },
  { value: 'viewing', label: 'Показ' },
  { value: 'offer', label: 'Оффер' },
  { value: 'closed', label: 'Закрыта' },
  { value: 'cancelled', label: 'Отменена' },
]

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-[var(--c-accent)]'
const labelClass = 'mb-1 block text-sm font-medium text-gray-700'
const fieldClass = 'flex flex-col gap-1'

export function DealForm({
  initial,
  onSubmit,
  onCancel,
  onDelete,
  isSubmitting,
  isDeleting,
  submitLabel,
  serverError,
}: Props) {
  const [clients, setClients] = useState<ClientOption[]>([])
  const [properties, setProperties] = useState<PropertyOption[]>([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [loadOptionsError, setLoadOptionsError] = useState('')

  const [dealType, setDealType] = useState<DealType | ''>(initial?.dealType ?? '')
  const [clientId, setClientId] = useState(initial?.clientId ?? '')
  const [propertyId, setPropertyId] = useState(initial?.propertyId ?? '')
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  const [commission, setCommission] = useState(
    initial?.commissionPercent !== null && initial?.commissionPercent !== undefined
      ? String(initial.commissionPercent)
      : ''
  )
  const [status, setStatus] = useState<DealStatus>(initial?.status ?? 'inquiry')
  const [expectedCloseDate, setExpectedCloseDate] = useState(initial?.expectedCloseDate ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')

  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    Promise.all([
      dealsApi.clientsForSelect(),
      dealsApi.propertiesForSelect(),
    ])
      .then(([clientsRes, propsRes]) => {
        setClients(
          (clientsRes.data.data ?? []).map((r) => ({
            id: r.id,
            fullName: r.fullName,
            status: r.status,
          }))
        )
        setProperties(
          (propsRes.data ?? []).map((r) => ({
            id: r.id,
            address: r.address,
            price: r.price,
          }))
        )
      })
      .catch(() => setLoadOptionsError('Не удалось загрузить клиентов и объекты'))
      .finally(() => setLoadingOptions(false))
  }, [])

  function validate(): boolean {
    const next: Record<string, string> = {}
    if (!dealType) next['dealType'] = 'Выберите тип сделки'
    if (!clientId) next['clientId'] = 'Выберите клиента'
    const amountNum = parseFloat(amount)
    if (!amount || isNaN(amountNum) || amountNum < 0) next['amount'] = 'Введите корректную сумму'
    if (!status) next['status'] = 'Выберите статус'
    if (commission !== '') {
      const c = parseFloat(commission)
      if (isNaN(c) || c < 0 || c > 100) next['commission'] = 'Комиссия от 0 до 100%'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!validate()) return
    onSubmit({
      dealType: dealType as DealType,
      clientId,
      propertyId: propertyId || null,
      amount: parseFloat(amount),
      commissionPercent: commission !== '' ? parseFloat(commission) : null,
      status,
      expectedCloseDate: expectedCloseDate || null,
      notes: notes || null,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {loadOptionsError && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-3 py-2 text-sm text-yellow-700">
          {loadOptionsError}
        </div>
      )}

      <div className={fieldClass}>
        <label className={labelClass}>Тип сделки *</label>
        <select
          value={dealType}
          onChange={(e) => setDealType(e.target.value as DealType | '')}
          className={inputClass}
        >
          <option value="">— Выберите тип —</option>
          <option value="rent">Аренда</option>
          <option value="purchase">Покупка</option>
          <option value="sale">Продажа</option>
          <option value="commercial">Коммерция</option>
        </select>
        {errors['dealType'] && <p className="text-xs text-red-500">{errors['dealType']}</p>}
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Клиент *</label>
        {loadingOptions ? (
          <div className="text-sm text-gray-400">Загрузка клиентов...</div>
        ) : (
          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className={inputClass}
          >
            <option value="">Выберите клиента</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName} ({CLIENT_STATUS_LABELS[c.status as ClientStatus] ?? c.status})
              </option>
            ))}
          </select>
        )}
        {errors['clientId'] && <p className="text-xs text-red-500">{errors['clientId']}</p>}
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Объект недвижимости</label>
        {loadingOptions ? (
          <div className="text-sm text-gray-400">Загрузка объектов...</div>
        ) : (
          <select
            value={propertyId ?? ''}
            onChange={(e) => setPropertyId(e.target.value)}
            className={inputClass}
          >
            <option value="">Не выбрано</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.address} — {p.price.toLocaleString('ru-RU')} ₽
              </option>
            ))}
          </select>
        )}
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Сумма сделки (₽) *</label>
        <input
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Например: 5000000"
          className={inputClass}
        />
        {errors['amount'] && <p className="text-xs text-red-500">{errors['amount']}</p>}
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Комиссия (%)</label>
        <input
          type="number"
          min="0"
          max="100"
          step="0.1"
          value={commission}
          onChange={(e) => setCommission(e.target.value)}
          placeholder="Например: 3.5"
          className={inputClass}
        />
        {errors['commission'] && <p className="text-xs text-red-500">{errors['commission']}</p>}
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Статус *</label>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as DealStatus)}
          className={inputClass}
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {errors['status'] && <p className="text-xs text-red-500">{errors['status']}</p>}
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Ожидаемая дата закрытия</label>
        <input
          type="date"
          value={expectedCloseDate ?? ''}
          onChange={(e) => setExpectedCloseDate(e.target.value)}
          className={inputClass}
        />
      </div>

      <div className={fieldClass}>
        <label className={labelClass}>Заметки</label>
        <textarea
          value={notes ?? ''}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Дополнительная информация..."
          className={inputClass}
        />
      </div>

      {serverError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          {serverError}
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Отмена
        </Button>
        {onDelete && (
          <Button
            type="button"
            variant="danger"
            loading={isDeleting}
            onClick={onDelete}
            className="ml-auto"
          >
            Удалить
          </Button>
        )}
      </div>
    </form>
  )
}
