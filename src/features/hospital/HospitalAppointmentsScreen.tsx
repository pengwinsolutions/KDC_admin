'use client'
import { useMemo, useState } from 'react'
import { MessageSquarePlus, UserRoundCog } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { ChangeDoctorDialog } from '@/features/appointments/ChangeDoctorDialog'
import { MODE_LABEL } from '@/features/doctors/shared'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, humanize, rupee } from '@/lib/format'
import { opts } from '@/lib/options'
import { listAppointments } from '@/services/appointments.service'
import { getHospitalFees } from '@/services/hospital.service'
import type { Appointment, ListParams } from '@/types'
import { openRaiseFinding } from './findings'

const filters: FilterDef[] = [
  { key: 'window', label: 'Dates', options: [{ value: 'today', label: 'Today' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'week', label: 'Last 7 days' }, { value: 'month', label: 'Last 30 days' }] },
  { key: 'status', label: 'Statuses', options: opts(['waiting', 'in_progress', 'completed', 'cancelled', 'no_show']) },
  { key: 'mode', label: 'Modes', options: [{ value: 'video', label: 'Video' }, { value: 'clinic', label: 'In-clinic' }] },
]

/** Past visits still open: only where the page doesn't fix how the visit ended. */
const allFilters = filters.map((f) => (f.key === 'window' ? { ...f, options: [...f.options, { value: 'unclosed', label: 'Not closed' }] } : f))

const payment = (a: Appointment) => (a.paymentStatus ? humanize(a.paymentStatus) : '—')
const cancelledBy = (a: Appointment) => (a.cancellation?.by ? humanize(a.cancellation.by) : '—')
const refunded = (a: Appointment) => (a.cancellation?.refundAmount ? rupee(a.cancellation.refundAmount) : '—')

const columns: Column<Appointment>[] = [
  { key: 'id', header: 'Booking', cell: (a) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{a.id}</span>, csv: (a) => a.id },
  { key: 'patientName', header: 'Patient', cell: (a) => <PersonCell name={a.patientName} />, csv: (a) => a.patientName },
  { key: 'doctorName', header: 'Doctor', hideBelow: 'md', cell: (a) => <div className="min-w-0"><div className="truncate">{a.doctorName}</div><div className="truncate text-caption text-ink-400">{a.specialty}</div></div>, csv: (a) => a.doctorName },
  { key: 'mode', header: 'Mode', hideBelow: 'lg', cell: (a) => MODE_LABEL[a.mode], csv: (a) => MODE_LABEL[a.mode] },
  { key: 'scheduledAt', header: 'When', sortable: true, cell: (a) => <span className="whitespace-nowrap">{dateTime(a.scheduledAt)}</span>, csv: (a) => dateTime(a.scheduledAt) },
  { key: 'fee', header: 'Fee', sortable: true, align: 'right', hideBelow: 'lg', cell: (a) => rupee(a.fee), csv: (a) => a.fee },
  { key: 'payment', header: 'Payment', hideBelow: 'xl', cell: payment, csv: payment },
  { key: 'status', header: 'Status', sortable: true, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
]

/** Only cancelled visits have these. */
const cancelColumns: Column<Appointment>[] = [
  ...columns.filter((c) => !['payment', 'status'].includes(c.key)),
  { key: 'by', header: 'Cancelled by', cell: cancelledBy, csv: cancelledBy },
  { key: 'refund', header: 'Refunded', align: 'right', cell: refunded, csv: (a) => a.cancellation?.refundAmount ?? '' },
]

type View = 'all' | 'today' | 'completed' | 'cancelled' | 'no_show'
const VIEWS: Record<View, { title: string; description: string; hidden: string[]; fixed?: Record<string, string>; initial?: Record<string, string>; dir: 'asc' | 'desc'; empty: string }> = {
  all: { title: 'All appointments', description: 'Every visit with your hospital’s doctors. If a doctor is busy, give the visit to another one.', hidden: [], initial: { window: 'upcoming' }, dir: 'asc', empty: 'Nothing matches. Choose other dates to see past visits.' },
  today: { title: 'Today', description: 'Today’s visits in order of time. If a doctor is busy, give the visit to another one.', hidden: ['window'], fixed: { window: 'today' }, dir: 'asc', empty: 'No visits are booked for today.' },
  completed: { title: 'Completed', description: 'Finished visits. Each fee appears in Earnings shortly after the visit ends.', hidden: ['status'], fixed: { status: 'completed' }, initial: { window: 'month' }, dir: 'desc', empty: 'No visits were completed in these dates.' },
  no_show: { title: 'No-shows', description: 'Visits the patient never came to. The doctor may still be paid for them.', hidden: ['status'], fixed: { status: 'no_show' }, initial: { window: 'month' }, dir: 'desc', empty: 'Every patient came in these dates.' },
  cancelled: { title: 'Cancellations', description: 'Cancelled visits, who cancelled them and what the patient got back.', hidden: ['status'], fixed: { status: 'cancelled' }, dir: 'desc', empty: 'No cancelled visits.' },
}

const listOwn = (p: ListParams) => listAppointments(p, true)
export const askAbout = (a: Appointment) => openRaiseFinding(() => undefined, { booking: a.id, name: a.doctorName }, 'business')
const changeable = (a: Appointment) => a.rawStatus === 'confirmed' || a.rawStatus === 'waiting'

/** /hospital/appointments, /hospital/today and one page for each way a visit ends (VIEWS): the hospital's appointments; if a doctor is busy, the visit goes to another one. */
export function HospitalAppointmentsScreen({ view = 'all' }: { view?: View }) {
  const v = VIEWS[view]
  const doctors = useResource(getHospitalFees).data?.rows
  const shown = useMemo<FilterDef[]>(() => [{ key: 'doctor', label: 'Doctors', options: (doctors ?? []).map((d) => ({ value: d.code, label: d.name })) }, ...(view === 'all' ? allFilters : filters).filter((f) => !v.hidden.includes(f.key))], [doctors, v, view])
  const [open, setOpen] = useState<Appointment | null>(null)
  const [signal, reload] = useReloader()
  const [swapping, setSwapping] = useState<Appointment | null>(null)
  return (
    <>
      <PageHeader title={v.title} description={v.description} />
      <DataTable
        key={view} fetcher={listOwn} columns={view === 'cancelled' ? cancelColumns : columns} rowKey={(a) => a.id} filters={shown} fixedFilters={v.fixed} initialFilters={v.initial} onRowClick={setOpen} reloadSignal={signal}
        defaultSort={{ key: 'scheduledAt', dir: v.dir }} searchPlaceholder="Search booking, patient, doctor" exportName={`hospital-appointments-${view}`}
        actions={(a) => [...(changeable(a) ? [{ label: 'Change doctor', icon: UserRoundCog, onSelect: () => setSwapping(a) }] : []), { label: 'Ask the Doctors team', icon: MessageSquarePlus, onSelect: () => void askAbout(a) }]}
        emptyTitle="No appointments" emptyBody={v.empty}
      />
      <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        {open ? <AppointmentDetail a={open} onChangeDoctor={() => { setSwapping(open); setOpen(null) }} /> : null}
      </Sheet>
      {swapping ? <ChangeDoctorDialog appointment={swapping} forHospital onClose={() => setSwapping(null)} onDone={reload} /> : null}
    </>
  )
}

/** The reason for the visit and prescriptions stay between the patient and the doctor. */
function AppointmentDetail({ a, onChangeDoctor }: { a: Appointment; onChangeDoctor: () => void }) {
  const c = a.cancellation
  return (
    <SheetContent title={a.id} description={dateTime(a.scheduledAt)} badge={<StatusBadge status={a.status} />} footer={changeable(a) ? <Button onClick={onChangeDoctor}><UserRoundCog />Change doctor</Button> : undefined}>
      <div className="space-y-5">
        <section>
          <SectionTitle>Visit</SectionTitle>
          <KV items={[
            ['Patient', a.patientName], ['Doctor', a.doctorName], ['Specialty', a.specialty || '—'], ['Type', MODE_LABEL[a.mode]], ['Length', `${a.durationMin} min`], ['Follow-up', a.isFollowUp ? 'Yes' : 'No'],
            ['Place', a.location ?? 'Online'], ...(a.lateMinutes ? [['Doctor running late', `${a.lateMinutes} min`] as [string, string]] : []),
          ]} />
        </section>
        <section>
          <SectionTitle>Payment</SectionTitle>
          <KV items={[
            ['Doctor’s fee', rupee(a.fee)], ['KDC+ platform fee', rupee(a.platformFee)], ['Subscriber discount', a.memberDiscount ? `−${rupee(a.memberDiscount)}` : 'None'],
            ['Patient pays', a.total === undefined ? '—' : rupee(a.total)], ['Payment', payment(a)],
          ]} />
        </section>
        {c ? (
          <section>
            <SectionTitle>{a.status === 'no_show' ? 'No-show' : 'Cancellation'}</SectionTitle>
            <KV items={[['By', cancelledBy(a)], ['When', c.at ? dateTime(c.at) : '—'], ['Refunded', refunded(a)], ['Late fee', c.lateFee ? rupee(c.lateFee) : 'None'], ...(a.cancelReason ? [['Why', a.cancelReason] as [string, string]] : [])]} />
          </section>
        ) : null}
      </div>
    </SheetContent>
  )
}
