import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { PageHead, GlassControlCluster } from '@/components/comisio'
import { DealForm } from '../components/DealForm'
import type { DealFormData } from '@/types/deal'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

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
    <div className="dn-page">
      <PageHead
        crumbs="CRM › Сделки › Новая"
        title="Новая сделка"
        subtitle="Создайте сделку и привяжите её к клиенту и объекту."
        actions={
          <GlassControlCluster>
            <button
              type="button"
              onClick={() => navigate('/app/deals')}
              className="dk-icon-btn"
              title="Назад к сделкам"
            >
              <Icon><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></Icon>
            </button>
          </GlassControlCluster>
        }
      />

      <div className="dn-shell">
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
