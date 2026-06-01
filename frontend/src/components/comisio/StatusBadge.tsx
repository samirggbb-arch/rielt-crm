import type { CSSProperties, ReactNode } from 'react'

export type StatusBadgeTone =
  | 'slate'
  | 'accent'
  | 'cyan'
  | 'green'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'indigo'
  | 'ai'

interface StatusBadgeProps {
  children: ReactNode
  tone?: StatusBadgeTone
  /** Pre-built `cm-tone-*` (or other) class string. Wins over `tone` if set. */
  toneClass?: string
  size?: 'sm' | 'md'
  className?: string
  title?: string
  style?: CSSProperties
  as?: 'span' | 'div'
}

const TONE_CLASS: Record<StatusBadgeTone, string> = {
  slate:   'cm-tone-slate',
  accent:  'cm-tone-accent',
  cyan:    'cm-tone-cyan',
  green:   'cm-tone-green',
  amber:   'cm-tone-amber',
  rose:    'cm-tone-rose',
  violet:  'cm-tone-violet',
  indigo:  'cm-tone-indigo',
  ai:      'cm-tone-ai',
}

const SIZE_CLASS: Record<'sm' | 'md', string> = {
  sm: 'rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold',
  md: 'rounded-[5px] px-2 py-0.5 text-[11px] font-semibold',
}

/**
 * Comisio status badge. Wraps the recurring
 *   `rounded-[5px] px-2 py-0.5 text-[11px] font-semibold cm-tone-*`
 * pattern. Visuals come entirely from existing `cm-tone-*` CSS — this
 * primitive does not introduce a new tone vocabulary.
 *
 * When the page uses a Record<status, string> tone map (e.g. `STAGE_COLORS`),
 * pass the resolved class via `toneClass`. Otherwise pick a named `tone`.
 */
export function StatusBadge({
  children,
  tone,
  toneClass,
  size = 'md',
  className,
  title,
  style,
  as = 'span',
}: StatusBadgeProps) {
  const Tag = as
  const resolvedTone = toneClass ?? (tone ? TONE_CLASS[tone] : '')
  const classes = [SIZE_CLASS[size], resolvedTone, className]
    .filter(Boolean)
    .join(' ')
  return (
    <Tag className={classes} title={title} style={style}>
      {children}
    </Tag>
  )
}
