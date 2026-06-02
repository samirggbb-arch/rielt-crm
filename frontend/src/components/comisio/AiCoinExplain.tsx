/**
 * AiCoinExplain — small reusable copy block that explains the Comisio Coins
 * charging policy to end-users in plain Russian. Pure presentational:
 *
 *   - no state, no effects, no API calls
 *   - no new dependencies
 *   - uses existing Comisio 2.0 tokens
 *
 * Created in FLOW-FIX-1D / AI-HINTS-1. The wording matches the 3-state policy
 * locked by 1G.5 (Telegram intake contract tests) and 1G.6 (AI ledger
 * invariant tests):
 *
 *   - provider success           → 1 Coin charged
 *   - provider error / fallback  → 0 Coins charged
 *   - no API key configured      → 0 Coins charged
 *
 * Use the `compact` variant inside narrow surfaces (dropdowns, settings rows);
 * use the default `card` variant where there is room for a small glass card
 * (integrations page, etc.).
 */

interface Props {
  variant?: 'card' | 'compact'
  className?: string
}

const SHORT_COPY = 'AI Coin списывается только при успешном распознавании заявки.'
const FULL_COPY =
  'AI Coin списывается только если AI успешно распознал заявку. Если провайдер недоступен, произошла ошибка или сработал fallback-сценарий — списания не будет.'

export function AiCoinExplain({ variant = 'card', className }: Props) {
  if (variant === 'compact') {
    return (
      <p
        className={className}
        style={{
          margin: 0,
          display: 'flex',
          gap: 6,
          alignItems: 'flex-start',
          fontSize: 11.5,
          lineHeight: 1.45,
          fontWeight: 600,
          color: 'var(--c-muted)',
        }}
      >
        <span aria-hidden="true">🪙</span>
        <span>{SHORT_COPY}</span>
      </p>
    )
  }

  return (
    <aside
      className={className}
      role="note"
      style={{
        marginTop: 12,
        padding: '12px 14px',
        borderRadius: 12,
        border: '1px solid var(--c-line)',
        background: 'var(--c-glass)',
        display: 'flex',
        gap: 10,
        alignItems: 'flex-start',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          flexShrink: 0,
          width: 26,
          height: 26,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 8,
          background: 'var(--c-accent-soft)',
          color: 'var(--c-accent)',
          fontSize: 14,
        }}
      >
        🪙
      </span>
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 12.5,
            fontWeight: 800,
            color: 'var(--c-ink)',
            letterSpacing: '-0.01em',
          }}
        >
          Как списываются AI Coins
        </div>
        <p
          style={{
            margin: '4px 0 0 0',
            fontSize: 12,
            lineHeight: 1.5,
            fontWeight: 500,
            color: 'var(--c-muted)',
          }}
        >
          {FULL_COPY}
        </p>
      </div>
    </aside>
  )
}
