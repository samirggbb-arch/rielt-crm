import type { ReactNode } from 'react'

export interface ViewSwitchOption<V extends string> {
  id: V
  label: ReactNode
}

interface ViewSwitchProps<V extends string> {
  options: ReadonlyArray<ViewSwitchOption<V>>
  value: V
  onChange: (next: V) => void
  className?: string
}

/**
 * Segmented view switcher (e.g. Сетка / Список / Канбан).
 * Wraps existing .dk-view-switch + .dk-view-btn styles.
 */
export function ViewSwitch<V extends string>({ options, value, onChange, className }: ViewSwitchProps<V>) {
  return (
    <div className={`dk-view-switch${className ? ' ' + className : ''}`}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className={`dk-view-btn${value === opt.id ? ' active' : ''}`}
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
