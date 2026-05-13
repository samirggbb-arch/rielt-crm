interface Props { password: string }

function getStrength(pwd: string): { level: 0 | 1 | 2 | 3; label: string } {
  if (pwd.length < 4) return { level: 0, label: '' }
  const hasUpper = /[A-Z]/.test(pwd)
  const hasDigit = /\d/.test(pwd)
  const hasSpecial = /[^A-Za-z0-9]/.test(pwd)
  const long = pwd.length >= 8
  const score = [hasUpper, hasDigit, hasSpecial, long].filter(Boolean).length
  if (score <= 1) return { level: 1, label: 'Weak' }
  if (score === 2 || score === 3) return { level: 2, label: 'Good' }
  return { level: 3, label: 'Strong' }
}

const colors = ['', 'bg-red-400', 'bg-yellow-400', 'bg-green-500']

export function PasswordStrengthBar({ password }: Props) {
  const { level, label } = getStrength(password)
  if (!password) return null
  return (
    <div className="mt-1">
      <div className="flex gap-1 mb-1">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-colors ${i <= level ? colors[level] : 'bg-gray-200'}`}
          />
        ))}
      </div>
      {label && <p className="text-xs text-gray-500">{label}</p>}
    </div>
  )
}
