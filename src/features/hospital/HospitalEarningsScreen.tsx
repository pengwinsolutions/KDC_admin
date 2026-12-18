'use client'
import { useCallback, useState } from 'react'
import { Ban, CalendarDays, CheckCircle2, Wallet } from 'lucide-react'
import { PageHeader, Panel, PersonCell, StatRow, StatTile } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { MODE_LABEL } from '@/features/doctors/shared'
import { useResource } from '@/hooks/useResource'
import { count, rupee } from '@/lib/format'
import { getHospitalBusiness, type BusinessFigures, type HospitalBusiness } from '@/services/hospital.service'
import { lastDays, PeriodPicker } from './period'

const figures: SimpleColumn<BusinessFigures>[] = [
  { key: 'appointments', header: 'Appointments', align: 'right', cell: (r) => count(r.appointments) },
  { key: 'completed', header: 'Completed', align: 'right', cell: (r) => count(r.completed) },
  { key: 'cancelled', header: 'Cancelled', align: 'right', hideBelow: 'md', cell: (r) => count(r.cancelled) },
  { key: 'noShows', header: 'No-shows', align: 'right', hideBelow: 'md', cell: (r) => count(r.noShows) },
  { key: 'gross', header: 'Fees earned', align: 'right', cell: (r) => rupee(r.gross) },
  { key: 'commission', header: 'KDC+ commission', align: 'right', hideBelow: 'lg', cell: (r) => rupee(r.commission) },
  { key: 'net', header: 'After commission', align: 'right', cell: (r) => rupee(r.net) },
]
const byDoctor: SimpleColumn<HospitalBusiness['doctors'][number]>[] = [{ key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> }, ...figures]
const byMode: SimpleColumn<HospitalBusiness['modes'][number]>[] = [{ key: 'mode', header: 'Consultation type', cell: (m) => MODE_LABEL[m.mode] }, ...figures]

/** /hospital/earnings: what the hospital's appointments earn, by doctor and by consultation type. */
export function HospitalEarningsScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback(() => getHospitalBusiness(period), [period])
  const res = useResource(fetcher, `${period.from}:${period.to}`)
  const t = res.data?.totals
  return (
    <>
      <PageHeader title="Earnings" description={`What the appointments of ${res.data?.hospital ?? 'your hospital'}’s doctors earned.`} />
      <PeriodPicker value={period} onChange={setPeriod} />
      {res.error ? null : (
        <StatRow loading={!t}>
          {t ? (
            <>
              <StatTile label="Appointments" value={count(t.appointments)} hint={`${count(t.upcoming)} still to finish`} icon={CalendarDays} />
              <StatTile label="Completed" value={count(t.completed)} icon={CheckCircle2} />
              <StatTile label="Cancelled or no-show" value={count(t.cancelled + t.noShows)} icon={Ban} />
              <StatTile label="Fees earned" value={rupee(t.gross)} hint={`${rupee(t.net)} after KDC+ commission`} icon={Wallet} />
            </>
          ) : null}
        </StatRow>
      )}
      <div className="space-y-4">
        <Panel title="By doctor" description="For appointments in these dates. A completed visit’s fee appears here shortly after it ends." flush>
          <SimpleTable rows={res.data?.doctors ?? null} columns={byDoctor} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No appointments in these dates" caption="Earnings by doctor" />
        </Panel>
        {res.data?.modes.length ? <Panel title="By consultation type" flush><SimpleTable rows={res.data.modes} columns={byMode} rowKey={(m) => m.mode} caption="Earnings by consultation type" /></Panel> : null}
      </div>
    </>
  )
}
