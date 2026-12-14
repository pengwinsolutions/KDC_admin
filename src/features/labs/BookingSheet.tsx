'use client'
import { useCallback, useState } from 'react'
import { CalendarClock, ChevronRight, FilePlus2, FilePen, FileText, KeyRound, TestTubeDiagonal, UserCheck, XCircle } from 'lucide-react'
import { KV, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Label, Textarea } from '@/components/ui/input'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError } from '@/lib/api/errors'
import { dateTime, humanize, rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { addNote, advanceBooking, assignAgent, cancelBooking, getLabBooking, getReasons, resetCode, STATUS_LABEL, type BookingDetail, type BookingPerson } from '@/services/portal/labs'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { AssignDialog } from './AssignDialog'
import { RejectSampleDialog, RescheduleDialog } from './ops-dialogs'
import { ReportDialog, ReportView } from './ReportDialog'
import { BookingStatusBadge, FieldMsg } from './shared'

/** Statuses in which a recollection is still waiting for the new sample (as the patient view shows it). */
const RECOLLECTING: string[] = ['scheduled', 'agent_assigned', 'agent_on_the_way', 'collecting']

/** Which permission each server action needs (the button is hidden without it). */
const NEEDS: Record<string, string> = { assign: 'agents.edit', reassign: 'agents.edit', reschedule: 'labs.edit', reject_sample: 'labs.edit', cancel: 'labs.edit', advance: 'labs.edit', reset_code: 'labs.edit', add_note: 'labs.edit', publish_report: 'labs.report', amend_report: 'labs.report' }

type Dialog = 'assign' | 'reschedule' | 'reject' | 'publish' | 'amend' | null

/** The booking detail, deep-linked by `?open=<code>`. Shows only the actions the server allows now. */
export function BookingSheet({ code, onClose, onChanged }: { code: string | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Sheet open={Boolean(code)} onOpenChange={(o) => !o && onClose()}>
      {code ? <Content key={code} code={code} onChanged={onChanged} /> : null}
    </Sheet>
  )
}

function Content({ code, onChanged }: { code: string; onChanged: () => void }) {
  const fetchBooking = useCallback(() => getLabBooking(code), [code])
  const res = useResource(fetchBooking, code)
  const reasons = useResource(getReasons)
  const [fresh, setFresh] = useState<BookingDetail | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const b = fresh && !res.loading ? fresh : res.data
  const done = (next?: BookingDetail) => {
    if (next) setFresh(next)
    else {
      setFresh(null)
      res.reload()
    }
    onChanged()
  }

  if (!b) {
    return (
      <SheetContent title={code} description={res.error ? 'Couldn’t load the booking' : 'Loading…'}>
        {res.error ? <p className="text-body-sm text-critical-700" role="alert">{res.error}</p> : <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div>}
      </SheetContent>
    )
  }

  const allowed = (a: string) => b.allowedActions.includes(a) && can(NEEDS[a] ?? 'labs.edit')
  const live = b.people.filter((p) => !p.dropped)
  // While one person is collected again, only people whose samples are at the lab can be reported.
  const publishable = live.filter((p) => p.report?.status === 'processing' && (b.status === 'processing' || p.samples.some((x) => x.status === 'collected')))
  const amendable = live.filter((p) => p.report?.status === 'ready')
  const city = b.address?.city || b.lab?.city || ''
  // Cancel, Reschedule and Reject sample all need a reason code from this list.
  const noReasons = !reasons.data
  const needsReasons = ['cancel', 'reschedule', 'reject_sample'].some(allowed)

  const cancel = () =>
    openForm<{ reason: string; note: string }>({
      title: `Cancel ${b.code}?`,
      description: `Any status before the report is ready. The server works out the refund${b.paymentStatus === 'paid' ? ' of what was paid' : ''}; unpublished reports are removed.`,
      fields: [
        { name: 'reason', label: 'Reason', type: 'select', required: true, options: reasons.data?.cancel ?? [], full: true },
        { name: 'note', label: 'Note', type: 'textarea', full: true },
      ],
      submitLabel: 'Cancel booking',
      onSubmit: async (v) => done(await act(() => cancelBooking(b.code, { reason: v.reason, note: v.note || undefined }), (r) => (r.cancellation?.refundAmount ? `Booking cancelled; ${rupee(r.cancellation.refundAmount)} to be refunded` : 'Booking cancelled'))),
    })
  const advance = () =>
    confirmAction({
      title: b.status === 'sample_collected' ? 'Move to processing?' : 'Check the patient in?',
      description: b.status === 'sample_collected' ? 'The lab has the samples. Reports can be published once it is processing.' : 'The patient is at the lab and the samples are taken (sample collected).',
      confirmLabel: b.status === 'sample_collected' ? 'Start processing' : 'Check in',
      onConfirm: async () => done(await act(() => advanceBooking(b.code), 'Booking moved on')),
    })
  const reset = () =>
    confirmAction({
      title: 'Issue a new collection code?',
      description: 'The old code stops working and the wrong-attempt count is cleared. The patient sees the new code in their app.',
      confirmLabel: 'Reset code',
      onConfirm: async () => done(await act(() => resetCode(b.code), 'New collection code issued')),
    })

  const footer = (
    <>
      {allowed('cancel') ? <Button variant="destructive-soft" onClick={cancel} disabled={noReasons}><XCircle />Cancel</Button> : null}
      {allowed('reset_code') ? <Button variant="secondary" onClick={reset}><KeyRound />Reset code</Button> : null}
      {allowed('reject_sample') ? <Button variant="secondary" onClick={() => setDialog('reject')} disabled={noReasons}><TestTubeDiagonal />Reject sample</Button> : null}
      {allowed('reschedule') ? <Button variant="secondary" onClick={() => setDialog('reschedule')} disabled={noReasons}><CalendarClock />Reschedule</Button> : null}
      {allowed('assign') || allowed('reassign') ? <Button variant={allowed('assign') ? 'primary' : 'secondary'} onClick={() => setDialog('assign')}><UserCheck />{allowed('assign') ? 'Assign agent' : 'Reassign'}</Button> : null}
      {allowed('advance') ? <Button onClick={advance}><ChevronRight />{b.status === 'sample_collected' ? 'Start processing' : 'Check in'}</Button> : null}
      {allowed('amend_report') && amendable.length ? <Button variant="secondary" onClick={() => setDialog('amend')}><FilePen />Amend report</Button> : null}
      {allowed('publish_report') && publishable.length ? <Button onClick={() => setDialog('publish')}><FilePlus2 />Publish report</Button> : null}
    </>
  )

  return (
    <SheetContent title={b.code} description={`${b.patient.name} · ${b.testNames.join(', ')}`} badge={<BookingStatusBadge status={b.status} />} footer={footer} className="max-w-[640px]">
      {needsReasons && reasons.error ? <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="alert">Couldn’t load the reason codes, so Cancel, Reschedule and Reject sample are unavailable: {reasons.error} <button type="button" className="font-medium underline" onClick={reasons.reload}>Retry</button></p> : null}
      {b.codeLocked ? <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="status">The collection code is locked after too many wrong attempts. Reset it so the agent can start.</p> : null}
      {/* The flag stays on the booking after the new sample is in: the notice is only for the wait for it. */}
      {b.recollection && RECOLLECTING.includes(b.status) ? <p className="mb-3 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">Recollection: a sample was rejected and is being collected again.</p> : null}
      <KV
        items={[
          ['Patient', `${b.patient.name}${b.patient.code ? ` (${b.patient.code})` : ''}`],
          ['Lab', b.lab ? `${b.lab.name}, ${b.lab.locality ?? b.lab.city}` : '—'],
          ['Method', b.method === 'home_collection' ? 'Home collection' : 'Lab visit'],
          ['Slot', `${b.slot.date}, ${b.slot.window}`],
          ['Agent', b.agent ? `${b.agent.name} (${b.agent.code})` : b.method === 'home_collection' ? 'Not assigned' : 'Not needed'],
          ['Address', b.address ? [b.address.line, b.address.area, b.address.city, b.address.pincode].filter(Boolean).join(', ') : '—'],
          ['Payment', `${b.paymentType === 'cash' ? 'Cash / UPI at collection' : 'Online'} · ${humanize(b.paymentStatus)}${b.paidVia ? ` (${b.paidVia})` : ''}`],
          ['Total', `${rupee(b.bill.total)}${b.bill.memberSaving ? ` (KDC+ Plus saved ${rupee(b.bill.memberSaving)})` : ''}${b.bill.homeFee ? ` incl. ${rupee(b.bill.homeFee)} home fee` : ''}`],
          ...(b.cashDue > 0 ? [['Cash due', `${rupee(b.cashDue)}${b.cashDuePaid !== undefined ? ` · ${rupee(b.cashDuePaid)} collected` : ''} · ${b.cashDueCollected ? 'collected' : 'not collected yet'}`] as [string, string]] : []),
          ['Rescheduled', b.rescheduleCount ? `${b.rescheduleCount} time${b.rescheduleCount === 1 ? '' : 's'}` : 'No'],
          ...(b.cancellation ? [['Cancelled', `${b.cancellation.reason ?? b.cancellation.code ?? '—'}${b.cancellation.by ? ` by ${b.cancellation.by}` : ''}${b.cancellation.refundAmount ? ` · ${rupee(b.cancellation.refundAmount)} refunded` : ''}`] as [string, string]] : []),
        ]}
      />

      <SectionTitle className="mt-5">People and samples</SectionTitle>
      <div className="space-y-2">{b.people.map((p) => <PersonCard key={p.id} p={p} onView={can('labs.view') ? setViewing : undefined} />)}</div>

      {b.payments.length ? (
        <>
          <SectionTitle className="mt-5">Payments</SectionTitle>
          <ul className="divide-y divide-ink-50 text-body-sm">
            {b.payments.map((t) => (
              <li key={t.code} className="flex items-center justify-between gap-2 py-1.5">
                <span className="min-w-0"><span className="tnum text-ink-700">{t.code}</span> <span className="text-caption text-ink-400">{humanize(t.method)}{t.cashDue ? ' · cash due' : ''} · {dateTime(t.at)}</span></span>
                <span className="tnum shrink-0 text-right">{rupee(t.amount)}{t.refunded ? <span className="block text-caption text-ink-400">{rupee(t.refunded)} refunded</span> : null} <StatusBadge status={t.status} /></span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {b.assignments.length ? (
        <>
          <SectionTitle className="mt-5">Assignments</SectionTitle>
          <ul className="divide-y divide-ink-50 text-body-sm">
            {b.assignments.map((a, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-1.5">
                <span>{a.agentName} <span className="tnum text-caption text-ink-400">{a.agentCode}</span>{a.reason ? <span className="block text-caption text-ink-500">{a.reason}</span> : null}</span>
                <span className="shrink-0 text-right text-caption text-ink-400"><StatusBadge label={humanize(a.status)} tone={a.status === 'accepted' || a.status === 'assigned' ? 'info' : a.status === 'rejected' ? 'danger' : 'neutral'} /><span className="tnum block">{dateTime(a.at)}</span></span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <SectionTitle className="mt-5">Timeline</SectionTitle>
      <ol className="space-y-2 border-l border-ink-100 pl-4 text-body-sm">
        {[...b.history].reverse().map((h, i) => (
          <li key={i} className="relative">
            <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-ink-300" aria-hidden />
            <div className="text-ink-800">{h.from && h.from !== h.to ? `${STATUS_LABEL[h.from] ?? h.from} → ` : ''}{STATUS_LABEL[h.to] ?? h.to}</div>
            {h.reason ? <div className="text-caption text-ink-600">{h.reason}</div> : null}
            <div className="tnum text-caption text-ink-400">{dateTime(h.at)} · {h.actorName ?? humanize(h.actorType)}</div>
          </li>
        ))}
      </ol>

      {b.callLogs.length ? (
        <>
          <SectionTitle className="mt-5">Call log</SectionTitle>
          <ul className="space-y-1 text-body-sm">
            {b.callLogs.map((c, i) => <li key={i} className="flex justify-between gap-2"><span>{humanize(c.event)}{c.message ? ` — ${c.message}` : ''}</span><span className="tnum text-caption text-ink-400">{dateTime(c.at)}</span></li>)}
          </ul>
        </>
      ) : null}

      <SectionTitle className="mt-5">Internal notes</SectionTitle>
      <p className="-mt-1 mb-2 text-caption text-ink-400">Only the KDC+ team sees these.</p>
      {b.notes.length ? (
        <ul className="mb-2 space-y-2">
          {b.notes.map((n, i) => <li key={i} className="rounded-chip bg-ink-50/70 px-3 py-2 text-body-sm"><div className="whitespace-pre-wrap text-ink-800">{n.note}</div><div className="tnum mt-0.5 text-caption text-ink-400">{n.authorName ?? 'Admin'} · {dateTime(n.at)}</div></li>)}
        </ul>
      ) : <p className="mb-2 text-caption text-ink-400">No notes yet.</p>}
      {allowed('add_note') ? <NoteForm code={b.code} onAdded={done} /> : null}

      {dialog === 'assign' ? <AssignDialog open onOpenChange={(o) => !o && setDialog(null)} title={b.agent ? `Reassign ${b.code}` : `Assign ${b.code}`} description={`${b.slot.date}, ${b.slot.window} · ${[b.address?.area, city].filter(Boolean).join(', ')}`} city={city} date={b.slot.date} current={b.agent?.code} submitLabel={b.agent ? 'Reassign' : 'Assign'} onAssign={async (agentCode) => done(await act(() => assignAgent(b.code, agentCode), 'Agent assigned'))} /> : null}
      {dialog === 'reschedule' ? <RescheduleDialog open onOpenChange={(o) => !o && setDialog(null)} booking={b} reasons={reasons.data} onDone={done} /> : null}
      {dialog === 'reject' ? <RejectSampleDialog open onOpenChange={(o) => !o && setDialog(null)} booking={b} reasons={reasons.data} onDone={done} /> : null}
      <ReportView code={viewing} onOpenChange={(o) => !o && setViewing(null)} />
      {dialog === 'publish' || dialog === 'amend' ? <ReportDialog open onOpenChange={(o) => !o && setDialog(null)} booking={b} mode={dialog} people={dialog === 'publish' ? publishable : amendable} onDone={() => done()} /> : null}
    </SheetContent>
  )
}

function PersonCard({ p, onView }: { p: BookingPerson; onView?: (reportCode: string) => void }) {
  return (
    <div className={`rounded-chip px-3 py-2 ring-1 ring-inset ${p.dropped ? 'bg-ink-50/60 ring-ink-100' : 'ring-ink-100'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-sm font-medium text-ink-800">
          {p.name ?? 'Patient'}
          <span className="ml-1.5 text-caption font-normal text-ink-400">{[p.gender ? humanize(p.gender) : null, p.age !== null ? `${p.age} y` : null, p.addedByAgent ? 'added at the door' : null].filter(Boolean).join(' · ')}</span>
        </span>
        {p.dropped ? <StatusBadge label={`Dropped${p.dropRefund ? ` · ${rupee(p.dropRefund)} refunded` : ''}`} tone="neutral" /> : p.report?.status === 'ready' && p.report.code && onView ? (
          <Button size="sm" variant="ghost" onClick={() => onView(p.report!.code)}><FileText />View report v{p.report.version}{p.report.amendedAt ? ' (amended)' : ''}</Button>
        ) : p.report ? (
          <StatusBadge label={p.report.status === 'ready' ? `Report v${p.report.version}${p.report.amendedAt ? ' (amended)' : ''}` : 'Report pending'} tone={p.report.status === 'ready' ? 'success' : 'pending'} />
        ) : <StatusBadge label="No report yet" tone="neutral" />}
      </div>
      <div className="mt-1 text-caption text-ink-600">{p.tests.map((t) => `${t.name} (${rupee(t.price)})`).join(', ')}</div>
      {p.samples.length ? (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {p.samples.map((s) => (
            <li key={s.id} className={`tnum rounded-chip px-2 py-0.5 text-micro ring-1 ring-inset ${s.status === 'collected' ? 'ring-ink-100 text-ink-700' : s.status === 'rejected' ? 'bg-critical-50 text-critical-700 ring-critical-200' : 'text-ink-400 line-through ring-ink-100'}`} title={s.rejectReason ? `Rejected: ${humanize(s.rejectReason)}` : s.status}>
              {s.tubeType} · {s.barcode}{s.status === 'rejected' ? ` · ${humanize(s.rejectReason ?? 'rejected')}` : s.status === 'superseded' ? ' · superseded' : ''}
            </li>
          ))}
        </ul>
      ) : <div className="mt-1 text-caption text-ink-400">No samples yet.</div>}
    </div>
  )
}

function NoteForm({ code, onAdded }: { code: string; onAdded: (b: BookingDetail) => void }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  async function submit() {
    if (!note.trim()) return setError('Write the note first.')
    setBusy(true)
    try {
      onAdded(await act(() => addNote(code, note.trim()), 'Note added'))
      setNote('')
      setError(undefined)
    } catch (e) {
      setError(e instanceof ApiError ? e.fields.note?.[0] : undefined)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <Label htmlFor="bk-note" className="sr-only">Add a note</Label>
      <Textarea id="bk-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Add an internal note" aria-invalid={Boolean(error)} />
      <FieldMsg error={error} />
      <div className="mt-1.5 flex justify-end"><Button size="sm" variant="secondary" onClick={submit} disabled={busy}>{busy ? 'Adding…' : 'Add note'}</Button></div>
    </div>
  )
}

