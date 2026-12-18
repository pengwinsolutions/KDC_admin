'use client'
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ClipboardPlus } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { MODE_LABEL } from '@/features/doctors/shared'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, humanize, rupee, time } from '@/lib/format'
import { getHospitalAudit, listAuditSessions, type AuditSession } from '@/services/hospital.service'
import { can } from '@/store/session.store'
import type { ListParams } from '@/types'
import { asOptions, openRaiseFinding } from './findings'
import { lastDays, PeriodPicker } from './period'

const FINDING = { open: 'Finding raised', answered: 'Finding answered', closed: 'Finding closed' }
const note = (s: AuditSession) =>
  [s.missed ? 'Doctor didn’t come' : s.cancelledByDoctor ? 'Doctor cancelled' : '', s.lateMinutes !== null ? `Joined ${s.lateMinutes} min late` : '', s.short ? 'Under 2 minutes' : '', s.unclosed ? 'Call never ended by the doctor' : ''].filter(Boolean).join(', ')
const records = (s: AuditSession) => (s.status !== 'completed' ? '' : [s.notes ? 'Notes' : '', s.prescription ? 'Prescription' : ''].filter(Boolean).join(', ') || 'None')
/** What a finding raised from this row is most likely about. */
const category = (s: AuditSession) => (s.missed ? 'missed' : s.cancelledByDoctor ? 'cancelled' : s.lateMinutes !== null ? 'late' : s.short || s.unclosed ? 'length' : records(s) === 'None' ? 'records' : undefined)
const issue: FilterDef = { key: 'issue', label: 'Consultations', options: asOptions({ late: 'Doctor joined late', missed: 'Doctor didn’t come', cancelled: 'Cancelled by doctor', no_show: 'Patient didn’t come', short: 'Under 2 minutes', unclosed: 'Left open by doctor', records: 'No notes or prescription', refunds: 'Cancelled by anyone' }) }
const sessionColumns: Column<AuditSession>[] = [
  { key: 'code', header: 'Booking', cell: (s) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{s.code}</span>, csv: (s) => s.code },
  { key: 'doctor', header: 'Doctor', cell: (s) => s.doctor, csv: (s) => s.doctor },
  { key: 'mode', header: 'Mode', hideBelow: 'lg', cell: (s) => MODE_LABEL[s.mode], csv: (s) => MODE_LABEL[s.mode] },
  { key: 'scheduledAt', header: 'Scheduled', cell: (s) => <span className="whitespace-nowrap">{dateTime(s.scheduledAt)}</span>, csv: (s) => dateTime(s.scheduledAt) },
  { key: 'doctorJoinedAt', header: 'Doctor joined', hideBelow: 'md', cell: (s) => time(s.doctorJoinedAt), csv: (s) => (s.doctorJoinedAt ? dateTime(s.doctorJoinedAt) : '') },
  { key: 'startedAt', header: 'Started', hideBelow: 'lg', cell: (s) => time(s.startedAt), csv: (s) => (s.startedAt ? dateTime(s.startedAt) : '') },
  { key: 'endedAt', header: 'Ended', hideBelow: 'lg', cell: (s) => time(s.endedAt), csv: (s) => (s.endedAt ? dateTime(s.endedAt) : '') },
  { key: 'minutes', header: 'Length', align: 'right', cell: (s) => (s.minutes === null ? '—' : `${s.minutes} min`), csv: (s) => s.minutes ?? '' },
  { key: 'status', header: 'Status', cell: (s) => <div><StatusBadge status={s.status} />{note(s) ? <span className="block text-caption text-critical-700">{note(s)}</span> : null}{s.finding ? <span className="block text-caption text-ink-500">{FINDING[s.finding]}</span> : null}</div>, csv: (s) => s.status },
  { key: 'note', header: 'Note', csvOnly: true, cell: note, csv: note },
  { key: 'finding', header: 'Finding', csvOnly: true, cell: () => null, csv: (s) => (s.finding ? FINDING[s.finding] : '') },
]
const at = sessionColumns.findIndex((c) => c.key === 'status')
const withRecords = sessionColumns.toSpliced(at, 0, { key: 'records', header: 'Records', hideBelow: 'md', cell: (s) => <span className={records(s) === 'None' ? 'font-medium text-critical-700' : ''}>{records(s) || '—'}</span>, csv: records })
const by = (s: AuditSession) => (s.cancelledBy === 'system' ? 'Automatic' : humanize(s.cancelledBy ?? '') || '—')
/** A cancelled visit has no times worth showing: who cancelled it and the money instead. */
const refundColumns: Column<AuditSession>[] = [
  ...sessionColumns.filter((c) => ['code', 'doctor', 'mode', 'scheduledAt'].includes(c.key)),
  { key: 'by', header: 'Cancelled by', cell: by, csv: by },
  { key: 'paid', header: 'Paid', align: 'right', cell: (s) => rupee(s.paid), csv: (s) => s.paid },
  { key: 'refunded', header: 'Refunded', align: 'right', cell: (s) => <span className={s.refunded < s.paid ? 'font-semibold text-caution-700' : ''}>{rupee(s.refunded)}</span>, csv: (s) => s.refunded },
  ...sessionColumns.filter((c) => ['status', 'note', 'finding'].includes(c.key)),
]

const VIEWS = {
  all: { title: 'Consultations', description: 'When each consultation was due, when the doctor joined and how long it took. Patients aren’t named here.', empty: 'No consultations in these dates' },
  late: { title: 'Joined late', description: 'Video and audio consultations the doctor joined more than 5 minutes after the start.', empty: 'No doctor joined late in these dates' },
  missed: { title: 'Didn’t come', description: 'Consultations the doctor never joined. The patients were refunded.', empty: 'No doctor missed a consultation in these dates' },
  cancelled: { title: 'Cancelled by doctor', description: 'Consultations the doctor cancelled.', empty: 'No doctor cancelled a consultation in these dates' },
  no_show: { title: 'Patient didn’t come', description: 'Consultations closed because the patient never came. The doctor may still be paid for them.', empty: 'No patient missed a consultation in these dates' },
  short: { title: 'Very short', description: 'Video and audio consultations marked completed after less than 2 minutes.', empty: 'No very short consultations in these dates' },
  unclosed: { title: 'Left open', description: 'Consultations the doctor never ended, so KDC+ closed them automatically.', empty: 'Doctors ended every consultation in these dates' },
  records: { title: 'No notes or prescription', description: 'Completed consultations with no notes and no prescription. What the records say is never shown here.', empty: 'Every completed consultation has records' },
  refunds: { title: 'Cancellations & refunds', description: 'Every cancelled consultation: who cancelled it, what was paid and what goes back to the patient.', empty: 'Nothing was cancelled in these dates' },
}

/** /hospital/consultations, and one page for each kind of problem (VIEWS): every consultation, when the doctor joined and how long it took. */
export function HospitalConsultationsScreen({ view = 'all' }: { view?: keyof typeof VIEWS }) {
  const v = VIEWS[view]
  // ?doctor=, ?issue=, ?from= and ?to= come from links on Working hours and the dashboard.
  const params = useSearchParams()
  const [period, setPeriod] = useState(() => {
    const [from, to] = [params.get('from'), params.get('to')]
    return from && to ? { from, to } : lastDays(30)
  })
  const [signal, reload] = useReloader()
  const sessions = useCallback((p: ListParams) => listAuditSessions(period, p), [period])
  const loadDoctors = useCallback(() => getHospitalAudit(period), [period])
  const doctors = useResource(loadDoctors, `${period.from}:${period.to}`).data?.rows
  const filters = useMemo<FilterDef[]>(() => [{ key: 'doctor', label: 'Doctors', options: (doctors ?? []).map((d) => ({ value: d.code, label: d.name })) }, ...(view === 'all' ? [issue] : [])], [doctors, view])
  return (
    <>
      <PageHeader title={v.title} description={v.description} />
      <PeriodPicker value={period} onChange={setPeriod} />
      <DataTable key={`${view}:${period.from}:${period.to}`} fetcher={sessions} columns={view === 'refunds' ? refundColumns : withRecords} rowKey={(s) => s.code} reloadSignal={signal} actions={can('hospital_audit.view') ? (s) => [{ label: 'Raise a finding', icon: ClipboardPlus, onSelect: () => void openRaiseFinding(reload, { booking: s.code, name: s.doctor, category: view === 'refunds' ? 'money' : category(s) }) }] : undefined} filters={filters} fixedFilters={view === 'all' ? undefined : { issue: view }} initialFilters={{ doctor: params.get('doctor') ?? '', ...(view === 'all' ? { issue: params.get('issue') ?? '' } : {}) }} searchPlaceholder="Search booking or doctor" exportName={`hospital-consultations-${view}-${period.from}-to-${period.to}`} emptyTitle={v.empty} />
    </>
  )
}
