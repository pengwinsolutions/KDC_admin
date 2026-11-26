'use client'
/**
 * The portal's home (the app's home.tsx): greeting and how to consult, what's coming up
 * (next appointment, sample collection, medicine order) with one-tap actions, quick actions,
 * KDC+ Plus (savings for a member, the offer otherwise), the latest prescription and
 * recent records.
 */
import Link from 'next/link'
import { useState } from 'react'
import { ArrowUpRight, Bell, Building2, CalendarClock, ChevronRight, Clock, FileText, FileUp, FlaskConical, Home, MapPin, Package, Phone, Pill, ShieldCheck, Sparkles, Stethoscope, Truck, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date, dayMonth, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api/http'
import { getMe, pharmacyName, type AppointmentView, type OrderView, type PrescriptionView } from '@/services/portal/patient'
import { getMembership, listActiveLabBookings, type TimelineRow } from '@/services/portal/patient-account'
import { useSessionStore } from '@/store/session.store'
import { Badge, PageHero, Section, Tile, rupees } from './ui/premium'
import { greeting, modeLabel, portalHref, relationLabel, useUnreadCount } from './common'

const MODES = [
  { id: 'video', label: 'Video', sub: 'Face to face', icon: Video, tag: 'Popular' },
  { id: 'audio', label: 'Audio', sub: 'Voice call', icon: Phone },
  { id: 'clinic', label: 'In-person', sub: 'Visit clinic', icon: Building2 },
]
const QUICK = [
  { label: 'Book a doctor', sub: 'Verified doctors', icon: Stethoscope, href: '/my/doctors', tint: 'bg-brand-50 text-brand-600' },
  { label: 'Lab tests', sub: 'Home collection', icon: FlaskConical, href: '/my/lab-tests', tint: 'bg-vital-50 text-vital-600' },
  { label: 'Pharmacy', sub: 'Medicines delivered today', icon: Pill, href: '/my/pharmacy', tint: 'bg-caution-50 text-caution-600' },
  { label: 'Upload a record', sub: 'Reports, prescriptions, scans', icon: FileUp, href: '/my/records?tab=documents&upload=1', tint: 'bg-ink-50 text-ink-600' },
]
const TL_ICON = { consultation: Video, followup: CalendarClock, prescription: FileText, report: FlaskConical, lab: FlaskConical, pharmacy: Pill } as const

// Small pages only: the home needs the next one or the latest few, never whole lists.
const rowsOf = <T,>(r: { rows: T[] } | T[] | null | undefined): T[] => (Array.isArray(r) ? r : (r?.rows ?? []))
/** Soonest first; unpaid holds aren't appointments yet. */
const fetchUpcoming = async () => rowsOf(await api.get<{ rows: AppointmentView[] }>('/patient/appointments', { scope: 'upcoming', limit: 5 })).filter((a) => a.status !== 'pending_payment')
/** Orders on their way (the server's `active` scope), newest first; unpaid holds left out. */
const fetchActiveOrders = async () => rowsOf(await api.get<{ rows: OrderView[] }>('/patient/pharmacy/orders', { scope: 'active', limit: 5 })).filter((o) => o.status !== 'pending_payment')
/** The server lists the latest issued first. */
const fetchLatestRx = async () => rowsOf(await api.get<{ rows: PrescriptionView[] }>('/patient/prescriptions', { scope: 'all', limit: 1 }))[0] ?? null
/** What already happened (a booked lab visit next week isn't "recently added"). */
const fetchRecent = async () => {
  const me = await getMe()
  if (!me.selfMemberId) return []
  const r = await api.get<{ rows: TimelineRow[] }>(`/patient/members/${me.selfMemberId}/timeline`, { page: 1, limit: 10 })
  const now = Date.now()
  return rowsOf(r)
    .filter((e) => Date.parse(e.at) <= now)
    .slice(0, 4)
}

/** Joinable from 10 minutes before until it ends (the waiting room opens on the appointment page). */
const joinable = (a: AppointmentView, now: number) => a.mode !== 'clinic' && (['waiting', 'in_progress'].includes(a.status) || (Date.parse(a.startsAt) - now < 10 * 60_000 && Date.parse(a.endsAt) > now))

export function PatientOverviewScreen() {
  const name = useSessionStore((s) => s.session?.name)
  const first = name && !name.startsWith('+') ? name.split(' ')[0] : ''
  const upcoming = useResource(fetchUpcoming)
  const labs = useResource(listActiveLabBookings)
  const orders = useResource(fetchActiveOrders)
  const membership = useResource(getMembership)
  const rx = useResource(fetchLatestRx)
  const unread = useUnreadCount()
  const recent = useResource(fetchRecent)
  const [now] = useState(() => Date.now())
  const next = [...(upcoming.data ?? [])].filter((a) => Date.parse(a.endsAt) > now - 30 * 60_000).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null
  const nextLab = [...(labs.data ?? [])].sort((a, b) => (a.slot?.startsAt ?? '').localeCompare(b.slot?.startsAt ?? ''))[0] ?? null
  const nextOrder = orders.data?.[0] ?? null

  return (
    <div className="space-y-6">
      <PageHero
        eyebrow={greeting()}
        title={first ? `Hello, ${first}` : 'Welcome to KDC+'}
        subtitle="How can we help you today? Choose how you would like to consult a doctor."
        aside={
          <Link href="/my/notifications" className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-body-sm font-semibold text-white ring-1 ring-inset ring-white/20 hover:bg-white/25">
            <Bell className="size-4" />
            {unread ? `${unread} new ${unread === 1 ? 'update' : 'updates'}` : 'Notifications'}
          </Link>
        }
      >
        <div className="grid max-w-xl grid-cols-3 gap-2.5">
          {MODES.map((m) => (
            <Link key={m.id} href={`/my/doctors?mode=${m.id}`} className="relative rounded-tile bg-white p-3.5 text-ink-900 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-white">
              {m.tag ? <span className="absolute -top-2 right-3 rounded-md bg-ink-900 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">{m.tag}</span> : null}
              <m.icon className="size-5 text-brand-600" />
              <p className="mt-2 text-body-sm font-bold">{m.label}</p>
              <p className="text-caption text-ink-400">{m.sub}</p>
            </Link>
          ))}
        </div>
      </PageHero>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {QUICK.map((q) => (
          <Tile key={q.label} href={q.href} className="p-5">
            <span className={cn('grid size-11 place-items-center rounded-tile', q.tint)}><q.icon className="size-5" /></span>
            <p className="mt-3 font-display text-body font-bold text-ink-900">{q.label}</p>
            <p className="text-caption text-ink-400">{q.sub}</p>
          </Tile>
        ))}
      </div>

      <section aria-label="Coming up">
        <h2 className="mb-3 font-display text-title-sm font-bold text-ink-900">Coming up</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <UpcomingCard title="Your next appointment" all="/my/appointments" loading={upcoming.loading && !upcoming.data} error={upcoming.error} empty={{ text: 'No upcoming appointments', cta: 'Book a doctor', href: '/my/doctors' }}>
            {next ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600">{next.mode === 'clinic' ? <MapPin className="size-5" /> : next.mode === 'audio' ? <Phone className="size-5" /> : <Video className="size-5" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-semibold text-ink-900">{next.doctor?.name ?? 'Doctor'}</p>
                    <p className="truncate text-caption text-ink-500">{[next.doctor?.specialty, modeLabel(next.mode)].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
                <p className="tnum mt-3 flex items-center gap-1.5 text-body-sm font-semibold text-ink-700"><Clock className="size-4 text-ink-400" />{dayMonth(next.startsAt)}, {time(next.startsAt)}</p>
                {next.member && next.member.relation !== 'self' ? <p className="mt-0.5 text-caption text-ink-400">For {relationLabel(next.member)}</p> : null}
                <div className="mt-4 flex gap-2">
                  {joinable(next, now) ? (
                    <Button asChild className="flex-1 shadow-cta"><Link href={`/my/appointments/${encodeURIComponent(next.code)}/call`}><Video />Join now</Link></Button>
                  ) : next.mode === 'clinic' && next.doctor?.clinic?.address ? (
                    <Button asChild variant="secondary" className="flex-1"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([next.doctor.clinic.name, next.doctor.clinic.address, next.doctor.clinic.city].filter(Boolean).join(', '))}`} target="_blank" rel="noreferrer"><MapPin />Directions</a></Button>
                  ) : null}
                  <Button asChild variant="secondary" className="flex-1"><Link href={`/my/appointments/${encodeURIComponent(next.code)}`}>View details</Link></Button>
                </div>
              </>
            ) : null}
          </UpcomingCard>

          <UpcomingCard title="Sample collection" all="/my/lab-tests" loading={labs.loading && !labs.data} error={labs.error} empty={{ text: 'No tests booked', cta: 'Book a lab test', href: '/my/lab-tests' }}>
            {nextLab ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-vital-50 text-vital-600">{nextLab.method === 'home_collection' ? <Home className="size-5" /> : <FlaskConical className="size-5" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-semibold text-ink-900">{nextLab.people.flatMap((p) => p.tests.map((t) => t.name)).filter((v, i, a) => a.indexOf(v) === i).join(', ') || 'Lab tests'}</p>
                    <p className="truncate text-caption text-ink-500">{nextLab.method === 'home_collection' ? 'Home collection' : 'Lab visit'}{nextLab.lab ? ` · ${nextLab.lab.name}` : ''}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="tnum flex items-center gap-1.5 text-body-sm font-semibold text-ink-700"><Clock className="size-4 text-ink-400" />{nextLab.slot ? `${dayMonth(nextLab.slot.startsAt)} · ${nextLab.slot.window}` : '—'}</p>
                  <Badge tone="vital" dot>{nextLab.stage}</Badge>
                </div>
                <Button asChild variant="secondary" className="mt-4 w-full"><Link href={`/my/lab-tests/bookings/${encodeURIComponent(nextLab.code)}`}>Track booking</Link></Button>
              </>
            ) : null}
          </UpcomingCard>

          <UpcomingCard title="Medicine order" all="/my/orders" loading={orders.loading && !orders.data} error={orders.error} empty={{ text: 'No orders on the way', cta: 'Order medicines', href: '/my/pharmacy' }}>
            {nextOrder ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-caution-50 text-caution-600">{nextOrder.status === 'out_for_delivery' ? <Truck className="size-5" /> : <Package className="size-5" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-semibold text-ink-900">{nextOrder.itemCount} {nextOrder.itemCount === 1 ? 'item' : 'items'} · {rupees(nextOrder.bill.total)}</p>
                    <p className="truncate text-caption text-ink-500">{pharmacyName(nextOrder.pharmacy)}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-body-sm font-semibold text-ink-700"><Clock className="size-4 text-ink-400" />{nextOrder.deliverySlot}</p>
                  <Badge tone="caution" dot>{nextOrder.stage}</Badge>
                </div>
                <Button asChild variant="secondary" className="mt-4 w-full"><Link href={`/my/orders/${encodeURIComponent(nextOrder.code)}`}>Track order</Link></Button>
              </>
            ) : null}
          </UpcomingCard>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {rx.data ? (
            <Section title="Latest prescription" action={<Link href="/my/prescriptions" className="text-body-sm font-semibold text-brand-700 hover:underline">All</Link>} padded={false}>
              <Link href={`/my/prescriptions/${encodeURIComponent(rx.data.code)}`} className="block px-5 pb-4 hover:bg-ink-50/40 sm:px-6">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-tile bg-brand-50 text-brand-600"><FileText className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-semibold text-ink-900">{rx.data.doctor.name}</p>
                    <p className="truncate text-body-sm text-ink-500">{[rx.data.doctor.specialty, date(rx.data.issuedAt), rx.data.patient.name].filter(Boolean).join(' · ')}</p>
                  </div>
                  {rx.data.active ? <Badge tone="vital">Active</Badge> : <Badge>Completed</Badge>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {rx.data.items.slice(0, 6).map((i) => <span key={i.name} className="rounded-full bg-ink-50 px-2.5 py-0.5 text-caption font-medium text-ink-700">{i.name}</span>)}
                </div>
              </Link>
              {rx.data.items.length ? (
                <Link href={`/my/pharmacy?rx=${encodeURIComponent(rx.data.code)}`} className="flex items-center justify-between rounded-b-card border-t border-ink-50 bg-brand-50/60 px-5 py-3 text-body-sm font-semibold text-brand-700 hover:bg-brand-50 sm:px-6">
                  Reorder these medicines
                  <ArrowUpRight className="size-4" />
                </Link>
              ) : null}
            </Section>
          ) : null}

          <Section title="Recently added" action={<Link href="/my/records" className="text-body-sm font-semibold text-brand-700 hover:underline">Timeline</Link>}>
            {recent.error ? (
              <p className="text-body-sm text-critical-700">{recent.error}</p>
            ) : !recent.data ? (
              <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-tile bg-ink-50" />)}</div>
            ) : recent.data.length === 0 ? (
              <p className="text-body-sm text-ink-500">Nothing added recently. Your consultations, prescriptions and reports appear here.</p>
            ) : (
              <ul className="-mx-2 space-y-1">
                {recent.data.map((e) => {
                  const Icon = TL_ICON[e.type] ?? FileText
                  const href = portalHref(e.type, e.ref)
                  const row = (
                    <>
                      <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-ink-50 text-ink-500"><Icon className="size-[18px]" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-sm font-semibold text-ink-900">{e.title}</span>
                        <span className="block truncate text-caption text-ink-400">{e.meta} · {date(e.at)}</span>
                      </span>
                      {href ? <ChevronRight className="size-4 text-ink-300" /> : null}
                    </>
                  )
                  return <li key={`${e.type}:${e.ref}`}>{href ? <Link href={href} className="flex items-center gap-3 rounded-tile p-2 hover:bg-ink-50/70">{row}</Link> : <div className="flex items-center gap-3 p-2">{row}</div>}</li>
                })}
              </ul>
            )}
          </Section>
        </div>

        <aside className="space-y-5">
          <PlusCard m={membership.data} loading={membership.loading && !membership.data} />
          <div className="flex items-center gap-3 rounded-card bg-white px-5 py-4 shadow-tile">
            <ShieldCheck className="size-6 shrink-0 text-brand-600" />
            <p className="text-body-sm text-ink-500">Verified doctors · Licensed pharmacy · <span className="font-semibold text-ink-800">NABL labs</span></p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function UpcomingCard({ title, all, loading, error, empty, children }: { title: string; all: string; loading: boolean; error: string | null; empty: { text: string; cta: string; href: string }; children: React.ReactNode }) {
  return (
    <section className="flex min-h-56 min-w-0 flex-col rounded-card bg-white p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-caption font-bold tracking-[.08em] text-ink-400 uppercase">{title}</h3>
        <Link href={all} className="text-caption font-semibold text-brand-700 hover:underline">All</Link>
      </div>
      {loading ? (
        <div className="space-y-3" aria-busy>
          <div className="flex gap-3"><div className="size-11 animate-pulse rounded-tile bg-ink-50" /><div className="flex-1 space-y-2"><div className="h-4 w-3/4 animate-pulse rounded bg-ink-50" /><div className="h-3 w-1/2 animate-pulse rounded bg-ink-50" /></div></div>
          <div className="h-4 w-1/2 animate-pulse rounded bg-ink-50" />
          <div className="h-9 animate-pulse rounded-chip bg-ink-50" />
        </div>
      ) : error ? (
        <p className="text-body-sm text-critical-700">{error}</p>
      ) : children ? (
        <div className="flex flex-1 flex-col">{children}</div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <CalendarClock className="size-7 text-ink-200" />
          <p className="mt-2 text-body-sm font-semibold text-ink-700">{empty.text}</p>
          <Link href={empty.href} className="mt-1 text-body-sm font-semibold text-brand-700 hover:underline">{empty.cta}</Link>
        </div>
      )}
    </section>
  )
}

function PlusCard({ m, loading }: { m: Awaited<ReturnType<typeof getMembership>> | null; loading: boolean }) {
  if (loading) return <div className="h-44 animate-pulse rounded-card bg-ink-900/90" />
  const active = m?.status === 'active'
  const ended = m?.status === 'expired' || m?.status === 'cancelled'
  return (
    <Link href="/my/subscription" className="relative block overflow-hidden rounded-card bg-ink-900 p-5 text-white shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift">
      <span className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full bg-gold-500/20 blur-2xl" />
      <span className="relative flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-[12px] bg-gold-500"><Sparkles className="size-5" /></span>
        <span className="font-display text-body font-bold">KDC+ Plus</span>
        <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white/80 uppercase">{active ? 'Active' : ended ? 'Ended' : 'Subscriber prices'}</span>
      </span>
      {active ? (
        <>
          <p className="tnum relative mt-4 font-display text-[30px] leading-none font-extrabold">{rupees(m?.savings?.total ?? 0)}</p>
          <p className="relative mt-1.5 text-body-sm text-white/60">saved so far · {m?.discountPct}% off every bill · valid until {date(m?.renewsAt)}</p>
        </>
      ) : ended ? (
        <p className="relative mt-4 text-body-sm text-white/70">Your subscription has ended. Renew your subscription to get the subscriber price back on every consultation, medicine and test.</p>
      ) : (
        <p className="relative mt-4 text-body-sm text-white/70">Save on every consultation, medicine and test. Applied automatically at checkout.</p>
      )}
      <span className="relative mt-4 inline-flex items-center gap-1 text-body-sm font-semibold text-gold-300">{active ? 'View subscription' : ended ? 'Renew subscription' : 'See plans'}<ChevronRight className="size-4" /></span>
    </Link>
  )
}
