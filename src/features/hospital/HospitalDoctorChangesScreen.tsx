'use client'
import { useCallback, useState } from 'react'
import { PageHeader, Panel } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { useResource } from '@/hooks/useResource'
import { dateTime } from '@/lib/format'
import { getDoctorChanges, type DoctorChange } from '@/services/hospital.service'
import { lastDays, PeriodPicker } from './period'

const columns: SimpleColumn<DoctorChange>[] = [
  { key: 'at', header: 'Changed', cell: (c) => <span className="whitespace-nowrap">{dateTime(c.at)}</span> },
  { key: 'booking', header: 'Booking', cell: (c) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{c.booking}</span> },
  { key: 'scheduled', header: 'Scheduled', hideBelow: 'lg', cell: (c) => <span className="whitespace-nowrap">{dateTime(c.scheduledAt)}</span> },
  { key: 'from', header: 'From', cell: (c) => c.from },
  { key: 'to', header: 'To', cell: (c) => c.to },
  { key: 'by', header: 'Changed by', hideBelow: 'md', cell: (c) => c.by ?? '—' },
]

/** /hospital/doctor-changes: visits given to another doctor. */
export function HospitalDoctorChangesScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback(() => getDoctorChanges(period), [period])
  const res = useResource(fetcher, `${period.from}:${period.to}`)
  return (
    <>
      <PageHeader title="Doctor changes" description="Visits moved from one doctor to another, and who moved them." />
      <PeriodPicker value={period} onChange={setPeriod} />
      <Panel flush>
        <SimpleTable rows={res.data?.rows ?? null} columns={columns} rowKey={(c) => String(c.id)} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No visits were moved in these dates" caption="Visits given to another doctor" />
      </Panel>
    </>
  )
}
