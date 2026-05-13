import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { propertiesApi } from '@/api/properties'
import { avitoApi } from '@/api/avito'
import { getApiErrorMessage } from '@/api/errors'
import { Button } from '@/components/ui/Button'
import { PhotoUpload, type UploadedPhoto } from '../components/PhotoUpload'
import type { ListingCategory, Property, PropertyStatus, PropertyType, PropertiesListParams } from '@/types/property'

interface LocationState { notice?: string }

type ViewMode = 'grid' | 'list'

const LIMIT = 24

const CATEGORY_CONFIG: Record<ListingCategory, {
  title: string
  shortTitle: string
  countLabel: string
  subtitle: string
  addLabel: string
  accent: string
  activeTab: string
  statLabels: [string, string, string, string]
}> = {
  residential: {
    title: 'Жилая недвижимость',
    shortTitle: 'Жилая недвижимость',
    countLabel: 'объекта',
    subtitle: 'квартиры, дома, студии, пентхаусы',
    addLabel: 'Добавить жильё',
    accent: '#2D5BFF',
    activeTab: 'border-[#2D5BFF] text-[#2D5BFF]',
    statLabels: ['Всего объектов', 'Продаётся', 'Средн. цена за м²', 'Закрыто в этом мес.'],
  },
  rent: {
    title: 'Аренда',
    shortTitle: 'Аренда',
    countLabel: 'объект',
    subtitle: 'долгосрочная, посуточная, краткосрочная',
    addLabel: 'Добавить аренду',
    accent: '#0F9F8E',
    activeTab: 'border-teal-500 text-teal-600',
    statLabels: ['Арендных объектов', 'Сдаётся', 'Освобождается', 'Средн. ставка/мес'],
  },
  commercial: {
    title: 'Коммерческая недвижимость',
    shortTitle: 'Коммерция',
    countLabel: 'объектов',
    subtitle: 'офисы, ретейл, склады, производство',
    addLabel: 'Добавить объект',
    accent: '#F4510B',
    activeTab: 'border-orange-500 text-orange-600',
    statLabels: ['Коммерч. объектов', 'В аренде', 'Ср. ставка м²/год', 'Общая площадь'],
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

const HERO_BACKGROUNDS: Record<ListingCategory, string[]> = {
  residential: [
    'from-blue-100 via-blue-200 to-indigo-100',
    'from-rose-100 via-fuchsia-100 to-violet-200',
    'from-emerald-100 via-teal-100 to-green-200',
  ],
  rent: [
    'from-teal-100 via-cyan-100 to-emerald-200',
    'from-emerald-200 via-green-200 to-teal-300',
    'from-yellow-100 via-amber-100 to-orange-200',
  ],
  commercial: [
    'from-orange-100 via-amber-100 to-yellow-100',
    'from-orange-200 via-amber-200 to-yellow-200',
    'from-indigo-100 via-blue-100 to-slate-200',
  ],
}

function Icon({ children, className = 'h-5 w-5' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value) + ' ₽'
}

function formatShort(value: number) {
  if (value >= 1_000_000) return `${Math.round(value / 1_000_000)} млн ₽`
  return formatPrice(value)
}

function parseNumberInput(value: string) {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  return normalized ? Number(normalized) : null
}

function getCategory(property: Property): ListingCategory {
  return property.listingCategory ?? (property.propertyType === 'commercial' ? 'commercial' : 'residential')
}

function getRooms(property: Property) {
  if (getCategory(property) === 'commercial') return property.propertyType === 'land' ? 'Участок' : 'Офис'
  if (!property.bedrooms) return property.propertyType === 'apartment' ? 'Студия' : TYPE_LABELS[property.propertyType]
  return `${property.bedrooms}-комн.`
}

function getPricePerMeter(property: Property) {
  if (!property.area) return null
  return Math.round(property.price / property.area)
}

function StatusTabs({
  value,
  onChange,
  category,
}: {
  value: PropertyStatus | ''
  onChange: (value: PropertyStatus | '') => void
  category: ListingCategory
}) {
  const tabs =
    category === 'rent'
      ? [
          { value: '', label: 'Все' },
          { value: 'active', label: 'Свободно' },
          { value: 'reserved', label: 'Занято' },
          { value: 'sold', label: 'Освобождается' },
        ]
      : [
          { value: '', label: 'Все' },
          { value: 'active', label: category === 'commercial' ? 'Офисы' : 'Продажа' },
          { value: 'reserved', label: category === 'commercial' ? 'Ретейл' : 'Куплено' },
          { value: 'sold', label: category === 'commercial' ? 'Склады' : 'Продан' },
        ]

  return (
    <div className="flex rounded-xl bg-[#F3F5FA] p-1">
      {tabs.map((tab) => (
        <button
          key={tab.value || 'all'}
          type="button"
          onClick={() => onChange(tab.value as PropertyStatus | '')}
          className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
            value === tab.value ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

function PropertyCard({
  property,
  index,
  onOpen,
  onDelete,
  deleting,
}: {
  property: Property
  index: number
  onOpen: () => void
  onDelete: () => void
  deleting: boolean
}) {
  const category = getCategory(property)
  const pricePerMeter = getPricePerMeter(property)
  const photoCount = property.photos.length
  const gradients = HERO_BACKGROUNDS[category]
  const isRent = category === 'rent'
  const isCommercial = category === 'commercial'

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg">
      <button type="button" onClick={onOpen} className={`relative block h-44 w-full bg-gradient-to-br text-left 2xl:h-48 ${gradients[index % gradients.length]}`}>
        {property.thumbnail ? <img src={property.thumbnail} alt="" className="h-full w-full object-cover" /> : null}
        <span className={`absolute left-4 top-4 rounded-md border px-3 py-1 text-xs font-extrabold ${
          property.status === 'sold'
            ? 'border-slate-300 bg-slate-200 text-slate-600'
            : isCommercial
              ? 'border-orange-300 bg-orange-50 text-orange-700'
              : isRent
                ? 'border-teal-300 bg-teal-50 text-teal-700'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700'
        }`}>
          {isRent && property.status === 'active' ? 'Сдаётся' : STATUS_LABELS[property.status]}
        </span>
        <span className="absolute right-4 top-4 rounded-md bg-slate-700/85 px-3 py-1 text-xs font-extrabold text-white">
          {getRooms(property)}
        </span>
        <span className="absolute bottom-4 right-4 inline-flex items-center gap-1 rounded-md bg-slate-700/85 px-2.5 py-1 text-xs font-bold text-white">
          <Icon className="h-4 w-4"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m21 15-5-5L5 21" /></Icon>
          {photoCount}
        </span>
      </button>

      <div className="p-3.5">
        <div className="flex flex-wrap gap-2">
          {pricePerMeter ? (
            <span className={`rounded-md border px-2.5 py-1 text-xs font-extrabold ${
              isCommercial ? 'border-orange-200 bg-orange-50 text-orange-600' : 'border-blue-200 bg-blue-50 text-blue-600'
            }`}>
              {formatShort(pricePerMeter)}{isCommercial ? '/м²' : '/м²'}
            </span>
          ) : null}
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-400">
            {isRent ? 'Меблирована' : isCommercial ? 'OPEX включен' : 'Новостройка'}
          </span>
        </div>

        <div className="mt-3 font-display text-xl font-extrabold tracking-normal text-slate-950">
          {formatPrice(property.price)}
          {isRent ? <span className="ml-1 text-sm font-bold text-slate-400">/ мес</span> : null}
        </div>
        <div className="mt-1.5 line-clamp-1 text-sm font-semibold text-slate-500">{property.address}</div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-xs font-bold text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Icon className="h-4 w-4"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></Icon>
            {property.bedrooms ? `${property.bedrooms} комн.` : TYPE_LABELS[property.propertyType]}
          </span>
          <span>{property.area ? `${property.area} м²` : 'площадь не указана'}</span>
          <span>{property.bathrooms ? `${property.bathrooms} сануз.` : isCommercial ? 'паркинг' : 'этаж не указан'}</span>
          {pricePerMeter ? <span>{formatShort(pricePerMeter)}/м²</span> : null}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-xs font-extrabold text-slate-600">
              CRM
            </span>
            <span className="text-sm font-bold text-slate-500">Обновлено {new Date(property.updatedAt).toLocaleDateString('ru-RU')}</span>
          </div>
          <div className="flex gap-2">
            <Link
              to={`/app/properties/${property.id}`}
              onClick={(event) => event.stopPropagation()}
              className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600"
              title="Редактировать"
            >
              <Icon className="h-4 w-4"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
            </Link>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              title="Удалить"
            >
              <Icon className="h-4 w-4"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /></Icon>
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
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 px-4 py-5 backdrop-blur-[1px]">
      <div className="mx-auto flex min-h-full max-w-5xl items-start justify-center">
        <div className="w-full max-w-4xl overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-7 py-5">
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-normal text-slate-950">{config.addLabel}</h2>
              <p className="mt-1 text-sm font-semibold text-slate-500">{config.title}</p>
            </div>
            <button type="button" onClick={onClose} className="grid h-12 w-12 place-items-center rounded-xl border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-700" title="Закрыть">
              <Icon className="h-6 w-6"><path d="M18 6 6 18M6 6l12 12" /></Icon>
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

            <div className="flex justify-end gap-3 border-t border-slate-100 bg-white px-7 py-5">
              <Button type="button" variant="secondary" className="h-12 rounded-xl px-7 text-sm" onClick={onClose}>Отмена</Button>
              <Button type="submit" loading={saving} className="h-12 rounded-xl px-7 text-sm shadow-lg shadow-blue-500/25" style={{ backgroundColor: config.accent }}>
                <Icon className="h-5 w-5"><path d="m5 12 4 4L19 6" /></Icon>
                Сохранить объект
              </Button>
            </div>
          </form>
        </div>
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
      alert(getApiErrorMessage(err, 'Не удалось удалить объект'))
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

    if (category === 'commercial') {
      return [
        { label: config.statLabels[0], value: String(total), tone: 'orange' },
        { label: config.statLabels[1], value: String(active), tone: 'green' },
        { label: config.statLabels[2], value: avgMeter ? formatPrice(avgMeter) : '0 ₽', tone: 'amber' },
        { label: config.statLabels[3], value: `${Math.round(totalArea)} м²`, tone: 'violet' },
      ]
    }

    if (category === 'rent') {
      return [
        { label: config.statLabels[0], value: String(total), tone: 'teal' },
        { label: config.statLabels[1], value: String(active), tone: 'green' },
        { label: config.statLabels[2], value: String(sold), tone: 'amber' },
        { label: config.statLabels[3], value: avgPrice ? formatPrice(avgPrice) : '0 ₽', tone: 'teal' },
      ]
    }

    return [
      { label: config.statLabels[0], value: String(total), tone: 'blue' },
      { label: config.statLabels[1], value: String(active), tone: 'green' },
      { label: config.statLabels[2], value: avgMeter ? formatPrice(avgMeter) : '0 ₽', tone: 'amber' },
      { label: config.statLabels[3], value: String(sold), tone: 'rose' },
    ]
  }, [category, config.statLabels, properties, total])

  const totalPages = Math.ceil(total / LIMIT)

  return (
    <div className="min-h-screen bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 md:px-6 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className="text-slate-500">CRM</span>
          <span className="text-slate-300">›</span>
          <span className="text-slate-950">{config.title}</span>
        </div>
        <div className="flex flex-1 flex-col gap-3 sm:flex-row xl:max-w-4xl">
          <div className="relative flex-1">
            <Icon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </Icon>
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Поиск по адресу, цене, типу..."
              className="h-12 w-full rounded-xl border border-slate-200 bg-[#F4F6FB] pl-11 pr-4 text-sm font-medium text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:bg-white focus:ring-4 focus:ring-blue-50"
            />
          </div>
          <button type="button" className="relative grid h-12 w-12 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm" title="Уведомления">
            <Icon><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7" /><path d="M10 21h4" /></Icon>
            <span className="absolute right-3 top-3 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
          </button>
          <Button type="button" variant="secondary" onClick={() => void handleAvitoImport()} loading={importingAvito} className="h-12 rounded-xl px-5 text-sm">
            <Icon className="h-5 w-5"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
            Импорт с Авито
          </Button>
          <Button type="button" onClick={() => setCreateOpen(true)} className="h-12 rounded-xl px-5 text-sm shadow-lg" style={{ backgroundColor: config.accent }}>
            <Icon className="h-5 w-5"><path d="M12 5v14M5 12h14" /></Icon>
            {config.addLabel}
          </Button>
        </div>
      </div>

      <div className="border-b border-slate-100 px-4 md:px-6">
        <div className="flex gap-2 overflow-x-auto">
          {CATEGORY_ORDER.map((item) => {
            const itemConfig = CATEGORY_CONFIG[item]
            const isActive = item === category
            return (
              <button
                key={item}
                type="button"
                onClick={() => changeCategory(item)}
                className={`flex min-w-max items-center gap-2.5 border-b-3 px-4 py-3 text-sm font-extrabold transition ${
                  isActive ? itemConfig.activeTab : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className={`grid h-8 w-8 place-items-center rounded-lg ${
                  item === 'residential' ? 'bg-blue-100 text-blue-600' : item === 'rent' ? 'bg-teal-100 text-teal-600' : 'bg-orange-100 text-orange-600'
                }`}>
                  <Icon className="h-4 w-4">
                    {item === 'residential' ? <path d="M3 10.5 12 3l9 7.5M5 9.5V20h14V9.5M9 20v-6h6v6" /> : item === 'rent' ? <path d="M3 7h12v9H3zM15 10h3l3 3v3h-6zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" /> : <path d="M4 7h16M6 7v12h12V7M9 7V5h6v2" />}
                  </Icon>
                </span>
                {itemConfig.shortTitle}
                <span className={`rounded-md px-2 py-0.5 text-xs ${isActive ? 'bg-current/10' : 'bg-slate-100'}`}>
                  {categoryCounts[item]}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <main className="px-4 py-5 md:px-6">
        <section>
          <h1 className="font-display text-3xl font-extrabold tracking-normal text-slate-950">{config.title}</h1>
          <p className="mt-1.5 text-sm font-medium text-slate-500">{total} {config.countLabel} · {config.subtitle}</p>
        </section>

        <section className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {stats.map((item, index) => (
            <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-3">
                <div className={`grid h-12 w-12 place-items-center rounded-xl ${
                  item.tone === 'blue' ? 'bg-blue-100 text-blue-600' :
                  item.tone === 'green' ? 'bg-emerald-100 text-emerald-600' :
                  item.tone === 'teal' ? 'bg-teal-100 text-teal-600' :
                  item.tone === 'orange' ? 'bg-orange-100 text-orange-600' :
                  item.tone === 'violet' ? 'bg-violet-100 text-violet-600' :
                  item.tone === 'rose' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
                }`}>
                  {index === 2 ? (
                    <span className="text-sm font-extrabold">м²</span>
                  ) : (
                    <Icon>
                      {index === 0 ? (
                        <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M9 20v-6h6v6" /></>
                      ) : index === 1 ? (
                        <><path d="M20.6 13.1 13.1 20.6a2 2 0 0 1-2.8 0L3 13.3V3h10.3l7.3 7.3a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.5" /></>
                      ) : (
                        <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>
                      )}
                    </Icon>
                  )}
                </div>
                <div>
                  <div className="font-display text-2xl font-extrabold tracking-normal text-slate-950">{item.value}</div>
                  <div className="text-sm font-semibold text-slate-500">{item.label}</div>
                </div>
              </div>
            </div>
          ))}
        </section>

        {(notice || error) && (
          <div className={`mt-6 rounded-xl border px-4 py-3 text-sm font-semibold ${
            error ? 'border-red-200 bg-red-50 text-red-600' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}>
            {error || notice}
            {error ? <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="ml-3 underline">Повторить</button> : null}
          </div>
        )}

        <section className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-2">
            <StatusTabs value={status} category={category} onChange={(value) => { setStatus(value); setPage(1) }} />
            <button className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700">
              Тип <span className="ml-2 rounded bg-blue-50 px-2 py-0.5 text-blue-600">{category === 'commercial' ? 'Класс A' : 'Квартира, Дом'}</span>
            </button>
            <button className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700">
              {category === 'rent' ? 'Дата освобождения' : category === 'commercial' ? 'Площадь от/до' : 'Комнат'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchInput('')
                setSearch('')
                setStatus('')
                setPage(1)
              }}
              className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-500 hover:bg-slate-50"
            >
              Сбросить
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700">
              {category === 'residential' ? 'По дате' : 'По ставке ↓'}
            </button>
            <div className="flex overflow-hidden rounded-xl border border-slate-200">
              <button type="button" onClick={() => setViewMode('grid')} className={`grid h-11 w-12 place-items-center ${viewMode === 'grid' ? 'bg-blue-100 text-blue-600' : 'bg-white text-slate-400'}`} title="Сетка">
                <Icon className="h-5 w-5"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></Icon>
              </button>
              <button type="button" onClick={() => setViewMode('list')} className={`grid h-11 w-12 place-items-center ${viewMode === 'list' ? 'bg-blue-100 text-blue-600' : 'bg-white text-slate-400'}`} title="Список">
                <Icon className="h-5 w-5"><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></Icon>
              </button>
            </div>
          </div>
        </section>

        <section className="mt-5">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm font-semibold text-slate-400">Загрузка объектов...</div>
          ) : properties.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center">
              <div className="text-lg font-bold text-slate-800">В этом блоке пока нет объектов</div>
              <p className="mt-2 text-sm text-slate-500">Нажми «{config.addLabel}», чтобы добавить первый объект в эту категорию.</p>
              <div className="mt-5 inline-flex">
                <Button type="button" onClick={() => setCreateOpen(true)} style={{ backgroundColor: config.accent }}>{config.addLabel}</Button>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {properties.map((property, index) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  index={index}
                  deleting={deletingId === property.id}
                  onOpen={() => navigate(`/app/properties/${property.id}`)}
                  onDelete={() => void handleDelete(property.id)}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {properties.map((property) => (
                <button key={property.id} type="button" onClick={() => navigate(`/app/properties/${property.id}`)} className="grid w-full grid-cols-[72px_1fr_auto] items-center gap-4 border-b border-slate-100 p-4 text-left last:border-b-0 hover:bg-slate-50">
                  <div className="h-14 w-14 overflow-hidden rounded-lg bg-slate-100">{property.thumbnail ? <img src={property.thumbnail} alt="" className="h-full w-full object-cover" /> : null}</div>
                  <div>
                    <div className="font-bold text-slate-900">{property.address}</div>
                    <div className="mt-1 text-sm font-medium text-slate-500">{TYPE_LABELS[property.propertyType]} · {property.area ? `${property.area} м²` : 'без площади'} · {STATUS_LABELS[property.status]}</div>
                  </div>
                  <div className="text-lg font-extrabold text-slate-950">{formatPrice(property.price)}</div>
                </button>
              ))}
            </div>
          )}
        </section>

        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between text-sm font-semibold text-slate-500">
            <span>Показано {properties.length} из {total}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</Button>
              <span className="px-3">{page} / {totalPages}</span>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Дальше</Button>
            </div>
          </div>
        )}
      </main>

      {createOpen ? <CreatePropertyModal category={category} onClose={() => setCreateOpen(false)} onCreated={handleCreated} /> : null}
    </div>
  )
}
