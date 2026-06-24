import { useEffect, useState } from 'react'

type ThemeChoice = 'light' | 'dark' | 'system'

const THEMES: Array<{ value: ThemeChoice; label: string; icon: string }> = [
  { value: 'light', label: 'Светлая', icon: '☀️' },
  { value: 'dark', label: 'Тёмная', icon: '🌙' },
  { value: 'system', label: 'Системная', icon: '💻' },
]

function ThemeIcon({ value }: { value: ThemeChoice }) {
  if (value === 'light') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></svg>
  if (value === 'dark') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
}

function resolveTheme(theme: ThemeChoice) {
  if (theme !== 'system') return theme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  // UI-DESIGN-SYSTEM-POLISH-1 — default to dark when the user has made no explicit
  // choice (matches the pre-paint default in index.html). Light + system stay available.
  const [theme, setTheme] = useState<ThemeChoice>(() => (localStorage.getItem('theme') as ThemeChoice | null) || 'dark')

  useEffect(() => {
    const apply = () => {
      document.documentElement.setAttribute('data-theme', resolveTheme(theme))
    }

    apply()
    localStorage.setItem('theme', theme)

    if (theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])

  return (
    <div className={compact ? 'theme-switcher-compact' : 'theme-switcher'}>
      {THEMES.map((item) => (
        <button
          key={item.value}
          type="button"
          className={`theme-btn ${theme === item.value ? 'active' : ''}`}
          onClick={() => setTheme(item.value)}
          title={item.label}
        >
          {compact ? <ThemeIcon value={item.value} /> : <span aria-hidden="true">{item.icon}</span>}
          {compact ? null : <span className="ml-1">{item.label}</span>}
        </button>
      ))}
    </div>
  )
}
