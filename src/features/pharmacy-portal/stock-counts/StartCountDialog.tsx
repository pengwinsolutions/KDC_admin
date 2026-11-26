'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ClipboardCheck, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { InventoryRow } from '@/services/portal/inventory'
import { COUNT_SCOPE_LABEL, type CountScope, type CountStart } from '@/services/portal/stock-control'
import { useStoreScope } from '../store-scope'

const SCOPES: { key: CountScope; hint: string }[] = [
  { key: 'all', hint: 'Every batch with stock: a full stock take.' },
  { key: 'rack', hint: 'One rack or shelf location, as set on the batches.' },
  { key: 'category', hint: 'The medicines of one category that you stock.' },
  { key: 'medicines', hint: 'A few medicines (spot check), up to 200.' },
]

/**
 * Starts a count. Each batch's on hand is frozen as its expected quantity; a batch
 * can be in one open count at a time. A category count is sent as the category's
 * stocked medicines (the portal has no category ids), with the category in the note.
 */
export function StartCountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? <Body onClose={onClose} /> : null}
    </Dialog>
  )
}

function Body({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const { href, inv, stock: sc } = useStoreScope()
  const [scope, setScope] = useState<CountScope>('all')
  const [rack, setRack] = useState('')
  const [category, setCategory] = useState('')
  const [medicines, setMedicines] = useState<{ code: string; name: string; pack: string }[]>([])
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // What is in stock, for the category choice (and its medicine codes).
  const fetchStock = useCallback(() => (scope === 'category' ? inv.listInventory({ page: 1, pageSize: 2000 }) : Promise.resolve(null)), [inv, scope])
  const stock = useResource(fetchStock, scope)
  const categories = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const r of stock.data?.rows ?? []) if (r.onHand > 0) m.set(r.category ?? 'Uncategorised', [...(m.get(r.category ?? 'Uncategorised') ?? []), r.medicineCode])
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [stock.data])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    let input: CountStart
    if (scope === 'rack') {
      if (!rack.trim()) return setError('Enter the rack location, as it is on the batches.')
      input = { scope, rack: rack.trim(), note }
    } else if (scope === 'category') {
      const codes = categories.find(([c]) => c === category)?.[1]
      if (!codes?.length) return setError('Choose a category.')
      if (codes.length > 200) return setError(`${category} has ${codes.length} medicines in stock; a count takes up to 200. Count by rack instead.`)
      input = { scope: 'medicines', medicineCodes: codes, note: [`Category: ${category}`, note.trim()].filter(Boolean).join(' · ') }
    } else if (scope === 'medicines') {
      if (!medicines.length) return setError('Add at least one medicine.')
      input = { scope, medicineCodes: medicines.map((m) => m.code), note }
    } else input = { scope: 'all', note }
    setBusy(true)
    try {
      const c = await sc.startStockCount(input)
      toast.success(`Count ${c.code} started: ${count(c.lineCount)} batch${c.lineCount === 1 ? '' : 'es'} to count`)
      onClose()
      router.push(href(`/stock-counts/${encodeURIComponent(c.code)}`))
    } catch (x) {
      const first = x instanceof ApiError ? Object.values(x.fields)[0]?.[0] : null
      setError(first ?? errorText(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent title="Start a stock count" description="On hand is frozen now as each batch’s expected quantity. Counters don’t see it (blind counting); an approver posts the differences." className="max-w-lg">
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="space-y-4 pb-2">
          <fieldset>
            <legend className="mb-1.5 text-caption font-medium text-ink-600">What to count</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SCOPES.map((s) => (
                <label key={s.key} className={cn('flex cursor-pointer flex-col rounded-tile px-3 py-2 ring-1 ring-inset', scope === s.key ? 'bg-brand-50 ring-brand-300' : 'ring-ink-100 hover:bg-ink-50')}>
                  <span className="flex items-center gap-2 text-body-sm font-medium text-ink-800">
                    <input type="radio" name="count-scope" value={s.key} checked={scope === s.key} onChange={() => (setScope(s.key), setError(null))} className="accent-brand-600" />
                    {COUNT_SCOPE_LABEL[s.key]}
                  </span>
                  <span className="mt-0.5 text-caption text-ink-500">{s.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {scope === 'rack' ? (
            <div>
              <Label htmlFor="sc-rack">Rack location</Label>
              <Input id="sc-rack" value={rack} onChange={(e) => setRack(e.target.value)} maxLength={40} placeholder="e.g. A-3" autoFocus />
            </div>
          ) : null}
          {scope === 'category' ? (
            <div>
              <Label htmlFor="sc-cat">Category</Label>
              {stock.loading ? <Skeleton className="h-9 w-full" /> : <Select id="sc-cat" value={category} onValueChange={setCategory} placeholder="Choose a category" options={categories.map(([c, codes]) => ({ value: c, label: `${c} (${codes.length} medicine${codes.length === 1 ? '' : 's'})` }))} />}
            </div>
          ) : null}
          {scope === 'medicines' ? (
            <div>
              <Label className="text-caption">Medicines</Label>
              <StockSearch chosen={medicines.map((m) => m.code)} onPick={(m) => setMedicines((ms) => (ms.some((x) => x.code === m.medicineCode) || ms.length >= 200 ? ms : [...ms, { code: m.medicineCode, name: m.name, pack: m.pack }]))} />
              {medicines.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {medicines.map((m) => (
                    <li key={m.code} className="inline-flex items-center gap-1 rounded-full bg-ink-50 py-0.5 pr-1 pl-2.5 text-caption text-ink-700">
                      {m.name}
                      <button type="button" onClick={() => setMedicines((ms) => ms.filter((x) => x.code !== m.code))} className="grid size-5 place-items-center rounded-full hover:bg-ink-100" aria-label={`Remove ${m.name}`}><X className="size-3" /></button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <div>
            <Label htmlFor="sc-note">Note <span className="font-normal text-ink-400">(optional)</span></Label>
            <Textarea id="sc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} rows={2} placeholder="Month-end stock take, after a delivery mix-up…" />
          </div>
          {error ? <p className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="alert">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}><ClipboardCheck />{busy ? 'Starting…' : 'Start count'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

/** Medicines in stock matching a search, listed inline (a portalled list can't be clicked inside a modal). */
function StockSearch({ chosen, onPick }: { chosen: string[]; onPick: (m: InventoryRow) => void }) {
  const { inv } = useStoreScope()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<{ q: string; rows: InventoryRow[]; error: string | null } | null>(null)
  const term = q.trim()
  useEffect(() => {
    if (term.length < 2) return
    let alive = true
    const t = setTimeout(() => {
      inv.listInventory({ q: term, page: 1, pageSize: 8 }).then(
        (p) => alive && setRows({ q: term, rows: p.rows.filter((r) => r.onHand > 0), error: null }),
        (e) => alive && setRows({ q: term, rows: [], error: errorText(e) }),
      )
    }, 200)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [term, inv])
  const shown = term.length >= 2 && rows?.q === term ? rows : null
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search medicines in stock" aria-label="Search medicines in stock" className="pl-9" />
      </div>
      {shown ? (
        shown.error ? (
          <p className="mt-1 text-caption text-critical-700">{shown.error}</p>
        ) : !shown.rows.length ? (
          <p className="mt-1 text-caption text-ink-500">Nothing in stock matches.</p>
        ) : (
          <ul className="mt-1 max-h-48 divide-y divide-ink-50 overflow-y-auto rounded-chip ring-1 ring-inset ring-ink-100" aria-label="Matching medicines">
            {shown.rows.map((r) => {
              const added = chosen.includes(r.medicineCode)
              return (
                <li key={r.medicineCode}>
                  <button type="button" disabled={added} onClick={() => onPick(r)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-body-sm hover:bg-ink-50 disabled:opacity-50">
                    <span className="min-w-0">
                      <span className="block truncate text-ink-800">{r.name}</span>
                      <span className="tnum text-caption text-ink-400">{count(r.onHand)} on hand · {r.batches} batch{r.batches === 1 ? '' : 'es'}</span>
                    </span>
                    {added ? <span className="text-caption text-ink-400">Added</span> : <Plus className="size-4 shrink-0 text-brand-600" aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
        )
      ) : null}
    </div>
  )
}
