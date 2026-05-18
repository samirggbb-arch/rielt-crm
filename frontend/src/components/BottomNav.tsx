import { NavLink } from 'react-router-dom'

interface BottomNavProps {
  onMoreClick: () => void
}

export function BottomNav({ onMoreClick }: BottomNavProps) {
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-100 bg-white/90 backdrop-blur-md md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Навигация"
    >
      <div className="flex h-16 items-stretch">
        <NavLink
          to="/app/dashboard"
          end
          className={({ isActive }) =>
            `flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${isActive ? 'text-[#2D5BFF]' : 'text-slate-400'}`
          }
        >
          {({ isActive }) => (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-5 w-5 transition-transform ${isActive ? 'scale-110' : ''}`} aria-hidden="true">
                <rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" />
              </svg>
              <span>Главная</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/app/dashboard/clients"
          className={({ isActive }) =>
            `flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${isActive ? 'text-[#2D5BFF]' : 'text-slate-400'}`
          }
        >
          {({ isActive }) => (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-5 w-5 transition-transform ${isActive ? 'scale-110' : ''}`} aria-hidden="true">
                <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
              </svg>
              <span>Клиенты</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/app/deals"
          className={({ isActive }) =>
            `flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${isActive ? 'text-[#2D5BFF]' : 'text-slate-400'}`
          }
        >
          {({ isActive }) => (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-5 w-5 transition-transform ${isActive ? 'scale-110' : ''}`} aria-hidden="true">
                <rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" />
              </svg>
              <span>Сделки</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/app/tasks"
          className={({ isActive }) =>
            `flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${isActive ? 'text-[#2D5BFF]' : 'text-slate-400'}`
          }
        >
          {({ isActive }) => (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-5 w-5 transition-transform ${isActive ? 'scale-110' : ''}`} aria-hidden="true">
                <path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" />
              </svg>
              <span>Задачи</span>
            </>
          )}
        </NavLink>

        <button
          type="button"
          onClick={onMoreClick}
          className="flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-400 transition-colors active:text-slate-600"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
            <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
          </svg>
          <span>Ещё</span>
        </button>
      </div>
    </nav>
  )
}
