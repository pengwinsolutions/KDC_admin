'use client'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { dateTime } from '@/lib/format'
import { listHospitalActivity, type HospitalActivity } from '@/services/hospital.service'

/** The server's HOSPITAL_ACTIONS. */
const ACTIONS: Record<string, string> = {
  'auth.login': 'Signed in',
  'appointment.doctor_changed': 'Changed the doctor of a visit',
  'doctor.invited': 'Added a doctor',
  'admin_user.created': 'Created an employee’s login',
  'admin_user.invited': 'Invited an employee',
  'admin_user.invite_resent': 'Sent an invitation again',
  'admin_user.updated': 'Changed an employee',
  'user.blocked': 'Disabled an employee',
  'user.activated': 'Enabled an employee',
  'role.created': 'Created a role',
  'role.updated': 'Changed a role',
  'role.deleted': 'Deleted a role',
  'hospital_finding.raised': 'Raised a finding',
  'hospital_finding.answered': 'Answered a finding',
  'hospital_finding.reopened': 'Sent a finding back',
  'hospital_finding.closed': 'Closed a finding',
  'hospital_request.raised': 'Sent a request to the Doctors team',
  'hospital_request.answered': 'Answered a request',
  'hospital_request.reopened': 'Sent a request back',
  'hospital_request.closed': 'Closed a request',
}
const what = (a: HospitalActivity) => ACTIONS[a.action] ?? a.action

const columns: Column<HospitalActivity>[] = [
  { key: 'at', header: 'When', cell: (a) => <span className="whitespace-nowrap">{dateTime(a.at)}</span>, csv: (a) => dateTime(a.at) },
  { key: 'employee', header: 'Employee', cell: (a) => <span className="font-medium text-ink-800">{a.employee ?? '—'}</span>, csv: (a) => a.employee ?? '' },
  { key: 'action', header: 'What they did', cell: what, csv: what },
  { key: 'target', header: 'Booking, person, finding or request', cell: (a) => a.target ?? '—', csv: (a) => a.target ?? '' },
]
const filters: FilterDef[] = [{ key: 'action', label: 'Actions', options: Object.entries(ACTIONS).map(([value, label]) => ({ value, label })) }]

/** /hospital/activity: what the hospital's own logins did in this panel. */
export function HospitalActivityScreen() {
  return (
    <>
      <PageHeader title="Employee activity" description="What your hospital’s employees did in this panel, newest first. It can’t be edited." />
      <DataTable fetcher={listHospitalActivity} columns={columns} rowKey={(a) => String(a.id)} filters={filters} searchPlaceholder="Search employee" exportName="hospital-activity" emptyTitle="No activity" />
    </>
  )
}
