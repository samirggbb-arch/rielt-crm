import type { ReactNode } from 'react'

export interface FilterTabItem<V extends string> {
  id: V
  label: ReactNode
  count?: number | string
}

interface FilterTabsProps<V extends string> {
  items: ReadonlyArray<FilterTabItem<V>>
  value: V
  onChange: (next: V) => void
  className?: string
  /**
   * Visual variant.
   *  - `pill`  : `.cl-status-tabs` + `.cl-status-tab` (default, used by Clients/Tasks/Properties)
   *  - `type`  : `.dk-type-tabs` + `.dk-type-tab` (used by Deals categories)
   */
  variant?: 'pill' | 'type'
}

/**
 * Tokenized filter / status / type tabs.
 *
 * Renders existing .cl-status-tabs (pill variant) or .dk-type-tabs (type variant)
 * with the existing active state classes. Count badge uses .cl-count or .dk-tab-cnt.
 */
export function FilterTabs<V extends string>({
  items,
  value,
  onChange,
  className,
  variant = 'pill',
}: FilterTabsProps<V>) {
  const wrapClass = variant === 'type' ? 'dk-type-tabs' : 'cl-status-tabs'
  const itemClass = variant === 'type' ? 'dk-type-tab' : 'cl-status-tab'
  const countClass = variant === 'type' ? 'dk-tab-cnt' : 'cl-count'

  return (
    <div className={`${wrapClass}${className ? ' ' + className : ''}`}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`${itemClass}${value === item.id ? ' active' : ''}`}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {item.count !== undefined ? <span className={countClass}>{item.count}</span> : null}
        </button>
      ))}
    </div>
  )
}
