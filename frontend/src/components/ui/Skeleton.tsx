import type { CSSProperties } from 'react'

interface SkeletonProps {
  width?: number | string
  height?: number | string
  className?: string
  size?: 'sm' | 'md' | 'lg'
  style?: CSSProperties
}

export function Skeleton({ width, height, className = '', size, style }: SkeletonProps) {
  const sizeClass = size ? ` ${size === 'sm' ? 'sm' : size === 'lg' ? 'lg' : ''}`.trimEnd() : ''
  return (
    <span
      className={`skeleton skeleton-line${sizeClass} ${className}`.trim()}
      style={{ width, height, ...style }}
      aria-hidden="true"
    />
  )
}

export function SkeletonLine({ width, size = 'md', className = '', style }: SkeletonProps) {
  return <Skeleton width={width} size={size} className={className} style={style} />
}

export function SkeletonCard({ lines = 3, className = '', style }: { lines?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={`skeleton-card ${className}`.trim()} style={style} aria-hidden="true">
      <span className="skeleton skeleton-line lg" style={{ width: '60%' }} />
      {Array.from({ length: lines }).map((_, i) => (
        <span
          key={i}
          className="skeleton skeleton-line"
          style={{ width: `${85 - i * 15}%` }}
        />
      ))}
    </div>
  )
}

export function SkeletonRow({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <div className={`skeleton-row ${className}`.trim()} style={style} aria-hidden="true">
      <span className="skeleton" style={{ width: 36, height: 36, borderRadius: 8 }} />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <span className="skeleton skeleton-line" style={{ width: '55%' }} />
        <span className="skeleton skeleton-line sm" style={{ width: '80%' }} />
      </div>
    </div>
  )
}

export function SkeletonList({ count = 4, className = '' }: { count?: number; className?: string }) {
  return (
    <div className={className} style={{ display: 'grid', gap: 8 }}>
      {Array.from({ length: count }).map((_, i) => <SkeletonRow key={i} />)}
    </div>
  )
}
