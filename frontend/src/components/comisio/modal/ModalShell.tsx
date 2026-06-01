import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type ModalShellSize = 'sm' | 'md' | 'lg' | 'xl'
export type ModalShellTone = 'default' | 'danger' | 'success' | 'warning' | 'info'

interface ModalShellProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: ModalShellSize
  /**
   * Visual tone for the header icon background. Wired through CSS class
   * `cm-shell.tone-{danger|success|warning|info}` (no-op for default).
   */
  tone?: ModalShellTone
  /** Click on overlay closes. Default true. */
  closeOnBackdrop?: boolean
  /** Escape key closes. Default true. */
  closeOnEscape?: boolean
  /**
   * Nested modal — opened on top of another modal. Bumps z-index to 240
   * (vs 200 for the base modal layer) so the new modal stacks correctly.
   */
  nested?: boolean
  /** Optional custom class on the overlay element. */
  className?: string
  /** Optional custom class on the shell element. */
  shellClassName?: string
  /** Optional custom class on the body wrapper. */
  bodyClassName?: string
  /** Optional custom class on the footer wrapper. */
  footerClassName?: string
  /** Inline style for the shell (rarely needed). */
  shellStyle?: CSSProperties
  /** ARIA label when no title prop is supplied. */
  ariaLabel?: string
}

/**
 * Shared Comisio modal shell.
 *
 * Owns:
 *  - portal to document.body
 *  - aria-modal + role="dialog"
 *  - Escape close (when `closeOnEscape`, default true)
 *  - backdrop click → onClose (when `closeOnBackdrop`, default true)
 *  - stopPropagation on shell (prevents backdrop close when clicking inside)
 *  - body scroll lock while open (single-modal source-of-truth; nested
 *    modals still set it but the restore is idempotent)
 *  - z-index 200 by default, 240 when `nested`
 *  - .cm-overlay + .cm-shell visual layer from index.css (QUALITY-FIX-1C)
 *
 * Does NOT own (intentional deferral for ARCH-REFACTOR-1B+):
 *  - full focus trap (initial focus is handled by `autoFocus` inside children
 *    where needed; full trap with Tab cycling is deferred)
 *  - return-focus-on-close to the trigger element
 *  - inert / aria-hidden on background siblings
 *
 * If `title` is provided, the dialog is `aria-labelledby` the title;
 * otherwise pass `ariaLabel` for accessibility.
 */
export function ModalShell({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  size = 'md',
  tone = 'default',
  closeOnBackdrop = true,
  closeOnEscape = true,
  nested = false,
  className,
  shellClassName,
  bodyClassName,
  footerClassName,
  shellStyle,
  ariaLabel,
}: ModalShellProps) {
  const titleId = useId()
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Escape handler
  useEffect(() => {
    if (!open || !closeOnEscape) return
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, closeOnEscape])

  // Body scroll lock — store and restore the prior overflow value so multiple
  // modals nest cleanly: each remembers what it found, restores on unmount.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  if (!open) return null

  const overlayClass = [
    'cm-overlay',
    nested ? 'is-nested' : '',
    className ?? '',
  ].filter(Boolean).join(' ')

  const shellClass = [
    'cm-shell',
    size === 'sm' ? 'sm' : size === 'lg' ? 'lg' : size === 'xl' ? 'xl' : 'md',
    tone !== 'default' ? `tone-${tone}` : '',
    shellClassName ?? '',
  ].filter(Boolean).join(' ')

  function handleBackdrop() {
    if (closeOnBackdrop) onClose()
  }

  const labelledById = title ? titleId : undefined

  const overlay = (
    <div
      className={overlayClass}
      onClick={handleBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledById}
      aria-label={labelledById ? undefined : ariaLabel}
    >
      <div
        className={shellClass}
        onClick={(e) => e.stopPropagation()}
        style={shellStyle}
      >
        {(icon || title || subtitle) ? (
          <div className="cm-shell-head">
            {icon ? <div className="cm-shell-icon" aria-hidden="true">{icon}</div> : null}
            {(title || subtitle) ? (
              <div style={{ flex: 1, minWidth: 0 }}>
                {title ? <div className="cm-shell-title" id={labelledById}>{title}</div> : null}
                {subtitle ? <div className="cm-shell-sub">{subtitle}</div> : null}
              </div>
            ) : null}
            <button type="button" className="cm-shell-close" onClick={onClose} aria-label="Закрыть">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        ) : null}

        <div className={`cm-shell-body${bodyClassName ? ' ' + bodyClassName : ''}`}>
          {children}
        </div>

        {footer ? (
          <div className={`cm-shell-footer${footerClassName ? ' ' + footerClassName : ''}`}>
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )

  // Portal to body so the modal escapes any transformed/overflow-clipped ancestor.
  return createPortal(overlay, document.body)
}
