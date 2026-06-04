import { type FormEvent, useEffect, useState } from 'react'
import { propertiesApi } from '@/api/properties'
import { getApiErrorMessage } from '@/api/errors'
import { ModalShell } from '@/components/comisio'
import { parseNumberInput } from '@/utils/numbers'
import { PhotoUpload, type UploadedPhoto } from '@/features/properties/components/PhotoUpload'
import { CATEGORY_CONFIG, TYPE_OPTIONS } from '@/features/properties/constants'
import type { ListingCategory, Property, PropertyStatus, PropertyType } from '@/types/property'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

interface CreatePropertyModalProps {
  category: ListingCategory
  onClose: () => void
  onCreated: (property: Property) => void
}

export function CreatePropertyModal({
  category,
  onClose,
  onCreated,
}: CreatePropertyModalProps) {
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
    <ModalShell
      open
      onClose={onClose}
      size="lg"
      title={config.addLabel}
      subtitle={config.title}
      icon={
        <Icon className="h-4 w-4">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5" />
        </Icon>
      }
      footer={
        <div className="dm-footer-right">
          <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" form="create-property-form" className="dm-btn dm-btn-primary" disabled={saving}>
            {saving ? (
              <>
                <Icon className="h-3.5 w-3.5 animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></Icon>
                Сохранение...
              </>
            ) : (
              <>
                <Icon className="h-3.5 w-3.5"><path d="m5 12 4 4L19 6" /></Icon>
                Сохранить объект
              </>
            )}
          </button>
        </div>
      }
    >
      <form id="create-property-form" onSubmit={handleSubmit}>
        <section className="pcm-section">
          <div className="pcm-section-title">Фотографии</div>
          <div className="pcm-photos">
            <PhotoUpload photos={photos} onChange={setPhotos} maxSizeMb={10} />
          </div>
        </section>

        <section className="pcm-section">
          <div className="pcm-section-title">Основная информация</div>
          <div className="pcm-grid pcm-grid-2">
            <div className="pcm-field">
              <label className="pcm-label" htmlFor="pcm-type">Тип объекта</label>
              <select
                id="pcm-type"
                className="pcm-select"
                value={propertyType}
                onChange={(event) => setPropertyType(event.target.value as PropertyType)}
                disabled={category === 'commercial'}
              >
                {TYPE_OPTIONS.filter((option) => category === 'commercial' ? option.value === 'commercial' : option.value !== 'commercial').map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>

            <div className="pcm-field">
              <label className="pcm-label" htmlFor="pcm-status">Статус</label>
              <select
                id="pcm-status"
                className="pcm-select"
                value={status}
                onChange={(event) => setStatus(event.target.value as PropertyStatus)}
              >
                <option value="active">{category === 'rent' ? 'Сдаётся' : 'Продаётся'}</option>
                <option value="reserved">{category === 'rent' ? 'Занята' : 'Бронь'}</option>
                <option value="sold">{category === 'rent' ? 'Освобождается' : 'Продан'}</option>
                <option value="draft">Черновик</option>
                <option value="archived">Архив</option>
              </select>
            </div>

            <div className="pcm-field pcm-grid-full">
              <label className="pcm-label" htmlFor="pcm-address">Адрес</label>
              <input
                id="pcm-address"
                className="pcm-input"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="Москва, ул. Арбат, 12, кв. 47"
              />
            </div>

            <div className="pcm-field">
              <label className="pcm-label" htmlFor="pcm-price">{category === 'rent' ? 'Ставка в месяц' : 'Цена'}</label>
              <input
                id="pcm-price"
                className="pcm-input"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                inputMode="decimal"
                placeholder={category === 'rent' ? '85 000' : '18 500 000'}
              />
            </div>

            <div className="pcm-field">
              <label className="pcm-label" htmlFor="pcm-area">Площадь, м²</label>
              <input
                id="pcm-area"
                className="pcm-input"
                value={area}
                onChange={(event) => setArea(event.target.value)}
                inputMode="decimal"
                placeholder="68"
              />
            </div>
          </div>
        </section>

        <section className="pcm-section">
          <div className="pcm-section-title">Параметры</div>
          <div className="pcm-grid pcm-grid-2">
            <div className="pcm-field">
              <label className="pcm-label" htmlFor="pcm-bedrooms">Комнат</label>
              <input
                id="pcm-bedrooms"
                className="pcm-input"
                value={bedrooms}
                onChange={(event) => setBedrooms(event.target.value)}
                inputMode="numeric"
                placeholder="2"
              />
            </div>
            <div className="pcm-field">
              <label className="pcm-label" htmlFor="pcm-bathrooms">Санузлов</label>
              <input
                id="pcm-bathrooms"
                className="pcm-input"
                value={bathrooms}
                onChange={(event) => setBathrooms(event.target.value)}
                inputMode="numeric"
                placeholder="1"
              />
            </div>
          </div>
        </section>

        <section className="pcm-section">
          <div className="pcm-section-title">Описание</div>
          <div className="pcm-field">
            <textarea
              className="pcm-textarea"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="Планировка, ремонт, условия показа, преимущества объекта..."
            />
          </div>
        </section>

        {error && <div className="pcm-error" role="alert">{error}</div>}
      </form>
    </ModalShell>
  )
}
