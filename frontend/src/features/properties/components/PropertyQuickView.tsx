import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Property } from '@/types/property'
import { ModalShell, StatusBadge, type StatusBadgeTone } from '@/components/comisio'
import { formatCompactMoney, formatCurrencyRub } from '@/utils/money'
import { formatShortDateRu } from '@/utils/date'
import { CATEGORY_CONFIG, TYPE_LABELS } from '@/features/properties/constants'
import { getCategory, getPricePerMeter, getRooms, statusLabel } from '@/features/properties/helpers'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'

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
  const category = getCategory(property)
  const config = CATEGORY_CONFIG[category]
  const rentLike = config.rentLike
  const pricePerMeter = getPricePerMeter(property)
  const photoCount = property.photos.length

  const openFull = useCallback(() => {
    onClose()
    navigate(`/app/properties/${property.id}`)
  }, [navigate, onClose, property.id])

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
      {/* Hero photo */}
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
          <span className="pqv-hero-photos">
            <Icon className="h-3.5 w-3.5">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <circle cx="8.5" cy="10" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </Icon>
            {photoCount}
          </span>
        ) : null}
      </div>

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
        onCreated={() => setCreateDealOpen(false)}
      />
    )}
    </>
  )
}
