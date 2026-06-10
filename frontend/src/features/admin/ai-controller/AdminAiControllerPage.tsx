import { useState } from 'react'
import AdminAiRuntimeSection from '../AdminAiRuntimeSection'
import AdminAiFinanceSection from '../AdminAiFinanceSection'
import AdminAiControllerOverview from './AdminAiControllerOverview'

// ADMIN-AI-CONTROLLER-SHELL-1 — the centralized "AI Controller" admin shell.
//
// This is a thin COMPOSITION shell: it reuses the existing admin AI surfaces
// (AdminAiRuntimeSection = soft runtime controls + queue/jobs + provider budget;
// AdminAiFinanceSection = finance/usage) under one tabbed home, and adds an
// Overview (safety model + section index) and a Roadmap of planned sub-sections.
//
// Architecture notes (kept intentionally simple + reversible):
//   - No business logic lives here — each tab mounts an existing component.
//   - Tab content mounts ONLY when its tab is active, so opening the page (default
//     Overview) issues NO data fetch and NO provider call. Reused sections fetch
//     their own admin GETs lazily when their tab is opened (same as before).
//   - No backend/API change; existing Admin AI Runtime / AI Finance routes keep
//     working unchanged. Canonical plan: ai-controller-architecture.md.

type ControllerTab = 'overview' | 'runtime' | 'finance' | 'roadmap'

const TABS: { id: ControllerTab; label: string }[] = [
  { id: 'overview', label: 'Обзор' },
  { id: 'runtime', label: 'Runtime и очередь' },
  { id: 'finance', label: 'Финансы' },
  { id: 'roadmap', label: 'Дорожная карта' },
]

// Planned sub-sections — visual placeholders only (NOT fake functionality).
const ROADMAP: { name: string; body: string }[] = [
  { name: 'Model Policies', body: 'Выбор модели per taskType / tariff / user, фолбэки, бюджет качества.' },
  { name: 'User AI Policies', body: 'Доступ к AI, лимиты и блокировки на уровне пользователя/тарифа.' },
  { name: 'Prompt Policies', body: 'Версионирование и управление промптами per taskType (без показа промптов в UI).' },
  { name: 'AI Finance / Margin', body: 'Маржа: стоимость провайдера против выручки в кредитах.' },
  { name: 'Audit', body: 'Журнал AI-действий админа (например, ai_runtime_controls_updated).' },
  { name: 'Rollout / Smoke', body: 'Статус выката в прод и результаты smoke по чеклисту.' },
]

function ComingSoonCard({ name, body }: { name: string; body: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] font-semibold text-slate-700">{name}</div>
        <span className="shrink-0 rounded-md bg-slate-200 px-2 py-0.5 text-[10.5px] font-semibold text-slate-500">скоро</span>
      </div>
      <div className="mt-1 text-[12px] leading-snug text-slate-500">{body}</div>
    </div>
  )
}

export default function AdminAiControllerPage({ onOpenUser }: { onOpenUser?: (userId: string) => void }) {
  const [tab, setTab] = useState<ControllerTab>('overview')

  return (
    <div className="space-y-4">
      {/* Title + subtitle */}
      <div>
        <h2 className="text-[18px] font-bold tracking-[-0.01em] text-slate-950">AI Controller</h2>
        <p className="mt-0.5 text-[12.5px] text-slate-500">
          Центральная панель управления AI: runtime, очередь задач, расходы и (в будущем) политики моделей,
          пользователей и промптов. Чтение безопасно — вызовов провайдера при загрузке нет.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`-mb-px rounded-t-lg border-b-2 px-3 py-2 text-[13px] font-medium transition ${
              tab === t.id
                ? 'border-rose-500 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content — mounted only when active (lazy fetch, read-only on open) */}
      {tab === 'overview' ? <AdminAiControllerOverview /> : null}
      {tab === 'runtime' ? <AdminAiRuntimeSection /> : null}
      {tab === 'finance' ? <AdminAiFinanceSection onOpenUser={onOpenUser} /> : null}
      {tab === 'roadmap' ? (
        <div className="space-y-3">
          <p className="text-[12.5px] text-slate-500">
            Планируемые разделы AI Controller. Это визуальные заглушки — функциональность ещё не реализована.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ROADMAP.map((r) => (
              <ComingSoonCard key={r.name} name={r.name} body={r.body} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
