'use client'
import { useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarPlus, CircleDollarSign, Eye, FileClock, HandCoins, Landmark } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count } from '@/lib/format'
import { act } from '@/lib/task'
import { generateSettlements, listSettlements, type Settlement } from '@/services/pharmacy-money.service'
import { can } from '@/store/session.store'
import { openForm } from '@/store/overlay.store'
import { NeedsServer } from '../inventory/shared'
import { Kpi, KpiStrip, useListUrl } from '../kdc-store/ui'
import { DirectionChip, SettlementStatusBadge, paise, periodLabel, shiftDays, todayIst, usePartners } from './ui'

export const SETTLEMENTS_ROOT = '/pharmacy/settlements'
export const settlementHref = (code: string) => `${SETTLEMENTS_ROOT}/${encodeURIComponent(code)}`

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'approved', label: 'Approved' },
  { value: 'paid', label: 'Paid' },
  { value: 'void', label: 'Void' },
]

/** Open settlements (drafts to approve, approved to pay), at most 100 each: the tiles above the list. */
async function openSummary() {
  const [drafts, approved] = await Promise.all([listSettlements({ page: 1, pageSize: 100, filters: { status: 'draft' } }), listSettlements({ page: 1, pageSize: 100, filters: { status: 'approved' } })])
  const sum = (rows: Settlement[], dir: Settlement['direction']) => rows.filter((r) => r.direction === dir).reduce((n, r) => n + Math.abs(r.netPayablePaise), 0)
  return {
    drafts: drafts.total,
    draftNet: sum(drafts.rows, 'to_pharmacy') - sum(drafts.rows, 'to_kdc'),
    approved: approved.total,
    toPay: sum(approved.rows, 'to_pharmacy'),
    toPayCount: approved.rows.filter((r) => r.direction === 'to_pharmacy').length,
    toCollect: sum(approved.rows, 'to_kdc'),
    toCollectCount: approved.rows.filter((r) => r.direction === 'to_kdc').length,
  }
}

/**
 * Admin → Finance → Pharmacy settlements: one per partner pharmacy and period (weekly or
 * monthly), drafted automatically after each period or with Generate, approved by a second
 * admin and marked paid with the bank UTR. payouts.view; generate payouts.edit; approve and
 * mark paid payouts.approve.
 */
export function SettlementsScreen({ initialStatus, initialPharmacy, initialSearch, initialPage }: { initialStatus?: string; initialPharmacy?: string; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const [signal, reload] = useReloader()
  const partners = usePartners()
  const onQueryChange = useListUrl(['status', 'pharmacy'])
  const summary = useResource(openSummary, String(signal))
  const fetcher = useCallback((p: Parameters<typeof listSettlements>[0]) => listSettlements(p), [])
  if (!LIVE) return <><PageHeader title="Pharmacy settlements" /><NeedsServer what="Pharmacy settlements" /></>

  const filters: FilterDef[] = [
    { key: 'status', label: 'Statuses', options: STATUS_OPTIONS },
    { key: 'pharmacy', label: 'Pharmacies', options: partners },
  ]
  const open = (s: Settlement) => router.push(settlementHref(s.code))

  const generate = () =>
    openForm<{ pharmacyCode: string; date: string }>({
      title: 'Generate settlements',
      description: 'Drafts the settlement for the period containing the date, for one pharmacy or every active partner. Periods that already have a settlement are left as they are; the period must have ended.',
      fields: [
        { name: 'pharmacyCode', label: 'Pharmacy', type: 'select', options: [{ value: '', label: 'Every active partner' }, ...partners], full: true },
        { name: 'date', label: 'A date in the period', type: 'date', hint: 'Blank: the last period that has ended (each pharmacy’s own cycle).', validate: (v) => (v && String(v) >= todayIst() ? 'Pick a date in a period that has ended.' : undefined) },
      ],
      initial: { pharmacyCode: initialPharmacy ?? '', date: shiftDays(todayIst(), -7) },
      submitLabel: 'Generate',
      onSubmit: async (v) => {
        const r = await act(() => generateSettlements({ pharmacyCode: v.pharmacyCode || undefined, date: v.date || undefined }), (r) => (r.built.length ? `${r.built.length} settlement${r.built.length === 1 ? '' : 's'} drafted${r.existing.length ? ` · ${r.existing.length} already existed` : ''}` : r.existing.length ? `Already settled for that period: ${r.existing.join(', ')}` : 'Nothing to settle for that period'))
        reload()
        const only = r.built.length === 1 ? r.built[0] : !r.built.length && r.existing.length === 1 ? r.existing[0] : null
        if (only && v.pharmacyCode) router.push(settlementHref(only))
      },
    })

  const columns: Column<Settlement>[] = [
    {
      key: 'pharmacy',
      header: 'Pharmacy',
      className: 'min-w-[200px]',
      cell: (s) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-ink-800">{s.pharmacy.name}</div>
          <div className="tnum truncate text-caption text-ink-400">{s.code}</div>
        </div>
      ),
      csv: (s) => s.pharmacy.name,
    },
    { key: 'code', header: 'Settlement', csvOnly: true, cell: () => null, csv: (s) => s.code },
    { key: 'period', header: 'Period', cell: (s) => <div className="whitespace-nowrap"><div className="tnum text-ink-700">{periodLabel(s.periodStart, s.periodEnd)}</div><div className="text-caption text-ink-400 capitalize">{s.cycle}</div></div>, csv: (s) => `${s.periodStart} to ${s.periodEnd}` },
    { key: 'orders', header: 'Orders', align: 'right', hideBelow: 'lg', cell: (s) => <span className="tnum">{count(s.totals.orders)}{s.totals.creditNotes ? <span className="text-caption text-ink-400"> · {s.totals.creditNotes} CN</span> : null}</span>, csv: (s) => s.totals.orders },
    { key: 'sales', header: 'Sales', align: 'right', hideBelow: 'md', cell: (s) => <span className="tnum">{paise(s.totals.salesPaise)}</span>, csv: (s) => s.totals.salesPaise / 100 },
    { key: 'commission', header: 'Commission', align: 'right', hideBelow: 'xl', cell: (s) => <span className="tnum text-ink-500">{paise(s.totals.commissionPaise - s.totals.commissionReversedPaise)}</span>, csv: (s) => (s.totals.commissionPaise - s.totals.commissionReversedPaise) / 100 },
    { key: 'held', header: 'Cash held', align: 'right', hideBelow: 'xl', cell: (s) => <span className="tnum text-ink-500" title="Cash the pharmacy’s riders collected, less cash refunds it paid">{paise(s.totals.heldByPharmacyPaise)}</span>, csv: (s) => s.totals.heldByPharmacyPaise / 100 },
    {
      key: 'net',
      header: 'Net payable',
      align: 'right',
      cell: (s) => (
        <div className="flex flex-col items-end gap-0.5">
          <span className={`tnum font-semibold ${s.direction === 'to_kdc' ? 'text-caution-700' : 'text-ink-900'}`}>{paise(Math.abs(s.netPayablePaise))}</span>
          <DirectionChip direction={s.direction} className="h-[18px] text-micro" />
        </div>
      ),
      csv: (s) => s.netPayablePaise / 100,
    },
    { key: 'direction', header: 'Direction', csvOnly: true, cell: () => null, csv: (s) => s.direction },
    { key: 'status', header: 'Status', cell: (s) => <SettlementStatusBadge status={s.status} />, csv: (s) => s.status },
    { key: 'utr', header: 'UTR', csvOnly: true, cell: () => null, csv: (s) => s.utr ?? '' },
  ]
  const actions = (s: Settlement): RowAction[] => [{ label: 'Open', icon: Eye, onSelect: () => open(s) }]
  const sm = summary.data

  return (
    <>
      <PageHeader
        title="Pharmacy settlements"
        description="What KDC+ owes each partner pharmacy (or the pharmacy owes KDC+) per period: sales less returns, commission, GST on fees, TCS, TDS, delivery-agent charges and the cash its own riders kept."
        actions={can('payouts.edit') ? <Button onClick={generate}><CalendarPlus />Generate</Button> : undefined}
      />
      <KpiStrip loading={!sm && !summary.error}>
        {sm ? (
          <>
            <Kpi label="Drafts to approve" value={count(sm.drafts)} hint={sm.drafts ? `net ${paise(sm.draftNet)}` : 'none waiting'} icon={FileClock} tone={sm.drafts ? 'warn' : 'default'} href={`${SETTLEMENTS_ROOT}?status=draft`} />
            <Kpi label="Approved, to pay" value={paise(sm.toPay)} hint={`${count(sm.toPayCount)} pharmac${sm.toPayCount === 1 ? 'y' : 'ies'}`} icon={HandCoins} href={`${SETTLEMENTS_ROOT}?status=approved`} />
            <Kpi label="Due from pharmacies" value={paise(sm.toCollect)} hint={`${count(sm.toCollectCount)} approved`} icon={CircleDollarSign} tone={sm.toCollect ? 'warn' : 'default'} />
            <Kpi label="Approved" value={count(sm.approved)} hint="awaiting bank transfer" icon={Landmark} />
          </>
        ) : null}
      </KpiStrip>
      <DataTable
        key={`${initialStatus ?? ''}:${initialPharmacy ?? ''}`}
        fetcher={fetcher}
        columns={columns}
        rowKey={(s) => s.code}
        filters={filters}
        initialFilters={{ ...(initialStatus ? { status: initialStatus } : {}), ...(initialPharmacy ? { pharmacy: initialPharmacy } : {}) }}
        initialSearch={initialSearch}
        initialPage={initialPage}
        onQueryChange={onQueryChange}
        reloadSignal={signal}
        prefsKey="admin-pharmacy-settlements"
        searchPlaceholder="Search settlement, pharmacy, UTR"
        onRowClick={open}
        actions={actions}
        exportName="kdc-pharmacy-settlements"
        emptyTitle="No settlements"
        emptyBody="Settlements are drafted automatically after each period ends; use Generate for a specific period."
      />
    </>
  )
}
