'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { PageHeader, Panel, PersonCell, StatRow, StatTile } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import { getHospitalAudit, type AuditRow } from '@/services/hospital.service'
import { Activity, CalendarClock, Clock4, UserX } from 'lucide-react'
import { lastDays, periodQuery, PeriodPicker } from './period'

/** 95 → "1 h 35 min". */
export const hours = (m: number) => (m < 60 ? `${m} min` : `${count(Math.floor(m / 60))} h${m % 60 ? ` ${m % 60} min` : ''}`)
const flag = (n: number) => <span className={n ? 'font-semibold text-critical-700' : ''}>{count(n)}</span>

const doctorColumns: SimpleColumn<AuditRow>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
  { key: 'scheduled', header: 'Scheduled', align: 'right', cell: (d) => hours(d.scheduledMinutes) },
  { key: 'consulted', header: 'In consultation', align: 'right', cell: (d) => hours(d.consultedMinutes) },
  { key: 'completed', header: 'Completed', align: 'right', cell: (d) => count(d.completed) },
  { key: 'average', header: 'Average visit', align: 'right', hideBelow: 'md', cell: (d) => (d.averageMinutes === null ? '—' : `${d.averageMinutes} min`) },
  { key: 'late', header: 'Joined late', align: 'right', cell: (d) => flag(d.late) },
  { key: 'missed', header: 'Didn’t come', align: 'right', cell: (d) => flag(d.missed) },
  { key: 'cancelled', header: 'Cancelled by doctor', align: 'right', hideBelow: 'lg', cell: (d) => flag(d.cancelledByDoctor) },
]

/** /hospital/audit: the hours each doctor was scheduled and consulted. */
export function HospitalAuditScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback(() => getHospitalAudit(period), [period])
  const res = useResource(fetcher, `${period.from}:${period.to}`)
  const rows = res.data?.rows
  const sum = (k: 'scheduledMinutes' | 'consultedMinutes' | 'late' | 'missed') => (rows ?? []).reduce((t, r) => t + r[k], 0)
  return (
    <>
      <PageHeader title="Working hours" description={`Scheduled hours against time in consultation, for ${res.data?.hospital ?? 'your hospital'}’s doctors.`} />
      <PeriodPicker value={period} onChange={setPeriod} />
      {res.error ? null : (
        <StatRow loading={!rows}>
          {rows ? (
            <>
              <StatTile label="Scheduled hours" value={hours(sum('scheduledMinutes'))} icon={CalendarClock} />
              <StatTile label="In consultation" value={hours(sum('consultedMinutes'))} icon={Activity} />
              <StatTile label="Joined late" value={count(sum('late'))} hint="More than 5 minutes after the start" icon={Clock4} alert={sum('late') > 0} />
              <StatTile label="Doctor didn’t come" value={count(sum('missed'))} hint="The patient was refunded" icon={UserX} alert={sum('missed') > 0} />
            </>
          ) : null}
        </StatRow>
      )}
      <Panel title="By doctor" description="Scheduled hours use each doctor’s current weekly schedule, less breaks and time off, up to now." flush>
        <SimpleTable rows={rows ?? null} columns={doctorColumns} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No approved doctors yet" emptyBody="Doctors appear here once KDC+ approves them." actions={(d) => <Button asChild variant="ghost" size="sm"><Link href={`/hospital/consultations?doctor=${d.code}&${periodQuery(period)}`}>Consultations</Link></Button>} caption="Working hours by doctor" />
      </Panel>
    </>
  )
}
