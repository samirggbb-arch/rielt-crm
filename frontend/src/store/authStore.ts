import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface User {
  id: string
  fullName: string
  email: string
  companyName?: string
  avatarUrl?: string
}

interface AuthState {
  user: User | null
  token: string | null
  initialized: boolean
  setAuth: (user: User, token: string) => void
  setInitialized: (initialized: boolean) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      initialized: false,
      setAuth: (user, token) => set({ user, token, initialized: true }),
      setInitialized: (initialized) => set({ initialized }),
      logout: () => set({ user: null, token: null, initialized: true }),
    }),
    {
      name: 'auth-storage-v2',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ user: state.user, token: state.token }),
    },
  ),
)
