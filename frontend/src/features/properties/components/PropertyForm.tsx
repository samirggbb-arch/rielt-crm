import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useState } from 'react'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Button } from '@/components/ui/Button'
import { PhotoUpload, type UploadedPhoto } from './PhotoUpload'
import type { Property } from '@/types/property'
// PROPERTY-LIST-DETAIL-UX-POLISH-1 — share the SAME type/status labels the create modal
// and the list/quick-view/detail use, so the edit form никогда не расходится.
import { TYPE_OPTIONS, propertyStatusOptions } from '@/features/properties/constants'
import { getCategory } from '@/features/properties/helpers'

const schema = z.object({
  address: z.string().min(1, 'Адрес обязателен').max(300),
  propertyType: z.enum(['apartment', 'house', 'commercial', 'land']),
  price: z.preprocess(
    (v) => (v === '' ? undefined : Number(v)),
    z.number('Цена обязательна').min(0, 'Цена не может быть отрицательной'),
  ),
  area: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(0).nullable().optional(),
  ),
  bedrooms: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(0).nullable().optional(),
  ),
  bathrooms: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(0).nullable().optional(),
  ),
  description: z.string().max(2000).optional(),
  status: z.enum(['draft', 'active', 'reserved', 'sold', 'archived']),
})

type FormInput = z.input<typeof schema>

interface Props {
  initial?: Property
  onSubmit: (data: FormInput, photos: UploadedPhoto[]) => Promise<void>
  onCancel: () => void
  onDelete?: () => void
  isSubmitting?: boolean
  isDeleting?: boolean
  submitLabel?: string
  serverError?: string
}

export function PropertyForm({
  initial,
  onSubmit,
  onCancel,
  onDelete,
  isSubmitting,
  isDeleting,
  submitLabel = 'Сохранить',
  serverError,
}: Props) {
  // Rent-context status labels (Сдаётся / Занято / …) mirror the list/quick-view display.
  const STATUS_OPTIONS = propertyStatusOptions(!!initial && getCategory(initial) === 'rent')
  const [photos, setPhotos] = useState<UploadedPhoto[]>(
    (initial?.photos ?? []).map((p) => ({
      storagePath: p.storagePath,
      publicUrl: p.publicUrl,
      previewUrl: p.publicUrl ?? '',
    }))
  )

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      address: initial?.address ?? '',
      propertyType: initial?.propertyType ?? 'apartment',
      price: initial ? String(initial.price) : '',
      area: initial?.area ? String(initial.area) : '',
      bedrooms: initial?.bedrooms ? String(initial.bedrooms) : '',
      bathrooms: initial?.bathrooms ? String(initial.bathrooms) : '',
      description: initial?.description ?? '',
      status: initial?.status ?? 'draft',
    },
  })

  return (
    <form onSubmit={handleSubmit((data) => onSubmit(data, photos))} className="space-y-4">
      <Input
        label="Адрес *"
        placeholder="ул. Ленина, 50, кв. 12"
        error={errors.address?.message}
        {...register('address')}
      />

      <Select
        label="Тип *"
        options={TYPE_OPTIONS}
        error={errors.propertyType?.message}
        {...register('propertyType')}
      />

      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Цена (₽) *"
          type="number"
          min="0"
          step="0.01"
          placeholder="5000000"
          error={errors.price?.message}
          {...register('price')}
        />
        <Input
          label="Площадь (м²)"
          type="number"
          min="0"
          step="0.01"
          placeholder="85"
          error={errors.area?.message}
          {...register('area')}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Комнат"
          type="number"
          min="0"
          placeholder="2"
          error={errors.bedrooms?.message}
          {...register('bedrooms')}
        />
        <Input
          label="Санузлов"
          type="number"
          min="0"
          placeholder="1"
          error={errors.bathrooms?.message}
          {...register('bathrooms')}
        />
      </div>

      <Select
        label="Статус *"
        options={STATUS_OPTIONS}
        error={errors.status?.message}
        {...register('status')}
      />

      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">Описание</label>
        <textarea
          rows={3}
          maxLength={2000}
          placeholder="Описание объекта..."
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--c-accent)] transition"
          {...register('description')}
        />
        {errors.description && (
          <p className="text-xs text-red-500">{errors.description.message}</p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">
          Фотографии ({photos.length}/20)
        </label>
        <PhotoUpload photos={photos} onChange={setPhotos} />
      </div>

      {serverError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          {serverError}
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <Button type="submit" loading={isSubmitting}>
          {submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Отмена
        </Button>
        {onDelete && (
          <Button
            type="button"
            variant="danger"
            loading={isDeleting}
            onClick={onDelete}
            className="ml-auto"
          >
            Удалить объект
          </Button>
        )}
      </div>
    </form>
  )
}
