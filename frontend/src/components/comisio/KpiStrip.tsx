import type { ReactNode } from 'react'

interface KpiStripProps {
  children: ReactNode
  className?: string
}

interface KpiCubeProps {
  label: ReactNode
  value: ReactNode
  unit?: ReactNode
  delta?: ReactNode
  className?: string
  /** Optional value override style (e.g. smaller font for text values). */
  valueStyle?: React.CSSProperties
}

/**
 * Premium 4-up KPI/status cube strip.
 *
 * Usage:
 *   <KpiStrip>
 *     <KpiCube label="Всего клиентов" value={total} delta="показано 12" />
 *     ...
 *   </KpiStrip>
 *
 * Visuals come from existing .dk-kpi-strip + .dk-kpi-card CSS (with per-nth-child accent line).
 */
export function KpiStrip({ children, className }: KpiStripProps) {
  return <div className={`dk-kpi-strip${className ? ' ' + className : ''}`}>{children}</div>
}

export function KpiCube({ label, value, unit, delta, className, valueStyle }: KpiCubeProps) {
  return (
    <div className={`dk-kpi-card${className ? ' ' + className : ''}`}>
      <div className="dk-kpi-label">{label}</div>
      <div className="dk-kpi-val" style={valueStyle}>
        {value}
        {unit ? <span className="dk-kpi-unit">{unit}</span> : null}
      </div>
      {delta !== undefined && delta !== null ? <div className="dk-kpi-delta neutral">{delta}</div> : null}
    </div>
  )
}
