import { useEffect, useState } from 'react'
import { adminApi } from '@/api/admin'
import { getApiErrorMessage } from '@/api/errors'
import type { AdminAiProviderConfig, AdminAiProviderPatch } from '@/types/admin'

// ADMIN-AI-PROVIDER-CONTROL-1 — admin AI provider/model/cost/limit control. Shows key STATUS
// (configured/missing) and capability — never an API key. Voice-capable provider = openai only.

const USE_CASE_LABELS: Record<string, string> = {
  voice_transcription: 'Распознавание голоса',
  lead_parse: 'Разбор лида (текст)',
  task_parse: 'Разбор задачи (текст)',
  message_reply: 'Ответ-черновик (текст)',
}

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'muted'; children: React.ReactNode }) {
  const cls = tone === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : tone === 'warn' ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-slate-50 text-slate-500 border-slate-200'
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>
}

export default function AdminAiProvidersSection() {
  const [rows, setRows] = useState<AdminAiProviderConfig[]>([])
  const [providerOptions, setProviderOptions] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [edits, setEdits] = useState<Record<string, AdminAiProviderPatch>>({})
  const [busyUseCase, setBusyUseCase] = useState('')
  const [testMsg, setTestMsg] = useState<Record<string, string>>({})

  function load() {
    setLoading(true)
    adminApi.listAiProviders()
      .then(({ data }) => { setRows(data.providers); setProviderOptions(data.providerOptions); setError('') })
      .catch((e) => setError(getApiErrorMessage(e, 'Не удалось загрузить AI-провайдеров')))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  function patchOf(r: AdminAiProviderConfig): AdminAiProviderPatch {
    return edits[r.useCase] ?? {}
  }
  function setField(useCase: string, field: keyof AdminAiProviderPatch, value: unknown) {
    setEdits((prev) => ({ ...prev, [useCase]: { ...prev[useCase], [field]: value } }))
  }

  async function save(r: AdminAiProviderConfig) {
    // ADMIN-AI-PROVIDER-SAVE-DEFAULT-FIX-1 — always persist the FULL current effective values
    // (edits overlaid on the resolved row) so Save materialises a DB override row even when the
    // values equal the env defaults. (Previously only the changed diff was sent, so a no-op Save
    // on an env-default row sent nothing and never created a row.)
    const e = patchOf(r)
    const payload: AdminAiProviderPatch = {
      provider: (e.provider as string) ?? r.provider,
      model: e.model !== undefined ? (e.model as string | null) : r.model,
      enabled: (e.enabled as boolean) ?? r.enabled,
    }
    if (r.useCase === 'voice_transcription') {
      payload.pricePerMinuteUsd = e.pricePerMinuteUsd !== undefined ? (e.pricePerMinuteUsd as number | null) : r.pricePerMinuteUsd
      payload.usdRubRate = e.usdRubRate !== undefined ? (e.usdRubRate as number | null) : r.usdRubRate
      payload.maxDurationSec = e.maxDurationSec !== undefined ? (e.maxDurationSec as number | null) : r.maxDurationSec
      payload.maxBytes = e.maxBytes !== undefined ? (e.maxBytes as number | null) : r.maxBytes
    }
    setBusyUseCase(r.useCase)
    try {
      await adminApi.updateAiProvider(r.useCase, payload)
      setEdits((prev) => { const n = { ...prev }; delete n[r.useCase]; return n })
      load()
    } catch (err) {
      setError(getApiErrorMessage(err, 'Не удалось сохранить'))
    } finally {
      setBusyUseCase('')
    }
  }

  async function test(r: AdminAiProviderConfig) {
    const provider = (patchOf(r).provider as string) ?? r.provider
    try {
      const { data } = r.useCase === 'voice_transcription'
        ? await adminApi.testAiVoiceCapability(provider)
        : await adminApi.testAiProvider(provider)
      setTestMsg((prev) => ({ ...prev, [r.useCase]: data.message }))
    } catch (e) {
      setTestMsg((prev) => ({ ...prev, [r.useCase]: getApiErrorMessage(e, 'Проверка не удалась') }))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">AI-провайдеры</h2>
          <p className="text-sm text-slate-500">Выбор провайдера/модели/стоимости/лимитов. Ключи задаются в env — здесь не хранятся.</p>
        </div>
        <button type="button" onClick={load} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300">Обновить</button>
      </div>

      {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div> : null}
      {loading ? <div className="text-sm text-slate-500">Загрузка…</div> : null}

      {rows.map((r) => {
        const p = patchOf(r)
        const provider = (p.provider as string) ?? r.provider
        const dirty = Object.keys(p).length > 0
        const isVoice = r.useCase === 'voice_transcription'
        return (
          <div key={r.useCase} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-800">{USE_CASE_LABELS[r.useCase] ?? r.useCase}</div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={r.source === 'db' ? 'ok' : 'muted'}>{r.source === 'db' ? 'из БД' : 'env по умолчанию'}</Badge>
                <Badge tone={r.keyStatus === 'configured' ? 'ok' : r.keyStatus === 'missing' ? 'warn' : 'muted'}>
                  ключ: {r.keyStatus === 'configured' ? 'настроен' : r.keyStatus === 'missing' ? 'отсутствует' : '—'}
                </Badge>
                <Badge tone={r.capabilitySupported ? 'ok' : 'warn'}>
                  {r.capabilitySupported ? 'поддерживается' : 'не поддерживает этот тип'}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-medium text-slate-600">Провайдер
                <select value={provider} onChange={(e) => setField(r.useCase, 'provider', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm">
                  {providerOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">Модель
                <input value={(p.model as string) ?? r.model ?? ''} onChange={(e) => setField(r.useCase, 'model', e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" placeholder="whisper-1 / claude-…" />
              </label>
              <label className="flex items-center gap-2 self-end text-xs font-medium text-slate-600">
                <input type="checkbox" checked={(p.enabled as boolean) ?? r.enabled} onChange={(e) => setField(r.useCase, 'enabled', e.target.checked)} />
                Включён
              </label>
              {isVoice ? (
                <>
                  <label className="text-xs font-medium text-slate-600">USD / мин
                    <input type="number" step="0.0001" value={(p.pricePerMinuteUsd as number) ?? r.pricePerMinuteUsd ?? ''}
                      onChange={(e) => setField(r.useCase, 'pricePerMinuteUsd', e.target.value === '' ? null : Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                  </label>
                  <label className="text-xs font-medium text-slate-600">Курс USD→RUB
                    <input type="number" step="0.01" value={(p.usdRubRate as number) ?? r.usdRubRate}
                      onChange={(e) => setField(r.useCase, 'usdRubRate', e.target.value === '' ? null : Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                  </label>
                  <label className="text-xs font-medium text-slate-600">Макс. сек
                    <input type="number" value={(p.maxDurationSec as number) ?? r.maxDurationSec ?? ''}
                      onChange={(e) => setField(r.useCase, 'maxDurationSec', e.target.value === '' ? null : Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                  </label>
                  <label className="text-xs font-medium text-slate-600">Макс. байт
                    <input type="number" value={(p.maxBytes as number) ?? r.maxBytes ?? ''}
                      onChange={(e) => setField(r.useCase, 'maxBytes', e.target.value === '' ? null : Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                  </label>
                </>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
              {r.lastSuccessAt ? <span>последний успех: {new Date(r.lastSuccessAt).toLocaleString('ru')}</span> : null}
              {r.lastErrorAt ? <span className="text-rose-500">последняя ошибка: {r.lastErrorClass} ({new Date(r.lastErrorAt).toLocaleString('ru')})</span> : null}
              {testMsg[r.useCase] ? <span className="text-slate-700">{testMsg[r.useCase]}</span> : null}
            </div>

            <div className="mt-3 flex items-center gap-2">
              {/* Always enabled (except while saving): saving materialises a DB override row even
                  when values equal the env defaults — ADMIN-AI-PROVIDER-SAVE-DEFAULT-FIX-1. */}
              <button type="button" onClick={() => save(r)} disabled={busyUseCase === r.useCase}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">
                {busyUseCase === r.useCase ? 'Сохранение…' : dirty ? 'Сохранить изменения' : r.source === 'env_default' ? 'Сохранить (в БД)' : 'Сохранить'}
              </button>
              <button type="button" onClick={() => test(r)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-300">
                Проверить
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
