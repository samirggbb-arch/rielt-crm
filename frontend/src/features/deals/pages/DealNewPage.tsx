import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { DealForm } from '../components/DealForm'
import type { DealFormData } from '@/types/deal'

export default function DealNewPage() {
  const navigate = useNavigate()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [serverError, setServerError] = useState('')

  async function handleSubmit(data: DealFormData) {
    setIsSubmitting(true)
    setServerError('')
    try {
      await dealsApi.create(data)
      navigate('/app/deals', { state: { notice: 'Сделка создана' } })
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось создать сделку'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="p-8 max-w-xl">
      <div className="flex items-center gap-3 mb-6">
        <Link to="/app/deals" className="text-gray-400 hover:text-gray-600">←</Link>
        <h1 className="text-xl font-semibold text-gray-900">Новая сделка</h1>
      </div>
      <div className="rounded-xl border border-gray-200 bg-white p-6">
        <DealForm
          onSubmit={handleSubmit}
          onCancel={() => navigate('/app/deals')}
          isSubmitting={isSubmitting}
          submitLabel="Создать сделку"
          serverError={serverError}
        />
      </div>
    </div>
  )
}
