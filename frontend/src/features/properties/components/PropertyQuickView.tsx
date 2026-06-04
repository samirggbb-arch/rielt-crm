import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Property } from '@/types/property'
import type { Deal } from '@/types/deal'
import { ModalShell, StatusBadge, type StatusBadgeTone } from '@/components/comisio'
import { formatCompactMoney, formatCurrencyRub, formatMoney } from '@/utils/money'
import { formatShortDateRu } from '@/utils/date'
import { CATEGORY_CONFIG, TYPE_LABELS } from '@/features/properties/constants'
import { getCategory, getPhotoSrc, getPricePerMeter, getRooms, statusLabel } from '@/features/properties/helpers'
import { STAGE_COLORS, STAGE_LABELS_COMPACT } from '@/features/deals/constants'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'
import { dealsApi } from '@/api/deals'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function statusTone(property: Property, rentLike: boolean): StatusBadgeTone {
  if (rentLike) {
    if (property.status === 'active') return 'green'
    if (property.status === 'reserved') return 'amber'
    if (property.status === 'sold') return 'cyan'
    return 'slate'
  }
  if (property.status === 'active') return 'green'
  if (property.status === 'reserved') return 'amber'
  return 'slate'
}

interface Props {
  property: Property
  onClose: () => void
}

export default function PropertyQuickView({ property, onClose }: Props) {
  const navigate = useNavigate()
  const [createDealOpen, setCreateDealOpen] = useState(false)
  const [relatedDeals, setRelatedDeals] = useState<Deal[]>([])
  const [dealsLoading, setDealsLoading] = useState(true)
  const [dealsError, setDealsError] = useState(false)
  const [dealsReloadKey, setDealsReloadKey] = useState(0)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerIndex, setViewerIndex] = useState(0)
  const category = getCategory(property)
  const config = CATEGORY_CONFIG[category]
  const rentLike = config.rentLike
  const pricePerMeter = getPricePerMeter(property)
  const photoCount = property.photos.length

  /* PROPERTY-QUICKVIEW-PHOTO-VIEWER-1 + PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1:
     usable image URLs derived from property.photos via shared `getPhotoSrc`
     helper. После BL-164 backend stores base64 data URL в обоих полях; helper
     делает chain fallback publicUrl ?? storagePath. Empty/non-string fields
     отфильтровываются. Wrap-around navigation в showPrev/Next ниже. */
  const viewablePhotos = useMemo(
    () =>
      property.photos
        .map(getPhotoSrc)
        .filter((url): url is string => url !== null),
    [property.photos],
  )
  const viewableCount = viewablePhotos.length
  const safeIndex = viewableCount === 0 ? 0 : ((viewerIndex % viewableCount) + viewableCount) % viewableCount
  const activePhoto = viewableCount > 0 ? viewablePhotos[safeIndex] : null
  /* Hero source: prefer property.thumbnail (already normalized backend-side),
     fall back to the first viewable photo. Both come from the same data URL
     pool, so equivalent in BL-164; the fallback covers stale thumbnail nullability. */
  const heroPhotoSrc: string | null = property.thumbnail ?? viewablePhotos[0] ?? null

  const openPhotoViewer = useCallback((index: number) => {
    if (viewableCount === 0) return
    const clamped = Math.max(0, Math.min(index, viewableCount - 1))
    setViewerIndex(clamped)
    setViewerOpen(true)
  }, [viewableCount])

  const closePhotoViewer = useCallback(() => {
    setViewerOpen(false)
  }, [])

  const showPrevPhoto = useCallback(() => {
    if (viewableCount === 0) return
    setViewerIndex((i) => (i - 1 + viewableCount) % viewableCount)
  }, [viewableCount])

  const showNextPhoto = useCallback(() => {
    if (viewableCount === 0) return
    setViewerIndex((i) => (i + 1) % viewableCount)
  }, [viewableCount])

  useEffect(() => {
    if (!viewerOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        showPrevPhoto()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        showNextPhoto()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [viewerOpen, showPrevPhoto, showNextPhoto])

  /* PROPERTY-RELATED-DEALS-1: fetch deals once per property.id (consistent with
     the ClientQuickView client-side filter pattern). Backend already filters by
     userId; we filter by propertyId in-memory. If the dataset grows past ~500
     deals per user, switch to a backend ?propertyId= filter in a follow-up. */
  useEffect(() => {
    let active = true
    setDealsLoading(true)
    setDealsError(false)
    dealsApi.getAll()
      .then((res) => {
        if (!active) return
        setRelatedDeals(res.data.filter((d) => d.propertyId === property.id))
      })
      .catch(() => {
        if (active) setDealsError(true)
      })
      .finally(() => {
        if (active) setDealsLoading(false)
      })
    return () => { active = false }
  }, [property.id, dealsReloadKey])

  const openFull = useCallback(() => {
    onClose()
    navigate(`/app/properties/${property.id}`)
  }, [navigate, onClose, property.id])

  const openDeal = useCallback((dealId: string) => {
    onClose()
    navigate(`/app/deals/${dealId}`)
  }, [navigate, onClose])

  const RELATED_LIMIT = 5
  const relatedTotal = relatedDeals.length
  const relatedVisible = relatedDeals.slice(0, RELATED_LIMIT)

  return (
    <>
    <ModalShell
      open
      onClose={onClose}
      size="md"
      shellStyle={{ maxWidth: 560 }}
      ariaLabel={property.address}
      title={property.address}
      subtitle={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <StatusBadge tone={statusTone(property, rentLike)}>
            {statusLabel(property, rentLike)}
          </StatusBadge>
          <span style={{ fontSize: 11, color: 'var(--c-muted)' }}>
            {TYPE_LABELS[property.propertyType]} · {config.shortTitle}
          </span>
        </span>
      }
      icon={
        <span className="pqv-icon" aria-hidden="true">
          <Icon className="h-4 w-4">
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V20h14V9.5" />
          </Icon>
        </span>
      }
      footer={
        <div style={{ display: 'flex', gap: 8, width: '100%', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
            Закрыть
          </button>
          <button
            type="button"
            className="dm-btn dm-btn-ghost"
            onClick={() => setCreateDealOpen(true)}
            style={{ borderColor: 'var(--c-line-2)' }}
          >
            <Icon className="h-3.5 w-3.5">
              <path d="M12 5v14M5 12h14" />
            </Icon>
            Создать сделку
          </button>
          <button type="button" className="dv-open-btn" onClick={openFull}>
            Открыть карточку →
          </button>
        </div>
      }
    >
      {/* Hero photo — clickable when there is at least one viewable photo */}
      {viewableCount > 0 && heroPhotoSrc ? (
        <button
          type="button"
          className={`pqv-hero pqv-hero-button ${config.toneClass}`}
          onClick={() => openPhotoViewer(0)}
          aria-label={`Открыть фотографии объекта (${viewableCount})`}
        >
          <img src={heroPhotoSrc} alt={`Фото объекта ${property.address}`} className="pqv-hero-img" />
          <span className="pqv-hero-photos" aria-hidden="true">
            <Icon className="h-3.5 w-3.5">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </Icon>
            {viewableCount}
          </span>
        </button>
      ) : (
        <div className={`pqv-hero ${config.toneClass}`}>
          {property.thumbnail ? (
            <img src={property.thumbnail} alt="" className="pqv-hero-img" />
          ) : (
            <span className="pqv-hero-empty" aria-hidden="true">
              <Icon className="h-8 w-8">
                <path d="M3 21V8l9-5 9 5v13" />
                <path d="M9 21V12h6v9" />
              </Icon>
            </span>
          )}
          {photoCount > 0 ? (
            <span className="pqv-hero-photos" aria-hidden="true">
              <Icon className="h-3.5 w-3.5">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <circle cx="8.5" cy="10" r="1.5" />
                <path d="m21 15-5-5L5 21" />
              </Icon>
              {photoCount}
            </span>
          ) : null}
        </div>
      )}

      {/* Thumbnail rail — only when more than one viewable photo */}
      {viewableCount > 1 ? (
        <div className="pqv-thumb-rail" role="list" aria-label="Миниатюры фотографий">
          {viewablePhotos.map((url, i) => (
            <button
              key={`${i}-${url.slice(0, 24)}`}
              type="button"
              role="listitem"
              className="pqv-thumb"
              onClick={() => openPhotoViewer(i)}
              aria-label={`Открыть фото ${i + 1} из ${viewableCount}`}
            >
              {/* PROPERTY-QUICKVIEW-THUMBNAIL-RAIL-FIX-3: <span> wrapper bypasses
                  the browser quirk where <img> as direct child of <button>
                  ignores absolute positioning (Safari WebKit button-content
                  layout). Span is a normal element — img fills it normally. */}
              <span className="pqv-thumb-frame">
                <img src={url} alt="" className="pqv-thumb-img" />
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Metrics grid */}
      <div className="dv-meta-grid">
        <div className="dv-meta-card">
          <div className="dv-meta-label">Цена</div>
          <div className="dv-meta-value" style={{ fontSize: property.price > 9_999_999 ? 12 : undefined }}>
            {formatCurrencyRub(property.price)}
          </div>
          {rentLike ? <div className="dv-meta-hint">в месяц</div> : null}
        </div>
        <div className="dv-meta-card">
          <div className="dv-meta-label">Площадь</div>
          <div className="dv-meta-value">{property.area ? `${property.area}` : '—'}</div>
          <div className="dv-meta-hint">{property.area ? 'м²' : 'не указана'}</div>
        </div>
        <div className="dv-meta-card">
          <div className="dv-meta-label">Цена за м²</div>
          <div className="dv-meta-value" style={{ fontSize: 13 }}>
            {pricePerMeter ? `${formatCompactMoney(pricePerMeter)} ₽` : '—'}
          </div>
        </div>
        <div className="dv-meta-card">
          <div className="dv-meta-label">Фото</div>
          <div className="dv-meta-value">{photoCount > 0 ? photoCount : '—'}</div>
        </div>
      </div>

      {/* Related deals */}
      <div className="dm-section">
        <div className="dm-section-title">
          Связанные сделки{relatedTotal > 0 ? ` (${relatedTotal})` : ''}
        </div>
        {dealsLoading ? (
          <div className="pqv-deals-empty">Загружаем сделки…</div>
        ) : dealsError ? (
          <div className="pqv-deals-empty pqv-deals-empty-err">Не удалось загрузить сделки.</div>
        ) : relatedTotal === 0 ? (
          <div className="pqv-deals-empty">По этому объекту пока нет сделок.</div>
        ) : (
          <div className="pqv-deal-list">
            {relatedVisible.map((deal) => (
              <button
                key={deal.id}
                type="button"
                className="pqv-deal-row"
                onClick={() => openDeal(deal.id)}
              >
                <div className="pqv-deal-main">
                  <div className="pqv-deal-title">
                    {deal.title || deal.client?.fullName || 'Сделка'}
                  </div>
                  <div className="pqv-deal-sub">
                    {deal.client?.fullName ? deal.client.fullName : 'Клиент не указан'}
                    {deal.expectedCloseDate ? ` · ${formatShortDateRu(deal.expectedCloseDate)}` : ''}
                  </div>
                </div>
                <div className="pqv-deal-meta">
                  <StatusBadge size="sm" toneClass={STAGE_COLORS[deal.pipelineStage]}>
                    {STAGE_LABELS_COMPACT[deal.pipelineStage]}
                  </StatusBadge>
                  {deal.amount > 0 ? (
                    <span className="pqv-deal-amount">{formatMoney(deal.amount)}</span>
                  ) : null}
                </div>
              </button>
            ))}
            {relatedTotal > RELATED_LIMIT ? (
              <div className="pqv-deals-more">+ ещё {relatedTotal - RELATED_LIMIT}</div>
            ) : null}
          </div>
        )}
      </div>

      {/* Details */}
      <div className="dm-section">
        <div className="dm-section-title">Детали</div>
        <dl className="pqv-detail-list">
          <div className="pqv-detail-row">
            <dt>Адрес</dt>
            <dd>{property.address}</dd>
          </div>
          <div className="pqv-detail-row">
            <dt>Категория</dt>
            <dd>{config.title}</dd>
          </div>
          <div className="pqv-detail-row">
            <dt>Тип</dt>
            <dd>{TYPE_LABELS[property.propertyType]}</dd>
          </div>
          <div className="pqv-detail-row">
            <dt>Состав</dt>
            <dd>{getRooms(property)}{property.bathrooms ? ` · ${property.bathrooms} сан.` : ''}</dd>
          </div>
          <div className="pqv-detail-row">
            <dt>Статус</dt>
            <dd>{statusLabel(property, rentLike)}</dd>
          </div>
          <div className="pqv-detail-row">
            <dt>Обновлено</dt>
            <dd>{formatShortDateRu(property.updatedAt)}</dd>
          </div>
        </dl>
      </div>

      {/* Description */}
      {property.description ? (
        <div className="dm-section">
          <div className="dm-section-title">Описание</div>
          <div className="dv-notes-text">{property.description}</div>
        </div>
      ) : null}
    </ModalShell>

    {createDealOpen && (
      <CreateDealModal
        defaultPropertyId={property.id}
        onClose={() => setCreateDealOpen(false)}
        onCreated={() => {
          setCreateDealOpen(false)
          setDealsReloadKey((k) => k + 1)
        }}
      />
    )}

    {viewerOpen && activePhoto ? (
      <ModalShell
        open
        nested
        onClose={closePhotoViewer}
        size="lg"
        ariaLabel={`Фотографии объекта ${property.address}`}
        title="Фотографии объекта"
        subtitle={
          <span style={{ fontSize: 11.5, color: 'var(--c-muted)' }}>
            {viewableCount > 1 ? `${safeIndex + 1} / ${viewableCount}` : '1 / 1'}
          </span>
        }
        icon={
          <span className="pqv-icon" aria-hidden="true">
            <Icon className="h-4 w-4">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </Icon>
          </span>
        }
        footer={
          <div style={{ display: 'flex', gap: 8, width: '100%', flexWrap: 'wrap' }}>
            <button type="button" className="dm-btn dm-btn-ghost" onClick={closePhotoViewer}>
              Закрыть
            </button>
          </div>
        }
      >
        <div className="pqv-viewer-stage">
          <img
            src={activePhoto}
            alt={`${property.address} — фото ${safeIndex + 1} из ${viewableCount}`}
            className="pqv-viewer-img"
          />
          {viewableCount > 1 ? (
            <>
              <button
                type="button"
                className="pqv-viewer-nav pqv-viewer-prev"
                onClick={showPrevPhoto}
                aria-label="Предыдущее фото"
              >
                <Icon className="h-5 w-5"><path d="M15 6l-6 6 6 6" /></Icon>
              </button>
              <button
                type="button"
                className="pqv-viewer-nav pqv-viewer-next"
                onClick={showNextPhoto}
                aria-label="Следующее фото"
              >
                <Icon className="h-5 w-5"><path d="M9 6l6 6-6 6" /></Icon>
              </button>
            </>
          ) : null}
        </div>
        {viewableCount > 1 ? (
          <div className="pqv-viewer-rail" role="list" aria-label="Миниатюры фотографий">
            {viewablePhotos.map((url, i) => (
              <button
                key={`v-${i}-${url.slice(0, 24)}`}
                type="button"
                role="listitem"
                className={`pqv-viewer-thumb${i === safeIndex ? ' is-active' : ''}`}
                onClick={() => setViewerIndex(i)}
                aria-label={`Открыть фото ${i + 1} из ${viewableCount}`}
                aria-current={i === safeIndex ? 'true' : undefined}
              >
                {/* Same wrapper pattern as .pqv-thumb (FIX-3). */}
                <span className="pqv-thumb-frame">
                  <img src={url} alt="" className="pqv-viewer-thumb-img" />
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </ModalShell>
    ) : null}
    </>
  )
}
