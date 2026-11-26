'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { AlarmClock, ArrowRight, Boxes, ClipboardList, ClipboardPlus, FileClock, IndianRupee, PackageCheck, PackagePlus, PackageX, ReceiptText, ShoppingBag, Truck, Wallet } from 'lucide-react'
import { ErrorState, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, date, dateTime, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { createPosFromItems, getStoreAnalytics, type StoreAnalytics } from '@/services/portal/store'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { HealthBar, PurchasesByWeek, SalesByDay } from './charts'
import { useHouseStore } from './StoreLayout'
import { AllClear, deltaPct, Kpi, KpiStrip, useUrlSync } from './ui'

export const RANGES = [7, 30, 90] as const
export type RangeDays = (typeof RANGES)[number]

const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
const minusDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() - n)
  return t.toISOString().slice(0, 10)
}

const ACTIVITY_TONE: Record<string, string> = { receipt: 'bg-vital-500', dispatch: 'bg-brand-500', adjustment: 'bg-caution-500', purchase_order: 'bg-ink-300' }

/**
 * The KDC+ Store dashboard: sales and purchasing KPIs against the previous period,
 * sales and purchase charts, stock health and value at risk, what needs acting on
 * (shown only when there is something), top and slow movers, and recent activity.
 * Money follows the permissions (the server leaves out what this admin may not see).
 */
export function StoreOverviewScreen({ initialRange = 30 }: { initialRange?: RangeDays }) {
  const router = useRouter()
  const { store } = useHouseStore()
  const { href } = useStoreScope()
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const [range, setRangeState] = useState<RangeDays>(initialRange)
  const [creating, setCreating] = useState(false)
  const fetcher = useCallback(() => {
    const to = todayIst()
    return getStoreAnalytics({ from: minusDays(to, range - 1), to })
  }, [range])
  const res = useResource(fetcher, String(range))
  const a = res.data
  const setRange = (r: RangeDays) => {
    setRangeState(r)
    sync({ range: r === 30 ? null : r })
  }

  const createFromAttention = async (d: StoreAnalytics) => {
    setCreating(true)
    try {
      const r = await createPosFromItems(d.stock.attention.map((x) => x.medicineCode))
      if (!r.created.length) toast.message(r.skipped[0]?.reason ? `Nothing to order: ${r.skipped[0].reason}` : 'Nothing to order')
      else toast.success(`${r.created.length} draft PO${r.created.length === 1 ? '' : 's'} created${r.skipped.length ? `; ${r.skipped.length} left out (see Reorder)` : ''}`)
      router.push(r.created.length === 1 ? href(`/purchase-orders/${encodeURIComponent(r.created[0].code)}/edit`) : href('/purchase-orders?status=draft'))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setCreating(false)
    }
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-title-lg text-ink-900">{store.name}</h1>
          <p className="mt-0.5 text-body-sm text-ink-500">
            {[store.locality, store.city].filter(Boolean).join(', ')}
            {a ? <span className="text-ink-400"> · {date(a.range.from)} – {date(a.range.to)}, against the {a.range.days} days before</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Period" className="inline-flex rounded-ctl bg-white p-0.5 shadow-tile">
            {RANGES.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cn('tnum h-8 rounded-[6px] px-3 text-caption font-medium', range === r ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-ink-50')}>
                {r} days
              </button>
            ))}
          </div>
          {caps.operate ? (
            <>
              <Button variant="secondary" asChild><Link href={href('/purchase-orders/new')}><ClipboardPlus />New PO</Link></Button>
              <Button variant="secondary" asChild><Link href={href('/receipts/new')}><PackagePlus />Receive stock</Link></Button>
            </>
          ) : null}
          <Button asChild><Link href={href('/orders')}><ShoppingBag />Orders</Link></Button>
        </div>
      </div>

      {res.error && !a ? (
        <div className="rounded-card bg-white shadow-tile"><ErrorState message={res.error} onRetry={res.reload} /></div>
      ) : !a ? (
        <OverviewSkeleton />
      ) : (
        <div className={cn('transition-opacity', res.loading && 'opacity-60')} aria-busy={res.loading}>
          <KpiStrip cols={6}>
            <Kpi label={`Sales, ${a.range.days} days`} icon={IndianRupee} value={rupee(a.sales.value)} delta={deltaPct(a.sales.value, a.sales.previous.value)} deltaLabel={`vs ${rupee(a.sales.previous.value)}`} />
            <Kpi label="Orders delivered" icon={PackageCheck} value={count(a.sales.orders)} delta={deltaPct(a.sales.orders, a.sales.previous.orders)} deltaLabel={`vs ${count(a.sales.previous.orders)}`} href={href('/orders?status=delivered')} />
            <Kpi label="Average order" icon={ShoppingBag} value={rupee(a.sales.avgOrderValue)} delta={a.sales.previous.orders ? deltaPct(a.sales.avgOrderValue, a.sales.previous.value / a.sales.previous.orders) : undefined} deltaLabel={a.sales.previous.orders ? 'vs previous' : undefined} />
            <Kpi label="Stock value (MRP)" icon={Boxes} value={rupee(a.stock.valueAtMrp)} hint={a.stock.valueAtCost !== null ? `at cost ${rupee(a.stock.valueAtCost)}` : `${count(a.stock.onHand)} packs on hand`} href={href('/inventory')} />
            {a.purchases ? (
              <Kpi label="Purchases this month" icon={Wallet} value={rupee(a.purchases.thisMonth)} delta={deltaPct(a.purchases.thisMonth, a.purchases.lastMonthToDate)} upIsGood={false} deltaLabel={`vs ${rupee(a.purchases.lastMonthToDate)} same days last month`} href={href('/receipts?status=posted')} />
            ) : (
              <Kpi label="Open purchase orders" icon={Truck} value={count(a.purchaseOrders.open)} hint={a.purchaseOrders.openValue !== null ? `${rupee(a.purchaseOrders.openValue)} on order` : 'ordered or partly received'} href={href('/purchase-orders?status=ordered')} />
            )}
            <Kpi label="Expiry value at risk" icon={FileClock} tone={a.expiry.expired.batches ? 'alert' : a.expiry.d30.batches ? 'warn' : 'default'} value={rupee(a.expiry.expired.valueAtMrp + a.expiry.d30.valueAtMrp + a.expiry.d90.valueAtMrp)} hint="at MRP, incl. expired" href={href('/reports/expiry')} />
          </KpiStrip>

          <div className={cn('mb-3 grid gap-3', a.purchases && 'xl:grid-cols-3')}>
            <Panel className={cn('min-w-0', a.purchases && 'xl:col-span-2')} title="Sales by day" description={`Delivered order value, ${date(a.range.from)} – ${date(a.range.to)}`}>
              <SalesByDay data={a.sales.daily} />
            </Panel>
            {a.purchases ? (
              <Panel className="min-w-0" title="Purchases by week" description={`Posted receipts, last ${a.purchases.weekly.length} weeks`} actions={<Link href={href('/receipts')} className="text-caption font-medium text-brand-700 hover:underline">Receipts</Link>}>
                <PurchasesByWeek data={a.purchases.weekly} />
              </Panel>
            ) : null}
          </div>

          <div className="mb-3 grid gap-3 lg:grid-cols-2">
            <Panel className="min-w-0" title="Stock health" description={`${count(a.stock.skus)} medicines stocked or with a reorder level`} actions={<Link href={href('/inventory')} className="text-caption font-medium text-brand-700 hover:underline">Inventory</Link>}>
              <HealthBar
                segments={[
                  { key: 'ok', label: 'In stock', value: Math.max(0, a.stock.inStock - a.stock.low - a.stock.expiring), href: href('/inventory?stock=ok') },
                  { key: 'expiring', label: 'Expiring', value: a.stock.expiring, href: href('/inventory?expiry=30') },
                  { key: 'low', label: 'Low', value: a.stock.low, href: href('/inventory?stock=low') },
                  { key: 'out', label: 'Out of stock', value: a.stock.out, href: href('/inventory?stock=out') },
                ]}
              />
            </Panel>
            <Panel className="min-w-0" title="Expiry risk" description="Stock on hand by how soon it expires" actions={<Link href={href('/reports/expiry')} className="text-caption font-medium text-brand-700 hover:underline">Expiry report</Link>} flush>
              <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full text-body-sm">
                <caption className="sr-only">Expiry value at risk</caption>
                <thead>
                  <tr className="text-left text-caption text-ink-400">
                    <th scope="col" className="px-4 py-1.5 font-medium sm:px-5">Tier</th>
                    <th scope="col" className="px-3 py-1.5 text-right font-medium">Batches</th>
                    <th scope="col" className="hidden px-3 py-1.5 text-right font-medium sm:table-cell">Packs</th>
                    <th scope="col" className="px-3 py-1.5 text-right font-medium">At MRP</th>
                    {a.expiry.expired.valueAtCost !== null ? <th scope="col" className="px-5 py-1.5 text-right font-medium">At cost</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-50">
                  {([['expired', 'Expired', 'danger'], ['30', '≤ 30 days', 'pending'], ['90', `31–${a.expiry.nearExpiryDays} days`, 'info']] as const).map(([t, label, tone]) => {
                    const b = t === 'expired' ? a.expiry.expired : t === '30' ? a.expiry.d30 : a.expiry.d90
                    return (
                      <tr key={t}>
                        <td className="px-4 py-2 sm:px-5"><Link href={href(`/reports/expiry${t === 'expired' ? '' : `?tier=${t}`}`)} className="hover:underline"><StatusBadge label={label} tone={b.batches ? tone : 'neutral'} /></Link></td>
                        <td className="tnum px-3 py-2 text-right">{count(b.batches)}</td>
                        <td className="tnum hidden px-3 py-2 text-right sm:table-cell">{count(b.qty)}</td>
                        <td className="tnum px-3 py-2 text-right font-medium text-ink-800">{rupee(b.valueAtMrp)}</td>
                        {b.valueAtCost !== null ? <td className="tnum px-5 py-2 text-right">{rupee(b.valueAtCost)}</td> : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              </div>
            </Panel>
          </div>

          <ActionCenter a={a} creating={creating} onCreate={() => void createFromAttention(a)} />

          <div className="mb-3 grid gap-3 lg:grid-cols-2">
            <Panel className="min-w-0" title="Top movers" description={`Most packs sold, ${a.range.days} days`} flush>
              {a.topMovers.length ? (
                <MiniTable
                  head={['Medicine', 'Packs sold', 'Sales', 'Available']}
                  rows={a.topMovers.map((m) => ({ key: m.medicineCode, href: href(`/inventory/${encodeURIComponent(m.medicineCode)}`), cells: [m.name, count(m.units), rupee(m.value), count(m.available)] }))}
                />
              ) : (
                <AllClear>No sales in this period.</AllClear>
              )}
            </Panel>
            <Panel className="min-w-0" title="Slow movers" description={`On the shelf, fewest sold in ${a.range.days} days (biggest value first)`} flush>
              {a.slowMovers.length ? (
                <MiniTable
                  head={['Medicine', 'Sold', 'On hand', a.slowMovers[0].costValue !== null ? 'At cost' : 'At MRP', 'Last sold']}
                  rows={a.slowMovers.map((m) => ({ key: m.medicineCode, href: href(`/inventory/${encodeURIComponent(m.medicineCode)}`), cells: [m.name, count(m.unitsSold), count(m.onHand), rupee(m.costValue ?? m.mrpValue), m.lastSoldAt ? date(m.lastSoldAt) : 'Never'] }))}
                />
              ) : (
                <AllClear>Nothing on the shelf.</AllClear>
              )}
            </Panel>
          </div>

          <Panel title="Recent activity" description="Stock received, orders delivered, adjustments and purchase-order changes" actions={<Link href={href('/movements')} className="text-caption font-medium text-brand-700 hover:underline">All movements</Link>} flush>
            {a.activity.length ? (
              <ol className="divide-y divide-ink-50">
                {a.activity.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="flex flex-wrap items-start gap-x-3 px-4 py-2 sm:flex-nowrap sm:px-5">
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', ACTIVITY_TONE[e.kind] ?? 'bg-ink-300')} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="text-body-sm text-ink-800">
                        {e.refCode && e.kind === 'purchase_order' ? <Link href={href(`/purchase-orders/${encodeURIComponent(e.refCode)}`)} className="font-medium text-brand-700 hover:underline">{e.title}</Link> : e.refCode && e.kind === 'receipt' ? <Link href={href(`/receipts/${encodeURIComponent(e.refCode)}`)} className="hover:underline">{e.title}</Link> : e.title}
                        {e.qty ? <span className={cn('tnum ml-1.5 text-caption', e.qty > 0 ? 'text-vital-700' : 'text-ink-500')}>{e.qty > 0 ? '+' : '−'}{count(Math.abs(e.qty))} packs</span> : null}
                      </div>
                      <div className="truncate text-caption text-ink-400">{[e.kind === 'dispatch' ? e.refCode : null, e.note, e.actorName].filter(Boolean).join(' · ')}</div>
                    </div>
                    <time className="tnum ml-5 shrink-0 text-caption text-ink-400 sm:ml-0" dateTime={e.at}>{dateTime(e.at)}</time>
                  </li>
                ))}
              </ol>
            ) : (
              <AllClear>No activity yet.</AllClear>
            )}
          </Panel>
        </div>
      )}
    </>
  )
}

/** What needs doing now; each block only when there's something in it, else one "all clear" line. */
function ActionCenter({ a, creating, onCreate }: { a: StoreAnalytics; creating: boolean; onCreate: () => void }) {
  const { href } = useStoreScope()
  const caps = useStoreCaps()
  const blocks: React.ReactNode[] = []
  if (a.orders.toConfirm || a.orders.toPack || a.orders.packed || a.orders.outForDelivery) {
    blocks.push(
      <ActionBlock key="orders" icon={ShoppingBag} title="Orders in progress" count={a.orders.toConfirm + a.orders.toPack + a.orders.packed + a.orders.outForDelivery} more={{ label: 'Orders', href: href('/orders') }}>
        <div className="mb-2 grid grid-cols-4 gap-1.5 text-center">
          {([['To confirm', a.orders.toConfirm, 'placed'], ['To pack', a.orders.toPack, 'confirmed'], ['Packed', a.orders.packed, 'packed'], ['On the way', a.orders.outForDelivery, 'out_for_delivery']] as const).map(([l, n, st]) => (
            <Link key={l} href={href(`/orders?status=${st}`)} className={cn('rounded-chip px-1 py-1.5 ring-1 ring-inset hover:bg-ink-50', n && st === 'placed' ? 'ring-caution-200' : 'ring-ink-100')}>
              <div className={cn('tnum text-body font-bold', n && st === 'placed' ? 'text-caution-700' : 'text-ink-800')}>{count(n)}</div>
              <div className="truncate text-micro text-ink-500">{l}</div>
            </Link>
          ))}
        </div>
        {a.orders.waiting.map((o) => (
          <Row key={o.code} href={href(`/orders/${encodeURIComponent(o.code)}`)} title={o.code} sub={`${o.patientName}${o.placedAt ? ` · ${dateTime(o.placedAt)}` : ''}`} right={<>{rupee(o.total)}{o.rxPending ? <div><StatusBadge label="Verify Rx" tone="pending" /></div> : null}</>} />
        ))}
      </ActionBlock>,
    )
  }
  if (a.purchaseOrders.overdue) {
    blocks.push(
      <ActionBlock key="po" icon={AlarmClock} tone="alert" title="Overdue purchase orders" count={a.purchaseOrders.overdue} more={{ label: 'All overdue', href: href('/purchase-orders?status=overdue') }}>
        {a.purchaseOrders.overdueList.map((p) => (
          <Row key={p.code} href={href(`/purchase-orders/${encodeURIComponent(p.code)}`)} title={p.code} sub={`${p.supplierName} · expected ${date(p.expectedDate)}`} right={<><StatusBadge label={`${p.daysOverdue} d late`} tone="danger" /><div className="text-caption text-ink-500">{count(p.outstandingQty)} packs due{p.value !== null ? ` · ${rupee(p.value)}` : ''}</div></>} />
        ))}
      </ActionBlock>,
    )
  }
  if (a.draftReceipts.count) {
    blocks.push(
      <ActionBlock key="grn" icon={ReceiptText} tone="warn" title="Draft receipts to post" count={a.draftReceipts.count} more={{ label: 'Receipts', href: href('/receipts?status=draft') }}>
        {a.draftReceipts.list.map((r) => (
          <Row key={r.code} href={href(`/receipts/${encodeURIComponent(r.code)}`)} title={r.code} sub={`${r.supplierName}${r.purchaseOrderCode ? ` · ${r.purchaseOrderCode}` : ''}`} right={<><div className="text-caption text-ink-500">{count(r.lineCount)} line{r.lineCount === 1 ? '' : 's'}</div><div className="text-caption text-ink-400">{r.createdAt ? dateTime(r.createdAt) : ''}</div></>} />
        ))}
      </ActionBlock>,
    )
  }
  if (a.stock.attentionCount) {
    blocks.push(
      <ActionBlock
        key="stock"
        icon={PackageX}
        tone={a.stock.out ? 'alert' : 'warn'}
        title="Low and out of stock"
        count={a.stock.attentionCount}
        more={{ label: 'Reorder', href: href('/reorder') }}
        action={caps.operate ? <Button size="sm" onClick={onCreate} disabled={creating}><ClipboardList />{creating ? 'Creating…' : 'Create PO from suggestions'}</Button> : null}
      >
        {a.stock.attention.map((m) => (
          <Row key={m.medicineCode} href={href(`/inventory/${encodeURIComponent(m.medicineCode)}`)} title={m.name} sub={`reorder at ${count(m.reorderLevel)}${m.daysOfCover !== null ? ` · ${m.daysOfCover} d of cover` : ''}`} right={<><div className={cn('tnum font-medium', m.available <= 0 ? 'text-critical-700' : 'text-caution-700')}>{count(m.available)}</div><div className="text-micro text-ink-400">available</div></>} />
        ))}
      </ActionBlock>,
    )
  }
  if (!blocks.length) {
    return (
      <div className="mb-3 rounded-card bg-white shadow-tile">
        <AllClear>All clear: no orders waiting, no overdue purchase orders, no draft receipts and nothing low or out of stock.</AllClear>
      </div>
    )
  }
  return <div className="mb-3 grid items-start gap-3 md:grid-cols-2">{blocks}</div>
}

function ActionBlock({ icon: Icon, title, count: n, tone, more, action, children }: { icon: React.ComponentType<{ className?: string }>; title: string; count: number; tone?: 'alert' | 'warn'; more: { label: string; href: string }; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={cn('min-w-0 rounded-card bg-white shadow-tile', tone === 'alert' && 'ring-1 ring-critical-100', tone === 'warn' && 'ring-1 ring-caution-100')}>
      <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <h2 className="flex min-w-0 items-center gap-2 font-display text-[15px] font-bold text-ink-900">
          <Icon className={cn('size-4 shrink-0', tone === 'alert' ? 'text-critical-600' : tone === 'warn' ? 'text-caution-600' : 'text-brand-600')} />
          <span className="truncate">{title}</span>
          <span className={cn('tnum rounded-full px-1.5 text-micro leading-[18px]', tone === 'alert' ? 'bg-critical-50 text-critical-700' : tone === 'warn' ? 'bg-caution-50 text-caution-700' : 'bg-brand-50 text-brand-700')}>{count(n)}</span>
        </h2>
        <Link href={more.href} className="inline-flex shrink-0 items-center gap-1 text-caption font-medium text-brand-700 hover:underline">{more.label}<ArrowRight className="size-3" /></Link>
      </header>
      <div className="px-4 pb-3">{children}</div>
      {action ? <div className="flex justify-end border-t border-ink-50 px-4 py-2.5">{action}</div> : null}
    </section>
  )
}

function Row({ href, title, sub, right }: { href: string; title: string; sub: string; right: React.ReactNode }) {
  return (
    <Link href={href} className="-mx-2 flex items-center justify-between gap-3 rounded-chip px-2 py-1.5 hover:bg-ink-50/70">
      <div className="min-w-0">
        <div className="tnum truncate text-body-sm font-medium text-ink-800">{title}</div>
        <div className="truncate text-caption text-ink-400">{sub}</div>
      </div>
      <div className="tnum shrink-0 text-right text-body-sm text-ink-700">{right}</div>
    </Link>
  )
}

function MiniTable({ head, rows }: { head: string[]; rows: { key: string; href: string; cells: React.ReactNode[] }[] }) {
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full text-body-sm">
        <thead>
          <tr className="text-caption text-ink-400">
            {head.map((h, i) => <th key={h} scope="col" className={cn('px-3 py-1.5 font-medium whitespace-nowrap first:pl-5 last:pr-5', i === 0 ? 'text-left' : 'text-right', i > 2 && 'hidden sm:table-cell')}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-50">
          {rows.map((r) => (
            <tr key={r.key} className="hover:bg-ink-50/50">
              {r.cells.map((c, i) => (
                <td key={i} className={cn('px-3 py-2 first:pl-5 last:pr-5', i === 0 ? 'max-w-[220px] truncate' : 'tnum text-right whitespace-nowrap', i > 2 && 'hidden sm:table-cell')}>
                  {i === 0 ? <Link href={r.href} className="font-medium text-brand-700 hover:underline">{c}</Link> : c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function OverviewSkeleton() {
  return (
    <div aria-busy className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[86px] rounded-tile" />)}</div>
      <Skeleton className="h-[290px] w-full rounded-card" />
      <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-40 rounded-card" /><Skeleton className="h-40 rounded-card" /></div>
    </div>
  )
}
