import { Link } from 'react-router-dom'
import type { Property } from '@/types/property'
import { formatCompactMoney, formatCurrencyRub } from '@/utils/money'
import { TYPE_LABELS } from '@/features/properties/constants'
import { getPricePerMeter, getRooms, statusLabel } from '@/features/properties/helpers'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

const formatPrice = formatCurrencyRub
const fmtKpi = formatCompactMoney

interface PropertyCardProps {
  property: Property
  rentLike: boolean
  toneClass: string
  onOpen: () => void
  onDelete: () => void
  deleting: boolean
}

export function PropertyCard({
  property,
  rentLike,
  toneClass,
  onOpen,
  onDelete,
  deleting,
}: PropertyCardProps) {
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
