'use client'
import { useCallback, useState } from 'react'
import { CheckCircle2, UserCheck, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { allLabs, assignBulk, BOOKING_STATUSES, getQueueCounts, getRoster, listLabBookings, QUEUES, STATUS_LABEL, type BookingRow } from '@/services/portal/labs'
import { useAppStore } from '@/store/app.store'
import { can } from '@/store/session.store'
import { AssignDialog } from './AssignDialog'
import { BookingSheet } from './BookingSheet'
import { BookingStatusBadge, useUrlState } from './shared'

const FILTER_KEYS = ['status', 'method', 'lab', 'agent'] as const
// The agent filter needs agents.view (medical reviewers see labs without it): no request, no filter options.
const allAgents = () => (can('agents.view') ? getRoster() : Promise.resolve([] as Awaited<ReturnType<typeof getRoster>>))

const columns: Column<BookingRow>[] = [
  { key: 'code', header: 'Booking', cell: (b) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{b.code}</span>, csv: (b) => b.code },
  { key: 'patient', header: 'Patient', cell: (b) => <PersonCell name={b.patient.name} sub={b.people.length > 1 ? `${b.people.filter((p) => !p.dropped).length} people` : undefined} />, csv: (b) => b.patient.name },
  { key: 'tests', header: 'Tests', hideBelow: 'lg', cell: (b) => <span className="line-clamp-1">{b.testNames.join(', ')}</span>, csv: (b) => b.testNames.join('; ') },
  { key: 'lab', header: 'Lab', hideBelow: 'xl', cell: (b) => <span className="line-clamp-1">{b.lab?.name ?? '—'}</span>, csv: (b) => b.lab?.name ?? '' },
  { key: 'slot', header: 'Slot', sortable: true, cell: (b) => <span className="tnum whitespace-nowrap">{b.slot.date}<span className="block text-caption text-ink-400">{b.slot.window}</span></span>, csv: (b) => `${b.slot.date} ${b.slot.window}` },
  { key: 'method', header: 'Method', hideBelow: 'lg', cell: (b) => (b.method === 'home_collection' ? 'Home' : 'Lab visit'), csv: (b) => b.method },
  { key: 'agent', header: 'Agent', hideBelow: 'md', cell: (b) => (b.agent ? <span className="line-clamp-1">{b.agent.name}</span> : b.method === 'home_collection' ? <span className="text-caution-700">Unassigned</span> : <span className="text-ink-300">—</span>), csv: (b) => b.agent?.name ?? '' },
  { key: 'total', header: 'Total', sortable: true, align: 'right', hideBelow: 'md', cell: (b) => rupee(b.bill.total), csv: (b) => b.bill.total },
  {
    key: 'status',
    header: 'Status',
    cell: (b) => (
      <div className="flex flex-wrap items-center gap-1">
        <BookingStatusBadge status={b.status} />
        {b.codeLocked ? <StatusBadge label="Code locked" tone="danger" /> : null}
        {b.recollection ? <StatusBadge label="Recollection" tone="pending" /> : null}
        {b.people.some((p) => p.samples.some((s) => s.status === 'rejected')) ? <StatusBadge label="Sample rejected" tone="danger" /> : null}
      </div>
    ),
    csv: (b) => b.status,
  },
]

/** Labs → Operations: queues, filters, bulk assign and the booking sheet. State is in the URL. */
export function OperationsScreen() {
  const url = useUrlState()
  const queue = url.get('queue')
  const date = url.get('date')
  const open = url.get('open')
  const [signal, reload] = useReloader()
  const bumpNav = useAppStore((s) => s.bumpData)
  const counts = useResource(getQueueCounts, String(signal))
  const labs = useResource(allLabs)
  const agents = useResource(allAgents)
  const [bulk, setBulk] = useState<{ rows: BookingRow[]; clear: () => void } | null>(null)
  const [result, setResult] = useState<{ assigned: string[]; failed: { code: string; message: string }[]; agent: string } | null>(null)

  const changed = useCallback(() => {
    reload()
    bumpNav()
  }, [reload, bumpNav])

  const filters: FilterDef[] = [
    { key: 'status', label: 'Statuses', options: BOOKING_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })) },
    { key: 'method', label: 'Methods', options: [{ value: 'home_collection', label: 'Home collection' }, { value: 'lab_visit', label: 'Lab visit' }] },
    { key: 'lab', label: 'Labs', options: (labs.data ?? []).map((l) => ({ value: l.code, label: l.name })) },
    ...(can('agents.view') ? [{ key: 'agent', label: 'Agents', options: (agents.data ?? []).map((a) => ({ value: a.code, label: a.name })) }] : []),
  ]
  const initialFilters = Object.fromEntries(FILTER_KEYS.map((k) => [k, url.get(k)]).filter(([, v]) => v))

  const onQueryChange = useCallback(
    (s: { q: string; page: number; filters: Record<string, string> }) => url.set({ q: s.q, page: s.page, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, s.filters[k] ?? ''])) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [url.set],
  )

  const c = counts.data
  const canAssign = can('agents.edit')
  const sameOf = (rows: BookingRow[], f: (b: BookingRow) => string) => {
    const v = new Set(rows.map(f))
    return v.size === 1 ? [...v][0] : ''
  }

  return (
    <>
      <PageHeader title="Lab operations" description="Home collections and lab visits: assign agents, keep slots on time, and get reports out." />
      <div className="scrollbar-thin -mx-3 mb-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <div role="tablist" aria-label="Queues" className="flex min-w-max gap-1.5">
          {[{ value: '', label: 'All', count: null as string | null }, ...QUEUES].map((q) => {
            const n = q.count && c ? c[q.count as keyof typeof c] : null
            const active = queue === q.value
            const urgent = n && ['unassigned', 'overdue_reports', 'code_locked', 'rejected_samples', 'missed'].includes(q.value)
            return (
              <button key={q.value || 'all'} type="button" role="tab" aria-selected={active} onClick={() => url.set({ queue: q.value, page: null })} className={cn('inline-flex h-8 items-center gap-1.5 rounded-chip px-3 text-body-sm font-medium ring-1 ring-inset transition-colors', active ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
                {q.label}
                {n !== null && n !== undefined ? <span className={cn('tnum rounded-chip px-1.5 text-micro font-semibold', active ? 'bg-white/20 text-white' : urgent ? 'bg-critical-50 text-critical-700' : 'bg-ink-50 text-ink-500')}>{count(n)}</span> : null}
              </button>
            )
          })}
        </div>
      </div>
      <DataTable
        key={`${queue}|${date}`}
        fetcher={listLabBookings}
        columns={columns}
        rowKey={(b) => b.code}
        filters={filters}
        fixedFilters={{ ...(queue ? { queue } : {}), ...(date ? { date } : {}) }}
        initialFilters={initialFilters}
        initialSearch={url.get('q')}
        initialPage={Number(url.get('page')) || 1}
        onQueryChange={onQueryChange}
        searchPlaceholder="Search booking, patient, mobile"
        onRowClick={(b) => url.set({ open: b.code })}
        reloadSignal={signal}
        defaultSort={{ key: 'slot', dir: 'asc' }}
        exportName={`kdc-lab-bookings${queue ? `-${queue}` : ''}`}
        emptyTitle={queue ? 'Nothing in this queue' : 'No bookings'}
        emptyBody={queue ? 'All clear here.' : undefined}
        bulkActions={canAssign ? (rows, clear) => <Button size="sm" onClick={() => setBulk({ rows, clear })}><UserCheck />Assign agent</Button> : undefined}
        toolbar={
          <div>
            <Label htmlFor="ops-date" className="sr-only">Collection date</Label>
            <div className="flex items-center gap-1">
              <Input id="ops-date" type="date" value={date} onChange={(e) => url.set({ date: e.target.value, page: null })} aria-label="Collection date" className="h-9 w-[150px]" />
              {date ? <Button variant="ghost" size="sm" onClick={() => url.set({ date: null, page: null })}>Any day</Button> : null}
            </div>
          </div>
        }
      />

      <BookingSheet code={open || null} onClose={() => url.set({ open: null })} onChanged={changed} />

      {bulk ? (
        <AssignDialog
          open
          onOpenChange={(o) => !o && setBulk(null)}
          title={`Assign ${count(bulk.rows.length)} booking${bulk.rows.length === 1 ? '' : 's'}`}
          description="Each booking is checked on its own: home collection, not past, agent active in its city."
          city={sameOf(bulk.rows, (b) => b.lab?.city ?? '')}
          date={sameOf(bulk.rows, (b) => b.slot.date) || bulk.rows[0].slot.date}
          onAssign={async (agentCode) => {
            const r = await act(() => assignBulk(bulk.rows.map((b) => b.code), agentCode), (x) => `${x.assigned.length} assigned${x.failed.length ? `, ${x.failed.length} not` : ''}`)
            setResult({ ...r, agent: agents.data?.find((a) => a.code === agentCode)?.name ?? agentCode })
            if (!r.failed.length) bulk.clear()
            changed()
          }}
        />
      ) : null}

      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        {result ? (
          <DialogContent title="Bulk assign results" description={`To ${result.agent}`} className="max-w-md">
            <DialogBody>
              <ul className="space-y-1.5 pb-2 text-body-sm">
                {result.assigned.map((code) => <li key={code} className="flex items-center gap-2"><CheckCircle2 className="size-4 text-vital-600" aria-hidden /><span className="tnum">{code}</span><span className="text-ink-500">assigned</span></li>)}
                {result.failed.map((f) => (
                  <li key={f.code} className="flex items-start gap-2">
                    <XCircle className="mt-0.5 size-4 shrink-0 text-critical-600" aria-hidden />
                    <span><span className="tnum">{f.code}</span> <span className="text-critical-700">{f.message}</span></span>
                  </li>
                ))}
              </ul>
            </DialogBody>
            <DialogFooter><Button onClick={() => setResult(null)}>Done</Button></DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
