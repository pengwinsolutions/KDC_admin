'use client'
import { useCallback, useMemo, useState } from 'react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, rupee } from '@/lib/format'
import { getHospitalFees, listHospitalEarnings, type HospitalEarning } from '@/services/hospital.service'
import type { ListParams } from '@/types'
import { asOptions } from './findings'
import { lastDays, PeriodPicker } from './period'

const KIND = { consultation: 'Consultation', no_show: 'Patient didn’t come', late_cancel: 'Late cancellation', reversal: 'Taken back' }
const STATE = { processing: 'Processing', cleared: 'Ready to pay', paid: 'Paid out', reversed: 'Taken back' }
const TONE = { processing: 'neutral', cleared: 'pending', paid: 'success', reversed: 'danger' } as const
const columns: Column<HospitalEarning>[] = [
  { key: 'booking', header: 'Booking', cell: (e) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{e.booking}</span>, csv: (e) => e.booking },
  { key: 'doctor', header: 'Doctor', cell: (e) => e.doctor, csv: (e) => e.doctor },
  { key: 'scheduledAt', header: 'Visit', hideBelow: 'md', cell: (e) => <span className="whitespace-nowrap">{dateTime(e.scheduledAt)}</span>, csv: (e) => dateTime(e.scheduledAt) },
  { key: 'kind', header: 'For', hideBelow: 'lg', cell: (e) => KIND[e.kind], csv: (e) => KIND[e.kind] },
  { key: 'gross', header: 'Fee', align: 'right', cell: (e) => rupee(e.gross), csv: (e) => e.gross },
  { key: 'commission', header: 'KDC+ commission', align: 'right', hideBelow: 'lg', cell: (e) => `${rupee(e.commission)} (${e.commissionPct}%)`, csv: (e) => e.commission },
  { key: 'net', header: 'For the doctor', align: 'right', cell: (e) => <span className="font-semibold">{rupee(e.net)}</span>, csv: (e) => e.net },
  { key: 'status', header: 'Status', cell: (e) => <div><StatusBadge label={STATE[e.status]} tone={TONE[e.status]} />{e.paidAt ? <span className="block text-caption text-ink-400">{date(e.paidAt)}</span> : null}</div>, csv: (e) => STATE[e.status] },
]

/** /hospital/payments: what each visit earned and whether KDC+ has paid the doctor. */
export function HospitalPaymentsScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback((p: ListParams) => listHospitalEarnings(period, p), [period])
  const doctors = useResource(getHospitalFees).data?.rows
  const filters = useMemo<FilterDef[]>(() => [{ key: 'doctor', label: 'Doctors', options: (doctors ?? []).map((d) => ({ value: d.code, label: d.name })) }, { key: 'status', label: 'Payments', options: asOptions(STATE) }], [doctors])
  return (
    <>
      <PageHeader title="Payments" description="What each visit earned and whether KDC+ has paid it to the doctor. Dates are the visits’ dates." />
      <PeriodPicker value={period} onChange={setPeriod} />
      <DataTable key={`${period.from}:${period.to}`} fetcher={fetcher} columns={columns} rowKey={(e) => String(e.id)} filters={filters} searchPlaceholder="Search booking or doctor" exportName={`hospital-payments-${period.from}-to-${period.to}`} emptyTitle="No payments in these dates" emptyBody="A visit’s fee appears here shortly after it ends." />
    </>
  )
}
