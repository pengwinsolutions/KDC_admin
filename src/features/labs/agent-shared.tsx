'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Bike, Eye, EyeOff, FlaskConical, Loader2, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, StatusBadge } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { LIVE } from '@/lib/api/config'
import { rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { LIVE_STATE_LABEL, revealAgentContact, SERVICE_LABEL, type AgentContact, type AgentCurrentJob, type AgentDeliveryStats, type AgentLiveState, type AgentService, type AgentStatus, type FieldAgentRow } from '@/services/agents.service'
import { can } from '@/store/session.store'

/** Cash one agent can hold before the board flags it, and the pool total that turns the KPI amber. */
export const CASH_WARN_AGENT = 5_000
export const CASH_WARN_TOTAL = 25_000
export const OVERLOADED_PCT = 90
export const ON_TIME_TARGET = 80
/** Failed medicine deliveries (30 days) above this are flagged. */
export const FAILED_DELIVERY_WARN_PCT = 15

/** The page's name: the pool does home collections and medicine deliveries. */
export const AGENTS_TITLE = 'Field & delivery agents'
/** Medicine orders open in Pharmacy (the admin order sheet). */
export const orderHref = (code: string) => (LIVE ? `/pharmacy?order=${encodeURIComponent(code)}` : undefined)

const SKILL_ICON: Record<AgentService, typeof Bike> = { sample_collection: FlaskConical, medicine_delivery: Bike }
const SKILL_SHORT: Record<AgentService, string> = { sample_collection: 'Samples', medicine_delivery: 'Delivery' }

/** Skill chips: sample collection and/or medicine delivery. */
export function ServiceBadges({ services, full }: { services: AgentService[]; full?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {services.map((k) => {
        const Icon = SKILL_ICON[k]
        return (
          <span key={k} title={SERVICE_LABEL[k]} className={cn('inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-chip px-1.5 text-caption font-medium ring-1 ring-inset', k === 'medicine_delivery' ? 'bg-vital-50 text-vital-700 ring-vital-200' : 'bg-brand-50 text-brand-700 ring-brand-200')}>
            <Icon className="size-3.5" aria-hidden />
            {full ? SERVICE_LABEL[k] : SKILL_SHORT[k]}
          </span>
        )
      })}
    </span>
  )
}

/** Deliveries out now and done in 30 days, with the failed share. */
export function DeliveriesCell({ d, delivers }: { d: AgentDeliveryStats; delivers: boolean }) {
  if (!delivers && !d.active && !d.delivered30d && !d.failed30d) return <span className="text-ink-300">—</span>
  return (
    <span className="tnum block whitespace-nowrap text-body-sm" title={`${d.active} out now · ${d.delivered30d} delivered and ${d.failed30d} failed in 30 days`}>
      <span className="text-ink-800">{d.delivered30d}</span>
      {d.active ? <span className="ml-1 rounded-full bg-brand-50 px-1.5 text-caption font-medium text-brand-700">{d.active} out</span> : null}
      {d.failedPct30d !== null ? <span className={cn('block text-caption', d.failedPct30d > FAILED_DELIVERY_WARN_PCT ? 'font-medium text-critical-700' : 'text-ink-400')}>{pctText(d.failedPct30d)} failed</span> : null}
    </span>
  )
}

const STATE_DOT: Record<AgentLiveState, string> = {
  on_job: 'bg-brand-600',
  on_the_way: 'bg-brand-400',
  assigned_today: 'bg-caution-500',
  idle: 'bg-vital-500',
  off: 'bg-ink-300',
}

/** "+91 70003 00001". */
export const phoneIn = (p: string) => (/^\d{10}$/.test(p) ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : p)
export const pctText = (n: number | null | undefined, digits = 0) => (n === null || n === undefined ? '—' : `${n.toFixed(digits).replace(/\.0+$/, '')}%`)
/** Booking links open the booking in Lab operations (live only; the demo has no bookings screen). */
export const bookingHref = (code: string) => (LIVE ? `/labs?open=${encodeURIComponent(code)}` : undefined)

export function LiveState({ state, job, compact }: { state: AgentLiveState; job?: AgentCurrentJob | null; compact?: boolean }) {
  const pulse = state === 'on_job' || state === 'on_the_way'
  const href = job ? bookingHref(job.code) : undefined
  return (
    <div className="min-w-0 max-w-[230px]">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm font-medium text-ink-800">
        <span className="relative flex size-2.5 shrink-0" aria-hidden>
          {pulse ? <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-50', STATE_DOT[state])} /> : null}
          <span className={cn('relative inline-flex size-2.5 rounded-full', STATE_DOT[state])} />
        </span>
        {LIVE_STATE_LABEL[state]}
      </span>
      {job && !compact ? (
        <div className="tnum truncate text-caption text-ink-400">
          {href ? (
            <Link href={href} onClick={(e) => e.stopPropagation()} className="text-brand-700 hover:underline">
              {job.code}
            </Link>
          ) : (
            job.code
          )}
          {' · '}
          {job.slot}
          {job.locality ? ` · ${job.locality}` : ''}
        </div>
      ) : null}
    </div>
  )
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  return <StatusBadge status={status} label={status === 'blocked' ? 'Account blocked' : undefined} />
}

export function AgentCell({ a, size = 'md' }: { a: Pick<FieldAgentRow, 'name' | 'code' | 'city'>; size?: 'sm' | 'md' }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={a.name} size={size} />
      <div className="min-w-0">
        <div className="truncate font-medium text-ink-800">{a.name}</div>
        <div className="tnum truncate text-caption text-ink-400">
          {a.code}
          {a.city ? ` · ${a.city}` : ''}
        </div>
      </div>
    </div>
  )
}

/** Completed / assigned today with a bar of the day's load against capacity. */
export function LoadCell({ a }: { a: Pick<FieldAgentRow, 'jobsToday' | 'completedToday' | 'capacity' | 'utilisationPct'> }) {
  const pct = Math.min(100, a.utilisationPct)
  const tone = a.utilisationPct >= 100 ? 'bg-critical-500' : a.utilisationPct >= OVERLOADED_PCT ? 'bg-caution-500' : 'bg-brand-500'
  return (
    <div className="w-[96px]" title={`${a.jobsToday} of ${a.capacity} a day (${a.utilisationPct}%)`}>
      <div className="tnum flex items-baseline justify-between text-body-sm">
        <span className="text-ink-800">
          {a.completedToday}
          <span className="text-ink-400">/{a.jobsToday}</span>
        </span>
        <span className="text-caption text-ink-400">{a.utilisationPct}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-50" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Utilisation today">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function CashCell({ amount }: { amount: number }) {
  if (!amount) return <span className="text-ink-300">₹0</span>
  return <span className={cn('tnum whitespace-nowrap font-medium', amount >= CASH_WARN_AGENT ? 'text-caution-700' : 'text-ink-800')}>{rupee(amount)}</span>
}

export function OnTimeCell({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-ink-300">—</span>
  return <span className={cn('tnum whitespace-nowrap', pct < ON_TIME_TARGET ? 'font-medium text-critical-700' : pct < 90 ? 'text-caution-700' : 'text-ink-800')}>{pctText(pct)}</span>
}

/** Masked mobile with an eye that asks the server for the full number (audited). */
export function AgentContactCell({ a, onShown }: { a: Pick<FieldAgentRow, 'code' | 'name' | 'mobile' | 'contactMasked'>; onShown?: (c: AgentContact) => void }) {
  const [shown, setShown] = useState<AgentContact | null>(null)
  const [busy, setBusy] = useState(false)
  async function toggle(e: React.MouseEvent) {
    e.stopPropagation()
    if (shown) return setShown(null)
    setBusy(true)
    try {
      const c = await revealAgentContact(a.code)
      setShown(c)
      onShown?.(c)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="tnum truncate whitespace-nowrap text-ink-700">{shown ? phoneIn(shown.mobile) : a.mobile || <span className="text-ink-300">—</span>}</span>
      {a.contactMasked && can('agents.view') ? (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-label={shown ? `Hide the mobile of ${a.name}` : `Reveal the mobile of ${a.name} (recorded in the audit log)`}
          title={shown ? 'Hide' : 'Reveal (recorded in the audit log)'}
          className="grid size-7 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-ink-50 hover:text-ink-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      ) : null}
      {shown ? (
        <a href={`tel:+91${shown.mobile}`} onClick={(e) => e.stopPropagation()} className="grid size-7 shrink-0 place-items-center rounded-full text-brand-700 hover:bg-brand-50" aria-label={`Call ${a.name}`} title="Call">
          <Phone className="size-3.5" />
        </a>
      ) : null}
    </div>
  )
}
