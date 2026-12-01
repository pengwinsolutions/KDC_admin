'use client'
import { useState } from 'react'
import { Ban, CalendarClock, CalendarDays, CheckCircle2, Clock4, Eye, Hourglass, UserX } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, humanize, rupee, count, fromDateTimeInputs, toDateInput, toTimeInput } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { SPECIALTIES } from '@/services/reference.service'
import { cancelAppointment, getAppointmentSummary, listAppointments, rescheduleAppointment, setAppointmentStatus } from '@/services/appointments.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Appointment } from '@/types'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'status', label: 'Statuses', options: opts(['waiting', 'upcoming', 'in_progress', 'completed', 'cancelled', 'no_show']) },
  { key: 'mode', label: 'Modes', options: [{ value: 'video', label: 'Video' }, { value: 'audio', label: 'Audio' }, { value: 'clinic', label: 'In-person' }] },
  { key: 'window', label: 'Dates', options: [{ value: 'today', label: 'Today' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'week', label: 'Last 7 days' }, { value: 'month', label: 'Last 30 days' }] },
  { key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) },
]
const modeLabel = (m: Appointment['mode']) => (m === 'clinic' ? 'In-person' : humanize(m))
// Reschedule, status and cancel are appointments.edit's.
const canChange = (a: Appointment) => can('appointments.edit') && ['upcoming', 'waiting'].includes(a.status)

export function AppointmentsScreen() {
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [signal, reload] = useReloader()
  const summary = useResource(getAppointmentSummary, String(signal))

  const columns: Column<Appointment>[] = [
    { key: 'id', header: 'Booking', sortable: true, cell: (a) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{a.id}</span>, csv: (a) => a.id },
    { key: 'patientName', header: 'Patient', sortable: true, cell: (a) => <PersonCell name={a.patientName} />, csv: (a) => a.patientName },
    { key: 'doctorName', header: 'Doctor', sortable: true, hideBelow: 'md', cell: (a) => <div className="min-w-0"><div className="truncate">{a.doctorName}</div><div className="truncate text-caption text-ink-400">{a.specialty}</div></div>, csv: (a) => a.doctorName },
    { key: 'mode', header: 'Mode', hideBelow: 'lg', cell: (a) => modeLabel(a.mode), csv: (a) => modeLabel(a.mode) },
    { key: 'scheduledAt', header: 'When', sortable: true, cell: (a) => <span className="whitespace-nowrap">{dateTime(a.scheduledAt)}</span>, csv: (a) => dateTime(a.scheduledAt) },
    { key: 'fee', header: 'Fee', sortable: true, align: 'right', hideBelow: 'lg', cell: (a) => rupee(a.fee), csv: (a) => a.fee },
    { key: 'status', header: 'Status', sortable: true, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
  ]

  const refresh = (id?: Appointment | null) => {
    reload()
    if (id) setSelected(null)
  }

  const reschedule = (a: Appointment) =>
    openForm<{ date: string; time: string }>({
      title: `Reschedule ${a.id}`, description: `${a.patientName} with ${a.doctorName}`,
      fields: [
        { name: 'date', label: 'New date', type: 'date', required: true },
        { name: 'time', label: 'New time', type: 'time', required: true },
      ],
      initial: { date: toDateInput(a.scheduledAt), time: toTimeInput(a.scheduledAt) },
      submitLabel: 'Reschedule',
      onSubmit: async (v) => {
        await act(() => rescheduleAppointment(a.id, fromDateTimeInputs(v.date, v.time)), 'Appointment rescheduled')
        refresh(a)
      },
    })

  const cancel = (a: Appointment) =>
    confirmAction({
      title: `Cancel ${a.id}?`, description: `${rupee(a.fee + a.platformFee - a.memberDiscount)} will be refunded to ${a.patientName}.`, confirmLabel: 'Cancel and refund', destructive: true,
      reason: { label: 'Reason', options: plainOpts(['Cancelled by patient', 'Doctor unavailable', 'Duplicate booking', 'Technical issue']) },
      onConfirm: async (reason) => {
        await act(() => cancelAppointment(a.id, reason), 'Appointment cancelled and refunded')
        refresh(a)
      },
    })

  const actions = (a: Appointment): RowAction[] => [
    { label: 'View details', icon: Eye, onSelect: () => setSelected(a) },
    ...(canChange(a) ? [
      { label: 'Reschedule', icon: CalendarClock, onSelect: () => reschedule(a) },
      { label: 'Mark completed', icon: CheckCircle2, onSelect: () => fire(() => setAppointmentStatus(a.id, 'completed'), 'Marked completed', reload) },
      { label: 'Mark no-show', icon: UserX, onSelect: () => fire(() => setAppointmentStatus(a.id, 'no_show'), 'Marked no-show', reload) },
      { label: 'Cancel and refund', icon: Ban, destructive: true, onSelect: () => cancel(a) },
    ] : []),
  ]

  const s = summary.data
  return (
    <>
      <PageHeader title="Appointments" description="Every consultation booking across video, audio and in-person." />
      <StatRow loading={!s} count={5}>
        {s ? (
          <>
            <StatTile label="Today" value={count(s.total)} icon={CalendarDays} />
            <StatTile label="Waiting" value={count(s.waiting)} icon={Hourglass} />
            <StatTile label="In progress" value={count(s.inProgress)} icon={Clock4} />
            <StatTile label="Completed today" value={count(s.completed)} icon={CheckCircle2} />
            <StatTile label="Cancelled or no-show" value={count(s.cancelled)} icon={Ban} />
          </>
        ) : null}
      </StatRow>
      <DataTable fetcher={listAppointments} columns={columns} rowKey={(a) => a.id} filters={filters()} searchPlaceholder="Search booking, patient, doctor" onRowClick={setSelected} actions={actions} reloadSignal={signal} defaultSort={{ key: 'scheduledAt', dir: 'desc' }} exportName="kdc-appointments" emptyTitle="No appointments" />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={selected.id} description={dateTime(selected.scheduledAt)} badge={<StatusBadge status={selected.status} />} footer={canChange(selected) ? (
            <>
              <Button variant="destructive-soft" onClick={() => cancel(selected)}><Ban />Cancel and refund</Button>
              <Button onClick={() => reschedule(selected)}><CalendarClock />Reschedule</Button>
            </>
          ) : undefined}>
            <KV items={[
              ['Patient', selected.patientName], ['Doctor', selected.doctorName], ['Specialty', selected.specialty], ['Mode', modeLabel(selected.mode)], ['Duration', `${selected.durationMin} min`], ['Follow-up', selected.isFollowUp ? 'Yes' : 'No'],
              ['Consultation fee', rupee(selected.fee)], ['Platform fee', rupee(selected.platformFee)], ['Subscriber discount', selected.memberDiscount ? `−${rupee(selected.memberDiscount)}` : 'None'], ['Patient pays', rupee(selected.total ?? selected.fee + selected.platformFee - selected.memberDiscount)], ['Payment', selected.paymentStatus ? `${humanize(selected.paymentStatus)}${selected.paidVia ? ` · ${selected.paidVia}` : ''}` : selected.paidVia], ...(selected.prescriptionCode ? [['Prescription', selected.prescriptionCode] as [string, string]] : []), ['Location', selected.location ?? 'Online'],
            ]} />
            <div className="mt-4 rounded-chip bg-ink-50 p-3">
              <p className="text-caption text-ink-400">Reason for visit</p>
              <p className="text-body-sm text-ink-800">{selected.reason}</p>
              {selected.cancelReason ? <p className="mt-2 text-caption text-ink-500">Cancellation: {selected.cancelReason}</p> : null}
            </div>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
