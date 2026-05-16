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
      {(['ru', 'en'] as const).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => setLang(lang)}
          className={`h-9 w-14 rounded-lg border text-sm font-bold transition ${
            current === lang
              ? 'border-[#2D5BFF] bg-[#E6ECFF] text-[#2D5BFF]'
              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
          }`}
        >
          {lang.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
