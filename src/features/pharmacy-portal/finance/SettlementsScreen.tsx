'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Banknote, Download, Eye, Landmark, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { downloadStatement, listSettlements, SETTLEMENT_LABEL, SETTLEMENT_TONE, type Settlement } from '@/services/portal/finance'
import { paise } from '@/services/portal/returns'
import type { ListParams } from '@/types'
import { Kpi, KpiStrip } from '../../kdc-store/ui'
import { NoAccess, useCan } from '../wave5-ui'

export const period = (s: Pick<Settlement, 'periodStart' | 'periodEnd'>) => `${date(`${s.periodStart}T12:00:00+05:30`)} – ${date(`${s.periodEnd}T12:00:00+05:30`)}`

/** Net payable with its direction: to you (green), you owe KDC+ (amber), nothing. */
export function NetCell({ s, large }: { s: Pick<Settlement, 'direction' | 'netPayablePaise'>; large?: boolean }) {
  const Icon = s.direction === 'to_pharmacy' ? ArrowDownLeft : s.direction === 'to_kdc' ? ArrowUpRight : null
  return (
    <span className={`tnum inline-flex items-center gap-1 font-semibold ${large ? 'text-title-sm' : ''} ${s.direction === 'to_pharmacy' ? 'text-vital-700' : s.direction === 'to_kdc' ? 'text-caution-700' : 'text-ink-500'}`}>
      {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
      {paise(Math.abs(s.netPayablePaise))}
    </span>
  )
}
export const directionText = (d: Settlement['direction']) => (d === 'to_pharmacy' ? 'KDC+ pays you' : d === 'to_kdc' ? 'You pay KDC+' : 'Nothing to pay')

const filters: FilterDef[] = [{ key: 'status', label: 'Status', options: [{ value: 'approved', label: 'Approved (to be paid)' }, { value: 'paid', label: 'Paid' }] }]

/** Money → Settlements: approved and paid statements of what KDC+ owes the store (or the store owes), period by period. */
export function PharmacySettlementsScreen() {
  const router = useRouter()
  const { ready, can } = useCan()
  const [first, setFirst] = useState<Settlement[] | null>(null)
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listSettlements(p)
    if (p.page === 1 && !p.q && !p.filters?.status) setFirst(page.rows)
    return page
  }, [])
  const open = (s: Settlement) => router.push(`/pharmacy-portal/finance/${encodeURIComponent(s.code)}`)
  const pdf = (s: Settlement) => downloadStatement(s.code).catch((e) => toast.error(errorText(e)))

  const columns: Column<Settlement>[] = [
    { key: 'period', header: 'Period', hideable: false, cell: (s) => <div><div className="tnum font-medium whitespace-nowrap text-ink-800">{period(s)}</div><div className="tnum text-caption text-ink-400">{s.code} · {s.cycle === 'weekly' ? 'Weekly' : 'Monthly'}</div></div>, csv: (s) => `${s.periodStart} to ${s.periodEnd}` },
    { key: 'orders', header: 'Orders', align: 'right', hideBelow: 'lg', cell: (s) => s.totals.orders, csv: (s) => s.totals.orders },
    { key: 'sales', header: 'Sales', align: 'right', hideBelow: 'md', cell: (s) => paise(s.totals.salesPaise), csv: (s) => (s.totals.salesPaise / 100).toFixed(2) },
    { key: 'deductions', header: 'Fees & taxes', align: 'right', hideBelow: 'xl', cell: (s) => <span className="text-ink-500">{paise(-(s.totals.commissionPaise - s.totals.commissionReversedPaise + s.totals.fleetFeePaise + s.totals.gstOnFeesPaise + s.totals.tcsPaise + s.totals.tdsPaise))}</span>, csv: (s) => (-(s.totals.commissionPaise - s.totals.commissionReversedPaise + s.totals.fleetFeePaise + s.totals.gstOnFeesPaise + s.totals.tcsPaise + s.totals.tdsPaise) / 100).toFixed(2) },
    { key: 'held', header: 'Cash you hold', align: 'right', hideBelow: 'xl', cell: (s) => paise(s.totals.heldByPharmacyPaise), csv: (s) => (s.totals.heldByPharmacyPaise / 100).toFixed(2) },
    { key: 'net', header: 'Net payable', align: 'right', cell: (s) => <span title={directionText(s.direction)}><NetCell s={s} /></span>, csv: (s) => (s.netPayablePaise / 100).toFixed(2) },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge label={SETTLEMENT_LABEL[s.status]} tone={SETTLEMENT_TONE[s.status]} />, csv: (s) => s.status },
    { key: 'utr', header: 'UTR', hideBelow: 'lg', cell: (s) => (s.utr ? <span className="tnum text-ink-600">{s.utr}</span> : <span className="text-ink-300">—</span>), csv: (s) => s.utr ?? '' },
  ]

  if (ready && !can('finance.view')) return <><PageHeader title="Settlements" /><NoAccess what="settlements and payouts" /></>
  const latest = first?.[0] ?? null
  const due = first?.filter((s) => s.status === 'approved') ?? []
  const duePaise = due.reduce((t, s) => t + s.netPayablePaise, 0)
  const lastPaid = first?.find((s) => s.status === 'paid') ?? null
  return (
    <>
      <PageHeader
        title="Settlements"
        description="What KDC+ pays you each period: your sales less credit notes, commission, fees and taxes, net of the cash your riders kept."
        actions={<Button variant="secondary" asChild><Link href="/pharmacy-portal/earnings"><Banknote />Earnings by day</Link></Button>}
      />
      <KpiStrip cols={3} loading={!first}>
        <Kpi label="Latest statement" value={latest ? <NetCell s={latest} /> : '—'} hint={latest ? `${period(latest)} · ${directionText(latest.direction)}` : 'None yet'} icon={Wallet} href={latest ? `/pharmacy-portal/finance/${encodeURIComponent(latest.code)}` : undefined} />
        <Kpi label="Approved, not yet paid" value={paise(duePaise)} hint={`${due.length} statement${due.length === 1 ? '' : 's'}`} icon={Landmark} tone={due.length ? 'warn' : 'default'} />
        <Kpi label="Last payout" value={lastPaid ? paise(lastPaid.netPayablePaise) : '—'} hint={lastPaid ? `UTR ${lastPaid.utr ?? '—'} · ${date(lastPaid.paidAt)}` : 'No payouts yet'} icon={Banknote} tone={lastPaid ? 'good' : 'default'} />
      </KpiStrip>
      <DataTable
        fetcher={fetcher}
        columns={columns}
        rowKey={(s) => s.code}
        filters={filters}
        searchPlaceholder="Search statement or UTR"
        onRowClick={open}
        actions={(s) => [
          { label: 'Open', icon: Eye, onSelect: () => open(s) },
          { label: 'Statement PDF', icon: Download, onSelect: () => void pdf(s) },
        ]}
        prefsKey="portal-settlements"
        exportName="kdc-settlements"
        emptyTitle="No statements yet"
        emptyBody="KDC+ drafts a statement when each period closes; it appears here once approved."
      />
    </>
  )
}
