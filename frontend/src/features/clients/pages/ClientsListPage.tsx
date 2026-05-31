import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { clientsApi } from '@/api/clients'
import { getApiErrorMessage } from '@/api/errors'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import ClientQuickView from '@/features/clients/components/ClientQuickView'
import { SkeletonCard } from '@/components/ui/Skeleton'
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

const STATUS_BADGE_CLASS: Record<ClientStatus, string> = {
  Hot: 'cl-badge cl-badge-hot',
  Warm: 'cl-badge cl-badge-warm',
  Cold: 'cl-badge cl-badge-cold',
  Closed: 'cl-badge cl-badge-closed',
}

const AVATAR_TONES = [
  'from-[#9CB2FF] to-[#4F6BFF]',
  'from-[#FFB1A8] to-[#FF6B6B]',
  'from-[#8BE0C1] to-[#3BC889]',
  'from-[#FDE68A] to-[#F59E0B]',
  'from-[#B8C8FF] to-[#6382FF]',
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

function fmtNum(value: number): string {
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(1).replace('.', ',') + ' млн'
  if (value >= 1_000) return Math.round(value / 1_000) + ' тыс'
  return String(value)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short' })
    .format(new Date(value))
    .replace('.', '')
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'К'
  )
}

function clientSubtitle(client: Client) {
  if (client.budget && client.budget > 0) return `до ${client.budget.toLocaleString('ru-RU')} ₽`
  if (client.notes) return client.notes.length > 50 ? client.notes.slice(0, 50) + '…' : client.notes
  return ''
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

  const statusCounts = useMemo(() => {
    const counts: Record<ClientStatus, number> = { Hot: 0, Warm: 0, Cold: 0, Closed: 0 }
    clients.forEach((client) => { counts[client.status] += 1 })
    return counts
  }, [clients])

  const hotCount = statusCounts.Hot
  const activeCount = statusCounts.Hot + statusCounts.Warm
  const budgetClients = clients.filter((c) => c.budget && c.budget > 0)
  const avgBudget = budgetClients.length > 0
    ? Math.round(budgetClients.reduce((s, c) => s + (c.budget ?? 0), 0) / budgetClients.length)
    : 0

  function handleSort(nextSortBy: ClientSortBy) {
    setPage(1)
    if (nextSortBy === sortBy) {
      setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortBy(nextSortBy)
    setSortOrder(nextSortBy === 'fullName' ? 'asc' : 'desc')
  }

  async function handleDelete(id: string) {
    if (!confirm('Удалить клиента?')) return
    setDeleteError('')
    setDeletingId(id)
    try {
      await clientsApi.delete(id)
      const nextClients = clients.filter((c) => c.id !== id)
      setClients(nextClients)
      setNotice('Клиент удалён')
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
      <div className="cl-page">

        {/* ── Page head ──────────────────────────────────────────────────── */}
        <div className="cl-page-head">
          <div className="cl-page-crumbs">CRM › Клиенты</div>
          <div className="cl-page-title-row">
            <h1 className="cl-page-h1">Клиенты</h1>
            <div className="dk-ctrl-row">
              <div className="dk-search">
                <svg className="dk-search-ico" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  className="dk-search-input"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Поиск клиентов..."
                />
              </div>
              <Link to="/app/dashboard/clients/new" className="dk-primary-btn">
                <Icon className="h-3.5 w-3.5"><path d="M12 5v14M5 12h14" /></Icon>
                Новый клиент
              </Link>
            </div>
          </div>
        </div>

        {/* ── KPI strip ──────────────────────────────────────────────────── */}
        <div className="dk-kpi-strip">
          <div className="dk-kpi-card">
            <div className="dk-kpi-label">Всего клиентов</div>
            <div className="dk-kpi-val">{total.toLocaleString('ru-RU')}</div>
            <div className="dk-kpi-delta neutral">
              {pageStart > 0 ? `показано ${pageEnd}` : 'загрузка…'}
            </div>
          </div>
          <div className="dk-kpi-card">
            <div className="dk-kpi-label">Горячих лидов</div>
            <div className="dk-kpi-val">{hotCount > 0 ? hotCount : '—'}</div>
            <div className="dk-kpi-delta neutral">
              {hotCount > 0 ? 'требуют внимания' : 'нет горячих'}
            </div>
          </div>
          <div className="dk-kpi-card">
            <div className="dk-kpi-label">Средний бюджет</div>
            <div className="dk-kpi-val">
              {avgBudget > 0
                ? <>{fmtNum(avgBudget)}<span className="dk-kpi-unit">₽</span></>
                : '—'}
            </div>
            <div className="dk-kpi-delta neutral">
              {budgetClients.length > 0 ? `${budgetClients.length} с бюджетом` : 'нет данных'}
            </div>
          </div>
          <div className="dk-kpi-card">
            <div className="dk-kpi-label">Активных лидов</div>
            <div className="dk-kpi-val">{activeCount > 0 ? activeCount : '—'}</div>
            <div className="dk-kpi-delta neutral">горячих + тёплых</div>
          </div>
        </div>

        {/* ── AI banner ──────────────────────────────────────────────────── */}
        <div className="dk-ai-banner">
          <span className="dk-ai-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
            </svg>
          </span>
          <span className="dk-ai-text">
            <strong>AI ·</strong>{' '}
            {hotCount > 0
              ? `${hotCount} горячих клиент${hotCount === 1 ? 'а' : 'ов'} — следующий шаг`
              : 'Клиенты без активной сделки нуждаются в касании'}
          </span>
          <div className="dk-ai-pills">
            {hotCount > 0 && (
              <button
                type="button"
                className="dk-ai-pill"
                onClick={() => { setStatus('Hot'); setPage(1) }}
              >
                Горячие →
              </button>
            )}
            <button
              type="button"
              className="dk-ai-pill"
              onClick={() => { setStatus(''); setSearchInput(''); setSearch(''); setPage(1) }}
            >
              Все клиенты
            </button>
          </div>
        </div>

        {/* ── Controls / filters ─────────────────────────────────────────── */}
        <div className="cl-controls">
          <div className="cl-status-tabs">
            <button
              type="button"
              className={`cl-status-tab${status === '' ? ' active' : ''}`}
              onClick={() => { setStatus(''); setPage(1) }}
            >
              Все <span className="cl-count">{total}</span>
            </button>
            {(['Hot', 'Warm', 'Cold', 'Closed'] as ClientStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                className={`cl-status-tab${status === s ? ' active' : ''}`}
                onClick={() => { setStatus(parseClientStatus(s)); setPage(1) }}
              >
                {STATUS_LABELS[s]} <span className="cl-count">{statusCounts[s]}</span>
              </button>
            ))}
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
            {(['fullName', 'createdAt', 'budget'] as ClientSortBy[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`cl-sort-btn${sortBy === key ? ' active' : ''}`}
                onClick={() => handleSort(key)}
              >
                {key === 'fullName' ? 'Имя' : key === 'createdAt' ? 'Дата' : 'Бюджет'}
                {sortBy === key ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : ''}
              </button>
            ))}
          </div>
        </div>

        {/* ── Inline banners ─────────────────────────────────────────────── */}
        {notice ? (
          <div className="cl-notice cl-notice-ok">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}>✕</button>
          </div>
        ) : null}
        {deleteError ? (
          <div className="cl-notice cl-notice-err">
            <span>{deleteError}</span>
          </div>
        ) : null}
        {error ? (
          <div className="cl-notice cl-notice-err">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setReloadKey((v) => v + 1)}
              style={{ textDecoration: 'underline', cursor: 'pointer', fontSize: 12 }}
            >
              Повторить
            </button>
          </div>
        ) : null}

        {/* ── Content ────────────────────────────────────────────────────── */}
        <main className="cl-main">
          {loading ? (
            <div className="cl-clients-grid" aria-busy="true">
              {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} lines={3} />)}
            </div>
          ) : clients.length === 0 ? (
            search || status ? (
              <div style={{ padding: '40px 0', textAlign: 'center', fontSize: 13, fontWeight: 600, color: 'var(--c-muted-2)' }}>
                Нет клиентов по фильтру.{' '}
                <button
                  type="button"
                  style={{ color: 'var(--c-accent)', textDecoration: 'underline', cursor: 'pointer' }}
                  onClick={() => { setStatus(''); setSearch(''); setSearchInput(''); setPage(1) }}
                >
                  Сбросить фильтр
                </button>
              </div>
            ) : (
              <EmptyState
                icon={EmptyIcons.clients}
                title="Нет клиентов"
                text="Добавьте первого клиента и начните работу"
                buttonText="+ Добавить клиента"
                onButtonClick={() => navigate('/app/dashboard/clients/new')}
              />
            )
          ) : (
            <div className="cl-clients-grid">
              {clients.map((client, index) => {
                const phone = formatPhone(client.phone)
                const email = formatEmail(client.email)
                const tgId = getTelegramId(client.phone, client.email)
                return (
                  <div
                    key={client.id}
                    className={`cl-card${client.status === 'Hot' ? ' cl-card-hot' : ''}`}
                    onClick={() => setQuickViewClient(client)}
                  >
                    {/* Head */}
                    <div className="cl-card-head">
                      <div className={`cl-avatar bg-gradient-to-br ${AVATAR_TONES[index % AVATAR_TONES.length]}`}>
                        {initials(client.fullName)}
                      </div>
                      <div className="cl-card-info">
                        <div className="cl-card-name">{client.fullName}</div>
                        <div className="cl-card-sub">{clientSubtitle(client)}</div>
                      </div>
                    </div>

                    {/* Contact */}
                    {(phone || tgId) ? (
                      <div className="cl-card-row">
                        <Icon className="h-3 w-3">
                          <path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.8 19.8 0 0 1 2 5.18 2 2 0 0 1 4 3h3a2 2 0 0 1 2 1.72c.09.67.27 1.32.51 1.95a2 2 0 0 1-.45 2.11L7.91 9.91a16 16 0 0 0 7.18 7.18l1.13-1.13a2 2 0 0 1 2.11-.45c.63.24 1.28.42 1.95.51A2 2 0 0 1 22 17z" />
                        </Icon>
                        <span>{phone || 'Telegram'}</span>
                      </div>
                    ) : null}
                    {email ? (
                      <div className="cl-card-row">
                        <Icon className="h-3 w-3">
                          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                          <polyline points="22,6 12,13 2,6" />
                        </Icon>
                        <span>{email}</span>
                      </div>
                    ) : null}

                    {/* Badges */}
                    <div className="cl-card-badges">
                      <span className={STATUS_BADGE_CLASS[client.status]}>
                        <span className="cl-dot" />
                        {STATUS_LABELS[client.status]}
                      </span>
                      {client.budget && client.budget > 0 ? (
                        <span className="cl-badge">
                          до {fmtNum(client.budget)} ₽
                        </span>
                      ) : null}
                    </div>

                    {/* Footer */}
                    <div className="cl-card-footer" onClick={(e) => e.stopPropagation()}>
                      <span className="cl-card-date">{formatDate(client.createdAt)}</span>
                      <div className="cl-card-actions">
                        <Link
                          to={`/app/clients/${client.id}?mode=edit`}
                          className="cl-card-btn"
                          title="Редактировать"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Icon className="h-3 w-3">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                          </Icon>
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDelete(client.id)}
                          disabled={deletingId === client.id}
                          className="cl-card-btn danger"
                          title="Удалить"
                        >
                          <Icon className="h-3 w-3">
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                          </Icon>
                        </button>
                        <button
                          type="button"
                          className="cl-card-btn accent"
                          title="Открыть"
                          onClick={() => setQuickViewClient(client)}
                        >
                          →
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </main>

        {/* ── Pagination ─────────────────────────────────────────────────── */}
        {total > LIMIT ? (
          <div className="cl-pagination">
            <div className="cl-pagination-info">
              Показано <b>{pageStart}–{pageEnd}</b> из <b>{total.toLocaleString('ru-RU')}</b>
            </div>
            <div className="cl-page-btns">
              <button
                type="button"
                className="cl-page-btn"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                ‹
              </button>
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`cl-page-btn${p === page ? ' active' : ''}`}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              ))}
              {totalPages > 5 ? (
                <span style={{ fontSize: 12, color: 'var(--c-muted-2)', padding: '0 4px' }}>…</span>
              ) : null}
              {totalPages > 5 ? (
                <button
                  type="button"
                  className={`cl-page-btn${page === totalPages ? ' active' : ''}`}
                  onClick={() => setPage(totalPages)}
                >
                  {totalPages}
                </button>
              ) : null}
              <button
                type="button"
                className="cl-page-btn"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                ›
              </button>
            </div>
          </div>
        ) : null}

      </div>

      {quickViewClient ? (
        <ClientQuickView
          client={quickViewClient}
          onClose={() => setQuickViewClient(null)}
        />
      ) : null}
    </>
  )
}
