import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { propertiesApi } from '@/api/properties'
import { avitoApi } from '@/api/avito'
import { getApiErrorMessage } from '@/api/errors'
import { showToast } from '@/store/toastStore'
import { Button } from '@/components/ui/Button'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import { PhotoUpload, type UploadedPhoto } from '../components/PhotoUpload'
import type { ListingCategory, Property, PropertyStatus, PropertyType, PropertiesListParams } from '@/types/property'

interface LocationState { notice?: string }

type ViewMode = 'grid' | 'list'

const LIMIT = 24

const CATEGORY_CONFIG: Record<ListingCategory, {
  title: string
  shortTitle: string
  subtitle: string
  addLabel: string
  toneClass: string
  rentLike: boolean
}> = {
  residential: {
    title: 'Жилая недвижимость',
    shortTitle: 'Жилая',
    subtitle: 'квартиры, дома, студии, пентхаусы',
    addLabel: 'Добавить жильё',
    toneClass: '',
    rentLike: false,
  },
  rent: {
    title: 'Аренда',
    shortTitle: 'Аренда',
    subtitle: 'долгосрочная, посуточная, краткосрочная',
    addLabel: 'Добавить аренду',
    toneClass: 'tone-rent',
    rentLike: true,
  },
  commercial: {
    title: 'Коммерческая недвижимость',
    shortTitle: 'Коммерция',
    subtitle: 'офисы, ретейл, склады, производство',
    addLabel: 'Добавить объект',
    toneClass: 'tone-commercial',
    rentLike: false,
  },
}

const CATEGORY_ORDER: ListingCategory[] = ['residential', 'rent', 'commercial']

const STATUS_LABELS: Record<PropertyStatus, string> = {
  draft: 'Черновик',
  active: 'Продаётся',
  reserved: 'Бронь',
  sold: 'Продан',
  archived: 'Архив',
}

const TYPE_LABELS: Record<PropertyType, string> = {
  apartment: 'Квартира',
  house: 'Дом',
  commercial: 'Коммерция',
  land: 'Участок',
}

const TYPE_OPTIONS: { value: PropertyType; label: string }[] = [
  { value: 'apartment', label: 'Квартира' },
  { value: 'house', label: 'Дом' },
  { value: 'commercial', label: 'Коммерция' },
  { value: 'land', label: 'Участок' },
]

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value) + ' ₽'
}

function fmtKpi(value: number): string {
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(1).replace('.', ',') + ' млн'
  if (value >= 1_000) return Math.round(value / 1_000) + ' тыс'
  return String(value)
}

function parseNumberInput(value: string) {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  return normalized ? Number(normalized) : null
}

function getCategory(property: Property): ListingCategory {
  return property.listingCategory ?? (property.propertyType === 'commercial' ? 'commercial' : 'residential')
}

function getRooms(property: Property) {
  if (getCategory(property) === 'commercial') return property.propertyType === 'land' ? 'Участок' : 'Коммерция'
  if (!property.bedrooms) return property.propertyType === 'apartment' ? 'Студия' : TYPE_LABELS[property.propertyType]
  return `${property.bedrooms}-комн.`
}

function getPricePerMeter(property: Property) {
  if (!property.area) return null
  return Math.round(property.price / property.area)
}

function statusLabel(property: Property, rentLike: boolean) {
  if (rentLike && property.status === 'active') return 'Сдаётся'
  if (rentLike && property.status === 'reserved') return 'Занято'
  if (rentLike && property.status === 'sold') return 'Освобождается'
  return STATUS_LABELS[property.status]
}

function PropertyCard({
  property,
  rentLike,
  toneClass,
  onOpen,
  onDelete,
  deleting,
}: {
  property: Property
  rentLike: boolean
  toneClass: string
  onOpen: () => void
  onDelete: () => void
  deleting: boolean
}) {
  const pricePerMeter = getPricePerMeter(property)
  const photoCount = property.photos.length

  return (
    <article className="pr-card">
      <button type="button" onClick={onOpen} className={`pr-hero ${toneClass}`} aria-label={`Открыть ${property.address}`}>
        {property.thumbnail ? (
          <img src={property.thumbnail} alt="" />
        ) : (
          <span className="pr-hero-empty" aria-hidden="true">
            <Icon><path d="M3 21V8l9-5 9 5v13" /><path d="M9 21V12h6v9" /></Icon>
          </span>
        )}
        <span className={`pr-hero-status is-${property.status}`}>
          <span className="pr-dot" />
          {statusLabel(property, rentLike)}
        </span>
        <span className="pr-hero-rooms">{getRooms(property)}</span>
        {photoCount > 0 ? (
          <span className="pr-hero-photos">
            <Icon><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m21 15-5-5L5 21" /></Icon>
            {photoCount}
          </span>
        ) : null}
      </button>

      <div className="pr-body">
        <div className="pr-price-row">
          <div className="pr-price">
            {formatPrice(property.price)}
            {rentLike ? <span className="pr-price-unit">/ мес</span> : null}
          </div>
          {pricePerMeter ? <span className="pr-ppm">{fmtKpi(pricePerMeter)} ₽/м²</span> : null}
        </div>

        <div className="pr-addr">{property.address}</div>

        <div className="pr-meta">
          <span className="pr-mchip">
            <Icon><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></Icon>
            {TYPE_LABELS[property.propertyType]}
          </span>
          {property.area ? <span className="pr-mchip">{property.area} м²</span> : null}
          {property.bedrooms ? <span className="pr-mchip">{property.bedrooms} комн.</span> : null}
          {property.bathrooms ? <span className="pr-mchip">{property.bathrooms} сан.</span> : null}
        </div>

        <div className="pr-foot">
          <span className="pr-foot-date">
            Обновлено {new Date(property.updatedAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}
          </span>
          <div className="pr-actions">
            <Link
              to={`/app/properties/${property.id}`}
              onClick={(event) => event.stopPropagation()}
              className="pr-act-btn"
              title="Редактировать"
              aria-label="Редактировать"
            >
              <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
            </Link>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDelete() }}
              disabled={deleting}
              className="pr-act-btn danger"
              title="Удалить"
              aria-label="Удалить"
            >
              <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /></Icon>
            </button>
          </div>
        </div>
      </div>
    </article>
  )
}

function CreatePropertyModal({
  category,
  onClose,
  onCreated,
}: {
  category: ListingCategory
  onClose: () => void
  onCreated: (property: Property) => void
}) {
  const config = CATEGORY_CONFIG[category]
  const [photos, setPhotos] = useState<UploadedPhoto[]>([])
  const [propertyType, setPropertyType] = useState<PropertyType>(category === 'commercial' ? 'commercial' : 'apartment')
  const [status, setStatus] = useState<PropertyStatus>('active')
  const [address, setAddress] = useState('')
  const [price, setPrice] = useState('')
  const [area, setArea] = useState('')
  const [bedrooms, setBedrooms] = useState('')
  const [bathrooms, setBathrooms] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setPropertyType(category === 'commercial' ? 'commercial' : 'apartment')
  }, [category])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    const parsedPrice = parseNumberInput(price)
    if (!address.trim()) {
      setError('Укажи адрес объекта')
      return
    }
    if (parsedPrice === null || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setError('Укажи корректную цену')
      return
    }

    setSaving(true)
    try {
      const res = await propertiesApi.create({
        address: address.trim(),
        listingCategory: category,
        propertyType: category === 'commercial' ? 'commercial' : propertyType,
        price: parsedPrice,
        area: parseNumberInput(area),
        bedrooms: parseNumberInput(bedrooms),
        bathrooms: parseNumberInput(bathrooms),
        description: description.trim() || null,
        status,
        photos: photos.map((photo) => ({ storagePath: photo.storagePath, publicUrl: photo.publicUrl })),
      })
      onCreated(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось создать объект'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="cm-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={config.addLabel}>
      <div
        className="w-full overflow-hidden rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 880,
          background: 'var(--c-surface)',
          border: '1px solid var(--c-line-2)',
          boxShadow: 'inset 0 1px 0 var(--c-glass-hi), 0 24px 60px -16px rgba(8,10,18,0.45)',
        }}
      >
          <div className="flex items-center justify-between px-7 py-5" style={{ borderBottom: '1px solid var(--c-line)' }}>
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-normal" style={{ color: 'var(--c-ink)' }}>{config.addLabel}</h2>
              <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--c-muted)' }}>{config.title}</p>
            </div>
            <button type="button" onClick={onClose} className="cm-shell-close" title="Закрыть" style={{ width: 40, height: 40 }}>
              <Icon className="h-5 w-5"><path d="M18 6 6 18M6 6l12 12" /></Icon>
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="max-h-[calc(100vh-190px)] overflow-y-auto px-7 py-5">
              <section>
                <h3 className="text-lg font-extrabold text-slate-950">Фотографии</h3>
                <div className="mt-3 border-t border-slate-100 pt-4">
                  <PhotoUpload photos={photos} onChange={setPhotos} maxSizeMb={10} />
                </div>
              </section>

              <section className="mt-6">
                <h3 className="text-lg font-extrabold text-slate-950">Основная информация</h3>
                <div className="mt-3 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Тип объекта</span>
                    <select
                      value={propertyType}
                      onChange={(event) => setPropertyType(event.target.value as PropertyType)}
                      disabled={category === 'commercial'}
                      className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-semibold text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50"
                    >
                      {TYPE_OPTIONS.filter((option) => category === 'commercial' ? option.value === 'commercial' : option.value !== 'commercial').map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Статус</span>
                    <select
                      value={status}
                      onChange={(event) => setStatus(event.target.value as PropertyStatus)}
                      className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-semibold text-slate-950 outline-none focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                    >
                      <option value="active">{category === 'rent' ? 'Сдаётся' : 'Продаётся'}</option>
                      <option value="reserved">{category === 'rent' ? 'Занята' : 'Бронь'}</option>
                      <option value="sold">{category === 'rent' ? 'Освобождается' : 'Продан'}</option>
                      <option value="draft">Черновик</option>
                      <option value="archived">Архив</option>
                    </select>
                  </label>

                  <label className="block md:col-span-2">
                    <span className="text-sm font-extrabold text-slate-900">Адрес</span>
                    <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Москва, ул. Арбат, 12, кв. 47" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50" />
                  </label>

                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">{category === 'rent' ? 'Ставка в месяц' : 'Цена'}</span>
                    <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" placeholder={category === 'rent' ? '85 000' : '18 500 000'} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50" />
                  </label>

                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Площадь, м²</span>
                    <input value={area} onChange={(event) => setArea(event.target.value)} inputMode="decimal" placeholder="68" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50" />
                  </label>
                </div>
              </section>

              <section className="mt-6">
                <h3 className="text-lg font-extrabold text-slate-950">Параметры</h3>
                <div className="mt-3 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Комнат</span>
                    <input value={bedrooms} onChange={(event) => setBedrooms(event.target.value)} inputMode="numeric" placeholder="2" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50" />
                  </label>
                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Санузлов</span>
                    <input value={bathrooms} onChange={(event) => setBathrooms(event.target.value)} inputMode="numeric" placeholder="1" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50" />
                  </label>
                </div>
              </section>

              <section className="mt-6">
                <h3 className="text-lg font-extrabold text-slate-950">Описание</h3>
                <div className="mt-3 border-t border-slate-100 pt-4">
                  <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={2000} placeholder="Планировка, ремонт, условия показа, преимущества объекта..." className="w-full rounded-xl border border-slate-200 px-4 py-3 text-base font-medium text-slate-950 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50" />
                </div>
              </section>

              {error && <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">{error}</div>}
            </div>

            <div
              className="flex justify-end gap-3 px-7 py-5"
              style={{ borderTop: '1px solid var(--c-line)', background: 'var(--c-glass-lo, rgba(0,0,0,0.025))' }}
            >
              <Button type="button" variant="secondary" className="h-12 rounded-xl px-7 text-sm" onClick={onClose}>Отмена</Button>
              <Button type="submit" loading={saving} className="h-12 rounded-xl px-7 text-sm shadow-lg shadow-blue-500/25">
                <Icon className="h-5 w-5"><path d="m5 12 4 4L19 6" /></Icon>
                Сохранить объект
              </Button>
            </div>
          </form>
      </div>
    </div>
  )
}

export default function PropertiesListPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [category, setCategory] = useState<ListingCategory>('residential')
  const [categoryCounts, setCategoryCounts] = useState<Record<ListingCategory, number>>({ residential: 0, rent: 0, commercial: 0 })
  const [properties, setProperties] = useState<Property[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<PropertyStatus | ''>('')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [importingAvito, setImportingAvito] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const config = CATEGORY_CONFIG[category]

  useEffect(() => {
    const state = location.state as LocationState | null
    if (state?.notice) {
      setNotice(state.notice)
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [searchInput])

  useEffect(() => {
    void load()
  }, [page, search, status, category, reloadKey])

  useEffect(() => {
    void loadCounts()
  }, [reloadKey])

  async function loadCounts() {
    try {
      const results = await Promise.all(
        CATEGORY_ORDER.map((item) => propertiesApi.getAll({ page: 1, limit: 1, listingCategory: item })),
      )
      setCategoryCounts({
        residential: results[0].data.pagination.total,
        rent: results[1].data.pagination.total,
        commercial: results[2].data.pagination.total,
      })
    } catch {
      // Counts are secondary; the main list still shows API errors.
    }
  }

  async function load() {
    setLoading(true)
    setError('')
    const params: PropertiesListParams = {
      page,
      limit: LIMIT,
      listingCategory: category,
      search: search || undefined,
      status: status || undefined,
    }
    try {
      const res = await propertiesApi.getAll(params)
      setProperties(res.data.data)
      setTotal(res.data.pagination.total)
      setCategoryCounts((prev) => ({ ...prev, [category]: res.data.pagination.total }))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить объекты'))
      setProperties([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Удалить объект?')) return
    setDeletingId(id)
    try {
      await propertiesApi.delete(id)
      setProperties((prev) => prev.filter((p) => p.id !== id))
      setTotal((value) => Math.max(0, value - 1))
      setCategoryCounts((prev) => ({ ...prev, [category]: Math.max(0, prev[category] - 1) }))
      setNotice('Объект удалён')
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Не удалось удалить объект'), 'error')
    } finally {
      setDeletingId(null)
    }
  }

  async function handleAvitoImport() {
    setImportingAvito(true)
    setError('')
    try {
      const res = await avitoApi.importItems()
      setNotice(res.data.importedCount > 0 ? `Импортировано из Авито: ${res.data.importedCount}` : 'Авито не вернуло новых объявлений')
      setReloadKey((key) => key + 1)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось импортировать объекты из Авито'))
    } finally {
      setImportingAvito(false)
    }
  }

  function handleCreated(property: Property) {
    setCreateOpen(false)
    setNotice('Объект создан')
    setProperties((prev) => [property, ...prev].slice(0, LIMIT))
    setTotal((value) => value + 1)
    setCategoryCounts((prev) => ({ ...prev, [category]: prev[category] + 1 }))
    setReloadKey((key) => key + 1)
  }

  function changeCategory(next: ListingCategory) {
    setCategory(next)
    setStatus('')
    setPage(1)
  }

  const stats = useMemo(() => {
    const active = properties.filter((p) => p.status === 'active').length
    const sold = properties.filter((p) => p.status === 'sold').length
    const totalArea = properties.reduce((sum, property) => sum + (property.area ?? 0), 0)
    const pricePerMeterValues = properties.map(getPricePerMeter).filter((value): value is number => Boolean(value))
    const avgMeter = pricePerMeterValues.length
      ? Math.round(pricePerMeterValues.reduce((sum, value) => sum + value, 0) / pricePerMeterValues.length)
      : 0
    const avgPrice = properties.length
      ? Math.round(properties.reduce((sum, property) => sum + property.price, 0) / properties.length)
      : 0
    const incomplete = properties.filter((p) => !p.area || !p.thumbnail).length

    return { total, active, sold, totalArea, avgMeter, avgPrice, incomplete }
  }, [properties, total])

  const totalPages = Math.ceil(total / LIMIT)

  const statusTabs = config.rentLike
    ? [
        { value: '' as const, label: 'Все' },
        { value: 'active' as const, label: 'Свободно' },
        { value: 'reserved' as const, label: 'Занято' },
        { value: 'sold' as const, label: 'Освобождается' },
      ]
    : [
        { value: '' as const, label: 'Все' },
        { value: 'active' as const, label: 'Продаётся' },
        { value: 'reserved' as const, label: 'Бронь' },
        { value: 'sold' as const, label: 'Продан' },
        { value: 'archived' as const, label: 'Архив' },
      ]

  const aiText = stats.total === 0
    ? 'Добавьте объект — AI-подбор будет связывать клиентов и объекты по параметрам'
    : stats.incomplete > 0
      ? `${stats.incomplete} объект${stats.incomplete === 1 ? '' : 'ов'} без фото или площади — заполните для точного подбора`
      : 'Параметры заполнены — подбор готов работать по адресу, цене и площади'

  return (
    <div className="pr-page">
      {/* ── Page head ── */}
      <div className="dk-page-head">
        <div className="dk-page-crumbs">CRM › Объекты</div>
        <div className="dk-page-title-row">
          <div>
            <h1 className="dk-page-h1">Объекты</h1>
            <p style={{ marginTop: 6, fontSize: 13, color: 'var(--c-muted)', maxWidth: 520 }}>
              Управляйте объектами, подборками и базой недвижимости.
            </p>
          </div>
          <div className="dk-ctrl-row">
            <div className="dk-search">
              <svg className="dk-search-ico" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
              <input
                className="dk-search-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Адрес, цена, тип..."
              />
            </div>
            <button
              type="button"
              onClick={() => void handleAvitoImport()}
              disabled={importingAvito}
              className="dk-icon-btn"
              title="Импорт с Авито"
            >
              <Icon><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
            </button>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="dk-icon-btn"
              title="Обновить"
            >
              <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="dk-primary-btn"
            >
              <Icon><path d="M12 5v14M5 12h14" /></Icon>
              Новый объект
            </button>
          </div>
        </div>
      </div>

      {/* ── KPI strip ── */}
      <div className="dk-kpi-strip">
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Всего объектов</div>
          <div className="dk-kpi-val">{stats.total > 0 ? stats.total : '—'}</div>
          <div className="dk-kpi-delta neutral">{config.shortTitle.toLowerCase()}</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">{config.rentLike ? 'Сдаётся' : 'Продаётся'}</div>
          <div className="dk-kpi-val">{stats.active > 0 ? stats.active : '—'}</div>
          <div className="dk-kpi-delta neutral">из {properties.length} в выдаче</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">{config.rentLike ? 'Средн. ставка' : 'Средн. ₽/м²'}</div>
          <div className="dk-kpi-val">
            {config.rentLike
              ? (stats.avgPrice > 0 ? <>{fmtKpi(stats.avgPrice)}<span className="dk-kpi-unit">₽</span></> : '—')
              : (stats.avgMeter > 0 ? <>{fmtKpi(stats.avgMeter)}<span className="dk-kpi-unit">₽</span></> : '—')}
          </div>
          <div className="dk-kpi-delta neutral">по выдаче</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">{config.rentLike ? 'Освобождается' : 'Закрыто'}</div>
          <div className="dk-kpi-val">{stats.sold > 0 ? stats.sold : '—'}</div>
          <div className="dk-kpi-delta neutral">
            {stats.totalArea > 0 ? `${Math.round(stats.totalArea)} м² всего` : 'нет данных'}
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
          {stats.total === 0 ? (
            <button type="button" className="dk-ai-pill" onClick={() => setCreateOpen(true)}>
              Добавить объект →
            </button>
          ) : null}
        </div>
      </div>

      {/* ── Category tabs ── */}
      <div className="dk-controls">
        <div className="dk-type-tabs">
          {CATEGORY_ORDER.map((item) => {
            const cfg = CATEGORY_CONFIG[item]
            return (
              <button
                key={item}
                type="button"
                onClick={() => changeCategory(item)}
                className={`dk-type-tab${item === category ? ' active' : ''}`}
              >
                {cfg.shortTitle}
                <span className="dk-tab-cnt">{categoryCounts[item]}</span>
              </button>
            )
          })}
        </div>
        <div className="dk-view-switch">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`dk-view-btn${viewMode === 'grid' ? ' active' : ''}`}
          >
            Сетка
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`dk-view-btn${viewMode === 'list' ? ' active' : ''}`}
          >
            Список
          </button>
        </div>
      </div>

      {/* ── Status filter row ── */}
      <div className="cl-controls">
        <div className="cl-status-tabs">
          {statusTabs.map((tab) => (
            <button
              key={tab.value || 'all'}
              type="button"
              className={`cl-status-tab${status === tab.value ? ' active' : ''}`}
              onClick={() => { setStatus(tab.value); setPage(1) }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          <button
            type="button"
            className="cl-sort-btn"
            onClick={() => {
              setSearchInput('')
              setSearch('')
              setStatus('')
              setPage(1)
            }}
          >
            Сбросить
          </button>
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
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            style={{ textDecoration: 'underline', cursor: 'pointer', fontSize: 12 }}
          >
            Повторить
          </button>
        </div>
      ) : null}

      {/* ── Content ── */}
      <main className="pr-main">
        {loading ? (
          <div className="pr-inline-empty">Загружаем объекты…</div>
        ) : properties.length === 0 ? (
          search || status ? (
            <div className="pr-inline-empty">
              По текущему фильтру объектов нет
            </div>
          ) : (
            <EmptyState
              icon={EmptyIcons.properties}
              title="Нет объектов"
              text="Добавьте первый объект недвижимости"
              buttonText="+ Добавить объект"
              onButtonClick={() => setCreateOpen(true)}
            />
          )
        ) : viewMode === 'grid' ? (
          <div className="pr-grid">
            {properties.map((property) => (
              <PropertyCard
                key={property.id}
                property={property}
                rentLike={config.rentLike}
                toneClass={config.toneClass}
                deleting={deletingId === property.id}
                onOpen={() => navigate(`/app/properties/${property.id}`)}
                onDelete={() => void handleDelete(property.id)}
              />
            ))}
          </div>
        ) : (
          <div className="pr-list">
            {properties.map((property) => (
              <button
                key={property.id}
                type="button"
                onClick={() => navigate(`/app/properties/${property.id}`)}
                className="pr-row"
              >
                <div className="pr-row-thumb">
                  {property.thumbnail ? (
                    <img src={property.thumbnail} alt="" />
                  ) : (
                    <Icon className="h-5 w-5"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></Icon>
                  )}
                </div>
                <div className="pr-row-main">
                  <div className="pr-row-title">{property.address}</div>
                  <div className="pr-row-sub">
                    {TYPE_LABELS[property.propertyType]} · {property.area ? `${property.area} м²` : 'без площади'} · {statusLabel(property, config.rentLike)}
                  </div>
                </div>
                <div className="pr-row-price">
                  {formatPrice(property.price)}
                  {config.rentLike ? <span className="pr-price-unit"> /мес</span> : null}
                </div>
                <div className="pr-row-actions">
                  <Link
                    to={`/app/properties/${property.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="pr-act-btn"
                    title="Редактировать"
                  >
                    <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
                  </Link>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); void handleDelete(property.id) }}
                    disabled={deletingId === property.id}
                    className="pr-act-btn danger"
                    title="Удалить"
                  >
                    <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /></Icon>
                  </button>
                </div>
              </button>
            ))}
          </div>
        )}

        {totalPages > 1 ? (
          <div className="pr-pagination">
            <span>Показано <b>{properties.length}</b> из <b>{total}</b></span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</Button>
              <span style={{ padding: '0 8px' }}>{page} / {totalPages}</span>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Дальше</Button>
            </div>
          </div>
        ) : null}
      </main>

      {createOpen ? <CreatePropertyModal category={category} onClose={() => setCreateOpen(false)} onCreated={handleCreated} /> : null}
    </div>
  )
}
