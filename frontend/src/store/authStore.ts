import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

// MINIAPP-BOOT-ERROR-MESSAGE-CAPTURE-1 — zustand `persist` rehydrates at store init, which
// is on the /tg/auth boot path. Telegram's Android WebView can throw on sessionStorage
// access (storage blocked), so an unguarded access crashed boot before React mounted.
// Probe once; if storage is unavailable, fall back to an in-memory no-op (no persistence,
// but the session still works) instead of taking the whole app down.
function resolveAuthStorage(): StateStorage {
  try {
    const s = window.sessionStorage
    const probe = '__cmsio_probe__'
    s.setItem(probe, '1')
    s.removeItem(probe)
    return s
  } catch {
    const mem: Record<string, string> = {}
    return {
      getItem: (key) => (key in mem ? mem[key] : null),
      setItem: (key, value) => {
        mem[key] = value
      },
      removeItem: (key) => {
        delete mem[key]
      },
    }
  }
}

interface User {
  id: string
  fullName: string
  email: string
  companyName?: string
  avatarUrl?: string
}

interface AuthState {
  user: User | null
  token: null
  initialized: boolean
  setAuth: (user: User) => void
  setInitialized: (initialized: boolean) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      initialized: false,
      setAuth: (user) => set({ user, token: null, initialized: true }),
      setInitialized: (initialized) => set({ initialized }),
      logout: () => set({ user: null, token: null, initialized: true }),
    }),
    {
      name: 'auth-storage-v2',
      storage: createJSONStorage(resolveAuthStorage),
      partialize: (state) => ({ user: state.user }),
    },
  ),
)
