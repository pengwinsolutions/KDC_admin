'use client'
import { useCallback, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import type { BatchPick, PickItem } from '@/services/portal/inventory'
import { ExpiryChip } from '../inventory/shared'
import { useStoreScope } from './store-scope'

/** item id → batch id → qty (as typed). */
type Picks = Record<string, Record<string, string>>

const initialPicks = (items: PickItem[]): Picks =>
  Object.fromEntries(items.map((i) => [i.orderItemId, Object.fromEntries(i.allocated.map((a) => [a.batchId, String(a.qty)]))]))

const sum = (m: Record<string, string> | undefined) => Object.values(m ?? {}).reduce((t, v) => t + (Number(v) || 0), 0)

export interface PackChoice {
  /** Undefined: keep the allocation made when the order was assigned. */
  batches?: BatchPick[]
  valid: boolean
}

/**
 * The "Pack" step: what the server reserved for each item (earliest expiry first) and
 * the other sellable batches, so the packer can pick the ones actually on the shelf.
 */
export function PackPicker({ code, onChange }: { code: string; onChange: (c: PackChoice) => void }) {
  const { inv } = useStoreScope()
  const fetchPick = useCallback(() => inv.getPickSuggestion(code), [inv, code])
  const res = useResource(fetchPick, code)
  const [edited, setEdited] = useState<Picks | null>(null)
  const items = res.data
  const picks = edited ?? (items ? initialPicks(items) : {})

  const update = (next: Picks | null) => {
    setEdited(next)
    if (!items || !next) return onChange({ valid: true })
    const valid = items.every((i) => sum(next[i.orderItemId]) === i.qty && Object.values(next[i.orderItemId] ?? {}).every((v) => v === '' || (Number.isInteger(Number(v)) && Number(v) >= 0)))
    const batches = items.flatMap((i) => Object.entries(next[i.orderItemId] ?? {}).filter(([, q]) => Number(q) > 0).map(([batchId, q]) => ({ orderItemId: i.orderItemId, batchId, qty: Number(q) })))
    onChange({ valid, batches })
  }

  if (res.error) {
    return (
      <Panel title="Pick batches">
        <p className="text-body-sm text-ink-500" role="alert">
          Couldn’t load the batch suggestion: {res.error}{' '}
          <button type="button" className="font-medium text-brand-700 underline" onClick={res.reload}>Try again</button>
          . Packing keeps the batches reserved when the order was assigned.
        </p>
      </Panel>
    )
  }

  return (
    <Panel
      title="Pick batches"
      description="Reserved earliest expiry first (FEFO). Change the quantities to pack from other batches; each item’s total must match."
      actions={edited ? <Button variant="ghost" size="sm" onClick={() => update(null)}><RotateCcw />Use suggestion</Button> : undefined}
    >
      {!items ? (
        <div className="space-y-2" aria-busy>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((i) => {
            const chosen = picks[i.orderItemId] ?? {}
            const total = sum(chosen)
            const allocatedQty = new Map(i.allocated.map((a) => [a.batchId, a.qty]))
            // Allocated batches first, then the other candidates (both earliest expiry first).
            const rows = [
              // A candidate's `available` already counts what this order holds there.
              ...i.allocated.map((a) => ({ batchId: a.batchId, batchNo: a.batchNo, expiryDate: a.expiryDate, available: i.candidates.find((c) => c.batchId === a.batchId)?.available ?? a.qty })),
              ...i.candidates.filter((c) => !allocatedQty.has(c.batchId)),
            ]
            const ok = total === i.qty
            return (
              <fieldset key={i.orderItemId} className="rounded-tile p-3 ring-1 ring-ink-100">
                <legend className="px-1 text-body-sm font-medium text-ink-800">
                  {i.name} <span className="font-normal text-ink-400">× {i.qty}</span>
                </legend>
                <div className="mb-2 flex items-center gap-2 text-caption">
                  <StatusBadge label={ok ? `${total} of ${i.qty} picked` : `${total} of ${i.qty} picked: must be ${i.qty}`} tone={ok ? 'success' : 'danger'} />
                </div>
                {rows.length ? (
                  <ul className="divide-y divide-ink-50">
                    {rows.map((b) => {
                      const id = `pick-${i.orderItemId}-${b.batchId}`
                      const mine = allocatedQty.get(b.batchId) ?? 0
                      return (
                        <li key={b.batchId} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-body-sm">
                          <label htmlFor={id} className="min-w-0">
                            <span className="tnum font-medium text-ink-800">Batch {b.batchNo}</span>{' '}
                            <span className="text-caption text-ink-400">{mine ? `${mine} reserved for this order · ` : ''}up to {b.available}</span>
                            <span className="mt-0.5 block"><ExpiryChip expiry={b.expiryDate} /></span>
                          </label>
                          <Input
                            id={id}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={Math.max(b.available, mine)}
                            step={1}
                            value={chosen[b.batchId] ?? ''}
                            placeholder="0"
                            onChange={(e) => update({ ...picks, [i.orderItemId]: { ...chosen, [b.batchId]: e.target.value } })}
                            aria-label={`Packs of ${i.name} from batch ${b.batchNo}`}
                            aria-invalid={!ok || undefined}
                            className="tnum h-8 w-20 text-right"
                          />
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="text-caption text-critical-700">No sellable batch of this medicine in stock.</p>
                )}
              </fieldset>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
