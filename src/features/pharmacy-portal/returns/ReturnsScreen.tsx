'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { Eye, FileMinus2, ImageIcon } from 'lucide-react'
import { DataTable, type Column } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { count, dateTime } from '@/lib/format'
import { CUSTOMER_RETURN_LABEL, CUSTOMER_RETURN_TONE, listReturns, paise, type CustomerReturn, type CustomerReturnStatus } from '@/services/portal/returns'
import type { ListParams } from '@/types'
import { CountTabs, useListUrl, useUrlSync } from '../../kdc-store/ui'
import { NoAccess, useCan } from '../wave5-ui'

export type ReturnTab = '' | CustomerReturnStatus
export const RETURN_TABS: ReturnTab[] = ['requested', 'approved', 'received', 'refunded', 'rejected', '']
const TAB_LABEL: Record<string, string> = { requested: 'To review', approved: 'Awaiting packs', received: 'To refund', refunded: 'Refunded', rejected: 'Rejected', '': 'All' }
const TAB_TONE: Partial<Record<string, 'warn' | 'alert'>> = { requested: 'warn', received: 'warn' }

const packs = (r: CustomerReturn) => r.lines.reduce((t, l) => t + l.qty, 0)

const columns: Column<CustomerReturn>[] = [
  { key: 'code', header: 'Return', hideable: false, cell: (r) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{r.code}</span>, csv: (r) => r.code },
  { key: 'order', header: 'Order', hideBelow: 'lg', cell: (r) => <span className="tnum whitespace-nowrap text-ink-500">{r.orderCode}</span>, csv: (r) => r.orderCode },
  { key: 'patient', header: 'Patient', cell: (r) => (r.patient ? <PersonCell name={r.patient.name} sub={r.patient.code} /> : '—'), csv: (r) => r.patient?.name ?? '' },
  {
    key: 'reason',
    header: 'Reason',
    cell: (r) => (
      <div className="min-w-0 max-w-[260px]">
        <div className="flex items-center gap-1.5 text-ink-800">
          {r.reasonLabel}
          {r.photoFileIds.length ? <ImageIcon className="size-3.5 text-ink-400" aria-label={`${r.photoFileIds.length} photo${r.photoFileIds.length === 1 ? '' : 's'}`} /> : null}
        </div>
        {r.note ? <div className="truncate text-caption text-ink-400" title={r.note}>{r.note}</div> : null}
      </div>
    ),
    csv: (r) => `${r.reasonLabel}${r.note ? `: ${r.note}` : ''}`,
  },
  { key: 'items', header: 'Packs', align: 'right', hideBelow: 'md', cell: (r) => <span title={r.lines.map((l) => `${l.qty} × ${l.name}`).join('\n')}>{count(packs(r))}</span>, csv: (r) => packs(r) },
  { key: 'payment', header: 'Paid', hideBelow: 'xl', cell: (r) => (r.paymentMethod === 'cod' ? 'Cash' : 'Online'), csv: (r) => r.paymentMethod },
  { key: 'credit', header: 'Credit note', align: 'right', hideBelow: 'md', cell: (r) => (r.creditNote ? <span className="font-medium text-ink-800" title={r.creditNote.number}>{paise(r.creditNote.totalPaise)}</span> : <span className="text-ink-300">—</span>), csv: (r) => (r.creditNote ? (r.creditNote.totalPaise / 100).toFixed(2) : '') },
  { key: 'createdAt', header: 'Requested', hideBelow: 'lg', cell: (r) => <span className="tnum whitespace-nowrap">{dateTime(r.createdAt)}</span>, csv: (r) => r.createdAt },
  { key: 'status', header: 'Status', cell: (r) => <StatusBadge label={CUSTOMER_RETURN_LABEL[r.status]} tone={CUSTOMER_RETURN_TONE[r.status]} />, csv: (r) => r.status },
]

/** Store → Returns: patients' post-delivery return requests, by stage, with what to do next on each tab. */
export function PharmacyReturnsScreen({ initialStatus = 'requested', initialSearch, initialPage }: { initialStatus?: ReturnTab; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const { ready, can } = useCan()
  const sync = useUrlSync()
  const onQueryChange = useListUrl([])
  const [status, setStatusState] = useState<ReturnTab>(initialStatus)
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listReturns(p)
    if (page.counts) setCounts(page.counts)
    return page
  }, [])
  const setStatus = (t: ReturnTab) => {
    setStatusState(t)
    sync({ status: t === 'requested' ? null : t || 'all', page: null })
  }
  const open = (r: CustomerReturn) => router.push(`/pharmacy-portal/returns/${encodeURIComponent(r.code)}`)

  if (ready && !can('returns.view')) return <><PageHeader title="Returns" /><NoAccess what="customer returns" /></>
  return (
    <>
      <PageHeader
        title="Returns"
        description="Medicines patients send back after delivery. Review the request, receive the packs, then refund the credit note."
        actions={can('billing.view') ? <Button variant="secondary" asChild><Link href="/pharmacy-portal/returns/credit-notes"><FileMinus2 />Credit notes</Link></Button> : undefined}
      />
      <CountTabs<ReturnTab> label="Return status" value={status} onChange={setStatus} tabs={RETURN_TABS.map((k) => ({ key: k, label: TAB_LABEL[k], tone: TAB_TONE[k], count: k && counts && k in counts ? (counts[k] ?? 0) : undefined }))} />
      <DataTable
        key={status}
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.code}
        fixedFilters={status ? { status } : undefined}
        initialSearch={initialSearch}
        initialPage={status === initialStatus ? initialPage : undefined}
        onQueryChange={onQueryChange}
        prefsKey="portal-returns"
        searchPlaceholder="Search return, order or patient"
        onRowClick={open}
        actions={(r) => [{ label: 'Open', icon: Eye, onSelect: () => open(r) }]}
        exportName={`kdc-returns${status ? `-${status}` : ''}`}
        emptyTitle={status === 'requested' ? 'No returns to review' : status === 'received' ? 'Nothing to refund' : status === 'approved' ? 'No packs on their way back' : 'No returns'}
        emptyBody={status === 'requested' ? 'Patients can ask for a return within the return window after delivery.' : undefined}
      />
    </>
  )
}
