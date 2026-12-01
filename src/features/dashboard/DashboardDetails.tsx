'use client'
/**
 * The detailed half of the dashboard: today's appointments, live consultations,
 * money, the pharmacy / labs / support / KDC+ Plus modules, and doctors and
 * patients. Every number comes from that module's own summary endpoint (the same
 * ones its page uses). A section this admin's role can't read is simply left out.
 */
import Link from 'next/link'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import { ArrowRight, Crown, Flag, FlaskConical, Gauge, Headphones, Pill, Radio, Signal, Stethoscope, Timer, Users } from 'lucide-react'
import { STREAM_COLORS, streamLabel } from '@/components/charts/kit'
import { Panel } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { count, percent, rupee, rupeeCompact } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getAppointmentSummary } from '@/services/appointments.service'
import { getConsultationStats } from '@/services/consultations.service'
import { getDoctorStats } from '@/services/doctors.service'
import { getLabStats } from '@/services/labs.service'
import { getMembershipStats } from '@/services/membership.service'
import { getPatientStats } from '@/services/patients.service'
import { getPaymentStats } from '@/services/payments.service'
import { getPharmacyStats } from '@/services/pharmacy.service'
import { getSupportStats } from '@/services/support.service'
import { can } from '@/store/session.store'

const opt = <T,>(p: Promise<T>) => p.catch(() => null)
/** Skips the request when this admin's role lacks the permission (no 403 in the console). */
const optIf = <T,>(slug: string, load: () => Promise<T>) => (can(slug) ? opt(load()) : Promise.resolve(null))

async function loadDetails() {
  const [appts, consults, payments, pharmacy, labs, support, members, doctors, patients] = await Promise.all([
    optIf('appointments.view', getAppointmentSummary),
    optIf('consultations.view', getConsultationStats),
    optIf('payments.view', getPaymentStats),
    optIf('pharmacy.view', getPharmacyStats),
    optIf('labs.view', getLabStats),
    optIf('support.view', getSupportStats),
    optIf('membership.view', getMembershipStats),
    optIf('doctors.view', getDoctorStats),
    optIf('patients.view', getPatientStats),
  ])
  return { appts, consults, payments, pharmacy, labs, support, members, doctors, patients }
}

type Series = Record<string, string | number>[]

/** Today, money: the row under the KPI tiles. */
export function TodayAndMoney({ series }: { series: Series }) {
  const { data } = useResource(loadDetails)
  if (!data) return <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-3"><div className="h-[248px] animate-pulse rounded-[20px] bg-white shadow-tile xl:col-span-2" /><div className="h-[248px] animate-pulse rounded-[20px] bg-white shadow-tile" /></div>
  return (
    <>
      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        {data.appts ? <TodayPanel appts={data.appts} consults={data.consults} wide={!data.payments} /> : null}
        {data.payments ? <MoneyPanel payments={data.payments} series={series} wide={!data.appts} /> : null}
      </div>
      <Modules data={data} />
      <People doctors={data.doctors} patients={data.patients} />
    </>
  )
}

/* ------------------------------------------------------------------ Today */

type Appts = NonNullable<Awaited<ReturnType<typeof getAppointmentSummary>>>
type Consults = NonNullable<Awaited<ReturnType<typeof getConsultationStats>>>

/** wide: no Money panel beside it (no finance access), so it takes the whole row. */
function TodayPanel({ appts, consults, wide }: { appts: Appts; consults: Consults | null; wide?: boolean }) {
  // Status colours as everywhere else: amber waiting, blue moving, green done, grey stopped.
  const parts = [
    { label: 'Upcoming', value: appts.upcoming, color: '#38bdf8' },
    { label: 'Waiting', value: appts.waiting, color: '#d99c2b' },
    { label: 'In progress', value: appts.inProgress, color: '#0068c8' },
    { label: 'Completed', value: appts.completed, color: '#309840' },
    { label: 'Cancelled', value: appts.cancelled, color: '#90a4b6' },
  ]
  const total = parts.reduce((s, p) => s + p.value, 0)
  return (
    <Panel title="Today at a glance" description="Appointments booked for today, by where they are now" className={wide ? 'xl:col-span-3' : 'xl:col-span-2'} actions={<ModuleLink href="/appointments" label="Appointments" />}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="tnum font-display text-[40px] leading-none font-extrabold tracking-tight text-ink-900">{count(appts.total)}</div>
          <div className="mt-1 text-caption text-ink-400">appointments today</div>
        </div>
        {consults ? (
          <div className="flex flex-wrap gap-2.5">
            <LiveChip icon={Radio} label="Live now" value={count(consults.live)} tint="from-brand-600 to-brand-400" pulse={consults.live > 0} />
            <LiveChip icon={Users} label="Waiting room" value={count(consults.waiting)} tint="from-violet-600 to-violet-400" />
            <LiveChip icon={Timer} label="Average wait" value={`${count(consults.avgWait)} min`} tint="from-cyan-600 to-cyan-400" />
          </div>
        ) : null}
      </div>
      <div className="mt-5 flex h-3.5 w-full overflow-hidden rounded-full bg-ink-50" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {total ? parts.filter((p) => p.value).map((p) => <span key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} className="h-full first:rounded-l-full last:rounded-r-full" />) : null}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {parts.map((p) => (
          <div key={p.label} className="rounded-[14px] bg-ink-50/60 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-caption text-ink-500">
              <span className="size-2 rounded-full" style={{ background: p.color }} />
              <span className="truncate">{p.label}</span>
            </div>
            <div className="tnum mt-0.5 font-display text-[20px] leading-7 font-bold text-ink-900">{count(p.value)}</div>
          </div>
        ))}
      </div>
      {consults ? (
        <>
          <div className="mt-5 mb-2.5 text-micro font-semibold tracking-wide text-ink-400 uppercase">Consultation quality</div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <QualityCell icon={Signal} label="Poor connections" value={count(consults.poor)} good={consults.poor === 0} />
            <QualityCell icon={Flag} label="Flagged sessions" value={count(consults.flagged)} good={consults.flagged === 0} />
            <QualityCell icon={Gauge} label="Average latency" value={consults.avgLatency ? `${count(consults.avgLatency)} ms` : '—'} good />
          </div>
        </>
      ) : null}
    </Panel>
  )
}

/** A quality measure: a neutral chip when all is well, amber when there is something to look at. */
function QualityCell({ icon: Icon, label, value, good }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; good: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 rounded-[14px] px-3.5 py-3 ring-1', good ? 'bg-white ring-ink-100' : 'bg-caution-50 ring-caution-200')}>
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-[10px]', good ? 'bg-ink-50 text-ink-500' : 'bg-caution-100 text-caution-700')}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="tnum block text-body font-bold text-ink-900">{value}</span>
        <span className="block truncate text-caption text-ink-400">{label}</span>
      </span>
    </div>
  )
}

function LiveChip({ icon: Icon, label, value, tint, pulse }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; tint: string; pulse?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 rounded-[14px] bg-white px-3 py-2 ring-1 ring-ink-100">
      <span className={cn('relative grid size-8 place-items-center rounded-[10px] bg-linear-to-br text-white', tint)}>
        <Icon className="size-4" />
        {pulse ? <span className="absolute -top-0.5 -right-0.5 size-2.5 animate-ping rounded-full bg-critical-500" /> : null}
      </span>
      <span className="leading-tight">
        <span className="tnum block text-body font-bold text-ink-900">{value}</span>
        <span className="block text-micro text-ink-400">{label}</span>
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ Money */

type Payments = NonNullable<Awaited<ReturnType<typeof getPaymentStats>>>

/** wide: no Today panel beside it (no appointments access), so it takes the whole row. */
function MoneyPanel({ payments, series, wide }: { payments: Payments; series: Series; wide?: boolean }) {
  const mix = Object.keys(STREAM_COLORS)
    .map((k) => ({ name: streamLabel(k), key: k, value: series.reduce((s, d) => s + Number(d[k] ?? 0), 0) }))
    .filter((m) => m.value > 0)
  const mixTotal = mix.reduce((s, m) => s + m.value, 0)
  const net = payments.collected - payments.refunded
  return (
    <Panel title="Money, last 30 days" description="Online payments through Cashfree" className={wide ? 'xl:col-span-3' : undefined} actions={<ModuleLink href="/finance/transactions" label="Transactions" />}>
      <div className={cn(wide && 'gap-6 lg:flex lg:items-center')}>
      <div className={cn('flex items-center gap-4', wide && 'lg:w-1/2')}>
        <div className="relative size-[132px] shrink-0">
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 132, height: 132 }}>
            <PieChart>
              <Pie data={mix.length ? mix : [{ name: 'None', key: 'none', value: 1 }]} dataKey="value" innerRadius={44} outerRadius={64} paddingAngle={mix.length > 1 ? 3 : 0} stroke="none" isAnimationActive={false}>
                {(mix.length ? mix : [{ key: 'none' }]).map((m) => <Cell key={m.key} fill={m.key === 'none' ? '#EDF2F7' : STREAM_COLORS[m.key]} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="tnum font-display text-[17px] leading-5 font-extrabold text-ink-900">{rupeeCompact(payments.collected)}</div>
              <div className="text-micro text-ink-400">collected</div>
            </div>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {mix.length ? mix.map((m) => (
            <li key={m.key} className="flex items-center gap-2 text-caption text-ink-500">
              <span className="size-2 shrink-0 rounded-full" style={{ background: STREAM_COLORS[m.key] }} />
              <span className="truncate">{m.name}</span>
              <span className="tnum ml-auto font-semibold text-ink-800">{percent((m.value / mixTotal) * 100, 0)}</span>
            </li>
          )) : <li className="text-caption text-ink-400">No collections yet</li>}
        </ul>
      </div>
      <div className={cn('mt-4 grid grid-cols-2 gap-2', wide && 'lg:mt-0 lg:flex-1 lg:grid-cols-4')}>
        <MoneyCell label="Net" value={rupee(net)} strong />
        <MoneyCell label="Refunded" value={rupee(payments.refunded)} />
        <MoneyCell label="Pending" value={rupee(payments.pending)} />
        <MoneyCell label="Success rate" value={percent(payments.successRate, 0)} hint={payments.failed ? `${count(payments.failed)} failed` : 'No failures'} />
      </div>
      </div>
    </Panel>
  )
}

function MoneyCell({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={cn('rounded-[14px] px-3 py-2.5', strong ? 'bg-linear-to-br from-brand-600 to-violet-600 text-white' : 'bg-ink-50/60')}>
      <div className={cn('text-micro', strong ? 'text-white/75' : 'text-ink-400')}>{label}</div>
      <div className={cn('tnum font-display text-[17px] leading-6 font-bold', strong ? 'text-white' : 'text-ink-900')}>{value}</div>
      {hint ? <div className="text-micro text-ink-400">{hint}</div> : null}
    </div>
  )
}

/* --------------------------------------------------------------- Modules */

type Details = Awaited<ReturnType<typeof loadDetails>>

type ModuleCard = { title: string; href: string; icon: React.ComponentType<{ className?: string }>; gradient: string; headline: { value: string; label: string }; rows: [string, string][] }

/** Columns follow how many module cards this admin's role shows, so the row never has a hole. */
const MODULE_COLS: Record<number, string> = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4' }

function Modules({ data }: { data: Details }) {
  const cards: (ModuleCard | null)[] = [
    data.pharmacy && {
      title: 'Pharmacy', href: '/pharmacy', icon: Pill, gradient: 'from-sky-500 to-blue-600',
      headline: { value: count(data.pharmacy.active), label: 'active orders' },
      rows: [['Prescriptions to verify', count(data.pharmacy.rxPending)], ['Delivered', count(data.pharmacy.delivered)], ['Late', count(data.pharmacy.late)], ['Partner stores', count(data.pharmacy.partners)]],
    },
    data.labs && {
      title: 'Labs', href: '/labs', icon: FlaskConical, gradient: 'from-violet-500 to-purple-700',
      headline: { value: count(data.labs.inProgress), label: 'tests in progress' },
      rows: [['Reports ready', count(data.labs.reportsReady)], ['Active labs', count(data.labs.active)], ['NABL expiring', count(data.labs.nablExpiring)]],
    },
    data.support && {
      title: 'Support', href: '/support', icon: Headphones, gradient: 'from-fuchsia-500 to-pink-600',
      headline: { value: count(data.support.open), label: 'open tickets' },
      rows: [['In progress', count(data.support.inProgress)], ['Waiting on requester', count(data.support.waiting)], ['Unassigned', count(data.support.unassigned)], ['Urgent', count(data.support.urgent)]],
    },
    data.members && {
      title: 'KDC+ Plus', href: '/subscriptions', icon: Crown, gradient: 'from-amber-400 to-yellow-600',
      headline: { value: count(data.members.active), label: 'active members' },
      rows: [['New in 30 days', count(data.members.newLast30)], ['Expiring soon', count(data.members.expiring)], ['Auto-renew', percent(data.members.autoRenewPct, 0)], ['Revenue', rupeeCompact(data.members.revenue)]],
    },
  ]
  const shown = cards.filter((c): c is ModuleCard => c !== null)
  if (!shown.length) return null
  return (
    <div className={cn('mb-4 grid grid-cols-1 gap-4', MODULE_COLS[shown.length])}>
      {shown.map((c) => (
        <Link key={c.title} href={c.href} className="group overflow-hidden rounded-[20px] bg-white shadow-tile transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card">
          <div className={cn('relative overflow-hidden bg-linear-to-br px-5 pt-4 pb-5 text-white', c.gradient)}>
            <span className="pointer-events-none absolute -top-8 -right-8 size-28 rounded-full bg-white/15" aria-hidden />
            <div className="relative flex items-center justify-between">
              <span className="flex items-center gap-2 text-body-sm font-bold"><span className="grid size-8 place-items-center rounded-[10px] bg-white/20"><c.icon className="size-4" /></span>{c.title}</span>
              <ArrowRight className="size-4 opacity-70 transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="relative mt-3 flex items-baseline gap-2">
              <span className="tnum font-display text-[32px] leading-none font-extrabold">{c.headline.value}</span>
              <span className="text-caption text-white/80">{c.headline.label}</span>
            </div>
          </div>
          <dl className="divide-y divide-ink-50 px-5 py-1.5">
            {c.rows.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-2 text-body-sm">
                <dt className="text-ink-500">{k}</dt>
                <dd className="tnum font-semibold text-ink-900">{v}</dd>
              </div>
            ))}
          </dl>
        </Link>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------- People */

type DoctorStats = NonNullable<Awaited<ReturnType<typeof getDoctorStats>>>
type PatientStats = NonNullable<Awaited<ReturnType<typeof getPatientStats>>>

function People({ doctors, patients }: { doctors: DoctorStats | null; patients: PatientStats | null }) {
  if (!doctors && !patients) return null
  return (
    <div className={cn('mb-4 grid grid-cols-1 gap-4', doctors && patients && 'xl:grid-cols-2')}>
      {doctors ? (
        <Panel title="Doctors" description="Availability and verification" actions={<ModuleLink href="/doctors" label="Doctors" />}>
          <div className="flex items-center gap-4">
            <Badge icon={Stethoscope} gradient="from-blue-600 to-indigo-500" />
            <Headline value={count(doctors.total)} label="doctors on KDC+" sub={`${count(doctors.newThisMonth)} joined this month · ${count(doctors.newLastMonth)} last month`} />
          </div>
          <div className="mt-4 space-y-3">
            <Meter label="On duty now" value={doctors.onDutyNow} of={doctors.active} color="#0068c8" />
            <Meter label="On leave" value={doctors.onLeave} of={doctors.active} color="#7c3aed" />
            <Meter label="Awaiting verification" value={doctors.awaitingVerification} of={doctors.total} color="#d99c2b" />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Mini label="Average rating" value={doctors.avgRating != null ? doctors.avgRating.toFixed(1) : '—'} hint={`${count(doctors.reviews)} reviews`} />
            <Mini label="Consults today" value={count(doctors.consultsToday)} hint={`${count(doctors.completedToday)} completed`} />
            <Mini label="Suspended" value={count(doctors.suspended)} />
          </div>
        </Panel>
      ) : null}
      {patients ? (
        <Panel title="Patients" description="Growth and activity" actions={<ModuleLink href="/patients" label="Patients" />}>
          <div className="flex items-center gap-4">
            <Badge icon={Users} gradient="from-cyan-500 to-sky-600" />
            <Headline value={count(patients.total)} label="registered patients" sub={growth(patients.newThisMonth, patients.newLastMonth)} />
          </div>
          <div className="mt-4 space-y-3">
            <Meter label="Active in the last 30 days" value={patients.active30d} of={patients.total} color="#0891b2" />
            <Meter label="KDC+ Plus members" value={patients.members} of={patients.total} color="#c9a646" />
            <Meter label="Suspended" value={patients.suspended} of={patients.total} color="#90a4b6" />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Mini label="New this month" value={count(patients.newThisMonth)} />
            <Mini label="New last month" value={count(patients.newLastMonth)} />
            <Mini label="Active, 30 days" value={count(patients.active30d)} />
          </div>
        </Panel>
      ) : null}
    </div>
  )
}

function growth(now: number, before: number) {
  if (!before) return now ? `${count(now)} new this month` : 'No new patients this month'
  const d = ((now - before) / before) * 100
  return `${count(now)} new this month · ${d >= 0 ? '+' : '−'}${percent(Math.abs(d), 0)} vs last month`
}

function Badge({ icon: Icon, gradient }: { icon: React.ComponentType<{ className?: string }>; gradient: string }) {
  return (
    <span className={cn('grid size-12 shrink-0 place-items-center rounded-[14px] bg-linear-to-br text-white shadow-[0_10px_20px_-10px_rgba(7,23,36,0.5)]', gradient)}>
      <Icon className="size-5" />
    </span>
  )
}

function Headline({ value, label, sub }: { value: string; label: string; sub: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-2">
        <span className="tnum font-display text-[30px] leading-9 font-extrabold tracking-tight text-ink-900">{value}</span>
        <span className="text-body-sm text-ink-500">{label}</span>
      </div>
      <div className="truncate text-caption text-ink-400">{sub}</div>
    </div>
  )
}

function Meter({ label, value, of, color }: { label: string; value: number; of: number; color: string }) {
  const pct = of ? Math.min(100, (value / of) * 100) : 0
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-caption">
        <span className="text-ink-500">{label}</span>
        <span className="tnum font-semibold text-ink-800">{count(value)}<span className="font-normal text-ink-400"> / {count(of)}</span></span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ink-50">
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${color}aa, ${color})` }} />
      </div>
    </div>
  )
}

function Mini({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[14px] bg-ink-50/60 px-3 py-2.5">
      <div className="truncate text-micro text-ink-400">{label}</div>
      <div className="tnum font-display text-[18px] leading-6 font-bold text-ink-900">{value}</div>
      {hint ? <div className="truncate text-micro text-ink-400">{hint}</div> : null}
    </div>
  )
}

function ModuleLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-caption font-semibold text-brand-700 transition-colors hover:bg-brand-100">
      {label}
      <ArrowRight className="size-3.5" />
    </Link>
  )
}

