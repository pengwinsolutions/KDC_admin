'use client'
import Link from 'next/link'
import { ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, ClipboardCheck, Crown, HandCoins, Headphones, IndianRupee, Stethoscope, Users, Video } from 'lucide-react'
import { RankedBars, StreamArea } from '@/components/charts/kit'
import { TodayAndMoney } from './DashboardDetails'
import { ErrorState, Panel, StatTile, StatusBadge, EmptyState } from '@/components/data/primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, percent, rupeeCompact, count } from '@/lib/format'
import { getOverview } from '@/services/dashboard.service'
import { nowIso } from '@/lib/clock'
import { cn } from '@/lib/utils'
import { can, useSessionStore } from '@/store/session.store'

function Delta({ value }: { value: number }) {
  const up = value >= 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className="inline-flex items-center gap-0.5 font-medium text-ink-500">
      <Icon className="size-3.5" />
      {percent(Math.abs(value), 1)} vs prior 30d
    </span>
  )
}

export function DashboardScreen() {
  const { data, error, reload } = useResource(getOverview)
  const name = useSessionStore((st) => st.session?.name)

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!data) return <DashboardSkeleton />
  const k = data.kpis
  // Queues this admin's role can't open: no link to them, and no "0" that reads as an empty queue.
  const seeQueue = can('verification.view')
  const seeTickets = can('support.view')
  // Figures the server left out for this role: a dash and a note, not a 0 that reads as real.
  const hidden = new Set(data.hidden ?? [])
  const shown = (key: keyof typeof k, value: string) => (hidden.has(key) ? '—' : value)
  const note = (key: keyof typeof k, hint: React.ReactNode) => (hidden.has(key) ? 'Not in your role' : hint)
  return (
    <>
      <Hero
        name={name}
        showQueue={seeQueue}
        stats={[
          ...(seeQueue ? [{ label: 'Verification queue', value: count(k.queue), href: '/doctors/verification' }] : []),
          ...(seeTickets ? [{ label: 'Open tickets', value: count(k.openTickets), href: '/support' }] : []),
          ...(hidden.has('payoutDue') ? [] : [{ label: 'Payouts due', value: rupeeCompact(k.payoutDue), href: '/reports' }]),
        ]}
      />
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile label="Collected, 30 days" value={shown('revenue30', rupeeCompact(k.revenue30))} hint={note('revenue30', <Delta value={k.revenueDelta} />)} icon={IndianRupee} />
        <StatTile label="Consults completed" value={shown('consults30', count(k.consults30))} hint={note('consults30', <Delta value={k.consultsDelta} />)} icon={Video} />
        <StatTile label="Active patients" value={shown('activePatients', count(k.activePatients))} hint={note('activePatients', `${count(k.patientsTotal)} registered`)} icon={Users} />
        <StatTile label="Active doctors" value={shown('activeDoctors', count(k.activeDoctors))} hint={note('activeDoctors', `${count(k.doctorsTotal)} on the platform`)} icon={Stethoscope} />
        <StatTile label="KDC+ Plus subscribers" value={shown('members', count(k.members))} hint={note('members', `+${count(k.newMembers)} in 30 days · ${rupeeCompact(k.memberRevenue30)}`)} icon={Crown} gold />
        <StatTile label="Verification queue" value={seeQueue ? count(k.queue) : '—'} hint={!seeQueue ? 'Not in your role' : k.queueBreached ? `${count(k.queueBreached)} past SLA` : 'All within SLA'} icon={ClipboardCheck} />
        <StatTile label="Open tickets" value={seeTickets ? count(k.openTickets) : '—'} hint={seeTickets ? `${count(k.urgentTickets)} marked urgent` : 'Not in your role'} icon={Headphones} />
        <StatTile label="Payouts due" value={shown('payoutDue', rupeeCompact(k.payoutDue))} hint={note('payoutDue', `${count(k.payoutDueCount)} doctors`)} icon={HandCoins} />
      </div>
      <TodayAndMoney series={data.series} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Collections by stream" description="Daily, last 30 days" className="xl:col-span-2">
          <StreamArea data={data.series} height={416} />
        </Panel>
        <div className="grid grid-cols-1 gap-4">
          <Panel title="Booking mode" description="Appointments, last 30 days"><RankedBars data={data.byMode} /></Panel>
          <Panel title="Top specialties" description="By appointment volume"><RankedBars data={data.topSpecialties} /></Panel>
        </div>
      </div>
      {seeQueue || seeTickets ? <div className={cn('mt-4 grid grid-cols-1 gap-4', seeQueue && seeTickets && 'xl:grid-cols-2')}>
        {seeQueue ? <Panel title="Verification queue" description="Oldest first needs attention" actions={<Button variant="ghost" size="sm" asChild><Link href="/doctors/verification">View queue</Link></Button>} flush>
          {data.queuePreview.length ? (
            <ul className="divide-y divide-ink-50 pb-1">
              {data.queuePreview.map((a) => (
                <li key={a.id}>
                  <Link href={`/doctors/verification/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-ink-50/50">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink-800">{a.name}</span>
                      <span className="block truncate text-caption text-ink-400">{a.specialty} · SLA {dateTime(a.slaDueAt)}</span>
                    </span>
                    <StatusBadge status={a.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="Queue is clear" />}
        </Panel> : null}
        {seeTickets ? <Panel title="High-priority tickets" description="Open and unresolved" actions={<Button variant="ghost" size="sm" asChild><Link href="/support">View tickets</Link></Button>} flush>
          {data.ticketsPreview.length ? (
            <ul className="divide-y divide-ink-50 pb-1">
              {data.ticketsPreview.map((t) => (
                <li key={t.id}>
                  <Link href="/support" className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-ink-50/50">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink-800">{t.subject}</span>
                      <span className="block truncate text-caption text-ink-400">{t.requesterName} · {dateTime(t.updatedAt)}</span>
                    </span>
                    <StatusBadge label={t.priority} tone={t.priority === 'Urgent' ? 'pending' : 'info'} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No high-priority tickets" />}
        </Panel> : null}
      </div> : null}
    </>
  )
}

function greeting(iso: string) {
  const h = new Date(iso).getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** Welcome banner: who is signed in, today, and the three numbers that usually need someone. */
function Hero({ name, stats, showQueue }: { name?: string; stats: { label: string; value: string; href: string }[]; showQueue: boolean }) {
  const now = nowIso()
  return (
    <section className="hero-gradient relative mb-5 overflow-hidden rounded-[24px] px-6 py-6 text-white shadow-card sm:px-8">
      <span className="pointer-events-none absolute -top-16 right-24 size-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
      <span className="pointer-events-none absolute -bottom-20 -left-10 size-56 rounded-full bg-cyan-300/20 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-caption font-medium text-white/75">
            <CalendarDays className="size-3.5" />
            {date(now)} · Operations overview
          </p>
          <h1 className="mt-1.5 font-display text-[30px] leading-9 font-extrabold tracking-tight">
            {greeting(now)}{name ? `, ${name.split(' ')[0]}` : ''}
          </h1>
          <p className="mt-1 max-w-xl text-body-sm text-white/80">Here’s what’s happening across KDC+ today: care, commerce and the queues that need you.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild className="bg-white text-brand-700 shadow-none hover:bg-white/90">
              <Link href="/reports"><BarChart3 />Open reports</Link>
            </Button>
            {showQueue ? (
              <Button asChild variant="ghost" className="bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20 hover:text-white">
                <Link href="/doctors/verification"><ClipboardCheck />Verification queue</Link>
              </Button>
            ) : null}
          </div>
        </div>
        <div className={cn('grid w-full gap-2.5 sm:w-auto', ['grid-cols-1', 'grid-cols-2', 'grid-cols-3'][stats.length - 1])}>
          {stats.map((st) => (
            <Link key={st.label} href={st.href} className="min-w-[120px] rounded-[16px] bg-white/10 px-4 py-3 ring-1 ring-white/20 backdrop-blur transition-colors hover:bg-white/20">
              <span className="tnum block font-display text-[24px] leading-8 font-extrabold">{st.value}</span>
              <span className="block truncate text-caption text-white/75">{st.label}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

function DashboardSkeleton() {
  return (
    <div aria-busy>
      <Skeleton className="mb-5 h-[176px] rounded-[24px]" />
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className={cn('h-[112px] rounded-[18px]')} />)}</div>
      <Skeleton className="h-[340px] rounded-card" />
    </div>
  )
}
