import { type FormEvent, useEffect, useState } from 'react'
import { propertiesApi } from '@/api/properties'
import { getApiErrorMessage } from '@/api/errors'
import { Button } from '@/components/ui/Button'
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
      size="xl"
      shellStyle={{ maxWidth: 880 }}
      title={config.addLabel}
      subtitle={config.title}
      icon={
        <Icon className="h-4 w-4">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20h14V9.5" />
        </Icon>
      }
      footer={
        <div className="flex justify-end gap-3" style={{ width: '100%' }}>
          <Button type="button" variant="secondary" className="h-12 rounded-xl px-7 text-sm" onClick={onClose}>Отмена</Button>
          <Button type="submit" form="create-property-form" loading={saving} className="h-12 rounded-xl px-7 text-sm shadow-lg shadow-blue-500/25">
            <Icon className="h-5 w-5"><path d="m5 12 4 4L19 6" /></Icon>
            Сохранить объект
          </Button>
        </div>
      }
    >
      <form id="create-property-form" onSubmit={handleSubmit}>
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
                      className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-semibold text-slate-950 outline-none focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)] disabled:bg-slate-50"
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
                      className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-semibold text-slate-950 outline-none focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]"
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
                    <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Москва, ул. Арбат, 12, кв. 47" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]" />
                  </label>

                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">{category === 'rent' ? 'Ставка в месяц' : 'Цена'}</span>
                    <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" placeholder={category === 'rent' ? '85 000' : '18 500 000'} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]" />
                  </label>

                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Площадь, м²</span>
                    <input value={area} onChange={(event) => setArea(event.target.value)} inputMode="decimal" placeholder="68" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]" />
                  </label>
                </div>
              </section>

              <section className="mt-6">
                <h3 className="text-lg font-extrabold text-slate-950">Параметры</h3>
                <div className="mt-3 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Комнат</span>
                    <input value={bedrooms} onChange={(event) => setBedrooms(event.target.value)} inputMode="numeric" placeholder="2" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]" />
                  </label>
                  <label className="block">
                    <span className="text-sm font-extrabold text-slate-900">Санузлов</span>
                    <input value={bathrooms} onChange={(event) => setBathrooms(event.target.value)} inputMode="numeric" placeholder="1" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-base font-semibold text-slate-950 outline-none placeholder:text-slate-400 focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]" />
                  </label>
                </div>
              </section>

              <section className="mt-6">
                <h3 className="text-lg font-extrabold text-slate-950">Описание</h3>
                <div className="mt-3 border-t border-slate-100 pt-4">
                  <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={2000} placeholder="Планировка, ремонт, условия показа, преимущества объекта..." className="w-full rounded-xl border border-slate-200 px-4 py-3 text-base font-medium text-slate-950 outline-none placeholder:text-slate-400 focus:border-[var(--c-accent)] focus:ring-4 focus:ring-[var(--c-accent-soft)]" />
                </div>
              </section>

        {error && <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">{error}</div>}
      </form>
    </ModalShell>
  )
}
