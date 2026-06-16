import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage, getApiErrorStatus } from '@/api/errors'
import { Button } from '@/components/ui/Button'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  StatusBadge,
  NoticeBanner,
  ConfirmDialog,
  type StatusBadgeTone,
} from '@/components/comisio'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'
import type { Client, ClientFormData, ClientStatus } from '@/types/client'
import type { Deal } from '@/types/deal'
import { formatEmail, formatPhone, getTelegramId } from '@/utils/formatContact'
// CLIENT-DETAIL-PAGE-AUDIT-1 — shared status labels (single source across list/quick-view/detail/form).
import { STATUS_LABELS } from '@/features/clients/constants'

// ─── Local types & constants ─────────────────────────────────────────────────
type Tab = 'deals' | 'comments' | 'history'

const STATUS_TONES: Record<ClientStatus, StatusBadgeTone> = {
  Hot: 'rose',
  Warm: 'amber',
  Cold: 'slate',
  Closed: 'green',
}

const STAGE_LABELS: Record<string, string> = {
  inquiry: 'Запрос',
  viewing: 'Показ',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
  new_lead: 'Новый лид',
  call: 'Созвон',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  rejected: 'Отказ',
}

interface SourceInfo {
  label: string
  tone: StatusBadgeTone
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function Icon({ children, className = 'h-4 w-4' }: { children: ReactNode; className?: string }) {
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

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || 'К'
}

function isTechnicalEmail(email: string) {
  return !formatEmail(email)
}

function money(value?: number | null) {
  if (value === undefined || value === null) return '—'
  return `${Math.round(value).toLocaleString('ru-RU')} ₽ / мес`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(value))
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}

function sourceFor(client: Client): SourceInfo {
  const text = client.notes?.toLowerCase() ?? ''
  if (text.includes('telegram')) return { label: 'Telegram', tone: 'cyan' }
  if (text.includes('циан')) return { label: 'ЦИАН', tone: 'cyan' }
  if (text.includes('авито')) return { label: 'Авито', tone: 'accent' }
  if (text.includes('рекомен')) return { label: 'Рекомендация', tone: 'amber' }
  if (text.includes('звон')) return { label: 'Входящий звонок', tone: 'violet' }
  return { label: 'CRM', tone: 'slate' }
}

function visibleCommentLines(notes?: string | null) {
  return (notes || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('Исходный текст:'))
}

function cleanEditableNotes(notes?: string | null) {
  return visibleCommentLines(notes).join('\n')
}

function activeDeal(deal: Deal) {
  return !['closed', 'cancelled', 'move_in', 'rejected'].includes(deal.pipelineStage)
}

// ─── Page ────────────────────────────────────────────────────────────────────
export default function ClientEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [client, setClient] = useState<Client | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [tab, setTab] = useState<Tab>('deals')
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [serverError, setServerError] = useState('')
  const [loadingError, setLoadingError] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [createDealOpen, setCreateDealOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [form, setForm] = useState<ClientFormData | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const isEditing = searchParams.get('mode') === 'edit'

  useEffect(() => {
    if (!id) return
    setIsLoading(true)
    setLoadingError('')
    setNotFound(false)

    Promise.all([clientsApi.getById(id), dealsApi.getAll()])
      .then(([clientRes, dealsRes]) => {
        setClient(clientRes.data)
        setForm({
          fullName: clientRes.data.fullName,
          phone: clientRes.data.phone,
          email: isTechnicalEmail(clientRes.data.email) ? '' : clientRes.data.email,
          status: clientRes.data.status,
          budget: clientRes.data.budget ?? null,
          notes: cleanEditableNotes(clientRes.data.notes),
        })
        setDeals(dealsRes.data.filter((deal) => deal.clientId === id))
      })
      .catch((error) => {
        setClient(null)
        if (getApiErrorStatus(error) === 404) setNotFound(true)
        else setLoadingError(getApiErrorMessage(error, 'Не удалось загрузить клиента'))
      })
      .finally(() => setIsLoading(false))
  }, [id])

  const activeDeals = useMemo(() => deals.filter(activeDeal), [deals])
  const source = client ? sourceFor(client) : null
  const comments = client ? visibleCommentLines(client.notes) : []
  const phone = formatPhone(client?.phone)
  const email = formatEmail(client?.email)
  const tgId = getTelegramId(client?.phone, client?.email)
  const canCall = Boolean(phone)
  const canTelegram = Boolean(tgId)

  function setViewMode() {
    setSearchParams({})
    setServerError('')
    if (client) {
      setForm({
        fullName: client.fullName,
        phone: client.phone,
        email: isTechnicalEmail(client.email) ? '' : client.email,
        status: client.status,
        budget: client.budget ?? null,
        notes: cleanEditableNotes(client.notes),
      })
    }
  }

  function setEditMode() {
    setSearchParams({ mode: 'edit' })
  }

  async function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id || !form || !client) return
    const nextEmail = form.email?.trim() || (isTechnicalEmail(client.email) ? client.email : '')
    if (!nextEmail) {
      setServerError('Укажите электронную почту')
      return
    }

    setIsSubmitting(true)
    setServerError('')
    try {
      const payload = {
        ...form,
        phone: client.phone.startsWith('tg:') ? client.phone : form.phone,
        email: nextEmail,
        notes: form.notes?.trim() || null,
      }
      const res = await clientsApi.update(id, payload)
      setClient(res.data)
      setViewMode()
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Не удалось сохранить клиента'))
    } finally {
      setIsSubmitting(false)
    }
  }

  function deleteClient() {
    if (!id) return
    setConfirmDeleteOpen(true)
  }

  async function confirmDeleteClient() {
    if (!id) return
    setIsSubmitting(true)
    try {
      await clientsApi.delete(id)
      navigate('/app/dashboard/clients', { state: { notice: 'Клиент удалён' } })
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Не удалось удалить клиента'))
      setConfirmDeleteOpen(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function addComment() {
    if (!client || !id || !comment.trim()) return
    const stamp = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date())
    const nextNotes = [...visibleCommentLines(client.notes), `[${stamp}] ${comment.trim()}`].join('\n')
    setServerError('')
    try {
      const res = await clientsApi.update(id, {
        fullName: client.fullName,
        phone: client.phone,
        email: client.email,
        status: client.status,
        budget: client.budget ?? null,
        notes: nextNotes,
      })
      setClient(res.data)
      setComment('')
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Не удалось добавить комментарий'))
    }
  }

  // ─── Render ──────────────────────────────────────────────────────────────
  if (isLoading) {
    return <div className="ce-loading">Загрузка клиента…</div>
  }

  if (notFound || loadingError || !client || !form) {
    return (
      <div className="ce-page">
        <PageHead
          crumbs="CRM › Клиенты › Карточка"
          title={notFound ? 'Клиент не найден' : 'Не удалось загрузить клиента'}
          actions={
            <GlassControlCluster>
              <Link to="/app/dashboard/clients">
                <Button type="button" variant="secondary">К списку клиентов</Button>
              </Link>
            </GlassControlCluster>
          }
        />
        {loadingError && (
          <div className="ce-banner-spacer">
            <NoticeBanner tone="err">{loadingError}</NoticeBanner>
          </div>
        )}
      </div>
    )
  }

  const subtitleParts: string[] = []
  if (phone) subtitleParts.push(phone)
  else if (canTelegram) subtitleParts.push('Telegram')
  if (email) subtitleParts.push(email)
  subtitleParts.push(STATUS_LABELS[client.status])
  const subtitle = subtitleParts.join(' · ')

  const headerActions = isEditing ? null : (
    <GlassControlCluster>
      <Link to="/app/dashboard/clients">
        <Button type="button" variant="secondary">К списку</Button>
      </Link>
      <Button type="button" variant="secondary" onClick={setEditMode}>
        Редактировать
      </Button>
      <Button type="button" variant="danger" onClick={deleteClient} disabled={isSubmitting}>
        Удалить
      </Button>
    </GlassControlCluster>
  )

  const nextOpenStep = activeDeals[0]
  const nextOpenStepLabel = nextOpenStep
    ? STAGE_LABELS[nextOpenStep.pipelineStage] || nextOpenStep.pipelineStage
    : '—'

  return (
    <div className="ce-page">
      <PageHead
        crumbs="CRM › Клиенты › Карточка"
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {client.fullName}
            <StatusBadge tone={STATUS_TONES[client.status]}>{STATUS_LABELS[client.status]}</StatusBadge>
            {source ? <StatusBadge tone={source.tone}>{source.label}</StatusBadge> : null}
          </span>
        }
        subtitle={subtitle}
        actions={headerActions}
      />

      {serverError && (
        <div className="ce-banner-spacer">
          <NoticeBanner tone="err">{serverError}</NoticeBanner>
        </div>
      )}

      <KpiStrip>
        <KpiCube label="Статус" value={STATUS_LABELS[client.status]} />
        <KpiCube label="Бюджет" value={money(client.budget)} />
        <KpiCube
          label="Сделки"
          value={String(activeDeals.length)}
          delta={deals.length > activeDeals.length ? `всего ${deals.length}` : 'активных'}
        />
        <KpiCube label="Ближайший этап" value={nextOpenStepLabel} />
      </KpiStrip>

      <div className="ce-grid">
        <aside className="ce-aside-card">
          {isEditing ? (
            <form onSubmit={saveClient} className="ce-form">
              <div className="ce-edit-head">
                <div className="ce-avatar">{initials(form.fullName)}</div>
                <div>
                  <div className="ce-edit-label">Редактирование</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--c-ink)' }}>{client.fullName}</div>
                </div>
              </div>

              <label className="ce-field">
                <span className="ce-field-label">Имя</span>
                <input
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="ce-input"
                />
              </label>

              <label className="ce-field">
                <span className="ce-field-label">Статус</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as ClientStatus })}
                  className="ce-input"
                >
                  <option value="Hot">Горячий</option>
                  <option value="Warm">Тёплый</option>
                  <option value="Cold">Холодный</option>
                  <option value="Closed">Закрыт</option>
                </select>
              </label>

              <label className="ce-field">
                <span className="ce-field-label">Контактный телефон</span>
                <input
                  value={tgId ? `Telegram ID: ${tgId}` : form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  readOnly={Boolean(tgId)}
                  className={`ce-input${tgId ? ' is-readonly' : ''}`}
                />
                {tgId ? <p className="ce-field-hint">Telegram ID (автоматически)</p> : null}
              </label>

              <label className="ce-field">
                <span className="ce-field-label">Электронная почта</span>
                <input
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="example@email.com"
                  className="ce-input"
                />
              </label>

              <label className="ce-field">
                <span className="ce-field-label">Бюджет, ₽ / мес</span>
                <input
                  type="number"
                  value={form.budget ?? ''}
                  onChange={(e) => setForm({ ...form, budget: e.target.value ? Number(e.target.value) : null })}
                  className="ce-input"
                />
              </label>

              <label className="ce-field">
                <span className="ce-field-label">Комментарий</span>
                <textarea
                  value={form.notes || ''}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={5}
                  className="ce-textarea"
                />
              </label>

              <div className="ce-form-actions">
                <Button type="submit" loading={isSubmitting} className="flex-1">Сохранить</Button>
                <Button type="button" variant="secondary" onClick={setViewMode}>Отмена</Button>
              </div>
            </form>
          ) : (
            <>
              <div className="ce-avatar">{initials(client.fullName)}</div>
              <h1 className="ce-aside-name">{client.fullName}</h1>
              <div style={{ marginTop: 8, display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                <StatusBadge tone={STATUS_TONES[client.status]}>{STATUS_LABELS[client.status]}</StatusBadge>
              </div>

              <div className="ce-info-list">
                <div className="ce-info-row">
                  <span className="ce-info-label">Телефон</span>
                  <span className="ce-info-value">
                    {canTelegram ? (
                      <a href={`tg://user?id=${tgId}`} className="ce-tg-link">
                        <Icon>
                          <path d="m22 2-7 20-4-9-9-4Z" />
                          <path d="M22 2 11 13" />
                        </Icon>
                        Написать в Telegram
                      </a>
                    ) : phone || <span className="ce-info-value-muted">—</span>}
                  </span>
                </div>

                <div className="ce-info-row">
                  <span className="ce-info-label">Email</span>
                  <span className="ce-info-value">
                    {email
                      ? email
                      : tgId
                        ? <StatusBadge tone="cyan">Клиент из Telegram</StatusBadge>
                        : <span className="ce-info-value-muted">—</span>}
                  </span>
                </div>

                <div className="ce-info-row">
                  <span className="ce-info-label">Бюджет</span>
                  <span className="ce-info-value">{money(client.budget)}</span>
                </div>

                <div className="ce-info-row">
                  <span className="ce-info-label">Источник</span>
                  <span className="ce-info-value">
                    {source ? <StatusBadge tone={source.tone}>{source.label}</StatusBadge> : null}
                  </span>
                </div>

                <div className="ce-info-row">
                  <span className="ce-info-label">Дата добавления</span>
                  <span className="ce-info-value">{formatDate(client.createdAt)}</span>
                </div>
              </div>

              <div className="ce-actions">
                <Button type="button" onClick={() => setCreateDealOpen(true)}>
                  + Создать сделку
                </Button>
                {canCall ? (
                  <a href={`tel:${phone}`} className="ce-link-btn">
                    Позвонить
                  </a>
                ) : null}
                {canTelegram ? (
                  <a href={`tg://user?id=${tgId}`} className="ce-link-btn is-tg">
                    Написать в TG
                  </a>
                ) : null}
              </div>
            </>
          )}
        </aside>

        <main className="ce-shell">
          <div className="ce-tabs" role="tablist" aria-label="Разделы клиента">
            {(['deals', 'comments', 'history'] as Tab[]).map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={tab === item}
                onClick={() => setTab(item)}
                className={`ce-tab${tab === item ? ' is-active' : ''}`}
              >
                {item === 'deals' ? 'Сделки' : item === 'comments' ? 'Комментарии' : 'История'}
              </button>
            ))}
          </div>

          {tab === 'deals' && (
            <div className="ce-tab-body">
              {activeDeals.length ? (
                <div className="ce-deal-list">
                  {activeDeals.map((deal) => (
                    <Link key={deal.id} to={`/app/deals/${deal.id}`} className="ce-deal-row">
                      <div className="ce-deal-title">
                        {deal.title || deal.property?.address || 'Сделка'}
                      </div>
                      <div className="ce-deal-stage">
                        {STAGE_LABELS[deal.pipelineStage] || deal.pipelineStage}
                      </div>
                      <div className="ce-deal-amount">{money(deal.amount)}</div>
                      <div className="ce-deal-meta">{formatShortDate(deal.updatedAt)}</div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="ce-empty">
                  <div className="ce-empty-title">Активных сделок нет</div>
                  <div className="ce-empty-action">
                    <Button type="button" onClick={() => setCreateDealOpen(true)}>
                      + Создать первую сделку
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'comments' && (
            <div className="ce-tab-body">
              <div className="ce-comment-form">
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Добавить комментарий…"
                  className="ce-input"
                />
                <Button type="button" onClick={() => void addComment()}>Добавить</Button>
              </div>

              <div className="ce-comment-list">
                {comments.length ? (
                  comments.map((line, index) => (
                    <div key={`${line}-${index}`} className="ce-comment-row">
                      <div className="ce-comment-text">{line}</div>
                      <div className="ce-comment-meta">{formatDate(client.updatedAt)}</div>
                    </div>
                  ))
                ) : (
                  <div className="ce-empty">
                    <div className="ce-empty-title">Комментариев пока нет</div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'history' && (
            <div className="ce-tab-body">
              <div className="ce-history-list">
                <HistoryItem title="Клиент создан" date={client.createdAt} />
                {client.updatedAt !== client.createdAt ? (
                  <HistoryItem title="Карточка клиента изменена" date={client.updatedAt} />
                ) : null}
                {deals.map((deal) => (
                  <HistoryItem
                    key={deal.id}
                    title={`Создана сделка: ${deal.title || 'Сделка'}`}
                    date={deal.createdAt}
                  />
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {createDealOpen ? (
        <CreateDealModal
          defaultType="rent"
          defaultStage="new_lead"
          defaultClientId={client.id}
          onClose={() => setCreateDealOpen(false)}
          onCreated={(deal) => {
            setDeals((current) => [deal, ...current])
            setCreateDealOpen(false)
          }}
        />
      ) : null}
      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Удалить клиента?"
        description="Карточка клиента и связанная история будут удалены. Действие нельзя отменить."
        tone="danger"
        confirmLabel="Удалить"
        onConfirm={confirmDeleteClient}
        onCancel={() => setConfirmDeleteOpen(false)}
        loading={isSubmitting}
      />
    </div>
  )
}

function HistoryItem({ title, date }: { title: string; date: string }) {
  return (
    <div className="ce-history-row">
      <span className="ce-history-dot" aria-hidden="true" />
      <div style={{ minWidth: 0 }}>
        <div className="ce-history-title">{title}</div>
        <div className="ce-history-meta">{formatShortDate(date)}</div>
      </div>
    </div>
  )
}
