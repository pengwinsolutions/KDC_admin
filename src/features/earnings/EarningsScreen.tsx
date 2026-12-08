'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { Download, HandCoins, IndianRupee, Landmark, Receipt, Users, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, SectionTitle, StatRow, StatTile, StatusBadge, EmptyState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { downloadCsv } from '@/lib/csv'
import { count, date, humanize, rupee, rupeeCompact } from '@/lib/format'
import { plainOpts } from '@/lib/options'
import { SPECIALTIES } from '@/services/reference.service'
import { getEarningLines, getEarningsStats, listDoctorEarnings } from '@/services/earnings.service'
import type { DoctorEarning, EarningLine } from '@/types'

const PERIODS = [{ value: '30', label: 'Last 30 days' }, { value: '60', label: 'Last 60 days' }, { value: '90', label: 'Last 90 days' }]
/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [{ key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) }]

const columns: Column<DoctorEarning>[] = [
  { key: 'doctorName', header: 'Doctor', sortable: true, cell: (r) => <PersonCell name={r.doctorName} sub={r.specialty} />, csv: (r) => r.doctorName },
  { key: 'consults', header: 'Consults', sortable: true, align: 'right', hideBelow: 'md', cell: (r) => count(r.consults), csv: (r) => r.consults },
  { key: 'gross', header: 'Gross fees', sortable: true, align: 'right', cell: (r) => rupee(r.gross), csv: (r) => r.gross },
  { key: 'commission', header: 'Platform fee', sortable: true, align: 'right', hideBelow: 'lg', cell: (r) => `−${rupee(r.commission)}`, csv: (r) => r.commission },
  { key: 'tds', header: 'TDS 194J', sortable: true, align: 'right', hideBelow: 'lg', cell: (r) => (r.tds ? `−${rupee(r.tds)}` : <span className="text-ink-300">Below limit</span>), csv: (r) => r.tds },
  { key: 'net', header: 'Net earning', sortable: true, align: 'right', cell: (r) => <span className="font-medium">{rupee(r.net)}</span>, csv: (r) => r.net },
  { key: 'paid', header: 'Paid out', sortable: true, align: 'right', hideBelow: 'xl', cell: (r) => rupee(r.paid), csv: (r) => r.paid },
  { key: 'outstanding', header: 'Outstanding', sortable: true, align: 'right', hideBelow: 'md', cell: (r) => (r.outstanding ? rupee(r.outstanding) : <StatusBadge label="Settled" tone="success" />), csv: (r) => r.outstanding },
]

export function EarningsScreen() {
  const [days, setDays] = useState('30')
  const [selected, setSelected] = useState<DoctorEarning | null>(null)
  const fetchStats = useCallback(() => getEarningsStats(Number(days)), [days])
  const stats = useResource(fetchStats, days)
  const s = stats.data

  return (
    <>
      <PageHeader title="Doctor earnings" description="Earnings per doctor, after the platform fee and TDS under Section 194J." actions={<Button variant="secondary" asChild><Link href="/finance/payouts"><HandCoins />Payouts</Link></Button>} />
      <StatRow loading={!s} count={5}>
        {s ? (
          <>
            <StatTile label="Doctors earning" value={count(s.doctors)} icon={Users} />
            <StatTile label="Gross fees" value={rupeeCompact(s.gross)} icon={IndianRupee} />
            <StatTile label="Platform fees" value={rupeeCompact(s.commission)} icon={Receipt} />
            <StatTile label="TDS 194J" value={rupeeCompact(s.tds)} hint="Section 194J" icon={Landmark} />
            <StatTile label="Net outstanding" value={rupeeCompact(s.outstanding)} icon={Wallet} />
          </>
        ) : null}
      </StatRow>
      <DataTable fetcher={listDoctorEarnings} columns={columns} rowKey={(r) => r.id} filters={filters()} fixedFilters={{ days }} searchPlaceholder="Search doctor or specialty" onRowClick={setSelected} defaultSort={{ key: 'net', dir: 'desc' }} exportName={`kdc-doctor-earnings-${days}d`} emptyTitle="No earnings in this period" toolbar={<Select value={days} onValueChange={setDays} options={PERIODS} ariaLabel="Period" className="w-[150px]" />} />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? <EarningDrawer row={selected} days={Number(days)} /> : null}
      </Sheet>
    </>
  )
}

/** "Consultation", "No-show", "Late cancel", "Refund (clawback)" or "Refunded (not paid)". */
function lineKind(l: EarningLine): string {
  if (l.status === 'reversed') return 'Refunded (not paid)'
  return l.kind === 'reversal' ? 'Refund (clawback)' : l.kind === 'no_show' ? 'No-show' : l.kind === 'late_cancel' ? 'Late cancel' : 'Consultation'
}

function EarningDrawer({ row, days }: { row: DoctorEarning; days: number }) {
  const fetcher = useCallback(() => getEarningLines(row.doctorId, days), [row.doctorId, days])
  const { data } = useResource(fetcher, `${row.doctorId}:${days}`)

  function statement() {
    if (!data) return
    downloadCsv(`statement-${row.doctorId}-${days}d.csv`, ['Date', 'Booking', 'Patient', 'Mode', 'Type', 'Status', 'Fee', 'Platform fee', 'Earning'], data.map((l) => [date(l.at), l.id, l.patientName, l.mode, lineKind(l), l.status ?? '', l.fee, l.commission, l.status === 'reversed' ? 0 : l.earning]))
    toast.success('Statement downloaded')
  }

  return (
    <SheetContent title={row.doctorName} description={`${row.specialty} · last ${days} days`} footer={<Button onClick={statement} disabled={!data}><Download />Download statement</Button>}>
      <KV items={[['Consultations', count(row.consults)], ['Gross fees', rupee(row.gross)], [`Platform fee (${row.commissionPct}%)`, `−${rupee(row.commission)}`], ['TDS 194J', row.tds ? `−${rupee(row.tds)}` : 'Below threshold'], ['Net earning', rupee(row.net)], ['Paid out', rupee(row.paid)], ['Outstanding', rupee(row.outstanding)]]} />
      <SectionTitle>Consultations</SectionTitle>
      {!data ? <Skeleton className="h-40" /> : data.length ? (
        <ul className="divide-y divide-ink-50">
          {data.slice(0, 40).map((l) => (
            <li key={`${l.id}:${l.kind ?? 'consultation'}`} className="tnum flex items-center justify-between gap-3 py-2 text-body-sm">
              <span className="min-w-0">
                <span className="block truncate text-ink-800">{l.patientName} · {humanize(l.mode)}</span>
                <span className="block text-caption text-ink-400">{date(l.at)} · {lineKind(l)} · fee {rupee(l.fee)}</span>
              </span>
              {/* Refunded before any payout: shown, but not paid. */}
              <span className={l.status === 'reversed' ? 'text-ink-400 line-through' : l.earning < 0 ? 'text-critical-700' : undefined}>{l.earning < 0 ? `−${rupee(-l.earning)}` : rupee(l.earning)}</span>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No consultations" />}
    </SheetContent>
  )
}
