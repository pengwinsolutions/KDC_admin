'use client'
import type { ReactNode } from 'react'
import { Mail, MapPin, Percent, Phone, Radius, Receipt, ShieldCheck, type LucideIcon } from 'lucide-react'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { PartnerPharmacy } from '@/services/pharmacy.service'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || 'P'

const daysUntil = (d: string) => Math.ceil((new Date(`${d}T00:00:00`).getTime() - Date.now()) / 86_400_000)

function Fact({ Icon, label, value, hint, tone }: { Icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="flex min-w-0 items-start gap-3 bg-white px-4 py-3.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-ink-50 text-ink-500 ring-1 ring-ink-100 ring-inset">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">{label}</p>
        <p className="tnum truncate text-body-sm font-semibold text-ink-900">{value}</p>
        {hint ? <p className={cn('truncate text-caption', tone === 'bad' ? 'text-critical-700' : tone === 'warn' ? 'text-caution-700' : tone === 'good' ? 'text-vital-700' : 'text-ink-500')}>{hint}</p> : null}
      </div>
    </div>
  )
}

/** The partner's page header: identity, status and actions, then the facts a reviewer looks for first. */
export function PartnerHero({ partner: p, status, actions }: { partner: PartnerPharmacy; status: ReactNode; actions?: ReactNode }) {
  const place = [p.locality, p.city, p.state].filter(Boolean).join(', ')
  const left = p.dlValidUntil ? daysUntil(p.dlValidUntil) : null
  const dlTone = left === null ? undefined : left < 0 ? 'bad' : left <= 30 ? 'warn' : 'good'
  const dlHint = p.dlValidUntil ? (left! < 0 ? `Expired ${date(p.dlValidUntil)}` : `Valid until ${date(p.dlValidUntil)}`) : 'Validity not entered'
  return (
    <section className="mb-5 overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100">
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500 px-5 py-5 text-white sm:px-6">
        <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 size-48 rounded-full bg-white/5 blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-tile bg-white/15 font-display text-title-sm font-extrabold tracking-wide ring-1 ring-white/30 backdrop-blur-sm">{initials(p.name)}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-title-lg font-extrabold leading-tight">{p.name}</h1>
              <span className="tnum rounded-chip bg-white/15 px-2 py-0.5 text-caption font-semibold ring-1 ring-white/25">{p.id}</span>
            </div>
            {p.legalName && p.legalName !== p.name ? <p className="mt-0.5 text-body-sm text-white/85">Legal name: {p.legalName}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-white/85">
              {place ? <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" aria-hidden />{place}</span> : null}
              {p.phone ? <span className="tnum inline-flex items-center gap-1.5"><Phone className="size-3.5" aria-hidden />+91 {p.phone}</span> : null}
              {p.email ? <span className="inline-flex items-center gap-1.5"><Mail className="size-3.5" aria-hidden />{p.email}</span> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-chip bg-white p-0.5 shadow-sm">{status}</span>
            {actions}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-px bg-ink-100 sm:grid-cols-2 xl:grid-cols-4">
        <Fact Icon={ShieldCheck} label="Drug licence" value={p.licence || '—'} hint={dlHint} tone={dlTone} />
        <Fact Icon={Receipt} label="GSTIN" value={p.gstin || '—'} hint={p.invoicePrefix ? `Invoice prefix ${p.invoicePrefix}` : undefined} />
        <Fact Icon={Radius} label="Delivery radius" value={p.coverageKm ? `${p.coverageKm} km` : '—'} hint={p.lat !== null && p.lat !== undefined ? 'Map position set' : 'No map position'} tone={p.lat !== null && p.lat !== undefined ? undefined : 'warn'} />
        <Fact Icon={Percent} label="Commission" value={p.commissionDefault ? 'Platform default' : `${p.commissionPct}%`} />
      </div>
    </section>
  )
}
