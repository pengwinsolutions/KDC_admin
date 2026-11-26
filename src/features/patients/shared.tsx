'use client'
import { useCallback, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { DAY, nowMs } from '@/lib/clock'
import { date, dateTime, initials } from '@/lib/format'
import { cn } from '@/lib/utils'
import { revealPatientContact } from '@/services/patients.service'
import { can } from '@/store/session.store'
import type { Patient } from '@/types'

/** URL search params as page state (shareable, bookmarkable). Empty values and page 1 are left out. */
export function usePatientUrl() {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const get = useCallback((k: string) => sp.get(k) ?? '', [sp])
  const set = useCallback(
    (changes: Record<string, string | number | null | undefined>, replaceAll = false) => {
      const next = replaceAll ? new URLSearchParams() : new URLSearchParams(window.location.search)
      for (const [k, v] of Object.entries(changes)) {
        if (v === null || v === undefined || v === '' || (k === 'page' && Number(v) === 1)) next.delete(k)
        else next.set(k, String(v))
      }
      const qs = next.toString()
      if (qs === window.location.search.replace(/^\?/, '')) return
      router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false })
    },
    [router, pathname],
  )
  return { get, set, params: sp }
}

/** YYYY-MM-DD in India, `days` from now. */
export const isoDay = (offsetDays = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(nowMs() + offsetDays * DAY))
export const monthStart = () => `${isoDay().slice(0, 8)}01`

/** "3 min ago", "5 days ago", "2 yr ago". */
export function relative(iso?: string | null): string {
  if (!iso) return 'Never'
  const s = Math.round((nowMs() - Date.parse(iso)) / 1000)
  if (s < -60) return date(iso)
  if (s < 60) return 'Just now'
  const steps: [number, string][] = [
    [60, 'min'],
    [3600, 'hr'],
    [86400, 'day'],
    [86400 * 30, 'mo'],
    [86400 * 365, 'yr'],
  ]
  let unit = steps[0]
  for (const st of steps) if (s >= st[0]) unit = st
  const n = Math.floor(s / unit[0])
  const label = unit[1] === 'day' ? (n === 1 ? 'day' : 'days') : unit[1]
  return `${n} ${label} ago`
}

/** Relative time with the exact time on hover. */
export function When({ iso, className }: { iso?: string | null; className?: string }) {
  if (!iso) return <span className={cn('text-ink-300', className)}>Never</span>
  return (
    <time dateTime={iso} title={dateTime(iso)} className={cn('tnum whitespace-nowrap', className)}>
      {relative(iso)}
    </time>
  )
}

/** Avatar with a gold ring for KDC+ Plus members. */
export function PatientAvatar({ name, member, size = 'md' }: { name: string; member?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={cn('inline-flex shrink-0 rounded-full', member && 'ring-2 ring-gold-400 ring-offset-1')} title={member ? 'KDC+ Plus subscriber' : undefined}>
      <Avatar name={name || initials('?')} gold={member} size={size} />
    </span>
  )
}

export function PatientCell({ p, compact }: { p: Patient; compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <PatientAvatar name={p.name} member={p.isMember} size={compact ? 'sm' : 'md'} />
      <div className="min-w-0">
        <div className="truncate font-medium text-ink-800">{p.name}</div>
        <div className="tnum truncate text-caption text-ink-400">{p.code ?? p.id}</div>
      </div>
    </div>
  )
}

/**
 * Masked mobile and email with an eye button that asks the server for the full values
 * (each reveal is audited). Shown only with patients.view.
 */
export function ContactCell({ p }: { p: Patient }) {
  const [shown, setShown] = useState<{ mobile: string; email: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const mobile = shown?.mobile ?? p.mobile
  const email = shown?.email ?? p.email
  const canReveal = p.contactMasked && can('patients.view')
  async function toggle(e: React.MouseEvent) {
    e.stopPropagation()
    if (shown) return setShown(null)
    setBusy(true)
    try {
      setShown(await revealPatientContact(p.id))
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div className="min-w-0">
        <div className="tnum truncate whitespace-nowrap text-ink-700">{mobile || <span className="text-ink-300">—</span>}</div>
        <div className="truncate text-caption text-ink-400">{email || 'No email'}</div>
      </div>
      {canReveal ? (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-label={shown ? `Hide contact details of ${p.name}` : `Reveal contact details of ${p.name} (recorded in the audit log)`}
          title={shown ? 'Hide' : 'Reveal (recorded in the audit log)'}
          className="grid size-7 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-ink-50 hover:text-ink-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      ) : null}
    </div>
  )
}
