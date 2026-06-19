import { useEffect, useMemo, useState } from 'react'
import { telegramApi, type TelegramConnectionStatus, type TelegramLinkToken } from '@/api/telegram'
import { avitoApi } from '@/api/avito'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  InsightBanner,
  AiCoinExplain,
  ConfirmDialog,
} from '@/components/comisio'
import type { AvitoAccountStatus } from '@/types/avito'

function dateTimeRu(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

function TelegramLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.24 3.64 11.95c-.88-.25-.89-.86.2-1.3L19.83 4.6c.73-.33 1.43.18 1.15 1.3l-3.26 15.32c-.19.91-.74 1.13-1.5.71L12.5 17.7l-1.99 1.93c-.23.23-.42.42-.86.42z" />
    </svg>
  )
}

function AvitoLogo() {
  return (
    <span style={{ fontSize: 16, fontWeight: 900, letterSpacing: '-0.04em' }}>A</span>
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
  const [pendingConfirm, setPendingConfirm] = useState<'avito' | 'telegram' | null>(null)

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

  function handleDisconnectAvito() {
    setPendingConfirm('avito')
  }

  async function confirmDisconnectAvito() {
    setAvitoDisconnecting(true)
    setAvitoError('')
    try {
      await avitoApi.disconnect()
      setAvitoAccount(null)
      setAvitoNotice('Авито отключён')
      setPendingConfirm(null)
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

  function revoke() {
    setPendingConfirm('telegram')
  }

  async function confirmRevokeTelegram() {
    setSaving(true)
    setError('')
    try {
      await telegramApi.revoke()
      setToken(null)
      await load()
      setNotice('Telegram отвязан')
      setPendingConfirm(null)
    } catch {
      setError('Не удалось отвязать Telegram')
    } finally {
      setSaving(false)
    }
  }

  function refreshAll() {
    void load()
    void loadAvito()
  }

  const tgConnected = Boolean(status?.connected)
  const tgWarning = !tgConnected && Boolean(status?.unavailable)
  const avConnected = Boolean(avitoAccount?.connected)

  const stats = useMemo(() => {
    const connected = (tgConnected ? 1 : 0) + (avConnected ? 1 : 0)
    const totalReal = 2 // Telegram, Avito
    const leadSources = (tgConnected ? 1 : 0) + (avConnected ? 1 : 0)
    const warnings = tgWarning ? 1 : 0
    const needAttention = warnings + (totalReal - connected - warnings)
    return { connected, totalReal, leadSources, warnings, needAttention }
  }, [tgConnected, avConnected, tgWarning])

  const aiText = stats.connected === 0
    ? 'Подключите Telegram и Авито — заявки попадут в CRM автоматически'
    : stats.connected < stats.totalReal
      ? `Подключено ${stats.connected} из ${stats.totalReal} — добавьте остальные каналы лидов`
      : 'Все ключевые каналы подключены — лиды поступают автоматически'

  return (
    <div className="in-page">
      {/* ── Page head ── */}
      <PageHead
        crumbs="CRM › Интеграции"
        title="Интеграции"
        subtitle="Подключайте источники лидов, мессенджеры и сервисы автоматизации."
        actions={
          <GlassControlCluster>
            <button
              type="button"
              onClick={refreshAll}
              className="dk-icon-btn"
              title="Обновить статусы"
              disabled={loading || avitoLoading}
            >
              <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
            </button>
            {tgConnected ? (
              <button
                type="button"
                onClick={revoke}
                className="dk-icon-btn"
                title="Отвязать Telegram"
                disabled={saving}
              >
                <Icon><path d="M18 6 6 18M6 6l12 12" /></Icon>
              </button>
            ) : null}
            <button
              type="button"
              onClick={tgConnected ? () => document.getElementById('int-telegram')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : createToken}
              className="dk-primary-btn"
              disabled={saving}
            >
              <Icon><path d="M12 5v14M5 12h14" /></Icon>
              {tgConnected ? 'К Telegram' : 'Подключить Telegram'}
            </button>
          </GlassControlCluster>
        }
      />

      {/* ── KPI strip ── */}
      <KpiStrip>
        <KpiCube
          label="Подключено"
          value={stats.connected}
          unit={`/ ${stats.totalReal}`}
          delta="активных интеграций"
        />
        <KpiCube
          label="Источники лидов"
          value={stats.leadSources > 0 ? stats.leadSources : '—'}
          delta={stats.leadSources > 0 ? 'каналов работает' : 'нет подключённых'}
        />
        <KpiCube
          label="Автоматизация"
          value={tgConnected ? 'TG' : '—'}
          delta={tgConnected ? 'бот принимает /lead' : 'нет автозахвата'}
        />
        <KpiCube
          label="Требуют внимания"
          value={stats.needAttention > 0 ? stats.needAttention : '—'}
          delta={stats.warnings > 0 ? 'есть предупреждения' : stats.needAttention > 0 ? 'не подключены' : 'всё в норме'}
        />
      </KpiStrip>

      {/* ── AI banner ── */}
      <InsightBanner
        actions={
          <>
            {!tgConnected ? (
              <button
                type="button"
                className="dk-ai-pill"
                onClick={() => document.getElementById('int-telegram')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                Telegram →
              </button>
            ) : null}
            {!avConnected ? (
              <button
                type="button"
                className="dk-ai-pill"
                onClick={() => document.getElementById('int-avito')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                Авито →
              </button>
            ) : null}
          </>
        }
      >
        {aiText}
      </InsightBanner>

      {/* ── Inline banners ── */}
      {(error || notice) ? (
        <div className={`cl-notice ${error ? 'cl-notice-err' : 'cl-notice-ok'}`}>
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => { setError(''); setNotice('') }}
            style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      ) : null}
      {(avitoError || avitoNotice) ? (
        <div className={`cl-notice ${avitoError ? 'cl-notice-err' : 'cl-notice-ok'}`}>
          <span>{avitoError || avitoNotice}</span>
          <button
            type="button"
            onClick={() => { setAvitoError(''); setAvitoNotice('') }}
            style={{ opacity: 0.65, fontSize: 12, cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      ) : null}

      <main className="in-main">
        {/* ── Мессенджеры ── */}
        <section className="in-section" id="int-telegram">
          <div className="in-section-head">
            <span className="in-section-title">Мессенджеры</span>
            <span className="in-section-meta">{tgConnected ? '1 подключено' : 'нет подключений'}</span>
          </div>

          <div className="in-grid">
            <article className={`in-card ${tgConnected ? 'is-connected' : tgWarning ? 'is-warning' : 'is-idle'}`}>
              <div className="in-card-head">
                <div className="in-logo tg" aria-hidden="true"><TelegramLogo /></div>
                <div className="in-card-info">
                  <div className="in-name">Telegram</div>
                  <div className="in-category">Мессенджер · лиды</div>
                </div>
                <span className={`in-status ${tgConnected ? 'is-connected' : tgWarning ? 'is-warning' : 'is-idle'}`}>
                  <span className="in-dot" />
                  {tgConnected ? 'Подключено' : tgWarning ? 'Недоступно' : 'Не подключено'}
                </span>
              </div>

              <p className="in-desc">
                Telegram-бот помогает разобрать заявки, объекты и задачи прямо из сообщений.
                Бот принимает /lead — создаёт клиента, арендную сделку и задачу на созвон.
                Команда /today показывает задачи и показы на сегодня.
                Быстрый разбор без ИИ — бесплатный; ИИ-коины списываются только при реальном ИИ-анализе.
              </p>

              {loading ? (
                <div className="in-info is-idle">Проверяем статус…</div>
              ) : tgConnected && status?.connection ? (
                <div className="in-info is-connected">
                  <div className="in-info-title">
                    {status.connection.username ? `@${status.connection.username}` : status.connection.firstName || 'Telegram подключён'}
                  </div>
                  <div>Привязан {dateTimeRu(status.connection.linkedAt)}</div>
                  <div className="in-info-meta">Chat ID: {status.connection.chatId}</div>
                </div>
              ) : tgWarning ? (
                <div className="in-info is-warning">
                  <div className="in-info-title">Статус временно недоступен</div>
                  <div>CRM работает, но проверить привязку не удалось. Попробуйте обновить статус позже.</div>
                </div>
              ) : (
                <div className="in-info is-idle">
                  <div className="in-info-title">Telegram пока не привязан</div>
                  <div>Создайте код, откройте бота и отправьте команду /start.</div>
                </div>
              )}

              {token ? (
                <div className="in-token">
                  <span className="in-token-label">Команда для Telegram</span>
                  <div className="in-token-row">
                    <code className="in-token-code">{token.command}</code>
                    {token.botUrl ? (
                      <a href={token.botUrl} target="_blank" rel="noreferrer" className="in-btn success">
                        Открыть бота
                      </a>
                    ) : null}
                  </div>
                  <span className="in-token-expires">Код активен до {dateTimeRu(token.expiresAt)}.</span>
                </div>
              ) : null}

              <div>
                <div className="in-sub-title">Команды бота</div>
                <div className="in-cmds">
                  {[
                    ['/lead', 'Арендный лид в CRM'],
                    ['/today', 'Задачи и показы на сегодня'],
                    ['/unlink', 'Отвязать через приложение'],
                  ].map(([cmd, txt]) => (
                    <div key={cmd} className="in-cmd">
                      <code>{cmd}</code>
                      <span className="in-cmd-text">{txt}</span>
                    </div>
                  ))}
                </div>
              </div>

              <AiCoinExplain />

              <div className="in-actions">
                {tgConnected ? (
                  <button type="button" className="in-btn danger" onClick={revoke} disabled={saving}>
                    Отвязать
                  </button>
                ) : (
                  <button type="button" className="in-btn primary" onClick={createToken} disabled={saving || loading}>
                    {saving ? 'Создаём…' : 'Создать код привязки'}
                  </button>
                )}
                <button type="button" className="in-btn" onClick={() => void load()} disabled={loading}>
                  Обновить
                </button>
              </div>
            </article>
          </div>
        </section>

        {/* ── Порталы ── */}
        <section className="in-section" id="int-avito">
          <div className="in-section-head">
            <span className="in-section-title">Порталы недвижимости</span>
            <span className="in-section-meta">{avConnected ? '1 подключено' : 'нет подключений'}</span>
          </div>

          <div className="in-grid">
            <article className={`in-card ${avConnected ? 'is-connected' : 'is-idle'}`}>
              <div className="in-card-head">
                <div className="in-logo av" aria-hidden="true"><AvitoLogo /></div>
                <div className="in-card-info">
                  <div className="in-name">Авито</div>
                  <div className="in-category">Портал · объявления · лиды</div>
                </div>
                <span className={`in-status ${avConnected ? 'is-connected' : 'is-idle'}`}>
                  <span className="in-dot" />
                  {avConnected ? 'Подключено' : 'Не подключено'}
                </span>
              </div>

              <p className="in-desc">
                Подключите аккаунт через OAuth — объявления публикуются от вашего имени,
                сообщения от покупателей попадают в CRM.
              </p>

              {avitoLoading ? (
                <div className="in-info is-idle">Проверяем статус…</div>
              ) : avConnected ? (
                <div className="in-info is-connected">
                  <div className="in-info-title">
                    {avitoAccount?.profileName || `ID: ${avitoAccount?.avitoUserId}`}
                  </div>
                  <div>Аккаунт Авито подключён</div>
                  {avitoAccount?.feedToken ? (
                    <div className="in-info-meta">Feed token: {avitoAccount.feedToken}</div>
                  ) : null}
                </div>
              ) : (
                <div className="in-info is-idle">
                  <div className="in-info-title">Авито не подключён</div>
                  <div>Нажмите «Подключить» — перейдёте на авторизацию Авито и разрешите CRM работу от вашего имени.</div>
                </div>
              )}

              <div className="in-actions">
                {avConnected ? (
                  <>
                    <button
                      type="button"
                      className="in-btn primary"
                      onClick={() => void handleImportAvito()}
                      disabled={avitoImporting}
                    >
                      {avitoImporting ? 'Импорт…' : 'Импорт объявлений'}
                    </button>
                    <button
                      type="button"
                      className="in-btn danger"
                      onClick={handleDisconnectAvito}
                      disabled={avitoDisconnecting}
                    >
                      {avitoDisconnecting ? 'Отключаем…' : 'Отключить'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="in-btn primary"
                    onClick={() => void handleConnectAvito()}
                    disabled={avitoConnecting}
                  >
                    {avitoConnecting ? 'Открываем Авито…' : 'Подключить через Авито'}
                  </button>
                )}
                <button type="button" className="in-btn" onClick={() => void loadAvito()} disabled={avitoLoading}>
                  Обновить
                </button>
              </div>
            </article>
          </div>
        </section>
      </main>
      <ConfirmDialog
        open={pendingConfirm !== null}
        title={pendingConfirm === 'avito' ? 'Отключить Авито?' : pendingConfirm === 'telegram' ? 'Отвязать Telegram?' : ''}
        description={
          pendingConfirm === 'avito'
            ? 'Импорт объявлений и публикации остановятся. Подключить заново можно в любой момент.'
            : pendingConfirm === 'telegram'
              ? 'Бот перестанет принимать заявки и команды от вашего аккаунта. Подключить заново можно через код привязки.'
              : ''
        }
        tone="danger"
        confirmLabel={pendingConfirm === 'avito' ? 'Отключить' : 'Отвязать'}
        onConfirm={() => {
          if (pendingConfirm === 'avito') void confirmDisconnectAvito()
          else if (pendingConfirm === 'telegram') void confirmRevokeTelegram()
        }}
        onCancel={() => setPendingConfirm(null)}
        loading={pendingConfirm === 'avito' ? avitoDisconnecting : pendingConfirm === 'telegram' ? saving : false}
      />
    </div>
  )
}
