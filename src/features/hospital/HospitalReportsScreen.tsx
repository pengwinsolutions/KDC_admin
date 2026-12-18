'use client'
import { useCallback, useState } from 'react'
import { Ban, CheckCircle2, IndianRupee, UserRoundX } from 'lucide-react'
import { RankedBars } from '@/components/charts/kit'
import { PageHeader, Panel, StatRow, StatTile } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { useResource } from '@/hooks/useResource'
import { count, date, percent, rupee } from '@/lib/format'
import { getHospitalBusiness, type HospitalBusiness } from '@/services/hospital.service'
import { lastDays, PeriodPicker } from './period'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
type Day = HospitalBusiness['days'][number]
interface Specialty { name: string; appointments: number; completed: number; lost: number; gross: number }

const dayColumns: SimpleColumn<Day>[] = [
  { key: 'date', header: 'Day', cell: (d) => <span className="whitespace-nowrap">{date(d.date)}</span> },
  { key: 'appointments', header: 'Appointments', align: 'right', cell: (d) => count(d.appointments) },
  { key: 'completed', header: 'Completed', align: 'right', cell: (d) => count(d.completed) },
  { key: 'cancelled', header: 'Cancelled', align: 'right', cell: (d) => count(d.cancelled) },
  { key: 'noShows', header: 'No-shows', align: 'right', cell: (d) => count(d.noShows) },
]
const specialtyColumns: SimpleColumn<Specialty>[] = [
  { key: 'name', header: 'Specialty', cell: (s) => <span className="font-medium text-ink-800">{s.name}</span> },
  { key: 'appointments', header: 'Appointments', align: 'right', cell: (s) => count(s.appointments) },
  { key: 'completed', header: 'Completed', align: 'right', cell: (s) => count(s.completed) },
  { key: 'lost', header: 'Cancelled or no-show', align: 'right', cell: (s) => count(s.lost) },
  { key: 'gross', header: 'Fees earned', align: 'right', cell: (s) => rupee(s.gross) },
]

function bySpecialty(doctors: HospitalBusiness['doctors']): Specialty[] {
  const all = new Map<string, Specialty>()
  for (const d of doctors) {
    const name = d.specialty ?? 'No specialty'
    const s = all.get(name) ?? { name, appointments: 0, completed: 0, lost: 0, gross: 0 }
    all.set(name, { name, appointments: s.appointments + d.appointments, completed: s.completed + d.completed, lost: s.lost + d.cancelled + d.noShows, gross: s.gross + d.gross })
  }
  return [...all.values()].sort((a, b) => b.appointments - a.appointments)
}

/** /hospital/reports: how busy the hospital is, by day and specialty, and how many visits are lost. */
export function HospitalReportsScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback(() => getHospitalBusiness(period), [period])
  const res = useResource(fetcher, `${period.from}:${period.to}`)
  const b = res.data
  const t = b?.totals
  // Visits still to come haven't ended in any way yet.
  const over = t ? t.completed + t.cancelled + t.noShows : 0
  const share = (n: number) => (over ? percent((n / over) * 100) : '—')
  const week = WEEKDAYS.map((name, i) => ({ name, value: (b?.days ?? []).filter((d) => (new Date(d.date).getUTCDay() + 6) % 7 === i).reduce((n, d) => n + d.appointments, 0) }))
  return (
    <>
      <PageHeader title="Reports" description="How busy your hospital is, by day and specialty, and how many visits are lost." />
      <PeriodPicker value={period} onChange={setPeriod} />
      {res.error ? null : (
        <StatRow loading={!t}>
          {t ? (
            <>
              <StatTile label="Completed" value={share(t.completed)} hint={`${count(t.completed)} of ${count(over)} finished visits`} icon={CheckCircle2} />
              <StatTile label="Cancelled" value={share(t.cancelled)} hint={`${count(t.cancelled)} visits`} icon={Ban} />
              <StatTile label="No-shows" value={share(t.noShows)} hint={`${count(t.noShows)} visits`} icon={UserRoundX} />
              <StatTile label="Fees earned" value={rupee(t.gross)} hint={`${rupee(t.net)} after KDC+ commission`} icon={IndianRupee} />
            </>
          ) : null}
        </StatRow>
      )}
      <div className="space-y-4">
        {t?.appointments ? <Panel title="Busiest days of the week" description="Appointments in these dates."><RankedBars data={week} /></Panel> : null}
        <Panel title="By specialty" flush>
          <SimpleTable rows={b ? bySpecialty(b.doctors) : null} columns={specialtyColumns} rowKey={(s) => s.name} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No appointments in these dates" caption="Appointments by specialty" />
        </Panel>
        {b?.days.length ? <Panel title="By day" description="Days with appointments, newest first." flush><SimpleTable rows={b.days} columns={dayColumns} rowKey={(d) => d.date} caption="Appointments by day" /></Panel> : null}
      </div>
    </>
  )
}
