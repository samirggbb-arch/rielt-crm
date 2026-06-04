import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

export function FloatingActionButton({
  onCreateDeal,
  onCreateTask,
  onCreateClient,
}: {
  onCreateDeal?: () => void
  /* TASK-CREATE-MODAL-1: mirror of `onCreateDeal` — host (DashboardLayout)
     opens the existing `CreateTaskPanel` modal in-place, preserving the
     modal-first UX. Falls back to `/app/tasks` for deep-link safety when
     the callback is not provided. */
  onCreateTask?: () => void
  /* CLIENT-CREATE-MODAL-1: same callback pattern for client creation. Owner
     can wire this from a future host. Falls back to navigating to the
     existing /app/dashboard/clients/new route (deep-link safety + per prompt
     "modal-first OR safe fallback" allowance). */
  onCreateClient?: () => void
}) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()

  const actions = [
    {
      label: 'Новый клиент',
      color: 'bg-violet-500',
      onClick: () => { setOpen(false); onCreateClient ? onCreateClient() : navigate('/app/dashboard/clients/new') },
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
        </svg>
      ),
    },
    {
      label: 'Новая сделка',
      color: 'bg-emerald-500',
      onClick: () => { setOpen(false); onCreateDeal ? onCreateDeal() : navigate('/app/deals/new') },
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
          <rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" />
        </svg>
      ),
    },
    {
      label: 'Новая задача',
      color: 'bg-amber-500',
      onClick: () => { setOpen(false); onCreateTask ? onCreateTask() : navigate('/app/tasks') },
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
          <path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7" />
        </svg>
      ),
    },
  ]

  return (
    <div
      className="fixed right-4 z-30 flex flex-col items-end gap-3 md:hidden"
      style={{ bottom: 'calc(60px + 16px + env(safe-area-inset-bottom))' }}
    >
      {open && (
        <>
          {/* Backdrop to close on tap */}
          <div
            className="fixed inset-0 z-[-1]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          {[...actions].reverse().map((action) => (
            <div key={action.label} className="flex items-center gap-3">
              <span className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg dark:bg-slate-800 dark:text-white">
                {action.label}
              </span>
              <button
                type="button"
                onClick={action.onClick}
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-white shadow-lg ${action.color}`}
              >
                {action.icon}
              </button>
            </div>
          ))}
        </>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="grid h-14 w-14 place-items-center rounded-full bg-[var(--c-accent)] text-white transition-transform duration-200 active:scale-95"
        style={{
          boxShadow: '0 12px 28px -8px var(--c-accent-glow), 0 4px 12px -2px var(--c-accent-glow)',
          transform: open ? 'rotate(45deg)' : 'rotate(0deg)',
        }}
        aria-label="Создать"
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  )
}
