import { useEffect, useState } from 'react'
import { telegramApi, type TelegramConnectionStatus, type TelegramLinkToken } from '@/api/telegram'
import { avitoApi } from '@/api/avito'
import type { AvitoAccountStatus } from '@/types/avito'
import { Button } from '@/components/ui/Button'

function dateTimeRu(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function Step({ index, title, text }: { index: string; title: string; text: string }) {
  return (
    <div className="flex gap-3 rounded-xl border border-slate-100 bg-white p-4">
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-xs font-extrabold text-blue-600">{index}</div>
      <div>
        <div className="text-sm font-extrabold text-slate-950">{title}</div>
        <p className="mt-1 text-sm font-medium leading-6 text-slate-500">{text}</p>
      </div>
    </div>
  )
}

export default function IntegrationsPage() {
  const [status, setStatus] = useState<TelegramConnectionStatus | null>(null)
  const [token, setToken] = useState<TelegramLinkToken | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [avitoAccount, setAvitoAccount] = useState<AvitoAccountStatus | null>(null)
  const [avitoLoading, setAvitoLoading] = useState(true)
  const [avitoConnecting, setAvitoConnecting] = useState(false)
  const [avitoDisconnecting, setAvitoDisconnecting] = useState(false)
  const [avitoImporting, setAvitoImporting] = useState(false)
  const [avitoNotice, setAvitoNotice] = useState('')
  const [avitoError, setAvitoError] = useState('')

  useEffect(() => {
    void load()
    void loadAvito()

    const params = new URLSearchParams(window.location.search)
    if (params.get('avitoConnected') === '1') {
      setAvitoNotice('Авито успешно подключён')
      window.history.replaceState({}, '', window.location.pathname)
      avitoApi.getAccount().then((res) => setAvitoAccount(res.data)).catch(() => null)
    }
    if (params.get('avitoError')) {
      setAvitoError('Не удалось подключить Авито. Попробуйте ещё раз.')
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  async function loadAvito() {
    setAvitoLoading(true)
    try {
      const res = await avitoApi.getAccount()
      setAvitoAccount(res.data)
    } catch {
      setAvitoAccount(null)
    } finally {
      setAvitoLoading(false)
    }
  }

  async function handleConnectAvito() {
    setAvitoConnecting(true)
    setAvitoError('')
    try {
      const res = await avitoApi.getOAuthUrl()
      window.location.href = res.data.url
    } catch {
      setAvitoError('Не удалось запустить подключение Авито')
      setAvitoConnecting(false)
    }
  }

  async function handleDisconnectAvito() {
    if (!confirm('Отключить Авито от аккаунта?')) return
    setAvitoDisconnecting(true)
    setAvitoError('')
    try {
      await avitoApi.disconnect()
      setAvitoAccount(null)
      setAvitoNotice('Авито отключён')
    } catch {
      setAvitoError('Не удалось отключить Авито')
    } finally {
      setAvitoDisconnecting(false)
    }
  }

  async function handleImportAvito() {
    setAvitoImporting(true)
    setAvitoError('')
    setAvitoNotice('')
    try {
      const res = await avitoApi.importItems()
      setAvitoNotice(
        res.data.importedCount > 0
          ? `Импортировано объявлений: ${res.data.importedCount}`
          : 'Авито не вернуло новых объявлений',
      )
    } catch {
      setAvitoError('Не удалось выполнить импорт с Авито')
    } finally {
      setAvitoImporting(false)
    }
  }

  async function load() {
    setLoading(true)
    try {
      setStatus(await telegramApi.status())
      setError('')
    } catch {
      setStatus({ connected: false, connection: null, botUsername: null, botUrl: null, unavailable: true })
      setError('')
    } finally {
      setLoading(false)
    }
  }

  async function createToken() {
    setSaving(true)
    setError('')
    try {
      setToken(await telegramApi.createToken())
      setNotice('Код привязки создан')
    } catch {
      setError('Не удалось создать код привязки')
    } finally {
      setSaving(false)
    }
  }

  async function revoke() {
    if (!confirm('Отвязать Telegram от аккаунта?')) return
    setSaving(true)
    setError('')
    try {
      await telegramApi.revoke()
      setToken(null)
      await load()
      setNotice('Telegram отвязан')
    } catch {
      setError('Не удалось отвязать Telegram')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F6FB] px-5 py-5 text-[13px]">
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="text-xs font-semibold text-slate-500">Интеграции / Telegram</div>
          <h1 className="mt-2 font-display text-[28px] font-extrabold tracking-normal text-slate-950">Telegram-бот</h1>
          <p className="mt-1 max-w-2xl text-sm font-medium leading-6 text-slate-500">
            Подключите бота, чтобы создавать арендных лидов из Telegram и получать задачи с показами на сегодня.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" className="h-10 px-4 text-xs" onClick={() => void load()} disabled={loading}>Обновить</Button>
          {status?.connected ? (
            <Button type="button" variant="danger" className="h-10 px-4 text-xs" loading={saving} onClick={revoke}>Отвязать</Button>
          ) : (
            <Button type="button" className="h-10 px-4 text-xs" loading={saving} onClick={createToken}>Создать код привязки</Button>
          )}
        </div>
      </div>

      {(error || notice) ? (
        <div className={`mb-4 rounded-xl border px-4 py-3 text-sm font-semibold ${error ? 'border-red-200 bg-red-50 text-red-600' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
          {error || notice}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <section className="rounded-xl border border-slate-100 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-950">Статус подключения</h2>
                <p className="mt-1 text-sm font-semibold text-slate-500">Привязка работает через одноразовый код, без пароля от CRM.</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${status?.connected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                {status?.connected ? 'Подключено' : status?.unavailable ? 'Статус недоступен' : 'Не подключено'}
              </span>
            </div>
          </div>

          <div className="p-5">
            {loading ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm font-semibold text-slate-400">Загрузка...</div>
            ) : status?.connected && status.connection ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                <div className="text-sm font-extrabold text-emerald-900">
                  {status.connection.username ? `@${status.connection.username}` : status.connection.firstName || 'Telegram подключен'}
                </div>
                <div className="mt-1 text-sm font-semibold text-emerald-700">Привязан {dateTimeRu(status.connection.linkedAt)}</div>
                <div className="mt-3 text-xs font-semibold text-emerald-700">Chat ID: {status.connection.chatId}</div>
              </div>
            ) : status?.unavailable ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="text-sm font-extrabold text-amber-800">Статус Telegram временно недоступен</div>
                <p className="mt-1 text-sm font-semibold leading-6 text-amber-700">
                  CRM работает, но сейчас не удалось проверить привязку. Попробуйте обновить статус чуть позже.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                <div className="text-sm font-extrabold text-blue-900">Telegram пока не привязан</div>
                <p className="mt-1 text-sm font-semibold leading-6 text-blue-700">
                  Создайте код, откройте бота и отправьте команду из блока ниже.
                </p>
              </div>
            )}

            {token ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-[#F8FAFF] p-4">
                <div className="text-xs font-extrabold uppercase tracking-[0.08em] text-slate-400">Команда для Telegram</div>
                <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-center">
                  <code className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm font-extrabold text-slate-950">{token.command}</code>
                  {token.botUrl ? (
                    <a href={token.botUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center rounded-lg bg-blue-600 px-4 text-xs font-extrabold text-white">
                      Открыть бота
                    </a>
                  ) : null}
                </div>
                <div className="mt-2 text-xs font-semibold text-slate-500">Код активен до {dateTimeRu(token.expiresAt)}.</div>
              </div>
            ) : null}
          </div>
        </section>

        <aside className="space-y-3">
          <Step index="1" title="Создайте код" text="Код живет 10 минут и нужен только для первой привязки аккаунта." />
          <Step index="2" title="Отправьте /start" text="Откройте бота и отправьте команду вида /start RIELT-XXXXXX." />
          <Step index="3" title="Создавайте лидов" text="Команда /lead задаст вопросы и создаст клиента, арендную сделку и задачу на созвон." />
        </aside>
      </div>

      <section className="mt-4 rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
        <h2 className="font-display text-lg font-extrabold text-slate-950">Что уже умеет бот</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            ['/lead', 'Создать арендного лида в CRM'],
            ['/today', 'Показать задачи и показы на сегодня'],
            ['/unlink', 'Отвязать Telegram от CRM через приложение'],
          ].map(([command, text]) => (
            <div key={command} className="rounded-xl border border-slate-100 bg-[#F8FAFF] p-4">
              <code className="text-sm font-extrabold text-blue-600">{command}</code>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-500">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Авито ────────────────────────────────────────────── */}
      <div className="mt-6 mb-5">
        <div className="text-xs font-semibold text-slate-500">Интеграции / Авито</div>
        <h1 className="mt-2 font-display text-[28px] font-extrabold tracking-normal text-slate-950">Авито</h1>
        <p className="mt-1 max-w-2xl text-sm font-medium leading-6 text-slate-500">
          Подключите свой аккаунт Авито — объявления будут публиковаться от вашего имени, сообщения от покупателей попадут в CRM автоматически.
        </p>
      </div>

      {(avitoError || avitoNotice) ? (
        <div className={`mb-4 rounded-xl border px-4 py-3 text-sm font-semibold ${avitoError ? 'border-red-200 bg-red-50 text-red-600' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
          {avitoError || avitoNotice}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <section className="rounded-xl border border-slate-100 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-950">Статус подключения</h2>
                <p className="mt-1 text-sm font-semibold text-slate-500">
                  Один аккаунт Авито на одного риэлтора — каждый подключает свой.
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${avitoAccount?.connected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                {avitoAccount?.connected ? 'Подключено' : 'Не подключено'}
              </span>
            </div>
          </div>

          <div className="p-5">
            {avitoLoading ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm font-semibold text-slate-400">Загрузка...</div>
            ) : avitoAccount?.connected ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                <div className="text-sm font-extrabold text-emerald-900">
                  {avitoAccount.profileName || `ID: ${avitoAccount.avitoUserId}`}
                </div>
                <div className="mt-1 text-sm font-semibold text-emerald-700">Аккаунт Авито подключён</div>
                {avitoAccount.feedToken ? (
                  <div className="mt-3 break-all text-xs font-medium text-emerald-600">
                    Feed token: {avitoAccount.feedToken}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                <div className="text-sm font-extrabold text-blue-900">Авито не подключён</div>
                <p className="mt-1 text-sm font-semibold leading-6 text-blue-700">
                  Нажмите кнопку ниже — вы перейдёте на страницу авторизации Авито и дадите разрешение CRM работать от вашего имени.
                </p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              {avitoAccount?.connected ? (
                <>
                  <Button type="button" variant="secondary" onClick={() => void handleImportAvito()} loading={avitoImporting}>
                    Импорт объявлений
                  </Button>
                  <Button type="button" variant="danger" onClick={() => void handleDisconnectAvito()} loading={avitoDisconnecting}>
                    Отключить
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={() => void handleConnectAvito()} loading={avitoConnecting}>
                  Подключить через Авито
                </Button>
              )}
            </div>
          </div>
        </section>

        <aside className="space-y-3">
          <Step index="1" title="Подключите аккаунт" text="Нажмите кнопку — вы попадёте на страницу авторизации Авито и разрешите CRM работать от вашего имени." />
          <Step index="2" title="Импортируйте объявления" text="Все активные объявления с Авито появятся в разделе Объекты с фото, ценой и адресом." />
          <Step index="3" title="Публикуйте из CRM" text="Открывайте карточку объекта и нажимайте «Опубликовать на Авито» — объявление уйдёт от вашего аккаунта." />
        </aside>
      </div>
    </div>
  )
}
