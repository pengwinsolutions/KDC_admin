'use client'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback } from 'react'
import { Building2, CalendarClock, ChevronRight, FlaskConical, Home, Users } from 'lucide-react'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { bookingTitle, listLabBookings, slotText, type BookingScope, type LabBooking } from '@/services/portal/patient-labs'
import { EmptyState, PageHeader, rupees } from '../ui/premium'
import { BookingBadge, payText } from './status'
import { LabsTabs } from './ui'

/** The tabs. The server's 'completed' scope is reports ready and cancellations: the page splits it into two tabs. */
type Tab = BookingScope | 'cancelled'
const SCOPES: { id: Tab; label: string }[] = [
  { id: 'active', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'all', label: 'All' },
]

/** The patient's lab bookings, by scope in the URL (also on the Orders page with medicines). */
export function LabBookingsScreen() {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  const scope = (SCOPES.some((s) => s.id === params.get('scope')) ? params.get('scope') : 'active') as Tab
  const server: BookingScope = scope === 'cancelled' ? 'completed' : scope
  const fetcher = useCallback(() => listLabBookings(server), [server])
  const res = useResource(fetcher, server)
  // Unpaid holds that lapsed aren't bookings.
  const rows = (res.data ?? []).filter((b) => (b.status !== 'pending_payment' || b.paymentRequired) && (scope === 'cancelled' ? b.status === 'cancelled' : scope === 'completed' ? b.status !== 'cancelled' : true))

  return (
    <div>
      <LabsTabs />
      <PageHeader title="My lab bookings" subtitle="Track sample collection and reports." actions={<Button asChild className="shadow-cta"><Link href="/my/lab-tests">Book a test</Link></Button>} />
      <div className="mb-4 inline-flex rounded-full bg-white p-1 shadow-tile" role="tablist" aria-label="Bookings">
        {SCOPES.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={scope === s.id} onClick={() => router.replace(s.id === 'active' ? path : `${path}?scope=${s.id}`, { scroll: false })} className={cn('h-8 rounded-full px-4 text-body-sm font-semibold transition-colors', scope === s.id ? 'bg-brand-600 text-white' : 'text-ink-500 hover:text-ink-800')}>
            {s.label}
          </button>
        ))}
      </div>
      {res.error ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : res.loading || !res.data ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-[104px] animate-pulse rounded-tile bg-white shadow-tile" />)}</div>
      ) : rows.length ? (
        <ul className="space-y-3">
          {rows.map((b) => (
            <li key={b.code}>
              <BookingRow b={b} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<FlaskConical />}
          title={scope === 'active' ? 'No upcoming collections' : scope === 'completed' ? 'No completed tests yet' : scope === 'cancelled' ? 'No cancelled bookings' : 'No lab bookings yet'}
          body="Book a test and a trained phlebotomist collects the sample at home."
          action={<Button asChild className="shadow-cta"><Link href="/my/lab-tests">Book a test</Link></Button>}
        />
      )}
    </div>
  )
}

export function BookingRow({ b }: { b: LabBooking }) {
  const people = b.people.filter((p) => !p.dropped).length
  return (
    <Link href={`/my/lab-tests/bookings/${encodeURIComponent(b.code)}`} className="group flex items-center gap-4 rounded-tile bg-white p-5 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600">
      <span className="hidden size-11 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600 sm:grid" aria-hidden>
        {b.method === 'lab_visit' ? <Building2 className="size-5" /> : <Home className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-display text-body font-bold text-ink-900">{bookingTitle(b)}</p>
          <BookingBadge b={b} />
        </div>
        <p className="mt-0.5 truncate text-caption text-ink-500">
          {b.lab.name} · {b.code}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-500">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="size-3.5" aria-hidden />
            {slotText(b)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="size-3.5" aria-hidden />
            {people} {people === 1 ? 'person' : 'people'}
          </span>
        </div>
      </div>
      <div className="text-right">
        {payText(b) === 'Not charged' ? (
          <p className="text-caption text-ink-400">Not charged</p>
        ) : (
          <>
            <p className="tnum font-display text-body font-extrabold text-ink-900">{rupees(b.bill.total)}</p>
            <p className="text-caption text-ink-400">{payText(b)}</p>
          </>
        )}
      </div>
      <ChevronRight className="size-4 shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  )
}
