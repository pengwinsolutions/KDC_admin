'use client'
import { useCallback, useState } from 'react'
import { CalendarClock, Download, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { RankedBars, StreamArea, streamLabel } from '@/components/charts/kit'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { ErrorState, PageHeader, Panel, StatRow, StatTile } from '@/components/data/primitives'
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
import { act } from '@/lib/task'
import { deleteScheduledReport, getReport, listScheduledReports, scheduleReport } from '@/services/reports.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { ScheduledReport } from '@/types'

const scheduleFilters: FilterDef[] = [{ key: 'frequency', label: 'Frequencies', options: plainOpts(['Daily', 'Weekly', 'Monthly']) }]
const RANGES = [{ value: '30', label: 'Last 30 days' }, { value: '60', label: 'Last 60 days' }, { value: '90', label: 'Last 90 days' }, { value: '120', label: 'Last 120 days' }]

export function ReportsScreen() {
  const [days, setDays] = useState('30')
  const [signal, reload] = useReloader()
  const fetchReport = useCallback(() => getReport(Number(days)), [days])
  const report = useResource(fetchReport, days)
  const data = report.data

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
        { name: 'frequency', label: 'Frequency', type: 'select', required: true, options: plainOpts(['Daily', 'Weekly', 'Monthly']) },
        { name: 'recipients', label: 'Email to', type: 'email', required: true },
      ],
      initial: { frequency: 'Weekly' },
      submitLabel: 'Schedule',
      onSubmit: async (v) => { await act(() => scheduleReport(v), 'Report scheduled'); reload() },
    })

  const scheduleColumns: Column<ScheduledReport>[] = [
    { key: 'name', header: 'Report', sortable: true, cell: (r) => <span className="font-medium text-ink-800">{r.name}</span> },
    { key: 'frequency', header: 'Frequency', sortable: true, cell: (r) => r.frequency },
    { key: 'recipients', header: 'Email to', hideBelow: 'md', cell: (r) => r.recipients },
    { key: 'nextRun', header: 'Next run', sortable: true, cell: (r) => <span className="whitespace-nowrap">{date(r.nextRun)}</span> },
  ]

  return (
    <>
      <PageHeader title="Reports & analytics" description="Revenue, volume and quality across the platform." actions={<>
        <Select value={days} onValueChange={setDays} options={RANGES} ariaLabel="Report period" className="w-[150px]" />
        <Button variant="secondary" onClick={exportSummary} disabled={!data}><Download />Export CSV</Button>
        <Button onClick={schedule}><CalendarClock />Schedule report</Button>
      </>} />
      {report.error ? <Panel><ErrorState message={report.error} onRetry={report.reload} /></Panel> : (
        <>
          <StatRow loading={!data} count={5}>
            {data ? (
              <>
                <StatTile label="Collections" value={rupeeCompact(data.totals.revenue)} />
                <StatTile label="Consultations completed" value={count(data.totals.consults)} />
                <StatTile label="Cancellation rate" value={percent(data.totals.cancelRate, 1)} hint={`No-show ${percent(data.totals.noShowRate, 1)}`} />
                <StatTile label="New patients" value={count(data.totals.newPatients)} />
                <StatTile label="New subscribers" value={count(data.totals.newMembers)} gold />
              </>
            ) : null}
          </StatRow>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
            <Panel title="Collections by stream" description="Paid transactions" className="xl:col-span-2">
              {data ? <StreamArea data={data.trend} height={280} /> : <Skeleton className="h-72" />}
            </Panel>
            <Panel title="Total by stream">{data ? <RankedBars data={data.stream.map((s) => ({ ...s, name: streamLabel(s.name) }))} format={rupeeCompact} height={328} /> : <Skeleton className="h-40" />}</Panel>
            <Panel title="Fees by specialty" description="Completed consultations" className="xl:col-span-2">
              {data ? <RankedBars data={data.bySpecialty} format={rupeeCompact} /> : <Skeleton className="h-72" />}
            </Panel>
            <Panel title="Most-booked tests">{data ? <RankedBars data={data.topTests} height={416} /> : <Skeleton className="h-40" />}</Panel>
          </div>
          <Panel title="Top doctors" description="By fees earned in this period" flush className="mt-3">
            {data ? (
              <div className="scrollbar-thin overflow-x-auto pb-2">
                <table className="tnum w-full min-w-[520px] text-body-sm">
                  <thead><tr className="text-caption text-ink-400"><th className="px-5 py-2 text-left font-medium">Doctor</th><th className="px-3 py-2 text-left font-medium">Specialty</th><th className="px-3 py-2 text-right font-medium">Consults</th><th className="px-5 py-2 text-right font-medium">Fees</th></tr></thead>
                  <tbody>{data.topDoctors.map((d) => <tr key={d.name} className="border-t border-ink-50"><td className="px-5 py-2 font-medium text-ink-800">{d.name}</td><td className="px-3 py-2 text-ink-500">{d.specialty}</td><td className="px-3 py-2 text-right">{count(d.consults)}</td><td className="px-5 py-2 text-right">{rupee(d.gross)}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <Skeleton className="m-5 h-40" />}
          </Panel>
        </>
      )}
      <h2 className="mt-5 mb-2 font-display text-[15px] font-bold text-ink-900">Scheduled reports</h2>
      <DataTable fetcher={listScheduledReports} columns={scheduleColumns} rowKey={(r) => r.id} filters={scheduleFilters} searchPlaceholder="Search scheduled reports" reloadSignal={signal} pageSize={10} emptyTitle="No scheduled reports" actions={(r) => [{ label: 'Remove', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Remove ${r.name}?`, confirmLabel: 'Remove', destructive: true, onConfirm: async () => { await act(() => deleteScheduledReport(r.id), 'Schedule removed'); reload() } }) }]} />
    </>
  )
}
