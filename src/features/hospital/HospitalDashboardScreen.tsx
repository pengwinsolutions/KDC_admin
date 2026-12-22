'use client'
import Link from 'next/link'
import { Activity, ArrowRight, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, Clock4, FileWarning, Hospital, MessagesSquare, Stethoscope, UserPlus, UserRoundSearch, Users, UserX, Wallet } from 'lucide-react'
import { PageHeader, Panel, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { hospitalTeam } from '@/components/layout/nav'
import { Button } from '@/components/ui/button'
import { nextStep } from '@/features/doctors/HospitalDoctorsScreen'
import { MODE_LABEL } from '@/features/doctors/shared'
import { today } from '@/features/labs/shared'
import { useResource } from '@/hooks/useResource'
import { count, rupee, time } from '@/lib/format'
import { listAppointments } from '@/services/appointments.service'
import { getFindingCounts, getHospitalAudit, getHospitalBusiness, getHospitalWeek, getNeedsDoctor, type AuditRow } from '@/services/hospital.service'
import { listHospitalDoctors, type HospitalDoctor } from '@/services/verification.service'
import { can } from '@/store/session.store'
import type { Appointment } from '@/types'
import { hours } from './HospitalAuditScreen'
import { lastDays, periodQuery } from './period'

const loadBusiness = () =>
  Promise.all([
    getHospitalBusiness(lastDays(1)),
    getHospitalBusiness(lastDays(30)),
    getNeedsDoctor(),
    getFindingCounts('business', true),
    listAppointments({ page: 1, pageSize: 6, filters: { window: 'today' }, sort: { key: 'scheduledAt', dir: 'asc' } }, true),
  ])
const loadDoctors = () => Promise.all([getHospitalWeek(today()), listHospitalDoctors({ page: 1, pageSize: 5, filters: { stage: 'applications' } }), getFindingCounts('audit', false), getFindingCounts('business', false), getHospitalAudit(lastDays(7))])
const loadAudit = () => Promise.all([getHospitalAudit(lastDays(7)), getFindingCounts('audit', true)])

const visits: SimpleColumn<Appointment>[] = [
  { key: 'time', header: 'Time', cell: (a) => <span className="tnum whitespace-nowrap font-medium">{time(a.scheduledAt)}</span> },
  { key: 'patient', header: 'Patient', cell: (a) => a.patientName },
  { key: 'doctor', header: 'Doctor', cell: (a) => a.doctorName },
  { key: 'mode', header: 'Mode', hideBelow: 'md', cell: (a) => MODE_LABEL[a.mode] },
  { key: 'status', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
]
const applications: SimpleColumn<HospitalDoctor>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
  { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.verificationStatus} /> },
  { key: 'next', header: 'What’s next', hideBelow: 'md', cell: nextStep },
]

const problems = (d: AuditRow) => d.late + d.missed + d.cancelledByDoctor + d.short + d.unclosed + d.withoutRecords
const toCheck: SimpleColumn<AuditRow>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
  { key: 'problems', header: 'Problems', align: 'right', cell: (d) => count(problems(d)) },
  { key: 'late', header: 'Late', align: 'right', hideBelow: 'md', cell: (d) => count(d.late) },
  { key: 'missed', header: 'Didn’t come', align: 'right', cell: (d) => count(d.missed) },
  { key: 'cancelled', header: 'Cancelled', align: 'right', hideBelow: 'md', cell: (d) => count(d.cancelledByDoctor) },
  { key: 'records', header: 'No records', align: 'right', cell: (d) => count(d.withoutRecords) },
  { key: 'findings', header: 'Open findings', align: 'right', hideBelow: 'md', cell: (d) => count(d.openFindings) },
]

/** What each team is for; the hospital's main login, or a mix of teams, gets the general one. */
const PURPOSE: Record<string, [title: string, description: string]> = {
  'Business team': ['Business dashboard', 'Run the day: appointments, visits that need a doctor, earnings and payments.'],
  'Doctors team': ['Doctors dashboard', 'Look after the doctors: applications, schedules, and answers to Business and Audit.'],
  'Audit team': ['Audit dashboard', 'Check the doctors’ work: punctuality, missed visits, missing records and findings. No patient names are shown.'],
}

const More = ({ href, children }: { href: string; children: React.ReactNode }) => <Button asChild variant="ghost" size="sm"><Link href={href}>{children}<ArrowRight /></Link></Button>
const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="mb-3 font-display text-[18px] font-bold text-ink-900">{children}</h2>

/** /hospital/dashboard: today at a glance. Each part is only for the employees who may open its pages. */
export function HospitalDashboardScreen() {
  const [title, description] = PURPOSE[hospitalTeam()] ?? ['Dashboard', 'Your hospital today, and what needs attention.']
  return (
    <>
      <PageHeader title={title} description={description} actions={<>{can('hospital_team.edit') ? <Button asChild variant="secondary"><Link href="/hospital/roles"><Users />Create team login</Link></Button> : null}{can('hospital.edit') ? <Button asChild><Link href="/hospital/new"><UserPlus />Add doctor</Link></Button> : null}</>} />
      <div className="space-y-6">
        {can('hospital_business.edit') ? <Business /> : null}
        {can('hospital.edit') ? <Doctors /> : null}
        {can('hospital_audit.view') ? <Audit /> : null}
      </div>
    </>
  )
}

function Business() {
  const res = useResource(loadBusiness)
  const [day, month, needs, requests, list] = res.data ?? []
  return (
    <section>
      <Heading>Appointments and earnings</Heading>
      {res.error ? null : (
        <StatRow loading={!day || !month} count={3}>
          {day && month && needs && requests ? (
            <>
              <StatTile label="Appointments today" value={count(day.totals.appointments)} icon={CalendarDays} />
              <StatTile label="Still to finish today" value={count(day.totals.upcoming)} icon={Clock4} />
              <StatTile label="Completed today" value={count(day.totals.completed)} icon={CheckCircle2} />
              <StatTile label="Fees earned, last 30 days" value={rupee(month.totals.gross)} hint={`${rupee(month.totals.net)} after KDC+ commission`} icon={Wallet} />
              <StatTile label="Visits that need a doctor" value={count(needs.length)} hint={<Link href="/hospital/needs-doctor" className="text-brand-700 hover:underline">See them</Link>} icon={UserRoundSearch} alert={needs.length > 0} />
              <StatTile label="Requests answered, to check" value={count(requests.answered)} hint={<Link href="/hospital/requests?status=answered" className="text-brand-700 hover:underline">{`${count(requests.open)} waiting for an answer`}</Link>} icon={MessagesSquare} />
            </>
          ) : null}
        </StatRow>
      )}
      <Panel title="Today’s appointments" actions={<More href="/hospital/appointments">All appointments</More>} flush>
        <SimpleTable rows={list?.rows ?? null} columns={visits} rowKey={(a) => a.id} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No appointments today" caption="Today’s appointments" />
      </Panel>
    </section>
  )
}

function Doctors() {
  const res = useResource(loadDoctors)
  const [week, open, findings, requests, audit] = res.data ?? []
  return (
    <section>
      <Heading>Doctors</Heading>
      {res.error ? null : (
        <StatRow loading={!week || !open} count={3}>
          {week && open && findings && requests && audit ? (
            <>
              <StatTile label="Approved doctors" value={count(week.rows.length)} icon={Hospital} />
              <StatTile label="On duty now" value={count(week.rows.filter((d) => d.onDuty).length)} icon={Stethoscope} />
              <StatTile label="Open applications" value={count(open.total)} hint="Not approved by KDC+ yet" icon={ClipboardCheck} />
              <StatTile label="Business requests to answer" value={count(requests.open)} hint={<Link href="/hospital/requests?status=open" className="text-brand-700 hover:underline">{requests.overdue ? `${count(requests.overdue)} overdue` : 'See them'}</Link>} icon={MessagesSquare} alert={requests.overdue > 0} />
              <StatTile label="Late or missed, last 7 days" value={count(audit.rows.reduce((n, r) => n + r.late + r.missed, 0))} hint={<Link href="/hospital/scorecards" className="text-brand-700 hover:underline">Doctor scorecards</Link>} icon={Clock4} />
              <StatTile label="Audit findings to answer" value={count(findings.open)} hint={<Link href="/hospital/findings?status=open" className="text-brand-700 hover:underline">{findings.overdue ? `${count(findings.overdue)} overdue` : 'See them'}</Link>} icon={ClipboardList} alert={findings.overdue > 0} />
            </>
          ) : null}
        </StatRow>
      )}
      <Panel title="Open applications" actions={<More href="/hospital/applications">All applications</More>} flush>
        <SimpleTable rows={open?.rows ?? null} columns={applications} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No open applications" caption="Open applications" />
      </Panel>
    </section>
  )
}

function Audit() {
  const res = useResource(loadAudit)
  const [audit, findings] = res.data ?? []
  const rows = audit?.rows
  const sum = (k: 'consultedMinutes' | 'late' | 'missed' | 'withoutRecords') => (rows ?? []).reduce((t, r) => t + r[k], 0)
  return (
    <section>
      <Heading>Audit, last 7 days</Heading>
      {res.error ? <Panel><SimpleTable rows={null} columns={[]} rowKey={() => ''} error={res.error} onRetry={res.reload} /></Panel> : (
        <StatRow loading={!rows || !findings} count={3}>
          {rows && findings ? (
            <>
              <StatTile label="Findings to check" value={count(findings.answered)} hint={<Link href="/hospital/findings?status=answered" className="text-brand-700 hover:underline">Answered by the doctors team</Link>} icon={CheckCircle2} />
              <StatTile label="Findings waiting" value={count(findings.open)} hint={<Link href="/hospital/findings?status=open" className="text-brand-700 hover:underline">{findings.overdue ? `${count(findings.overdue)} overdue` : 'See them'}</Link>} icon={ClipboardList} alert={findings.overdue > 0} />
              <StatTile label="Completed without records" value={count(sum('withoutRecords'))} hint={<Link href={`/hospital/no-records?${periodQuery(lastDays(7))}`} className="text-brand-700 hover:underline">See them</Link>} icon={FileWarning} alert={sum('withoutRecords') > 0} />
              <StatTile label="Time in consultation" value={hours(sum('consultedMinutes'))} hint={<Link href="/hospital/audit" className="text-brand-700 hover:underline">Working hours</Link>} icon={Activity} />
              <StatTile label="Doctor joined late" value={count(sum('late'))} hint={<Link href={`/hospital/late?${periodQuery(lastDays(7))}`} className="text-brand-700 hover:underline">See them</Link>} icon={Clock4} alert={sum('late') > 0} />
              <StatTile label="Doctor didn’t come" value={count(sum('missed'))} hint={<Link href={`/hospital/missed?${periodQuery(lastDays(7))}`} className="text-brand-700 hover:underline">See them</Link>} icon={UserX} alert={sum('missed') > 0} />
            </>
          ) : null}
        </StatRow>
      )}
      {res.error ? null : (
        <Panel title="Doctors to check" description="Most problems first, counting very short and left-open visits too." actions={<More href="/hospital/scorecards">All scorecards</More>} flush>
          <SimpleTable rows={rows?.filter(problems).sort((a, b) => problems(b) - problems(a)).slice(0, 6) ?? null} columns={toCheck} rowKey={(d) => d.code} loading={res.loading} emptyTitle="Nothing to check in the last 7 days" caption="Doctors to check" />
        </Panel>
      )}
    </section>
  )
}
