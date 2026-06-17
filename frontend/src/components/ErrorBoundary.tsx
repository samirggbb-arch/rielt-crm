import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: unknown): State {
    const message =
      error instanceof Error ? error.message : 'Неизвестная ошибка'
    return { hasError: true, message }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      // PROD-MINIAPP-BLACK-SCREEN-HOTFIX-1 — explicit full-screen background + text colors
      // (CSS vars with safe dark fallbacks) so a caught crash is READABLE in the dark
      // Telegram webview instead of rendering dark-on-dark = a blank black screen.
      return (
        <div
          className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center"
          style={{ minHeight: '100dvh', background: 'var(--bg-primary, #0f1117)', color: 'var(--text-primary, #f1f3f5)' }}
        >
          <p className="text-lg font-semibold" style={{ color: 'var(--text-primary, #f1f3f5)' }}>Что-то пошло не так</p>
          <p className="max-w-md text-sm" style={{ color: 'var(--text-secondary, #adb5bd)' }}>{this.state.message}</p>
          <button
            onClick={this.handleReload}
            className="rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors"
            style={{ background: 'var(--c-accent, #5B5DD8)' }}
          >
            Перезагрузить страницу
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
