import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage, getApiErrorStatus } from '@/api/errors'
import { Button } from '@/components/ui/Button'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'
import type { Client, ClientFormData, ClientStatus } from '@/types/client'
import type { Deal } from '@/types/deal'
import { formatEmail, formatPhone, getTelegramId } from '@/utils/formatContact'

type Tab = 'deals' | 'comments' | 'history'

const STATUS_LABELS: Record<ClientStatus, string> = {
  Hot: 'Горячий',
  Warm: 'Тёплый',
  Cold: 'Холодный',
  Closed: 'Закрыт',
}

const STATUS_TONE: Record<ClientStatus, string> = {
  Hot: 'bg-rose-100 text-rose-700',
  Warm: 'bg-amber-100 text-amber-700',
  Cold: 'bg-slate-100 text-slate-600',
  Closed: 'bg-emerald-100 text-emerald-700',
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

function Icon({ children, className = 'h-4 w-4' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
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

function sourceFor(client: Client) {
  const text = client.notes?.toLowerCase() ?? ''
  if (text.includes('telegram')) return { label: 'Telegram', tone: 'border-sky-200 bg-sky-50 text-sky-700' }
  if (text.includes('циан')) return { label: 'ЦИАН', tone: 'border-sky-200 bg-sky-50 text-sky-700' }
  if (text.includes('авито')) return { label: 'Авито', tone: 'border-blue-200 bg-blue-50 text-blue-700' }
  if (text.includes('рекомен')) return { label: 'Рекомендация', tone: 'border-amber-200 bg-amber-50 text-amber-700' }
  if (text.includes('звон')) return { label: 'Входящий звонок', tone: 'border-violet-200 bg-violet-50 text-violet-700' }
  return { label: 'CRM', tone: 'border-slate-200 bg-slate-50 text-slate-600' }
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
  const [menuOpen, setMenuOpen] = useState(false)
  const [createDealOpen, setCreateDealOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [form, setForm] = useState<ClientFormData | null>(null)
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

  async function deleteClient() {
    if (!id) return
    if (!confirm('Вы уверены? Это действие нельзя отменить.')) return
    setIsSubmitting(true)
    try {
      await clientsApi.delete(id)
      navigate('/app/dashboard/clients', { state: { notice: 'Клиент удален' } })
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Не удалось удалить клиента'))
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

  if (isLoading) return <div className="p-8 text-sm font-semibold text-slate-500">Загрузка клиента...</div>

  if (notFound || loadingError || !client || !form) {
    return (
      <div className="p-8">
        <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6">
          <h1 className="text-lg font-bold text-slate-900">{notFound ? 'Клиент не найден' : 'Не удалось загрузить клиента'}</h1>
          {loadingError ? <p className="mt-2 text-sm text-rose-600">{loadingError}</p> : null}
          <Link to="/app/dashboard/clients" className="mt-5 inline-flex"><Button variant="secondary">К списку клиентов</Button></Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 md:px-7">
      <div className="mb-5 flex items-center justify-between">
        <Link to="/app/dashboard/clients" className="text-sm font-bold text-slate-500 hover:text-[#2D5BFF]">← Клиенты</Link>
        <div className="relative">
          <button type="button" onClick={() => setMenuOpen((value) => !value)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600" title="Меню">
            <Icon><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></Icon>
          </button>
          {menuOpen ? (
            <div className="absolute right-0 z-10 mt-2 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              <button type="button" onClick={() => void deleteClient()} className="w-full rounded-lg px-3 py-2 text-left text-sm font-bold text-rose-600 hover:bg-rose-50">
                Удалить клиента
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {serverError ? <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">{serverError}</div> : null}

      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <aside className="rounded-2xl border border-slate-100 bg-white p-5">
          {isEditing ? (
            <form onSubmit={saveClient} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-[#9CB2FF] to-[#4F6BFF] font-display text-xl font-extrabold text-white">
                  {initials(form.fullName)}
                </div>
                <div>
                  <div className="text-xs font-bold uppercase text-slate-400">Редактирование</div>
                  <div className="font-display text-xl font-extrabold text-slate-950">{client.fullName}</div>
                </div>
              </div>
              <Field label="Имя"><input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="field" /></Field>
              <Field label="Статус"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ClientStatus })} className="field bg-white"><option value="Hot">Горячий</option><option value="Warm">Тёплый</option><option value="Cold">Холодный</option><option value="Closed">Закрыт</option></select></Field>
              <Field label="Контактный телефон">
                <input value={tgId ? `Telegram ID: ${tgId}` : form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} readOnly={Boolean(tgId)} className={`field ${tgId ? 'bg-slate-50 text-slate-500' : ''}`} />
                {tgId ? <p className="mt-1 text-xs font-semibold text-slate-400">Telegram ID (автоматически)</p> : null}
              </Field>
              <Field label="Электронная почта"><input type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="example@email.com" className="field" /></Field>
              <Field label="Бюджет"><input type="number" value={form.budget ?? ''} onChange={(e) => setForm({ ...form, budget: e.target.value ? Number(e.target.value) : null })} className="field" /></Field>
              <Field label="Комментарий"><textarea value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={5} className="field min-h-28 py-2" /></Field>
              <div className="flex gap-2 pt-2">
                <Button type="submit" loading={isSubmitting} className="flex-1">Сохранить</Button>
                <Button type="button" variant="secondary" onClick={setViewMode}>Отмена</Button>
              </div>
            </form>
          ) : (
            <>
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-[#9CB2FF] to-[#4F6BFF] font-display text-xl font-extrabold text-white">{initials(client.fullName)}</div>
              <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-950">{client.fullName}</h1>
              <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${STATUS_TONE[client.status]}`}>{STATUS_LABELS[client.status]}</span>
              <div className="mt-5 space-y-3 text-sm">
                <Info label="Телефон">{canTelegram ? <a href={`tg://user?id=${tgId}`} className="inline-flex items-center gap-2 font-bold text-[#2D5BFF]"><Icon><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></Icon>Написать в Telegram</a> : phone || <span className="text-slate-400">—</span>}</Info>
                <Info label="Email">{email ? email : tgId ? <span className="badge-tg">Клиент из Telegram</span> : <span className="text-slate-400">—</span>}</Info>
                <Info label="Бюджет">{money(client.budget)}</Info>
                <Info label="Источник">{source ? <span className={`rounded-md border px-2.5 py-1 text-xs font-extrabold ${source.tone}`}>{source.label}</span> : null}</Info>
                <Info label="Дата добавления">{formatDate(client.createdAt)}</Info>
              </div>
              <div className="mt-6 grid gap-2">
                <Button type="button" onClick={() => setCreateDealOpen(true)}>Создать сделку</Button>
                {canCall ? <a href={`tel:${phone}`} className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700">Позвонить</a> : null}
                {canTelegram ? <a href={`tg://user?id=${tgId}`} className="inline-flex h-10 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 px-4 text-sm font-bold text-sky-700">Написать в TG</a> : null}
                <button type="button" onClick={setEditMode} className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">Редактировать</button>
              </div>
            </>
          )}
        </aside>

        <main className="rounded-2xl border border-slate-100 bg-white p-5">
          <div className="mb-5 flex gap-2 border-b border-slate-100 pb-3">
            {(['deals', 'comments', 'history'] as Tab[]).map((item) => (
              <button key={item} type="button" onClick={() => setTab(item)} className={`rounded-lg px-3 py-2 text-sm font-extrabold ${tab === item ? 'bg-[#2D5BFF] text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                {item === 'deals' ? 'Сделки' : item === 'comments' ? 'Комментарии' : 'История'}
              </button>
            ))}
          </div>

          {tab === 'deals' ? (
            activeDeals.length ? (
              <div className="space-y-2">
                {activeDeals.map((deal) => (
                  <Link key={deal.id} to={`/app/deals/${deal.id}`} className="grid gap-2 rounded-xl border border-slate-100 p-4 hover:bg-slate-50 md:grid-cols-[1fr_120px_140px_130px] md:items-center">
                    <div className="font-bold text-slate-950">{deal.title || deal.property?.address || 'Сделка'}</div>
                    <div className="text-sm font-bold text-[#2D5BFF]">{STAGE_LABELS[deal.pipelineStage] || deal.pipelineStage}</div>
                    <div className="text-sm font-extrabold text-slate-800">{money(deal.amount)}</div>
                    <div className="text-xs font-semibold text-slate-400">{formatShortDate(deal.updatedAt)}</div>
                  </Link>
                ))}
              </div>
            ) : <Empty title="Активных сделок нет" action="Создать первую сделку" onAction={() => setCreateDealOpen(true)} />
          ) : null}

          {tab === 'comments' ? (
            <div>
              <div className="flex gap-2">
                <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Добавить комментарий..." className="field" />
                <Button type="button" onClick={() => void addComment()}>Добавить</Button>
              </div>
              <div className="mt-4 space-y-2">
                {comments.length ? comments.map((line, index) => (
                  <div key={`${line}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700">
                    <div>{line}</div>
                    <div className="mt-1 text-xs text-slate-400">{formatDate(client.updatedAt)}</div>
                  </div>
                )) : <Empty title="Комментариев пока нет" />}
              </div>
            </div>
          ) : null}

          {tab === 'history' ? (
            <div className="space-y-3">
              <HistoryItem title="Клиент создан" date={client.createdAt} />
              {client.updatedAt !== client.createdAt ? <HistoryItem title="Карточка клиента изменена" date={client.updatedAt} /> : null}
              {deals.map((deal) => <HistoryItem key={deal.id} title={`Создана сделка: ${deal.title || 'Сделка'}`} date={deal.createdAt} />)}
            </div>
          ) : null}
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
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-extrabold text-slate-700">{label}</span>{children}</label>
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return <div><div className="text-xs font-bold uppercase text-slate-400">{label}</div><div className="mt-1 font-semibold text-slate-800">{children}</div></div>
}

function Empty({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-12 text-center"><div className="font-bold text-slate-800">{title}</div>{action ? <button type="button" onClick={onAction} className="mt-4 rounded-lg bg-[#2D5BFF] px-4 py-2 text-sm font-bold text-white">{action}</button> : null}</div>
}

function HistoryItem({ title, date }: { title: string; date: string }) {
  return <div className="flex gap-3 rounded-xl border border-slate-100 p-3"><span className="mt-1 h-2 w-2 rounded-full bg-[#2D5BFF]" /><div><div className="text-sm font-bold text-slate-900">{title}</div><div className="mt-1 text-xs font-semibold text-slate-400">{formatShortDate(date)}</div></div></div>
}
