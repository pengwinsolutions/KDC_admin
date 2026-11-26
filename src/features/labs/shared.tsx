'use client'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ServerCrash } from 'lucide-react'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api/errors'
import { toDateInput } from '@/lib/format'
import { nowIso } from '@/lib/clock'
import { cn } from '@/lib/utils'
import { getSlots, STATUS_LABEL, type SlotWindow } from '@/services/portal/labs'
import { can } from '@/store/session.store'

/** Demo mode: lab operations live on the KDC+ server. */
export function NeedsServer({ what }: { what: string }) {
  return (
    <div className="flex flex-col items-center rounded-card bg-white px-6 py-12 text-center shadow-tile" role="status">
      <ServerCrash className="mb-3 size-8 text-ink-300" aria-hidden />
      <p className="font-medium text-ink-700">{what} needs the KDC+ server</p>
      <p className="mt-1 max-w-sm text-body-sm text-ink-500">Bookings, agents, lab set-up and reports are kept by the KDC+ backend. This demo has no such data; connect the panel to a server to use it.</p>
    </div>
  )
}

const SECTIONS: { href: string; label: string; perm?: string; exact?: boolean }[] = [
  { href: '/labs', label: 'Operations', exact: true },
  { href: '/labs/partners', label: 'Partner labs' },
  { href: '/labs/tests', label: 'Tests' },
  { href: '/labs/agents', label: 'Field & delivery agents', perm: 'agents.view' },
  { href: '/labs/analytics', label: 'Analytics' },
]

/** The Labs section's tabs (each a page). */
export function LabsNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Labs" className="scrollbar-thin -mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0">
      <ul className="flex w-fit min-w-max gap-1 rounded-[14px] bg-white p-1 shadow-tile">
        {SECTIONS.filter((s) => !s.perm || can(s.perm)).map((s) => {
          const active = s.exact ? pathname === s.href : pathname === s.href || pathname.startsWith(s.href + '/')
          return (
            <li key={s.href}>
              <Link href={s.href} aria-current={active ? 'page' : undefined} className={cn('inline-flex h-9 items-center rounded-[10px] px-3.5 text-body-sm font-medium whitespace-nowrap transition-all', active ? 'bg-linear-to-r from-brand-600 to-violet-600 font-semibold text-white shadow-cta' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800')}>
                {s.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

const TONE: Record<string, Tone> = {
  pending_payment: 'pending',
  scheduled: 'pending',
  agent_assigned: 'info',
  agent_on_the_way: 'info',
  collecting: 'info',
  sample_collected: 'pending',
  processing: 'info',
  report_ready: 'success',
  cancelled: 'neutral',
}
export function BookingStatusBadge({ status }: { status: string }) {
  return <StatusBadge label={STATUS_LABEL[status] ?? status} tone={TONE[status] ?? 'neutral'} />
}

/** Today in IST, for date inputs. */
export const today = () => toDateInput(nowIso())
export const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

/** A 422's message for one field (exact key), for showing under that field. */
export const fieldError = (err: unknown, key: string): string | undefined => (err instanceof ApiError ? err.fields[key]?.[0] : undefined)

export function FieldMsg({ error, hint }: { error?: string; hint?: string }) {
  if (error) return <p className="mt-1 text-caption text-critical-700">{error}</p>
  return hint ? <p className="mt-1 text-caption text-ink-400">{hint}</p> : null
}

/**
 * URL search params as state: reads the current values and replaces the URL
 * (no history entry) when they change. Pages using it need a Suspense boundary.
 */
export function useUrlState() {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const get = useCallback((k: string) => sp.get(k) ?? '', [sp])
  const set = useCallback(
    (changes: Record<string, string | number | null | undefined>) => {
      const next = new URLSearchParams(window.location.search)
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

const CLOSED: Record<string, string> = { past: 'Started', cutoff: 'Past cut-off', blackout: 'Lab closed', full: 'Full' }

/**
 * A day and collection window of a lab, with the remaining capacity per window
 * (shared by home collection and lab visits). Closed windows can't be picked.
 */
export function SlotPicker({ lab, method, value, onChange, error, label = 'New collection window' }: { lab: string; method?: string; value: string; onChange: (slotStart: string) => void; error?: string; label?: string }) {
  const [day, setDay] = useState(() => (value ? toDateInput(value) : addDays(today(), 1)))
  const [state, setState] = useState<{ day: string; windows: SlotWindow[] | null; error: string | null; blackout: string | null } | null>(null)

  useEffect(() => {
    let alive = true
    getSlots(lab, day, method).then(
      (s) => alive && setState({ day, windows: s.windows, error: null, blackout: s.blackout ? (typeof s.blackout === 'string' ? s.blackout : s.blackout.reason) : null }),
      (e: Error) => alive && setState({ day, windows: null, error: e.message, blackout: null }),
    )
    return () => {
      alive = false
    }
  }, [lab, day, method])

  const loading = state?.day !== day
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <Label htmlFor="slot-day">{label}</Label>
          <Input id="slot-day" type="date" value={day} min={today()} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-[170px]" />
        </div>
        {state?.blackout && !loading ? <p className="pb-2 text-caption text-caution-700">Lab closed: {state.blackout}</p> : null}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Collection window">
        {loading
          ? Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)
          : state?.error
            ? <p className="col-span-3 text-caption text-critical-700">{state.error}</p>
            : state?.windows?.map((w) => {
                const picked = value === w.startsAt
                return (
                  <button
                    key={w.startsAt}
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    disabled={!w.available}
                    onClick={() => onChange(w.startsAt)}
                    className={cn('rounded-chip px-2 py-1.5 text-left ring-1 ring-inset transition-colors disabled:cursor-not-allowed disabled:opacity-50', picked ? 'bg-brand-50 ring-2 ring-brand-600' : 'ring-ink-100 hover:bg-ink-50')}
                  >
                    <div className="tnum text-body-sm font-medium text-ink-800">{w.time}</div>
                    <div className={cn('tnum text-micro', w.available ? (w.remaining <= 1 ? 'text-caution-700' : 'text-ink-500') : 'text-ink-400')}>{w.closed ? CLOSED[w.closed] : `${w.remaining} of ${w.capacity} left`}</div>
                  </button>
                )
              })}
      </div>
      <FieldMsg error={error} />
    </div>
  )
}
