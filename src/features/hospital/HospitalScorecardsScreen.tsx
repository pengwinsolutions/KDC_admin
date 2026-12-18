'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { PageHeader, Panel, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import { getHospitalAudit, type AuditRow } from '@/services/hospital.service'
import { ClipboardList, ClipboardPlus, Clock4, FileWarning, UserX } from 'lucide-react'
import { can } from '@/store/session.store'
import { openRaiseFinding } from './findings'
import { lastDays, periodQuery, PeriodPicker } from './period'

/** /hospital/scorecards: one line per doctor with everything the audit checks. */
export function HospitalScorecardsScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback(() => getHospitalAudit(period), [period])
  const res = useResource(fetcher, `${period.from}:${period.to}`)
  const rows = res.data?.rows
  const sum = (k: 'late' | 'missed' | 'withoutRecords' | 'openFindings') => (rows ?? []).reduce((t, r) => t + r[k], 0)
  const problem = (d: AuditRow, n: number, issue: string) => (n ? <Link href={`/hospital/consultations?doctor=${d.code}&issue=${issue}&${periodQuery(period)}`} className="font-semibold text-critical-700 hover:underline">{count(n)}</Link> : '0')
  const columns: SimpleColumn<AuditRow>[] = [
    { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
    { key: 'onTime', header: 'On time', cell: (d) => (d.onTimePct === null ? '—' : <StatusBadge label={`${d.onTimePct}%`} tone={d.onTimePct >= 90 ? 'success' : d.onTimePct >= 70 ? 'pending' : 'danger'} />) },
    { key: 'completed', header: 'Completed', align: 'right', cell: (d) => count(d.completed) },
    { key: 'late', header: 'Late', align: 'right', cell: (d) => problem(d, d.late, 'late') },
    { key: 'missed', header: 'Didn’t come', align: 'right', cell: (d) => problem(d, d.missed, 'missed') },
    { key: 'cancelled', header: 'Cancelled', align: 'right', hideBelow: 'lg', cell: (d) => problem(d, d.cancelledByDoctor, 'cancelled') },
    { key: 'short', header: 'Very short', align: 'right', hideBelow: 'lg', cell: (d) => problem(d, d.short, 'short') },
    { key: 'unclosed', header: 'Left open', align: 'right', hideBelow: 'lg', cell: (d) => problem(d, d.unclosed, 'unclosed') },
    { key: 'records', header: 'No records', align: 'right', cell: (d) => problem(d, d.withoutRecords, 'records') },
    { key: 'prescriptions', header: 'Rx sent', align: 'right', hideBelow: 'lg', cell: (d) => count(d.prescriptions) },
    { key: 'rating', header: 'Reviews', align: 'right', hideBelow: 'md', cell: (d) => (d.rating ? `${d.rating.average} (${count(d.rating.count)})` : '—') },
    { key: 'findings', header: 'Findings', align: 'right', hideBelow: 'md', cell: (d) => count(d.openFindings) },
  ]
  return (
    <>
      <PageHeader title="Doctor scorecards" description="How each doctor did in these dates. Select a red number to see the consultations behind it." />
      <PeriodPicker value={period} onChange={setPeriod} />
      {res.error ? null : (
        <StatRow loading={!rows}>
          {rows ? (
            <>
              <StatTile label="Joined late" value={count(sum('late'))} icon={Clock4} alert={sum('late') > 0} />
              <StatTile label="Doctor didn’t come" value={count(sum('missed'))} icon={UserX} alert={sum('missed') > 0} />
              <StatTile label="Completed without records" value={count(sum('withoutRecords'))} hint="No notes and no prescription" icon={FileWarning} alert={sum('withoutRecords') > 0} />
              <StatTile label="Findings not closed" value={count(sum('openFindings'))} hint={<Link href="/hospital/findings?status=unsettled" className="text-brand-700 hover:underline">See them</Link>} icon={ClipboardList} />
            </>
          ) : null}
        </StatRow>
      )}
      <Panel title="By doctor" description="On time: of the visits the doctor was expected at, those they came to within 5 minutes." flush>
        <SimpleTable rows={rows ?? null} columns={columns} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No approved doctors yet" emptyBody="Doctors appear here once KDC+ approves them." actions={can('hospital_audit.view') ? (d) => <Button variant="ghost" size="sm" title="Raise a finding" aria-label={`Raise a finding about ${d.name}`} onClick={() => void openRaiseFinding(res.reload, { doctor: d.code, name: d.name })}><ClipboardPlus /></Button> : undefined} caption="Scorecards by doctor" />
      </Panel>
    </>
  )
}
