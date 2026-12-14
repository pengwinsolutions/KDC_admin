'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { BadgeCheck, Bike, CheckCircle2, Clock4, MapPin, PackageCheck, PackageX, RotateCcw, ScanLine, Warehouse } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { MAX_DELIVERY_ATTEMPTS, failureLabel, getBoard, isFleet, type BoardStatus } from '@/services/portal/delivery'
import { portalOrderOf, type PortalOrder } from '@/services/portal/pharmacy'
import { CountTabs, useUrlSync } from '../kdc-store/ui'
import { pickUpByCode, wave2Actions } from './delivery-actions'
import { CodeState, OrderStatusBadge, RiderLine } from './order-wave2'
import { useStoreCaps, useStoreScope } from './store-scope'

export const BOARD_TABS: BoardStatus[] = ['packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'returned']
const TAB_LABEL: Record<BoardStatus, string> = { packed: 'To send out', out_for_delivery: 'Out for delivery', delivery_failed: 'Failed', delivered: 'Delivered', returned: 'Returned' }
const PAGE = 50

/**
 * The delivery board: packed orders to send out (choose the rider), orders out for
 * delivery (deliver with the patient's code, or record a failed attempt), failed ones
 * (send out again or return to store). A rider limited to their own deliveries
 * (delivery.own_only) gets the same board for their orders only, laid out for a phone.
 */
export function DeliveriesScreen({ initialStatus, initialScope }: { initialStatus?: BoardStatus; initialScope?: 'mine' | 'all' }) {
  const caps = useStoreCaps()
  // The KDC+ Store (Wave 3) has this board too, at /admin/store: no riders of its own, so no All / Mine.
  const { apiBase } = useStoreScope()
  const rider = caps.ownDeliveries
  const sync = useUrlSync()
  const [status, setStatusState] = useState<BoardStatus>(initialStatus ?? (rider ? 'out_for_delivery' : 'packed'))
  const [scope, setScopeState] = useState<'mine' | 'all'>(rider ? 'mine' : (initialScope ?? 'all'))
  const [limit, setLimit] = useState(PAGE)
  const [signal, reload] = useReloader()
  const fetchBoard = useCallback(() => getBoard({ status, scope, limit }, apiBase).then((b) => ({ ...b, rows: b.rows.map(portalOrderOf) })), [status, scope, limit, apiBase])
  const board = useResource(fetchBoard, `${status}:${scope}:${limit}:${signal}`)
  const w2 = wave2Actions(() => reload(), { base: apiBase })
  const setStatus = (s: BoardStatus) => {
    setStatusState(s)
    setLimit(PAGE)
    sync({ status: s, page: null })
  }
  const setScope = (s: 'mine' | 'all') => {
    setScopeState(s)
    sync({ scope: s === 'all' ? null : s })
  }

  const counts = board.data?.counts
  const tabs = BOARD_TABS.filter((t) => !rider || t !== 'returned').map((t) => ({ key: t, label: TAB_LABEL[t], count: t in (counts ?? {}) ? (counts as Record<string, number>)[t] : undefined, tone: t === 'delivery_failed' ? ('alert' as const) : t === 'packed' ? ('warn' as const) : undefined }))
  const rows = board.data?.rows ?? []
  return (
    <>
      <PageHeader
        title={rider ? 'My deliveries' : 'Deliveries'}
        description={rider ? 'Orders you are taking to patients. At the door, ask for the 4-digit delivery code.' : 'Send packed orders out with a rider, deliver against the patient’s code, and handle failed attempts.'}
        actions={
          !rider && caps.ownRiders ? (
            <div role="group" aria-label="Whose deliveries" className="inline-flex rounded-chip bg-white p-0.5 ring-1 ring-ink-100 ring-inset">
              {(['all', 'mine'] as const).map((k) => (
                <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)} className={cn('h-8 rounded-[6px] px-3 text-caption font-medium', scope === k ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-ink-50')}>
                  {k === 'all' ? 'All riders' : 'Mine'}
                </button>
              ))}
            </div>
          ) : null
        }
      />
      {rider && caps.deliveryEdit ? <PickUp onDone={() => (status === 'out_for_delivery' ? reload() : setStatus('out_for_delivery'))} /> : null}
      <CountTabs<BoardStatus> label="Delivery status" value={status} onChange={setStatus} tabs={tabs} />
      {board.error ? (
        <ErrorState message={board.error} onRetry={board.reload} />
      ) : !board.data ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy>
          {Array.from({ length: 3 }, (_, i) => <div key={i} className="h-44 animate-pulse rounded-card bg-white shadow-tile" />)}
        </div>
      ) : !rows.length ? (
        <div className="rounded-card bg-white shadow-tile">
          <EmptyState title={EMPTY[status].title} body={rider ? EMPTY[status].rider : EMPTY[status].body} />
        </div>
      ) : (
        <>
          <ul className={cn('grid gap-3', rider ? 'mx-auto max-w-xl' : 'md:grid-cols-2 xl:grid-cols-3')}>
            {rows.map((o) => (
              <DeliveryCard key={o.id} order={o} rider={rider} w2={w2} />
            ))}
          </ul>
          {board.data.total > rows.length ? (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={() => setLimit((l) => Math.min(100, l + PAGE))} disabled={limit >= 100}>
                {limit >= 100 ? `Showing the first 100 of ${board.data.total}` : `Show more (${board.data.total - rows.length} more)`}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </>
  )
}

const EMPTY: Record<BoardStatus, { title: string; body: string; rider: string }> = {
  packed: { title: 'Nothing to send out', body: 'Packed orders waiting for a rider appear here.', rider: 'Packed orders assigned to you appear here.' },
  out_for_delivery: { title: 'Nothing out for delivery', body: 'Orders on their way to patients appear here.', rider: 'Orders you’re taking out appear here. Pick one up with its code above.' },
  delivery_failed: { title: 'No failed deliveries', body: 'Orders whose delivery attempt failed appear here, to send out again or return.', rider: 'Deliveries you couldn’t complete appear here.' },
  delivered: { title: 'Nothing delivered yet', body: 'Delivered orders appear here.', rider: 'Orders you delivered appear here.' },
  returned: { title: 'No returns', body: 'Orders returned to the store after failed deliveries appear here.', rider: '' },
}

/** A rider limited to their own deliveries takes a packed order by its code (from the packing slip). */
function PickUp({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (code.trim().length < 4) return
    setBusy(true)
    try {
      await pickUpByCode(code)
      setCode('')
      onDone()
    } catch {
      // act() toasted it.
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="mx-auto mb-4 flex max-w-xl gap-2 rounded-card bg-white p-3 shadow-tile">
      <label htmlFor="pickup-code" className="sr-only">Order code</label>
      <div className="relative flex-1">
        <ScanLine className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-300" aria-hidden />
        <Input id="pickup-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Order code" className="h-12 pl-10 text-body" autoComplete="off" autoCapitalize="characters" />
      </div>
      <Button type="submit" size="lg" className="h-12" disabled={busy || code.trim().length < 4}>
        <Bike />
        {busy ? 'Taking…' : 'Take it out'}
      </Button>
    </form>
  )
}

function DeliveryCard({ order: o, rider, w2 }: { order: PortalOrder; rider: boolean; w2: ReturnType<typeof wave2Actions> }) {
  const caps = useStoreCaps()
  const { href } = useStoreScope()
  const ops = o.ops
  const lastFail = [...ops.deliveryAttempts].reverse().find((a) => a.outcome === 'failed')
  const cod = o.paymentMethod === 'cod'
  const big = rider ? 'lg' : 'md'
  const s = o.status
  return (
    <li className="flex flex-col rounded-card bg-white shadow-tile">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <Link href={href(`/orders/${encodeURIComponent(o.id)}`)} className="tnum font-display text-[15px] font-bold text-ink-900 hover:underline">{o.id}</Link>
          <p className="truncate text-body-sm text-ink-700">{o.patientName}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <OrderStatusBadge status={s} />
          {cod ? <span className="tnum rounded-chip bg-gold-100 px-2 text-caption leading-[22px] font-semibold text-gold-700">COD {rupee(o.total)}</span> : <span className="text-caption text-ink-400">Prepaid</span>}
        </div>
      </div>
      <dl className="space-y-1.5 px-4 pt-3 pb-3 text-body-sm">
        <div className="flex gap-2">
          <dt className="sr-only">Address</dt>
          <MapPin className="mt-0.5 size-4 shrink-0 text-ink-300" aria-hidden />
          <dd className="text-ink-700">{o.address || '—'}</dd>
        </div>
        {o.deliverySlot ? (
          <div className="flex gap-2">
            <dt className="sr-only">Delivery slot</dt>
            <Clock4 className="mt-0.5 size-4 shrink-0 text-ink-300" aria-hidden />
            <dd className="text-ink-700">{o.deliverySlot}</dd>
          </div>
        ) : null}
        {ops.rider && !rider ? (
          <div className="flex gap-2">
            <dt className="sr-only">Rider</dt>
            <Bike className="mt-0.5 size-4 shrink-0 text-ink-300" aria-hidden />
            <dd className="min-w-0"><RiderLine ops={ops} status={s} /></dd>
          </div>
        ) : null}
        {ops.delivery.attempts ? <p className="text-caption text-ink-400">Attempt {ops.delivery.attempts} of {MAX_DELIVERY_ATTEMPTS}{ops.timeline.dispatchedAt && s === 'out_for_delivery' ? ` · out since ${dateTime(ops.timeline.dispatchedAt)}` : ''}</p> : null}
        {s === 'delivery_failed' && lastFail ? <p className="text-body-sm text-critical-700">{failureLabel(lastFail.failureReason)}{lastFail.note ? <span className="text-ink-500"> · “{lastFail.note}”</span> : null}</p> : null}
        {s === 'delivered' ? <p className="text-caption text-ink-400">Delivered {dateTime(ops.timeline.deliveredAt ?? o.deliveredAt)}{ops.delivery.deliveredTo ? ` · to ${ops.delivery.deliveredTo}` : ''}{ops.cash ? (ops.cash.heldBy === 'kdc_agent' ? ' · cash held by the KDC+ agent' : ops.cash.handedIn ? ' · cash handed in' : ' · cash not handed in') : ''}</p> : null}
      </dl>
      {s === 'out_for_delivery' && !isFleet(ops) ? <div className="px-4 pb-3"><CodeState ops={ops} status={s} /></div> : null}
      <Actions o={o} rider={rider} size={big} w2={w2} caps={caps} />
    </li>
  )
}

function Actions({ o, rider, size, w2, caps }: { o: PortalOrder; rider: boolean; size: 'md' | 'lg'; w2: ReturnType<typeof wave2Actions>; caps: ReturnType<typeof useStoreCaps> }) {
  const s = o.status
  const ops = o.ops
  const buttons: React.ReactNode[] = []
  if (caps.deliveryEdit && s === 'packed' && (!rider || ops.riderStaffId === null)) buttons.push(<Button key="d" size={size} className="flex-1" onClick={() => w2.dispatch(o, rider)}><Bike />{rider ? 'Take it out' : 'Assign rider & send out'}</Button>)
  const fleet = isFleet(ops)
  if (s === 'out_for_delivery' && fleet) {
    return (
      <div className="mt-auto border-t border-ink-50 px-4 py-3">
        <div className="flex items-start gap-2 text-caption text-ink-500">
          <BadgeCheck className="mt-0.5 size-4 shrink-0 text-vital-600" aria-hidden />
          <span>The KDC+ agent records the delivery in their app.{ops.delivery.codeLocked ? ' The delivery code is locked: KDC+ resets it.' : ' Or complete it here with the patient’s delivery code.'}</span>
        </div>
        {caps.deliveryEdit && !ops.delivery.codeLocked ? (
          <Button size={size} variant="success" className="mt-2 w-full" onClick={() => w2.deliver(o)}><CheckCircle2 />Deliver with code</Button>
        ) : null}
      </div>
    )
  }
  if (caps.deliveryEdit && s === 'out_for_delivery') {
    // A pickup waits at the counter: never a failed delivery (that would send it out as a home delivery).
    if (o.fulfilment === 'pickup') buttons.push(<Button key="f" size={size} variant="secondary" className="flex-1" onClick={() => w2.notCollected(o)}><PackageX />Not collected</Button>)
    else buttons.push(<Button key="f" size={size} variant="secondary" className="flex-1" onClick={() => w2.failed(o)}><PackageX />Couldn’t deliver</Button>)
    if (!ops.delivery.codeLocked) buttons.push(<Button key="v" size={size} variant="success" className="flex-1" onClick={() => w2.deliver(o)}><CheckCircle2 />Deliver</Button>)
  }
  if (s === 'delivery_failed') {
    if (caps.deliveryApprove) buttons.push(<Button key="r" size={size} variant="destructive-soft" className="flex-1" onClick={() => w2.returnToStore(o)}><Warehouse />Return to store</Button>)
    if (caps.deliveryEdit && ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS) buttons.push(<Button key="a" size={size} className="flex-1" onClick={() => w2.reattempt(o, rider)}><RotateCcw />Send out again</Button>)
    if (!caps.deliveryApprove && ops.delivery.attempts >= MAX_DELIVERY_ATTEMPTS) buttons.push(<p key="n" className="text-caption text-ink-500">All attempts used. A manager returns it to the store.</p>)
    if (fleet) buttons.push(<p key="b" className="w-full text-caption text-ink-500">The KDC+ agent brings the parcel back: record the return when it’s here, or send it out again.</p>)
  }
  if (!buttons.length) {
    if (s !== 'delivered' && s !== 'returned') return null
    return (
      <div className="mt-auto flex items-center gap-2 border-t border-ink-50 px-4 py-3 text-caption text-ink-500">
        <PackageCheck className="size-4 text-ink-300" aria-hidden />
        {s === 'delivered' ? 'Delivered' : 'Back in stock'}
      </div>
    )
  }
  return <div className="mt-auto flex flex-wrap gap-2 border-t border-ink-50 px-4 py-3">{buttons}</div>
}
