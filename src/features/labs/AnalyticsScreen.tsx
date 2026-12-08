'use client'
import { useCallback } from 'react'
import { Download } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Legend, RankedBars } from '@/components/charts/kit'
import { EmptyState, ErrorState, PageHeader, Panel, StatRow, StatTile } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useResource } from '@/hooks/useResource'
import { downloadCsv } from '@/lib/csv'
import { count, dayMonth, humanize, rupee } from '@/lib/format'
import { allLabs, getAnalytics, type LabAnalytics } from '@/services/portal/labs'
import { can } from '@/store/session.store'
import { addDays, today, useUrlState } from './shared'

const SERIES = [
  { key: 'bookings', name: 'Booked', color: '#0068C8' },
  { key: 'completed', name: 'Reports ready', color: '#54A3FA' },
  { key: 'cancelled', name: 'Cancelled', color: '#425D77' },
] as const
const axis = { fontSize: 11, fill: '#657E94' }
const pct = (n: number | null) => (n === null ? '—' : `${n}%`)
const mins = (n: number | null) => (n === null ? '—' : n >= 120 ? `${(n / 60).toFixed(1)} h` : `${Math.round(n)} min`)

/** Labs → Analytics: volume, turnaround, cancellations, agents and labs for a date range. */
export function AnalyticsScreen() {
  const url = useUrlState()
  const to = url.get('to') || today()
  const from = url.get('from') || addDays(to, -29)
  const labCode = url.get('lab')
  const badRange = from > to
  const fetchData = useCallback(() => getAnalytics({ from, to: badRange ? from : to, labCode: labCode || undefined }), [from, to, labCode, badRange])
  const res = useResource(fetchData, `${from}|${to}|${labCode}`)
  const labs = useResource(allLabs)
  const d = res.data

  const exportCsv = (a: LabAnalytics) => {
    const rows: (string | number)[][] = [
      ['Summary', 'Bookings', '', a.volume.bookings],
      ['Summary', 'Reports ready', '', a.volume.completed],
      ['Summary', 'Cancelled', '', a.volume.cancelled],
      ['Turnaround', 'Booking to collection (median min)', '', a.tat.bookToCollectMedianMin ?? ''],
      ['Turnaround', 'Collection to processing (median min)', '', a.tat.collectToProcessingMedianMin ?? ''],
      ['Turnaround', 'Processing to report (median h)', '', a.tat.processingToReportMedianH ?? ''],
      ['Turnaround', 'Reports on time (%)', '', a.tat.onTimeReportPct ?? ''],
      ...a.volume.byDay.flatMap((x) => [['By day', x.date, 'Bookings', x.bookings], ['By day', x.date, 'Reports ready', x.completed], ['By day', x.date, 'Cancelled', x.cancelled]]),
      ...a.cancellations.byReason.map((x) => ['Cancellations by reason', x.label, x.reason, x.count]),
      ...a.cancellations.byActor.map((x) => ['Cancellations by who', humanize(x.actor), '', x.count]),
      ...a.agents.flatMap((x) => [['Agent', x.name, `${x.code} jobs`, x.jobs], ['Agent', x.name, `${x.code} on time %`, x.onTimePct ?? ''], ['Agent', x.name, `${x.code} code failures`, x.codeFailures]]),
      ...a.labs.flatMap((x) => [['Lab', x.name, `${x.code} bookings`, x.bookings], ['Lab', x.name, `${x.code} reports on time %`, x.onTimeReportPct ?? ''], ['Lab', x.name, `${x.code} rejection rate %`, x.rejectionRatePct ?? ''], ['Lab', x.name, `${x.code} revenue`, x.revenue]]),
    ]
    // downloadCsv makes every text cell formula-safe (csvSafe): names like "=cmd" can't run in a spreadsheet.
    downloadCsv(`kdc-lab-analytics-${a.from}-to-${a.to}${a.labCode ? `-${a.labCode}` : ''}.csv`, ['Section', 'Item', 'Detail', 'Value'], rows)
  }

  return (
    <>
      <PageHeader title="Lab analytics" description="How bookings move from booking to report, by day, agent and lab." actions={d ? <Button variant="secondary" onClick={() => exportCsv(d)}><Download />Export CSV</Button> : undefined} />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div>
          <Label htmlFor="an-from">From</Label>
          <Input id="an-from" type="date" value={from} max={to} onChange={(e) => e.target.value && url.set({ from: e.target.value })} className="w-[160px]" />
        </div>
        <div>
          <Label htmlFor="an-to">To</Label>
          <Input id="an-to" type="date" value={to} min={from} onChange={(e) => e.target.value && url.set({ to: e.target.value })} className="w-[160px]" />
        </div>
        <div className="min-w-[200px]">
          <Label htmlFor="an-lab">Lab</Label>
          <Select id="an-lab" value={labCode} onValueChange={(v) => url.set({ lab: v })} options={[{ value: '', label: 'All labs' }, ...(labs.data ?? []).map((l) => ({ value: l.code, label: l.name }))]} ariaLabel="Lab" />
        </div>
        {[7, 30, 90].map((n) => <Button key={n} variant="ghost" size="sm" onClick={() => url.set({ from: addDays(today(), -(n - 1)), to: null })}>Last {n} days</Button>)}
        {badRange ? <p className="text-caption text-critical-700">“From” is after “To”.</p> : null}
      </div>

      {res.error ? <Panel><ErrorState message={res.error} onRetry={res.reload} /></Panel> : (
        <>
          <StatRow loading={!d} count={5}>
            {d ? (
              <>
                <StatTile label="Bookings" value={count(d.volume.bookings)} hint={`${dayMonth(d.from)} – ${dayMonth(d.to)}`} />
                <StatTile label="Reports ready" value={count(d.volume.completed)} />
                <StatTile label="Cancelled" value={count(d.volume.cancelled)} hint={d.volume.bookings ? `${Math.round((d.volume.cancelled / d.volume.bookings) * 100)}% of bookings` : undefined} />
                <StatTile label="Reports on time" value={pct(d.tat.onTimeReportPct)} hint="Within the tests’ report time" />
                <StatTile label="Processing → report" value={d.tat.processingToReportMedianH === null ? '—' : `${d.tat.processingToReportMedianH} h`} hint="Median" />
              </>
            ) : null}
          </StatRow>

          {d ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <Panel title="Volume by day" className="xl:col-span-2">
                <Legend items={SERIES.map((s) => ({ name: s.name, color: s.color }))} />
                <div style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 260 }}>
                    <LineChart data={d.volume.byDay.map((x) => ({ ...x, label: dayMonth(`${x.date}T06:30:00Z`) }))} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                      <CartesianGrid vertical={false} stroke="#EDF2F7" />
                      <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={28} />
                      <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
                      <Tooltip contentStyle={{ borderRadius: 10, border: 'none', boxShadow: '0 8px 24px rgba(15,35,60,.12)', fontSize: 12 }} />
                      {SERIES.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} type="monotone" stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />)}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Panel>
              <Panel title="Turnaround (median)">
                <dl className="space-y-3">
                  {[
                    ['Booking → sample collected', mins(d.tat.bookToCollectMedianMin)],
                    ['Collected → processing', mins(d.tat.collectToProcessingMedianMin)],
                    ['Processing → report', d.tat.processingToReportMedianH === null ? '—' : `${d.tat.processingToReportMedianH} h`],
                    ['Reports on time', pct(d.tat.onTimeReportPct)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-baseline justify-between gap-2 border-b border-ink-50 pb-2 last:border-0">
                      <dt className="text-body-sm text-ink-500">{k}</dt>
                      <dd className="tnum font-display text-title-sm text-ink-900">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>
              <Panel title="Cancellations by reason">
                {d.cancellations.byReason.length ? <RankedBars data={d.cancellations.byReason.map((x) => ({ name: x.label, value: x.count }))} color="#425D77" /> : <EmptyState title="No cancellations" />}
                {d.cancellations.byActor.length ? <p className="mt-2 text-caption text-ink-500">By: {d.cancellations.byActor.map((x) => `${humanize(x.actor)} ${x.count}`).join(' · ')}</p> : null}
              </Panel>
              <Panel title="Agents" className="xl:col-span-2" flush>
                <SimpleTable rows={d.agents} rowKey={(a) => a.code} href={can('agents.view') ? (a) => `/labs/agents/${encodeURIComponent(a.code)}` : undefined} emptyTitle="No agent jobs in this range" columns={[
                  { key: 'name', header: 'Agent', cell: (a) => a.name },
                  { key: 'jobs', header: 'Jobs', align: 'right', cell: (a) => count(a.jobs) },
                  { key: 'on', header: 'On time', align: 'right', cell: (a) => pct(a.onTimePct) },
                  { key: 'cf', header: 'Code failures', align: 'right', cell: (a) => count(a.codeFailures) },
                ]} />
              </Panel>
              <Panel title="Labs" className="xl:col-span-3" flush>
                <SimpleTable rows={d.labs} rowKey={(l) => l.code} href={(l) => `/labs/partners/${encodeURIComponent(l.code)}`} emptyTitle="No lab bookings in this range" columns={[
                  { key: 'name', header: 'Lab', cell: (l) => l.name },
                  { key: 'b', header: 'Bookings', align: 'right', cell: (l) => count(l.bookings) },
                  { key: 'on', header: 'Reports on time', align: 'right', cell: (l) => pct(l.onTimeReportPct) },
                  { key: 'rej', header: 'Sample rejection', align: 'right', cell: (l) => pct(l.rejectionRatePct) },
                  { key: 'rev', header: 'Test revenue', align: 'right', cell: (l) => rupee(l.revenue) },
                ]} />
              </Panel>
            </div>
          ) : null}
        </>
      )}
    </>
  )
}
