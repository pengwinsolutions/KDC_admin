'use client'
import Link from 'next/link'
import { ArrowDownRight, ArrowUpRight, ClipboardCheck, Crown, HandCoins, Headphones, IndianRupee, Stethoscope, Users, Video } from 'lucide-react'
import { RankedBars, StreamArea } from '@/components/charts/kit'
import { ErrorState, PageHeader, Panel, StatTile, StatusBadge, EmptyState } from '@/components/data/primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, percent, rupeeCompact, count } from '@/lib/format'
import { getOverview } from '@/services/dashboard.service'
import { nowIso } from '@/lib/clock'
import { cn } from '@/lib/utils'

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

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!data) return <DashboardSkeleton />
  const k = data.kpis
  return (
    <>
      <PageHeader title="Dashboard" description={`Operations overview as of ${date(nowIso())}`} actions={<Button variant="secondary" asChild><Link href="/reports">Open reports</Link></Button>} />
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Collected, 30 days" value={rupeeCompact(k.revenue30)} hint={<Delta value={k.revenueDelta} />} icon={IndianRupee} />
        <StatTile label="Consults completed" value={count(k.consults30)} hint={<Delta value={k.consultsDelta} />} icon={Video} />
        <StatTile label="Active patients" value={count(k.activePatients)} hint={`${count(k.patientsTotal)} registered`} icon={Users} />
        <StatTile label="Active doctors" value={count(k.activeDoctors)} hint={`${count(k.doctorsTotal)} on the platform`} icon={Stethoscope} />
        <StatTile label="KDC+ Plus subscribers" value={count(k.members)} hint={`+${count(k.newMembers)} in 30 days · ${rupeeCompact(k.memberRevenue30)}`} icon={Crown} gold />
        <StatTile label="Verification queue" value={count(k.queue)} hint={k.queueBreached ? `${count(k.queueBreached)} past SLA` : 'All within SLA'} icon={ClipboardCheck} />
        <StatTile label="Open tickets" value={count(k.openTickets)} hint={`${count(k.urgentTickets)} marked urgent`} icon={Headphones} />
        <StatTile label="Payouts due" value={rupeeCompact(k.payoutDue)} hint={`${count(k.payoutDueCount)} doctors`} icon={HandCoins} />
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Panel title="Collections by stream" description="Daily, last 30 days" className="xl:col-span-2">
          <StreamArea data={data.series} height={416} />
        </Panel>
        <div className="grid grid-cols-1 gap-3">
          <Panel title="Booking mode" description="Appointments, last 30 days"><RankedBars data={data.byMode} /></Panel>
          <Panel title="Top specialties" description="By appointment volume"><RankedBars data={data.topSpecialties} /></Panel>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Panel title="Verification queue" description="Oldest first needs attention" actions={<Button variant="ghost" size="sm" asChild><Link href="/doctors/verification">View queue</Link></Button>} flush>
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
        </Panel>
        <Panel title="High-priority tickets" description="Open and unresolved" actions={<Button variant="ghost" size="sm" asChild><Link href="/support">View tickets</Link></Button>} flush>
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
        </Panel>
      </div>
    </>
  )
}

function DashboardSkeleton() {
  return (
    <div aria-busy>
      <Skeleton className="mb-5 h-8 w-52" />
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className={cn('h-[104px] rounded-tile')} />)}</div>
      <Skeleton className="h-[340px] rounded-card" />
    </div>
  )
}
