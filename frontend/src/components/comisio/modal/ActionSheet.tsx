import type { ReactNode } from 'react'
import { ModalShell } from './ModalShell'

export type ActionSheetTone = 'default' | 'danger' | 'success' | 'warning'

export interface ActionSheetItem {
  id: string
  label: ReactNode
  description?: ReactNode
  icon?: ReactNode
  tone?: ActionSheetTone
  disabled?: boolean
  onClick: () => void
}

interface ActionSheetProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  actions: ReadonlyArray<ActionSheetItem>
}

/**
 * Contextual action sheet — list of actions opened from a card or row.
 *
 * Mobile-first (uses cm-shell mobile bottom-sheet rules under 540px from
 * QUALITY-FIX-1C); on desktop it renders as a small centered modal.
 *
 * No callsite is currently migrated to this component — it exists as the
 * foundation for future mobile contextual menus (per-card "more" actions,
 * bulk operations). Use it when you'd otherwise build a custom action list
 * inside a modal body.
 *
 * Example:
 *   <ActionSheet
 *     open={open}
 *     onClose={close}
 *     title="Действия с задачей"
 *     actions={[
 *       { id: 'edit',  label: 'Редактировать', onClick: onEdit },
 *       { id: 'done',  label: 'Готово',        onClick: onDone },
 *       { id: 'del',   label: 'Удалить',       tone: 'danger', onClick: onDelete },
 *     ]}
 *   />
 */
export function ActionSheet({
  open,
  onClose,
  title,
  subtitle,
  actions,
}: ActionSheetProps) {
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size="sm"
      ariaLabel={title ? undefined : 'Меню действий'}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {actions.map((action) => {
          const tone = action.tone ?? 'default'
          const color =
            tone === 'danger'  ? 'var(--c-rose)'
            : tone === 'success' ? 'var(--c-green)'
            : tone === 'warning' ? 'var(--c-amber)'
            : 'var(--c-ink)'

          return (
            <button
              key={action.id}
              type="button"
              onClick={() => { if (!action.disabled) { action.onClick(); onClose() } }}
              disabled={action.disabled}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--c-line)',
                background: 'var(--c-glass-lo, rgba(0,0,0,0.02))',
                color,
                cursor: action.disabled ? 'not-allowed' : 'pointer',
                opacity: action.disabled ? 0.55 : 1,
                textAlign: 'left',
                font: 'inherit',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {action.icon ? (
                <span style={{ display: 'grid', placeItems: 'center', width: 22, height: 22, flexShrink: 0 }} aria-hidden="true">
                  {action.icon}
                </span>
              ) : null}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block' }}>{action.label}</span>
                {action.description ? (
                  <span style={{ display: 'block', marginTop: 2, fontSize: 11.5, color: 'var(--c-muted)', fontWeight: 500 }}>
                    {action.description}
                  </span>
                ) : null}
              </span>
            </button>
          )
        })}
      </div>
    </ModalShell>
  )
}
