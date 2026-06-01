import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Deal } from '@/types/deal'
import { formatLocalDate } from '@/utils/date'
import { formatMoney } from '@/utils/money'
import { formatEmail, formatPhone, getTelegramId } from '@/utils/formatContact'
import ScheduleShowingModal from '@/features/deals/components/ScheduleShowingModal'
import CreateTaskModal from '@/features/deals/components/CreateTaskModal'
import {
  DEAL_TYPE_LABELS,
  STAGE_LABELS_COMPACT as STAGE_LABELS,
  STAGE_COLORS,
  SHOWING_RESULT_LABELS,
  SHOWING_RESULT_COLORS,
} from '@/features/deals/constants'
import { ModalShell, StatusBadge } from '@/components/comisio'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

const HEAD_ICON = (
  <Icon className="h-4 w-4">
    <rect x="2" y="3" width="20" height="14" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </Icon>
)

interface Props {
  deal: Deal
  onClose: () => void
}

export default function DealQuickView({ deal, onClose }: Props) {
  const navigate = useNavigate()
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [createTaskOpen, setCreateTaskOpen] = useState(false)

  const openFull = useCallback(() => {
    onClose()
    navigate(`/app/deals/${deal.id}`)
  }, [deal.id, navigate, onClose])

  const openTasks = deal.tasks.filter((t) => t.status === 'open')
  const recentShowings = deal.showings.slice(0, 3)

  return (
    <>
      <ModalShell
        open
        onClose={onClose}
        size="lg"
        shellStyle={{ maxWidth: 620 }}
        ariaLabel={deal.title || 'Сделка'}
        title={deal.title || deal.property?.address || 'Сделка'}
        subtitle={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <StatusBadge toneClass={STAGE_COLORS[deal.pipelineStage]}>
              {STAGE_LABELS[deal.pipelineStage]}
            </StatusBadge>
            <StatusBadge tone="accent">
              {DEAL_TYPE_LABELS[deal.dealType]}
            </StatusBadge>
            {deal.probability > 0 && (
              <span style={{ fontSize: 11, color: 'var(--c-muted)' }}>{deal.probability}%</span>
            )}
          </span>
        }
        icon={HEAD_ICON}
        footer={
          <div style={{ display: 'flex', gap: 8, width: '100%', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="dm-btn dm-btn-ghost" onClick={onClose}>
              Закрыть
            </button>
            <button
              type="button"
              className="dm-btn dm-btn-ghost"
              onClick={() => setScheduleOpen(true)}
              style={{ borderColor: 'var(--c-line-2)' }}
            >
              <Icon className="h-3.5 w-3.5">
                <rect x="3" y="4" width="18" height="17" rx="2" />
                <path d="M3 9h18M8 2v4M16 2v4" />
              </Icon>
              Показ
            </button>
            <button
              type="button"
              className="dm-btn dm-btn-ghost"
              onClick={() => setCreateTaskOpen(true)}
              style={{ borderColor: 'var(--c-line-2)' }}
            >
              <Icon className="h-3.5 w-3.5">
                <path d="M9 11l3 3 8-8" />
                <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
              </Icon>
              Задача
            </button>
            <button type="button" className="dv-open-btn" onClick={openFull}>
              Открыть карточку →
            </button>
          </div>
        }
      >
        {/* Key metrics */}
        <div className="dv-meta-grid">
          <div className="dv-meta-card">
            <div className="dv-meta-label">Сумма</div>
            <div className="dv-meta-value">{formatMoney(deal.amount)}</div>
          </div>
          <div className="dv-meta-card">
            <div className="dv-meta-label">Комиссия</div>
            <div className="dv-meta-value">
              {deal.commissionAmount ? formatMoney(deal.commissionAmount) : '—'}
            </div>
            {deal.commissionPercent !== null && (
              <div className="dv-meta-hint">{deal.commissionPercent}%</div>
            )}
          </div>
          <div className="dv-meta-card">
            <div className="dv-meta-label">Закрытие</div>
            <div className="dv-meta-value" style={{ fontSize: 14 }}>
              {deal.closedAt ? formatLocalDate(deal.closedAt) : formatLocalDate(deal.expectedCloseDate)}
            </div>
          </div>
          <div className="dv-meta-card">
            <div className="dv-meta-label">Задачи / Показы</div>
            <div className="dv-meta-value">{openTasks.length} / {deal.showings.length}</div>
          </div>
        </div>

        {/* Client & Property */}
        <div className="dm-section">
          <div className="dm-section-title">Участники</div>
          <div className="dv-info-grid">
            <div className="dv-info-row">
              <div className="dv-info-label">Клиент</div>
              <div className="dv-info-value">{deal.client?.fullName || 'Не выбран'}</div>
              {deal.client && (() => {
                const phone = formatPhone(deal.client.phone)
                const email = formatEmail(deal.client.email)
                const isTg = !!getTelegramId(deal.client.phone, deal.client.email)
                const parts: string[] = []
                if (phone) parts.push(phone)
                if (email) parts.push(email)
                else if (isTg) parts.push('Telegram')
                const contact = parts.join(' · ') || 'Контакты не указаны'
                return <div className="dv-info-sub">{contact}</div>
              })()}
            </div>
            <div className="dv-info-row">
              <div className="dv-info-label">Объект</div>
              <div className="dv-info-value">{deal.property?.address || 'Не выбран'}</div>
              {deal.property?.price !== undefined && (
                <div className="dv-info-sub">{formatMoney(deal.property.price)}</div>
              )}
            </div>
          </div>
        </div>

        {/* Open tasks */}
        {openTasks.length > 0 && (
          <div className="dm-section">
            <div className="dm-section-title">Задачи ({openTasks.length})</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {openTasks.slice(0, 4).map((task) => (
                <div key={task.id} className="dv-task-item">
                  <span className="dv-task-dot" />
                  <div>
                    <div className="dv-task-title">{task.title}</div>
                    {task.dueDate && (
                      <div className="dv-task-meta">{formatLocalDate(task.dueDate)}</div>
                    )}
                  </div>
                </div>
              ))}
              {openTasks.length > 4 && (
                <div style={{ fontSize: 11, color: 'var(--c-muted)', paddingLeft: 4 }}>
                  + ещё {openTasks.length - 4} задач
                </div>
              )}
            </div>
          </div>
        )}

        {/* Recent showings */}
        {recentShowings.length > 0 && (
          <div className="dm-section">
            <div className="dm-section-title">Показы</div>
            <div>
              {recentShowings.map((showing) => (
                <div key={showing.id} className="dv-showing-item">
                  <span className="dv-showing-date">
                    {new Date(showing.scheduledAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}
                  </span>
                  <span className={`dv-showing-result ${SHOWING_RESULT_COLORS[showing.result]}`}>
                    {SHOWING_RESULT_LABELS[showing.result]}
                  </span>
                  {showing.notes && (
                    <span className="dv-showing-notes">{showing.notes}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Notes */}
        {deal.notes && (
          <div className="dm-section">
            <div className="dm-section-title">Заметки</div>
            <div className="dv-notes-text">{deal.notes}</div>
          </div>
        )}

        {/* Rent details */}
        {deal.dealType === 'rent' && deal.rentDetails && Object.keys(deal.rentDetails).length > 0 && (
          <div className="dm-section">
            <div className="dm-section-title">Аренда</div>
            <div className="dv-info-grid">
              {deal.rentDetails.moveInDate && (
                <div className="dv-info-row">
                  <div className="dv-info-label">Дата заезда</div>
                  <div className="dv-info-value">{formatLocalDate(deal.rentDetails.moveInDate)}</div>
                </div>
              )}
              {deal.rentDetails.leaseTerm && (
                <div className="dv-info-row">
                  <div className="dv-info-label">Срок аренды</div>
                  <div className="dv-info-value">{String(deal.rentDetails.leaseTerm)}</div>
                </div>
              )}
              {deal.rentDetails.deposit && (
                <div className="dv-info-row">
                  <div className="dv-info-label">Депозит</div>
                  <div className="dv-info-value">{String(deal.rentDetails.deposit)}</div>
                </div>
              )}
              {deal.rentDetails.residents && (
                <div className="dv-info-row">
                  <div className="dv-info-label">Жильцы</div>
                  <div className="dv-info-value">{String(deal.rentDetails.residents)}</div>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalShell>

      {scheduleOpen && (
        <ScheduleShowingModal
          dealId={deal.id}
          deal={deal}
          onClose={() => setScheduleOpen(false)}
          onCreated={() => setScheduleOpen(false)}
        />
      )}

      {createTaskOpen && (
        <CreateTaskModal
          dealId={deal.id}
          deal={deal}
          onClose={() => setCreateTaskOpen(false)}
          onCreated={() => setCreateTaskOpen(false)}
        />
      )}
    </>
  )
}
