'use client'
import { PageHeader, Panel, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count, date } from '@/lib/format'
import { getRegistrations, type DoctorRegistration } from '@/services/hospital.service'
import { BadgeCheck, FileWarning, Hourglass } from 'lucide-react'
import { can } from '@/store/session.store'
import { openRaiseFinding } from './findings'

const STATE = { verified: 'checked', review: 'being checked', missing: 'missing', rejected: 'rejected' }
const incomplete = (d: DoctorRegistration) => d.documents.some((x) => x.required && (x.state === 'missing' || x.state === 'rejected'))
const columns: SimpleColumn<DoctorRegistration>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
  { key: 'regNo', header: 'Registration number', cell: (d) => <span className="tnum">{d.regNo ?? '—'}</span> },
  { key: 'verification', header: 'KDC+ verification', cell: (d) => <StatusBadge status={d.verificationStatus} /> },
  { key: 'verifiedAt', header: 'Approved', hideBelow: 'lg', cell: (d) => <span className="whitespace-nowrap">{date(d.verifiedAt)}</span> },
  { key: 'documents', header: 'Documents', hideBelow: 'md', cell: (d) => <ul className="text-caption">{d.documents.map((x) => <li key={x.type} className={x.required && (x.state === 'missing' || x.state === 'rejected') ? 'font-medium text-critical-700' : 'text-ink-600'}>{x.label}: {STATE[x.state]}</li>)}</ul> },
  { key: 'status', header: 'Account', hideBelow: 'lg', cell: (d) => <StatusBadge status={d.status} /> },
]

/** /hospital/registrations: who is registered, verified and has their papers in order. */
export function HospitalRegistrationsScreen() {
  const res = useResource(getRegistrations)
  const rows = res.data?.rows
  const papers = (rows ?? []).filter(incomplete).length
  return (
    <>
      <PageHeader title="Registrations & documents" description="Each doctor’s registration, KDC+ verification and the state of their documents. The documents themselves stay with KDC+." />
      {res.error ? null : (
        <StatRow loading={!rows} count={3}>
          {rows ? (
            <>
              <StatTile label="Approved by KDC+" value={count(rows.filter((d) => d.verificationStatus === 'approved').length)} icon={BadgeCheck} />
              <StatTile label="Not approved yet" value={count(rows.filter((d) => d.verificationStatus !== 'approved').length)} icon={Hourglass} />
              <StatTile label="Documents missing or rejected" value={count(papers)} icon={FileWarning} alert={papers > 0} />
            </>
          ) : null}
        </StatRow>
      )}
      <Panel flush>
        <SimpleTable rows={rows ?? null} columns={columns} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No doctors yet" emptyBody="Doctors appear here once your Doctors team adds them." actions={can('hospital_audit.view') ? (d) => <Button variant="ghost" size="sm" onClick={() => void openRaiseFinding(() => undefined, { doctor: d.code, name: d.name, category: 'registration' })}>Raise finding</Button> : undefined} caption="Doctors’ registrations" />
      </Panel>
    </>
  )
}
