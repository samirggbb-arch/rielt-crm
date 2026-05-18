import type { ReactNode } from 'react'

interface Props {
  icon: string | ReactNode
  title: string
  text: string
  buttonText?: string
  onButtonClick?: () => void
}

export function EmptyState({ icon, title, text, buttonText, onButtonClick }: Props) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-16 text-center">
      <div className="mb-4 text-5xl leading-none">{icon}</div>
      <h3 className="text-lg font-extrabold text-slate-800">{title}</h3>
      <p className="mt-2 max-w-xs text-sm font-medium leading-6 text-slate-500">{text}</p>
      {buttonText && onButtonClick && (
        <button
          type="button"
          onClick={onButtonClick}
          className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#2D5BFF] px-4 text-sm font-bold text-white shadow-[0_6px_16px_-4px_rgba(45,91,255,0.45)] transition hover:bg-[#234CE5]"
        >
          {buttonText}
        </button>
      )}
    </div>
  )
}
