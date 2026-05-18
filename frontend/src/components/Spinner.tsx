interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const sizes = {
  sm: 'h-4 w-4 border-2',
  md: 'h-8 w-8 border-2',
  lg: 'h-12 w-12 border-[3px]',
}

export function Spinner({ size = 'md', className = '' }: SpinnerProps) {
  return (
    <div
      className={`animate-spin rounded-full border-gray-200 border-t-[#2D5BFF] ${sizes[size]} ${className}`}
      role="status"
      aria-label="Загрузка"
    />
  )
}

export function PageSpinner() {
  return (
    <div className="flex h-full w-full items-center justify-center py-16">
      <Spinner size="lg" />
    </div>
  )
}
