'use client'
import { useCallback, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { PageHeader, Panel, PersonCell, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { addDays, today } from '@/features/labs/shared'
import { useResource } from '@/hooks/useResource'
import { date, dayMonth } from '@/lib/format'
import { getHospitalWeek, type HospitalWeek } from '@/services/hospital.service'

type Row = HospitalWeek['rows'][number]
const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' })

export function DutyBadge({ doctor: d }: { doctor: Pick<Row, 'status' | 'onDuty'> }) {
  if (d.status !== 'active') return <StatusBadge status={d.status} />
  return d.onDuty ? <StatusBadge label="On duty" tone="success" /> : <StatusBadge label="Off duty" tone="neutral" />
}

function Day({ day }: { day: Row['days'][number] }) {
  if (day.timeOff === 'day') return <span className="text-critical-700">On leave</span>
  if (!day.sessions.length) return <span className="text-ink-300">Off</span>
  return (
    <span className="tnum block whitespace-nowrap">
      {day.sessions.map((s) => <span key={s.from} className="block">{s.from}–{s.to}</span>)}
      {day.timeOff.map((s) => <span key={s.from} className="block text-caption text-critical-700">Away {s.from}–{s.to}</span>)}
    </span>
  )
}

/** /hospital/schedules: the week's hours and time off of every approved doctor. Doctors set them in their app. */
export function HospitalSchedulesScreen() {
  const [from, setFrom] = useState(today)
  const fetcher = useCallback(() => getHospitalWeek(from), [from])
  const res = useResource(fetcher, from)
  const columns: SimpleColumn<Row>[] = [
    { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
    { key: 'duty', header: 'Now', cell: (d) => <DutyBadge doctor={d} /> },
    ...Array.from({ length: 7 }, (_, i): SimpleColumn<Row> => {
      const day = addDays(from, i)
      return { key: day, header: `${day === today() ? 'Today' : weekday.format(new Date(day))} ${dayMonth(day)}`, className: 'align-top', cell: (d) => <Day day={d.days[i]} /> }
    }),
    { key: 'break', header: 'Daily break', cell: (d) => (d.break ? <span className="tnum whitespace-nowrap">{d.break.from}–{d.break.to}</span> : '—') },
  ]
  return (
    <>
      <PageHeader
        title="Schedules"
        description={`${date(from)} to ${date(addDays(from, 6))}. Doctors set their own hours and time off in the doctor app.`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setFrom(addDays(from, -7))} disabled={from <= today()}><ChevronLeft />Previous</Button>
            <Button variant="secondary" onClick={() => setFrom(today())} disabled={from === today()}>This week</Button>
            <Button variant="secondary" onClick={() => setFrom(addDays(from, 7))}>Next<ChevronRight /></Button>
          </>
        }
      />
      <Panel flush>
        {/* The columns and the rows must be of the same week. */}
        <SimpleTable rows={res.data?.from === from ? res.data.rows : null} columns={columns} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No approved doctors yet" emptyBody="Doctors appear here once KDC+ approves them." caption="Doctors’ hours this week" />
      </Panel>
    </>
  )
}
