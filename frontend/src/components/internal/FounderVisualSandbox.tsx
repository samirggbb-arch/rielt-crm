import { useEffect, useState } from 'react'
import { useAuthStore } from '@/store/authStore'

const FOUNDER_EMAIL = 'me@samirgb.ru'
const STORAGE_KEY = 'comisio.founderVisualSandbox.v1'
const LAB_ATTR = 'data-founder-lab'

// Runtime injection takes precedence over build-time env so staging can toggle
// without a rebuild (set VITE_ENABLE_FOUNDER_LAB=true as a Docker env var).
function resolveEnabled(): boolean {
  const runtime = window.__env?.VITE_ENABLE_FOUNDER_LAB
  if (runtime && !runtime.includes('%%')) return runtime === 'true'
  return import.meta.env.VITE_ENABLE_FOUNDER_LAB === 'true'
}
const ENABLED = resolveEnabled()

interface FounderValues {
  cardRadius: number
  glassOpacity: number
  glassBlur: number
  borderStrength: number
  shadowStrength: number
  density: number
  fontScale: number
  riskSoftness: 'soft' | 'medium' | 'strong'
}

type RiskSoftness = FounderValues['riskSoftness']

const DEFAULTS: FounderValues = {
  cardRadius: 18,
  glassOpacity: 0.88,
  glassBlur: 24,
  borderStrength: 0.09,
  shadowStrength: 0.6,
  density: 1.0,
  fontScale: 1.0,
  riskSoftness: 'medium',
}

const RISK_ALPHA: Record<RiskSoftness, string> = {
  soft: '0.02',
  medium: '0.04',
  strong: '0.08',
}

function loadValues(): FounderValues {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return { ...DEFAULTS }
}

function applyToDom(v: FounderValues) {
  const el = document.documentElement
  el.style.setProperty('--founder-card-radius', `${v.cardRadius}px`)
  el.style.setProperty('--founder-glass-opacity', String(v.glassOpacity))
  el.style.setProperty('--founder-glass-blur', `${v.glassBlur}px`)
  el.style.setProperty('--founder-border-strength', String(v.borderStrength))
  el.style.setProperty('--founder-shadow-strength', String(v.shadowStrength))
  el.style.setProperty('--founder-density', String(v.density))
  el.style.setProperty('--founder-font-scale', String(v.fontScale))
  el.style.setProperty('--founder-risk-alpha', RISK_ALPHA[v.riskSoftness])
}

function removeDomVars() {
  const el = document.documentElement
  ;[
    '--founder-card-radius', '--founder-glass-opacity', '--founder-glass-blur',
    '--founder-border-strength', '--founder-shadow-strength',
    '--founder-density', '--founder-font-scale', '--founder-risk-alpha',
  ].forEach(p => el.style.removeProperty(p))
}

export default function FounderVisualSandbox() {
  const user = useAuthStore((s) => s.user)
  const isFounder = ENABLED && user?.email === FOUNDER_EMAIL
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<FounderValues>(loadValues)

  // Debug trace — only fires when env flag is on AND in dev mode, no secrets logged
  useEffect(() => {
    if (!ENABLED || !import.meta.env.DEV) return
    // eslint-disable-next-line no-console
    console.debug('[FounderLab] env=true email=%s allowed=%s', user?.email ?? '(none)', isFounder)
  }, [user?.email, isFounder])

  useEffect(() => {
    if (!isFounder) return
    document.documentElement.setAttribute(LAB_ATTR, 'on')
    applyToDom(values)
    return () => {
      document.documentElement.removeAttribute(LAB_ATTR)
      removeDomVars()
    }
  }, [isFounder]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isFounder) return
    applyToDom(values)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(values)) } catch { /* ignore */ }
  }, [values, isFounder])

  useEffect(() => {
    if (!isFounder) return
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        setOpen(o => !o)
      }
    }
    function onOpenEvent() { setOpen(true) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('founder-lab:open', onOpenEvent)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('founder-lab:open', onOpenEvent)
    }
  }, [isFounder])

  if (!isFounder) return null

  function set<K extends keyof FounderValues>(key: K, value: FounderValues[K]) {
    setValues(v => ({ ...v, [key]: value }))
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Founder Lab"
        title="Founder Lab (⌘⇧D)"
        style={{
          position: 'fixed', bottom: 22, right: 22, zIndex: 9999,
          width: 36, height: 36, borderRadius: '50%',
          background: 'rgba(91,93,216,0.14)', border: '1px solid rgba(91,93,216,0.28)',
          color: '#9091F0', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 16, backdropFilter: 'blur(8px)',
          boxShadow: '0 2px 12px rgba(91,93,216,0.18)',
        }}
      >
        ⚗
      </button>
    )
  }

  return (
    <div
      role="dialog"
      aria-label="Founder Visual Sandbox"
      style={{
        position: 'fixed', bottom: 22, right: 22, zIndex: 9999,
        width: 296, borderRadius: 16,
        background: 'rgba(13, 13, 18, 0.94)',
        backdropFilter: 'blur(28px) saturate(160%)',
        WebkitBackdropFilter: 'blur(28px) saturate(160%)',
        border: '1px solid rgba(255,255,255,0.09)',
        boxShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.08), 0 24px 48px -8px rgba(0,0,0,0.60)',
        color: '#D4D4D0', fontFamily: 'inherit', overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '11px 14px 10px', borderBottom: '1px solid rgba(255,255,255,0.07)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ fontSize: 14, lineHeight: 1 }}>⚗</span>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '-0.01em', color: '#fff' }}>
            Founder Lab
          </span>
          <span style={{
            fontSize: 9, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase',
            background: 'rgba(91,93,216,0.28)', color: '#9091F0',
            borderRadius: 4, padding: '2px 5px',
          }}>
            DEV
          </span>
        </div>
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            onClick={() => setValues({ ...DEFAULTS })}
            title="Reset to defaults"
            style={iconBtnStyle}
          >
            ↺
          </button>
          <button
            onClick={() => setOpen(false)}
            title="Close (⌘⇧D)"
            style={iconBtnStyle}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Sliders */}
      <div style={{ padding: '13px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>

        <FSlider label="Card radius" value={values.cardRadius}
          min={12} max={32} step={1} unit="px"
          onChange={v => set('cardRadius', v)} />

        <FSlider label="Glass opacity" value={values.glassOpacity}
          min={0.20} max={0.95} step={0.01} decimals={2}
          onChange={v => set('glassOpacity', v)} />

        <FSlider label="Glass blur" value={values.glassBlur}
          min={0} max={40} step={1} unit="px"
          onChange={v => set('glassBlur', v)} />

        <FSlider label="Border" value={values.borderStrength}
          min={0.05} max={0.45} step={0.01} decimals={2}
          onChange={v => set('borderStrength', v)} />

        <FSlider label="Shadow" value={values.shadowStrength}
          min={0} max={1} step={0.05} decimals={2}
          onChange={v => set('shadowStrength', v)} />

        <FSlider label="Density" value={values.density}
          min={0.85} max={1.2} step={0.01} unit="×" decimals={2}
          onChange={v => set('density', v)} />

        <FSlider label="Font scale" value={values.fontScale}
          min={0.92} max={1.12} step={0.01} unit="×" decimals={2}
          onChange={v => set('fontScale', v)} />

        {/* Risk softness */}
        <div>
          <div style={rowLabelStyle}>Risk softness</div>
          <div style={{ display: 'flex', gap: 5 }}>
            {(['soft', 'medium', 'strong'] as RiskSoftness[]).map(opt => (
              <button
                key={opt}
                onClick={() => set('riskSoftness', opt)}
                style={{
                  flex: 1, height: 26, borderRadius: 7, border: '1px solid',
                  borderColor: values.riskSoftness === opt
                    ? 'rgba(91,93,216,0.48)' : 'rgba(255,255,255,0.09)',
                  background: values.riskSoftness === opt
                    ? 'rgba(91,93,216,0.22)' : 'rgba(255,255,255,0.04)',
                  color: values.riskSoftness === opt ? '#9091F0' : 'rgba(255,255,255,0.38)',
                  fontSize: 10.5, fontWeight: 600, cursor: 'pointer',
                  textTransform: 'capitalize', transition: 'all 0.12s',
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{
        padding: '7px 14px 11px',
        fontSize: 9.5, color: 'rgba(255,255,255,0.22)', textAlign: 'center',
        letterSpacing: '0.01em',
      }}>
        ⌘⇧D to toggle · auto-saved to localStorage
      </div>
    </div>
  )
}

const rowLabelStyle: React.CSSProperties = {
  fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
  color: 'rgba(255,255,255,0.30)', marginBottom: 6,
}

const iconBtnStyle: React.CSSProperties = {
  width: 24, height: 24, borderRadius: 6,
  border: '1px solid rgba(255,255,255,0.09)',
  background: 'rgba(255,255,255,0.05)',
  color: 'rgba(255,255,255,0.40)',
  cursor: 'pointer', fontSize: 12,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}

interface FSliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  decimals?: number
  onChange: (v: number) => void
}

function FSlider({ label, value, min, max, step, unit = '', decimals = 0, onChange }: FSliderProps) {
  const display = decimals > 0 ? value.toFixed(decimals) : String(value)
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
        <span style={rowLabelStyle}>{label}</span>
        <span style={{
          fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.55)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          {display}{unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ width: '100%', accentColor: '#5B5DD8', cursor: 'pointer', display: 'block' }}
      />
    </div>
  )
}
