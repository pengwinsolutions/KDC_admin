'use client'
import { useCallback, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Ban, CalendarCheck, CalendarClock, Crown, Download, IndianRupee, Medal, Pause, Pencil, Play, Send, Stethoscope, Trash2, Undo2, UserPlus, Video, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Donut, RankedBars, STREAM_COLORS, StreamArea, streamLabel } from '@/components/charts/kit'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { Avatar, EmptyState, ErrorState, PageHeader, Panel, StatTile } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { downloadCsv } from '@/lib/csv'
import { LIVE } from '@/lib/api/config'
import { api, saveBlob } from '@/lib/api/http'
import { count, date, percent, rupee, rupeeCompact } from '@/lib/format'
import { plainOpts } from '@/lib/options'
import { cn } from '@/lib/utils'
import { act } from '@/lib/task'
import { deleteScheduledReport, getReport, listReportKinds, listScheduledReports, runScheduledReport, scheduleReport, updateScheduledReport } from '@/services/reports.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { ScheduledReport } from '@/types'

const scheduleFilters: FilterDef[] = [{ key: 'frequency', label: 'Frequencies', options: plainOpts(['Daily', 'Weekly', 'Monthly']) }]
const RANGES = [{ value: '30', label: 'Last 30 days' }, { value: '60', label: 'Last 60 days' }, { value: '90', label: 'Last 90 days' }, { value: '120', label: 'Last 120 days' }]

export function ReportsScreen() {
  const [days, setDays] = useState('30')
  const [signal, reload] = useReloader()
  const fetchReport = useCallback(() => getReport(Number(days)), [days])
  const report = useResource(fetchReport, days)
  const data = report.data
  const kinds = useResource(listReportKinds, 'report-kinds')

  async function exportSummary() {
    if (!data) return
    if (LIVE) {
      // The server's file: the same figures plus refunds and net, recorded in the export history.
      await act(async () => {
        const f = await api.file('/admin/reports/collections/export', { days })
        saveBlob(f.blob, f.name ?? `kdc-report-${days}d.csv`)
      }, 'Report exported').catch(() => undefined)
      return
    }
    downloadCsv(`kdc-report-${days}d.csv`, ['Period end', 'Consultations', 'Pharmacy', 'Diagnostics', 'Subscriptions'], data.trend.map((t) => [t.label, t.Consultations, t.Pharmacy, t.Diagnostics, t.Membership]))
    toast.success('Report exported')
  }

  const schedule = () =>
    openForm<Omit<ScheduledReport, 'id' | 'nextRun'>>({
      title: 'Schedule a report',
      fields: [
        { name: 'name', label: 'Report name', required: true, full: true },
        { name: 'kind', label: 'Report', type: 'select', required: true, full: true, options: kinds.data ?? [] },
        { name: 'frequency', label: 'Frequency', type: 'select', required: true, options: plainOpts(['Daily', 'Weekly', 'Monthly']) },
        { name: 'recipients', label: 'Email to', type: 'email', required: true },
      ],
      initial: { frequency: 'Weekly', kind: kinds.data?.[0]?.value },
      submitLabel: 'Schedule',
      onSubmit: async (v) => { await act(() => scheduleReport(v), 'Report scheduled'); reload() },
    })

  const editSchedule = (r: ScheduledReport) =>
    openForm<Omit<ScheduledReport, 'id' | 'nextRun'>>({
      title: `Edit ${r.name}`,
      fields: [
        { name: 'name', label: 'Report name', required: true, full: true },
        { name: 'kind', label: 'Report', type: 'select', required: true, full: true, options: kinds.data ?? [] },
        { name: 'frequency', label: 'Frequency', type: 'select', required: true, options: plainOpts(['Daily', 'Weekly', 'Monthly']) },
        { name: 'recipients', label: 'Email to', required: true, hint: 'Separate several addresses with commas.' },
      ],
      initial: { name: r.name, kind: r.kind, frequency: r.frequency, recipients: r.recipients },
      submitLabel: 'Save',
      onSubmit: async (v) => {
        await act(() => updateScheduledReport(r.id, { name: v.name, kind: v.kind, frequency: v.frequency, recipients: v.recipients }), 'Schedule saved')
        reload()
      },
    })

  const scheduleActions = (r: ScheduledReport) =>
    can('reports.edit')
      ? [
          { label: 'Edit', icon: Pencil, onSelect: () => editSchedule(r) },
          { label: 'Send now', icon: Send, onSelect: async () => { await act(() => runScheduledReport(r.id), 'The report will be sent within a minute'); reload() } },
          r.status === 'paused'
            ? { label: 'Resume', icon: Play, onSelect: async () => { await act(() => updateScheduledReport(r.id, { status: 'active' }), 'Schedule resumed'); reload() } }
            : { label: 'Pause', icon: Pause, onSelect: async () => { await act(() => updateScheduledReport(r.id, { status: 'paused' }), 'Schedule paused'); reload() } },
          { label: 'Remove', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Remove ${r.name}?`, confirmLabel: 'Remove', destructive: true, onConfirm: async () => { await act(() => deleteScheduledReport(r.id), 'Schedule removed'); reload() } }) },
        ]
      : []

  const scheduleColumns: Column<ScheduledReport>[] = [
    { key: 'name', header: 'Report', sortable: true, cell: (r) => <div className="min-w-0"><div className="font-medium text-ink-800">{r.name}</div>{r.report ? <div className="text-caption text-ink-400">{r.report}</div> : null}</div> },
    { key: 'frequency', header: 'Frequency', sortable: true, cell: (r) => r.frequency },
    { key: 'recipients', header: 'Email to', hideBelow: 'md', cell: (r) => r.recipients },
    { key: 'nextRun', header: 'Next run', sortable: true, cell: (r) => (r.status === 'paused' ? <span className="text-ink-400">Paused</span> : <span className="whitespace-nowrap">{date(r.nextRun)}</span>) },
    {
      key: 'lastRun',
      header: 'Last sent',
      hideBelow: 'lg',
      cell: (r) =>
        r.lastRun ? (
          <span className={cn('whitespace-nowrap', r.lastStatus === 'failed' && 'text-critical-700')} title={r.lastError ?? undefined}>
            {date(r.lastRun)}{r.lastStatus === 'failed' ? ' · failed' : ''}
          </span>
        ) : <span className="text-ink-400">Not yet</span>,
    },
  ]

  return (
    <>
      <PageHeader title="Reports & analytics" description="Revenue, volume and quality across the platform." actions={<>
        <Select value={days} onValueChange={setDays} options={RANGES} ariaLabel="Report period" className="w-[150px]" />
        <Button variant="secondary" onClick={exportSummary} disabled={!data}><Download />Export CSV</Button>
        {can('reports.edit') ? <Button onClick={schedule}><CalendarClock />Schedule report</Button> : null}
      </>} />
      {report.error ? <Panel><ErrorState message={report.error} onRetry={report.reload} /></Panel> : !data ? <ReportSkeleton /> : (
        <ReportBody data={data} days={Number(days)} />
      )}
      <h2 className="mt-6 mb-2.5 flex items-center gap-2.5 font-display text-[17px] font-bold text-ink-900">
        <span className="h-5 w-1 rounded-full bg-linear-to-b from-brand-500 to-violet-500" aria-hidden />
        Scheduled reports
      </h2>
      <DataTable fetcher={listScheduledReports} columns={scheduleColumns} rowKey={(r) => r.id} filters={scheduleFilters} searchPlaceholder="Search scheduled reports" reloadSignal={signal} pageSize={10} emptyTitle="No scheduled reports" actions={scheduleActions} />
    </>
  )
}

type ReportData = Awaited<ReturnType<typeof getReport>>
/** Live reports also carry refunds, net, bookings and the previous period (the demo dataset doesn't). */
type LiveExtras = { totals: { refunds?: number; net?: number; booked?: number }; previous?: { revenue: number; consults: number } }

function Delta({ now, before, days }: { now: number; before?: number; days: number }) {
  if (before === undefined) return null
  if (!before) return <span className="text-ink-400">{now ? `new vs previous ${days} days` : `none in the previous ${days} days`}</span>
  const d = ((now - before) / before) * 100
  const up = d >= 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className="inline-flex items-center gap-0.5 font-semibold text-ink-600">
      <Icon className="size-3.5" />
      {percent(Math.abs(d), 1)} <span className="font-normal text-ink-400">vs previous {days} days</span>
    </span>
  )
}

function ReportBody({ data, days }: { data: ReportData; days: number }) {
  const x = data as ReportData & LiveExtras
  const t = x.totals
  const prev = x.previous
  const mix = data.stream.map((st) => ({ name: streamLabel(st.name), value: st.value, color: STREAM_COLORS[st.name] ?? '#90A4B6' }))
  const topGross = data.topDoctors[0]?.gross ?? 0
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile label="Collections" value={rupeeCompact(t.revenue)} hint={<Delta now={t.revenue} before={prev?.revenue} days={days} />} icon={IndianRupee} />
        {t.net !== undefined ? <StatTile label="Net after refunds" value={rupeeCompact(t.net)} hint={t.refunds !== undefined ? `${rupee(t.refunds)} refunded` : undefined} icon={Wallet} /> : null}
        <StatTile label="Consultations completed" value={count(t.consults)} hint={<Delta now={t.consults} before={prev?.consults} days={days} />} icon={Video} />
        {t.booked !== undefined ? <StatTile label="Consultations booked" value={count(t.booked)} hint={t.booked ? `${percent((t.consults / t.booked) * 100, 0)} completed` : 'No bookings'} icon={CalendarCheck} /> : null}
        <StatTile label="Cancellation rate" value={percent(t.cancelRate, 1)} hint={`No-show ${percent(t.noShowRate, 1)}`} icon={Ban} />
        {t.refunds !== undefined ? <StatTile label="Refunds" value={rupeeCompact(t.refunds)} hint={t.revenue ? `${percent((t.refunds / t.revenue) * 100, 0)} of collections` : undefined} icon={Undo2} /> : null}
        <StatTile label="New patients" value={count(t.newPatients)} hint={`In the last ${days} days`} icon={UserPlus} />
        <StatTile label="New subscribers" value={count(t.newMembers)} hint="KDC+ Plus" icon={Crown} gold />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Collections by stream" description={`Paid transactions, last ${days} days`} className="xl:col-span-2">
          <StreamArea data={data.trend} height={300} />
        </Panel>
        <Panel title="Revenue mix" description="Share of collections by stream">
          <Donut data={mix} center={rupeeCompact(t.revenue)} centerLabel="collected" format={rupeeCompact} size={140} stacked />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Figure label="Cancelled" value={percent(t.cancelRate, 1)} bar={t.cancelRate} color="#90a4b6" />
            <Figure label="No-show" value={percent(t.noShowRate, 1)} bar={t.noShowRate} color="#d99c2b" />
          </div>
        </Panel>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Fees by specialty" description="Completed consultations">
          {data.bySpecialty.length ? <RankedBars data={data.bySpecialty} format={rupeeCompact} /> : <EmptyState title="No completed consultations" body={`Nothing in the last ${days} days.`} />}
        </Panel>
        <Panel title="Most-booked tests" description="Diagnostics bookings">
          {data.topTests.length ? <RankedBars data={data.topTests} color="#7c3aed" /> : <EmptyState title="No tests booked" body={`Nothing in the last ${days} days.`} />}
        </Panel>
      </div>

      <Panel title="Top doctors" description="By fees earned in this period" flush>
        {data.topDoctors.length ? (
          <ol className="divide-y divide-ink-50">
            {data.topDoctors.map((d, i) => (
              <li key={d.name} className="flex items-center gap-4 px-5 py-3">
                <Rank n={i + 1} />
                <Avatar name={d.name} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-ink-900">{d.name}</div>
                  <div className="flex items-center gap-1 truncate text-caption text-ink-400"><Stethoscope className="size-3" />{d.specialty}</div>
                </div>
                <div className="hidden w-48 sm:block">
                  <div className="h-2 overflow-hidden rounded-full bg-ink-50">
                    <span className="block h-full rounded-full bg-linear-to-r from-brand-400 to-violet-500" style={{ width: `${topGross ? (d.gross / topGross) * 100 : 0}%` }} />
                  </div>
                </div>
                <div className="tnum w-20 text-right text-body-sm text-ink-500">{count(d.consults)} <span className="text-caption text-ink-400">{d.consults === 1 ? 'consult' : 'consults'}</span></div>
                <div className="tnum w-24 text-right font-display text-[16px] font-bold text-ink-900">{rupee(d.gross)}</div>
              </li>
            ))}
          </ol>
        ) : <EmptyState title="No fees earned yet" body={`No completed consultations in the last ${days} days.`} />}
      </Panel>
    </>
  )
}

function Rank({ n }: { n: number }) {
  const medal = n === 1 ? 'from-amber-300 to-yellow-500 text-amber-950' : n === 2 ? 'from-slate-200 to-slate-400 text-slate-800' : n === 3 ? 'from-orange-300 to-amber-600 text-orange-950' : ''
  return (
    <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-caption font-bold', medal ? `bg-linear-to-br ${medal} shadow-tile` : 'bg-ink-50 text-ink-500')}>
      {n <= 3 ? <Medal className="size-4" /> : n}
    </span>
  )
}

function Figure({ label, value, bar, color }: { label: string; value: string; bar: number; color: string }) {
  return (
    <div className="rounded-[14px] bg-ink-50/60 px-3 py-2.5">
      <div className="text-micro text-ink-400">{label}</div>
      <div className="tnum font-display text-[17px] leading-6 font-bold text-ink-900">{value}</div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
        <span className="block h-full rounded-full" style={{ width: `${Math.min(100, bar)}%`, background: color }} />
      </div>
    </div>
  )
}

function ReportSkeleton() {
  return (
    <div aria-busy>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[112px] rounded-[18px]" />)}</div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3"><Skeleton className="h-[380px] rounded-[20px] xl:col-span-2" /><Skeleton className="h-[380px] rounded-[20px]" /></div>
    </div>
  )
}
