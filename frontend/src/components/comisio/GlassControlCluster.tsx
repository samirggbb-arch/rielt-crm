import type { ReactNode } from 'react'

interface GlassControlClusterProps {
  children: ReactNode
  className?: string
}

/**
 * Right-side glass action cluster used inside the PageHead actions slot.
 * Wraps .dk-ctrl-row — a horizontal pill that holds search + icon buttons + primary action.
 */
export function GlassControlCluster({ children, className }: GlassControlClusterProps) {
  return <div className={`dk-ctrl-row${className ? ' ' + className : ''}`}>{children}</div>
}
