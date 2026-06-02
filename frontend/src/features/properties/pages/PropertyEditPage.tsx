import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { propertiesApi } from '@/api/properties'
import { avitoApi } from '@/api/avito'
import { getApiErrorMessage } from '@/api/errors'
import { Button } from '@/components/ui/Button'
import { PropertyForm } from '../components/PropertyForm'
import type { UploadedPhoto } from '../components/PhotoUpload'
import type { AvitoAccountStatus, AvitoPublication, AvitoStatsSummary } from '@/types/avito'
import type { Property, PropertyStatus, PropertyType } from '@/types/property'

type Tab = 'overview' | 'edit' | 'photos' | 'activity'

const TYPE_LABELS: Record<PropertyType, string> = {
  apartment: 'Квартира',
  house: 'Дом',
  commercial: 'Коммерция',
  land: 'Участок',
}

const STATUS_LABELS: Record<PropertyStatus, string> = {
  draft: 'Черновик',
  active: 'Продаётся',
  reserved: 'Бронь',
  sold: 'Продан',
  archived: 'Архив',
}

const STATUS_OPTIONS: { value: PropertyStatus; label: string }[] = [
  { value: 'draft', label: 'Черновик' },
  { value: 'active', label: 'Продаётся' },
  { value: 'reserved', label: 'Бронь' },
  { value: 'sold', label: 'Продан' },
  { value: 'archived', label: 'Архив' },
]

const STATUS_BADGES: Record<PropertyStatus, string> = {
  draft: 'bg-slate-100 text-slate-600 border-slate-300',
  active: 'bg-emerald-100 text-emerald-700 border-emerald-300',
  reserved: 'bg-amber-100 text-amber-700 border-amber-300',
  sold: 'bg-slate-200 text-slate-600 border-slate-300',
  archived: 'bg-slate-100 text-slate-400 border-slate-300',
}

function Icon({ children, className = 'h-5 w-5' }: { children: React.ReactNode; className?: string }) {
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

function formatPrice(value: number) {
  return new Intl.NumberFormat('ru-RU').format(value) + ' ₽'
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' })
}

function pricePerMeter(property: Property) {
  if (!property.area) return null
  return Math.round(property.price / property.area)
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-sm font-semibold text-slate-400">{label}</div>
      <div className="mt-1.5 text-lg font-extrabold text-slate-950">{value}</div>
    </div>
  )
}

export default function PropertyEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [property, setProperty] = useState<Property | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)
  const [serverError, setServerError] = useState('')
  const [notice, setNotice] = useState('')
  const [importNotice, setImportNotice] = useState('')
  const [importLoading, setImportLoading] = useState(false)
  const [avitoAccount, setAvitoAccount] = useState<AvitoAccountStatus | null>(null)
  const [avitoPublication, setAvitoPublication] = useState<AvitoPublication | null>(null)
  const [avitoStats, setAvitoStats] = useState<AvitoStatsSummary | null>(null)
  const [avitoConnecting, setAvitoConnecting] = useState(false)
  const [avitoDisconnecting, setAvitoDisconnecting] = useState(false)
  const [avitoSyncing, setAvitoSyncing] = useState(false)
  const [avitoPublishing, setAvitoPublishing] = useState(false)
  const [avitoStatsLoading, setAvitoStatsLoading] = useState(false)

  useEffect(() => {
    if (!id) return
    setLoading(true)
    propertiesApi
      .getById(id)
      .then((res) => {
        setProperty(res.data)
        setLoadError('')
      })
      .catch(() => setLoadError('Объект не найден'))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!id) return
    void Promise.all([
      avitoApi.getAccount().then((res) => setAvitoAccount(res.data)).catch(() => setAvitoAccount(null)),
      avitoApi.getPublication(id).then((res) => setAvitoPublication(res.data)).catch(() => setAvitoPublication(null)),
    ])

    // Handle redirect back from Avito OAuth
    const params = new URLSearchParams(window.location.search)
    if (params.get('avitoConnected') === '1') {
      setNotice('Авито успешно подключён')
      window.history.replaceState({}, '', window.location.pathname)
      avitoApi.getAccount().then((res) => setAvitoAccount(res.data)).catch(() => null)
    }
    if (params.get('avitoError')) {
      setServerError('Не удалось подключить Авито. Попробуйте ещё раз.')
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [id])

  const meterPrice = useMemo(() => property ? pricePerMeter(property) : null, [property])

  async function handleSubmit(data: Record<string, unknown>, photos: UploadedPhoto[]) {
    if (!id) return
    setIsSubmitting(true)
    setServerError('')
    try {
      const res = await propertiesApi.update(id, {
        address: data['address'] as string,
        propertyType: data['propertyType'] as PropertyType,
        price: Number(data['price']),
        area: data['area'] ? Number(data['area']) : null,
        bedrooms: data['bedrooms'] ? Number(data['bedrooms']) : null,
        bathrooms: data['bathrooms'] ? Number(data['bathrooms']) : null,
        description: (data['description'] as string) || null,
        status: data['status'] as PropertyStatus,
        photos: photos.map((p) => ({ storagePath: p.storagePath, publicUrl: p.publicUrl })),
      })
      setProperty(res.data)
      setNotice('Изменения сохранены')
      setTab('overview')
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось обновить объект'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleStatus(status: PropertyStatus) {
    if (!id || !property || property.status === status) return
    setStatusSaving(true)
    setNotice('')
    try {
      const res = await propertiesApi.update(id, {
        address: property.address,
        propertyType: property.propertyType,
        price: property.price,
        area: property.area,
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
        description: property.description,
        status,
        photos: property.photos.map((photo) => ({ storagePath: photo.storagePath, publicUrl: photo.publicUrl })),
      })
      setProperty(res.data)
      setNotice(`Статус изменён: ${STATUS_LABELS[status]}`)
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось изменить статус'))
    } finally {
      setStatusSaving(false)
    }
  }

  async function handleDelete() {
    if (!id || !confirm('Удалить объект? Это также удалит все связанные фотографии.')) return
    setIsDeleting(true)
    try {
      await propertiesApi.delete(id)
      navigate('/app/properties', { state: { notice: 'Объект удалён' } })
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось удалить объект'))
      setIsDeleting(false)
    }
  }

  async function handleImportStub() {
    setImportLoading(true)
    setImportNotice('')
    try {
      const res = await avitoApi.importItems()
      setImportNotice(res.data.importedCount > 0 ? `Из Авито импортировано: ${res.data.importedCount}` : 'Авито не вернуло новых объявлений')
    } catch (err) {
      setImportNotice(getApiErrorMessage(err, 'Импорт из Авито пока недоступен'))
    } finally {
      setImportLoading(false)
    }
  }

  async function handleConnectAvito() {
    setAvitoConnecting(true)
    setServerError('')
    try {
      const res = await avitoApi.getOAuthUrl()
      window.location.href = res.data.url
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось запустить подключение Авито'))
      setAvitoConnecting(false)
    }
  }

  async function handleDisconnectAvito() {
    setAvitoDisconnecting(true)
    setServerError('')
    try {
      await avitoApi.disconnect()
      setAvitoAccount(null)
      setAvitoPublication(null)
      setAvitoStats(null)
      setNotice('Авито отключён')
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось отключить Авито'))
    } finally {
      setAvitoDisconnecting(false)
    }
  }

  async function handlePublishAvito() {
    if (!id) return
    setAvitoPublishing(true)
    setServerError('')
    try {
      const res = await avitoApi.publishProperty(id)
      setNotice(res.data.lastError ? `Фид создан, но Авито вернул ошибку: ${res.data.lastError}` : 'Публикация на Авито запущена')
      const publicationRes = await avitoApi.getPublication(id)
      setAvitoPublication(publicationRes.data)
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось отправить объект на Авито'))
    } finally {
      setAvitoPublishing(false)
    }
  }

  async function handleSyncAvitoPrice() {
    if (!id) return
    setAvitoSyncing(true)
    setServerError('')
    try {
      await avitoApi.syncPrice(id)
      setNotice('Цена отправлена в Авито')
      const publicationRes = await avitoApi.getPublication(id)
      setAvitoPublication(publicationRes.data)
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось синхронизировать цену с Авито'))
    } finally {
      setAvitoSyncing(false)
    }
  }

  async function handleLoadAvitoStats(days: 7 | 30) {
    if (!id) return
    setAvitoStatsLoading(true)
    setServerError('')
    try {
      const res = await avitoApi.getStats(id, days)
      setAvitoStats(res.data)
      const publicationRes = await avitoApi.getPublication(id)
      setAvitoPublication(publicationRes.data)
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось загрузить статистику Авито'))
    } finally {
      setAvitoStatsLoading(false)
    }
  }

  if (loading) return <div className="p-8 text-sm font-semibold text-slate-400">Загрузка объекта...</div>

  if (loadError || !property) {
    return (
      <div className="p-8">
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
          {loadError || 'Объект не найден'}
        </div>
        <Link to="/app/properties" className="mt-4 inline-flex text-sm font-semibold text-blue-600 hover:underline">
          Назад к объектам
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white px-4 py-5 sm:px-6 lg:px-7">
      <div className="mb-5 flex flex-col gap-3 border-b border-slate-100 pb-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Link to="/app/properties" className="text-slate-500 hover:text-blue-600">Объекты</Link>
            <span className="text-slate-300">·</span>
            <span className="text-slate-950">Карточка объекта</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-normal text-slate-950">{property.address}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => setTab('edit')}>
            <Icon className="h-4 w-4"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
            Редактировать
          </Button>
          <Button variant="secondary" onClick={handleImportStub} loading={importLoading}>
            <Icon className="h-4 w-4"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
            Импорт
          </Button>
          <Button variant="danger" onClick={handleDelete} loading={isDeleting}>
            Удалить
          </Button>
        </div>
      </div>

      {(notice || importNotice || serverError) && (
        <div className={`mb-6 rounded-xl border px-4 py-3 text-sm font-semibold ${
          serverError ? 'border-red-200 bg-red-50 text-red-600' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
        }`}>
          {serverError || notice || importNotice}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.35fr_0.65fr]">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="relative h-[280px] bg-gradient-to-br from-blue-100 via-slate-100 to-indigo-100">
            {property.thumbnail ? (
              <img src={property.thumbnail} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-white/60">
                <Icon className="h-24 w-24"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M9 20v-6h6v6" /></Icon>
              </div>
            )}
            <div className="absolute left-4 top-4">
              <span className={`rounded-lg border px-3 py-1.5 text-xs font-extrabold ${STATUS_BADGES[property.status]}`}>
                {STATUS_LABELS[property.status]}
              </span>
            </div>
            <div className="absolute bottom-4 left-4 right-4 flex flex-col gap-3 rounded-xl bg-white/90 p-4 backdrop-blur sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="text-2xl font-extrabold text-slate-950">{formatPrice(property.price)}</div>
                <div className="mt-1 text-sm font-semibold text-slate-500">{TYPE_LABELS[property.propertyType]}</div>
              </div>
              <div className="text-sm font-bold text-slate-500">
                Создано {formatDate(property.createdAt)}
              </div>
            </div>
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-sm font-bold uppercase tracking-wide text-slate-400">Быстрое управление</div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={statusSaving || property.status === option.value}
                  onClick={() => void handleStatus(option.value)}
                  className={`rounded-lg border px-3 py-2 text-sm font-bold transition disabled:cursor-default ${
                    property.status === option.value
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Metric label="Площадь" value={property.area ? `${property.area} м²` : 'Не указана'} />
            <Metric label="Комнат" value={property.bedrooms ? String(property.bedrooms) : 'Студия'} />
            <Metric label="Санузлы" value={property.bathrooms ? String(property.bathrooms) : 'Не указано'} />
            <Metric label="Цена за м²" value={meterPrice ? formatPrice(meterPrice) : 'Не указана'} />
          </div>
        </aside>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-100">
        {[
          { value: 'overview', label: 'Обзор' },
          { value: 'edit', label: 'Редактирование' },
          { value: 'photos', label: `Фото (${property.photos.length})` },
          { value: 'activity', label: 'История' },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setTab(item.value as Tab)}
            className={`border-b-2 px-4 py-2.5 text-sm font-extrabold transition ${
              tab === item.value ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'overview' && (
          <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-extrabold text-slate-950">Описание объекта</h2>
              <p className="mt-4 whitespace-pre-line text-base leading-7 text-slate-600">
                {property.description || 'Описание пока не заполнено. Добавь детали планировки, ремонта, условий показа и преимущества объекта.'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-extrabold text-slate-950">Публикация</h2>
              <div className="mt-4 space-y-3 text-sm font-semibold text-slate-600">
                <div className="flex justify-between gap-4"><span>Статус</span><span>{STATUS_LABELS[property.status]}</span></div>
                <div className="flex justify-between gap-4"><span>Фотографии</span><span>{property.photos.length}</span></div>
                <div className="flex justify-between gap-4"><span>Обновлено</span><span>{formatDate(property.updatedAt)}</span></div>
              </div>
              <Button className="mt-6 w-full" onClick={() => setTab('edit')}>Открыть управление</Button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold text-slate-950">Авито</h2>
                <div className="text-sm font-semibold text-slate-500">
                  {avitoAccount?.connected ? `Подключён: ${avitoAccount.profileName || avitoAccount.avitoUserId}` : 'Аккаунт не подключён'}
                </div>
              </div>

              <div className="mt-5 grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-4">
                  {avitoAccount?.connected ? (
                    <>
                      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-emerald-800">
                            {avitoAccount.profileName || `ID: ${avitoAccount.avitoUserId}`}
                          </div>
                          <div className="text-xs font-medium text-emerald-600">Авито подключён</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <Button type="button" onClick={() => void handlePublishAvito()} loading={avitoPublishing}>Опубликовать на Авито</Button>
                        <Button type="button" variant="secondary" onClick={() => void handleSyncAvitoPrice()} loading={avitoSyncing}>Обновить цену</Button>
                        <Button type="button" variant="secondary" onClick={() => void handleImportStub()} loading={importLoading}>Импорт с Авито</Button>
                        <Button type="button" variant="secondary" onClick={() => void handleDisconnectAvito()} loading={avitoDisconnecting}>Отключить</Button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-slate-500">
                        Подключите свой аккаунт Авито — объявления будут публиковаться от вашего имени.
                      </p>
                      <Button type="button" onClick={() => void handleConnectAvito()} loading={avitoConnecting}>
                        Подключить через Авито
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wide text-slate-400">Публикация</div>
                    <div className="mt-2 text-sm font-semibold text-slate-600">Статус: {avitoPublication?.sync_status || 'не создана'}</div>
                    <div className="mt-1 text-sm font-semibold text-slate-600">Объявление: {avitoPublication?.external_item_id || 'ещё нет id'}</div>
                    {avitoPublication?.last_error ? <div className="mt-2 text-sm font-semibold text-rose-600">{avitoPublication.last_error}</div> : null}
                    {avitoAccount?.feedToken ? <div className="mt-2 break-all text-xs font-medium text-slate-500">Feed token: {avitoAccount.feedToken}</div> : null}
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="secondary" size="sm" onClick={() => void handleLoadAvitoStats(7)} loading={avitoStatsLoading}>Статистика 7 дней</Button>
                      <Button type="button" variant="secondary" size="sm" onClick={() => void handleLoadAvitoStats(30)} loading={avitoStatsLoading}>Статистика 30 дней</Button>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <Metric label="Просмотры" value={String(avitoStats?.views ?? 0)} />
                      <Metric label="Контакты" value={String(avitoStats?.contacts ?? 0)} />
                      <Metric label="Сообщения" value={String(avitoStats?.messages ?? 0)} />
                      <Metric label="Звонки" value={String(avitoStats?.calls ?? 0)} />
                    </div>
                    <div className="mt-3 text-sm font-semibold text-slate-600">Расход: {avitoStats ? formatPrice(avitoStats.spend) : '0 ₽'}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'edit' && (
          <div className="max-w-3xl rounded-xl border border-slate-200 bg-white p-5">
            <PropertyForm
              initial={property}
              onSubmit={handleSubmit}
              onCancel={() => setTab('overview')}
              onDelete={handleDelete}
              isSubmitting={isSubmitting}
              isDeleting={isDeleting}
              submitLabel="Сохранить объект"
              serverError={serverError}
            />
          </div>
        )}

        {tab === 'photos' && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {property.photos.length > 0 ? property.photos.map((photo) => (
              <div key={photo.id} className="aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {photo.publicUrl ? <img src={photo.publicUrl} alt="" className="h-full w-full object-cover" /> : null}
              </div>
            )) : (
              <div className="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500">
                Фото пока не добавлены. Перейди во вкладку редактирования, чтобы загрузить изображения.
              </div>
            )}
          </div>
        )}

        {tab === 'activity' && (
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-extrabold text-slate-950">История объекта</h2>
            <div className="mt-5 space-y-4">
              <div className="flex gap-3">
                <div className="mt-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
                <div>
                  <div className="text-sm font-bold text-slate-900">Объект создан</div>
                  <div className="text-sm text-slate-500">{formatDate(property.createdAt)}</div>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="mt-1 h-2.5 w-2.5 rounded-full bg-emerald-500" />
                <div>
                  <div className="text-sm font-bold text-slate-900">Последнее обновление</div>
                  <div className="text-sm text-slate-500">{formatDate(property.updatedAt)}</div>
                </div>
              </div>
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-sm font-medium text-slate-500">
                Здесь будут публикации Авито, импорты, обновления цены и входящие сообщения после подключения ленты активности к новым таблицам Avito.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
