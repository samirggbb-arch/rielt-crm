import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { router } from '@/router'
import { useAuthStore } from '@/store/authStore'

function App() {
  const setInitialized = useAuthStore((s) => s.setInitialized)

  useEffect(() => {
    setInitialized(true)
  }, [setInitialized])

  return <RouterProvider router={router} />
}

export default App
