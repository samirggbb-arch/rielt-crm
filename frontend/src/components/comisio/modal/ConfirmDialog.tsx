import type { ReactNode } from 'react'
import { ModalShell } from './ModalShell'

export type ConfirmTone = 'default' | 'danger' | 'warning'

interface ConfirmDialogProps {
  open: boolean
  title: ReactNode
  description?: ReactNode
  /** Default 'default'. Use 'danger' for destructive actions (delete, revoke). */
  tone?: ConfirmTone
  confirmLabel?: ReactNode
  cancelLabel?: ReactNode
  onConfirm: () => void
  onCancel: () => void
  /** Shows loading state on confirm button + disables both buttons. */
  loading?: boolean
}

/**
 * Typed confirmation dialog built on ModalShell.
 *
 * This component is exported for future use (replaces `window.confirm()`
 * callsites). ARCH-REFACTOR-1B intentionally does NOT migrate existing
 * callsites yet — they live alongside delete handlers in pages/QuickViews
 * and each migration is a discrete decision (UX wording, async flow,
 * focus return). Migrate per-callsite in 1B follow-ups.
 *
 * Example:
 *   <ConfirmDialog
 *     open={confirmOpen}
 *     title="Удалить задачу?"
 *     description="Это действие нельзя отменить."
 *     tone="danger"
 *     confirmLabel="Удалить"
 *     onConfirm={async () => { await deleteTask(); setConfirmOpen(false) }}
 *     onCancel={() => setConfirmOpen(false)}
 *     loading={deleting}
 *   />
 */
export function ConfirmDialog({
  open,
  title,
  description,
  tone = 'default',
  confirmLabel = 'OK',
  cancelLabel = 'Отмена',
  onConfirm,
  onCancel,
  loading = false,
}: ConfirmDialogProps) {
  const primaryClass = tone === 'danger'
    ? 'cm-action danger'
    : 'cm-action primary'

  return (
    <ModalShell
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      tone={tone === 'default' ? 'default' : tone}
      footer={
        <>
          <button
            type="button"
            className="cm-action ghost"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <div className="cm-spacer" />
          <button
            type="button"
            className={primaryClass}
            onClick={onConfirm}
            disabled={loading}
            autoFocus
          >
            {loading ? '…' : confirmLabel}
          </button>
        </>
      }
    >
      {description ? (
        <p style={{ fontSize: 13, color: 'var(--c-ink-2)', lineHeight: 1.5, margin: 0 }}>
          {description}
        </p>
      ) : null}
    </ModalShell>
  )
}
