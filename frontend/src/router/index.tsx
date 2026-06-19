import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom'
import { Suspense, lazy, useEffect, useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import { adminApi } from '@/api/admin'

import LandingPage from '@/features/landing/LandingPage'
import LoginPage from '@/features/auth/pages/LoginPage'
import RegisterPage from '@/features/auth/pages/RegisterPage'
import ForgotPasswordPage from '@/features/auth/pages/ForgotPasswordPage'
import ResetPasswordPage from '@/features/auth/pages/ResetPasswordPage'
import VerifyPendingPage from '@/features/auth/pages/VerifyPendingPage'
import VerifyEmailPage from '@/features/auth/pages/VerifyEmailPage'
import DashboardLayout from '@/components/layout/DashboardLayout'
import AppSectionPage from '@/features/dashboard/AppSectionPage'

/* PERF-1: route-level code splitting. Pages below load on demand to
   shrink the initial JS bundle. Landing + auth + DashboardLayout stay
   eager because they are first-paint surfaces. */
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'))
const ClientsListPage = lazy(() => import('@/features/clients/pages/ClientsListPage'))
const ClientNewPage = lazy(() => import('@/features/clients/pages/ClientNewPage'))
const ClientEditPage = lazy(() => import('@/features/clients/pages/ClientEditPage'))
const DealsKanbanPage = lazy(() => import('@/features/deals/pages/DealsKanbanPage'))
const DealNewPage = lazy(() => import('@/features/deals/pages/DealNewPage'))
const DealEditPage = lazy(() => import('@/features/deals/pages/DealEditPage'))
const PropertiesListPage = lazy(() => import('@/features/properties/pages/PropertiesListPage'))
const PropertyNewPage = lazy(() => import('@/features/properties/pages/PropertyNewPage'))
const PropertyEditPage = lazy(() => import('@/features/properties/pages/PropertyEditPage'))
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'))
const TasksPage = lazy(() => import('@/features/tasks/pages/TasksPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const AdminPage = lazy(() => import('@/features/admin/AdminPage'))
const IntegrationsPage = lazy(() => import('@/features/integrations/IntegrationsPage'))
const TelegramLayout = lazy(() => import('@/features/telegram/TelegramLayout'))
const TgAuthPage = lazy(() => import('@/features/telegram/TgAuthPage'))
const TgNotLinkedPage = lazy(() => import('@/features/telegram/TgNotLinkedPage'))
const TgDashboardPage = lazy(() => import('@/features/telegram/TgDashboardPage'))
const TgDealPage = lazy(() => import('@/features/telegram/TgDealPage'))
const TgClientPage = lazy(() => import('@/features/telegram/TgClientPage'))

/* eslint-disable react-refresh/only-export-components */

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Загрузка раздела"
      className="flex min-h-[50vh] items-center justify-center"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--c-accent)] border-t-transparent" />
    </div>
  )
}

function lazyRoute(element: React.ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>
}

function PrivateRoute({ children, requireVerified = false }: { children: React.ReactNode; requireVerified?: boolean }) {
  const user = useAuthStore((s) => s.user)
  const initialized = useAuthStore((s) => s.initialized)
  const verificationRequired = useAuthStore((s) => s.verificationRequired)
  if (!initialized) return null
  if (!user) return <Navigate to="/auth/login" replace />
  // AUTH-EMAIL-VERIFICATION-1 — when the gate is on, an unverified user is routed to the
  // confirm-email screen. `emailVerified === false` is explicit: legacy/persisted sessions
  // without the field (undefined) are treated as verified, so they are never gated.
  if (requireVerified && verificationRequired && user.emailVerified === false) {
    return <Navigate to="/auth/verify-pending" replace />
  }
  return <>{children}</>
}

function AdminRoute() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null)

  useEffect(() => {
    adminApi.access()
      .then(({ data }) => setIsAdmin(Boolean(data.isAdmin)))
      .catch(() => setIsAdmin(false))
  }, [])

  if (isAdmin === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--c-accent)] border-t-transparent" />
      </div>
    )
  }
  if (!isAdmin) return <Navigate to="/app/dashboard" replace />
  return <Outlet />
}

function ReportsPage() {
  return (
    <AppSectionPage
      eyebrow="Отчёты"
      title="Отчеты по выручке и конверсии"
      description="Аналитический раздел для экспорта, детализации revenue и сравнения периодов."
      primaryCta={{ label: 'Вернуться в dashboard', to: '/app/dashboard' }}
      secondaryCta={{ label: 'Открыть сделки', to: '/app/deals' }}
    />
  )
}

function HelpPage() {
  return (
    <AppSectionPage
      eyebrow="Помощь"
      title="Справка по рабочим сценариям"
      description="Справочный раздел для onboarding, быстрых подсказок и типовых сценариев менеджера."
      primaryCta={{ label: 'Открыть настройки', to: '/app/settings' }}
      secondaryCta={{ label: 'В dashboard', to: '/app/dashboard' }}
    />
  )
}

function NotificationsPage() {
  return (
    <AppSectionPage
      eyebrow="Уведомления"
      title="События и входящие сигналы"
      description="Центр уведомлений по новым лидам, задачам и статусам сделок."
      primaryCta={{ label: 'Открыть задачи', to: '/app/tasks' }}
      secondaryCta={{ label: 'В dashboard', to: '/app/dashboard' }}
    />
  )
}

export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/auth/login', element: <LoginPage /> },
  { path: '/auth/signup', element: <RegisterPage /> },
  { path: '/auth/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/auth/reset-password', element: <ResetPasswordPage /> },
  // AUTH-EMAIL-VERIFICATION-1 — public verification screens (no PrivateRoute → no loops).
  { path: '/auth/verify-pending', element: <VerifyPendingPage /> },
  { path: '/auth/verify-email', element: <VerifyEmailPage /> },
  {
    path: '/tg',
    element: lazyRoute(<TelegramLayout />),
    children: [
      // MINIAPP-WHITE-SCREEN-AUTH-ROUTE-FIX-1 — bare /tg had no index route, so the
      // TelegramLayout rendered an empty <Outlet/> = a pure white screen. Redirect to the
      // auth entry (which authenticates inside Telegram and shows a friendly fallback outside).
      { index: true, element: <Navigate to="/tg/auth" replace /> },
      { path: 'auth', element: lazyRoute(<TgAuthPage />) },
      { path: 'not-linked', element: lazyRoute(<TgNotLinkedPage />) },
      { path: 'dashboard', element: lazyRoute(<TgDashboardPage />) },
      { path: 'deals/:id', element: lazyRoute(<TgDealPage />) },
      { path: 'clients/:id', element: lazyRoute(<TgClientPage />) },
    ],
  },
  {
    path: '/admin',
    element: (
      <PrivateRoute requireVerified>
        <AdminRoute />
      </PrivateRoute>
    ),
    children: [
      { index: true, element: lazyRoute(<AdminPage />) },
    ],
  },
  {
    path: '/app',
    element: (
      <PrivateRoute requireVerified>
        <DashboardLayout />
      </PrivateRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/app/dashboard" replace /> },
      { path: 'dashboard', element: lazyRoute(<DashboardPage />) },
      { path: 'deals', element: lazyRoute(<DealsKanbanPage />) },
      { path: 'deals/new', element: lazyRoute(<DealNewPage />) },
      { path: 'deals/:id', element: lazyRoute(<DealEditPage />) },
      { path: 'dashboard/clients', element: lazyRoute(<ClientsListPage />) },
      { path: 'dashboard/clients/new', element: lazyRoute(<ClientNewPage />) },
      { path: 'clients/:id', element: lazyRoute(<ClientEditPage />) },
      { path: 'properties', element: lazyRoute(<PropertiesListPage />) },
      { path: 'properties/new', element: lazyRoute(<PropertyNewPage />) },
      { path: 'properties/:id', element: lazyRoute(<PropertyEditPage />) },
      { path: 'calendar', element: lazyRoute(<CalendarPage />) },
      { path: 'tasks', element: lazyRoute(<TasksPage />) },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'integrations', element: lazyRoute(<IntegrationsPage />) },
      { path: 'settings', element: lazyRoute(<SettingsPage />) },
      { path: 'help', element: <HelpPage /> },
      { path: 'notifications', element: <NotificationsPage /> },
    ],
  },
])
