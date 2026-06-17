import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import ru from './locales/ru.json'
import en from './locales/en.json'

// MINIAPP-BOOT-ERROR-MESSAGE-CAPTURE-1 — Telegram's Android WebView can throw on ANY
// localStorage access (storage access denied / partitioned). This runs at module load
// (main.tsx imports './i18n' before React mounts), so an unguarded throw here crashed
// boot → pure white screen / pre-mount window.onerror. Default to 'ru' when blocked.
let savedLang = 'ru'
try {
  savedLang = localStorage.getItem('lang') ?? 'ru'
} catch {
  savedLang = 'ru'
}

i18n.use(initReactI18next).init({
  resources: {
    ru: { translation: ru },
    en: { translation: en },
  },
  lng: savedLang,
  fallbackLng: 'ru',
  interpolation: { escapeValue: false },
})

export default i18n
