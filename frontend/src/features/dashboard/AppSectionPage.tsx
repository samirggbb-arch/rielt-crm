import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Stat = {
  label: string
  value: string
}

type AppSectionPageProps = {
  eyebrow: string
  title: string
  description: string
  primaryCta: { label: string; to: string }
  secondaryCta?: { label: string; to: string }
  stats?: Stat[]
  children?: ReactNode
}

function SectionCard({ label, value }: Stat) {
  return (
    <div className="rounded-[14px] border border-slate-100 bg-white p-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{label}</div>
      <div className="mt-2 font-display text-[26px] font-extrabold text-[#0B1020]">{value}</div>
    </div>
  )
}

export default function AppSectionPage({
  eyebrow,
  title,
  description,
  primaryCta,
  secondaryCta,
  stats,
  children,
}: AppSectionPageProps) {
  return (
    <div className="px-4 py-6 md:px-7 md:py-7">
      <section className="overflow-hidden rounded-[18px] border border-slate-100 bg-white">
        <div className="border-b border-slate-100 bg-[radial-gradient(circle_at_top_right,_rgba(45,91,255,0.12),_transparent_35%),linear-gradient(180deg,#ffffff_0%,#f8faff_100%)] px-5 py-6 md:px-7 md:py-7">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{eyebrow}</div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-3xl">
              <h1 className="font-display text-[30px] font-extrabold tracking-normal text-[#0B1020]">{title}</h1>
              <p className="mt-2 max-w-2xl text-[14px] leading-6 text-slate-500">{description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {secondaryCta ? (
                <Link
                  to={secondaryCta.to}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700"
                >
                  {secondaryCta.label}
                </Link>
              ) : null}
              <Link
                to={primaryCta.to}
                className="inline-flex h-10 items-center rounded-lg px-4 text-[13px] font-semibold text-white"
                style={{ background: 'var(--c-accent)', boxShadow: 'var(--c-accent-glow, 0 8px 18px -8px rgba(45,91,255,0.55))' }}
              >
                {primaryCta.label}
              </Link>
            </div>
          </div>
        </div>

        {stats?.length ? (
          <div className="grid gap-3.5 p-5 md:grid-cols-3 md:p-7">
            {stats.map((stat) => (
              <SectionCard key={stat.label} label={stat.label} value={stat.value} />
            ))}
          </div>
        ) : null}

        {children ? <div className="border-t border-slate-100 p-5 md:p-7">{children}</div> : null}
      </section>
    </div>
  )
}
