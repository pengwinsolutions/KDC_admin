'use client'
/**
 * The portal's home (the app's home.tsx): a consultation running right now (Rejoin), greeting and
 * how to consult, lab tests and medicines (as the admin's feature switches allow), what's coming up
 * (next appointment, sample collection, medicine order) with one-tap actions, quick actions,
 * KDC+ Plus (savings for a member, the offer otherwise), the latest prescription and
 * recent records.
 */
import Link from 'next/link'
import { useState } from 'react'
import { Activity, ArrowUpRight, Bell, BotMessageSquare, Building2, CalendarClock, ChevronRight, Clock, FileText, FileUp, FlaskConical, Home, MapPin, Package, Phone, Pill, Search, ShieldCheck, Sparkles, Stethoscope, Truck, Upload, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date, dayMonth, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api/http'
import { getMe, pharmacyName, type AppointmentView, type OrderView, type PrescriptionView } from '@/services/portal/patient'
import { bannerClicked, getMembership, getPatientFeatures, listActiveLabBookings, listHomeBanners, type TimelineRow } from '@/services/portal/patient-account'
import { deliveryWindow, isDelayed, isPickup } from '@/services/portal/patient-pharmacy'
import { useSessionStore } from '@/store/session.store'
import { Badge, PageHero, Section, Tile, rupees } from './ui/premium'
import { greeting, modeLabel, portalHref, relationLabel, useUnreadCount } from './common'
import { photoSrc, searchDoctors } from '@/services/portal/patient-consult'
import { callLive } from './consult/appointment-ui'
import { DoctorTile, todayIst, usePlus } from './consult/shared'

const MODES = [
  { id: 'video', label: 'Video', sub: 'Face to face', icon: Video, tag: 'Popular' },
  { id: 'clinic', label: 'In-person', sub: 'Visit clinic', icon: Building2 },
]
// Lab tests and medicines have their own cards above, so the shortcuts are what's left (as in the app).
const QUICK: { label: string; sub: string; icon: typeof Stethoscope; href: string; tint: string; feature?: string }[] = [
  { label: 'Book a doctor', sub: 'Verified doctors', icon: Stethoscope, href: '/my/doctors', tint: 'bg-brand-50 text-brand-600' },
  { label: 'Upload a record', sub: 'Reports, prescriptions, scans', icon: FileUp, href: '/my/records?tab=documents&upload=1', tint: 'bg-ink-50 text-ink-600' },
  { label: 'Lab reports', sub: 'Your results', icon: Activity, href: '/my/reports', tint: 'bg-vital-50 text-vital-600', feature: 'diagnostics' },
  { label: 'Upload Rx', sub: 'Order from it', icon: Upload, href: '/my/pharmacy/prescription', tint: 'bg-caution-50 text-caution-600', feature: 'pharmacy' },
]
const TL_ICON = { consultation: Video, followup: CalendarClock, prescription: FileText, report: FlaskConical, lab: FlaskConical, pharmacy: Pill } as const

// Small pages only: the home needs the next one or the latest few, never whole lists.
const rowsOf = <T,>(r: { rows: T[] } | T[] | null | undefined): T[] => (Array.isArray(r) ? r : (r?.rows ?? []))
/** `awaitingNotes`: the call ended and the doctor is writing the notes (over for the patient). */
type HomeAppointment = AppointmentView & { awaitingNotes?: boolean }
/** Soonest first; unpaid holds aren't appointments yet, and a visit whose call ended isn't coming up. */
const fetchUpcoming = async () => rowsOf(await api.get<{ rows: HomeAppointment[] }>('/patient/appointments', { scope: 'upcoming', limit: 5 })).filter((a) => a.status !== 'pending_payment' && !a.awaitingNotes)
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

/** The patient's city first, the highest rated first within it. */
const fetchTopDoctors = async () => {
  const near = (await getMe().catch(() => null))?.city ?? undefined
  const list = (await searchDoctors({ sort: 'rating', near }, todayIst())).slice(0, 4)
  return { list, near: near && list[0]?.city?.trim().toLowerCase() === near.trim().toLowerCase() ? near : null }
}

/** App screens a banner may open (the app's list), as pages here. Other links open only over https. */
const BANNER_PAGE: Record<string, string> = { home: '/my', 'doctor-search': '/my/doctors', pharmacy: '/my/pharmacy', 'medicine-search': '/my/pharmacy/search', diagnostics: '/my/lab-tests', 'test-search': '/my/lab-tests/search', records: '/my/records', membership: '/my/subscription', 'orders-home': '/my/orders', appointments: '/my/appointments', family: '/my/profile?tab=family', help: '/my/help' }
const bannerHref = (link: string | null) => {
  const l = (link ?? '').trim()
  if (/^https:\/\/\S+$/i.test(l)) return l
  const screen = /^kdc(?:plus|patient):\/\/(?:s\/)?([\w-]+)\/?$/i.exec(l)?.[1]?.toLowerCase()
  return (screen && BANNER_PAGE[screen]) || null
}

/** Joinable from 10 minutes before until it ends (the waiting room opens on the appointment page). */
const joinable = (a: HomeAppointment, now: number) => a.mode !== 'clinic' && (['waiting', 'in_progress'].includes(a.status) || (Date.parse(a.startsAt) - now < 10 * 60_000 && Date.parse(a.endsAt) > now))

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
  const features = useResource(getPatientFeatures)
  const doctors = useResource(fetchTopDoctors)
  const plus = usePlus()
  // Until the switches load, everything shows (the server's default).
  const on = (key: string) => features.data?.(key) ?? true
  const labOn = on('diagnostics')
  const pharmacyOn = on('pharmacy')
  const quick = QUICK.filter((q) => !q.feature || on(q.feature))
  // A consultation the doctor is running right now: rejoin it from the top of Home.
  const liveCall = upcoming.data?.find((a) => callLive(a) && a.mode !== 'clinic') ?? null
  const [now] = useState(() => Date.now())
  const next = [...(upcoming.data ?? [])].filter((a) => Date.parse(a.endsAt) > now - 30 * 60_000).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null
  // Collections still ahead come first (not a sample already at the lab); one whose window passed says so rather than "Booking confirmed".
  const atLab = (b: { status: string }) => Number(['sample_collected', 'processing'].includes(b.status))
  const nextLab = [...(labs.data ?? [])].sort((a, b) => atLab(a) - atLab(b) || Number(Boolean(a.missed)) - Number(Boolean(b.missed)) || (a.slot?.startsAt ?? '').localeCompare(b.slot?.startsAt ?? ''))[0] ?? null
  const nextOrder = orders.data?.[0] ?? null
  // As on Orders: an order past its delivery window says so.
  const orderLate = nextOrder ? isDelayed(nextOrder, new Date(now)) : false

  return (
    <div className="space-y-6">
      {liveCall ? (
        <Link
          href={`/my/appointments/${encodeURIComponent(liveCall.code)}/call`}
          aria-label={`Rejoin your consultation with ${liveCall.doctor?.name ?? 'your doctor'}`}
          className="flex items-center gap-4 rounded-card bg-vital-600 p-4 text-white shadow-card transition-colors hover:bg-vital-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vital-600 sm:p-5"
        >
          <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-white/20">{liveCall.mode === 'audio' ? <Phone className="size-6" aria-hidden /> : <Video className="size-6" aria-hidden />}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-caption font-bold tracking-[.08em] text-white/85 uppercase">
              <span className="size-2 animate-pulse rounded-full bg-white" aria-hidden />
              Consultation in progress
            </span>
            <span className="mt-0.5 block truncate font-display text-title-sm font-bold">{liveCall.doctor?.name ?? 'Your doctor'} is on the call</span>
          </span>
          <span className="shrink-0 rounded-full bg-white px-4 py-2 text-body-sm font-bold text-vital-700 shadow-tile">Rejoin</span>
        </Link>
      ) : null}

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
        <Link href="/my/doctors" className="mb-4 flex h-12 max-w-md items-center gap-3 rounded-full bg-white px-4 text-body-sm text-ink-400 shadow-tile hover:text-ink-600 focus-visible:outline-2 focus-visible:outline-white">
          <Search className="size-5 shrink-0" aria-hidden />
          Search doctors or specialties
        </Link>
        <div className="grid max-w-md grid-cols-2 gap-2.5">
          {MODES.filter((m) => on(`consultations.${m.id}`)).map((m) => (
            <Link key={m.id} href={`/my/doctors?mode=${m.id}`} className="relative rounded-tile bg-white p-3.5 text-ink-900 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-white">
              {m.tag ? <span className="absolute -top-2 right-3 rounded-md bg-ink-900 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">{m.tag}</span> : null}
              <m.icon className="size-5 text-brand-600" />
              <p className="mt-2 text-body-sm font-bold">{m.label}</p>
              <p className="text-caption text-ink-400">{m.sub}</p>
            </Link>
          ))}
        </div>
      </PageHero>

      {labOn || pharmacyOn ? (
        <section aria-labelledby="home-tests-medicines">
          <h2 id="home-tests-medicines" className="font-display text-title-sm font-bold text-ink-900">Tests & medicines</h2>
          <p className="mt-0.5 text-body-sm text-ink-500">Lab tests at home and medicines to your door.</p>
          <div className={cn('mt-3 grid gap-4', labOn && pharmacyOn && 'sm:grid-cols-2')}>
            {labOn ? (
              <ServiceCard href="/my/lab-tests" icon={FlaskConical} title="Book a lab test" body="Home sample collection, reports online" cta="Book now" className="from-vital-600 to-vital-700" ctaClass="text-vital-700" />
            ) : null}
            {pharmacyOn ? (
              <ServiceCard href="/my/pharmacy" icon={Pill} title="Order medicines" body="Genuine medicines from trusted pharmacies" cta="Order now" className="from-brand-600 to-brand-800" ctaClass="text-brand-700" />
            ) : null}
          </div>
          {pharmacyOn ? (
            <Link href="/my/pharmacy/prescription" aria-label="Upload a prescription to order medicines" className="mt-3 flex items-center gap-3 rounded-card bg-white px-4 py-3 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600">
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand-50 text-brand-600"><Upload className="size-4" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-bold text-ink-900">Have a prescription?</span>
                <span className="block text-caption text-ink-500">Upload it and we’ll prepare your order</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
            </Link>
          ) : null}
        </section>
      ) : null}

      <HomeBanners />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {quick.map((q) => (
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
                    <Button asChild variant={callLive(next) ? 'success' : undefined} className="flex-1 shadow-cta"><Link href={`/my/appointments/${encodeURIComponent(next.code)}/call`}>{next.mode === 'audio' ? <Phone /> : <Video />}{callLive(next) ? 'Rejoin call' : 'Join now'}</Link></Button>
                  ) : next.mode === 'clinic' && next.doctor?.clinic?.address ? (
                    <Button asChild variant="secondary" className="flex-1"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([next.doctor.clinic.name, next.doctor.clinic.address, next.doctor.clinic.city].filter(Boolean).join(', '))}`} target="_blank" rel="noreferrer"><MapPin />Directions</a></Button>
                  ) : null}
                  <Button asChild variant="secondary" className="flex-1"><Link href={`/my/appointments/${encodeURIComponent(next.code)}`}>View details</Link></Button>
                </div>
              </>
            ) : null}
          </UpcomingCard>

          <UpcomingCard title="Sample collection" all="/my/lab-tests/bookings" loading={labs.loading && !labs.data} error={labs.error} empty={{ text: 'No tests booked', cta: 'Book a lab test', href: '/my/lab-tests' }}>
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
                  {nextLab.paymentRequired ? <Badge tone="caution" dot>Payment pending</Badge> : nextLab.missed ? <Badge tone="caution" dot>{nextLab.method === 'lab_visit' ? 'Visit window passed' : 'Collection window passed'}</Badge> : <Badge tone="vital" dot>{nextLab.stage}</Badge>}
                </div>
                <Button asChild variant="secondary" className="mt-4 w-full"><Link href={`/my/lab-tests/bookings/${encodeURIComponent(nextLab.code)}`}>Track booking</Link></Button>
              </>
            ) : null}
          </UpcomingCard>

          <UpcomingCard title="Medicine order" all="/my/orders" loading={orders.loading && !orders.data} error={orders.error} empty={{ text: 'No orders on the way', cta: 'Order medicines', href: '/my/pharmacy' }}>
            {nextOrder ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-caution-50 text-caution-600">{nextOrder.status === 'out_for_delivery' && !isPickup(nextOrder) ? <Truck className="size-5" /> : <Package className="size-5" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-semibold text-ink-900">{nextOrder.itemCount} {nextOrder.itemCount === 1 ? 'item' : 'items'} · {rupees(nextOrder.bill.total)}</p>
                    <p className="truncate text-caption text-ink-500">{pharmacyName(nextOrder.pharmacy)}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-body-sm font-semibold text-ink-700"><Clock className="size-4 text-ink-400" />{orderLate ? `Was due ${deliveryWindow(nextOrder.deliverySlot)}` : isPickup(nextOrder) ? (nextOrder.status === 'out_for_delivery' ? 'Ready to collect' : `Collect ${deliveryWindow(nextOrder.deliverySlot)}`) : nextOrder.deliverySlot}</p>
                  <Badge tone="caution" dot>{orderLate ? 'Delayed' : nextOrder.stage}</Badge>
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
          {on('membership') ? <PlusCard m={membership.data} loading={membership.loading && !membership.data} /> : null}
          <div className="flex items-center gap-3 rounded-card bg-white px-5 py-4 shadow-tile">
            <ShieldCheck className="size-6 shrink-0 text-brand-600" />
            <p className="text-body-sm text-ink-500">Verified doctors · Licensed pharmacy · <span className="font-semibold text-ink-800">NABL labs</span></p>
          </div>
        </aside>
      </div>

      {doctors.data?.list.length ? (
        <section aria-labelledby="home-doctors" className="pb-16">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 id="home-doctors" className="font-display text-title-sm font-bold text-ink-900">{doctors.data.near ? 'Doctors near you' : 'Top doctors for you'}</h2>
              <p className="text-body-sm text-ink-500">{doctors.data.near ? `In ${doctors.data.near} first` : 'Highest rated on KDC+'}</p>
            </div>
            <Link href="/my/doctors" className="shrink-0 text-body-sm font-semibold text-brand-700 hover:underline">See all</Link>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4 [&>*]:min-w-0">
            {doctors.data.list.map((d) => <DoctorTile key={d.code} d={d} rate={plus?.rate ?? 0} />)}
          </div>
        </section>
      ) : null}

      <Link href="/my/assistant" aria-label="Ask KDC+ Assistant" className="fixed right-5 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 grid size-14 place-items-center rounded-full bg-brand-600 text-white shadow-lift transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 lg:bottom-6 print:hidden">
        <BotMessageSquare className="size-7" aria-hidden />
      </Link>
    </div>
  )
}

/** Banners an admin publishes (Content); none, or a failed load, shows nothing. */
function HomeBanners() {
  const banners = useResource(listHomeBanners).data ?? []
  if (!banners.length) return null
  return (
    <section aria-label="Offers and updates" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {banners.slice(0, 3).map((b) => {
        const href = bannerHref(b.link)
        const src = photoSrc(b.imageUrl)
        const body = (
          <>
            <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-tile bg-brand-50 text-brand-600">
              <Sparkles className="size-5" aria-hidden />
              {/* eslint-disable-next-line @next/next/no-img-element -- an admin's picture; the icon stays if it can't load */}
              {src ? <img src={src} alt="" className="absolute inset-0 size-full object-cover" onError={(e) => e.currentTarget.remove()} /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-sm font-bold text-ink-900">{b.title}</span>
              {b.subtitle ? <span className="block text-caption text-ink-500">{b.subtitle}</span> : null}
            </span>
          </>
        )
        const cls = 'flex items-center gap-3 rounded-card bg-white p-3.5 shadow-tile'
        if (!href) return <div key={b.id} className={cls}>{body}</div>
        return (
          <Link key={b.id} href={href} {...(href.startsWith('/') ? {} : { target: '_blank', rel: 'noreferrer' })} onClick={() => void bannerClicked(b.id).catch(() => undefined)} className={cn(cls, 'transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600')}>
            {body}
            <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
          </Link>
        )
      })}
    </section>
  )
}

/** One of the two "Tests & medicines" cards: a gradient tile with its call to action pinned to the bottom. */
function ServiceCard({ href, icon: Icon, title, body, cta, className, ctaClass }: { href: string; icon: typeof Pill; title: string; body: string; cta: string; className: string; ctaClass: string }) {
  return (
    <Link
      href={href}
      className={cn('relative flex min-h-44 flex-col overflow-hidden rounded-card bg-gradient-to-br p-5 text-white shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600', className)}
    >
      <span className="pointer-events-none absolute -top-8 -right-8 size-28 rounded-full bg-white/10" aria-hidden />
      <span className="pointer-events-none absolute -bottom-10 -left-6 size-24 rounded-full bg-white/5" aria-hidden />
      <span className="relative grid size-11 place-items-center rounded-[13px] bg-white/20"><Icon className="size-5" aria-hidden /></span>
      <span className="relative mt-3 font-display text-body-lg font-bold">{title}</span>
      <span className="relative mt-1 text-body-sm text-white/80">{body}</span>
      <span className="min-h-4 flex-1" aria-hidden />
      <span className={cn('relative inline-flex items-center gap-1 self-start rounded-full bg-white px-3.5 py-1.5 text-caption font-bold shadow-tile', ctaClass)}>
        {cta}
        <ChevronRight className="size-3.5" strokeWidth={2.8} aria-hidden />
      </span>
    </Link>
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
          <p className="relative mt-1.5 text-body-sm text-white/60">saved so far · {m?.rates ? `up to ${Math.max(m.rates.consultations, m.rates.pharmacy, m.rates.diagnostics)}% off` : `${m?.discountPct}% off every bill`} · valid until {date(m?.renewsAt)}</p>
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
