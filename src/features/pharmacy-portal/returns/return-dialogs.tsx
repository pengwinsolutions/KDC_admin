'use client'
import { useState } from 'react'
import { Banknote, CreditCard, PackageCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError } from '@/lib/api/errors'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { paise, receiveReturn, refundReturn, type CustomerReturn, type Disposition } from '@/services/portal/returns'

const DISPOSITIONS = [
  { value: 'restock', label: 'Restock (sellable)' },
  { value: 'write_off', label: 'Write off' },
]

interface LineState {
  receivedQty: string
  disposition: Disposition
  note: string
}

/**
 * Receive the packs of an approved return: per line how many came back and whether they
 * go back on their batch (restock) or are written off. Every line once; 0 packs credits
 * nothing for that line. The server issues the credit note on success.
 */
export function ReceiveDialog({ ret, open, onOpenChange, done }: { ret: CustomerReturn; open: boolean; onOpenChange: (o: boolean) => void; done: (r: CustomerReturn) => void }) {
  // Damaged / expired packs default to a write-off; the rest back on the shelf.
  const defaultDisposition: Disposition = ret.reason === 'damaged' || ret.reason === 'expired' ? 'write_off' : 'restock'
  const [lines, setLines] = useState<Record<number, LineState>>(() => Object.fromEntries(ret.lines.map((l) => [l.id, { receivedQty: String(l.qty), disposition: defaultDisposition, note: '' }])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (id: number, patch: Partial<LineState>) => setLines((s) => ({ ...s, [id]: { ...s[id], ...patch } }))

  const bad = ret.lines.map((l) => {
    const v = lines[l.id]?.receivedQty ?? ''
    const q = Number(v)
    return v === '' || !Number.isInteger(q) || q < 0 || q > l.qty ? `0 to ${l.qty}` : null
  })
  const total = ret.lines.reduce((t, l) => t + (Number(lines[l.id]?.receivedQty) || 0), 0)

  const submit = async () => {
    if (bad.some(Boolean)) return
    setBusy(true)
    setErrors({})
    try {
      const r = await act(
        () => receiveReturn(ret.code, ret.lines.map((l) => ({ lineId: l.id, receivedQty: Number(lines[l.id].receivedQty), disposition: lines[l.id].disposition, note: lines[l.id].note.trim() || undefined }))),
        (x) => (x.creditNote ? `Received. Credit note ${x.creditNote.number} issued` : 'Return received'),
      )
      done(r)
      onOpenChange(false)
    } catch (e) {
      if (e instanceof ApiError) setErrors(Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, v[0]])))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Receive ${ret.code}`} description="Count what came back. Restocked packs go back on their batch; written-off packs are recorded in and out again, so the trail stays complete." className="sm:max-w-2xl">
        <DialogBody className="space-y-3">
          {ret.lines.map((l, i) => {
            const st = lines[l.id]
            const err = errors[`lines.${i}.receivedQty`] ?? errors[`lines.${i}.disposition`] ?? errors[`lines.${i}.note`]
            return (
              <div key={l.id} className={cn('rounded-tile p-3 ring-1', err || bad[i] ? 'ring-critical-200' : 'ring-ink-100')}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-ink-800">{l.name}</span>
                  <span className="tnum text-caption text-ink-400">{l.batchNo ? `Batch ${l.batchNo} · ` : ''}{l.qty} asked</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-[96px_200px_minmax(0,1fr)]">
                  <div>
                    <Label htmlFor={`rq-${l.id}`}>Packs back</Label>
                    <Input id={`rq-${l.id}`} type="number" inputMode="numeric" min={0} max={l.qty} value={st.receivedQty} onChange={(e) => set(l.id, { receivedQty: e.target.value })} aria-invalid={Boolean(bad[i]) || undefined} className="tnum" />
                  </div>
                  <div>
                    <Label htmlFor={`rd-${l.id}`}>Goes to</Label>
                    <Select id={`rd-${l.id}`} value={st.disposition} onValueChange={(v) => set(l.id, { disposition: v as Disposition })} options={DISPOSITIONS} ariaLabel="Disposition" />
                  </div>
                  <div>
                    <Label htmlFor={`rn-${l.id}`}>Note (optional)</Label>
                    <Input id={`rn-${l.id}`} value={st.note} maxLength={255} onChange={(e) => set(l.id, { note: e.target.value })} placeholder={st.disposition === 'write_off' ? 'e.g. Strip crushed' : 'e.g. Seal intact'} />
                  </div>
                </div>
                {bad[i] ? <p className="mt-1 text-caption text-critical-700">Enter {bad[i]}.</p> : err ? <p className="mt-1 text-caption text-critical-700" role="alert">{err}</p> : null}
              </div>
            )
          })}
          {errors.lines ? <p className="text-caption text-critical-700" role="alert">{errors.lines}</p> : null}
          <p className="text-caption text-ink-500">A GST credit note is issued against the invoice for the packs you accept ({total} in all). Refund it next.</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy || bad.some(Boolean)}><PackageCheck />{busy ? 'Saving…' : 'Receive and issue credit note'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Refund the credit note. Online: sent back through the payment gateway (KDC+ pays it from
 * what it holds). Cash on delivery: your store hands the cash back and records the voucher
 * reference; it is netted from the cash your riders hold at settlement.
 */
export function RefundDialog({ ret, open, onOpenChange, done }: { ret: CustomerReturn; open: boolean; onOpenChange: (o: boolean) => void; done: (r: CustomerReturn) => void }) {
  const cash = ret.paymentMethod === 'cod'
  const [reference, setReference] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const amount = ret.creditNote?.totalPaise ?? 0
  const refOk = !cash || reference.trim().length >= 2

  const submit = async () => {
    if (!refOk) return setError('Enter the voucher or receipt reference (at least 2 characters).')
    setBusy(true)
    setError(null)
    try {
      done(await act(() => refundReturn(ret.code, cash ? reference.trim() : undefined), cash ? 'Cash refund recorded' : 'Refund sent to the payment gateway'))
      onOpenChange(false)
    } catch (e) {
      if (e instanceof ApiError) setError(e.fields.reference?.[0] ?? e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Refund ${paise(amount)}`} description={`Credit note ${ret.creditNote?.number ?? ''} for ${ret.orderCode}. A refund is made once.`}>
        <DialogBody className="space-y-4">
          <div className={cn('flex items-start gap-3 rounded-tile p-3 ring-1', cash ? 'bg-caution-50/60 ring-caution-100' : 'bg-brand-50/60 ring-brand-100')}>
            {cash ? <Banknote className="mt-0.5 size-5 shrink-0 text-caution-600" aria-hidden /> : <CreditCard className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />}
            <div className="text-body-sm">
              <p className="font-medium text-ink-800">{cash ? 'Cash on delivery: hand the cash back' : 'Paid online: refund through the gateway'}</p>
              <p className="text-caption text-ink-500">
                {cash
                  ? 'Your store pays this refund. It is deducted from the cash your riders hold when the period is settled.'
                  : 'KDC+ refunds it to the patient’s original payment method, usually within 5–7 working days. It reduces your settlement.'}
              </p>
            </div>
          </div>
          {cash ? (
            <div>
              <Label htmlFor="refund-ref">Voucher / receipt reference <span className="text-critical-600">*</span></Label>
              <Input id="refund-ref" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} placeholder="e.g. CASH-VCH-0142" aria-invalid={Boolean(error) || undefined} autoFocus />
              <p className="mt-1 text-caption text-ink-400">Paid by: your store.</p>
            </div>
          ) : null}
          {error ? <p className="text-caption text-critical-700" role="alert">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy || !amount}>{busy ? 'Refunding…' : cash ? `Record cash refund of ${paise(amount)}` : `Refund ${paise(amount)}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Reject with a reason the patient sees (3–255 characters). */
export function RejectDialog({ ret, open, onOpenChange, onReject }: { ret: CustomerReturn; open: boolean; onOpenChange: (o: boolean) => void; onReject: (note: string) => Promise<void> }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const t = note.trim()
  const invalid = t.length < 3 || t.length > 255
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Reject ${ret.code}?`} description="The patient is told why. Nothing is credited or refunded.">
        <DialogBody>
          <Label htmlFor="reject-note">Reason for the patient <span className="text-critical-600">*</span></Label>
          <Textarea id="reject-note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The seal is broken and the strip was opened after delivery." autoFocus />
          <p className="mt-1 text-caption text-ink-400">{t.length}/255</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={busy || invalid}
            onClick={async () => {
              setBusy(true)
              try {
                await onReject(t)
                onOpenChange(false)
              } catch {
                // act() toasted it; keep the dialog open.
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Rejecting…' : 'Reject return'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
