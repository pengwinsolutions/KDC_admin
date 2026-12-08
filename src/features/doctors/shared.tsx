'use client'
import { useState } from 'react'
import { Eye, EyeOff, Loader2, Star } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, StatusBadge } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { nowMs } from '@/lib/clock'
import { dateTime, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { revealDoctorContact } from '@/services/doctors.service'
import { can } from '@/store/session.store'
import type { ConsultMode, DoctorCommission, DoctorDuty, DoctorRow } from '@/types'

export { usePatientUrl as useDoctorUrl, When, relative, isoDay, monthStart } from '../patients/shared'

export const MODE_LABEL: Record<ConsultMode, string> = { video: 'Video', audio: 'Audio', clinic: 'In-clinic' }
const MODE_SHORT: Record<ConsultMode, string> = { video: 'V', audio: 'A', clinic: 'C' }
export const pct = (n: number | null | undefined, digits = 1) => (n === null || n === undefined ? '—' : `${n.toFixed(digits).replace(/\.0$/, '')}%`)

const DUTY: Record<DoctorDuty, { label: string; dot: string; text: string }> = {
  on_duty: { label: 'On duty', dot: 'bg-vital-500', text: 'text-vital-700' },
  offline: { label: 'Offline', dot: 'bg-ink-300', text: 'text-ink-500' },
  on_leave: { label: 'On leave', dot: 'bg-caution-500', text: 'text-caution-700' },
}

export function Duty({ duty, className }: { duty: DoctorDuty; className?: string }) {
  const d = DUTY[duty]
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm', d.text, className)}>
      <span className={cn('size-2 rounded-full', d.dot, duty === 'on_duty' && 'ring-2 ring-vital-100')} aria-hidden />
      {d.label}
    </span>
  )
}

export const ACCOUNT_LABEL: Record<NonNullable<DoctorRow['accountStatus']>, string> = { active: 'Login active', pending: 'Invite pending', blocked: 'Login blocked', deactivated: 'Login deactivated' }

/** The sign-in account, when it isn't simply active. */
export function AccountBadge({ status }: { status: DoctorRow['accountStatus'] }) {
  if (!status || status === 'active') return null
  return <StatusBadge label={ACCOUNT_LABEL[status]} tone={status === 'blocked' ? 'danger' : 'neutral'} />
}

/** Practising status, or the verification stage for applicants. */
export function DoctorStatusBadge({ d }: { d: Pick<DoctorRow, 'status' | 'verificationStatus' | 'statusReason' | 'hiddenReasons' | 'accountStatus'> }) {
  if (d.status === 'applicant')
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <StatusBadge status={d.verificationStatus} label={d.verificationStatus === 'draft' ? 'Not submitted' : undefined} />
        <AccountBadge status={d.accountStatus} />
      </span>
    )
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span title={d.statusReason ? `${d.status === 'suspended' ? 'Suspended' : 'Reason'}: ${d.statusReason}` : undefined}>
        <StatusBadge status={d.status} />
      </span>
      <AccountBadge status={d.accountStatus} />
      {/* A practising doctor the patient app still doesn't list: say so, and why on hover. */}
      {d.hiddenReasons?.length ? (
        <span className="inline-flex items-center gap-1 rounded-chip bg-caution-50 px-1.5 py-0.5 text-caption font-medium text-caution-700" title={`Not in the patient app: ${d.hiddenReasons.join('; ')}`}>
          <EyeOff className="size-3" aria-hidden /> Hidden
        </span>
      ) : null}
    </span>
  )
}

export function Rating({ rating, reviews, compact }: { rating: number; reviews: number; compact?: boolean }) {
  if (!reviews) return <span className="text-caption text-ink-300">No reviews</span>
  const low = rating < 3.5
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={`${rating.toFixed(2)} from ${reviews} reviews`}>
      <Star className={cn('size-3.5', low ? 'fill-critical-500 text-critical-500' : 'fill-gold-400 text-gold-400')} aria-hidden />
      <span className={cn('tnum font-medium', low ? 'text-critical-700' : 'text-ink-800')}>{rating.toFixed(1)}</span>
      {!compact ? <span className="tnum text-caption text-ink-400">({reviews})</span> : null}
    </span>
  )
}

/** Audio consultations are retired: a legacy audio fee stays on the record but isn't shown. */
export function Fees({ fees }: { fees: Record<ConsultMode, number | null> }) {
  return (
    <span className="tnum inline-flex gap-2 whitespace-nowrap text-body-sm">
      {(['video', 'clinic'] as ConsultMode[]).map((m) => (
        <span key={m} title={fees[m] === null ? `${MODE_LABEL[m]}: not offered` : `${MODE_LABEL[m]}: ${rupee(fees[m]!)}`}>
          <span className="text-caption text-ink-400">{MODE_SHORT[m]}</span> {fees[m] === null ? <span className="text-ink-300">—</span> : rupee(fees[m]!)}
        </span>
      ))}
    </span>
  )
}

const SOURCE: Record<DoctorCommission['source'], string> = { override: 'Override', doctor_rule: 'Doctor rule', specialty_rule: 'Specialty rule', default: 'Default' }

export function Commission({ c }: { c: DoctorCommission }) {
  if (c.source === 'override') return <span className="tnum font-medium text-ink-800" title="This doctor’s own rate">{pct(c.effective, 2)}</span>
  return (
    <span className="tnum whitespace-nowrap text-ink-400" title={`${SOURCE[c.source]}: applies because there is no override`}>
      {SOURCE[c.source]} ({pct(c.effective, 2)})
    </span>
  )
}
export const commissionLabel = (c: DoctorCommission) => (c.source === 'override' ? `${pct(c.effective, 2)} (override)` : `${SOURCE[c.source]} (${pct(c.effective, 2)})`)

/** "Today 4:15 PM", "Tomorrow 10:00 AM", "Thu 9:30 AM". */
export function slotLabel(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const key = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(x)
  const t = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(d).toUpperCase()
  if (key(d) === key(new Date(nowMs()))) return `Today ${t}`
  if (key(d) === key(new Date(nowMs() + 86_400_000))) return `Tomorrow ${t}`
  return `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(d)} ${t}`
}

export function NextSlot({ iso, duty }: { iso: string | null; duty: DoctorDuty }) {
  if (!iso) return <span className="whitespace-nowrap text-ink-300">{duty === 'on_leave' ? 'No slots while on leave' : 'No free slot in 7 days'}</span>
  return (
    <time dateTime={iso} title={`Next free slot: ${dateTime(iso)}`} className="tnum whitespace-nowrap text-ink-500">
      Next {slotLabel(iso)}
    </time>
  )
}

export function DoctorCell({ d, compact }: { d: Pick<DoctorRow, 'name' | 'specialty' | 'code'>; compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={d.name} size={compact ? 'sm' : 'md'} />
      <div className="min-w-0">
        <div className="truncate font-medium text-ink-800">{d.name}</div>
        <div className="truncate text-caption text-ink-400">
          {d.specialty || 'Specialty not set'} · <span className="tnum">{d.code}</span>
        </div>
      </div>
    </div>
  )
}

/** Masked mobile and email with an eye button that asks the server for the full values (audited). */
export function ContactCell({ d }: { d: DoctorRow }) {
  const [shown, setShown] = useState<{ mobile: string; email: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const canReveal = d.contactMasked && can('doctors.view')
  async function toggle(e: React.MouseEvent) {
    e.stopPropagation()
    if (shown) return setShown(null)
    setBusy(true)
    try {
      setShown(await revealDoctorContact(d.id))
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div className="min-w-0">
        <div className="tnum truncate whitespace-nowrap text-ink-700">{(shown?.mobile ?? d.mobile) || <span className="text-ink-300">—</span>}</div>
        <div className="truncate text-caption text-ink-400">{(shown?.email ?? d.email) || 'No email'}</div>
      </div>
      {canReveal ? (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-label={shown ? `Hide contact details of ${d.name}` : `Reveal contact details of ${d.name} (recorded in the audit log)`}
          title={shown ? 'Hide' : 'Reveal (recorded in the audit log)'}
          className="grid size-7 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-ink-50 hover:text-ink-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      ) : null}
    </div>
  )
}
