'use client'
import { AlertTriangle, Bike, Check, CreditCard, MapPin, Package, Phone, ReceiptIndianRupee, UserRound, Wallet, type LucideIcon } from 'lucide-react'
import { statusLabel } from '@/components/data/primitives'
import { date, dateTime, humanize, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { PortalOrder } from '@/services/portal/pharmacy'

/* ------------------------------------------------------------------ section card */

/** The page's card: an icon tile, a title and an optional line under it, actions on the right. */
export function Section({ icon: Icon, title, description, actions, children, className, bodyClassName }: { icon?: LucideIcon; title: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn('overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100', className)}>
      <header className="flex items-center gap-3 border-b border-ink-50 px-5 py-3.5">
        {Icon ? (
          <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600 ring-1 ring-brand-100 ring-inset">
            <Icon className="size-[18px]" aria-hidden />
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-title-sm font-bold text-ink-900">{title}</h2>
          {description ? <p className="truncate text-caption text-ink-500">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
      </header>
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  )
}

/* ------------------------------------------------------------------ hero */

type StepState = 'done' | 'current' | 'todo' | 'failed'

/** The order's way through the store, as a horizontal stepper (the vertical timeline keeps the detail). */
function stepsOf(order: PortalOrder): { label: string; at: string | null; state: StepState }[] {
  const t = order.ops.timeline
  const s = order.status
  const order5 = ['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivered']
  const reached = Math.max(0, order5.indexOf(s))
  // Older orders have no timeline: fall back to the status reached.
  const at = (v: string | null, i: number) => v ?? (i <= reached && order5.includes(s) ? '' : null)
  const steps: { label: string; at: string | null; state: StepState }[] = [
    { label: 'Placed', at: order.placedAt, state: 'done' },
    { label: 'Accepted', at: at(t.acceptedAt ?? (order.ops.accepted ? t.assignedAt : null), 1), state: 'todo' },
    { label: 'Packed', at: at(t.packedAt, 2), state: 'todo' },
    { label: 'Out for delivery', at: at(t.dispatchedAt, 3), state: 'todo' },
    { label: s === 'cancelled' ? 'Cancelled' : s === 'returned' ? 'Returned' : s === 'delivery_failed' ? 'Delivery failed' : 'Delivered', at: t.deliveredAt, state: 'todo' },
  ]
  for (const x of steps) if (x.at !== null) x.state = 'done'
  if (['cancelled', 'returned', 'delivery_failed'].includes(s)) steps[4].state = 'failed'
  else if (s !== 'delivered') {
    const first = steps.findIndex((x) => x.state === 'todo')
    if (first >= 0) steps[first].state = 'current'
  }
  return steps
}

function Stepper({ order }: { order: PortalOrder }) {
  const steps = stepsOf(order)
  const current = steps.findIndex((x) => x.state === 'current')
  return (
    <ol className="grid grid-cols-5" aria-label={`Order progress${current >= 0 ? `: ${steps[current].label}` : ''}`}>
      {steps.map((x, i) => (
        <li key={x.label} className="relative flex flex-col items-center px-1 text-center" aria-current={x.state === 'current' ? 'step' : undefined}>
          {i > 0 ? <span className={cn('absolute top-[15px] right-1/2 left-[-50%] h-[3px] rounded-full', x.state === 'todo' ? 'bg-ink-100' : x.state === 'failed' ? 'bg-critical-200' : 'bg-vital-500')} aria-hidden /> : null}
          <span
            className={cn(
              'relative z-[1] grid size-8 place-items-center rounded-full ring-4 ring-white transition-colors',
              x.state === 'done' && 'bg-vital-600 text-white',
              x.state === 'current' && 'bg-brand-600 text-white shadow-[0_0_0_6px_rgba(0,104,200,0.12)]',
              x.state === 'failed' && 'bg-critical-600 text-white',
              x.state === 'todo' && 'bg-ink-100 text-ink-400',
            )}
            aria-hidden
          >
            {x.state === 'done' ? <Check className="size-4" strokeWidth={3} /> : x.state === 'failed' ? <AlertTriangle className="size-4" /> : x.state === 'current' ? <span className="size-2 animate-pulse rounded-full bg-white" /> : <span className="text-[11px] font-bold">{i + 1}</span>}
          </span>
          <span className={cn('mt-2 text-caption leading-tight', x.state === 'todo' ? 'text-ink-400' : x.state === 'failed' ? 'font-semibold text-critical-700' : 'font-semibold text-ink-800')}>{x.label}</span>
          <span className="tnum mt-0.5 hidden text-[11px] text-ink-400 sm:block">{x.at ? dateTime(x.at) : x.state === 'current' ? 'In progress' : ' '}</span>
        </li>
      ))}
    </ol>
  )
}

function Fact({ icon: Icon, label, value, hint, tone }: { icon: LucideIcon; label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'good' | 'warn' }) {
  return (
    <div className="flex min-w-0 items-start gap-3 px-5 py-4">
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-tile', tone === 'good' ? 'bg-vital-50 text-vital-700' : tone === 'warn' ? 'bg-caution-50 text-caution-700' : 'bg-ink-50 text-ink-500')}>
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold tracking-[.06em] text-ink-400 uppercase">{label}</p>
        <p className="tnum truncate font-display text-[17px] leading-6 font-bold text-ink-900">{value}</p>
        {hint ? <p className="truncate text-caption text-ink-500">{hint}</p> : null}
      </div>
    </div>
  )
}

/** The order at a glance: code, status, when and who, the next actions, the stepper and the key figures. */
export function OrderHero({ order, status, sla, actions, store }: { order: PortalOrder; status: React.ReactNode; sla?: React.ReactNode; actions?: React.ReactNode; store?: string | null }) {
  const units = order.lines.reduce((n, l) => n + l.qty, 0)
  const cod = order.paymentMethod === 'cod'
  const paid = order.paymentStatus === 'paid'
  const terminal = ['cancelled', 'returned'].includes(order.status)
  return (
    <section className="mb-5 overflow-hidden rounded-card bg-white shadow-card ring-1 ring-ink-100">
      <div className={cn('h-1.5 bg-gradient-to-r', terminal ? 'from-ink-300 to-ink-400' : order.status === 'delivered' ? 'from-vital-500 to-vital-600' : order.status === 'delivery_failed' ? 'from-critical-500 to-caution-500' : 'from-brand-500 via-brand-600 to-brand-800')} aria-hidden />
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-5">
        <div className="flex min-w-0 items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-tile bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-tile">
            <Package className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="tnum font-display text-[26px] leading-8 font-extrabold tracking-tight text-ink-900">{order.id}</h1>
              {status}
              {sla}
            </div>
            <p className="mt-1 text-body-sm text-ink-500">
              Placed {dateTime(order.placedAt)}
              {store ? <> · {store}</> : null}
              {order.deliveredAt ? <> · Delivered {dateTime(order.deliveredAt)}</> : null}
            </p>
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div> : null}
      </div>

      {!terminal ? (
        <div className="px-6 pt-6 pb-5">
          <Stepper order={order} />
        </div>
      ) : (
        <div className="mx-6 mt-5 mb-5 rounded-tile bg-ink-50 px-4 py-3 text-body-sm text-ink-700">
          {statusLabel(order.status)}
          {order.cancelReason ? <span className="text-ink-500"> · {order.cancelReason}</span> : null}
        </div>
      )}

      <div className="grid grid-cols-2 divide-ink-50 border-t border-ink-50 bg-ink-50/30 lg:grid-cols-4 lg:divide-x">
        <Fact icon={ReceiptIndianRupee} label="Order value" value={rupee(order.total)} hint={order.memberSaving ? `KDC+ Plus saved ${rupee(order.memberSaving)}` : order.delivery ? `incl. ${rupee(order.delivery)} delivery` : 'Free delivery'} />
        <Fact icon={Package} label="Items" value={`${order.lines.length} ${order.lines.length === 1 ? 'medicine' : 'medicines'}`} hint={`${units} ${units === 1 ? 'unit' : 'units'} to pack`} />
        <Fact
          icon={cod ? Wallet : CreditCard}
          label="Payment"
          value={cod ? 'Cash on delivery' : order.paymentMethod ? 'Paid online' : '—'}
          hint={order.paymentStatus ? humanize(order.paymentStatus) : undefined}
          tone={paid ? 'good' : cod ? 'warn' : undefined}
        />
        <Fact icon={Bike} label={order.deliveredAt ? 'Delivered' : 'Delivery slot'} value={order.deliveredAt ? date(order.deliveredAt) : (order.deliverySlot ?? '—')} hint={order.rider ? `Rider: ${order.rider}` : 'No rider yet'} tone={order.deliveredAt ? 'good' : undefined} />
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ items */

/** The order's lines as a table: medicine, the batches packed (with expiry), tax, quantity and amount; the bill under it. */
export function ItemsTable({ order }: { order: PortalOrder }) {
  return (
    <>
      <div className="-mx-5 -mt-5 overflow-x-auto">
        <table className="w-full min-w-[620px] text-body-sm">
          <thead>
            <tr className="border-b border-ink-50 bg-ink-50/50 text-left text-[11px] font-semibold tracking-[.06em] text-ink-400 uppercase">
              <th className="px-5 py-2.5 font-semibold">Medicine</th>
              <th className="px-3 py-2.5 font-semibold">Batch · expiry</th>
              <th className="px-3 py-2.5 font-semibold">HSN · GST</th>
              <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
              <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
              <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-50">
            {order.lines.map((l, i) => {
              const allocated = (l.batches ?? []).reduce((t, b) => t + b.qty, 0)
              return (
                <tr key={(l.itemId ?? l.medicineId) + i} className="align-top transition-colors hover:bg-brand-50/30">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-ink-900">{l.name}</p>
                  </td>
                  <td className="px-3 py-3">
                    {l.batches?.length ? (
                      <div className="flex flex-col gap-1">
                        {l.batches.map((b, k) => (
                          <span key={(b.batchId ?? b.batchNo) + k} className="tnum inline-flex w-fit items-center gap-1.5 rounded-chip bg-ink-50 px-2 py-0.5 text-caption whitespace-nowrap text-ink-700 ring-1 ring-ink-100 ring-inset">
                            <span className="font-semibold">{b.batchNo}</span>
                            <span className="text-ink-400">exp {b.expiryDate ? date(b.expiryDate) : '—'}</span>
                            {l.batches!.length > 1 ? <span className="text-ink-500">× {b.qty}</span> : null}
                          </span>
                        ))}
                        {allocated !== l.qty ? <span className="w-fit rounded-chip bg-caution-50 px-2 py-0.5 text-caption text-caution-700">{allocated} of {l.qty} allocated</span> : null}
                      </div>
                    ) : (
                      <span className="text-caption text-ink-400">Not allocated yet</span>
                    )}
                  </td>
                  <td className="tnum px-3 py-3 text-caption text-ink-500">
                    {l.hsnCode ?? '—'}
                    {l.gstRate !== null && l.gstRate !== undefined ? <span className="ml-1.5 rounded-chip bg-brand-50 px-1.5 py-0.5 font-semibold text-brand-700">{l.gstRate}%</span> : null}
                  </td>
                  <td className="tnum px-3 py-3 text-right font-semibold text-ink-800">{l.qty}</td>
                  <td className="tnum px-3 py-3 text-right text-ink-500">{rupee(l.price)}</td>
                  <td className="tnum px-5 py-3 text-right font-semibold text-ink-900">{rupee(l.price * l.qty)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <dl className="tnum mt-4 ml-auto max-w-xs space-y-1.5 text-body-sm">
        <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd className="text-ink-800">{rupee(order.subtotal)}</dd></div>
        {order.memberSaving ? <div className="flex justify-between"><dt className="text-ink-500">KDC+ Plus saving</dt><dd className="text-vital-700">−{rupee(order.memberSaving)}</dd></div> : null}
        <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd className="text-ink-800">{order.delivery ? rupee(order.delivery) : 'Free'}</dd></div>
        <div className="mt-2 flex items-baseline justify-between border-t border-dashed border-ink-100 pt-2.5">
          <dt className="font-semibold text-ink-900">Total</dt>
          <dd className="font-display text-[22px] leading-7 font-extrabold text-ink-900">{rupee(order.total)}</dd>
        </div>
      </dl>
    </>
  )
}

/* ------------------------------------------------------------------ activity */

/** Everything that happened to the order, newest first, with who/why where the server says. */
export function ActivityFeed({ history }: { history: PortalOrder['history'] }) {
  const rows = [...history].reverse()
  return (
    <ol className="relative">
      {rows.map((h, i) => (
        <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
          {i < rows.length - 1 ? <span className="absolute top-3 left-[5px] h-full w-px bg-ink-100" aria-hidden /> : null}
          <span className={cn('relative z-[1] mt-1.5 size-[11px] shrink-0 rounded-full ring-[3px] ring-white', i === 0 ? 'bg-brand-600' : 'bg-ink-300')} aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-body-sm font-semibold text-ink-800">{statusLabel(h.to)}</span>
              <span className="tnum text-caption text-ink-400">{dateTime(h.at)}</span>
            </div>
            {h.reason ? <p className="mt-0.5 text-caption text-ink-500">{h.reason}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

/* ------------------------------------------------------------------ patient & delivery */

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold tracking-[.06em] text-ink-400 uppercase">{label}</p>
        <div className="text-body-sm text-ink-800">{children}</div>
      </div>
    </div>
  )
}

/** Who it's for, where it goes, when, and who's taking it. */
/** `mobile`: what to show for the patient's own mobile instead of a plain link (the admin's audited reveal of a masked number). */
export function PatientCard({ order, mobile }: { order: PortalOrder; mobile?: React.ReactNode }) {
  const initials = order.patientName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
  return (
    <>
      <div className="flex items-center gap-3 pb-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 font-display text-body-sm font-bold text-white">{initials || <UserRound className="size-5" />}</span>
        <div className="min-w-0">
          <p className="truncate font-display text-title-sm font-bold text-ink-900">{order.patientName}</p>
          <p className="text-caption text-ink-500">{order.rxRequired ? (order.rxVerified ? 'Prescription verified' : 'Prescription to verify') : 'No prescription needed'}</p>
        </div>
      </div>
      <div className="divide-y divide-ink-50 border-t border-ink-50">
        <Row icon={Phone} label="Patient mobile">
          {mobile}
          {[mobile ? undefined : order.patientMobile, order.patientPhone].filter((n, i, all): n is string => Boolean(n) && all.indexOf(n) === i).map((n, i) => (
            <span key={n}>
              {i || mobile ? <span className="text-ink-400"> · delivery contact </span> : null}
              <a href={`tel:+91${n}`} className="tnum font-semibold text-brand-700 hover:underline">
                +91 {n}
              </a>
            </span>
          ))}
          {mobile || order.patientMobile || order.patientPhone ? null : '—'}
        </Row>
        {order.fulfilment === 'pickup' ? <Row icon={MapPin} label="Collects at">Your store (patient lives at {order.address || '—'})</Row> : <Row icon={MapPin} label="Deliver to">{order.address || '—'}</Row>}
        <Row icon={Bike} label="Delivery slot">{order.deliverySlot ?? '—'}</Row>
        <Row icon={Phone} label="Rider">
          {order.rider ? (
            <>
              {order.rider}
              {order.riderMobile ? <span className="tnum text-ink-500"> · +91 {order.riderMobile}</span> : null}
            </>
          ) : (
            <span className="text-ink-400">Not assigned</span>
          )}
        </Row>
      </div>
    </>
  )
}
