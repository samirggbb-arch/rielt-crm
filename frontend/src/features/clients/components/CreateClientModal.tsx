import { useState } from 'react'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import { ModalShell } from '@/components/comisio'
import { ClientForm } from '@/features/clients/components/ClientForm'
import type { Client, ClientFormData } from '@/types/client'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

interface Props {
  onClose: () => void
  onCreated: (client: Client) => void
}

/**
 * CLIENT-CREATE-MODAL-1: modal-first quick-action wrapper around the existing
 * `ClientForm` (React Hook Form + Zod). Reuses `clientsApi.create` byte-for-
 * byte — no API contract change. Heavy verbose UX (progress card, sections)
 * stays on `ClientNewPage` which remains as deep-link fallback.
 */
export function CreateClientModal({ onClose, onCreated }: Props) {
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState('')

  async function handleSubmit(data: ClientFormData) {
    setSaving(true)
    setServerError('')
    try {
      const res = await clientsApi.create({
        ...data,
        // Normalize email to lowercase to match `ClientNewPage` behavior.
        email: data.email.trim().toLowerCase(),
      })
      onCreated(res.data)
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Не удалось создать клиента'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      open
      onClose={saving ? () => {} : onClose}
      size="md"
      shellStyle={{ maxWidth: 520 }}
      title="Новый клиент"
      subtitle="Карточка появится в списке клиентов сразу после сохранения"
      icon={
        <Icon>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
        </Icon>
      }
    >
      <ClientForm
        onSubmit={handleSubmit}
        onCancel={onClose}
        isSubmitting={saving}
        submitLabel="+ Создать клиента"
        serverError={serverError}
      />
    </ModalShell>
  )
}
