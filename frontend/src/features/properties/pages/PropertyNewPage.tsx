import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { propertiesApi } from '@/api/properties'
import { getApiErrorMessage } from '@/api/errors'
import { PropertyForm } from '../components/PropertyForm'
import type { UploadedPhoto } from '../components/PhotoUpload'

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
    <div className="p-8 max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link to="/app/properties" className="text-gray-400 hover:text-gray-600">←</Link>
        <h1 className="text-xl font-semibold text-gray-900">Новый объект</h1>
      </div>
      <div className="rounded-xl border border-gray-200 bg-white p-6">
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
