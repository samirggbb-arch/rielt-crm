import { NavLink } from 'react-router-dom'

interface BottomNavProps {
  onMoreClick: () => void
}

interface TabItem {
  to: string
  label: string
  end?: boolean
  icon: React.ReactNode
}

function NavIcon({ children, active }: { children: React.ReactNode; active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-[22px] w-[22px] transition-transform duration-150 ${active ? 'scale-110' : 'scale-100'}`}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const tabs: TabItem[] = [
  {
    to: '/app/dashboard',
    label: 'Главная',
    end: true,
    icon: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  },
  {
    to: '/app/dashboard/clients',
    label: 'Клиенты',
    icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></>,
  },
  {
    to: '/app/deals',
    label: 'Сделки',
    icon: <><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></>,
  },
  {
    to: '/app/tasks',
    label: 'Задачи',
    icon: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" /></>,
  },
]

export function BottomNav({ onMoreClick }: BottomNavProps) {
  return (
    <nav
      className="bottom-nav fixed bottom-0 left-0 right-0 z-30 md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Навигация"
    >
      <div className="flex h-[60px] items-stretch">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `relative flex flex-1 flex-col items-center justify-center gap-[3px] pt-1 text-[10px] font-semibold transition-colors duration-150 ${
                isActive ? 'text-[#2D5BFF]' : 'text-slate-400'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <NavIcon active={isActive}>{tab.icon}</NavIcon>
                <span className="leading-none">{tab.label}</span>
                <span
                  className={`absolute bottom-1 h-[3px] w-5 rounded-full bg-[#2D5BFF] transition-opacity duration-150 ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </>
            )}
          </NavLink>
        ))}

        <button
          type="button"
          onClick={onMoreClick}
          className="relative flex flex-1 flex-col items-center justify-center gap-[3px] pt-1 text-[10px] font-semibold text-slate-400 transition-colors duration-150 active:text-slate-600"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[22px] w-[22px]" aria-hidden="true">
            <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
          </svg>
          <span className="leading-none">Ещё</span>
        </button>
      </div>
    </nav>
  )
}
