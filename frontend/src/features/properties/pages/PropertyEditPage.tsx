import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { propertiesApi } from '@/api/properties'
import { avitoApi } from '@/api/avito'
import { getApiErrorMessage } from '@/api/errors'
import { Button } from '@/components/ui/Button'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  StatusBadge,
  NoticeBanner,
  ConfirmDialog,
  type StatusBadgeTone,
} from '@/components/comisio'
import { PropertyForm } from '../components/PropertyForm'
import type { UploadedPhoto } from '../components/PhotoUpload'
import type { AvitoAccountStatus, AvitoPublication, AvitoStatsSummary } from '@/types/avito'
import type { Property, PropertyStatus, PropertyType } from '@/types/property'

// ─── Local types & constants ─────────────────────────────────────────────────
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

const STATUS_TONES: Record<PropertyStatus, StatusBadgeTone> = {
  draft: 'slate',
  active: 'green',
  reserved: 'amber',
  sold: 'slate',
  archived: 'slate',
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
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

// ─── Page ────────────────────────────────────────────────────────────────────
export default function PropertyEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [property, setProperty] = useState<Property | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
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

    // Handle redirect back from Avito OAuth — behaviour preserved byte-for-byte.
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

  function handleDelete() {
    if (!id) return
    setConfirmDeleteOpen(true)
  }

  async function confirmDelete() {
    if (!id) return
    setIsDeleting(true)
    try {
      await propertiesApi.delete(id)
      navigate('/app/properties', { state: { notice: 'Объект удалён' } })
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось удалить объект'))
      setIsDeleting(false)
      setConfirmDeleteOpen(false)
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

  // ─── Render ──────────────────────────────────────────────────────────────
  if (loading) {
    return <div className="pe-loading">Загрузка объекта…</div>
  }

  if (loadError || !property) {
    return (
      <div className="pe-page">
        <PageHead
          crumbs="CRM › Объекты › Карточка"
          title="Объект не найден"
          actions={
            <GlassControlCluster>
              <Link to="/app/properties">
                <Button type="button" variant="secondary">К списку объектов</Button>
              </Link>
            </GlassControlCluster>
          }
        />
        <div className="pe-banner-spacer">
          <NoticeBanner tone="err">{loadError || 'Объект не найден'}</NoticeBanner>
        </div>
      </div>
    )
  }

  const subtitle = [
    TYPE_LABELS[property.propertyType],
    STATUS_LABELS[property.status],
    formatPrice(property.price),
  ].join(' · ')

  const headerActions = (
    <GlassControlCluster>
      <Link to="/app/properties">
        <Button type="button" variant="secondary">К списку</Button>
      </Link>
      <Button type="button" variant="secondary" onClick={() => setTab('edit')}>
        Редактировать
      </Button>
      <Button type="button" variant="secondary" onClick={handleImportStub} loading={importLoading}>
        Импорт
      </Button>
      <Button type="button" variant="danger" onClick={handleDelete} loading={isDeleting}>
        Удалить
      </Button>
    </GlassControlCluster>
  )

  const consolidatedNotice = serverError || notice || importNotice
  const consolidatedTone: 'ok' | 'err' = serverError ? 'err' : 'ok'

  return (
    <div className="pe-page">
      <PageHead
        crumbs="CRM › Объекты › Карточка"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {property.address}
            <StatusBadge tone={STATUS_TONES[property.status]}>{STATUS_LABELS[property.status]}</StatusBadge>
            <StatusBadge tone="accent">{TYPE_LABELS[property.propertyType]}</StatusBadge>
          </span>
        }
        subtitle={subtitle}
        actions={headerActions}
      />

      {consolidatedNotice && (
        <div className="pe-banner-spacer">
          <NoticeBanner tone={consolidatedTone}>{consolidatedNotice}</NoticeBanner>
        </div>
      )}

      <KpiStrip>
        <KpiCube label="Цена" value={formatPrice(property.price)} />
        <KpiCube label="Площадь" value={property.area ? `${property.area} м²` : '—'} />
        <KpiCube label="Цена за м²" value={meterPrice ? formatPrice(meterPrice) : '—'} />
        <KpiCube label="Фото" value={String(property.photos.length)} delta="в карточке" />
      </KpiStrip>

      <div className="pe-top-grid">
        <section className="pe-hero-card">
          <div className="pe-hero">
            {property.thumbnail ? (
              <img src={property.thumbnail} alt="" />
            ) : (
              <div className="pe-hero-placeholder">
                <Icon className="h-24 w-24">
                  <path d="M3 10.5 12 3l9 7.5" />
                  <path d="M5 9.5V20h14V9.5" />
                  <path d="M9 20v-6h6v6" />
                </Icon>
              </div>
            )}
            <div className="pe-hero-status">
              <StatusBadge tone={STATUS_TONES[property.status]}>{STATUS_LABELS[property.status]}</StatusBadge>
            </div>
            <div className="pe-hero-meta">
              <div>
                <div className="pe-hero-price">{formatPrice(property.price)}</div>
                <div className="pe-hero-sub">{TYPE_LABELS[property.propertyType]}</div>
              </div>
              <div className="pe-hero-date">Создан {formatDate(property.createdAt)}</div>
            </div>
          </div>
        </section>

        <aside className="pe-aside">
          <div className="pe-aside-card">
            <div className="pe-aside-title">Быстрое управление</div>
            <div className="pe-status-grid">
              {STATUS_OPTIONS.map((option) => {
                const isActive = property.status === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={statusSaving || isActive}
                    onClick={() => void handleStatus(option.value)}
                    className={`pe-status-btn${isActive ? ' is-active' : ''}`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="pe-aside-stats">
            <div className="pe-stat">
              <div className="pe-stat-label">Комнат</div>
              <div className="pe-stat-value">{property.bedrooms ? String(property.bedrooms) : 'Студия'}</div>
            </div>
            <div className="pe-stat">
              <div className="pe-stat-label">Санузлы</div>
              <div className="pe-stat-value">{property.bathrooms ? String(property.bathrooms) : '—'}</div>
            </div>
          </div>
        </aside>
      </div>

      <div className="pe-tabs" role="tablist" aria-label="Разделы объекта">
        {[
          { value: 'overview', label: 'Обзор' },
          { value: 'edit', label: 'Редактирование' },
          { value: 'photos', label: `Фото (${property.photos.length})` },
          { value: 'activity', label: 'История' },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => setTab(item.value as Tab)}
            className={`pe-tab${tab === item.value ? ' is-active' : ''}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="pe-tab-body">
        {tab === 'overview' && (
          <div className="pe-overview-grid">
            <div className="pe-overview-card">
              <h2 className="pe-card-title">Описание объекта</h2>
              <p className="pe-card-text">
                {property.description || 'Описание пока не заполнено. Добавьте детали планировки, ремонта, условий показа и преимущества объекта.'}
              </p>
            </div>

            <div className="pe-overview-card">
              <h2 className="pe-card-title">Публикация</h2>
              <div className="pe-detail-list">
                <div className="pe-detail-row"><span>Статус</span><span>{STATUS_LABELS[property.status]}</span></div>
                <div className="pe-detail-row"><span>Фотографии</span><span>{property.photos.length}</span></div>
                <div className="pe-detail-row"><span>Обновлено</span><span>{formatDate(property.updatedAt)}</span></div>
              </div>
              <div style={{ marginTop: 16 }}>
                <Button type="button" className="w-full" onClick={() => setTab('edit')}>
                  Открыть управление
                </Button>
              </div>
            </div>

            <div className="pe-avito-card">
              <div className="pe-avito-head">
                <h2 className="pe-card-title" style={{ marginBottom: 0 }}>Авито</h2>
                <div className="pe-avito-head-status">
                  {avitoAccount?.connected
                    ? `Подключён: ${avitoAccount.profileName || avitoAccount.avitoUserId}`
                    : 'Аккаунт не подключён'}
                </div>
              </div>

              <div className="pe-avito-grid">
                <div className="pe-avito-state">
                  {avitoAccount?.connected ? (
                    <>
                      <div className="pe-avito-connected">
                        <span className="pe-avito-dot" aria-hidden="true" />
                        <div style={{ minWidth: 0 }}>
                          <div className="pe-avito-name">
                            {avitoAccount.profileName || `ID: ${avitoAccount.avitoUserId}`}
                          </div>
                          <div className="pe-avito-meta">Авито подключён</div>
                        </div>
                      </div>
                      <div className="pe-avito-actions">
                        <Button type="button" onClick={() => void handlePublishAvito()} loading={avitoPublishing}>
                          Опубликовать на Авито
                        </Button>
                        <Button type="button" variant="secondary" onClick={() => void handleSyncAvitoPrice()} loading={avitoSyncing}>
                          Обновить цену
                        </Button>
                        <Button type="button" variant="secondary" onClick={() => void handleImportStub()} loading={importLoading}>
                          Импорт с Авито
                        </Button>
                        <Button type="button" variant="secondary" onClick={() => void handleDisconnectAvito()} loading={avitoDisconnecting}>
                          Отключить
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--c-muted)' }}>
                        Подключите свой аккаунт Авито — объявления будут публиковаться от вашего имени.
                      </p>
                      <Button type="button" onClick={() => void handleConnectAvito()} loading={avitoConnecting}>
                        Подключить через Авито
                      </Button>
                    </>
                  )}
                </div>

                <div className="pe-avito-publication">
                  <div>
                    <div className="pe-avito-pub-label">Публикация</div>
                    <div className="pe-avito-pub-row">Статус: {avitoPublication?.sync_status || 'не создана'}</div>
                    <div className="pe-avito-pub-row">Объявление: {avitoPublication?.external_item_id || 'ещё нет id'}</div>
                    {avitoPublication?.last_error ? (
                      <div className="pe-avito-pub-error">{avitoPublication.last_error}</div>
                    ) : null}
                    {avitoAccount?.feedToken ? (
                      <div className="pe-avito-feed">Feed token: {avitoAccount.feedToken}</div>
                    ) : null}
                  </div>

                  <div className="pe-avito-stats-head">
                    <Button type="button" variant="secondary" size="sm" onClick={() => void handleLoadAvitoStats(7)} loading={avitoStatsLoading}>
                      Статистика 7 дней
                    </Button>
                    <Button type="button" variant="secondary" size="sm" onClick={() => void handleLoadAvitoStats(30)} loading={avitoStatsLoading}>
                      Статистика 30 дней
                    </Button>
                  </div>

                  <div className="pe-avito-stats-grid">
                    <div className="pe-stat">
                      <div className="pe-stat-label">Просмотры</div>
                      <div className="pe-stat-value">{String(avitoStats?.views ?? 0)}</div>
                    </div>
                    <div className="pe-stat">
                      <div className="pe-stat-label">Контакты</div>
                      <div className="pe-stat-value">{String(avitoStats?.contacts ?? 0)}</div>
                    </div>
                    <div className="pe-stat">
                      <div className="pe-stat-label">Сообщения</div>
                      <div className="pe-stat-value">{String(avitoStats?.messages ?? 0)}</div>
                    </div>
                    <div className="pe-stat">
                      <div className="pe-stat-label">Звонки</div>
                      <div className="pe-stat-value">{String(avitoStats?.calls ?? 0)}</div>
                    </div>
                  </div>

                  <div className="pe-avito-stats-foot">
                    Расход: {avitoStats ? formatPrice(avitoStats.spend) : '0 ₽'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'edit' && (
          <div className="pe-edit-card">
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
          <div className="pe-photos-grid">
            {property.photos.length > 0 ? property.photos.map((photo) => (
              <div key={photo.id} className="pe-photo-tile">
                {photo.publicUrl ? <img src={photo.publicUrl} alt="" /> : null}
              </div>
            )) : (
              <div className="pe-empty">
                Фото пока не добавлены. Перейдите во вкладку «Редактирование», чтобы загрузить изображения.
              </div>
            )}
          </div>
        )}

        {tab === 'activity' && (
          <div className="pe-activity-list">
            <h2>История объекта</h2>
            <div className="pe-history-row">
              <span className="pe-history-dot" aria-hidden="true" />
              <div>
                <div className="pe-history-title">Объект создан</div>
                <div className="pe-history-meta">{formatDate(property.createdAt)}</div>
              </div>
            </div>
            <div className="pe-history-row">
              <span className="pe-history-dot is-success" aria-hidden="true" />
              <div>
                <div className="pe-history-title">Последнее обновление</div>
                <div className="pe-history-meta">{formatDate(property.updatedAt)}</div>
              </div>
            </div>
            <div className="pe-activity-hint">
              Здесь будут публикации Авито, импорты, обновления цены и входящие сообщения после подключения ленты активности к новым таблицам Avito.
            </div>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Удалить объект?"
        description="Объект и все связанные с ним фотографии будут удалены. Действие нельзя отменить."
        tone="danger"
        confirmLabel="Удалить"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
        loading={isDeleting}
      />
    </div>
  )
}
