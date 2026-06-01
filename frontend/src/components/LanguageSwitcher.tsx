import { useTranslation } from 'react-i18next'

export function LanguageSwitcher() {
  const { i18n } = useTranslation()
  const current = i18n.language

  function setLang(lang: string) {
    void i18n.changeLanguage(lang)
    localStorage.setItem('lang', lang)
  }

  return (
    <div className="flex gap-1.5">
      {(['ru', 'en'] as const).map((lang) => {
        const active = current === lang
        return (
          <button
            key={lang}
            type="button"
            onClick={() => setLang(lang)}
            className="h-9 w-14 rounded-lg border text-sm font-bold transition"
            style={
              active
                ? {
                    borderColor: 'var(--c-accent)',
                    background: 'var(--c-accent-soft)',
                    color: 'var(--c-accent)',
                  }
                : {
                    borderColor: 'var(--c-line)',
                    background: 'var(--c-surface)',
                    color: 'var(--c-muted)',
                  }
            }
          >
            {lang.toUpperCase()}
          </button>
        )
      })}
    </div>
  )
}
