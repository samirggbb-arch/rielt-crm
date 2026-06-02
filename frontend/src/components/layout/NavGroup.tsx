import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import type { AppModules } from '@/types/settings'

export type NavItem = {
  to: string
  label: string
  module: keyof AppModules
  icon: ReactNode
  badge?: string
  end?: boolean
}

interface NavGroupProps {
  title: string
  items: NavItem[]
  badgeOverrides?: Record<string, string>
  onItemClick?: () => void
}

export function NavGroup({
  title,
  items,
  badgeOverrides = {},
  onItemClick,
}: NavGroupProps) {
  return (
    <div>
      <div className="px-3 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
        {title}
      </div>
      <div className="space-y-1">
        {items.map((item) => {
          const badge = badgeOverrides[item.to] ?? item.badge
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onItemClick}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13.5px] transition-colors ${
                  isActive
                    ? 'cm-tone-accent font-semibold'
                    : 'text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
              {badge ? (
                <span
                  className="ml-auto rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white"
                  style={{
                    background: item.to === '/app/tasks' ? 'var(--c-rose)' : 'var(--c-accent)',
                  }}
                >
                  {badge}
                </span>
              ) : null}
            </NavLink>
          )
        })}
      </div>
    </div>
  )
}
