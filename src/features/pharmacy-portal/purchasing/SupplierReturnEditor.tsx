'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { NoAccess } from '@/components/layout/no-access'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count, date } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Batch } from '@/services/portal/inventory'
import { RETURN_REASON_LABEL, RETURN_REASONS, type ReturnReason, type SupplierReturn } from '@/services/portal/stock-control'
import { SupplierPicker, type SupplierRef } from '../../kdc-store/SupplierPicker'
import { MedicinePicker } from '../MedicinePicker'
import { useStoreCaps, useStoreScope } from '../store-scope'

interface Line {
  key: string
  medicine: { code: string; name: string; pack: string } | null
  batchId: string
  qty: string
  reason: ReturnReason | ''
  note: string
}

let seq = 0
const newKey = () => `l${++seq}`
const blank = (): Line => ({ key: newKey(), medicine: null, batchId: '', qty: '', reason: '', note: '' })
const free = (b: Batch) => Math.max(0, b.qtyOnHand - b.qtyReserved)
const fieldErrors = (e: unknown) => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fields).filter(([, v]) => v?.[0]).map(([k, v]) => [k, v[0]])) : {})

/** New return (no `code`) or edit a draft. */
export function SupplierReturnEditorScreen({ code }: { code?: string }) {
  const { href, stock } = useStoreScope()
  const caps = useStoreCaps()
  const fetchReturn = useCallback(() => (code ? stock.getSupplierReturn(code) : Promise.resolve(null)), [code, stock])
  const res = useResource(fetchReturn, code ?? 'new')
  // A permission gap gets the standard no-access screen, not an error whose "Try again" can never succeed.
  if (!caps.poEdit) return <NoAccess what="creating or editing supplier returns" home={href('/supplier-returns')} homeLabel="Back to supplier returns" hint="You can view supplier returns. Ask the store’s owner if you need to raise them." />
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (code && !res.data) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  const r = res.data
  if (r && r.status !== 'draft') {
    return (
      <>
        <PageHeader title={r.code} description="Only drafts can be edited." />
        <Button asChild variant="secondary"><Link href={href(`/supplier-returns/${encodeURIComponent(r.code)}`)}><ArrowLeft />Open {r.code}</Link></Button>
      </>
    )
  }
  return <Editor key={r?.code ?? 'new'} draft={r} />
}

function Editor({ draft }: { draft: SupplierReturn | null }) {
  const router = useRouter()
  const { href, inv, stock } = useStoreScope()
  const [supplier, setSupplier] = useState<SupplierRef | null>(draft?.supplier ? { code: draft.supplier.code, name: draft.supplier.name, gstin: draft.supplier.gstin } : null)
  const [notes, setNotes] = useState(draft?.notes ?? '')
  const [lines, setLines] = useState<Line[]>(() => (draft?.lines.length ? draft.lines.map((l) => ({ key: newKey(), medicine: { code: l.medicineCode, name: l.name, pack: l.pack }, batchId: l.batchId, qty: String(l.qty), reason: l.reason, note: l.note ?? '' })) : [blank()]))
  const [batches, setBatches] = useState<Record<string, Batch[] | 'loading' | { error: string }>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const requested = useRef(new Set<string>())
  // Not loaded yet reads as loading.
  const loadBatches = useCallback(
    (medicineCode: string) => {
      if (requested.current.has(medicineCode)) return
      requested.current.add(medicineCode)
      inv.getInventoryItem(medicineCode).then(
        (d) => setBatches((m) => ({ ...m, [medicineCode]: d.batches.filter((b) => b.qtyOnHand > 0) })),
        (e) => {
          requested.current.delete(medicineCode)
          setBatches((m) => ({ ...m, [medicineCode]: { error: errorText(e) } }))
        },
      )
    },
    [inv],
  )
  // A draft's medicines: load their batches.
  useEffect(() => {
    for (const c of new Set(lines.map((l) => l.medicine?.code).filter(Boolean) as string[])) loadBatches(c)
  }, [lines, loadBatches])

  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const err = (k: string) => errors[k] || undefined
  const used = new Set(lines.map((l) => l.batchId).filter(Boolean))

  const validate = () => {
    const e: Record<string, string> = {}
    if (!supplier) e.supplierCode = 'Choose the supplier the stock goes back to.'
    const kept = lines.filter((l) => l.medicine || l.batchId || l.qty)
    if (!kept.length) e.lines = 'Add at least one batch.'
    kept.forEach((l) => {
      const i = lines.indexOf(l)
      const list = l.medicine ? batches[l.medicine.code] : undefined
      const b = Array.isArray(list) ? list.find((x) => x.id === l.batchId) : undefined
      if (!l.medicine) e[`lines.${i}.batchId`] = 'Choose a medicine.'
      else if (!l.batchId) e[`lines.${i}.batchId`] = 'Choose a batch.'
      const q = Number(l.qty)
      if (!Number.isInteger(q) || q < 1) e[`lines.${i}.qty`] = 'Whole packs, at least 1.'
      else if (b && q > free(b)) e[`lines.${i}.qty`] = b.qtyReserved ? `Only ${free(b)} free (${b.qtyReserved} reserved for orders).` : `Only ${b.qtyOnHand} on hand.`
      if (!l.reason) e[`lines.${i}.reason`] = 'Choose a reason.'
      else if (l.reason === 'recall' && b && b.status !== 'recalled') e[`lines.${i}.reason`] = 'Only for a recalled batch.'
    })
    return { e, kept }
  }

  const save = async () => {
    const { e, kept } = validate()
    setErrors(e)
    if (Object.keys(e).length) return toast.error('Check the highlighted fields.')
    // Server errors are keyed by the position in what is sent.
    const sentIndex = kept.map((l) => lines.indexOf(l))
    setBusy(true)
    try {
      const input = { supplierCode: supplier!.code, notes, lines: kept.map((l) => ({ batchId: l.batchId, qty: Number(l.qty), reason: l.reason as ReturnReason, note: l.note })) }
      const r = draft ? await stock.updateSupplierReturn(draft.code, input) : await stock.createSupplierReturn(input)
      toast.success(draft ? `${r.code} saved` : `Draft ${r.code} created`)
      router.push(href(`/supplier-returns/${encodeURIComponent(r.code)}`))
    } catch (x) {
      const f = fieldErrors(x)
      const mapped = Object.fromEntries(Object.entries(f).map(([k, v]) => [k.replace(/^lines\.(\d+)\./, (_, n: string) => `lines.${sentIndex[Number(n)] ?? n}.`), v]))
      setErrors(mapped)
      toast.error(Object.keys(mapped).length ? 'Check the highlighted fields.' : errorText(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Link href={href(draft ? `/supplier-returns/${encodeURIComponent(draft.code)}` : '/supplier-returns')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        {draft ? draft.code : 'Supplier returns'}
      </Link>
      <PageHeader
        title={draft ? `Edit ${draft.code}` : 'New supplier return'}
        description="Pick the batches going back and how many packs. Nothing leaves stock until the return is dispatched."
        actions={<Button onClick={() => void save()} disabled={busy}><Save />{busy ? 'Saving…' : draft ? 'Save draft' : 'Create draft'}</Button>}
      />
      <Panel title="Supplier" className="mb-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="sr-supplier">Return to <span className="text-critical-600">*</span></Label>
            <SupplierPicker id="sr-supplier" value={supplier} invalid={Boolean(err('supplierCode'))} describedBy="sr-supplier-hint" onPick={(s) => (setSupplier({ code: s.code, name: s.name, gstin: s.gstin }), setErrors((x) => ({ ...x, supplierCode: '' })))} onClear={() => setSupplier(null)} />
            <p id="sr-supplier-hint" className={cn('mt-1 text-caption', err('supplierCode') ? 'text-critical-700' : 'text-ink-500')}>{err('supplierCode') ?? 'Usually who the batch was bought from (shown under each batch).'}</p>
          </div>
          <div>
            <Label htmlFor="sr-notes">Notes</Label>
            <Textarea id="sr-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="Return authorisation number, who agreed it…" />
          </div>
        </div>
      </Panel>
      <Panel title={`Batches (${count(lines.filter((l) => l.batchId).length)})`} description="Quantities in packs, at most what is on hand and not reserved for orders. A batch can be on a return once." actions={<Button size="sm" variant="secondary" onClick={() => setLines((ls) => [...ls, blank()])} disabled={lines.length >= 200}><Plus />Add batch</Button>}>
        {err('lines') ? <p className="mb-3 text-caption text-critical-700" role="alert">{err('lines')}</p> : null}
        <ul className="space-y-3">
          {lines.map((l, i) => {
            const list = l.medicine ? batches[l.medicine.code] : undefined
            const b = Array.isArray(list) ? list.find((x) => x.id === l.batchId) : undefined
            const k = (f: string) => err(`lines.${i}.${f}`)
            return (
              <li key={l.key} className="rounded-tile bg-ink-50/50 p-3 ring-1 ring-inset ring-ink-50">
                <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_100px_150px_auto] lg:items-start">
                  <div>
                    <Label className="text-caption">Medicine</Label>
                    <MedicinePicker
                      label={`Medicine, line ${i + 1}`}
                      value={l.medicine}
                      invalid={Boolean(k('batchId') && !l.medicine)}
                      onPick={(m) => {
                        set(l.key, { medicine: { code: m.code, name: m.name, pack: m.pack }, batchId: '', qty: '' })
                        loadBatches(m.code)
                      }}
                      onClear={() => set(l.key, { medicine: null, batchId: '', qty: '' })}
                    />
                  </div>
                  <div>
                    <Label htmlFor={`sr-b-${l.key}`} className="text-caption">Batch</Label>
                    {!l.medicine ? (
                      <p className="flex h-9 items-center text-caption text-ink-400">Choose a medicine first</p>
                    ) : list === 'loading' || list === undefined ? (
                      <Skeleton className="h-9 w-full" />
                    ) : !Array.isArray(list) ? (
                      <p className="text-caption text-critical-700">{list.error}</p>
                    ) : !list.length ? (
                      <p className="flex h-9 items-center text-caption text-ink-500">No stock of this medicine</p>
                    ) : (
                      <Select
                        id={`sr-b-${l.key}`}
                        value={l.batchId}
                        invalid={Boolean(k('batchId'))}
                        ariaLabel={`Batch, line ${i + 1}`}
                        placeholder="Choose a batch"
                        onValueChange={(v) => {
                          const nb = list.find((x) => x.id === v)
                          const reason: ReturnReason | '' = nb?.status === 'recalled' ? 'recall' : nb?.tier === 'expired' ? 'expired' : nb?.tier === '30' ? 'near_expiry' : l.reason
                          set(l.key, { batchId: v, qty: nb ? String(free(nb)) : l.qty, reason })
                        }}
                        options={list.map((x) => ({ value: x.id, label: `${x.batchNo} · exp ${x.expiryDate ? date(x.expiryDate) : '—'} · ${free(x)} free${x.status !== 'active' ? ` · ${x.status}` : ''}${used.has(x.id) && x.id !== l.batchId ? ' · on another line' : ''}` }))}
                      />
                    )}
                    {k('batchId') ? <p className="mt-1 text-caption text-critical-700">{k('batchId')}</p> : b ? <p className="mt-1 text-micro text-ink-500">{[`${count(b.qtyOnHand)} on hand`, b.qtyReserved ? `${count(b.qtyReserved)} reserved` : null, b.supplierName ? `from ${b.supplierName}` : null].filter(Boolean).join(' · ')}</p> : null}
                  </div>
                  <div>
                    <Label htmlFor={`sr-q-${l.key}`} className="text-caption">Packs</Label>
                    <Input id={`sr-q-${l.key}`} type="number" inputMode="numeric" min={1} max={b ? free(b) : undefined} step={1} value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} aria-invalid={Boolean(k('qty'))} className="tnum text-right" />
                    {k('qty') ? <p className="mt-1 text-caption text-critical-700">{k('qty')}</p> : null}
                  </div>
                  <div>
                    <Label htmlFor={`sr-r-${l.key}`} className="text-caption">Reason</Label>
                    <Select id={`sr-r-${l.key}`} value={l.reason} invalid={Boolean(k('reason'))} placeholder="Reason" ariaLabel={`Reason, line ${i + 1}`} onValueChange={(v) => set(l.key, { reason: v as ReturnReason })} options={RETURN_REASONS.filter((x) => x !== 'recall' || b?.status === 'recalled' || l.reason === 'recall').map((x) => ({ value: x, label: RETURN_REASON_LABEL[x] }))} />
                    {k('reason') ? <p className="mt-1 text-caption text-critical-700">{k('reason')}</p> : null}
                  </div>
                  <div className="flex items-end lg:pt-5">
                    <Button variant="ghost" size="icon" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [blank()]))} aria-label={`Remove line ${i + 1}`}><Trash2 /></Button>
                  </div>
                </div>
                <Input value={l.note} onChange={(e) => set(l.key, { note: e.target.value })} maxLength={255} placeholder="Line note (optional)" aria-label={`Note, line ${i + 1}`} className="mt-2" />
              </li>
            )
          })}
        </ul>
      </Panel>
    </>
  )
}
