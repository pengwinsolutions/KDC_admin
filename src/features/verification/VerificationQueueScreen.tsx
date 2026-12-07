'use client'
import { useRouter } from 'next/navigation'
import { AlarmClock, ArrowRight, ClipboardList, FileWarning, ScanSearch, UserCheck, UserPlus, Users } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, dateTime } from '@/lib/format'
import { nowIso } from '@/lib/clock'
import { opts, plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { REVIEWERS, SPECIALTIES } from '@/services/reference.service'
import { assignReviewer, getQueueStats, listQueue } from '@/services/verification.service'
import { listDoctors } from '@/services/doctors.service'
import { openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { Button } from '@/components/ui/button'
import { openNextApplication } from './next-application'
import type { DoctorApplication, DoctorRow, ListParams } from '@/types'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'status', label: 'Stages', options: opts(['submitted', 'in_review', 'docs_requested']) },
  { key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) },
  { key: 'sla', label: 'SLA', options: [{ value: 'breached', label: 'Past SLA' }, { value: 'ok', label: 'Within SLA' }] },
  { key: 'assigned', label: 'Assignment', options: [{ value: 'yes', label: 'Assigned' }, { value: 'no', label: 'Unassigned' }] },
]

const columns: Column<DoctorApplication>[] = [
  { key: 'name', header: 'Applicant', sortable: true, cell: (a) => <PersonCell name={a.name} sub={a.doctorCode ?? a.id} />, csv: (a) => a.name },
  { key: 'specialty', header: 'Specialty', sortable: true, hideBelow: 'md', cell: (a) => a.specialty, csv: (a) => a.specialty },
  { key: 'regNo', header: 'Registration', hideBelow: 'lg', cell: (a) => <span className="tnum text-ink-500">{a.regNo}</span>, csv: (a) => a.regNo },
  { key: 'docs', header: 'Documents', hideBelow: 'md', cell: (a) => <span className="tnum">{a.documents.filter((d) => d.state === 'verified').length}/{a.documents.length} verified</span> },
  { key: 'submittedAt', header: 'Submitted', sortable: true, hideBelow: 'lg', cell: (a) => <span className="whitespace-nowrap">{dateTime(a.submittedAt)}</span>, csv: (a) => dateTime(a.submittedAt) },
  { key: 'slaDueAt', header: 'SLA', sortable: true, cell: (a) => (a.slaDueAt < nowIso() ? <StatusBadge label="Past SLA" tone="danger" /> : <StatusBadge label="On track" tone="success" />), csv: (a) => dateTime(a.slaDueAt) },
  { key: 'reviewer', header: 'Reviewer', hideBelow: 'xl', cell: (a) => a.reviewer ?? <span className="text-ink-300">Unassigned</span>, csv: (a) => a.reviewer ?? '' },
  { key: 'status', header: 'Stage', sortable: true, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
]

/**
 * Doctors who registered in the app but haven't submitted yet (application in draft). They aren't
 * in the review queue until they submit; ops can see them here and follow up.
 */
const listRegistering = (p: ListParams) => listDoctors({ ...p, filters: { ...p.filters, verificationStatus: 'draft' } })
const registeringColumns: Column<DoctorRow>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.code} />, csv: (d) => d.name },
  { key: 'specialty', header: 'Specialty', hideBelow: 'md', cell: (d) => d.specialty || <span className="text-ink-300">Not given yet</span>, csv: (d) => d.specialty },
  { key: 'regNo', header: 'Registration', hideBelow: 'lg', cell: (d) => (d.regNo ? <span className="tnum text-ink-500">{d.regNo}</span> : <span className="text-ink-300">Not given yet</span>), csv: (d) => d.regNo },
  { key: 'mobile', header: 'Mobile', hideBelow: 'lg', cell: (d) => <span className="tnum text-ink-500">{d.mobile}</span> },
  { key: 'joinedAt', header: 'Registered', cell: (d) => <span className="whitespace-nowrap">{dateTime(d.joinedAt)}</span>, csv: (d) => dateTime(d.joinedAt) },
  { key: 'status', header: 'Stage', cell: () => <StatusBadge label="Not submitted" tone="pending" /> },
]

export function VerificationQueueScreen({ initialSearch }: { initialSearch?: string } = {}) {
  const router = useRouter()
  const [signal, reload] = useReloader()
  const stats = useResource(getQueueStats, String(signal))

  const assign = (a: DoctorApplication) =>
    openForm<{ reviewer: string }>({
      title: `Assign ${a.id}`,
      fields: [{ name: 'reviewer', label: 'Reviewer', type: 'select', required: true, full: true, options: plainOpts(REVIEWERS) }],
      initial: { reviewer: a.reviewer },
      submitLabel: 'Assign',
      onSubmit: async ({ reviewer }) => {
        await act(() => assignReviewer(a.id, reviewer), `Assigned to ${reviewer}`)
        reload()
      },
    })

  const actions = (a: DoctorApplication): RowAction[] => [
    { label: 'Review documents', icon: ScanSearch, onSelect: () => router.push(`/doctors/verification/${a.id}`) },
    ...(can('verification.edit') ? [{ label: a.reviewer ? 'Reassign reviewer' : 'Assign reviewer', icon: UserPlus, onSelect: () => assign(a) }] : []),
  ]

  const s = stats.data
  return (
    <>
      <PageHeader
        title="Doctor verification queue"
        description="Applications awaiting credential review, oldest first. Each opens as a step-by-step review: documents, qualifications, council register, practice and fees, then the decision. Review target is 48 hours."
        actions={<Button onClick={() => void openNextApplication(router)}>Review next application<ArrowRight /></Button>}
      />
      <StatRow loading={!s} count={5}>
        {s ? (
          <>
            <StatTile label="In queue" value={count(s.inQueue)} icon={ClipboardList} />
            <StatTile label="Past SLA" value={count(s.breached)} icon={AlarmClock} alert={s.breached > 0} />
            <StatTile label="Unassigned" value={count(s.unassigned)} icon={Users} />
            <StatTile label="Docs requested" value={count(s.docsRequested)} icon={FileWarning} />
            <StatTile label="Ready for decision" value={count(s.ready)} icon={UserCheck} hint="See Approvals" />
          </>
        ) : null}
      </StatRow>
      <DataTable fetcher={listQueue} columns={columns} rowKey={(a) => a.id} filters={filters()} searchPlaceholder="Search name, ID, registration" initialSearch={initialSearch} onRowClick={(a) => router.push(`/doctors/verification/${a.id}`)} actions={actions} reloadSignal={signal} defaultSort={{ key: 'submittedAt', dir: 'asc' }} exportName="kdc-verification-queue" emptyTitle="The queue is clear" emptyBody="New applications will appear here." />

      <div className="mt-8">
        <h2 className="text-title-sm text-ink-900">Registering: not submitted yet</h2>
        <p className="mt-0.5 text-body-sm text-ink-500">Doctors who signed up in the app and are still completing their details, documents, clinic or fees. They join the queue above once they submit.</p>
      </div>
      <div className="mt-3">
        <DataTable fetcher={listRegistering} columns={registeringColumns} rowKey={(d) => d.id} searchPlaceholder="Search name, code, mobile" onRowClick={(d) => router.push(`/doctors/${d.id}`)} reloadSignal={signal} exportName="kdc-doctors-registering" emptyTitle="No one is registering right now" emptyBody="Doctors who sign up in the app appear here until they submit." />
      </div>
    </>
  )
}
