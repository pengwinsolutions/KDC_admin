'use client'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { receiveReturn, type PharmacyReturn, type ReturnDisposition } from '@/services/pharmacy-money.service'

const DISPOSITIONS = [
  { value: 'restock', label: 'Restock (sellable)' },
  { value: 'write_off', label: 'Write off' },
]

/**
 * Records the packs that came back (POST …/receive, pharmacy.edit): per line the packs accepted
 * and whether they go back on the shelf or are written off. Issues the GST credit note.
 */
export function ReceiveDialog({ ret, open, onOpenChange, onDone }: { ret: PharmacyReturn; open: boolean; onOpenChange: (o: boolean) => void; onDone: (r: PharmacyReturn) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <Body ret={ret} onClose={() => onOpenChange(false)} onDone={onDone} /> : null}
    </Dialog>
  )
}

function Body({ ret, onClose, onDone }: { ret: PharmacyReturn; onClose: () => void; onDone: (r: PharmacyReturn) => void }) {
  // Damaged or expired packs default to a write-off; the rest back on the shelf.
  const defaultDisposition: ReturnDisposition = ret.reason === 'damaged' || ret.reason === 'expired' ? 'write_off' : 'restock'
  const [lines, setLines] = useState(() => ret.lines.map((l) => ({ lineId: l.id, receivedQty: l.qty, disposition: defaultDisposition, note: '' })))
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const set = (i: number, patch: Partial<(typeof lines)[number]>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  const submit = async () => {
    setBusy(true)
    setServerError(null)
    setErrors({})
    try {
      const r = await receiveReturn(ret.code, lines.map((l) => ({ lineId: l.lineId, receivedQty: l.receivedQty, disposition: l.disposition, note: l.note.trim() || undefined })))
      toast.success(r.creditNote ? `Received · credit note ${r.creditNote.number}` : 'Return received')
      onClose()
      onDone(r)
    } catch (err) {
      if (err instanceof ApiError) {
        const f = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, v[0]]))
        setErrors(f)
        setServerError(Object.keys(f).length ? null : errorText(err))
      } else setServerError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const total = lines.reduce((n, l) => n + l.receivedQty, 0)
  return (
    <DialogContent title={`Receive ${ret.code}`} description="Record what came back. Restocked packs return to their batch (only if it’s still active and in date); written-off packs are booked in and out, so the ledger stays traceable." className="max-w-2xl">
      <DialogBody>
        <ul className="space-y-2 pt-1">
          {ret.lines.map((l, i) => {
            const line = lines[i]
            const err = errors[`lines.${i}.receivedQty`] ?? errors[`lines.${i}.disposition`] ?? errors[`lines.${i}.note`]
            return (
              <li key={l.id} className="rounded-chip px-3 py-2.5 ring-1 ring-ink-100 ring-inset">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-body-sm font-medium text-ink-800">{l.name}</div>
                    <div className="tnum text-caption text-ink-400">{l.qty} requested{l.batchNo ? ` · batch ${l.batchNo}` : ''}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input type="number" min={0} max={l.qty} value={line.receivedQty} onChange={(e) => set(i, { receivedQty: Math.max(0, Math.min(l.qty, Math.floor(Number(e.target.value) || 0))) })} aria-label={`Packs of ${l.name} received`} className="tnum w-20 text-right" />
                    <Select value={line.disposition} onValueChange={(v) => set(i, { disposition: v as ReturnDisposition })} options={DISPOSITIONS} ariaLabel={`What happens to ${l.name}`} className="w-44" />
                  </div>
                </div>
                <Input value={line.note} onChange={(e) => set(i, { note: e.target.value })} placeholder="Note (optional), e.g. seal broken" aria-label={`Note for ${l.name}`} className="mt-2 h-8 text-caption" maxLength={255} />
                {err ? <p className="mt-1 text-caption text-critical-700">{err}</p> : null}
              </li>
            )
          })}
        </ul>
        {total === 0 ? <p className="mt-2 text-caption text-caution-700">Nothing accepted: the credit note will be for ₹0 and nothing is refunded.</p> : null}
        {serverError ? <p role="alert" className="mt-3 mb-1 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{serverError}</p> : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="success" onClick={() => void submit()} disabled={busy}>{busy ? 'Saving…' : `Receive ${total} pack${total === 1 ? '' : 's'}`}</Button>
      </DialogFooter>
    </DialogContent>
  )
}
