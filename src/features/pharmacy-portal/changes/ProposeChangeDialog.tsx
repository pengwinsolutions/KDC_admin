'use client'
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Search, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import type { PortalOrder } from '@/services/portal/pharmacy'
import { paise, proposeOrderChange, type ChangeAction } from '@/services/portal/returns'
import type { OrderLine } from '@/types'
import { useStoreScope } from '../store-scope'

type LineAction = 'keep' | ChangeAction
interface Candidate {
  code: string
  name: string
  pack: string
  strength: string | null
  pricePaise: number
  available: number | null
}
interface LineState {
  action: LineAction
  qty: string
  pick: Candidate | null
}

const ACTIONS = [
  { value: 'keep', label: 'Keep as ordered' },
  { value: 'substitute', label: 'Substitute' },
  { value: 'reduce', label: 'Reduce quantity' },
  { value: 'remove', label: 'Remove' },
]

const toPaise = (rupees: number) => Math.round(rupees * 100)
const normSalt = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/** Same composition, as the server checks it: the same set of salts. */
const sameSalts = (a: string[], b: string[]) => {
  const x = new Set(a.map(normSalt))
  const y = new Set(b.map(normSalt))
  return x.size === y.size && [...x].every((v) => y.has(v))
}

/**
 * Same-salt substitutes for one order line: the original medicine's generic name is the
 * starting search (catalogue prices joined with this store's sellable stock). The server
 * checks the salts match exactly, Rx rules and stock again when the proposal is sent.
 */
function SubstitutePicker({ line, value, onPick }: { line: OrderLine; value: Candidate | null; onPick: (c: Candidate) => void }) {
  const { inv } = useStoreScope()
  const [term, setTerm] = useState<string | null>(null)
  const [found, setFound] = useState<{ q: string; rows: Candidate[]; error: string | null } | null>(null)
  // The ordered medicine's salts: only medicines with the same set are offered (the server refuses others).
  const [salts, setSalts] = useState<string[] | null>(null)
  useEffect(() => {
    let alive = true
    inv.searchCatalogue(line.medicineId).then(
      (r) => alive && setSalts(r.find((m) => m.code === line.medicineId)?.salts ?? []),
      () => alive && setSalts([]),
    )
    return () => {
      alive = false
    }
  }, [inv, line.medicineId])

  // The starting term: the generic name (salts) of the ordered medicine.
  useEffect(() => {
    let alive = true
    inv.getInventoryItem(line.medicineId).then(
      (d) => alive && setTerm((t) => t ?? (d.medicine.generic || line.name.split(' ')[0])),
      () => alive && setTerm((t) => t ?? line.name.split(' ')[0]),
    )
    return () => {
      alive = false
    }
  }, [inv, line.medicineId, line.name])

  const q = (term ?? '').trim()
  useEffect(() => {
    if (q.length < 2 || salts === null) return
    let alive = true
    const t = setTimeout(() => {
      Promise.all([inv.searchCatalogue(q), inv.listInventory({ q, page: 1, pageSize: 50 }).catch(() => null)]).then(
        ([cat, stock]) => {
          if (!alive) return
          const avail = new Map((stock?.rows ?? []).map((r) => [r.medicineCode, r.available]))
          const rows = cat
            .filter((m) => m.code !== line.medicineId && (!salts?.length || sameSalts(salts, m.salts)))
            .map((m) => ({ code: m.code, name: m.name, pack: m.pack, strength: m.strength, pricePaise: toPaise(m.price), available: stock ? (avail.get(m.code) ?? 0) : null }))
            .sort((a, b) => Number((b.available ?? 0) > 0) - Number((a.available ?? 0) > 0) || a.pricePaise - b.pricePaise)
          setFound({ q, rows, error: null })
        },
        (e) => alive && setFound({ q, rows: [], error: errorText(e) }),
      )
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [inv, q, line.medicineId, salts])

  const rows = found?.q === q ? found.rows : null
  const unit = toPaise(line.price)
  return (
    <div className="mt-2 rounded-chip bg-ink-50/60 p-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-300" aria-hidden />
        <Input value={term ?? ''} onChange={(e) => setTerm(e.target.value)} placeholder="Salt or medicine name" aria-label={`Find a substitute for ${line.name}`} className="pl-8" />
      </div>
      <p className="mt-1 text-caption text-ink-400">Same salts only (generic substitution). In-stock options first.</p>
      <div className="scrollbar-thin mt-2 max-h-52 space-y-1 overflow-y-auto" role="radiogroup" aria-label="Substitutes">
        {q.length < 2 ? null : !rows ? (
          <div className="h-9 animate-pulse rounded-chip bg-white" />
        ) : found?.error ? (
          <p className="text-caption text-critical-700">{found.error}</p>
        ) : !rows.length ? (
          <p className="px-1 py-2 text-caption text-ink-500">No other medicine with the same salts matches “{q}”.</p>
        ) : (
          rows.slice(0, 20).map((c) => {
            const out = c.available !== null && c.available <= 0
            const diff = c.pricePaise - unit
            const active = value?.code === c.code
            return (
              <button
                key={c.code}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={out}
                onClick={() => onPick(c)}
                className={cn('flex w-full items-center justify-between gap-3 rounded-chip bg-white px-2.5 py-2 text-left ring-1 ring-inset transition-colors disabled:opacity-50', active ? 'ring-2 ring-brand-500' : 'ring-ink-100 hover:bg-brand-50/40')}
              >
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-medium text-ink-800">{c.name}</span>
                  <span className="block truncate text-caption text-ink-400">{[c.pack, c.strength].filter(Boolean).join(' · ')}{c.available !== null ? ` · ${out ? 'out of stock' : `${c.available} in stock`}` : ''}</span>
                </span>
                <span className="tnum shrink-0 text-right text-caption">
                  <span className="block font-medium text-ink-800">{paise(c.pricePaise)}</span>
                  <span className={diff > 0 ? 'text-caution-700' : diff < 0 ? 'text-vital-700' : 'text-ink-400'}>{diff === 0 ? 'same price' : `${diff > 0 ? '+' : ''}${paise(diff)} / pack`}</span>
                </span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}

/**
 * Propose a change to an order before packing: per line keep, substitute (same salts),
 * reduce or remove. Shows the estimated difference; an order paid online can't cost
 * more. The patient accepts or rejects in the app; the server reprices exactly.
 */
export function ProposeChangeDialog({ order, open, onOpenChange, done }: { order: PortalOrder; open: boolean; onOpenChange: (o: boolean) => void; done: () => void }) {
  const lines = useMemo(() => order.lines.filter((l) => l.itemId), [order.lines])
  const [state, setState] = useState<Record<string, LineState>>(() => Object.fromEntries(lines.map((l) => [l.itemId!, { action: 'keep', qty: String(Math.max(1, l.qty - 1)), pick: null }])))
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const online = order.paymentMethod !== 'cod'
  const set = (id: string, patch: Partial<LineState>) => setState((s) => ({ ...s, [id]: { ...s[id], ...patch } }))

  const calc = useMemo(() => {
    let diff = 0
    const issues: Record<string, string> = {}
    let touched = 0
    let removed = 0
    for (const l of lines) {
      const s = state[l.itemId!]
      const unit = toPaise(l.price)
      if (s.action === 'keep') continue
      touched++
      if (s.action === 'remove') {
        removed++
        diff -= unit * l.qty
      } else if (s.action === 'reduce') {
        const q = Number(s.qty)
        if (!Number.isInteger(q) || q < 1 || q > l.qty - 1) issues[l.itemId!] = l.qty > 1 ? `Between 1 and ${l.qty - 1}.` : 'Only one pack: remove it instead.'
        else diff -= unit * (l.qty - q)
      } else if (s.action === 'substitute') {
        if (!s.pick) issues[l.itemId!] = 'Pick a substitute.'
        else diff += s.pick.pricePaise * l.qty - unit * l.qty
      }
    }
    return { diff, issues, touched, allRemoved: removed === lines.length && lines.length > 0 }
  }, [lines, state])

  const dearer = online && calc.diff > 0
  const noteBad = note.trim().length > 0 && (note.trim().length < 3 || note.trim().length > 255)
  const blocked = !calc.touched || Object.keys(calc.issues).length > 0 || calc.allRemoved || dearer || noteBad

  const submit = async () => {
    if (blocked) return
    setBusy(true)
    setErrors({})
    const body = lines
      .filter((l) => state[l.itemId!].action !== 'keep')
      .map((l) => {
        const s = state[l.itemId!]
        return { orderItemId: Number(l.itemId), action: s.action as ChangeAction, ...(s.action === 'substitute' ? { medicineCode: s.pick!.code } : {}), ...(s.action === 'reduce' ? { qty: Number(s.qty) } : {}) }
      })
    try {
      await act(() => proposeOrderChange(order.id, { lines: body, note: note.trim() || undefined }), (c) => `Sent to the patient · ${c.code}`)
      done()
    } catch (e) {
      if (e instanceof ApiError) {
        // `lines.<i>.<field>` is the i-th line we sent: map it back to the order line.
        const sent = body.map((b) => String(b.orderItemId))
        setErrors(Object.fromEntries(Object.entries(e.fields).map(([k, v]) => {
          const m = /^lines\.(\d+)\./.exec(k)
          return [m ? (sent[Number(m[1])] ?? k) : k, v[0]]
        })))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Propose a change to ${order.id}`} description="The patient gets a push and an SMS and answers in the app. Until then the order can’t be packed." className="sm:max-w-2xl">
        <DialogBody className="space-y-3">
          {lines.map((l) => {
            const s = state[l.itemId!]
            const err = calc.issues[l.itemId!] ?? errors[l.itemId!]
            return (
              <div key={l.itemId} className={cn('rounded-tile p-3 ring-1', s.action === 'keep' ? 'ring-ink-100' : 'ring-brand-200', err && 'ring-critical-200')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-800">{l.qty} × {l.name}</p>
                    <p className="tnum text-caption text-ink-400">{paise(toPaise(l.price))} each · {paise(toPaise(l.price) * l.qty)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {s.action === 'reduce' ? (
                      <Input type="number" inputMode="numeric" min={1} max={l.qty - 1} value={s.qty} onChange={(e) => set(l.itemId!, { qty: e.target.value })} aria-label={`New quantity for ${l.name}`} className="tnum w-20" />
                    ) : null}
                    <Select value={s.action} onValueChange={(v) => set(l.itemId!, { action: v as LineAction })} options={l.qty > 1 ? ACTIONS : ACTIONS.filter((a) => a.value !== 'reduce')} ariaLabel={`Change for ${l.name}`} className="w-44" />
                  </div>
                </div>
                {s.action === 'substitute' ? <SubstitutePicker line={l} value={s.pick} onPick={(c) => set(l.itemId!, { pick: c })} /> : null}
                {err ? <p className="mt-1 text-caption text-critical-700" role="alert">{err}</p> : null}
              </div>
            )
          })}
          <div>
            <Label htmlFor="change-note">Note for the patient (optional)</Label>
            <Textarea id="change-note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Dolo 650 is out of stock; Calpol 650 has the same salt." aria-invalid={noteBad || undefined} />
            {noteBad ? <p className="mt-1 text-caption text-critical-700">3 to 255 characters.</p> : null}
          </div>
          <div className="rounded-tile bg-ink-50/70 px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-3 text-body-sm">
              <span className="text-ink-600">Estimated difference</span>
              <span className={cn('tnum font-semibold', calc.diff > 0 ? 'text-caution-700' : calc.diff < 0 ? 'text-vital-700' : 'text-ink-700')}>{calc.diff > 0 ? '+' : ''}{paise(calc.diff)}</span>
            </div>
            <p className="mt-0.5 text-caption text-ink-400">
              Catalogue prices; the member saving is scaled and the delivery fee stays. {online ? 'Paid online: the patient is refunded the difference if they accept.' : 'Cash on delivery: the rider collects the new total.'}
            </p>
          </div>
          {dearer ? (
            <p className="flex items-start gap-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              This order was paid online, so the change can’t cost more. Pick a cheaper or same-price substitute, or reduce something else.
            </p>
          ) : null}
          {calc.allRemoved ? <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="alert">You can’t remove every line. Hand the order back, or cancel it, instead.</p> : null}
          {errors.lines ? <p className="text-caption text-critical-700" role="alert">{errors.lines}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy || blocked}><Send />{busy ? 'Sending…' : 'Send to the patient'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
