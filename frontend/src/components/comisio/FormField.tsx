import type { CSSProperties, ReactNode } from 'react'

interface FormFieldProps {
  label?: ReactNode
  /** Optional helper text shown under the field. */
  hint?: ReactNode
  /** Error string — when set, overrides `hint`. */
  error?: string
  required?: boolean
  children: ReactNode
  className?: string
  style?: CSSProperties
  /** Render `<label>` wrapper (default true) vs `<div>`. */
  asLabel?: boolean
}

/**
 * Comisio form field shell — label on top, control as children, optional
 * hint or error message below. Visuals match the existing `.dm-field` /
 * `.cm-field` layer; callers continue to pass their own input element
 * (`<input className="dm-input">`, etc.) as children.
 *
 * No callsite migration in ARCH-REFACTOR-1E. Settings keeps its local `Field`
 * helper (different `.st-field` layer) until a focused settings refactor.
 */
export function FormField({
  label,
  hint,
  error,
  required,
  children,
  className,
  style,
  asLabel = true,
}: FormFieldProps) {
  const classes = ['dm-field', className].filter(Boolean).join(' ')
  const inner = (
    <>
      {label ? (
        <label style={{ display: 'block', marginBottom: 4 }}>
          {label}
          {required ? <span className="req" style={{ color: 'var(--c-accent)', marginLeft: 2 }}>*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <div className="dm-error" style={{ marginTop: 4 }}>{error}</div>
      ) : hint ? (
        <div style={{ marginTop: 4, fontSize: 11.5, color: 'var(--c-muted)' }}>{hint}</div>
      ) : null}
    </>
  )

  if (asLabel) {
    return <label className={classes} style={style}>{inner}</label>
  }
  return <div className={classes} style={style}>{inner}</div>
}
