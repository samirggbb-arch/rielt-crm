declare global {
  interface Window {
    __env?: { VITE_API_URL?: string }
  }
}

const API_URL =
  window.__env?.VITE_API_URL ||
  import.meta.env.VITE_API_URL ||
  '/api'

export default API_URL
