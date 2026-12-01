'use client'
/**
 * The patient's appointments, as in the app: Upcoming (the next one first, ready to join),
 * Completed and Cancelled, with counts. The tab is in the URL (?tab=).
 */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { CalendarX2, Clock, LifeBuoy, MapPin, Plus, Stethoscope, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/data/primitives'
import { cn } from '@/lib/utils'
import { Avatar, EmptyState, PageHeader } from './ui/premium'
import { listConsultAppointments, photoSrc, type ConsultAppointment, type Scope } from '@/services/portal/patient-consult'
import type { CareRules } from '@/services/portal/patient-consult'
import { MODE, modeOf, todayIst, useCareRules, useLoad } from './consult/shared'
import { AppointmentCard, AppointmentCardSkeleton, OpenHolds, apptWhen, callLive, canEnterRoom, forLabel, isUpcoming, phaseNote, phaseOf, statusHeadline } from './consult/appointment-ui'

const TABS: { id: Scope; label: string }[] = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
]

async function loadAll() {
  const [upcoming, completed, cancelled] = await Promise.all(TABS.map((t) => listConsultAppointments(t.id)))
  return {
    // Only what's still to come: a visit whose call ended is listed under Completed.
    upcoming: upcoming.filter(isUpcoming).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    completed: completed.sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    cancelled: cancelled.sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
  }
}

/** The next appointment, large, with its main action (join, or directions to the clinic). */
function NextUp({ a, rules }: { a: ConsultAppointment; rules: CareRules }) {
  const m = modeOf(a.mode)
  const I = MODE[m].Icon
  const phase = phaseOf(a, rules)
  const live = callLive(a)
  const canJoin = m !== 'clinic' && canEnterRoom(phase)
  const note = phaseNote(a, rules)
  const opensMinutes = rules.waitingRoomOpensMinutes
  const clinic = a.doctor?.clinic
  const mapUrl = clinic ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([clinic.name, clinic.address, clinic.city].filter(Boolean).join(', '))}` : null
  return (
    <section className="overflow-hidden rounded-card bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 text-white shadow-lift">
      <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-caption font-semibold tracking-[0.14em] text-white/70 uppercase">{statusHeadline(a, rules)}</p>
          <p className="mt-1 truncate font-display text-title-md font-extrabold">{a.doctor?.name}</p>
          <p className="text-body-sm text-white/75">{[a.doctor?.specialty, forLabel(a.member)].filter(Boolean).join(' · ')}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-white/90">
            <span className="inline-flex items-center gap-1.5"><Clock className="size-4" aria-hidden />{apptWhen(a)}</span>
            <span className="inline-flex items-center gap-1.5"><I className="size-4" aria-hidden />{MODE[m].verb}</span>
          </p>
          {note ? <p className="mt-2 text-caption text-white/85">{note}</p> : null}
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          {m === 'clinic' ? (
            mapUrl ? (
              <Button asChild size="lg" className="bg-white text-brand-800 shadow-cta hover:bg-brand-50">
                <a href={mapUrl} target="_blank" rel="noreferrer"><MapPin />Get directions</a>
              </Button>
            ) : null
          ) : canJoin ? (
            <Button asChild size="lg" variant="success" className="shadow-cta">
              <Link href={`/my/appointments/${encodeURIComponent(a.code)}/call`}><I />{live ? 'Rejoin call' : 'Join Waiting Room'}</Link>
            </Button>
          ) : phase === 'overdue' ? (
            <Button asChild size="lg" className="bg-white text-brand-800 shadow-cta hover:bg-brand-50">
              <Link href="/my/help"><LifeBuoy />Contact support</Link>
            </Button>
          ) : (
            <p className="text-caption text-white/75">The waiting room opens {opensMinutes} minutes before.</p>
          )}
          <Link href={`/my/appointments/${encodeURIComponent(a.code)}`} className="text-body-sm font-semibold text-white/90 hover:underline">View details</Link>
        </div>
      </div>
    </section>
  )
}

export function PatientAppointmentsScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const tab = (TABS.some((t) => t.id === sp.get('tab')) ? sp.get('tab') : 'upcoming') as Scope
  const rules = useCareRules()
  const all = useLoad(loadAll, 'appointments')
  const data = all.data
  const setTab = (t: Scope) => router.replace(t === 'upcoming' ? pathname : `${pathname}?tab=${t}`, { scroll: false })
  const [holds, setHolds] = useState(0)

  const bookButton = (
    <Button asChild size="lg" className="shadow-cta">
      <Link href="/my/doctors"><Plus />Book a new consultation</Link>
    </Button>
  )

  return (
    <div>
      <PageHeader title="Appointments" subtitle="Your consultations and your family’s." actions={bookButton} />

      <div role="tablist" aria-label="Appointments" className="mb-5 flex w-full max-w-full rounded-full bg-white p-1 shadow-tile sm:inline-flex sm:w-auto">
        {TABS.map((t) => {
          const on = t.id === tab
          const n = data?.[t.id].length
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.id)}
              className={cn('inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 text-body-sm font-semibold sm:flex-none sm:gap-2 sm:px-4 transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-600 text-white shadow-cta' : 'text-ink-500 hover:text-ink-800')}
            >
              {t.label}
              {n !== undefined ? <span className={cn('tnum rounded-full px-1.5 text-caption', on ? 'bg-white/20' : 'bg-ink-50 text-ink-500')}>{n}</span> : null}
            </button>
          )
        })}
      </div>

      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {all.error ? (
          <div className="rounded-card bg-white shadow-tile"><ErrorState message={all.error} onRetry={all.reload} /></div>
        ) : !data ? (
          <div className="space-y-3">
            <div className="h-40 animate-pulse rounded-card bg-white shadow-tile" />
            {[0, 1, 2].map((i) => <AppointmentCardSkeleton key={i} />)}
          </div>
        ) : tab === 'upcoming' ? (
          <div className="space-y-6">
            <div className={cn(!holds && 'hidden')}>
              <p className="mb-2.5 flex items-center gap-2 text-caption font-bold tracking-wide text-ink-400 uppercase"><Wallet className="size-3.5" aria-hidden />Waiting for payment</p>
              <div className="rounded-card bg-caution-50 p-4 shadow-tile">
                <p className="text-body-sm text-caution-800">These slots are held for you for a few minutes. Pay to confirm, or cancel to free them.</p>
                <OpenHolds hideEmpty onChange={setHolds} onPaid={(c) => router.push(`/my/appointments/${encodeURIComponent(c)}?booked=1`)} />
              </div>
            </div>
            {data.upcoming.length === 0 ? (
              <EmptyState icon={<Stethoscope />} title={data.completed.length ? 'No upcoming appointments' : 'No appointments yet'} body="When you book a consultation it will appear here, with everything you need to join it." action={<Button asChild size="lg" className="shadow-cta"><Link href="/my/doctors">Find a doctor</Link></Button>} />
            ) : (
              <div className="space-y-6">
                <div>
                  <p className="mb-2.5 text-caption font-bold tracking-wide text-ink-400 uppercase">{data.upcoming[0].date === todayIst() ? 'Today' : 'Next up'}</p>
                  <NextUp a={data.upcoming[0]} rules={rules} />
                </div>
                {data.upcoming.length > 1 ? (
                  <div>
                    <p className="mb-2.5 text-caption font-bold tracking-wide text-ink-400 uppercase">{data.upcoming.slice(1).every((a) => a.date === todayIst()) ? 'Later today' : 'Coming up'}</p>
                    <div className="space-y-3">{data.upcoming.slice(1).map((a) => <AppointmentCard key={a.code} a={a} />)}</div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : data[tab].length === 0 ? (
          <EmptyState
            icon={tab === 'cancelled' ? <CalendarX2 /> : <Clock />}
            title={tab === 'cancelled' ? 'No cancelled appointments' : 'No completed consultations yet'}
            body={tab === 'completed' ? 'Consultations you’ve finished appear here, with their prescriptions.' : undefined}
          />
        ) : (
          <div className="space-y-3">{data[tab].map((a) => <AppointmentCard key={a.code} a={a} />)}</div>
        )}
      </div>
    </div>
  )
}

