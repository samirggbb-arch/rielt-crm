import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { getApiErrorMessage } from '@/api/errors'
import { showToast } from '@/store/toastStore'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'
import type { Deal, DealStage, DealStatus, DealType } from '@/types/deal'
import DealQuickView from '@/features/deals/components/DealQuickView'
import { CreateDealModal } from '@/features/deals/components/CreateDealModal'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  InsightBanner,
  FilterTabs,
  ViewSwitch,
  ConfirmDialog,
  type FilterTabItem,
  type ViewSwitchOption,
} from '@/components/comisio'
import { formatCompactMoney, formatCurrencyRub } from '@/utils/money'
import { initials as makeInitials } from '@/utils/text'
import { DEAL_TYPE_LABELS, RENT_COLUMNS, SALES_COLUMNS, SHOWING_UPDATE_STATUS_LABELS, statusFromStage } from '@/features/deals/constants'

interface LocationState { notice?: string }

type ViewMode = 'kanban' | 'table' | 'showings'
type PipelineFilter = 'all' | DealType

const VIEW_MODE_OPTIONS: ViewSwitchOption<ViewMode>[] = [
  { id: 'kanban',   label: 'Канбан' },
  { id: 'table',    label: 'Таблица' },
  { id: 'showings', label: 'Показы' },
]

const STATUS_LABELS: Record<DealStatus, string> = {
  inquiry: 'Запрос',
  viewing: 'Показ',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
}


const LIST_STATUS_CLASS: Record<DealStatus, string> = {
  inquiry: 'dk-badge dk-badge-area',
  viewing: 'dk-badge dk-badge-prob',
  offer: 'dk-badge dk-badge-prob',
  closed: 'dk-badge dk-badge-green',
  cancelled: 'dk-badge dk-badge-area',
}

const STAGE_LABELS: Record<DealStage, string> = {
  inquiry: 'Запрос',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
  new_lead: 'Новый лид',
  call: 'Созвон',
  viewing: 'Показ',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  rejected: 'Отказ',
}

const STAGE_VARS: Partial<Record<DealStage, string>> = {
  new_lead: 'var(--c-muted)',
  call: 'var(--c-cyan)',
  inquiry: 'var(--c-muted)',
  viewing: 'var(--c-amber)',
  thinking: 'var(--c-violet)',
  documents: 'var(--c-accent)',
  contract: 'var(--c-accent)',
  offer: 'var(--c-accent)',
  move_in: 'var(--c-green)',
  closed: 'var(--c-green)',
  rejected: 'var(--c-rose)',
  cancelled: 'var(--c-rose)',
}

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

const formatAmount = formatCurrencyRub

function formatDate(dateStr: string | null) {
  if (!dateStr) return 'Дата не указана'
  return new Date(dateStr).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })
}

const fmtKpi = formatCompactMoney

function stuckDays(deal: Deal) {
  if (deal.pipelineStage === 'move_in' || deal.pipelineStage === 'rejected' || deal.status === 'closed' || deal.status === 'cancelled') return 0
  return Math.floor((Date.now() - new Date(deal.updatedAt).getTime()) / 86_400_000)
}

// Compact single-line preview for list rows — prefers structured rentDetails fields,
// falls back to normalized+truncated notes. Never mutates the deal object.
function previewNotes(deal: Deal): string {
  const rd = deal.rentDetails
  if (rd) {
    const parts: string[] = []
    if (rd.monthlyBudget) {
      const n = Number(rd.monthlyBudget)
      if (!Number.isNaN(n) && n > 0) parts.push(`до ${n.toLocaleString('ru-RU')} ₽`)
    }
    if (rd.residents) parts.push(rd.residents)
    if (rd.pets && !/^нет$/i.test(rd.pets.trim())) parts.push(rd.pets)
    if (rd.children && !/^нет$/i.test(rd.children.trim())) parts.push(rd.children)
    if (rd.moveInDate) parts.push(`с ${rd.moveInDate}`)
    if (rd.leaseTerm) parts.push(rd.leaseTerm)
    if (parts.length >= 2) return parts.join(' · ')
  }
  if (!deal.notes) return ''
  const cleaned = deal.notes.replace(/\s+/g, ' ').trim()
  return cleaned.length <= 120 ? cleaned : `${cleaned.slice(0, 117)}…`
}

const initials = (name: string) => makeInitials(name, '—')

function matchesSearch(deal: Deal, search: string) {
  const query = search.trim().toLowerCase()
  if (!query) return true
  return [
    deal.client?.fullName,
    deal.client?.phone,
    deal.client?.email,
    deal.property?.address,
    String(deal.amount),
    deal.notes,
    STATUS_LABELS[deal.status],
    STAGE_LABELS[deal.pipelineStage],
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(query))
}

function DealCard({
  deal,
  onOpen,
  onOpenQuickView,
  onDelete,
  onDragStart,
  deleting,
}: {
  deal: Deal
  onOpen: () => void
  onOpenQuickView?: () => void
  onDelete: () => void
  onDragStart: () => void
  deleting: boolean
}) {
  const clientName = deal.client?.fullName ?? 'Без клиента'
  const objectName = deal.property?.address ?? 'Объект не указан'
  const commission = deal.commissionAmount
  const openTask = deal.tasks?.find((task) => task.status === 'open')
  const idleDays = stuckDays(deal)
  const isStuck = idleDays >= 5
  const riskClass = isStuck
    ? 'dk-risk-rose'
    : deal.status === 'closed' || deal.pipelineStage === 'move_in'
      ? 'dk-risk-green'
      : (deal.probability ?? 0) >= 75
        ? 'dk-risk-amber'
        : 'dk-risk-cyan'

  return (
    <article
      draggable
      onDragStart={onDragStart}
      onClick={onOpenQuickView}
      className={`dk-deal-card ${riskClass}`}
    >
      <div className="dk-d-top">
        <span className="dk-d-stage">{STAGE_LABELS[deal.pipelineStage] || DEAL_TYPE_LABELS[deal.dealType]}</span>
        {idleDays > 0 && (
          <span className={`dk-d-days${isStuck ? ' stuck' : ''}`}>{idleDays} дн</span>
        )}
      </div>

      <div className="dk-d-title">{deal.title || objectName}</div>

      <div className="dk-d-client">
        <span className="dk-d-av">{initials(clientName)}</span>
        <span className="dk-d-client-name">{clientName}</span>
      </div>

      <div className="dk-d-money">
        <span className="dk-price">{formatAmount(deal.amount)}</span>
        {commission !== null
          ? <span className="dk-com">→ {formatAmount(commission)}</span>
          : deal.commissionPercent !== null
            ? <span className="dk-com">+{deal.commissionPercent}%</span>
            : null}
      </div>

      {(deal.probability !== null && deal.probability > 0) || deal.status === 'closed' || deal.expectedCloseDate ? (
        <div className="dk-d-meta">
          {deal.probability !== null && deal.probability > 0 ? (
            <span className="dk-badge dk-badge-prob">{deal.probability}%</span>
          ) : null}
          {deal.status === 'closed' || deal.pipelineStage === 'move_in' ? (
            <span className="dk-badge dk-badge-green">✓ Закрыта</span>
          ) : deal.expectedCloseDate ? (
            <span className="dk-badge dk-badge-area">{formatDate(deal.expectedCloseDate)}</span>
          ) : null}
        </div>
      ) : null}

      {openTask ? (
        <div className="next-step-inline" title={openTask.title}>
          <span className="next-step-arrow">→</span>
          <span className="next-step-text">{openTask.title}</span>
        </div>
      ) : null}

      {deal.dealType === 'rent' && deal.rentDetails?.moveInDate ? (
        <div className="dk-rent-info">
          Заезд: {formatDate(String(deal.rentDetails.moveInDate))}
        </div>
      ) : null}

      <div className="dk-d-actions">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen() }}
          className="dk-act-btn"
          title="Открыть полную карточку"
        >
          <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Icon>
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDelete() }}
          disabled={deleting}
          className="dk-act-btn danger"
          title="Удалить"
        >
          <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 15h10l1-15" /></Icon>
        </button>
      </div>
    </article>
  )
}

export default function DealsKanbanPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('kanban')
  const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>('rent')
  const [createOpen, setCreateOpen] = useState(false)
  const [createStage, setCreateStage] = useState<DealStage>('new_lead')
  const [createType, setCreateType] = useState<DealType>('rent')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [quickViewDeal, setQuickViewDeal] = useState<Deal | null>(null)
  const draggedId = useRef<string | null>(null)

  useEffect(() => {
    const state = location.state as LocationState | null
    if (state?.notice) {
      setNotice(state.notice)
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.pathname, location.state, navigate])

  useEffect(() => {
    void load()
  }, [])

  async function load(silent = false) {
    if (!silent) setLoading(true)
    setError('')
    try {
      const res = await dealsApi.getAll()
      setDeals(res.data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось загрузить сделки'))
      if (!silent) setDeals([])
    } finally {
      if (!silent) setLoading(false)
    }
  }

  function handleDelete(id: string) {
    setPendingDeleteId(id)
  }

  async function confirmDelete() {
    const id = pendingDeleteId
    if (!id) return
    setDeletingId(id)
    try {
      await dealsApi.delete(id)
      setDeals((prev) => prev.filter((deal) => deal.id !== id))
      setNotice('Сделка удалена')
      setPendingDeleteId(null)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Не удалось удалить сделку'), 'error')
    } finally {
      setDeletingId(null)
    }
  }

  function onDragStart(id: string) {
    draggedId.current = id
  }

  async function onDrop(stage: DealStage) {
    const id = draggedId.current
    draggedId.current = null
    if (!id) return
    const deal = deals.find((item) => item.id === id)
    if (!deal || deal.pipelineStage === stage) return

    const status = statusFromStage(stage)
    setDeals((prev) => prev.map((item) => (item.id === id ? { ...item, pipelineStage: stage, status } : item)))
    try {
      const res = await dealsApi.patchStage(id, stage)
      setDeals((prev) => prev.map((item) => (item.id === id ? res.data : item)))
    } catch {
      setDeals((prev) => prev.map((item) => (item.id === id ? deal : item)))
      showToast('Не удалось обновить этап', 'error')
    }
  }

  function openCreate(stage: DealStage = pipelineFilter === 'rent' ? 'new_lead' : 'inquiry') {
    const type = pipelineFilter === 'all' ? 'purchase' : pipelineFilter
    setCreateType(type)
    setCreateStage(type === 'rent' && SALES_COLUMNS.some((item) => item.stage === stage) ? 'new_lead' : stage)
    setCreateOpen(true)
  }

  function handleCreated(_deal: Deal) {
    setCreateOpen(false)
    setNotice('Сделка создана')
    void load(true)
  }

  async function exportCsv() {
    setExporting(true)
    try {
      const res = await dealsApi.exportCsv()
      const url = URL.createObjectURL(res.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `deals-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Не удалось выгрузить CSV'), 'error')
    } finally {
      setExporting(false)
    }
  }

  const filteredDeals = useMemo(
    () => deals.filter((deal) => (pipelineFilter === 'all' || deal.dealType === pipelineFilter) && matchesSearch(deal, search)),
    [deals, pipelineFilter, search],
  )

  const totalAmount = filteredDeals.reduce((sum, deal) => sum + deal.amount, 0)
  const totalCommission = filteredDeals.reduce((s, d) => s + (d.commissionAmount ?? 0), 0)
  const closedCount = filteredDeals.filter(d => d.status === 'closed' || d.pipelineStage === 'move_in').length
  const winRate = filteredDeals.length > 0 ? Math.round((closedCount / filteredDeals.length) * 100) : 0
  const stuckCount = filteredDeals.filter(d => stuckDays(d) >= 5).length
  const columns = pipelineFilter === 'rent' ? RENT_COLUMNS : SALES_COLUMNS
  const byStage = (stage: DealStage) => filteredDeals.filter((deal) => pipelineFilter === 'rent' ? (deal.pipelineStage || deal.status) === stage : deal.status === statusFromStage(stage))
  const typeCounts = {
    all: deals.length,
    purchase: deals.filter((deal) => deal.dealType === 'purchase').length,
    sale: deals.filter((deal) => deal.dealType === 'sale').length,
    rent: deals.filter((deal) => deal.dealType === 'rent').length,
    commercial: deals.filter((deal) => deal.dealType === 'commercial').length,
  }

  const pipelineTabItems: FilterTabItem<PipelineFilter>[] = [
    { id: 'rent',       label: 'Аренда',    count: typeCounts.rent },
    { id: 'purchase',   label: 'Покупка',   count: typeCounts.purchase },
    { id: 'sale',       label: 'Продажа',   count: typeCounts.sale },
    { id: 'commercial', label: 'Коммерция', count: typeCounts.commercial },
    { id: 'all',        label: 'Все',       count: typeCounts.all },
  ]

  // DEALS-SHOWINGS-FLOW-AUDIT-1 — use the SHARED showing-status labels (superset incl.
  // completed/cancelled) so the kanban "Показы" tab matches ShowingQuickView for the same
  // showing. The old local map diverged in wording and lacked completed/cancelled (those
  // rendered the raw key).
  const SHOWING_RESULT_LABELS = SHOWING_UPDATE_STATUS_LABELS as Record<string, string>

  const SHOWING_RESULT_STYLES: Record<string, string> = {
    planned: 'bg-slate-100 text-slate-600',
    liked: 'bg-emerald-100 text-emerald-700',
    not_liked: 'bg-rose-100 text-rose-600',
    thinking: 'bg-violet-100 text-violet-700',
    offer: 'bg-[var(--c-accent-soft)] text-[var(--c-accent)]',
    completed: 'bg-emerald-100 text-emerald-700',
    cancelled: 'bg-slate-100 text-slate-600',
  }

  const allShowings = useMemo(() => {
    const result: Array<{
      id: string
      dealId: string
      dealTitle: string
      clientName: string
      address: string
      scheduledAt: string
      result: string
      notes: string | null
    }> = []
    for (const deal of deals) {
      if (pipelineFilter !== 'all' && deal.dealType !== pipelineFilter) continue
      for (const s of deal.showings) {
        result.push({
          id: s.id,
          dealId: deal.id,
          dealTitle: deal.title || deal.property?.address || 'Без объекта',
          clientName: deal.client?.fullName || 'Без клиента',
          address: deal.property?.address || '—',
          scheduledAt: s.scheduledAt,
          result: s.result,
          notes: s.notes,
        })
      }
    }
    return result.sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime())
  }, [deals, pipelineFilter])

  return (
    <div className="dk-page">
      {/* ── Page head ── */}
      <PageHead
        crumbs="CRM › Сделки"
        title="Сделки"
        actions={
          <GlassControlCluster>
            <div className="dk-search">
              <svg className="dk-search-ico" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
              </svg>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Поиск..."
                className="dk-search-input"
              />
            </div>
            <button
              type="button"
              onClick={() => void exportCsv()}
              disabled={exporting}
              className="dk-icon-btn"
              title="Экспорт CSV"
            >
              <Icon className="h-4 w-4"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Icon>
            </button>
            <button
              type="button"
              onClick={() => openCreate()}
              className="dk-primary-btn"
            >
              <Icon className="h-4 w-4"><path d="M12 5v14M5 12h14" /></Icon>
              Новая сделка
            </button>
          </GlassControlCluster>
        }
      />

      {/* ── KPI strip ── */}
      <KpiStrip>
        <KpiCube
          label="Объём воронки"
          value={fmtKpi(totalAmount)}
          unit="₽"
          delta={`${filteredDeals.length} сделок`}
        />
        <KpiCube
          label="Активных сделок"
          value={filteredDeals.length}
          delta={`${allShowings.length} показов`}
        />
        <KpiCube
          label="Комиссия · прогноз"
          value={totalCommission > 0 ? fmtKpi(totalCommission) : '—'}
          unit={totalCommission > 0 ? '₽' : undefined}
          delta="на активных"
        />
        <KpiCube
          label="Конверсия в win"
          value={winRate}
          unit="%"
          delta={`${closedCount} закрытых`}
        />
      </KpiStrip>

      {/* ── AI banner ── */}
      <InsightBanner
        actions={
          stuckCount > 0 ? (
            <button type="button" className="dk-ai-pill" onClick={() => setSearch('')}>
              Показать зависшие
            </button>
          ) : null
        }
      >
        {stuckCount > 0
          ? `${stuckCount} сделок${stuckCount === 1 ? 'а' : ''} без движения >5 дней`
          : 'Воронка в темпе — зависших сделок нет'}
      </InsightBanner>

      {/* ── Controls ── */}
      <div className="dk-controls">
        <FilterTabs<PipelineFilter>
          variant="type"
          value={pipelineFilter}
          onChange={setPipelineFilter}
          items={pipelineTabItems}
        />
        <div className="dk-filter-bar">
          <button type="button" className="dk-filter-btn">
            <Icon className="h-3.5 w-3.5"><path d="M3 4h18l-7 9v7l-4-2v-5Z" /></Icon>
            Агент <span className="dk-fv">Все</span>
          </button>
          <button type="button" className="dk-filter-btn">
            <Icon className="h-3.5 w-3.5"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18" /></Icon>
            Период <span className="dk-fv">Все</span>
          </button>
          <button type="button" className="dk-filter-btn">
            <Icon className="h-3.5 w-3.5"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></Icon>
            Клиент
          </button>
          <ViewSwitch<ViewMode>
            value={viewMode}
            onChange={setViewMode}
            options={VIEW_MODE_OPTIONS}
          />
        </div>
      </div>

      <main className="dk-main">
        {notice && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
            <span>{notice}</span>
            <button type="button" className="hover:underline" onClick={() => setNotice('')}>Скрыть</button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
            {error}
            <button type="button" className="ml-3 underline" onClick={() => void load()}>
              Повторить
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border py-20 text-center text-sm font-semibold" style={{ borderColor: 'var(--c-line)', color: 'var(--c-muted)' }}>
            Загрузка сделок...
          </div>
        ) : filteredDeals.length === 0 ? (
          search ? (
            <div className="rounded-xl border border-dashed py-10 text-center text-sm font-semibold" style={{ borderColor: 'var(--c-line-strong)', color: 'var(--c-muted)' }}>
              По текущему поиску ничего не найдено.
            </div>
          ) : (
            <EmptyState
              icon={EmptyIcons.deals}
              title="Сделок пока нет"
              text="Создайте первую сделку из клиента или добавьте её вручную. Сделки помогут видеть этап, бюджет, задачи и показы по каждому клиенту."
              buttonText="+ Создать сделку"
              onButtonClick={() => openCreate()}
              secondaryText="Добавить клиента"
              secondaryHref="/app/dashboard/clients/new"
            />
          )
        ) : viewMode === 'showings' ? (
          allShowings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-14 text-center text-sm font-semibold text-slate-400">
              Показов пока нет — они появятся при добавлении сделок с объектами
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50">
                    <tr>
                      {['Дата', 'Объект / Сделка', 'Клиент', 'Статус', 'Заметки'].map((head) => (
                        <th key={head} className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allShowings.map((showing) => (
                      <tr key={showing.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">
                          {new Date(showing.scheduledAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}
                          {' '}
                          <span className="text-slate-400">
                            {new Date(showing.scheduledAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-extrabold text-slate-950">{showing.address}</div>
                          <div className="mt-0.5 text-xs font-medium text-slate-400">{showing.dealTitle}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-600">{showing.clientName}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${SHOWING_RESULT_STYLES[showing.result] ?? 'bg-slate-100 text-slate-600'}`}>
                            {SHOWING_RESULT_LABELS[showing.result] ?? showing.result}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-500">{showing.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : viewMode === 'kanban' ? (
          <>
            {pipelineFilter === 'rent' && (
              <p className="dk-kanban-hint" role="note">
                Проведите вбок, чтобы увидеть все этапы.
              </p>
            )}
          <div className={pipelineFilter === 'rent' ? 'dk-kanban-rent' : 'dk-kanban-sales'}>
            {columns.map((column) => {
              const cards = byStage(column.stage)
              const colAmount = cards.reduce((sum, deal) => sum + deal.amount, 0)
              return (
                <section
                  key={column.stage}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => void onDrop(column.stage)}
                  className="dk-col"
                >
                  <div className="dk-col-head">
                    <div className="dk-col-title-row">
                      <div className="dk-col-title-inner">
                        <span
                          className="dk-col-dot"
                          style={{ background: STAGE_VARS[column.stage] ?? 'var(--c-muted)' }}
                        />
                        <h2 className="dk-col-title">{column.title}</h2>
                      </div>
                      <span className="dk-col-count">{cards.length}</span>
                    </div>
                    <div className="dk-col-amount">{formatAmount(colAmount)}</div>
                  </div>

                  <div className="dk-col-body">
                    {cards.map((deal) => (
                      <DealCard
                        key={deal.id}
                        deal={deal}
                        deleting={deletingId === deal.id}
                        onOpen={() => navigate(`/app/deals/${deal.id}`)}
                        onOpenQuickView={() => setQuickViewDeal(deal)}
                        onDelete={() => handleDelete(deal.id)}
                        onDragStart={() => onDragStart(deal.id)}
                      />
                    ))}

                    <button
                      type="button"
                      onClick={() => openCreate(column.stage)}
                      className="dk-add-btn"
                    >
                      <Icon><path d="M12 5v14M5 12h14" /></Icon>
                      Добавить
                    </button>
                  </div>
                </section>
              )
            })}
          </div>
          </>
        ) : (
          <div className="dk-list-wrap">
            <div className="dk-list-header">
              <div>Сделка</div>
              <div>Клиент</div>
              <div>Статус</div>
              <div>Сумма</div>
              <div />
            </div>
            {filteredDeals.map((deal) => (
              <div
                key={deal.id}
                className="dk-list-row"
                onClick={() => setQuickViewDeal(deal)}
              >
                <div className="dk-list-cell">
                  <div className="dk-list-title">{deal.title || deal.property?.address || 'Объект не указан'}</div>
                  <div className="dk-list-sub">{previewNotes(deal) || formatDate(deal.expectedCloseDate)}</div>
                </div>
                <div className="dk-list-cell dk-list-client">{deal.client?.fullName ?? 'Без клиента'}</div>
                <div className="dk-list-cell">
                  <span className={LIST_STATUS_CLASS[deal.status]}>
                    {STATUS_LABELS[deal.status]}
                  </span>
                </div>
                <div className="dk-list-cell dk-list-money">{formatAmount(deal.amount)}</div>
                <div className="dk-list-cell">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setQuickViewDeal(deal) }}
                    className="dk-list-open"
                    title="Открыть"
                  >
                    →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {createOpen && (
        <CreateDealModal
          defaultStage={createStage}
          defaultType={createType}
          onClose={() => setCreateOpen(false)}
          onCreated={handleCreated}
        />
      )}

      {quickViewDeal && (
        <DealQuickView
          deal={quickViewDeal}
          onClose={() => setQuickViewDeal(null)}
        />
      )}
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Удалить сделку?"
        description="Сделка и связанная история действий будут удалены. Действие нельзя отменить."
        tone="danger"
        confirmLabel="Удалить"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
        loading={deletingId !== null && deletingId === pendingDeleteId}
      />
    </div>
  )
}
