import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import ClientQuickView from '@/features/clients/components/ClientQuickView'
import type { Client, ClientSortBy, ClientStatus, ClientsListParams, SortOrder } from '@/types/client'
import { formatEmail, formatPhone, getTelegramId } from '@/utils/formatContact'

interface ClientsLocationState {
  notice?: string
}

type StatusFilter = ClientStatus | ''

const LIMIT = 20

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

const STATUS_DOT: Record<ClientStatus, string> = {
  Hot: 'bg-rose-500',
  Warm: 'bg-amber-600',
  Cold: 'bg-slate-500',
  Closed: 'bg-emerald-600',
}

const AVATAR_TONES = [
  'from-[#9CB2FF] to-[#4F6BFF]',
  'from-[#FFB1A8] to-[#FF6B6B]',
  'from-[#8BE0C1] to-[#3BC889]',
  'from-[#FDE68A] to-[#F59E0B]',
  'from-[#B8C8FF] to-[#6382FF]',
]

const SOURCE_TONES = [
  'border-sky-200 bg-sky-50 text-sky-700',
  'border-amber-200 bg-amber-50 text-amber-700',
  'border-emerald-200 bg-emerald-50 text-emerald-700',
  'border-violet-200 bg-violet-50 text-violet-700',
  'border-slate-200 bg-slate-50 text-slate-600',
]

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

function parseClientStatus(value: string): StatusFilter {
  if (value === 'Hot' || value === 'Warm' || value === 'Cold' || value === 'Closed') return value
  return ''
}

function formatBudget(value?: number) {
  if (value === undefined) return '—'
  if (value >= 1_000_000) return `${Math.round(value / 1_000_000).toLocaleString('ru-RU')} млн ₽`
  return `${Math.round(value).toLocaleString('ru-RU')} ₽`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' }).format(new Date(value)).replace('.', '')
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'К'
}

function sourceFor(client: Client, index: number) {
  const text = client.notes?.toLowerCase() ?? ''
  if (text.includes('циан')) return { label: '🏠 ЦИАН', tone: SOURCE_TONES[0] }
  if (text.includes('рекомен')) return { label: '🤝 Рекомендация', tone: SOURCE_TONES[1] }
  if (text.includes('сайт')) return { label: '🌐 Сайт агентства', tone: SOURCE_TONES[2] }
  if (text.includes('звон')) return { label: '📞 Входящий звонок', tone: SOURCE_TONES[3] }
  if (text.includes('авито')) return { label: '📋 Авито', tone: SOURCE_TONES[0] }

  const fallback = [
    { label: '🏠 ЦИАН', tone: SOURCE_TONES[0] },
    { label: '🤝 Рекомендация', tone: SOURCE_TONES[1] },
    { label: '🌐 Сайт агентства', tone: SOURCE_TONES[2] },
    { label: '📞 Входящий звонок', tone: SOURCE_TONES[3] },
    { label: '📋 Авито', tone: SOURCE_TONES[0] },
    { label: '—', tone: SOURCE_TONES[4] },
  ]
  return fallback[index % fallback.length]
}

function clientSubtitle(client: Client) {
  if (client.budget) return `до ${client.budget.toLocaleString('ru-RU')} ₽`
  if (client.notes) return client.notes.length > 40 ? client.notes.slice(0, 40) + '…' : client.notes
  return ''
}

function PageButton({
  children,
  active,
  disabled,
  onClick,
}: {
  children: ReactNode
  active?: boolean
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`grid h-9 min-w-9 place-items-center rounded-lg border px-3 text-sm font-extrabold transition ${
        active
          ? 'border-[#2D5BFF] bg-[#2D5BFF] text-white shadow-[0_8px_18px_-10px_rgba(45,91,255,0.9)]'
          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 disabled:text-slate-300'
      }`}
    >
      {children}
    </button>
  )
}

export default function ClientsListPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [clients, setClients] = useState<Client[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [status, setStatus] = useState<StatusFilter>('')
  const [sortBy, setSortBy] = useState<ClientSortBy>('createdAt')
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [reloadKey, setReloadKey] = useState(0)
  const [quickViewClient, setQuickViewClient] = useState<Client | null>(null)

  useEffect(() => {
    const state = location.state as ClientsLocationState | null
    if (!state?.notice) return

    setNotice(state.notice)
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)

    return () => window.clearTimeout(timeout)
  }, [searchInput])

  useEffect(() => {
    async function load() {
      setLoading(true)
      setError('')
      const params: ClientsListParams = { page, limit: LIMIT, search, status, sortBy, sortOrder }
      try {
        const res = await clientsApi.getAll(params)
        setClients(res.data.data)
        setTotal(res.data.pagination.total)
        setSelectedIds(new Set())
      } catch (loadError) {
        setClients([])
        setTotal(0)
        setError(getApiErrorMessage(loadError, 'Не удалось загрузить клиентов'))
      } finally {
        setLoading(false)
      }
    }

    void load()
  }, [page, search, status, sortBy, sortOrder, reloadKey])

  const totalPages = Math.max(1, Math.ceil(total / LIMIT))
  const pageStart = total === 0 ? 0 : (page - 1) * LIMIT + 1
  const pageEnd = Math.min(page * LIMIT, total)
  const activeDealsCount = clients.filter((client) => client.status === 'Hot' || client.status === 'Warm').length

  const statusCounts = useMemo(() => {
    const counts: Record<ClientStatus, number> = { Hot: 0, Warm: 0, Cold: 0, Closed: 0 }
    clients.forEach((client) => {
      counts[client.status] += 1
    })
    return counts
  }, [clients])

  function handleSort(nextSortBy: ClientSortBy) {
    setPage(1)
    if (nextSortBy === sortBy) {
      setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortBy(nextSortBy)
    setSortOrder(nextSortBy === 'fullName' ? 'asc' : 'desc')
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelectedIds((current) => {
      if (current.size === clients.length) return new Set()
      return new Set(clients.map((client) => client.id))
    })
  }

  async function handleDelete(id: string) {
    if (!confirm('Удалить клиента?')) return

    setDeleteError('')
    setDeletingId(id)
    try {
      await clientsApi.delete(id)
      const nextClients = clients.filter((client) => client.id !== id)
      setClients(nextClients)
      setNotice('Клиент удален')
      setTotal((prev) => Math.max(0, prev - 1))
      if (nextClients.length === 0 && page > 1) setPage(page - 1)
    } catch (deleteRequestError) {
      setDeleteError(getApiErrorMessage(deleteRequestError, 'Не удалось удалить клиента'))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <>
    <div className="px-4 py-7 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] font-extrabold tracking-normal text-[#0B1020] sm:text-[30px]">
            Клиенты
          </h1>
          <p className="mt-2 text-sm font-semibold text-slate-500">
            {total.toLocaleString('ru-RU')} клиентов{activeDealsCount > 0 ? ` · ${activeDealsCount} горячих / тёплых` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-extrabold text-slate-900 transition hover:bg-slate-50 sm:h-11 sm:px-4"
          >
            <Icon><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
            <span className="hidden xs:inline">Импорт CSV</span>
          </button>
          <button
            type="button"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-extrabold text-slate-900 transition hover:bg-slate-50 sm:h-11 sm:px-4"
          >
            <Icon><path d="M12 21V9" /><path d="m7 14 5-5 5 5" /><path d="M5 3h14" /></Icon>
            <span className="hidden xs:inline">Экспорт</span>
          </button>
          <Link
            to="/app/dashboard/clients/new"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2D5BFF] px-4 text-sm font-extrabold text-white shadow-[0_10px_22px_-10px_rgba(45,91,255,0.9)] transition hover:bg-[#234CE5] sm:h-11 sm:px-5"
          >
            <Icon><path d="M12 5v14M5 12h14" /></Icon>
            <span>Добавить клиента</span>
          </Link>
        </div>
      </div>

      {notice ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
          <span>{notice}</span>
          <button type="button" className="hover:underline" onClick={() => setNotice('')}>
            Скрыть
          </button>
        </div>
      ) : null}

      {deleteError ? (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">
          {deleteError}
        </div>
      ) : null}

      <section className="mb-4 rounded-[14px] border border-slate-100 bg-white p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-lg border border-slate-200 bg-[#F4F6FB] px-4 text-sm focus-within:border-[#2D5BFF] focus-within:ring-2 focus-within:ring-[#E6ECFF]">
            <Icon className="h-4 w-4 shrink-0 text-slate-400"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></Icon>
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Поиск по имени или email..."
              className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusChip active={status === ''} label="Все" count={total || clients.length} onClick={() => { setStatus(''); setPage(1) }} />
            {(['Hot', 'Warm', 'Cold', 'Closed'] as ClientStatus[]).map((item) => (
              <StatusChip
                key={item}
                active={status === item}
                label={STATUS_LABELS[item]}
                count={statusCounts[item]}
                onClick={() => {
                  setStatus(parseClientStatus(item))
                  setPage(1)
                }}
              />
            ))}
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-extrabold text-slate-900 transition hover:bg-slate-50"
            >
              <Icon><path d="M4 6h16" /><path d="M8 12h8" /><path d="M11 18h2" /></Icon>
              Фильтры
            </button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-600">
          <div>{error}</div>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="mt-2 hover:underline"
          >
            Попробовать снова
          </button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-[14px] border border-slate-100 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80">
              <tr>
                <th className="w-12 px-4 py-3 text-left">
                  <button
                    type="button"
                    onClick={toggleAll}
                    className={`grid h-5 w-5 place-items-center rounded-md border transition ${
                      selectedIds.size === clients.length && clients.length > 0
                        ? 'border-[#2D5BFF] bg-[#2D5BFF] text-white'
                        : 'border-slate-200 bg-white text-transparent'
                    }`}
                    aria-label="Выбрать всех"
                  >
                    <Icon className="h-3.5 w-3.5"><path d="M20 6 9 17l-5-5" /></Icon>
                  </button>
                </th>
                <Th onClick={() => handleSort('fullName')} active={sortBy === 'fullName'} ascending={sortOrder === 'asc'}>Имя</Th>
                <Th>Телефон</Th>
                <Th>Email</Th>
                <Th onClick={() => handleSort('budget')} active={sortBy === 'budget'} ascending={sortOrder === 'asc'}>Бюджет</Th>
                <Th>Источник</Th>
                <Th onClick={() => handleSort('status')} active={sortBy === 'status'} ascending={sortOrder === 'asc'}>Статус</Th>
                <Th onClick={() => handleSort('createdAt')} active={sortBy === 'createdAt'} ascending={sortOrder === 'asc'}>Создан</Th>
                <Th>Действия</Th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-16 text-center text-sm font-bold text-slate-400">
                    Загружаем клиентов...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8">
                    {search || status ? (
                      <div className="text-center text-sm font-semibold text-slate-400">
                        Измените фильтр или очистите поиск.
                      </div>
                    ) : (
                      <EmptyState
                        icon={EmptyIcons.clients}
                        title="Нет клиентов"
                        text="Добавьте первого клиента и начните работу"
                        buttonText="+ Добавить клиента"
                        onButtonClick={() => navigate('/app/dashboard/clients/new')}
                      />
                    )}
                  </td>
                </tr>
              ) : clients.map((client, index) => {
                const selected = selectedIds.has(client.id)
                const source = sourceFor(client, index)
                return (
                  <tr key={client.id} className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/60">
                    <td className="px-4 py-4">
                      <button
                        type="button"
                        onClick={() => toggleSelected(client.id)}
                        className={`grid h-5 w-5 place-items-center rounded-md border transition ${
                          selected ? 'border-[#2D5BFF] bg-[#2D5BFF] text-white' : 'border-slate-200 bg-white text-transparent'
                        }`}
                        aria-label="Выбрать клиента"
                      >
                        <Icon className="h-3.5 w-3.5"><path d="M20 6 9 17l-5-5" /></Icon>
                      </button>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setQuickViewClient(client)}
                          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br ${AVATAR_TONES[index % AVATAR_TONES.length]} font-display text-sm font-extrabold text-white`}
                        >
                          {initials(client.fullName)}
                        </button>
                        <div>
                          <button
                            type="button"
                            onClick={() => setQuickViewClient(client)}
                            className="font-display text-[15px] font-extrabold text-slate-900 hover:text-[#2D5BFF] text-left"
                          >
                            {client.fullName}
                          </button>
                          <div className="mt-0.5 text-xs font-semibold text-slate-400">
                            {clientSubtitle(client)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 font-mono text-[13px] font-bold text-slate-700">
                      {formatPhone(client.phone) ? (
                        <span>{formatPhone(client.phone)}</span>
                      ) : getTelegramId(client.phone, client.email) ? (
                        <a href={`tg://user?id=${getTelegramId(client.phone, client.email)}`} className="tg-link inline-flex items-center gap-1.5 font-bold text-[#2D5BFF]">
                          <Icon className="h-3.5 w-3.5"><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></Icon>
                          Написать в TG
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4 font-semibold text-slate-700">
                      {formatEmail(client.email) ? (
                        <span>{formatEmail(client.email)}</span>
                      ) : getTelegramId(client.phone, client.email) ? (
                        <span className="badge-tg">через Telegram</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4 font-extrabold text-slate-800">{formatBudget(client.budget)}</td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-extrabold ${source.tone}`}>
                        {source.label}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold ${STATUS_TONE[client.status]}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[client.status]}`} />
                        {STATUS_LABELS[client.status]}
                      </span>
                    </td>
                    <td className="px-4 py-4 font-semibold text-slate-400">{formatDate(client.createdAt)}</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/app/clients/${client.id}?mode=edit`}
                          className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-700 transition hover:border-[#2D5BFF] hover:text-[#2D5BFF]"
                          title="Редактировать"
                        >
                          <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDelete(client.id)}
                          disabled={deletingId === client.id}
                          className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-rose-500 transition hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50"
                          title="Удалить"
                        >
                          <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></Icon>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <div className="text-sm font-semibold text-slate-500">
            Показано <span className="font-extrabold text-slate-900">{pageStart}-{pageEnd}</span> из{' '}
            <span className="font-extrabold text-slate-900">{total.toLocaleString('ru-RU')}</span>
          </div>
          <div className="flex items-center gap-2">
            <PageButton disabled={page === 1} onClick={() => setPage(page - 1)}>‹</PageButton>
            <PageButton active={page === 1} onClick={() => setPage(1)}>1</PageButton>
            {totalPages >= 2 ? <PageButton active={page === 2} onClick={() => setPage(2)}>2</PageButton> : null}
            {totalPages >= 3 ? <PageButton active={page === 3} onClick={() => setPage(3)}>3</PageButton> : null}
            {totalPages > 4 ? <span className="px-2 text-sm font-bold text-slate-400">...</span> : null}
            {totalPages > 3 ? <PageButton active={page === totalPages} onClick={() => setPage(totalPages)}>{totalPages}</PageButton> : null}
            <PageButton disabled={page >= totalPages} onClick={() => setPage(page + 1)}>›</PageButton>
          </div>
        </div>
      </section>
    </div>

    {quickViewClient && (
      <ClientQuickView
        client={quickViewClient}
        onClose={() => setQuickViewClient(null)}
      />
    )}
    </>
  )
}

function StatusChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean
  label: string
  count: number
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-extrabold transition ${
        active ? 'bg-[#2D5BFF] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
      }`}
    >
      {label}
      <span className={`rounded-full px-1.5 text-xs ${active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'}`}>
        {count}
      </span>
    </button>
  )
}

function Th({
  children,
  active,
  ascending,
  onClick,
}: {
  children: ReactNode
  active?: boolean
  ascending?: boolean
  onClick?: () => void
}) {
  const content = (
    <span className={`inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-[0.06em] ${active ? 'text-[#2D5BFF]' : 'text-slate-500'}`}>
      {children}
      {onClick ? <span className="text-[11px]">{active && ascending ? '▲' : '▼'}</span> : null}
    </span>
  )

  return (
    <th className="px-4 py-3 text-left">
      {onClick ? (
        <button type="button" onClick={onClick} className="hover:text-[#2D5BFF]">
          {content}
        </button>
      ) : content}
    </th>
  )
}
