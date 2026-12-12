'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { Ban, Bike, CheckCircle2, ChevronRight, Eye, FileCheck2, Hand, PackageX, RotateCcw, Undo2, Warehouse } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatusBadge, statusLabel } from '@/components/data/primitives'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, dateTime, rupee } from '@/lib/format'
import type { ListParams } from '@/types'
import type { PortalOrder } from '@/services/portal/pharmacy'
import { CountTabs, TotalsBar, useListUrl, useUrlSync } from '../kdc-store/ui'
import { canCancel, canTake, needsVerify, nextStep, orderActions } from './order-actions'
// Wave 1D: "Print packing slip" on packed orders.
import { packingSlipAction } from './OrderDocuments'
import { useStoreCaps, useStoreScope } from './store-scope'
// Wave 2: intake and delivery actions, SLA chips and the new statuses.
import { wave2Actions } from './delivery-actions'
import { OrderStatusBadge, SlaChip } from './order-wave2'
import { MAX_DELIVERY_ATTEMPTS } from '@/services/portal/delivery'

const filters: FilterDef[] = [{ key: 'rx', label: 'Prescriptions', options: [{ value: 'pending', label: 'Needs verification' }, { value: 'required', label: 'Rx required' }, { value: 'none', label: 'No Rx needed' }] }]

/** Status tabs, in the order work moves; '' is All. `late` (Partner portal only) is past an SLA deadline now, not a status (a server-side queue). */
export const ORDER_TABS = ['', 'late', 'placed', 'confirmed', 'packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'cancelled', 'returned'] as const
export type OrderTab = (typeof ORDER_TABS)[number]
const TAB_LABEL: Record<OrderTab, string> = { '': 'All', late: 'Late', placed: 'To confirm', confirmed: 'To pack', packed: 'Packed', out_for_delivery: 'Out for delivery', delivery_failed: 'Delivery failed', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned' }
/** Only the Partner portal has the Wave 2 statuses and SLA (the KDC+ Store still moves orders with advance). */
const WAVE2_TABS: OrderTab[] = ['late', 'delivery_failed']

export function PharmacyOrdersScreen({ initialStatus = '', initialRx, initialSearch, initialPage }: { initialStatus?: OrderTab; initialRx?: string; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const { orders, href, kind, apiBase } = useStoreScope()
  const caps = useStoreCaps()
  const [signal, reload] = useReloader()
  const sync = useUrlSync()
  const onQueryChange = useListUrl(['rx'])
  const [status, setStatusState] = useState<OrderTab>(initialStatus)
  const [totals, setTotals] = useState<{ orders: number; value: number } | null>(null)
  // Riders (no dashboard.view) get no counts rather than a refused request.
  const fetchStats = useCallback(() => (caps.dashboard ? orders.getStats() : Promise.resolve(null)), [orders, caps.dashboard])
  const stats = useResource(fetchStats, String(signal))
  const actions = orderActions(orders, () => reload())
  const w2 = wave2Actions(() => reload(), { base: apiBase })
  const portal = caps.intake
  // Wave 3: the KDC+ Store has the delivery routes too (not intake: no accept, hand back or SLA).
  const wave2 = portal || caps.delivery
  const open = (o: PortalOrder) => router.push(href(`/orders/${encodeURIComponent(o.id)}`))
  const setStatus = (s: OrderTab) => {
    setStatusState(s)
    sync({ status: s || null, page: null })
  }
  // Late and Delivery failed are server-side queues (Wave 3: `?queue=`); one row is enough for the count.
  const fetchLate = useCallback(() => (portal ? orders.listOrders({ page: 1, pageSize: 1, filters: { status: 'late' } }).then((r) => r.total) : Promise.resolve(null)), [orders, portal])
  const late = useResource(fetchLate, String(signal))
  const fetcher = useCallback(
    async (p: ListParams) => {
      const page = await orders.listOrders(p)
      if (p.pageSize <= 100) setTotals(page.totals)
      return page
    },
    [orders],
  )

  const columns: Column<PortalOrder>[] = [
    { key: 'id', header: 'Order', cell: (o) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{o.id}</span>, csv: (o) => o.id },
    // A table cell's max-width is ignored in auto layout: the wrapper caps it, so a long address truncates instead of pushing the actions off-screen.
    { key: 'patientName', header: 'Patient', cell: (o) => <div className="max-w-[220px] @6xl:max-w-[280px]"><PersonCell name={o.patientName} sub={[(o.patientMobile ?? o.patientPhone) && `+91 ${o.patientMobile ?? o.patientPhone}`, o.address].filter(Boolean).join(' · ') || undefined} /></div>, csv: (o) => [o.patientName, o.patientMobile ?? o.patientPhone].filter(Boolean).join(' · ') },
    { key: 'itemCount', header: 'Items', align: 'right', hideBelow: 'lg', cell: (o) => count(o.itemCount), csv: (o) => o.itemCount },
    { key: 'total', header: 'Total', align: 'right', sortable: true, cell: (o) => rupee(o.total), csv: (o) => o.total },
    { key: 'placedAt', header: 'Placed', sortable: true, hideBelow: 'md', cell: (o) => <span className="tnum whitespace-nowrap">{dateTime(o.placedAt)}</span>, csv: (o) => o.placedAt ?? '' },
    { key: 'rx', header: 'Rx', hideBelow: 'lg', cell: (o) => (!o.rxRequired ? <span className="text-ink-300">—</span> : <StatusBadge label={o.rxVerified ? 'Verified' : 'Verify'} tone={o.rxVerified ? 'success' : 'pending'} />), csv: (o) => (o.rxRequired ? (o.rxVerified ? 'verified' : 'to verify') : '') },
    {
      key: 'status',
      header: 'Status',
      // The SLA chip (accept by, pack by, Late) sits under the status in the Partner portal.
      cell: (o) => (portal ? <span className="flex flex-col items-start gap-1"><OrderStatusBadge status={o.status} pickup={o.fulfilment === 'pickup'} cancelReason={o.cancelReason} /><SlaChip order={o} /></span> : wave2 ? <OrderStatusBadge status={o.status} /> : <StatusBadge status={o.status} />),
      csv: (o) => o.status,
    },
    ...(portal ? [{ key: 'sla', header: 'SLA', csvOnly: true, cell: () => null, csv: (o: PortalOrder) => (o.ops.sla?.late ? (o.ops.sla.lateLabel ?? 'Late') : '') }] : []),
  ]

  const rowActions = (o: PortalOrder): RowAction[] => {
    const next = canTake(caps, nextStep(o))
    if (!wave2) {
      return [
        { label: 'Open order', icon: Eye, onSelect: () => open(o) },
        ...(caps.verifyRx && needsVerify(o) ? [{ label: 'Verify prescription', icon: FileCheck2, onSelect: () => open(o) }] : []),
        ...(next ? [{ label: `Move to ${statusLabel(next).toLowerCase()}`, icon: ChevronRight, onSelect: () => void actions.advance(o) }] : []),
        ...(caps.cancelOrders && canCancel(o) ? [{ label: 'Cancel order', icon: Ban, destructive: true, onSelect: () => actions.cancel(o) }] : []),
      ]
    }
    // Partner portal (Wave 2): accept, decline, dispatch and deliver have routes of their own.
    const intake = ['placed', 'confirmed', 'packed'].includes(o.status)
    return [
      { label: 'Open order', icon: Eye, onSelect: () => open(o) },
      ...(caps.accept && intake && !o.ops.accepted ? [{ label: 'Accept order', icon: Hand, onSelect: () => void w2.accept(o) }] : []),
      ...(caps.verifyRx && needsVerify(o) ? [{ label: 'Verify prescription', icon: FileCheck2, onSelect: () => open(o) }] : []),
      ...(next && (next === 'confirmed' || next === 'packed') ? [{ label: next === 'packed' ? 'Pack (open order)' : `Move to ${statusLabel(next).toLowerCase()}`, icon: ChevronRight, onSelect: () => (next === 'packed' ? open(o) : void actions.advance(o)) }] : []),
      ...(caps.deliveryEdit && o.status === 'packed' && (!caps.ownDeliveries || o.ops.riderStaffId === null) ? [{ label: 'Send out for delivery', icon: Bike, onSelect: () => w2.dispatch(o, caps.ownDeliveries) }] : []),
      ...(caps.deliveryEdit && o.status === 'out_for_delivery' && !o.ops.delivery.codeLocked && o.ops.riderKind !== 'fleet' ? [{ label: 'Deliver (patient’s code)', icon: CheckCircle2, onSelect: () => w2.deliver(o) }] : []),
      ...(caps.deliveryEdit && o.status === 'out_for_delivery' && o.ops.riderKind !== 'fleet' ? [{ label: 'Delivery failed', icon: PackageX, onSelect: () => w2.failed(o) }] : []),
      ...(caps.deliveryEdit && o.status === 'delivery_failed' && o.ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS ? [{ label: 'Send out again', icon: RotateCcw, onSelect: () => w2.reattempt(o, caps.ownDeliveries) }] : []),
      ...(caps.deliveryApprove && o.status === 'delivery_failed' ? [{ label: 'Return to store', icon: Warehouse, destructive: true, onSelect: () => w2.returnToStore(o) }] : []),
      ...(caps.decline && intake ? [{ label: 'Hand back to KDC+', icon: Undo2, destructive: true, onSelect: () => w2.decline(o) }] : []),
      ...(caps.cancelOrders && canCancel(o) ? [{ label: 'Cancel order', icon: Ban, destructive: true, onSelect: () => (portal ? w2.cancel(o) : actions.cancel(o)) }] : []),
    ]
  }

  const by = stats.data?.byStatus
  const all = by ? Object.entries(by).filter(([k]) => k !== 'pending_payment').reduce((t, [, n]) => t + Number(n), 0) : null
  return (
    <>
      <PageHeader title="Orders" description={kind === 'admin' ? 'Medicine orders assigned to the KDC+ Store. Open one to check its prescription and move it along.' : 'Medicine orders for your store. Open one to check its prescription and move it along.'} />
      <CountTabs<OrderTab>
        label="Order status"
        value={status}
        onChange={setStatus}
        tabs={ORDER_TABS.filter((t) => portal || (wave2 ? t !== 'late' : !WAVE2_TABS.includes(t))).map((t) => ({
          key: t,
          label: TAB_LABEL[t],
          count: t === 'late' ? (late.data ?? null) : t === '' ? all : by ? Number(by[t] ?? 0) : null,
          tone: t === 'late' || t === 'delivery_failed' ? 'alert' : t === 'placed' ? 'warn' : undefined,
        }))}
      />
      <DataTable
        key={status}
        fetcher={fetcher}
        columns={columns}
        rowKey={(o) => o.id}
        filters={filters}
        fixedFilters={status ? { status } : undefined}
        initialFilters={initialRx ? { rx: initialRx } : undefined}
        initialSearch={initialSearch}
        initialPage={status === initialStatus ? initialPage : undefined}
        onQueryChange={onQueryChange}
        prefsKey={`${kind}-orders`}
        searchPlaceholder="Search order or patient"
        onRowClick={open}
        actions={(o) => {
          const [first, ...rest] = rowActions(o)
          return [first, ...packingSlipAction(o, kind), ...rest]
        }}
        reloadSignal={signal}
        exportName={`kdc-orders${status ? `-${status}` : ''}`}
        emptyTitle={status ? `No ${TAB_LABEL[status].toLowerCase()} orders` : 'No orders'}
        emptyBody={kind === 'admin' ? 'Orders assigned to the KDC+ Store appear here.' : 'Orders assigned to your store appear here.'}
      />
      {totals && totals.orders ? <TotalsBar label={`${count(totals.orders)} order${totals.orders === 1 ? '' : 's'}`} items={[{ label: 'Order value', value: rupee(totals.value), strong: true }]} /> : null}
    </>
  )
}
