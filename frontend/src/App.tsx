import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { SWRConfig } from 'swr'
import { router } from '@/router'
import { useAuthStore } from '@/store/authStore'
import { swrConfig } from '@/lib/swr'

function App() {
  const setInitialized = useAuthStore((s) => s.setInitialized)

  useEffect(() => {
    setInitialized(true)
  }, [setInitialized])

  // FRONTEND-SWR-DATA-LAYER-1 — cached-first data layer (background revalidation, auth-aware).
  return (
    <SWRConfig value={swrConfig}>
      <RouterProvider router={router} />
    </SWRConfig>
  )
}

export default App
