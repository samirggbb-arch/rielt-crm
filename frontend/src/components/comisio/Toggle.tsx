interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** Accessible label — used as aria-label when no visible text is shown. */
  ariaLabel?: string
  className?: string
}

/**
 * Settings-style toggle. Thin wrapper around the existing `.st-toggle`
 * pill — visuals come from `index.css`. SettingsPage currently defines an
 * inline `Toggle` mini-component with the same markup; the page is not
 * migrated in ARCH-REFACTOR-1E to keep sensitive settings surfaces untouched.
 *
 * Adopt this primitive on new pages that need a small inline toggle.
 */
export function Toggle({ checked, onChange, disabled, ariaLabel, className }: ToggleProps) {
  const classes = ['st-toggle', checked ? 'is-on' : '', className].filter(Boolean).join(' ')
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={classes}
      aria-pressed={checked}
      aria-label={ariaLabel}
    />
  )
}
