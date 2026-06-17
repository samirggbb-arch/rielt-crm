import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.tsx'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ToastContainer } from '@/components/ToastContainer'

declare global {
  interface Window {
    // PROD-MINIAPP-WEBVIEW-PREMOUNT-CRASH-FIX-1 — read by the index.html boot watchdog.
    __BOOT_OK__?: boolean
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <ToastContainer />
    </ErrorBoundary>
  </StrictMode>,
)

// PROD-MINIAPP-WEBVIEW-PREMOUNT-CRASH-FIX-1 — signal the index.html boot watchdog
// that the React module parsed and executed. If this never runs (parse/runtime
// crash before mount in an old Telegram WebView), the watchdog paints a visible
// diagnostic panel instead of a pure white screen.
window.__BOOT_OK__ = true
const bootShell = document.getElementById('boot-shell')
if (bootShell) bootShell.remove()

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // SW registration failure is non-critical
    })
  })
}

