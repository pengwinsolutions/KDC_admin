'use client'
import { PageHeader, Panel, PersonCell, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { useResource } from '@/hooks/useResource'
import { date } from '@/lib/format'
import { getHospitalLeave, type HospitalLeave } from '@/services/hospital.service'

const columns: SimpleColumn<HospitalLeave>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
  { key: 'from', header: 'From', cell: (d) => <span className="whitespace-nowrap">{date(d.fromDate)}</span> },
  { key: 'to', header: 'To', cell: (d) => <span className="whitespace-nowrap">{date(d.toDate)}</span> },
  { key: 'time', header: 'Time', cell: (d) => (d.allDay ? 'All day' : <span className="tnum whitespace-nowrap">{d.startTime}–{d.endTime}</span>) },
  { key: 'state', header: 'Status', cell: (d) => (d.now ? <StatusBadge label="Now" tone="pending" /> : <StatusBadge label="Coming" tone="neutral" />) },
]

/** /hospital/leave: current and coming time off. Doctors add it in their app. */
export function HospitalLeaveScreen() {
  const res = useResource(getHospitalLeave)
  return (
    <>
      <PageHeader title="Leave & time off" description="When your doctors can’t be booked, from today on. Doctors add their time off in the doctor app." />
      <Panel flush>
        <SimpleTable rows={res.data?.rows ?? null} columns={columns} rowKey={(d) => String(d.id)} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No time off planned" emptyBody="Every doctor keeps their usual hours." caption="Doctors’ time off" />
      </Panel>
    </>
  )
}
