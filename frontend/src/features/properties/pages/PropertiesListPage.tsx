import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { propertiesApi } from '@/api/properties'
import { avitoApi } from '@/api/avito'
import { getApiErrorMessage } from '@/api/errors'
import { showToast } from '@/store/toastStore'
import { Button } from '@/components/ui/Button'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  InsightBanner,
  FilterTabs,
  ViewSwitch,
  NoticeBanner,
  ConfirmDialog,
  type FilterTabItem,
  type ViewSwitchOption,
} from '@/components/comisio'
import { formatCompactMoney, formatCurrencyRub } from '@/utils/money'
import {
  CATEGORY_CONFIG,
  CATEGORY_ORDER,
  TYPE_LABELS,
} from '@/features/properties/constants'
import { getPricePerMeter, matchesCategory, statusLabel } from '@/features/properties/helpers'
import { CreatePropertyModal } from '@/features/properties/components/CreatePropertyModal'
import { PropertyCard } from '@/features/properties/components/PropertyCard'
import PropertyQuickView from '@/features/properties/components/PropertyQuickView'
import type { ListingCategory, Property, PropertyStatus, PropertiesListParams } from '@/types/property'

interface LocationState { notice?: string }

type ViewMode = 'grid' | 'list'

const LIMIT = 24

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

const formatPrice = formatCurrencyRub
const fmtKpi = formatCompactMoney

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
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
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

  function requestDelete(id: string) {
    setPendingDeleteId(id)
  }

  async function confirmDelete() {
    const id = pendingDeleteId
    if (!id) return
    setDeletingId(id)
    try {
      await propertiesApi.delete(id)
      setProperties((prev) => prev.filter((p) => p.id !== id))
      setTotal((value) => Math.max(0, value - 1))
      setCategoryCounts((prev) => ({ ...prev, [category]: Math.max(0, prev[category] - 1) }))
      setNotice('Объект удалён')
      setPendingDeleteId(null)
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

  /* PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1: defensive client-side filter.
     Backend `listProperties` теперь honors `listingCategory` (после fix-а
     в этом же блоке), но фильтр остаётся как safety net на случай stale deploy
     или если deployment отстаёт. Predicate один и тот же между visible list и
     stats — никакого drift между cards и KPI. */
  const visibleProperties = useMemo(
    () => properties.filter((p) => matchesCategory(p, category)),
    [properties, category],
  )

  const stats = useMemo(() => {
    const active = visibleProperties.filter((p) => p.status === 'active').length
    const sold = visibleProperties.filter((p) => p.status === 'sold').length
    const totalArea = visibleProperties.reduce((sum, property) => sum + (property.area ?? 0), 0)
    const pricePerMeterValues = visibleProperties.map(getPricePerMeter).filter((value): value is number => Boolean(value))
    const avgMeter = pricePerMeterValues.length
      ? Math.round(pricePerMeterValues.reduce((sum, value) => sum + value, 0) / pricePerMeterValues.length)
      : 0
    const avgPrice = visibleProperties.length
      ? Math.round(visibleProperties.reduce((sum, property) => sum + property.price, 0) / visibleProperties.length)
      : 0
    const incomplete = visibleProperties.filter((p) => !p.area || !p.thumbnail).length

    return { total, active, sold, totalArea, avgMeter, avgPrice, incomplete }
  }, [visibleProperties, total])

  const totalPages = Math.ceil(total / LIMIT)

  const statusTabItems: FilterTabItem<PropertyStatus | ''>[] = config.rentLike
    ? [
        { id: '',         label: 'Все' },
        { id: 'active',   label: 'Свободно' },
        { id: 'reserved', label: 'Занято' },
        { id: 'sold',     label: 'Освобождается' },
      ]
    : [
        { id: '',         label: 'Все' },
        { id: 'active',   label: 'Продаётся' },
        { id: 'reserved', label: 'Бронь' },
        { id: 'sold',     label: 'Продан' },
        { id: 'archived', label: 'Архив' },
      ]

  const categoryTabItems: FilterTabItem<ListingCategory>[] = CATEGORY_ORDER.map((item) => ({
    id: item,
    label: CATEGORY_CONFIG[item].shortTitle,
    count: categoryCounts[item],
  }))

  const viewModeOptions: ViewSwitchOption<ViewMode>[] = [
    { id: 'grid', label: 'Сетка' },
    { id: 'list', label: 'Список' },
  ]

  const aiText = stats.total === 0
    ? 'Добавьте объект — AI-подбор будет связывать клиентов и объекты по параметрам'
    : stats.incomplete > 0
      ? `${stats.incomplete} объект${stats.incomplete === 1 ? '' : 'ов'} без фото или площади — заполните для точного подбора`
      : 'Параметры заполнены — подбор готов работать по адресу, цене и площади'

  return (
    <div className="pr-page">
      {/* ── Page head ── */}
      <PageHead
        crumbs="CRM › Объекты"
        title="Объекты"
        subtitle="Управляйте объектами, подборками и базой недвижимости."
        actions={
          <GlassControlCluster>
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
          </GlassControlCluster>
        }
      />

      {/* ── KPI strip ── */}
      <KpiStrip>
        <KpiCube
          label="Всего объектов"
          value={stats.total > 0 ? stats.total : '—'}
          delta={config.shortTitle.toLowerCase()}
        />
        <KpiCube
          label={config.rentLike ? 'Сдаётся' : 'Продаётся'}
          value={stats.active > 0 ? stats.active : '—'}
          delta={`из ${visibleProperties.length} в выдаче`}
        />
        <KpiCube
          label={config.rentLike ? 'Средн. ставка' : 'Средн. ₽/м²'}
          value={
            config.rentLike
              ? (stats.avgPrice > 0 ? fmtKpi(stats.avgPrice) : '—')
              : (stats.avgMeter > 0 ? fmtKpi(stats.avgMeter) : '—')
          }
          unit={
            config.rentLike
              ? (stats.avgPrice > 0 ? '₽' : undefined)
              : (stats.avgMeter > 0 ? '₽' : undefined)
          }
          delta="по выдаче"
        />
        <KpiCube
          label={config.rentLike ? 'Освобождается' : 'Закрыто'}
          value={stats.sold > 0 ? stats.sold : '—'}
          delta={stats.totalArea > 0 ? `${Math.round(stats.totalArea)} м² всего` : 'нет данных'}
        />
      </KpiStrip>

      {/* ── AI banner ── */}
      <InsightBanner
        actions={
          stats.total === 0 ? (
            <button type="button" className="dk-ai-pill" onClick={() => setCreateOpen(true)}>
              Добавить объект →
            </button>
          ) : null
        }
      >
        {aiText}
      </InsightBanner>

      {/* ── Category tabs ── */}
      <div className="dk-controls">
        <FilterTabs<ListingCategory>
          variant="type"
          value={category}
          onChange={changeCategory}
          items={categoryTabItems}
        />
        <ViewSwitch<ViewMode>
          value={viewMode}
          onChange={setViewMode}
          options={viewModeOptions}
        />
      </div>

      {/* ── Status filter row ── */}
      <div className="cl-controls">
        <FilterTabs<PropertyStatus | ''>
          value={status}
          onChange={(next) => { setStatus(next); setPage(1) }}
          items={statusTabItems}
        />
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
        <NoticeBanner
          tone="ok"
          action={
            <button type="button" onClick={() => setNotice('')} style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}>✕</button>
          }
        >
          {notice}
        </NoticeBanner>
      ) : null}
      {error ? (
        <NoticeBanner
          tone="err"
          action={
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              style={{ textDecoration: 'underline', cursor: 'pointer', fontSize: 12 }}
            >
              Повторить
            </button>
          }
        >
          {error}
        </NoticeBanner>
      ) : null}

      {/* ── Content ── */}
      <main className="pr-main">
        {loading ? (
          <div className="pr-inline-empty">Загружаем объекты…</div>
        ) : visibleProperties.length === 0 ? (
          search || status ? (
            <div className="pr-inline-empty">
              По текущему фильтру объектов нет
            </div>
          ) : (
            <EmptyState
              icon={EmptyIcons.properties}
              title="Объектов пока нет"
              text="Добавьте первый объект недвижимости: адрес, цену, параметры и фотографии. Потом его можно будет связать со сделкой."
              buttonText="+ Добавить объект"
              onButtonClick={() => setCreateOpen(true)}
            />
          )
        ) : viewMode === 'grid' ? (
          <div className="pr-grid">
            {visibleProperties.map((property) => (
              <PropertyCard
                key={property.id}
                property={property}
                rentLike={config.rentLike}
                toneClass={config.toneClass}
                deleting={deletingId === property.id}
                onOpen={() => setSelectedProperty(property)}
                onDelete={() => requestDelete(property.id)}
              />
            ))}
          </div>
        ) : (
          <div className="pr-list">
            {visibleProperties.map((property) => (
              <button
                key={property.id}
                type="button"
                onClick={() => setSelectedProperty(property)}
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
                    onClick={(e) => { e.stopPropagation(); requestDelete(property.id) }}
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
            <span>Показано <b>{visibleProperties.length}</b> из <b>{total}</b></span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</Button>
              <span style={{ padding: '0 8px' }}>{page} / {totalPages}</span>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Дальше</Button>
            </div>
          </div>
        ) : null}
      </main>

      {createOpen ? <CreatePropertyModal category={category} onClose={() => setCreateOpen(false)} onCreated={handleCreated} /> : null}
      {selectedProperty ? (
        <PropertyQuickView
          property={selectedProperty}
          onClose={() => setSelectedProperty(null)}
        />
      ) : null}
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Удалить объект?"
        description="Объект и связанные с ним фотографии будут удалены. Действие нельзя отменить."
        tone="danger"
        confirmLabel="Удалить"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
        loading={deletingId !== null && deletingId === pendingDeleteId}
      />
    </div>
  )
}
