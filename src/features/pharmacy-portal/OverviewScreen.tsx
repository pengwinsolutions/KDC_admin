'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { Banknote, CalendarClock, CalendarX2, CheckCircle2, ClipboardList, MapPin, PackageCheck, PackageMinus, PackageOpen, ShoppingBag, Truck } from 'lucide-react'
import { Panel, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { count, dateTime, rupee } from '@/lib/format'
import { useSessionStore } from '@/store/session.store'
import { useStoreCaps, useStoreScope } from './store-scope'
import { getServiceArea } from '@/services/portal/settings'
import { Callout } from './settings/shared'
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
      <h2 className="mb-2.5 flex items-center gap-2 text-micro font-bold tracking-[0.08em] text-ink-500 uppercase"><span className="h-3.5 w-1 rounded-full bg-linear-to-b from-brand-500 to-violet-500" aria-hidden />Stock alerts</h2>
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
  // A store without a map pin can't be matched to the patients near it: ask for it (no settings.view: no prompt).
  const fetchArea = useCallback(() => (kind === 'portal' ? getServiceArea().catch(() => null) : Promise.resolve(null)), [kind])
  const area = useResource(fetchArea)

  return (
    <>
      {/* Welcome banner: the store, where it is, and the three numbers that need someone now. */}
      <section className="hero-gradient relative mb-5 overflow-hidden rounded-[24px] px-6 py-6 text-white shadow-card sm:px-8">
        <span className="pointer-events-none absolute -top-16 right-24 size-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="text-caption font-medium text-white/75">{[[store?.locality, store?.city].filter(Boolean).join(', ') || null, store?.status && store.status !== 'active' ? `Status: ${store.status}` : null].filter(Boolean).join(' · ') || 'Your store today'}</p>
            <h1 className="mt-1 font-display text-[30px] leading-9 font-extrabold tracking-tight">{store?.name ?? 'Overview'}</h1>
            <p className="mt-1 max-w-xl text-body-sm text-white/80">{session?.name ? `Welcome, ${session.name.split(' ')[0].replace(/\.+$/, '')}. ` : ''}Orders, stock and money for your store, at a glance.</p>
            <div className="mt-4 flex flex-wrap gap-2 [&_a]:shadow-none [&_button]:shadow-none">
              {caps.viewOrders ? <Button asChild className="bg-white text-brand-700 hover:bg-white/90"><Link href={href('/orders')}><ClipboardList />All orders</Link></Button> : null}
              {actions}
            </div>
          </div>
          {caps.dashboard && s ? (
            <div className="grid w-full grid-cols-3 gap-2.5 sm:w-auto">
              {[
                { label: 'Orders today', value: count(s.today.orders) },
                { label: 'To confirm', value: by('placed') },
                { label: 'Out for delivery', value: by('out_for_delivery') },
              ].map((x) => (
                <div key={x.label} className="min-w-[120px] rounded-[16px] bg-white/10 px-4 py-3 ring-1 ring-white/20 backdrop-blur">
                  <span className="tnum block font-display text-[24px] leading-8 font-extrabold">{x.value}</span>
                  <span className="block truncate text-caption text-white/75">{x.label}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>
      {area.data && !area.data.location ? (
        <Callout
          tone="warn"
          icon={MapPin}
          title="Pin your store on the map"
          className="mb-5"
          action={<Button asChild size="sm"><Link href="/pharmacy-portal/settings?tab=area">Set location</Link></Button>}
        >
          KDC+ sends each order to the store nearest the patient. Add your store’s location so patients within your delivery radius are sent to you.
        </Callout>
      ) : null}
      {!caps.dashboard && !caps.viewStock && !caps.viewOrders && !children ? (
        <Panel>
          <p className="py-6 text-center text-body-sm text-ink-500">Your account can’t see the store’s orders, stock or reports yet. Ask the store’s owner to give you access.</p>
        </Panel>
      ) : null}
      {caps.dashboard ? (
        <>
          {stats.error ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{stats.error} <button type="button" className="font-medium underline" onClick={stats.reload}>Try again</button></p> : null}
          <h2 className="mb-2.5 flex items-center gap-2 text-micro font-bold tracking-[0.08em] text-ink-500 uppercase"><span className="h-3.5 w-1 rounded-full bg-linear-to-b from-brand-500 to-violet-500" aria-hidden />Today</h2>
          <StatRow loading={!s && !stats.error} count={3}>
            {s ? (
              <>
                <StatTile label="Orders today" value={count(s.today.orders)} icon={ShoppingBag} />
                <StatTile label="Delivered today" value={count(s.today.delivered)} icon={CheckCircle2} />
                <StatTile label="Cash collected today" value={rupee(s.today.cashCollected)} icon={Banknote} />
              </>
            ) : null}
          </StatRow>
          <h2 className="mb-2.5 flex items-center gap-2 text-micro font-bold tracking-[0.08em] text-ink-500 uppercase"><span className="h-3.5 w-1 rounded-full bg-linear-to-b from-brand-500 to-violet-500" aria-hidden />Open orders</h2>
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
