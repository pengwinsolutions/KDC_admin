'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Ban, Check, Plus, Save, Send, Trash2 } from 'lucide-react'
import { ErrorState, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { NoAccess } from '@/components/layout/no-access'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { PoInput, PurchaseOrder } from '@/services/portal/store'
import { confirmAction } from '@/store/overlay.store'
import { GST_RATES } from '@/types'
import { MedicinePicker } from '../pharmacy-portal/MedicinePicker'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { rupee2 } from './PurchaseOrderScreen'
import { SupplierPicker, type SupplierRef } from './SupplierPicker'

interface Line {
  key: string
  medicineCode: string
  name: string
  pack: string
  /** Catalogue selling price, when known: the expected MRP may not be below it. */
  price: number | null
  qtyOrdered: string
  freeQtyExpected: string
  purchaseRate: string
  discountPct: string
  gstRate: string
  mrpExpected: string
}

let seq = 0
const newKey = () => `p${++seq}`
const blank = (): Line => ({ key: newKey(), medicineCode: '', name: '', pack: '', price: null, qtyOrdered: '', freeQtyExpected: '', purchaseRate: '', discountPct: '', gstRate: '', mrpExpected: '' })
const isBlank = (l: Line) => !l.medicineCode && !l.qtyOrdered && !l.purchaseRate
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const s = (n: number | null | undefined) => (n === null || n === undefined || n === 0 ? '' : String(n))

const fromPo = (p: PurchaseOrder): Line[] =>
  p.lines.map((l) => ({ key: newKey(), medicineCode: l.medicineCode, name: l.name, pack: l.pack, price: null, qtyOrdered: String(l.qtyOrdered), freeQtyExpected: s(l.freeQtyExpected), purchaseRate: l.purchaseRate === null ? '' : String(l.purchaseRate), discountPct: s(l.discountPct), gstRate: String(l.gstRate), mrpExpected: s(l.mrpExpected) }))

function validate(supplier: SupplierRef | null, expectedDate: string, lines: Line[]) {
  const e: Record<string, string> = {}
  if (!supplier) e.supplierCode = 'Choose the supplier.'
  if (expectedDate && expectedDate < today()) e.expectedDate = 'Can’t be in the past.'
  if (!lines.length) e.lines = 'Add at least one line.'
  const seen = new Map<string, number>()
  lines.forEach((l, i) => {
    const k = (f: string) => `lines.${i}.${f}`
    if (!l.medicineCode) e[k('medicineCode')] = 'Choose the medicine.'
    else if (seen.has(l.medicineCode)) e[k('medicineCode')] = `Already on line ${seen.get(l.medicineCode)! + 1}.`
    else seen.set(l.medicineCode, i)
    const q = Number(l.qtyOrdered)
    if (!l.qtyOrdered || !Number.isInteger(q) || q < 1) e[k('qtyOrdered')] = 'Whole packs, at least 1.'
    if (l.freeQtyExpected && (!Number.isInteger(Number(l.freeQtyExpected)) || Number(l.freeQtyExpected) < 0)) e[k('freeQtyExpected')] = 'Whole packs.'
    if (!(Number(l.purchaseRate) > 0)) e[k('purchaseRate')] = 'More than 0.'
    // Same rule as receiving: a rate above the MRP would only be refused when the goods arrive.
    else if (Number(l.mrpExpected) > 0 && Number(l.purchaseRate) > Number(l.mrpExpected)) e[k('purchaseRate')] = 'Can’t exceed MRP.'
    if (l.discountPct && !(Number(l.discountPct) >= 0 && Number(l.discountPct) <= 100)) e[k('discountPct')] = '0–100.'
    if (l.gstRate === '') e[k('gstRate')] = 'Required.'
    if (l.mrpExpected) {
      const m = Number(l.mrpExpected)
      if (!(m > 0)) e[k('mrpExpected')] = 'More than 0.'
      else if (l.price !== null && m < l.price) e[k('mrpExpected')] = `At least the selling price ${rupee2(l.price)}.`
    }
  })
  return e
}

const toInput = (supplier: SupplierRef, expectedDate: string, notes: string, lines: Line[]): PoInput => ({
  supplierCode: supplier.code,
  expectedDate: expectedDate || null,
  notes,
  lines: lines.map((l) => ({ medicineCode: l.medicineCode, qtyOrdered: Number(l.qtyOrdered), freeQtyExpected: Number(l.freeQtyExpected) || 0, purchaseRate: Number(l.purchaseRate), discountPct: Number(l.discountPct) || 0, gstRate: Number(l.gstRate), mrpExpected: l.mrpExpected ? Number(l.mrpExpected) : null })),
})

const fieldErrors = (e: unknown) => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fields).filter(([, v]) => v?.[0]).map(([k, v]) => [k, v[0]])) : {})

/** New draft (`code` absent; `supplier` from ?supplier=) or edit a draft. */
export function PurchaseOrderEditorScreen({ code, supplier }: { code?: string; supplier?: string }) {
  const { href, purchasing } = useStoreScope()
  const caps = useStoreCaps()
  const fetchPo = useCallback(() => (code ? purchasing.getPurchaseOrder(code) : Promise.resolve(null)), [code, purchasing])
  const res = useResource(fetchPo, code ?? 'new')
  const fetchSupplier = useCallback(() => (supplier && !code ? purchasing.getSupplier(supplier).catch(() => null) : Promise.resolve(null)), [supplier, code, purchasing])
  const sup = useResource(fetchSupplier, supplier ?? '')

  // Permission gaps get the standard no-access screen, not an error with a "Try again" that can never succeed.
  const back = { home: href('/purchase-orders'), homeLabel: 'Back to purchase orders' }
  if (!caps.poEdit) return <NoAccess what="creating or editing purchase orders" {...back} hint="You can view purchase orders. Ask the store’s owner if you need to raise them." />
  // Rates are entered here; partners without cost access (inventory.costs) can't see or set them.
  if (!caps.poMoney) return <NoAccess what="purchase rates" {...back} hint="A purchase order needs rates, so you can’t raise or edit one here. Ask the owner for cost access, or use Reorder suggestions (last rates)." />
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if ((code && !res.data) || sup.loading) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  const po = res.data
  if (po && po.status !== 'draft') {
    return (
      <>
        <PageHeader title={po.code} description="Only drafts can be edited." />
        <Button asChild variant="secondary"><Link href={href(`/purchase-orders/${encodeURIComponent(po.code)}`)}><ArrowLeft />Open {po.code}</Link></Button>
      </>
    )
  }
  const initialSupplier = po?.supplier ?? (sup.data && sup.data.status === 'active' ? { code: sup.data.code, name: sup.data.name, gstin: sup.data.gstin } : null)
  return <Editor key={po ? `${po.code}:${po.lines.length}` : 'new'} po={po} initialSupplier={initialSupplier} />
}

function Editor({ po, initialSupplier }: { po: PurchaseOrder | null; initialSupplier: SupplierRef | null }) {
  const router = useRouter()
  const { href, purchasing } = useStoreScope()
  const { createPurchaseOrder, orderPurchaseOrder, updatePurchaseOrder } = purchasing
  const caps = useStoreCaps()
  const [supplier, setSupplier] = useState<SupplierRef | null>(initialSupplier)
  const [expectedDate, setExpectedDate] = useState(po?.expectedDate ?? '')
  const [notes, setNotes] = useState(po?.notes ?? '')
  const [lines, setLines] = useState<Line[]>(() => (po?.lines.length ? fromPo(po) : [blank()]))
  const [saved, setSaved] = useState<PurchaseOrder | null>(po)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<null | 'save' | 'order'>(null)
  const code = saved?.code ?? null

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const touch = () => {
    setDirty(true)
    setGeneral(null)
  }
  const setL = (i: number, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)))
    setErrors((e) => {
      const next = { ...e }
      for (const f of Object.keys(patch)) delete next[`lines.${i}.${f}`]
      return next
    })
    touch()
  }
  const removeLine = (i: number) => {
    setLines((ls) => (ls.length > 1 ? ls.filter((_, k) => k !== i) : [blank()]))
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('lines.'))))
    touch()
  }

  async function save(): Promise<PurchaseOrder | null> {
    const kept = lines.filter((l) => !isBlank(l))
    if (kept.length !== lines.length) setLines(kept.length ? kept : [blank()])
    const problems = validate(supplier, expectedDate, kept)
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral(`Fix ${count(Object.keys(problems).length)} problem${Object.keys(problems).length > 1 ? 's' : ''} before saving.`)
      return null
    }
    try {
      const input = toInput(supplier!, expectedDate, notes, kept)
      const r = code ? await updatePurchaseOrder(code, input) : await createPurchaseOrder(input)
      setSaved(r)
      setDirty(false)
      setGeneral(null)
      return r
    } catch (e) {
      const fields = fieldErrors(e)
      setErrors(fields)
      const n = Object.keys(fields).length
      setGeneral(n ? `The server found ${count(n)} problem${n > 1 ? 's' : ''}: see the highlighted fields.` : errorText(e))
      toast.error(errorText(e))
      return null
    }
  }

  async function onSave() {
    setBusy('save')
    const r = await save()
    setBusy(null)
    if (!r) return
    toast.success(code ? 'Draft saved' : `Draft ${r.code} saved`)
    if (!code) router.replace(href(`/purchase-orders/${encodeURIComponent(r.code)}/edit`))
  }

  const onOrder = () =>
    confirmAction({
      title: 'Save and place this order?',
      description: 'The draft is saved, then confirmed with the supplier: its totals are frozen and it can no longer be edited.',
      confirmLabel: 'Place order',
      onConfirm: async () => {
        setBusy('order')
        try {
          const r = dirty || !code ? await save() : saved
          if (!r) return
          try {
            const o = await orderPurchaseOrder(r.code)
            toast.success(o.emailed ? `${o.code} ordered and emailed to the supplier` : `${o.code} ordered`)
            router.push(href(`/purchase-orders/${encodeURIComponent(o.code)}`))
          } catch (e) {
            toast.error(errorText(e))
            if (!code) router.replace(href(`/purchase-orders/${encodeURIComponent(r.code)}/edit`))
          }
        } finally {
          setBusy(null)
        }
      },
    })

  const err = (k: string) => errors[k] || undefined
  const savedLine = (l: Line) => (!dirty ? saved?.lines.find((x) => x.medicineCode === l.medicineCode) : undefined)

  return (
    <>
      <Link href={code ? href(`/purchase-orders/${encodeURIComponent(code)}`) : href('/purchase-orders')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        {code ? code : 'Purchase orders'}
      </Link>
      <PageHeader
        title={code ? `Edit ${code}` : 'New purchase order'}
        description="A draft until it is placed. Amounts and totals are worked out by the server when you save."
        actions={
          <>
            <StatusBadge label={dirty ? 'Unsaved changes' : code ? 'Draft saved' : 'New'} tone={dirty ? 'pending' : 'neutral'} />
            {code ? <Button variant="ghost" asChild><Link href={href(`/purchase-orders/${encodeURIComponent(code)}`)}><Check />Done</Link></Button> : <Button variant="ghost" asChild><Link href={href('/purchase-orders')}><Ban />Discard</Link></Button>}
            <Button variant="secondary" onClick={onSave} disabled={Boolean(busy)}><Save />{busy === 'save' ? 'Saving…' : 'Save draft'}</Button>
            {caps.poApprove ? <Button onClick={onOrder} disabled={Boolean(busy)}><Send />{busy === 'order' ? 'Placing…' : 'Save & place order'}</Button> : null}
          </>
        }
      />
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}

      <Panel title="Supplier and delivery">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div>
            <Label htmlFor="po-supplier">Supplier<span className="text-critical-600"> *</span></Label>
            <SupplierPicker id="po-supplier" value={supplier} onPick={(x) => { setSupplier({ code: x.code, name: x.name, gstin: x.gstin }); setErrors((e) => ({ ...e, supplierCode: '' })); touch() }} onClear={() => { setSupplier(null); touch() }} invalid={Boolean(err('supplierCode'))} describedBy={err('supplierCode') ? 'po-supplier-err' : undefined} />
            {err('supplierCode') ? <p id="po-supplier-err" className="mt-1 text-caption text-critical-700">{err('supplierCode')}</p> : null}
          </div>
          <div>
            <Label htmlFor="po-expected">Expected delivery</Label>
            <Input id="po-expected" type="date" min={today()} value={expectedDate} onChange={(e) => { setExpectedDate(e.target.value); setErrors((x) => ({ ...x, expectedDate: '' })); touch() }} aria-invalid={Boolean(err('expectedDate'))} aria-describedby={err('expectedDate') ? 'po-expected-err' : undefined} className="tnum" />
            {err('expectedDate') ? <p id="po-expected-err" className="mt-1 text-caption text-critical-700">{err('expectedDate')}</p> : null}
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="po-notes">Notes for the supplier</Label>
            <Textarea id="po-notes" value={notes} maxLength={500} onChange={(e) => { setNotes(e.target.value); touch() }} placeholder="Optional: delivery instructions, scheme agreed…" />
          </div>
        </div>
      </Panel>

      <Panel title={`Lines (${count(lines.filter((l) => !isBlank(l)).length)})`} description="Quantities in packs. Rate is the purchase price per pack before GST; free packs aren’t charged." className="mt-4" flush>
        {err('lines') ? <p className="px-4 pb-2 text-caption text-critical-700">{err('lines')}</p> : null}
        <div className="scrollbar-thin relative overflow-x-auto">
          <table className="w-full min-w-[980px] text-body-sm">
            <caption className="sr-only">Purchase order lines</caption>
            <thead>
              <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
                <th scope="col" className="w-8 py-2 pl-4 font-medium">#</th>
                <th scope="col" className="px-2 py-2 font-medium">Medicine *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Qty *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Free</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Rate ₹ *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Disc. %</th>
                <th scope="col" className="px-2 py-2 font-medium">GST *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Expected MRP ₹</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Taxable</th>
                <th scope="col" className="py-2 pr-4"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const n = i + 1
                const cell = (f: keyof Line, label: string, props: React.ComponentProps<'input'> = {}) => {
                  const e = err(`lines.${i}.${f}`)
                  const id = `po-${l.key}-${f}`
                  return (
                    <td className="px-2 py-1.5 align-top">
                      <Input id={id} value={String(l[f] ?? '')} onChange={(ev) => setL(i, { [f]: ev.target.value } as Partial<Line>)} aria-label={`Line ${n} ${label}`} aria-invalid={Boolean(e)} aria-describedby={e ? `${id}-err` : undefined} {...props} className={cn('h-8 px-2 text-body-sm', props.className)} />
                      {e ? <p id={`${id}-err`} className="mt-0.5 max-w-[160px] text-micro text-critical-700">{e}</p> : null}
                    </td>
                  )
                }
                const medErr = err(`lines.${i}.medicineCode`) ?? err(`lines.${i}`)
                const sl = savedLine(l)
                return (
                  <tr key={l.key} className={cn('border-b border-ink-50', Object.keys(errors).some((k) => errors[k] && (k.startsWith(`lines.${i}.`) || k === `lines.${i}`)) && 'bg-critical-50/40')}>
                    <td className="tnum py-1.5 pl-4 align-top text-caption leading-8 text-ink-400">{n}</td>
                    <td className="px-2 py-1.5 align-top">
                      <MedicinePicker
                        label={`Line ${n} medicine`}
                        value={l.medicineCode ? { code: l.medicineCode, name: l.name, pack: l.pack } : null}
                        invalid={Boolean(medErr)}
                        describedBy={medErr ? `po-${l.key}-med-err` : undefined}
                        onPick={(m) => setL(i, { medicineCode: m.code, name: m.name, pack: m.pack, price: m.price, gstRate: l.gstRate || (m.gstRate !== null ? String(m.gstRate) : ''), mrpExpected: l.mrpExpected || (m.mrp ? String(m.mrp) : '') })}
                        onClear={() => setL(i, { medicineCode: '', name: '', pack: '', price: null })}
                      />
                      {medErr ? <p id={`po-${l.key}-med-err`} className="mt-0.5 max-w-[220px] text-micro text-critical-700">{medErr}</p> : null}
                    </td>
                    {cell('qtyOrdered', 'quantity in packs', { type: 'number', min: 1, step: 1, inputMode: 'numeric', className: 'w-20 text-right tnum' })}
                    {cell('freeQtyExpected', 'free packs expected', { type: 'number', min: 0, step: 1, inputMode: 'numeric', className: 'w-16 text-right tnum' })}
                    {cell('purchaseRate', 'purchase rate per pack', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', className: 'w-24 text-right tnum' })}
                    {cell('discountPct', 'discount percent', { type: 'number', min: 0, max: 100, step: 'any', inputMode: 'decimal', className: 'w-16 text-right tnum' })}
                    <td className="px-2 py-1.5 align-top">
                      <Select value={l.gstRate} onValueChange={(v) => setL(i, { gstRate: v })} options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))} placeholder="—" ariaLabel={`Line ${n} GST rate`} invalid={Boolean(err(`lines.${i}.gstRate`))} className="h-8 w-20" />
                      {err(`lines.${i}.gstRate`) ? <p className="mt-0.5 max-w-[100px] text-micro text-critical-700">{err(`lines.${i}.gstRate`)}</p> : null}
                    </td>
                    {cell('mrpExpected', 'expected MRP per pack', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', className: 'w-24 text-right tnum' })}
                    <td className="tnum px-2 py-1.5 text-right align-top leading-8 whitespace-nowrap text-ink-800">{sl?.amount !== null && sl?.amount !== undefined ? rupee2(sl.amount) : <span className="text-ink-300" title="Worked out when you save">—</span>}</td>
                    <td className="py-1.5 pr-4 align-top">
                      <Button variant="ghost" size="icon-sm" onClick={() => removeLine(i)} aria-label={`Remove line ${n}`}><Trash2 /></Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-50 px-4 py-3">
          <Button variant="secondary" size="sm" onClick={() => { setLines((ls) => [...ls, blank()]); touch() }}><Plus />Add line</Button>
          {saved?.totals ? (
            <dl className={cn('tnum flex flex-wrap gap-x-8 gap-y-2 text-body-sm', dirty && 'opacity-50')} aria-label={dirty ? 'Totals as last saved' : 'Totals'}>
              <div><dt className="text-caption text-ink-400">Taxable value</dt><dd className="font-medium text-ink-800">{rupee2(saved.totals.taxable)}</dd></div>
              <div><dt className="text-caption text-ink-400">GST</dt><dd className="font-medium text-ink-800">{rupee2(saved.totals.gst)}</dd></div>
              <div><dt className="text-caption text-ink-400">Total{dirty ? ' (as saved)' : ''}</dt><dd className="font-display text-title-sm text-ink-900">{rupee2(saved.totals.total)}</dd></div>
            </dl>
          ) : (
            <p className="text-caption text-ink-400">Totals appear when the draft is saved.</p>
          )}
        </div>
      </Panel>
    </>
  )
}
