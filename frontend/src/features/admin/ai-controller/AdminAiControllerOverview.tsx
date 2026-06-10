// ADMIN-AI-CONTROLLER-SHELL-1 — AI Controller → Overview (read-only).
//
// Pure presentation. Makes NO API call and NO provider call — visiting this tab
// is completely read-only. It explains the AI safety model and indexes the
// sub-sections; live data lives in the reused Runtime/Finance tabs.

function SafetyRow({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="text-[13px] font-semibold text-slate-900">{title}</div>
      <div className="mt-0.5 text-[12px] leading-snug text-slate-600">{body}</div>
    </div>
  )
}

function IndexRow({ name, where, status }: { name: string; where: string; status: 'now' | 'soon' }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-white px-3 py-2">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-slate-900">{name}</div>
        <div className="truncate text-[11.5px] text-slate-500">{where}</div>
      </div>
      <span
        className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
          status === 'now' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
        }`}
      >
        {status === 'now' ? 'доступно' : 'скоро'}
      </span>
    </div>
  )
}

export default function AdminAiControllerOverview() {
  return (
    <div className="space-y-5">
      {/* Safety model */}
      <section>
        <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Модель безопасности AI</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <SafetyRow
            title="Hard env / Coolify — верхний выключатель"
            body="AI_RUNTIME_ENABLED и AI_RUNTIME_WORKER_ENABLED задаются в инфраструктуре. Это жёсткий предел — админ-панель не может его обойти."
          />
          <SafetyRow
            title="Soft-контроли только СУЖАЮТ доступ"
            body="Админ может выключить создание задач или поставить воркер на паузу, но не может включить AI, если hard env выключен. Эффект = hardEnv && soft && !emergencyStop."
          />
          <SafetyRow
            title="Аварийная остановка"
            body="Emergency stop одновременно блокирует создание новых задач и обработку воркером. Задачи в очереди остаются в очереди; провайдер не вызывается."
          />
          <SafetyRow
            title="Чтение безопасно"
            body="Открытие AI Controller только читает данные. Вызовов провайдера при загрузке страницы нет; списаний нет. Опасные действия требуют явного клика и подтверждения."
          />
        </div>
      </section>

      {/* Sub-section index — honest status, no fake data */}
      <section>
        <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Разделы AI Controller</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <IndexRow name="Runtime Controls" where="Soft runtime/worker + emergency stop · вкладка «Runtime и очередь»" status="now" />
          <IndexRow name="Queue / Jobs" where="Очередь, задачи, retry/cancel · вкладка «Runtime и очередь»" status="now" />
          <IndexRow name="Provider Budget" where="Статус бюджета провайдера · вкладка «Runtime и очередь»" status="now" />
          <IndexRow name="Finance / Usage" where="Расходы и использование AI · вкладка «Финансы»" status="now" />
          <IndexRow name="Insights" where="Кэш AI-инсайтов (просмотр) · планируется" status="soon" />
          <IndexRow name="Models / Policies" where="Модель per taskType/tariff/user · планируется" status="soon" />
          <IndexRow name="User AI Policies" where="Доступ/лимиты/блок per user · планируется" status="soon" />
          <IndexRow name="Prompt Policies" where="Версионирование промптов · планируется" status="soon" />
          <IndexRow name="Audit" where="Журнал AI-действий админа · планируется" status="soon" />
          <IndexRow name="Rollout / Smoke" where="Статус выката и smoke · планируется" status="soon" />
        </div>
        <p className="mt-2 text-[11.5px] text-slate-400">
          Каноничная архитектура: ai-workspace/architecture/ai-controller-architecture.md
        </p>
      </section>
    </div>
  )
}
