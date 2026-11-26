'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { Banknote, CalendarClock, CalendarX2, CheckCircle2, ClipboardList, PackageCheck, PackageMinus, PackageOpen, ShoppingBag, Truck } from 'lucide-react'
import { PageHeader, Panel, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count, dateTime, rupee } from '@/lib/format'
import { useSessionStore } from '@/store/session.store'
import { useStoreCaps, useStoreScope } from './store-scope'
// Wave 5: performance KPIs (Partner portal only).
import { KpiBoard } from './kpis/KpiBoard'

/** Stock alert cards, each opening the inventory filtered to it. */
function InventoryAlerts({ fallback }: { fallback: { lowStock: number; expired: number; expiring30: number } | null }) {
  const { inv, href } = useStoreScope()
  const alerts = useResource(inv.getAlerts)
  const a = alerts.data ?? fallback
  const cards = a
    ? [
        { label: 'Low stock', value: a.lowStock, href: href('/inventory?stock=low'), icon: PackageMinus, hint: 'At or below the reorder level', items: alerts.data?.items.lowStock },
        { label: 'Expired stock', value: a.expired, href: href('/inventory?expiry=expired'), icon: CalendarX2, hint: 'Batches to write off or return', items: alerts.data?.items.expired },
        { label: 'Expiring ≤ 30 days', value: a.expiring30, href: href('/inventory?expiry=30'), icon: CalendarClock, hint: 'Sell first or return', items: alerts.data?.items.expiring30 },
      ]
    : null
  return (
    <>
      <h2 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">Stock alerts</h2>
      {alerts.error && !fallback ? (
        <p className="mb-4 text-caption text-ink-400">Stock alerts aren’t available: {alerts.error}</p>
      ) : (
        <StatRow loading={!cards} count={3}>
          {cards?.map((c) => (
            <Link key={c.label} href={c.href} className="block rounded-card focus-visible:outline-2 focus-visible:outline-brand-500" aria-label={`${c.label}: ${c.value}. Open in inventory`}>
              <StatTile
                label={c.label}
                value={count(c.value)}
                icon={c.icon}
                alert={c.value > 0}
                hint={c.items?.length ? <span className="line-clamp-1">{c.items.slice(0, 3).map((i) => i.name).join(', ')}{c.value > 3 ? '…' : ''}</span> : c.hint}
              />
            </Link>
          ))}
        </StatRow>
      )}
    </>
  )
}

/**
 * The store today: orders, stock alerts and new orders to confirm. In the KDC+ Store the
 * admin page passes the store (`store`) and its own panels (open POs, pending receipts) as `children`.
 */
export function PharmacyOverviewScreen({ store: given, actions, children }: { store?: { name: string; locality?: string | null; city?: string | null; status?: string }; actions?: React.ReactNode; children?: React.ReactNode } = {}) {
  const { orders, href, kind } = useStoreScope()
  const caps = useStoreCaps()
  const session = useSessionStore((s) => s.session)
  // Each part shows only to whoever may see it: statistics (reports), stock alerts (stock), new orders (orders).
  const fetchStats = useCallback(() => (caps.dashboard ? orders.getStats() : Promise.resolve(null)), [orders, caps.dashboard])
  const stats = useResource(fetchStats)
  const fetchWaiting = useCallback(() => (caps.viewOrders ? orders.listOrders({ page: 1, pageSize: 8, filters: { status: 'placed' } }) : Promise.resolve(null)), [orders, caps.viewOrders])
  const waiting = useResource(fetchWaiting)
  const s = stats.data
  const by = (k: string) => count(s?.byStatus[k] ?? 0)
  const store = given ?? session?.pharmacy

  return (
    <>
      <PageHeader title={store?.name ?? 'Overview'} description={[[store?.locality, store?.city].filter(Boolean).join(', ') || null, store?.status && store.status !== 'active' ? `Status: ${store.status}` : null].filter(Boolean).join(' · ') || 'Your store today.'} actions={<>{actions}{caps.viewOrders ? <Button asChild><Link href={href('/orders')}><ClipboardList />All orders</Link></Button> : null}</>} />
      {!caps.dashboard && !caps.viewStock && !caps.viewOrders && !children ? (
        <Panel>
          <p className="py-6 text-center text-body-sm text-ink-500">Your account can’t see the store’s orders, stock or reports yet. Ask the store’s owner to give you access.</p>
        </Panel>
      ) : null}
      {caps.dashboard ? (
        <>
          {stats.error ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{stats.error} <button type="button" className="font-medium underline" onClick={stats.reload}>Try again</button></p> : null}
          <h2 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">Today</h2>
          <StatRow loading={!s && !stats.error} count={3}>
            {s ? (
              <>
                <StatTile label="Orders today" value={count(s.today.orders)} icon={ShoppingBag} />
                <StatTile label="Delivered today" value={count(s.today.delivered)} icon={CheckCircle2} />
                <StatTile label="Cash collected today" value={rupee(s.today.cashCollected)} icon={Banknote} />
              </>
            ) : null}
          </StatRow>
          <h2 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">Open orders</h2>
          <StatRow loading={!s && !stats.error}>
            {s ? (
              <>
                <StatTile label="New (to confirm)" value={by('placed')} icon={ClipboardList} alert={(s.byStatus.placed ?? 0) > 0} />
                <StatTile label="Confirmed (to pack)" value={by('confirmed')} icon={PackageOpen} />
                <StatTile label="Packed" value={by('packed')} icon={PackageCheck} />
                <StatTile label="Out for delivery" value={by('out_for_delivery')} icon={Truck} />
              </>
            ) : null}
          </StatRow>
        </>
      ) : null}
      {caps.dashboard && kind === 'portal' ? <KpiBoard compact /> : null}
      {caps.viewStock ? <InventoryAlerts fallback={s?.inventory ?? null} /> : null}
      {children}
      {caps.viewOrders ? (
        <Panel title="Waiting for you" description="New orders to confirm, oldest first on the Orders page." flush>
          <SimpleTable
            rows={waiting.data?.rows ?? null}
            loading={waiting.loading}
            error={waiting.error}
            onRetry={waiting.reload}
            rowKey={(o) => o.id}
            href={(o) => href(`/orders/${encodeURIComponent(o.id)}`)}
            caption="New orders"
            emptyTitle="No new orders"
            emptyBody="New orders for your store appear here."
            columns={[
              { key: 'id', header: 'Order', cell: (o) => <span className="tnum">{o.id}</span> },
              { key: 'patient', header: 'Patient', cell: (o) => o.patientName },
              { key: 'items', header: 'Items', align: 'right', hideBelow: 'sm', cell: (o) => o.itemCount },
              { key: 'total', header: 'Total', align: 'right', cell: (o) => rupee(o.total) },
              { key: 'placed', header: 'Placed', hideBelow: 'md', cell: (o) => <span className="whitespace-nowrap">{dateTime(o.placedAt)}</span> },
              { key: 'rx', header: 'Rx', hideBelow: 'md', cell: (o) => (o.rxRequired ? <StatusBadge label={o.rxVerified ? 'Verified' : 'Verify'} tone={o.rxVerified ? 'success' : 'pending'} /> : '—') },
            ]}
          />
        </Panel>
      ) : null}
    </>
  )
}
