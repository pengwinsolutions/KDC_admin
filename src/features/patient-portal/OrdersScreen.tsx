'use client'
/** The app's Orders hub: medicine orders and lab bookings together (or one kind, `?show=`), in progress first, then completed; each opens its tracking. Then the patient's returns. */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Check, ChevronRight, Clock, FlaskConical, Loader2, Package, Pill, RefreshCw, RotateCcw, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date, time } from '@/lib/format'
import { deliveryWindow, isDelayed, isPickup, listOrderPage, orderedAt, orderStatusLabel, type PlacedOrder } from '@/services/portal/patient-pharmacy'
import { num, type OrderView } from '@/services/portal/patient'
import { listLabBookings } from '@/services/portal/patient-labs'
import { cn } from '@/lib/utils'
import { BookingRow } from './labs/LabBookingsScreen'
import { Badge, CardSkeleton, EmptyState, PageHeader, rupees } from './ui/premium'
import { useVisibleInterval } from './pharmacy/parts'
import { orderAgain } from './pharmacy/reorder'
import { MyReturns } from './pharmacy/returns'
import { NewOrderButton } from './orders-new'

const ACTIVE = ['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivery_failed']
type BadgeOrder = Pick<OrderView, 'status' | 'stage' | 'paymentRequired' | 'deliverySlot' | 'fulfilment'> & { placedAt: string | null; createdAt?: string }
const isLive = (o: BadgeOrder) => ACTIVE.includes(o.status) || (o.status === 'pending_payment' && o.paymentRequired)

/** The order's status as one badge, the same on the list and the tracking page. */
export function orderBadge(o: BadgeOrder) {
  if (o.status === 'delivered') return <Badge tone="vital">{o.stage || 'Delivered'}</Badge>
  if (o.status === 'cancelled') return <Badge tone="ink">{o.stage || 'Cancelled'}</Badge>
  if (o.status === 'returned') return <Badge tone="critical">{orderStatusLabel(o)}</Badge>
  if (o.status === 'delivery_failed')
    return (
      <Badge tone="caution" dot>
        {orderStatusLabel(o)}
      </Badge>
    )
  if (o.status === 'pending_payment') return o.paymentRequired ? <Badge tone="caution" dot>Waiting for payment</Badge> : <Badge tone="ink">Not paid</Badge>
  if (isDelayed(o)) return <Badge tone="caution" dot>Delayed</Badge>
  return (
    <Badge tone="brand" dot>
      {o.stage}
    </Badge>
  )
}

/** "Couldn't refresh · Retry" over data that is still shown (offline, a flaky connection). */
export function RefreshNote({ error, loading, onRetry }: { error: string | null; loading: boolean; onRetry: () => void }) {
  if (!error) return null
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-tile bg-caution-50 px-4 py-2.5 text-body-sm text-caution-700 ring-1 ring-inset ring-caution-100" role="status">
      <WifiOff className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">Couldn’t refresh. Showing what we last loaded.</span>
      <button type="button" onClick={onRetry} disabled={loading} className="inline-flex items-center gap-1.5 font-semibold underline-offset-2 hover:underline disabled:opacity-60">
        {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        Retry
      </button>
    </div>
  )
}

const loadFirst = () => listOrderPage(1)
const loadLabs = () => listLabBookings('all')
const SHOW = [
  { id: 'all', label: 'All' },
  { id: 'meds', label: 'Medicines' },
  { id: 'tests', label: 'Lab tests' },
]

export function PatientOrdersScreen() {
  const list = useResource(loadFirst, '', { keepOnError: true })
  // Older pages, loaded on demand; the first page is the one kept fresh.
  const [older, setOlder] = useState<{ page: number; rows: PlacedOrder[] }>({ page: 1, rows: [] })
  const [loadingMore, setLoadingMore] = useState(false)
  // Reloaded every 30 seconds while the tab is showing, like the app's Orders tab.
  const labs = useResource(loadLabs, '', { keepOnError: true })
  useVisibleInterval(() => {
    list.reload()
    labs.reload()
  }, 30_000)
  const router = useRouter()
  const path = usePathname()
  const param = useSearchParams().get('show')
  const show = param === 'meds' || param === 'tests' ? param : 'all'
  // Unpaid holds that lapsed aren't bookings.
  const tests = (labs.data ?? []).filter((b) => b.status !== 'pending_payment' || b.paymentRequired)
  const testsIn = (f: (status: string) => boolean) => (show === 'meds' ? [] : tests.filter((b) => f(b.status)).map((b) => <BookingRow key={b.code} b={b} />))
  const medsIn = (orders: PlacedOrder[]) => (show === 'tests' ? [] : orders.map((o) => <OrderCard key={o.code} o={o} />))

  const first = list.data?.rows ?? []
  const rows = [...first, ...older.rows.filter((o) => !first.some((f) => f.code === o.code))]
  const total = list.data?.total ?? 0
  const more = rows.length < total
  const active = rows.filter(isLive)
  // Delivered orders are completed; cancelled, returned (and lapsed unpaid) ones are listed apart so they don't read as done.
  const past = rows.filter((o) => !isLive(o) && o.status === 'delivered')
  const closed = rows.filter((o) => !isLive(o) && o.status !== 'delivered')

  const inProgress = [...medsIn(active), ...testsIn((s) => s !== 'report_ready' && s !== 'cancelled')]
  const completed = [...testsIn((s) => s === 'report_ready'), ...medsIn(past)]
  const cancelled = [...medsIn(closed), ...testsIn((s) => s === 'cancelled')]
  // One kind failing to load doesn't hide the other.
  const error = (show !== 'tests' && !list.data && list.error) || (show !== 'meds' && !labs.data && labs.error) || null
  const loading = (show !== 'tests' && !list.data && !list.error) || (show !== 'meds' && !labs.data && !labs.error)
  const nothing = !inProgress.length && !completed.length && !cancelled.length
  const reload = () => {
    list.reload()
    labs.reload()
  }

  const loadMore = async () => {
    if (loadingMore) return
    setLoadingMore(true)
    try {
      const next = await listOrderPage(older.page + 1)
      setOlder((o) => ({ page: next.page, rows: [...o.rows, ...next.rows.filter((r) => !o.rows.some((x) => x.code === r.code))] }))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Your medicines and lab tests, and where they are."
        actions={<NewOrderButton />}
      />
      <div className="mb-4 inline-flex rounded-full bg-white p-1 shadow-tile" role="group" aria-label="Show">
        {SHOW.map((s) => (
          <button key={s.id} type="button" aria-pressed={show === s.id} onClick={() => router.replace(s.id === 'all' ? path : `${path}?show=${s.id}`, { scroll: false })} className={cn('h-8 rounded-full px-4 text-body-sm font-semibold transition-colors', show === s.id ? 'bg-brand-600 text-white' : 'text-ink-500 hover:text-ink-800')}>
            {s.label}
          </button>
        ))}
      </div>
      {error && nothing ? (
        <EmptyState icon={<Package />} title="We couldn’t load your orders" body={error} action={<Button variant="secondary" onClick={reload}>Try again</Button>} />
      ) : loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <CardSkeleton key={i} rows={2} />
          ))}
        </div>
      ) : nothing ? (
        <EmptyState
          icon={show === 'tests' ? <FlaskConical /> : <Pill />}
          title={show === 'tests' ? 'No lab tests yet' : show === 'meds' ? 'No medicine orders yet' : 'No orders yet'}
          body={show === 'tests' ? 'Book a test and track the collection here.' : 'Order medicines or book a lab test, and track them here. Use New order to start one.'}
        />
      ) : (
        <div className="min-w-0 space-y-6">
          <RefreshNote error={error || list.refreshError || labs.refreshError} loading={list.loading || labs.loading} onRetry={reload} />
          {inProgress.length ? <Group title="In progress" cards={inProgress} /> : null}
          {completed.length ? <Group title="Completed" cards={completed} /> : null}
          {cancelled.length ? <Group title={show !== 'tests' && closed.some((o) => o.status === 'returned') ? 'Cancelled or returned' : 'Cancelled'} cards={cancelled} /> : null}
          {show === 'tests' ? null : <MyReturns />}
          {more && show !== 'tests' ? (
            <div className="flex flex-col items-center gap-2">
              <Button variant="secondary" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? <Loader2 className="animate-spin" /> : null}
                Show older medicine orders
              </Button>
              <p className="text-caption text-ink-400">
                Showing {rows.length} of {total}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </>
  )
}

function Group({ title, cards }: { title: string; cards: React.ReactElement[] }) {
  return (
    <section aria-label={title} className="min-w-0">
      <h2 className="mb-3 text-caption font-bold tracking-[0.08em] text-ink-400 uppercase">{title}</h2>
      <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {cards.map((c) => (
          <li key={c.key} className="min-w-0">
            {c}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "Order again" / "Reorder": the order's medicines back in the cart, then the cart. */
export function OrderAgainButton({ lines, label, size = 'sm', variant = 'secondary', className }: { lines: PlacedOrder['lines']; label: string; size?: 'sm' | 'md' | 'lg'; variant?: 'secondary' | 'primary'; className?: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (await orderAgain(lines)) router.push('/my/pharmacy/cart')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size={size} variant={variant === 'primary' ? undefined : 'secondary'} className={className} onClick={() => void run()} disabled={busy} aria-busy={busy}>
      {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />}
      {label}
    </Button>
  )
}

function OrderCard({ o }: { o: PlacedOrder }) {
  const live = isLive(o)
  const names = o.lines.map((l) => l.name.replace(/ Tablet$/, '')).join(', ')
  const count = o.lines.length
  const at = orderedAt(o)
  const held = o.status === 'pending_payment' && o.paymentRequired
  const when =
    o.status === 'delivered' && o.deliveredAt
      ? `${isPickup(o) ? 'Collected' : 'Delivered'} ${date(o.deliveredAt)}`
      : held
        ? o.holdExpiresAt
          ? `Pay by ${time(o.holdExpiresAt)} to confirm`
          : 'Pay to confirm your order'
        : o.status === 'delivery_failed'
          ? 'Delivery missed · we’ll try again or call you'
          : o.status === 'out_for_delivery' && isPickup(o)
            ? `Ready to collect${o.deliveryOtp ? ` · pickup code ${o.deliveryOtp}` : ''}`
          : o.status === 'out_for_delivery' && o.deliveryOtp
            ? `On the way · delivery code ${o.deliveryOtp}`
            : o.status === 'returned' && num(o.cancellation?.refundAmount) > 0
              ? `Returned · ${rupees(o.cancellation?.refundAmount)} refunded`
              : o.status === 'cancelled' || o.status === 'returned' || o.status === 'pending_payment'
                ? `Ordered ${at ? date(at) : '—'}`
                : isDelayed(o)
                  ? `Running late · was due ${deliveryWindow(o.deliverySlot)}`
                  : `${isPickup(o) ? 'Collect' : 'Arriving'} ${deliveryWindow(o.deliverySlot)}`
  const again = o.status === 'delivered' ? 'Reorder' : !live ? 'Order again' : null
  const href = `/my/orders/${encodeURIComponent(o.code)}`
  return (
    <article className="group relative min-w-0 overflow-hidden rounded-card bg-white shadow-tile transition-all focus-within:outline-2 focus-within:outline-brand-600 hover:-translate-y-0.5 hover:shadow-card">
      <div className="flex items-start gap-4 p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600">
          <Pill className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-display text-body-lg font-bold text-ink-900">
              {/* The whole card opens the order; the buttons sit above this link. */}
              <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none">
                {count} {count === 1 ? 'medicine' : 'medicines'}
              </Link>
            </p>
            {orderBadge(o)}
          </div>
          <p className="mt-0.5 truncate text-body-sm text-ink-500">{names}</p>
          <p className="tnum mt-1 text-caption text-ink-400">{o.code}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-ink-50 bg-ink-50/50 px-5 py-3">
        {live ? <Clock className="size-4 shrink-0 text-brand-600" /> : <Check className="size-4 shrink-0 text-vital-600" />}
        <span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink-800">{when}</span>
        <span className="tnum text-body-sm font-bold text-ink-900">{rupees(o.bill.total)}</span>
        {again ? (
          <span className="relative z-10">
            <OrderAgainButton lines={o.lines} label={again} />
          </span>
        ) : null}
        <ChevronRight className="size-4 shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </div>
    </article>
  )
}

