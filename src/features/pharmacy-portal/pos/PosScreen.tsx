'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, CircleAlert, CreditCard, Minus, Plus, Printer, ReceiptText, ScanLine, Search, Smartphone, Trash2, Wallet, X } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count, date, rupee, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { printPdf } from '@/services/portal/documents'
import { PAYMENT_LABEL, PORTAL_POS, STORE_POS, type PaymentMode, type PosMedicine, type Sale } from '@/services/portal/pos'
import { confirmAction } from '@/store/overlay.store'
import { can as sessionCan, useSessionStore } from '@/store/session.store'
import { CountTabs, rupee2 } from '../../kdc-store/ui'
import { useCan } from '../settings/shared'
import { useStoreScope } from '../store-scope'

interface CartLine {
  med: PosMedicine
  qty: number
  /** null: earliest expiry first. */
  batchId: number | null
}

type Tab = 'bill' | 'today'
const MODES: { mode: PaymentMode; icon: React.ComponentType<{ className?: string }> }[] = [
  { mode: 'cash', icon: Banknote },
  { mode: 'upi', icon: Smartphone },
  { mode: 'card', icon: CreditCard },
  { mode: 'other', icon: Wallet },
]
const REGISTER = new Set(['H1', 'X'])
const todayIso = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 64)
const r2 = (n: number) => Math.round(n * 100) / 100
const DISCOUNT_OVER = 'The discount can’t be more than the bill'

/** What a cart line costs, batch by batch as the server will take it (earliest expiry first, or the chosen batch). */
function priceOf(l: CartLine) {
  const from = l.batchId ? l.med.batches.filter((b) => b.id === l.batchId) : l.med.batches
  let need = l.qty
  let amount = 0
  for (const b of from) {
    const take = Math.min(need, b.available)
    amount += take * b.price
    need -= take
    if (!need) break
  }
  const max = from.reduce((t, b) => t + b.available, 0)
  return { amount: r2(amount + need * l.med.price), short: need > 0, max }
}

/**
 * Counter billing (POS): bill walk-in customers from the store's own stock. Search or scan,
 * set quantities, take payment, print the GST invoice. Prescription medicines ask for the
 * doctor; Schedule H1/X also for the patient (the register). Today's bills, takings by
 * payment mode, and voids (this month’s bills) are on the second tab.
 */
export function PosScreen() {
  const { kind } = useStoreScope()
  const pos = kind === 'admin' ? STORE_POS : PORTAL_POS
  const portalCan = useCan()
  const owner = useSessionStore((s) => s.session?.pharmacyRole === 'owner')
  const canBill = kind === 'admin' ? sessionCan('pharmacy.edit') : portalCan('billing.edit')
  const canView = kind === 'admin' ? sessionCan('pharmacy.view') : portalCan('billing.view')
  const canVoid = kind === 'admin' ? sessionCan('pharmacy.approve') : canBill && (owner || portalCan('orders.approve'))
  const [tab, setTab] = useState<Tab>(canBill ? 'bill' : 'today')
  const [tick, setTick] = useState(0)
  const fetchSummary = useCallback(() => pos.summary(), [pos])
  const summary = useResource(fetchSummary, String(tick), { keepOnError: true })

  if (!canView && !canBill) {
    return (
      <>
        <PageHeader title="Counter billing" />
        <Panel>
          <EmptyState title="You can’t use the counter" body="Billing needs the Billing permission. Ask the store owner." />
        </Panel>
      </>
    )
  }
  const s = summary.data
  return (
    <>
      <PageHeader
        title="Counter billing"
        description="Bill walk-in customers from your shelf stock. Every bill is a GST invoice in your series and takes stock earliest-expiry first."
        actions={
          s ? (
            <div className="tnum rounded-chip bg-white px-3 py-1.5 text-caption text-ink-600 shadow-tile">
              Today: <span className="font-semibold text-ink-900">{rupee2(s.total)}</span> · {count(s.bills)} bill{s.bills === 1 ? '' : 's'}
            </div>
          ) : undefined
        }
      />
      <div className="mb-4">
        <CountTabs<Tab> label="Counter" value={tab} onChange={setTab} tabs={[...(canBill ? [{ key: 'bill' as const, label: 'New bill' }] : []), { key: 'today', label: 'Bills', count: s?.bills ?? null }]} />
      </div>
      {tab === 'bill' && canBill ? <NewBill pos={pos} onSold={() => setTick((n) => n + 1)} /> : <Bills pos={pos} canVoid={canVoid} tick={tick} onChange={() => setTick((n) => n + 1)} />}
    </>
  )
}

/* ------------------------------------------------------------------ new bill */

function NewBill({ pos, onSold }: { pos: typeof PORTAL_POS; onSold: () => void }) {
  const [cart, setCart] = useState<CartLine[]>([])
  const [q, setQ] = useState('')
  const [results, setResults] = useState<PosMedicine[]>([])
  const [active, setActive] = useState(0)
  const [searching, setSearching] = useState(false)
  const [customer, setCustomer] = useState({ phone: '', name: '', address: '' })
  const [rx, setRx] = useState({ doctor: '', regNo: '', date: '' })
  const [discount, setDiscount] = useState('')
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [tendered, setTendered] = useState('')
  const [payRef, setPayRef] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Sale | null>(null)
  const key = useRef(newKey())
  const search = useRef<HTMLInputElement>(null)
  const seq = useRef(0)

  // Search as you type (and a scanner's code + Enter adds the exact match at once).
  useEffect(() => {
    const term = q.trim()
    if (!term) return
    const n = ++seq.current
    const t = setTimeout(() => {
      pos.search(term).then(
        (rows) => n === seq.current && (setResults(rows), setActive(0), setSearching(false)),
        (e) => n === seq.current && (setSearching(false), toast.error(errorText(e))),
      )
    }, 220)
    return () => clearTimeout(t)
  }, [q, pos])

  // F2: back to the search box from anywhere; Ctrl/⌘+Enter: charge.
  const charge = useRef<() => void>(() => undefined)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault()
        search.current?.focus()
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        charge.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const add = (m: PosMedicine) => {
    if (m.available <= 0) {
      toast.error(`${m.name} is out of stock here`)
      return
    }
    setCart((c) => {
      const at = c.findIndex((l) => l.med.code === m.code && l.batchId === null)
      if (at >= 0) return c.map((l, i) => (i === at ? { ...l, med: m, qty: Math.min(l.qty + 1, m.available) } : l))
      return [...c, { med: m, qty: 1, batchId: null }]
    })
    setQ('')
    setResults([])
    setSearching(false)
    search.current?.focus()
  }
  const setLine = (i: number, patch: Partial<CartLine>) => setCart((c) => c.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const remove = (i: number) => setCart((c) => c.filter((_, j) => j !== i))

  const priced = cart.map((l) => ({ l, ...priceOf(l) }))
  const subtotal = r2(priced.reduce((t, x) => t + x.amount, 0))
  const discAsked = Number(discount) || 0
  const overDiscount = discAsked > subtotal
  const disc = Math.min(discAsked, subtotal)
  const total = r2(subtotal - disc)
  const gst = r2(priced.reduce((t, x) => t + (subtotal ? (x.amount - (disc * x.amount) / subtotal) * (x.l.med.gstRate / (100 + x.l.med.gstRate)) : 0), 0))
  const needsRx = cart.some((l) => l.med.rxRequired)
  const register = cart.some((l) => REGISTER.has(l.med.schedule ?? ''))
  const cash = Number(tendered) || 0
  const change = mode === 'cash' && tendered ? r2(cash - total) : null
  const short = priced.some((x) => x.short)
  /** Editing a field clears its error (it is checked again on Charge). */
  const clearError = (k: string) => setErrors((e) => (k in e ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k)) : e))

  const reset = () => {
    setCart([])
    setCustomer({ phone: '', name: '', address: '' })
    setRx({ doctor: '', regNo: '', date: '' })
    setDiscount('')
    setTendered('')
    setPayRef('')
    setMode('cash')
    setErrors({})
    key.current = newKey()
  }

  const submit = async () => {
    if (!cart.length || busy) return
    const local: Record<string, string> = {}
    if (needsRx && !rx.doctor.trim()) local.prescriberName = 'Enter the prescribing doctor'
    if (register) {
      if (!customer.name.trim()) local.customerName = 'Needed for the Schedule H1/X register'
      if (!/^[6-9]\d{9}$/.test(customer.phone)) local.customerPhone = 'Needed for the Schedule H1/X register'
      if (!rx.regNo.trim()) local.prescriberRegNo = 'Needed for the Schedule H1/X register'
    } else if (customer.phone && !/^[6-9]\d{9}$/.test(customer.phone)) local.customerPhone = 'Enter a valid 10-digit mobile number starting with 6–9'
    if (overDiscount) local.discount = DISCOUNT_OVER
    if (mode === 'cash' && tendered && cash < total) local.tendered = `Less than the bill (${rupee2(total)})`
    if (short) local.cart = 'Some quantities are more than the stock'
    setErrors(local)
    if (Object.keys(local).length) return
    setBusy(true)
    try {
      const sale = await pos.sell(
        {
          lines: cart.map((l) => ({ medicineCode: l.med.code, qty: l.qty, ...(l.batchId ? { batchId: l.batchId } : {}) })),
          customerName: customer.name.trim() || undefined,
          customerPhone: customer.phone || undefined,
          customerAddress: customer.address.trim() || undefined,
          prescriberName: rx.doctor.trim() || undefined,
          prescriberRegNo: rx.regNo.trim() || undefined,
          rxDate: rx.date || undefined,
          discount: disc || undefined,
          paymentMode: mode,
          tendered: mode === 'cash' && tendered ? cash : undefined,
          paymentRef: mode !== 'cash' ? payRef.trim() || undefined : undefined,
        },
        key.current,
      )
      setDone(sale)
      reset()
      onSold()
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        const f: Record<string, string> = {}
        for (const [k, v] of Object.entries(e.fields)) f[k] = v[0] ?? ''
        setErrors(f)
        // A refused bill made nothing: the next attempt can reuse its key.
      }
      // An earlier bill was saved under this key and the cart changed since: charging again is a new bill.
      if (e instanceof ApiError && e.status === 409) key.current = newKey()
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    charge.current = () => void submit()
  })

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Escape') setQ('')
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      const exact = results.find((r) => r.code.toLowerCase() === q.trim().toLowerCase())
      const pick = exact ?? results[active]
      if (pick) add(pick)
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <Panel>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <Input
              ref={search}
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setSearching(Boolean(e.target.value.trim()))
                if (!e.target.value.trim()) setResults([])
              }}
              onKeyDown={onSearchKey}
              placeholder="Search medicine, salt or scan the KDC+ code (F2)"
              className="h-11 pr-10 pl-9 text-body"
              aria-label="Find a medicine"
            />
            <ScanLine className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-300" />
            {q.trim() ? (
              <div className="absolute inset-x-0 top-12 z-20 max-h-[360px] overflow-y-auto rounded-[12px] bg-white shadow-lg ring-1 ring-ink-100">
                {searching && !results.length ? <div className="px-4 py-3 text-body-sm text-ink-400">Searching…</div> : null}
                {!searching && !results.length ? <div className="px-4 py-3 text-body-sm text-ink-400">No medicine matches “{q.trim()}”.</div> : null}
                {results.map((m, i) => (
                  <button
                    key={m.code}
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => add(m)}
                    disabled={m.available <= 0}
                    className={cn('flex w-full items-center gap-3 px-4 py-2 text-left disabled:opacity-50', i === active && 'bg-brand-50')}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-body-sm font-medium text-ink-800">
                        {m.name} <RxBadge m={m} />
                      </div>
                      <div className="truncate text-caption text-ink-400">
                        {m.pack} · {m.generic}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="tnum text-body-sm font-semibold text-ink-800">{rupee2(m.batches[0]?.price ?? m.price)}</div>
                      <div className={cn('tnum text-caption', m.available > 0 ? 'text-vital-700' : 'text-critical-600')}>{m.available > 0 ? `${count(m.available)} in stock` : 'Out of stock'}</div>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel flush title={`Bill${cart.length ? ` · ${cart.length} item${cart.length === 1 ? '' : 's'}` : ''}`} actions={cart.length ? <Button variant="ghost" size="sm" onClick={() => confirmAction({ title: 'Clear this bill?', confirmLabel: 'Clear', destructive: true, onConfirm: reset })}><X />Clear</Button> : undefined}>
          {cart.length ? (
            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full text-body-sm">
                <thead className="text-left text-caption text-ink-400">
                  <tr className="border-b border-ink-50">
                    <th className="px-4 py-2 font-medium">Medicine</th>
                    <th className="px-2 py-2 font-medium">Batch</th>
                    <th className="px-2 py-2 text-center font-medium">Qty</th>
                    <th className="px-2 py-2 text-right font-medium">Amount</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {priced.map(({ l, amount, short: over, max }, i) => (
                    <tr key={`${l.med.code}:${l.batchId ?? 'auto'}:${i}`} className={cn('border-b border-ink-50 align-top', (over || errors[`lines.${i}.qty`]) && 'bg-critical-50/40')}>
                      <td className="max-w-[260px] px-4 py-2">
                        <div className="font-medium text-ink-800">
                          {l.med.name} <RxBadge m={l.med} />
                        </div>
                        <div className="text-caption text-ink-400">
                          {l.med.pack} · MRP {rupee2(l.med.mrp)} · GST {l.med.gstRate}%
                        </div>
                        {errors[`lines.${i}.qty`] || errors[`lines.${i}.batchId`] ? <div className="text-caption text-critical-700">{errors[`lines.${i}.qty`] ?? errors[`lines.${i}.batchId`]}</div> : null}
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={l.batchId ?? ''}
                          onChange={(e) => setLine(i, { batchId: e.target.value ? Number(e.target.value) : null })}
                          className="h-8 max-w-[190px] rounded-chip bg-white px-2 text-caption ring-1 ring-ink-100 ring-inset"
                          aria-label={`Batch of ${l.med.name}`}
                        >
                          <option value="">Auto (earliest expiry)</option>
                          {l.med.batches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.batchNo} · exp {b.expiryDate.slice(0, 7)} · {b.available} left{b.rack ? ` · ${b.rack}` : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <Button size="icon-sm" variant="secondary" aria-label="One less" onClick={() => (l.qty > 1 ? setLine(i, { qty: l.qty - 1 }) : remove(i))}>
                            <Minus />
                          </Button>
                          <input
                            value={l.qty}
                            inputMode="numeric"
                            onChange={(e) => setLine(i, { qty: Math.max(1, Math.min(999, Number(e.target.value.replace(/\D/g, '')) || 1)) })}
                            className="tnum h-8 w-12 rounded-chip text-center ring-1 ring-ink-100 ring-inset"
                            aria-label={`Quantity of ${l.med.name}`}
                          />
                          <Button size="icon-sm" variant="secondary" aria-label="One more" disabled={l.qty >= max} onClick={() => setLine(i, { qty: l.qty + 1 })}>
                            <Plus />
                          </Button>
                        </div>
                        {over ? <div className="mt-0.5 text-center text-caption text-critical-700">Only {max} in stock</div> : null}
                      </td>
                      <td className="tnum px-2 py-2 text-right font-medium">{rupee2(amount)}</td>
                      <td className="px-2 py-2">
                        <Button size="icon-sm" variant="ghost" aria-label={`Remove ${l.med.name}`} onClick={() => remove(i)}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="The bill is empty" body="Search or scan a medicine above; press Enter to add it." />
          )}
        </Panel>
      </div>

      <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <Panel title="Customer" description={register ? 'Schedule H1/X on this bill: name and mobile go in the register.' : 'Optional: for the invoice and repeat customers.'}>
          <div className="grid grid-cols-2 gap-2">
            <Field id="pos-customer-phone" label="Mobile" error={errors.customerPhone}>
              <Input id="pos-customer-phone" type="tel" value={customer.phone} onChange={(e) => (setCustomer({ ...customer, phone: e.target.value }), clearError('customerPhone'))} placeholder="10 digits" aria-invalid={Boolean(errors.customerPhone)} />
            </Field>
            <Field id="pos-customer-name" label="Name" error={errors.customerName}>
              <Input id="pos-customer-name" value={customer.name} maxLength={120} onChange={(e) => (setCustomer({ ...customer, name: e.target.value }), clearError('customerName'))} aria-invalid={Boolean(errors.customerName)} />
            </Field>
            {register ? (
              <div className="col-span-2">
                <Field id="pos-customer-address" label="Address (optional)">
                  <Input id="pos-customer-address" value={customer.address} maxLength={255} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} />
                </Field>
              </div>
            ) : null}
          </div>
        </Panel>

        {needsRx ? (
          <Panel title="Prescription" description="This bill has prescription medicines: check the prescription before you hand them over.">
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <Field id="pos-rx-doctor" label="Doctor’s name *" error={errors.prescriberName}>
                  <Input id="pos-rx-doctor" value={rx.doctor} maxLength={120} onChange={(e) => (setRx({ ...rx, doctor: e.target.value }), clearError('prescriberName'))} placeholder="Dr. …" aria-invalid={Boolean(errors.prescriberName)} />
                </Field>
              </div>
              <Field id="pos-rx-regno" label={`Registration no.${register ? ' *' : ''}`} error={errors.prescriberRegNo}>
                <Input id="pos-rx-regno" value={rx.regNo} maxLength={40} onChange={(e) => (setRx({ ...rx, regNo: e.target.value }), clearError('prescriberRegNo'))} aria-invalid={Boolean(errors.prescriberRegNo)} />
              </Field>
              <Field id="pos-rx-date" label="Prescription date" error={errors.rxDate}>
                <Input id="pos-rx-date" type="date" value={rx.date} max={todayIso()} onChange={(e) => (setRx({ ...rx, date: e.target.value }), clearError('rxDate'))} />
              </Field>
            </div>
          </Panel>
        ) : null}

        <Panel title="Payment">
          <dl className="space-y-1.5 text-body-sm">
            <Row label="Subtotal">{rupee2(subtotal)}</Row>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-ink-500">
                <label htmlFor="pos-discount">Discount (₹)</label>
              </dt>
              <dd>
                <Input id="pos-discount" value={discount} inputMode="decimal" onChange={(e) => (setDiscount(e.target.value.replace(/[^\d.]/g, '')), clearError('discount'))} className="tnum h-8 w-24 text-right" aria-invalid={overDiscount || Boolean(errors.discount)} aria-describedby={overDiscount || errors.discount ? 'pos-discount-error' : undefined} />
              </dd>
            </div>
            {overDiscount || errors.discount ? <p id="pos-discount-error" className="text-caption text-critical-700">{overDiscount ? DISCOUNT_OVER : errors.discount}</p> : null}
            <div className="flex items-baseline justify-between border-t border-ink-50 pt-2">
              <dt className="font-semibold text-ink-800">Total</dt>
              <dd className="tnum text-h3 font-bold text-ink-900">{rupee2(total)}</dd>
            </div>
            <Row label="Includes GST (approx.)">{rupee2(gst)}</Row>
          </dl>
          <div className="mt-3 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Payment mode">
            {MODES.map(({ mode: m, icon: Icon }) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cn('flex flex-col items-center gap-1 rounded-[10px] py-2 text-caption font-medium ring-1 ring-inset transition-colors', mode === m ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}
              >
                <Icon className="size-4" />
                {PAYMENT_LABEL[m]}
              </button>
            ))}
          </div>
          {mode === 'cash' ? (
            <div className="mt-3 grid grid-cols-2 items-end gap-2">
              <Field id="pos-tendered" label="Cash received" error={errors.tendered}>
                <Input id="pos-tendered" value={tendered} inputMode="decimal" onChange={(e) => (setTendered(e.target.value.replace(/[^\d.]/g, '')), clearError('tendered'))} className="tnum" placeholder={total ? String(total) : ''} aria-invalid={Boolean(errors.tendered)} />
              </Field>
              <div className="pb-2 text-right">
                <div className="text-caption text-ink-400">{change !== null && change < 0 ? 'Short by' : 'Change to give'}</div>
                <div className={cn('tnum text-body font-semibold', change !== null && change < 0 ? 'text-critical-700' : 'text-ink-900')}>{change === null ? '—' : rupee2(Math.abs(change))}</div>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <Field id="pos-pay-ref" label={mode === 'upi' ? 'UPI reference (optional)' : mode === 'card' ? 'Card slip / last 4 digits (optional)' : 'Reference (optional)'}>
                <Input id="pos-pay-ref" value={payRef} maxLength={60} onChange={(e) => setPayRef(e.target.value)} />
              </Field>
            </div>
          )}
          {errors.cart ? (
            <p className="mt-2 flex items-center gap-1.5 text-caption text-critical-700">
              <CircleAlert className="size-3.5" />
              {errors.cart}
            </p>
          ) : null}
          <Button className="mt-3 h-12 w-full text-body" onClick={() => void submit()} disabled={!cart.length || busy || overDiscount}>
            <ReceiptText />
            {busy ? 'Saving…' : overDiscount ? 'Discount is more than the bill' : `Charge ${rupee2(total)}`}
          </Button>
          <p className="mt-1.5 text-center text-caption text-ink-400">Ctrl + Enter to charge · F2 to search</p>
        </Panel>
      </div>

      <Dialog open={done !== null} onOpenChange={(o) => !o && setDone(null)}>
        {done ? (
          <DialogContent title="Bill saved" description={`${done.invoiceNumber} · ${PAYMENT_LABEL[done.paymentMode]}`}>
            <DialogBody>
              <div className="text-center">
                <div className="tnum text-h2 font-bold text-ink-900">{rupee2(done.total)}</div>
                {done.changeDue ? <div className="mt-1 text-body font-semibold text-vital-700">Give change: {rupee2(done.changeDue)}</div> : null}
                <div className="mt-2 text-caption text-ink-500">
                  {done.lines.length} line{done.lines.length === 1 ? '' : 's'} · GST {rupee2(done.gst)}
                  {done.customer.name ? ` · ${done.customer.name}` : ''}
                </div>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onClick={() => void printPdf(pos.invoicePath(done.code), `Invoice ${done.invoiceNumber}`).catch((e) => toast.error(errorText(e)))}>
                <Printer />
                Print invoice
              </Button>
              <Button autoFocus onClick={() => (setDone(null), setTimeout(() => search.current?.focus(), 50))}>
                New bill
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  )
}

function RxBadge({ m }: { m: Pick<PosMedicine, 'rxRequired' | 'schedule'> }) {
  if (!m.rxRequired && !m.schedule) return null
  const label = m.schedule && m.schedule !== 'otc' ? `Sch ${m.schedule}` : m.rxRequired ? 'Rx' : null
  if (!label) return null
  return <span className={cn('ml-1 rounded px-1.5 py-0.5 align-middle text-[10px] font-semibold', REGISTER.has(m.schedule ?? '') ? 'bg-critical-50 text-critical-700' : 'bg-gold-50 text-gold-800')}>{label}</span>
}

function Field({ id, label, error, children }: { id?: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="mt-0.5 text-caption text-critical-700">{error}</p> : null}
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-500">{label}</dt>
      <dd className="tnum text-ink-800">{children}</dd>
    </div>
  )
}

/* ---------------------------------------------------------------- the day's bills */

function Bills({ pos, canVoid, tick, onChange }: { pos: typeof PORTAL_POS; canVoid: boolean; tick: number; onChange: () => void }) {
  const [day, setDay] = useState(todayIso())
  const [q, setQ] = useState('')
  const fetchSummary = useCallback(() => pos.summary(day), [pos, day])
  const fetchBills = useCallback(() => pos.list({ date: day, q: q.trim() || undefined, limit: 100 }), [pos, day, q])
  const summary = useResource(fetchSummary, `${tick}`)
  const bills = useResource(fetchBills, `${tick}`)
  const isToday = day === todayIso()
  const s = summary.data

  const voidBill = (code: string, number: string) =>
    confirmAction({
      title: `Void ${number}?`,
      description: 'The medicines go back to stock and the invoice stays in your series as cancelled. Only this month’s bills can be voided.',
      confirmLabel: 'Void bill',
      destructive: true,
      reason: { label: 'Reason', placeholder: 'e.g. Wrong medicine billed', validate: (v) => (v.trim().length < 3 ? 'At least 3 characters' : undefined) },
      onConfirm: async (reason) => {
        try {
          await pos.void(code, reason.trim())
          toast.success(`${number} voided`)
          onChange()
        } catch (e) {
          toast.error(errorText(e))
        }
      },
    })

  const rows = useMemo(() => bills.data?.rows ?? [], [bills.data])
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Tile label={isToday ? 'Takings today' : `Takings ${date(day)}`} value={s ? rupee2(s.total) : '—'} hint={s ? `${count(s.bills)} bill${s.bills === 1 ? '' : 's'}${s.voided ? ` · ${s.voided} voided` : ''}` : undefined} strong />
        {(['cash', 'upi', 'card'] as const).map((m) => {
          const x = s?.byMode.find((b) => b.mode === m)
          return <Tile key={m} label={PAYMENT_LABEL[m]} value={x ? rupee2(x.amount) : '—'} hint={x ? `${count(x.bills)} bill${x.bills === 1 ? '' : 's'}` : undefined} />
        })}
        <Tile label="GST collected" value={s ? rupee2(s.gst) : '—'} hint={s?.discount ? `Discounts ${rupee2(s.discount)}` : undefined} />
      </div>
      <Panel
        flush
        title="Bills"
        actions={
          <div className="flex gap-2">
            <Input type="date" value={day} max={todayIso()} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-8 w-40" aria-label="Day" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bill no., name or mobile" className="h-8 w-52" aria-label="Search bills" />
          </div>
        }
      >
        {rows.length ? (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead className="text-left text-caption text-ink-400">
                <tr className="border-b border-ink-50">
                  <th className="px-4 py-2 font-medium">Time</th>
                  <th className="px-2 py-2 font-medium">Invoice</th>
                  <th className="px-2 py-2 font-medium">Customer</th>
                  <th className="px-2 py-2 text-right font-medium">Items</th>
                  <th className="px-2 py-2 font-medium">Paid by</th>
                  <th className="px-2 py-2 text-right font-medium">Amount</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.code} className={cn('border-b border-ink-50', b.status === 'voided' && 'text-ink-400')}>
                    <td className="tnum px-4 py-2 whitespace-nowrap">{time(b.createdAt)}</td>
                    <td className="tnum px-2 py-2">
                      <span className={cn('font-medium', b.status === 'voided' ? 'line-through' : 'text-ink-800')}>{b.invoiceNumber}</span>
                      {b.status === 'voided' ? <span className="ml-1.5 rounded bg-critical-50 px-1.5 py-0.5 text-[10px] font-semibold text-critical-700">VOID</span> : null}
                    </td>
                    <td className="px-2 py-2">{b.customer.name ?? b.customer.phone ?? <span className="text-ink-300">Walk-in</span>}</td>
                    <td className="tnum px-2 py-2 text-right">{b.packs ?? '—'}</td>
                    <td className="px-2 py-2">{PAYMENT_LABEL[b.paymentMode]}</td>
                    <td className="tnum px-2 py-2 text-right font-medium">{rupee(b.total)}</td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => void printPdf(pos.invoicePath(b.code), `Invoice ${b.invoiceNumber}`).catch((e) => toast.error(errorText(e)))}>
                          <Printer />
                          Print
                        </Button>
                        {canVoid && day.slice(0, 7) === todayIso().slice(0, 7) && b.status === 'completed' ? (
                          <Button size="sm" variant="destructive-soft" onClick={() => voidBill(b.code, b.invoiceNumber)}>
                            Void
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title={bills.loading ? 'Loading…' : 'No bills'} body={bills.error ?? (isToday ? 'Bills you make at the counter today show here.' : undefined)} />
        )}
      </Panel>
    </div>
  )
}

function Tile({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={cn('rounded-card px-4 py-3 shadow-tile', strong ? 'bg-linear-to-br from-brand-600 to-violet-600 text-white' : 'bg-white')}>
      <div className={cn('text-caption', strong ? 'text-white/80' : 'text-ink-500')}>{label}</div>
      <div className={cn('tnum text-h4 font-bold', strong ? 'text-white' : 'text-ink-900')}>{value}</div>
      {hint ? <div className={cn('text-caption', strong ? 'text-white/70' : 'text-ink-400')}>{hint}</div> : null}
    </div>
  )
}
