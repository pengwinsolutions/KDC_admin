'use client'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowRight, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { RETURN_REASON_LABEL, type FromBatchesResult, type ReturnReason } from '@/services/portal/stock-control'
import { SupplierPicker, type SupplierRef } from '../../kdc-store/SupplierPicker'
import { useStoreScope } from '../store-scope'

export type ReturnSource = { kind: 'batches'; batchIds: string[]; label: string; reason: ReturnReason } | { kind: 'recall'; code: string; label: string }

/**
 * "Return to supplier": draft supplier returns, one per supplier the batches were last
 * received from, with all their free packs. Batches with no known supplier need one
 * picked here. Nothing leaves stock until a draft is dispatched.
 */
export function ReturnToSupplierDialog({ source, onClose, onDone }: { source: ReturnSource | null; onClose: () => void; onDone?: (r: FromBatchesResult) => void }) {
  return (
    <Dialog open={Boolean(source)} onOpenChange={(o) => !o && onClose()}>
      {source ? <Body key={source.kind === 'recall' ? source.code : source.batchIds.join(',')} source={source} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  )
}

function Body({ source, onClose, onDone }: { source: ReturnSource; onClose: () => void; onDone?: (r: FromBatchesResult) => void }) {
  const { href, stock } = useStoreScope()
  const [reason, setReason] = useState<ReturnReason>(source.kind === 'batches' ? source.reason : 'recall')
  const [supplier, setSupplier] = useState<SupplierRef | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<FromBatchesResult | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = source.kind === 'recall' ? await stock.returnRecalled(source.code, supplier?.code) : await stock.returnsFromBatches(source.batchIds, reason, supplier?.code)
      setResult(r)
      onDone?.(r)
      if (r.created.length) toast.success(`${r.created.length} draft return${r.created.length === 1 ? '' : 's'} created`)
      else toast.message('No draft created: see why below.')
    } catch (x) {
      toast.error(errorText(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent title="Return to supplier" description={`${source.label}. Draft returns are made per supplier, with every free pack (reserved stock stays). Check and dispatch each draft.`} className="max-w-lg">
      {result ? (
        <>
          <DialogBody className="space-y-4 pb-2">
            {result.created.length ? (
              <div>
                <p className="mb-2 text-caption font-medium text-ink-600">Drafts created</p>
                <ul className="divide-y divide-ink-50 rounded-tile ring-1 ring-inset ring-ink-50">
                  {result.created.map((c) => (
                    <li key={c.code}>
                      <Link href={href(`/supplier-returns/${encodeURIComponent(c.code)}`)} className="flex items-center justify-between gap-3 px-3 py-2 text-body-sm hover:bg-ink-50/60">
                        <span className="min-w-0">
                          <span className="tnum font-medium text-ink-800">{c.code}</span> <span className="text-ink-500">· {c.supplier?.name ?? '—'}</span>
                          <span className="block text-caption text-ink-400">{count(c.lines)} batch{c.lines === 1 ? '' : 'es'} · {count(c.packs)} packs</span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-ink-300" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {result.skipped.length ? (
              <div>
                <p className="mb-2 text-caption font-medium text-caution-700">Not included ({result.skipped.length})</p>
                <ul className="space-y-1 text-caption text-ink-600">
                  {result.skipped.map((s) => (
                    <li key={s.batchId}><span className="tnum font-medium">{s.batchNo || s.batchId}</span>: {s.reason}</li>
                  ))}
                </ul>
                {!supplier ? <p className="mt-2 text-caption text-ink-500">Batches with no known supplier: pick one and try again.</p> : null}
              </div>
            ) : null}
          </DialogBody>
          <DialogFooter>
            {result.skipped.length && !supplier ? <Button type="button" variant="secondary" onClick={() => setResult(null)}>Pick a supplier</Button> : null}
            <Button type="button" onClick={onClose}>Done</Button>
          </DialogFooter>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="space-y-4 pb-2">
            {source.kind === 'batches' ? (
              <div>
                <Label htmlFor="rts-reason">Reason</Label>
                <Select id="rts-reason" value={reason} onValueChange={(v) => setReason(v as ReturnReason)} options={(['expired', 'near_expiry', 'damaged', 'wrong_item'] as const).map((x) => ({ value: x, label: RETURN_REASON_LABEL[x] }))} />
              </div>
            ) : (
              <p className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Reason: recall. The drafts are linked to {source.code}, so KDC+ sees what went back.</p>
            )}
            <div>
              <Label htmlFor="rts-supplier">Supplier for batches with no known supplier <span className="font-normal text-ink-400">(optional)</span></Label>
              <SupplierPicker id="rts-supplier" value={supplier} onPick={(s) => setSupplier({ code: s.code, name: s.name, gstin: s.gstin })} onClear={() => setSupplier(null)} describedBy="rts-supplier-hint" />
              <p id="rts-supplier-hint" className="mt-1 text-caption text-ink-500">Batches received against a supplier go back to that supplier either way.</p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}><Undo2 />{busy ? 'Creating…' : 'Create draft returns'}</Button>
          </DialogFooter>
        </form>
      )}
    </DialogContent>
  )
}
