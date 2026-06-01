import { useState } from 'react'

interface CopyableTokenProps {
  /** The actual value copied to clipboard. */
  value: string
  /** Display text — defaults to `value`. Pass a masked form for secrets. */
  display?: string
  /** Optional small label above the token (e.g. "API ключ"). */
  label?: string
  /** Optional helper text below. */
  description?: string
  /** Called after a successful copy (for toast / analytics). */
  onCopy?: () => void
  className?: string
}

/**
 * Read-only token row with copy-to-clipboard button.
 *
 * Sensitive-data discipline (this primitive does NOT change current behavior):
 *  - never logs the value to the console
 *  - never re-renders the value beyond what `display` shows
 *  - does NOT implement "reveal full token" UX — callers that need it
 *    (e.g. Settings API key one-time display, Telegram bot token reveal)
 *    must keep their existing reveal flow and pass the appropriate
 *    `display` value at the moment they choose to expose it
 *
 * No existing callsite is migrated in ARCH-REFACTOR-1E — Settings keeps its
 * inline copy flow until a focused follow-up. Adopt this primitive only
 * after confirming the reveal/lifetime semantics match.
 */
export function CopyableToken({
  value,
  display,
  label,
  description,
  onCopy,
  className,
}: CopyableTokenProps) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      onCopy?.()
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Silently ignore — caller may show its own toast on failure.
    }
  }

  const classes = ['cm-copy-token', className].filter(Boolean).join(' ')

  return (
    <div
      className={classes}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '10px 12px',
        background: 'var(--c-surface-2)',
        border: '1px solid var(--c-line)',
        borderRadius: 8,
      }}
    >
      {label ? (
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--c-muted-2)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {label}
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <code
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 12.5,
            color: 'var(--c-ink)',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {display ?? value}
        </code>
        <button
          type="button"
          onClick={handleCopy}
          className="dm-btn dm-btn-ghost"
          style={{ flex: 'none' }}
        >
          {copied ? '✓ Скопировано' : 'Копировать'}
        </button>
      </div>
      {description ? (
        <div style={{ fontSize: 11.5, color: 'var(--c-muted)' }}>{description}</div>
      ) : null}
    </div>
  )
}
