import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { formatEmail } from '@/utils/formatContact'
import type { Deal, DealTask, DealShowing } from '@/types/deal'

// ── Constants ──────────────────────────────────────────────────────────────────

const STAGE_LABELS: Record<string, string> = {
  new_lead: 'Новый лид',
  call: 'Созвон',
  viewing: 'Показ',
  thinking: 'Думает',
  documents: 'Документы',
  contract: 'Договор',
  move_in: 'Заселён',
  inquiry: 'Запрос',
  offer: 'Предложение',
  closed: 'Закрыта',
  cancelled: 'Отменена',
  rejected: 'Отказ',
}

const DEAL_TYPE_LABELS: Record<string, string> = {
  rent: 'Аренда',
  purchase: 'Покупка',
  sale: 'Продажа',
  commercial: 'Коммерция',
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatMoney(value: number) {
  if (value >= 1_000_000) {
    return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value / 1_000_000)} млн ₽`
  }
  return `${new Intl.NumberFormat('ru-RU').format(value)} ₽`
}

function formatDateTime(dateStr: string) {
  const d = new Date(dateStr)
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) +
    ' · ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

function formatDate(dateStr: string | null) {
  if (!dateStr) return 'Без срока'
  return new Date(dateStr).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

function nextOpenTask(tasks: DealTask[]): DealTask | null {
  return (
    [...tasks]
      .filter((t) => t.status === 'open')
      .sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0
        if (!a.dueDate) return 1
        if (!b.dueDate) return -1
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
      })[0] ?? null
  )
}

function nextPlannedShowing(showings: DealShowing[]): DealShowing | null {
  return (
    [...showings]
      .filter((s) => s.result === 'planned')
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())[0] ?? null
  )
}

// ── Micro-components ──────────────────────────────────────────────────────────

function InfoCard({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border p-4" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}>
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[15px]" aria-hidden="true">{icon}</span>
        <span className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: 'var(--text-tertiary)' }}>{title}</span>
      </div>
      {children}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>{label}</span>
      <span className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>{value}</span>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl" style={{ background: 'var(--bg-secondary)' }} />
      ))}
    </div>
  )
}

const BACK_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
    <path d="m15 18-6-6 6-6" />
  </svg>
)

const EXTERNAL_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" />
    <line x1="10" y1="14" x2="21" y2="3" />
  </svg>
)

// ── Main component ────────────────────────────────────────────────────────────

export default function TgDealPage() {
  const { id } = useParams<{ id: string }>()
  const [loading, setLoading] = useState(true)
  const [deal, setDeal] = useState<Deal | null>(null)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    if (!id) return
    setLoading(true)
    setNotFound(false)
    dealsApi
      .getById(id)
      .then((res) => {
        setDeal(res.data)
        setLoading(false)
      })
      .catch((err: { response?: { status?: number } }) => {
        if (err?.response?.status === 404) setNotFound(true)
        setLoading(false)
      })
  }, [id])

  const backLink = (
    <Link
      to="/tg/dashboard"
      className="mb-6 inline-flex items-center gap-1.5 text-[13px] font-medium"
      style={{ color: 'var(--accent)' }}
    >
      {BACK_ICON}
      Назад
    </Link>
  )

  // ── Loading ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col px-4 pb-8 pt-8">
        {backLink}
        <Skeleton />
      </div>
    )
  }

  // ── Not found / error ───────────────────────────────────────────────────────

  if (!deal || notFound) {
    return (
      <div className="flex min-h-dvh flex-col px-4 pb-8 pt-8">
        {backLink}
        <div className="rounded-2xl border p-5" style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-default)' }}>
          <p className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>Сделка не найдена</p>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Возможно, она была удалена или у вас нет доступа к ней.
          </p>
        </div>
      </div>
    )
  }

  // ── Deal detail ─────────────────────────────────────────────────────────────

  const task = nextOpenTask(deal.tasks)
  const showing = nextPlannedShowing(deal.showings)
  const stageBadge = STAGE_LABELS[deal.pipelineStage] ?? deal.pipelineStage

  return (
    <div className="flex min-h-dvh flex-col px-4 pb-8 pt-8">
      {backLink}

      {/* Header */}
      <div className="mb-5 flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl" style={{ background: 'var(--accent-soft)' }} aria-hidden="true">
          🏘
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-[18px] font-extrabold leading-snug" style={{ color: 'var(--text-primary)' }}>
            {deal.client?.fullName ?? deal.title}
          </h1>
          <span
            className="mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {stageBadge}
          </span>
        </div>
      </div>

      <div className="space-y-3">

        {/* Client */}
        {deal.client && (
          <InfoCard icon="👤" title="Клиент">
            <Row label="Имя" value={deal.client.fullName} />
            {deal.client.phone && (
              <div className="flex items-baseline justify-between gap-2 py-0.5">
                <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>Телефон</span>
                <a
                  href={`tel:${deal.client.phone}`}
                  className="text-[13px] font-medium"
                  style={{ color: 'var(--accent)' }}
                >
                  {deal.client.phone}
                </a>
              </div>
            )}
            {/* TELEGRAM-SYNTHETIC-EMAIL-DISPLAY-1: skip synthetic Telegram/Avito
                emails (telegram-…@rieltcrm.local etc.). In Mini App context the
                Telegram source is already implicit, so we silently hide the row
                instead of showing a placeholder. Matches the formatEmail() →
                null pattern already used by DealQuickView/ClientQuickView. */}
            {(() => {
              const email = formatEmail(deal.client.email)
              return email ? <Row label="Email" value={email} /> : null
            })()}
          </InfoCard>
        )}

        {/* Deal info */}
        <InfoCard icon="💼" title="Сделка">
          {deal.amount > 0 && <Row label="Сумма" value={formatMoney(deal.amount)} />}
          <Row label="Тип" value={DEAL_TYPE_LABELS[deal.dealType] ?? deal.dealType} />
          {deal.property?.address && <Row label="Объект" value={deal.property.address} />}
          {deal.expectedCloseDate && <Row label="Дата закрытия" value={formatDate(deal.expectedCloseDate)} />}
        </InfoCard>

        {/* Next task */}
        {task ? (
          <InfoCard icon="📋" title="Ближайшая задача">
            <div className="text-[13px] font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
              {task.title}
            </div>
            <div className="mt-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {formatDate(task.dueDate)} · приоритет:{' '}
              {{ low: 'низкий', normal: 'обычный', medium: 'обычный', high: 'высокий' }[task.priority] ?? task.priority}
            </div>
          </InfoCard>
        ) : (
          <InfoCard icon="📋" title="Ближайшая задача">
            <div className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>Нет открытых задач ✅</div>
          </InfoCard>
        )}

        {/* Next showing */}
        {showing ? (
          <InfoCard icon="🏠" title="Следующий показ">
            <div className="text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
              {formatDateTime(showing.scheduledAt)}
            </div>
            {showing.notes && (
              <div className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {showing.notes}
              </div>
            )}
          </InfoCard>
        ) : null}

        {/* Open full card CTA */}
        <Link
          to={`/app/deals/${id}`}
          className="tg-primary-btn mt-2 w-full gap-2"
        >
          {EXTERNAL_ICON}
          Открыть полную карточку в Comisio
        </Link>

      </div>
    </div>
  )
}
