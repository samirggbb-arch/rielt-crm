import { useState } from 'react'
import { useAdminUserTelegramLogs } from '@/hooks/useResources'

// TELEGRAM-INBOX-EVENT-LOG-1 — read-only per-user Telegram inbound logs (operational/
// debug). No editing, no delete, no charts.
// FRONTEND-SWR-DATA-LAYER-1 — cached-first via SWR: revisiting the same user shows
// cached logs instantly; filters keep previous data while the new query revalidates.

const HANDLER_OPTIONS = ['', 'text_to_task', 'text_to_lead', 'add_note', 'create_showing', 'update_client', 'ai_fallback', 'callback_confirm', 'callback_cancel', 'ignored']
const ROUTE_OPTIONS = ['', 'draft_created', 'clarification_sent', 'ambiguity_shown', 'ai_fallback_used', 'crm_write_requested', 'handled', 'ignored', 'failed']

function fmt(date: string) {
  try { return new Date(date).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) } catch { return date }
}

export default function AdminTelegramLogsSection({ userId }: { userId: string }) {
  const [handler, setHandler] = useState('')
  const [routeResult, setRouteResult] = useState('')

  // SWR: cached-first. `isLoading` = first load (no cache); `isValidating` = background refresh.
  const { items: rows, telegramLinked, isLoading, isValidating, error, refresh } = useAdminUserTelegramLogs(userId, {
    page: 1,
    limit: 20,
    handler: handler || undefined,
    routeResult: routeResult || undefined,
  })

  return (
    <div className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-400">Telegram-логи</div>
        {isValidating && !isLoading && <span className="text-[10px] font-medium text-slate-400">обновление…</span>}
        <button
          type="button"
          onClick={() => void refresh()}
          className="ml-auto rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
        >
          Обновить
        </button>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <select value={handler} onChange={(e) => setHandler(e.target.value)} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700">
          {HANDLER_OPTIONS.map((h) => <option key={h} value={h}>{h || 'все обработчики'}</option>)}
        </select>
        <select value={routeResult} onChange={(e) => setRouteResult(e.target.value)} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700">
          {ROUTE_OPTIONS.map((r) => <option key={r} value={r}>{r || 'все результаты'}</option>)}
        </select>
      </div>

      {isLoading && rows.length === 0 ? (
        <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
      ) : error && rows.length === 0 ? (
        <p className="text-xs font-medium text-rose-500">Не удалось загрузить Telegram-логи</p>
      ) : rows.length === 0 ? (
        <p className="text-xs font-medium text-slate-400">
          {telegramLinked === false && !handler && !routeResult
            ? 'Нет Telegram-связки для этого пользователя'
            : 'Нет записей'}
        </p>
      ) : (
        <div className="space-y-1">
          {rows.map((row) => (
            <div key={row.id} className="rounded-lg px-3 py-2 text-xs hover:bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">{row.eventType}</span>
                <span className="flex-1 truncate font-medium text-slate-700">{row.textPreview || '—'}</span>
                <span className="shrink-0 text-slate-400">{fmt(row.createdAt)}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                {row.handler && <span>обработчик: <b className="text-slate-600">{row.handler}</b></span>}
                {row.routeResult && <span>результат: <b className="text-slate-600">{row.routeResult}</b></span>}
                {row.draftId && <span>draft: {row.draftId}</span>}
                {row.crmEntityType && <span>{row.crmEntityType}{row.crmEntityId ? `:${row.crmEntityId}` : ''}</span>}
                {row.errorCode && <span className="text-rose-500">ошибка: {row.errorCode}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
