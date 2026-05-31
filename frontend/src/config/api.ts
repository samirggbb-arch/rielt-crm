declare global {
  interface Window {
    __env?: { VITE_API_URL?: string; VITE_ENABLE_FOUNDER_LAB?: string }
  }
}

// Guard: if sed didn't replace the placeholder (%%...%%), skip it and fall through
const runtimeUrl = window.__env?.VITE_API_URL
const runtimeUrlValid = runtimeUrl && !runtimeUrl.includes('%%')

const API_URL = runtimeUrlValid
  ? runtimeUrl
  : (import.meta.env.VITE_API_URL || '/api')

if (import.meta.env.DEV || !runtimeUrlValid) {
  // eslint-disable-next-line no-console
  console.info('[api] baseURL:', API_URL, '| runtime env:', runtimeUrl ?? 'not set')
}

export default API_URL
