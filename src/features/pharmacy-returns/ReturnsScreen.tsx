'use client'
import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Plus } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { LIVE } from '@/lib/api/config'
import { count, dateTime } from '@/lib/format'
import { listReturns, type PharmacyReturn, type ReturnStatus } from '@/services/pharmacy-money.service'
import type { ListParams } from '@/types'
import { can } from '@/store/session.store'
import { NeedsServer } from '../inventory/shared'
import { CountTabs, useUrlSync } from '../kdc-store/ui'
import { paise, usePartners } from '../pharmacy-finance/ui'
import { OpenReturnDialog } from './OpenReturnDialog'
import { NEXT_STEP, PAYMENT_LABEL, ReturnStatusBadge } from './ui'

export const RETURNS_ROOT = '/pharmacy/returns'
export const returnHref = (code: string) => `${RETURNS_ROOT}/${encodeURIComponent(code)}`

type Tab = '' | ReturnStatus
const TABS: { key: Tab; label: string }[] = [
  { key: 'requested', label: 'Requested' },
  { key: 'approved', label: 'Approved' },
  { key: 'received', label: 'Received' },
  { key: 'refunded', label: 'Refunded' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: '', label: 'All' },
]

/**
 * Admin → Pharmacy → Returns: every partner pharmacy's post-delivery returns. Approve or reject
 * requests, record receipt, refund the credit note (cash refunds say who paid), and open a
 * return on a patient's behalf. pharmacy.view; acting needs pharmacy.edit / pharmacy.approve.
 */
export function ReturnsScreen({ initialStatus = 'requested', initialPharmacy, initialSearch, initialPage }: { initialStatus?: string; initialPharmacy?: string; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const sync = useUrlSync()
  const partners = usePartners()
  const [tab, setTabState] = useState<Tab>((initialStatus === 'all' ? '' : TABS.some((t) => t.key === initialStatus) ? initialStatus : 'requested') as Tab)
  const [counts, setCounts] = useState<{ requested: number; approved: number; received: number } | null>(null)
  const [opening, setOpening] = useState(false)
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listReturns({ ...p, filters: { ...p.filters, status: tab } })
    setCounts(page.counts)
    return page
  }, [tab])
  const onQueryChange = useCallback((s: { q: string; page: number; filters: Record<string, string> }) => sync({ q: s.q, page: s.page, pharmacy: s.filters.pharmacy ?? '' }), [sync])
  if (!LIVE) return <><PageHeader title="Pharmacy returns" /><NeedsServer what="Pharmacy returns" /></>

  const setTab = (t: Tab) => {
    setTabState(t)
    sync({ status: t === 'requested' ? null : t || 'all', page: null })
  }
  const filters: FilterDef[] = [{ key: 'pharmacy', label: 'Pharmacies', options: partners }]
  const open = (r: PharmacyReturn) => router.push(returnHref(r.code))

  const columns: Column<PharmacyReturn>[] = [
    {
      key: 'code',
      header: 'Return',
      cell: (r) => (
        <div className="min-w-0">
          <div className="tnum font-medium text-ink-800">{r.code}</div>
          <div className="tnum text-caption text-ink-400">{r.orderCode}{r.source === 'admin' ? ' · opened by KDC+' : ''}</div>
        </div>
      ),
      csv: (r) => r.code,
    },
    { key: 'order', header: 'Order', csvOnly: true, cell: () => null, csv: (r) => r.orderCode },
    { key: 'patient', header: 'Patient', hideBelow: 'md', cell: (r) => <span className="line-clamp-1">{r.patient?.name ?? '—'}</span>, csv: (r) => r.patient?.name ?? '' },
    { key: 'pharmacy', header: 'Pharmacy', hideBelow: 'lg', className: 'max-w-[220px]', cell: (r) => <span className="line-clamp-1">{r.pharmacy.name}</span>, csv: (r) => r.pharmacy.name },
    { key: 'reason', header: 'Reason', cell: (r) => <div className="min-w-0" title={r.note ?? undefined}><div className="text-ink-700">{r.reasonLabel}</div><div className="text-caption text-ink-400">{count(r.lines.reduce((n, l) => n + l.qty, 0))} pack{r.lines.reduce((n, l) => n + l.qty, 0) === 1 ? '' : 's'} · {r.photoFileIds.length ? `${r.photoFileIds.length} photo${r.photoFileIds.length === 1 ? '' : 's'}` : 'no photos'}</div></div>, csv: (r) => r.reasonLabel },
    { key: 'payment', header: 'Payment', hideBelow: 'xl', cell: (r) => <span className="whitespace-nowrap text-ink-600">{PAYMENT_LABEL[r.paymentMethod] ?? r.paymentMethod}</span>, csv: (r) => r.paymentMethod },
    { key: 'credit', header: 'Credit note', align: 'right', hideBelow: 'lg', cell: (r) => (r.creditNote ? <div className="text-right"><div className="tnum font-medium">{paise(r.creditNote.totalPaise)}</div><div className="tnum text-caption text-ink-400">{r.creditNote.number}</div></div> : <span className="text-ink-300">—</span>), csv: (r) => (r.creditNote ? r.creditNote.totalPaise / 100 : '') },
    { key: 'createdAt', header: 'Requested', hideBelow: 'md', cell: (r) => <span className="tnum whitespace-nowrap">{dateTime(r.createdAt)}</span>, csv: (r) => r.createdAt },
    { key: 'status', header: 'Status', cell: (r) => <div><ReturnStatusBadge status={r.status} />{NEXT_STEP[r.status] ? <div className="mt-0.5 text-micro text-ink-400">{NEXT_STEP[r.status]}</div> : null}</div>, csv: (r) => r.status },
  ]
  const actions = (r: PharmacyReturn): RowAction[] => [{ label: 'Open', icon: Eye, onSelect: () => open(r) }]

  return (
    <>
      <PageHeader
        title="Pharmacy returns"
        description="Post-delivery returns at every partner pharmacy. Receiving issues the pharmacy’s GST credit note; the refund goes back to the original payment, or in cash for cash on delivery."
        actions={can('pharmacy.edit') ? <Button onClick={() => setOpening(true)}><Plus />Open a return</Button> : undefined}
      />
      <CountTabs<Tab> label="Return status" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: t.key === 'requested' || t.key === 'approved' || t.key === 'received' ? (counts?.[t.key] ?? null) : undefined, tone: t.key === 'requested' ? 'warn' : undefined }))} />
      <DataTable
        key={tab}
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.code}
        filters={filters}
        initialFilters={initialPharmacy ? { pharmacy: initialPharmacy } : undefined}
        initialSearch={initialSearch}
        initialPage={initialPage}
        onQueryChange={onQueryChange}
        prefsKey="admin-pharmacy-returns"
        searchPlaceholder="Search return or order code"
        onRowClick={open}
        actions={actions}
        exportName="kdc-pharmacy-returns"
        emptyTitle={tab === 'requested' ? 'No returns waiting' : 'No returns'}
        emptyBody={tab === 'requested' ? 'New return requests from patients appear here.' : undefined}
      />
      <OpenReturnDialog open={opening} onOpenChange={setOpening} onOpened={(r) => router.push(returnHref(r.code))} />
    </>
  )
}
