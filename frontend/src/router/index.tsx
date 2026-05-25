import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import { adminApi } from '@/api/admin'

import LandingPage from '@/features/landing/LandingPage'
import LoginPage from '@/features/auth/pages/LoginPage'
import RegisterPage from '@/features/auth/pages/RegisterPage'
import ForgotPasswordPage from '@/features/auth/pages/ForgotPasswordPage'
import ResetPasswordPage from '@/features/auth/pages/ResetPasswordPage'
import DashboardLayout from '@/components/layout/DashboardLayout'
import DashboardPage from '@/features/dashboard/DashboardPage'
import AppSectionPage from '@/features/dashboard/AppSectionPage'
import ClientsListPage from '@/features/clients/pages/ClientsListPage'
import ClientNewPage from '@/features/clients/pages/ClientNewPage'
import ClientEditPage from '@/features/clients/pages/ClientEditPage'
import DealsKanbanPage from '@/features/deals/pages/DealsKanbanPage'
import DealNewPage from '@/features/deals/pages/DealNewPage'
import DealEditPage from '@/features/deals/pages/DealEditPage'
import PropertiesListPage from '@/features/properties/pages/PropertiesListPage'
import PropertyNewPage from '@/features/properties/pages/PropertyNewPage'
import PropertyEditPage from '@/features/properties/pages/PropertyEditPage'
import CalendarPage from '@/features/calendar/CalendarPage'
import TasksPage from '@/features/tasks/pages/TasksPage'
import SettingsPage from '@/features/settings/SettingsPage'
import AdminPage from '@/features/admin/AdminPage'
import IntegrationsPage from '@/features/integrations/IntegrationsPage'
import TelegramLayout from '@/features/telegram/TelegramLayout'
import TgAuthPage from '@/features/telegram/TgAuthPage'
import TgNotLinkedPage from '@/features/telegram/TgNotLinkedPage'
import TgDashboardPage from '@/features/telegram/TgDashboardPage'
import TgDealPage from '@/features/telegram/TgDealPage'
import TgClientPage from '@/features/telegram/TgClientPage'

/* eslint-disable react-refresh/only-export-components */

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const initialized = useAuthStore((s) => s.initialized)
  if (!initialized) return null
  return user ? <>{children}</> : <Navigate to="/auth/login" replace />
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
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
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
  {
    path: '/tg',
    element: <TelegramLayout />,
    children: [
      { path: 'auth', element: <TgAuthPage /> },
      { path: 'not-linked', element: <TgNotLinkedPage /> },
      { path: 'dashboard', element: <TgDashboardPage /> },
      { path: 'deals/:id', element: <TgDealPage /> },
      { path: 'clients/:id', element: <TgClientPage /> },
    ],
  },
  {
    path: '/admin',
    element: (
      <PrivateRoute>
        <AdminRoute />
      </PrivateRoute>
    ),
    children: [
      { index: true, element: <AdminPage /> },
    ],
  },
  {
    path: '/app',
    element: (
      <PrivateRoute>
        <DashboardLayout />
      </PrivateRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/app/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'deals', element: <DealsKanbanPage /> },
      { path: 'deals/new', element: <DealNewPage /> },
      { path: 'deals/:id', element: <DealEditPage /> },
      { path: 'dashboard/clients', element: <ClientsListPage /> },
      { path: 'dashboard/clients/new', element: <ClientNewPage /> },
      { path: 'clients/:id', element: <ClientEditPage /> },
      { path: 'properties', element: <PropertiesListPage /> },
      { path: 'properties/new', element: <PropertyNewPage /> },
      { path: 'properties/:id', element: <PropertyEditPage /> },
      { path: 'calendar', element: <CalendarPage /> },
      { path: 'tasks', element: <TasksPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'integrations', element: <IntegrationsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'help', element: <HelpPage /> },
      { path: 'notifications', element: <NotificationsPage /> },
    ],
  },
])
