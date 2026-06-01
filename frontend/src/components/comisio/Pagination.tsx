interface PaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  /** Optional "Showing X–Y of N" summary node rendered on the left. */
  info?: React.ReactNode
  /** Max numbered buttons before collapsing into "1 2 … N" form. Default 5. */
  visibleWindow?: number
  className?: string
  disabled?: boolean
}

/**
 * Numbered pagination control. Markup matches the ClientsListPage
 * `cl-pagination` style (numbered buttons with `cl-page-btn` + active state),
 * which is the most common pagination pattern in the current app.
 *
 * Properties pages currently use a simpler "Назад / page/N / Дальше" with the
 * legacy `<Button>` primitive — those callsites are intentionally NOT
 * migrated in this block (different visual). They can adopt this primitive
 * in a focused follow-up after a UX decision.
 */
export function Pagination({
  page,
  totalPages,
  onPageChange,
  info,
  visibleWindow = 5,
  className,
  disabled,
}: PaginationProps) {
  if (totalPages <= 1) return null
  const classes = ['cl-pagination', className].filter(Boolean).join(' ')
  const window = Math.min(totalPages, visibleWindow)
  const numbers = Array.from({ length: window }, (_, i) => i + 1)
  const showEllipsis = totalPages > visibleWindow

  return (
    <div className={classes}>
      {info ? <div className="cl-pagination-info">{info}</div> : null}
      <div className="cl-page-btns">
        <button
          type="button"
          className="cl-page-btn"
          disabled={disabled || page === 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Предыдущая страница"
        >
          ‹
        </button>
        {numbers.map((p) => (
          <button
            key={p}
            type="button"
            className={`cl-page-btn${p === page ? ' active' : ''}`}
            disabled={disabled}
            onClick={() => onPageChange(p)}
          >
            {p}
          </button>
        ))}
        {showEllipsis ? (
          <>
            <span style={{ fontSize: 12, color: 'var(--c-muted-2)', padding: '0 4px' }}>…</span>
            <button
              type="button"
              className={`cl-page-btn${page === totalPages ? ' active' : ''}`}
              disabled={disabled}
              onClick={() => onPageChange(totalPages)}
            >
              {totalPages}
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="cl-page-btn"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Следующая страница"
        >
          ›
        </button>
      </div>
    </div>
  )
}
