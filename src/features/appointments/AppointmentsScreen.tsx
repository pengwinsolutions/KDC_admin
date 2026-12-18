'use client'
import { useCallback, useState } from 'react'
import { Ban, CalendarClock, CalendarDays, CheckCircle2, CircleAlert, Clock4, Eye, Hourglass, UserRoundCog, UserX } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, humanize, rupee, count } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { SPECIALTIES } from '@/services/reference.service'
import { cancelAppointment, getAppointment, getAppointmentSummary, listAppointments, setAppointmentStatus } from '@/services/appointments.service'
import { PrescriptionSheet } from '@/features/consultations/PrescriptionSheet'
import { ChangeDoctorDialog } from './ChangeDoctorDialog'
import { RescheduleDialog } from './RescheduleDialog'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Appointment } from '@/types'

/** Built on render: specialties and categories come from the server in live mode. `unclosed`: the server knows that window. */
const filters = (unclosed: boolean): FilterDef[] => [
  { key: 'status', label: 'Statuses', options: opts(['waiting', 'upcoming', 'in_progress', 'completed', 'cancelled', 'no_show']) },
  { key: 'mode', label: 'Modes', options: [{ value: 'video', label: 'Video' }, { value: 'clinic', label: 'In-person' }] },
  { key: 'window', label: 'Dates', options: [{ value: 'today', label: 'Today' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'week', label: 'Last 7 days' }, { value: 'month', label: 'Last 30 days' }, ...(unclosed ? [{ value: 'unclosed', label: 'Not closed' }] : [])] },
  { key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) },
]
const modeLabel = (m: Appointment['mode']) => (m === 'clinic' ? 'In-person' : humanize(m))
// Reschedule, status and cancel are appointments.edit's. The server's own status decides what it accepts
// (the demo has only the panel status, where "upcoming" stands for confirmed).
const raw = (a: Appointment) => a.rawStatus ?? (a.status === 'upcoming' ? 'confirmed' : a.status)
const started = (a: Appointment) => new Date(a.scheduledAt).getTime() <= Date.now()
const allowed = (a: Appointment) => {
  if (!can('appointments.edit')) return { reschedule: false, complete: false, noShow: false, cancel: false }
  const r = raw(a)
  return {
    reschedule: ['confirmed', 'waiting'].includes(r),
    complete: started(a) && ['confirmed', 'waiting', 'in_progress'].includes(r),
    // A patient in the waiting room was there: the server refuses a no-show.
    noShow: started(a) && r === 'confirmed',
    cancel: ['pending_payment', 'requested', 'confirmed', 'waiting'].includes(r),
  }
}
const atMost255 = (r: string) => (r.length > 255 ? 'At most 255 characters.' : undefined)
const paid = (a: Appointment) => (a.paymentStatus ? a.paymentStatus === 'paid' : true)
const payable = (a: Appointment) => a.total ?? a.fee + a.platformFee - a.memberDiscount

export function AppointmentsScreen() {
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [rxCode, setRxCode] = useState<string | null>(null)
  const [signal, reload] = useReloader()
  const summary = useResource(getAppointmentSummary, String(signal))

  const columns: Column<Appointment>[] = [
    { key: 'id', header: 'Booking', cell: (a) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{a.id}</span>, csv: (a) => a.id },
    { key: 'patientName', header: 'Patient', cell: (a) => <PersonCell name={a.patientName} />, csv: (a) => a.patientName },
    { key: 'doctorName', header: 'Doctor', hideBelow: 'md', cell: (a) => <div className="min-w-0"><div className="truncate">{a.doctorName}</div><div className="truncate text-caption text-ink-400">{a.specialty}</div></div>, csv: (a) => a.doctorName },
    { key: 'mode', header: 'Mode', hideBelow: 'lg', cell: (a) => modeLabel(a.mode), csv: (a) => modeLabel(a.mode) },
    { key: 'scheduledAt', header: 'When', sortable: true, cell: (a) => <span className="whitespace-nowrap">{dateTime(a.scheduledAt)}</span>, csv: (a) => dateTime(a.scheduledAt) },
    { key: 'fee', header: 'Fee', sortable: true, align: 'right', hideBelow: 'lg', cell: (a) => rupee(a.fee), csv: (a) => a.fee },
    { key: 'status', header: 'Status', sortable: true, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
  ]

  const refresh = (id?: Appointment | null) => {
    reload()
    if (id) setSelected(null)
  }

  const [moving, setMoving] = useState<Appointment | null>(null)
  const reschedule = (a: Appointment) => setMoving(a)
  const [swapping, setSwapping] = useState<Appointment | null>(null)

  const cancel = (a: Appointment) =>
    confirmAction({
      title: `Cancel ${a.id}?`,
      description: paid(a) ? `What ${a.patientName} paid (${rupee(payable(a))}) will be refunded in full.` : `Nothing was paid for this booking, so there is nothing to refund. ${a.patientName}'s booking is cancelled.`,
      confirmLabel: paid(a) ? 'Cancel and refund' : 'Cancel booking', destructive: true,
      reason: { label: 'Reason', options: plainOpts(['Cancelled by patient', 'Doctor unavailable', 'Duplicate booking', 'Technical issue']) },
      onConfirm: async (reason) => {
        await act(() => cancelAppointment(a.id, reason), paid(a) ? 'Appointment cancelled and refunded' : 'Appointment cancelled')
        refresh(a)
      },
    })

  const markCompleted = (a: Appointment) =>
    confirmAction({
      title: `Mark ${a.id} completed?`, description: `Closes the visit between ${a.patientName} and ${a.doctorName} and opens record access. This can't be undone.`, confirmLabel: 'Mark completed',
      reason: { label: 'Reason', placeholder: 'Why is an admin completing this visit?', validate: atMost255 },
      onConfirm: async (reason) => {
        await act(() => setAppointmentStatus(a.id, 'completed', reason), 'Marked completed')
        refresh(a)
      },
    })

  const markNoShow = (a: Appointment) =>
    confirmAction({
      title: `Mark ${a.id} as a no-show?`, description: `${a.patientName} didn't attend. The booking closes without a refund. This can't be undone.`, confirmLabel: 'Mark no-show', destructive: true,
      reason: { label: 'Reason', placeholder: 'For example: patient didn’t join and couldn’t be reached', validate: atMost255 },
      onConfirm: async (reason) => {
        await act(() => setAppointmentStatus(a.id, 'no_show', reason), 'Marked no-show')
        refresh(a)
      },
    })

  const actions = (a: Appointment): RowAction[] => {
    const ok = allowed(a)
    return [
      { label: 'View details', icon: Eye, onSelect: () => setSelected(a) },
      ...(ok.reschedule ? [{ label: 'Reschedule', icon: CalendarClock, onSelect: () => reschedule(a) }, { label: 'Change doctor', icon: UserRoundCog, onSelect: () => setSwapping(a) }] : []),
      ...(ok.complete ? [{ label: 'Mark completed', icon: CheckCircle2, onSelect: () => markCompleted(a) }] : []),
      ...(ok.noShow ? [{ label: 'Mark no-show', icon: UserX, onSelect: () => markNoShow(a) }] : []),
      ...(ok.cancel ? [{ label: paid(a) ? 'Cancel and refund' : 'Cancel booking', icon: Ban, destructive: true, onSelect: () => cancel(a) }] : []),
    ]
  }

  const s = summary.data
  return (
    <>
      <PageHeader title="Appointments" description="Every consultation booking, video and in-person." />
      <StatRow loading={!s} count={s?.unclosed === undefined ? 5 : 6}>
        {s ? (
          <>
            <StatTile label="Today" value={count(s.total)} icon={CalendarDays} />
            <StatTile label="Waiting" value={count(s.waiting)} icon={Hourglass} />
            <StatTile label="In progress" value={count(s.inProgress)} icon={Clock4} />
            <StatTile label="Completed today" value={count(s.completed)} icon={CheckCircle2} />
            <StatTile label="Cancelled or no-show" value={count(s.cancelled)} icon={Ban} />
            {s.unclosed === undefined ? null : <StatTile label="Not closed" value={count(s.unclosed)} hint="Past visits still open" icon={CircleAlert} alert={s.unclosed > 0} />}
          </>
        ) : null}
      </StatRow>
      <DataTable fetcher={listAppointments} columns={columns} rowKey={(a) => a.id} filters={filters(s?.unclosed !== undefined)} searchPlaceholder="Search booking, patient, doctor" onRowClick={setSelected} actions={actions} reloadSignal={signal} defaultSort={{ key: 'scheduledAt', dir: 'desc' }} exportName="kdc-appointments" emptyTitle="No appointments" />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? <AppointmentSheet row={selected} signal={signal} onCancel={cancel} onReschedule={reschedule} onChangeDoctor={setSwapping} onPrescription={(code) => { setSelected(null); setRxCode(code) }} /> : null}
      </Sheet>
      <PrescriptionSheet code={rxCode} onClose={() => setRxCode(null)} />
      {moving ? <RescheduleDialog appointment={moving} onClose={() => setMoving(null)} onDone={() => refresh(moving)} /> : null}
      {swapping ? <ChangeDoctorDialog appointment={swapping} onClose={() => setSwapping(null)} onDone={() => refresh(swapping)} /> : null}
    </>
  )
}

/** The list row, then the full record (status history, cancellation and refund) once it loads. */
function AppointmentSheet({ row, signal, onCancel, onReschedule, onChangeDoctor, onPrescription }: { row: Appointment; signal: number | string; onCancel: (a: Appointment) => void; onReschedule: (a: Appointment) => void; onChangeDoctor: (a: Appointment) => void; onPrescription: (code: string) => void }) {
  // A stable fetcher: an inline one is new on every render and would reload the sheet in a loop.
  const fetchDetail = useCallback(() => getAppointment(row.id), [row.id])
  const detail = useResource(fetchDetail, `${row.id}#${signal}`)
  const a = detail.data ?? row
  const ok = allowed(a)
  const c = a.cancellation
  return (
    <SheetContent title={a.id} description={dateTime(a.scheduledAt)} badge={<span className="inline-flex items-center gap-1.5"><StatusBadge status={a.status} />{a.awaitingNotes ? <StatusBadge tone="pending" label="Awaiting doctor notes" /> : null}</span>} footer={ok.cancel || ok.reschedule ? (
      <>
        {ok.cancel ? <Button variant="destructive-soft" onClick={() => onCancel(a)}><Ban />{paid(a) ? 'Cancel and refund' : 'Cancel booking'}</Button> : null}
        {ok.reschedule ? <Button variant="secondary" onClick={() => onChangeDoctor(a)}><UserRoundCog />Change doctor</Button> : null}
        {ok.reschedule ? <Button onClick={() => onReschedule(a)}><CalendarClock />Reschedule</Button> : null}
      </>
    ) : undefined}>
      <KV items={[
        ['Patient', a.patientName], ['Doctor', a.doctorName], ['Specialty', a.specialty], ['Mode', modeLabel(a.mode)], ['Duration', `${a.durationMin} min`], ['Follow-up', a.isFollowUp ? 'Yes' : 'No'],
        ['Consultation fee', rupee(a.fee)], ['Platform fee', rupee(a.platformFee)], ['Subscriber discount', a.memberDiscount ? `−${rupee(a.memberDiscount)}` : 'None'], ['Patient pays', rupee(payable(a))], ['Payment', a.paymentStatus ? `${humanize(a.paymentStatus)}${a.paidVia ? ` · ${a.paidVia}` : ''}` : a.paidVia],
        ...(a.prescriptionCode ? [['Prescription', <button key="rx" type="button" className="font-medium text-brand-700 underline-offset-2 hover:underline" onClick={() => onPrescription(a.prescriptionCode!)}>{a.prescriptionCode}</button>] as [string, React.ReactNode]] : []),
        ['Location', a.location ?? 'Online'],
        ...(a.lateMinutes ? [['Doctor running late', `${a.lateMinutes} min`] as [string, string]] : []),
      ]} />
      <div className="mt-4 rounded-chip bg-ink-50 p-3">
        <p className="text-caption text-ink-400">Reason for visit</p>
        <p className="text-body-sm text-ink-800">{a.reason}</p>
        {a.cancelReason ? <p className="mt-2 text-caption text-ink-500">{a.status === 'no_show' ? 'No-show' : 'Cancellation'}: {a.cancelReason}</p> : null}
        {c ? (
          <p className="mt-1 text-caption text-ink-500">
            {[c.by ? `By ${humanize(c.by)}` : null, c.at ? dateTime(c.at) : null, c.refundAmount !== null ? `Refunded ${rupee(c.refundAmount)}` : null, c.lateFee ? `Late fee ${rupee(c.lateFee)}` : null].filter(Boolean).join(' · ')}
          </p>
        ) : null}
      </div>
      {a.history?.length ? (
        <div className="mt-4">
          <p className="mb-2 text-caption text-ink-400">Status history</p>
          <ol className="space-y-2">
            {a.history.map((h, i) => (
              <li key={i} className="text-body-sm text-ink-800">
                <span className="font-medium">{h.from ? `${humanize(h.from)} → ` : ''}{humanize(h.to)}</span>
                <span className="block text-caption text-ink-500">{[humanize(h.by), dateTime(h.at), h.reason].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </SheetContent>
  )
}
