import { useEffect, useState } from 'react'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import { Select } from '@/components/ui/Select'
import type { Client } from '@/types/client'

interface ClientSelectProps {
  value: string
  onChange: (clientId: string) => void
  label?: string
  error?: string
  disabled?: boolean
}

export function ClientSelect({ value, onChange, label = 'Клиент', error, disabled }: ClientSelectProps) {
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let ignore = false

    async function loadClients() {
      setLoading(true)
      setLoadError('')
      try {
        const response = await clientsApi.options()
        if (!ignore) setClients(response.data.data)
      } catch (requestError) {
        if (!ignore) setLoadError(getApiErrorMessage(requestError, 'Не удалось загрузить клиентов'))
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    void loadClients()

    return () => {
      ignore = true
    }
  }, [])

  const options = [
    { value: '', label: loading ? 'Загрузка клиентов...' : 'Выберите клиента' },
    ...clients.map((client) => ({ value: client.id, label: client.fullName })),
  ]

  return (
    <div className="space-y-1">
      <Select
        label={label}
        options={options}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={error || loadError}
        disabled={disabled || loading}
      />
    </div>
  )
}
