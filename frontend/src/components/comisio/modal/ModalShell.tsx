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
   *
   * Note: this is a visual layer hint only. ESC and backdrop close are
   * already topmost-only at the system level via the ModalShell stack, so
   * a child modal does NOT need any local guards to prevent parent close.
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

// ─── Module-level modal stack ─────────────────────────────────────────────
// Every open ModalShell pushes its id; ESC and backdrop only fire on the
// topmost instance. This removes the need for per-modal nested guards like
// `closeOnEscape={!childOpen}`.
const modalStack: string[] = []

function pushModal(id: string) {
  modalStack.push(id)
}

function removeModal(id: string) {
  const i = modalStack.lastIndexOf(id)
  if (i >= 0) modalStack.splice(i, 1)
}

function isTopmost(id: string) {
  return modalStack[modalStack.length - 1] === id
}

// ─── Refcounted body scroll lock ──────────────────────────────────────────
// First open snapshots the prior `body.style.overflow` and sets `hidden`;
// last close restores. Safe under arbitrary open/close order because the
// in-flight count is the source of truth, not per-instance snapshots.
let scrollLockCount = 0
let scrollLockPrev: string | null = null

function lockBodyScroll() {
  if (scrollLockCount === 0) {
    scrollLockPrev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  scrollLockCount++
}

function unlockBodyScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1)
  if (scrollLockCount === 0) {
    document.body.style.overflow = scrollLockPrev ?? ''
    scrollLockPrev = null
  }
}

/**
 * Shared Comisio modal shell.
 *
 * Owns:
 *  - portal to document.body
 *  - aria-modal + role="dialog"
 *  - Escape close (when `closeOnEscape`, default true) — topmost only
 *  - backdrop click → onClose (when `closeOnBackdrop`, default true) — topmost only
 *  - stopPropagation on shell (prevents backdrop close when clicking inside)
 *  - body scroll lock while open (refcounted module-level, nest-safe)
 *  - module-level modal stack so nested modals don't double-close on ESC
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
  const myId = useId()
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Register in the modal stack while open. Topmost = last pushed.
  useEffect(() => {
    if (!open) return
    pushModal(myId)
    return () => { removeModal(myId) }
  }, [open, myId])

  // ESC handler — only the topmost modal responds.
  useEffect(() => {
    if (!open || !closeOnEscape) return
    function handleKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (!isTopmost(myId)) return
      onCloseRef.current()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, closeOnEscape, myId])

  // Refcounted body scroll lock.
  useEffect(() => {
    if (!open) return
    lockBodyScroll()
    return () => { unlockBodyScroll() }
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
    if (!closeOnBackdrop) return
    if (!isTopmost(myId)) return
    onClose()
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
