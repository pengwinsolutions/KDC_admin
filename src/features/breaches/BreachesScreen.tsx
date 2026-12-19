'use client'
import { useCallback, useState } from 'react'
import { BellRing, Pencil, Plus } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { ErrorState, KV, PageHeader, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { nowMs } from '@/lib/clock'
import { count, dateTime } from '@/lib/format'
import { opts } from '@/lib/options'
import { getBreach, listBreaches } from '@/services/breaches.service'
import { can } from '@/store/session.store'
import type { Breach } from '@/types'
import { REPORTS, clearReported, markReported, notifyPatients, openBreachForm } from './breach-actions'

const filters: FilterDef[] = [{ key: 'status', label: 'Statuses', options: opts(['open', 'contained', 'closed']) }]

/** 200 minutes → "3 h 20 min"; a day or more → "2 d 5 h". */
const span = (ms: number) => {
  const min = Math.floor(ms / 60_000)
  const h = Math.floor(min / 60)
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h ? `${h} h ${min % 60} min` : `${min} min`
}
const deadlineText = (due: string, doneAt: string | null) => {
  if (doneAt) return 'Done'
  const left = Date.parse(due) - nowMs()
  return left < 0 ? `Overdue by ${span(-left)}` : `${span(left)} left`
}
const DeadlineBadge = ({ due, doneAt }: { due: string; doneAt: string | null }) => (
  <StatusBadge label={deadlineText(due, doneAt)} tone={doneAt ? 'success' : Date.parse(due) < nowMs() ? 'danger' : 'pending'} />
)

const columns: Column<Breach>[] = [
  { key: 'id', header: 'Code', cell: (b) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{b.id}</span>, csv: (b) => b.id },
  { key: 'title', header: 'Title', cell: (b) => <span className="line-clamp-2 font-medium text-ink-800">{b.title}</span>, csv: (b) => b.title },
  { key: 'discoveredAt', header: 'Discovered', hideBelow: 'md', cell: (b) => <span className="whitespace-nowrap">{dateTime(b.discoveredAt)}</span>, csv: (b) => dateTime(b.discoveredAt) },
  { key: 'certIn', header: 'CERT-In (6 hours)', cell: (b) => <DeadlineBadge due={b.deadlines.certIn} doneAt={b.certInReportedAt} />, csv: (b) => deadlineText(b.deadlines.certIn, b.certInReportedAt) },
  { key: 'boardReport', header: 'Board report (72 hours)', cell: (b) => <DeadlineBadge due={b.deadlines.boardReport} doneAt={b.boardReportedAt} />, csv: (b) => deadlineText(b.deadlines.boardReport, b.boardReportedAt) },
  { key: 'status', header: 'Status', cell: (b) => <StatusBadge status={b.status} />, csv: (b) => b.status },
]

export function BreachesScreen() {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [signal, reload] = useReloader()
  return (
    <>
      <PageHeader
        title="Data breaches"
        description="Every personal data breach, and the reports the law asks for: CERT-In within 6 hours, the Data Protection Board’s detailed report within 72."
        actions={can('audit_logs.edit') ? <Button onClick={() => openBreachForm(null, (b) => { reload(); setSelectedId(b.id) })}><Plus />Record a breach</Button> : undefined}
      />
      <DataTable fetcher={listBreaches} columns={columns} rowKey={(b) => b.id} filters={filters} searchPlaceholder={null} onRowClick={(b) => setSelectedId(b.id)} reloadSignal={signal} exportName="kdc-data-breaches" emptyTitle="No data breaches recorded" />
      <Sheet open={Boolean(selectedId)} onOpenChange={(o) => !o && setSelectedId(null)}>
        {selectedId ? <BreachDrawer key={selectedId} id={selectedId} onChanged={reload} /> : null}
      </Sheet>
    </>
  )
}

function BreachDrawer({ id, onChanged }: { id: string; onChanged: () => void }) {
  const fetcher = useCallback(() => getBreach(id), [id])
  const { data: b, error, reload } = useResource(fetcher, id)
  if (error) return <SheetContent title="Data breach"><ErrorState message={error} onRetry={reload} /></SheetContent>
  if (!b) return <SheetContent title="Data breach"><Skeleton className="h-64" /></SheetContent>

  const after = () => {
    reload()
    onChanged()
  }
  const canEdit = can('audit_logs.edit')
  const canNotify = can('audit_logs.approve')
  // The message to patients is made of these (the server refuses without them).
  const missing = [!b.description && 'description', !b.likelyImpact && 'likely impact', !b.mitigation && 'what was done', !b.safetySteps && 'safety steps'].filter(Boolean)
  const text = ([
    ['What happened', b.description],
    ['Likely impact', b.likelyImpact],
    ['What was done to limit it', b.mitigation],
    ['What patients should do', b.safetySteps],
    ['Cause', b.cause],
    ['Measures to prevent it happening again', b.remedialMeasures],
  ] as const)

  return (
    <SheetContent
      title={b.title}
      description={b.id}
      badge={<StatusBadge status={b.status} />}
      footer={canEdit || canNotify ? (
        <>
          {canNotify && missing.length ? <p className="mr-auto text-caption text-ink-500">To notify patients, first fill in: {missing.join(', ')}.</p> : null}
          {canEdit ? <Button variant="secondary" onClick={() => openBreachForm(b, after)}><Pencil />Edit</Button> : null}
          {canNotify ? <Button onClick={() => notifyPatients(b, after)} disabled={missing.length > 0}><BellRing />Notify affected patients</Button> : null}
        </>
      ) : undefined}
    >
      <SectionTitle>Reports</SectionTitle>
      <ul className="divide-y divide-ink-50">
        {REPORTS.map((r) => {
          const at = b[r.field]
          const due = r.deadline ? b.deadlines[r.deadline] : null
          return (
            <li key={r.field} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-ink-800">{r.label}{due ? <DeadlineBadge due={due} doneAt={at} /> : <StatusBadge label={at ? 'Done' : 'Not done'} tone={at ? 'success' : 'pending'} />}</p>
                <p className="tnum mt-0.5 text-caption text-ink-500">{at ? `Reported ${dateTime(at)}` : due ? `Due by ${dateTime(due)}` : 'Without delay'}</p>
              </div>
              {canEdit ? (
                <div className="flex gap-1">
                  {at ? <Button variant="ghost" size="sm" onClick={() => clearReported(b, r, after)}>Clear</Button> : null}
                  <Button variant={at ? 'ghost' : 'secondary'} size="sm" onClick={() => markReported(b, r, after)}>{at ? 'Change' : 'Mark as reported'}</Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      <SectionTitle>Details</SectionTitle>
      <KV
        items={[
          ['Discovered', dateTime(b.discoveredAt)],
          ['Happened', b.occurredAt ? dateTime(b.occurredAt) : 'Not known'],
          ['Location', b.location ?? '—'],
          ['People affected', b.affectedCount === null ? 'Not known' : count(b.affectedCount)],
          ['Patients notified', b.peopleNotifiedAt ? `${count(b.peopleNotified)}, last on ${dateTime(b.peopleNotifiedAt)}` : 'Not yet'],
          ['Recorded', dateTime(b.createdAt)],
        ]}
      />
      {text.map(([label, value]) => (
        <div key={label} className="mt-5">
          <SectionTitle>{label}</SectionTitle>
          <p className="text-body-sm whitespace-pre-line text-ink-700">{value || <span className="text-ink-400">Not filled in</span>}</p>
        </div>
      ))}
    </SheetContent>
  )
}
