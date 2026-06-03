import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { propertiesApi } from '@/api/properties'
import { getApiErrorMessage } from '@/api/errors'
import { PageHead, GlassControlCluster } from '@/components/comisio'
import { PropertyForm } from '../components/PropertyForm'
import type { UploadedPhoto } from '../components/PhotoUpload'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

export default function PropertyNewPage() {
  const navigate = useNavigate()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [serverError, setServerError] = useState('')

  async function handleSubmit(data: Record<string, unknown>, photos: UploadedPhoto[]) {
    setIsSubmitting(true)
    setServerError('')
    try {
      await propertiesApi.create({
        address: data['address'] as string,
        propertyType: data['propertyType'] as 'apartment' | 'house' | 'commercial' | 'land',
        price: Number(data['price']),
        area: data['area'] ? Number(data['area']) : null,
        bedrooms: data['bedrooms'] ? Number(data['bedrooms']) : null,
        bathrooms: data['bathrooms'] ? Number(data['bathrooms']) : null,
        description: (data['description'] as string) || null,
        status: data['status'] as 'draft' | 'active' | 'reserved' | 'sold' | 'archived',
        photos: photos.map((p) => ({ storagePath: p.storagePath, publicUrl: p.publicUrl })),
      })
      navigate('/app/properties', { state: { notice: 'Объект создан' } })
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось создать объект'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="pn-page">
      <PageHead
        crumbs="CRM › Объекты › Новый"
        title="Новый объект"
        subtitle="Заполните карточку объекта — адрес, цену, параметры и фотографии."
        actions={
          <GlassControlCluster>
            <button
              type="button"
              onClick={() => navigate('/app/properties')}
              className="dk-icon-btn"
              title="Назад к объектам"
            >
              <Icon><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></Icon>
            </button>
          </GlassControlCluster>
        }
      />

      <div className="pn-shell">
        <PropertyForm
          onSubmit={handleSubmit}
          onCancel={() => navigate('/app/properties')}
          isSubmitting={isSubmitting}
          submitLabel="Создать объект"
          serverError={serverError}
        />
      </div>
    </div>
  )
}
