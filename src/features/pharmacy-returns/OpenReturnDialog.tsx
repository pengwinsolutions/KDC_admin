'use client'
import { useRef, useState } from 'react'
import { ImagePlus, Loader2, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { RETURN_REASON_LABEL, openReturn, uploadReturnPhoto, type PharmacyReturn, type ReturnReason } from '@/services/pharmacy-money.service'
import { getOrder } from '@/services/pharmacy.service'
import type { PharmacyOrder } from '@/types'

const REASONS = (Object.keys(RETURN_REASON_LABEL) as ReturnReason[]).map((r) => ({ value: r, label: RETURN_REASON_LABEL[r] }))

/**
 * KDC+ support opens a return on the patient's behalf (POST /admin/pharmacy/orders/:code/returns,
 * pharmacy.edit). After the return window it needs "override the window" and a note (audited).
 */
export function OpenReturnDialog({ open, onOpenChange, onOpened, orderCode }: { open: boolean; onOpenChange: (o: boolean) => void; onOpened: (r: PharmacyReturn) => void; orderCode?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <Body initialCode={orderCode ?? ''} onClose={() => onOpenChange(false)} onOpened={onOpened} /> : null}
    </Dialog>
  )
}

function Body({ initialCode, onClose, onOpened }: { initialCode: string; onClose: () => void; onOpened: (r: PharmacyReturn) => void }) {
  const [code, setCode] = useState(initialCode)
  const [order, setOrder] = useState<PharmacyOrder | null>(null)
  const [finding, setFinding] = useState(false)
  const [findError, setFindError] = useState<string | null>(null)
  const [qty, setQty] = useState<Record<string, number>>({})
  const [reason, setReason] = useState<ReturnReason | ''>('')
  const [note, setNote] = useState('')
  const [override, setOverride] = useState(false)
  const [photos, setPhotos] = useState<{ id: number; name: string }[]>([])
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const find = async () => {
    const c = code.trim().toUpperCase()
    if (!c) return
    setFinding(true)
    setFindError(null)
    try {
      const o = await getOrder(c)
      setOrder(o)
      setQty({})
      if (o.status !== 'delivered') setFindError(`This order is ${o.status.replace(/_/g, ' ')}: only delivered orders can be returned.`)
    } catch (err) {
      setOrder(null)
      setFindError(err instanceof ApiError && err.status === 404 ? 'No pharmacy order with that code.' : errorText(err))
    } finally {
      setFinding(false)
    }
  }

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setUploading(true)
    try {
      for (const f of Array.from(files).slice(0, 5 - photos.length)) {
        const up = await uploadReturnPhoto(f)
        setPhotos((p) => [...p, { id: up.id, name: up.name }])
      }
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const lines = order?.lines ?? []
  const chosen = lines.map((l, i) => ({ l, i, q: qty[l.itemId ?? String(i)] ?? 0 })).filter((x) => x.q > 0)

  const submit = async () => {
    if (!order) return
    const e: Record<string, string> = {}
    if (!reason) e.reason = 'Choose a reason.'
    if (!chosen.length) e.lines = 'Choose at least one pack to return.'
    if ((reason === 'other' || override) && note.trim().length < 3) e.note = override ? 'Say why the return window is overridden (kept in the audit log).' : 'Describe the problem.'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    setServerError(null)
    try {
      const r = await openReturn(order.id, {
        reason: reason as ReturnReason,
        note: note.trim() || undefined,
        lines: chosen.map((x) => ({ orderItemId: Number(x.l.itemId), qty: x.q })),
        photoFileIds: photos.length ? photos.map((p) => p.id) : undefined,
        overrideWindow: override || undefined,
      })
      toast.success(`Return ${r.code} opened`)
      onClose()
      onOpened(r)
    } catch (err) {
      if (err instanceof ApiError) {
        const f = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, v[0]]))
        setErrors(f)
        setServerError(err.status === 409 && /within/i.test(err.message) && !override ? `${err.message} Tick “Override the return window” to open it anyway.` : Object.keys(f).length ? null : errorText(err))
      } else setServerError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent title="Open a return for a patient" description="On the patient’s behalf (e.g. after a support call). The pharmacy is told and handles it as usual." className="max-w-2xl">
      <DialogBody>
        <div className="flex gap-2 pt-1">
          <Input value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void find()} placeholder="Order code, e.g. KDC-PH-SCDGVD49" aria-label="Order code" className="tnum" autoFocus />
          <Button variant="secondary" onClick={() => void find()} disabled={finding || !code.trim()}>{finding ? <Loader2 className="animate-spin" /> : <Search />}Find</Button>
        </div>
        {findError ? <p className="mt-2 text-caption text-critical-700" role="alert">{findError}</p> : null}

        {order && order.status === 'delivered' ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm">
              <span><span className="font-medium text-ink-800">{order.patientName}</span> <span className="text-ink-400">· {order.pharmacyName}</span></span>
              <span className="flex items-center gap-2 text-caption text-ink-500">Placed {dateTime(order.placedAt)} <StatusBadge status={order.status} /></span>
            </div>

            <div>
              <Label>Packs to return <span className="text-critical-600">*</span></Label>
              <ul className="divide-y divide-ink-50 rounded-chip ring-1 ring-ink-100 ring-inset">
                {lines.map((l, i) => {
                  const key = l.itemId ?? String(i)
                  const err = errors[`lines.${chosen.findIndex((x) => x.i === i)}.qty`]
                  return (
                    <li key={key} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-body-sm font-medium text-ink-800">{l.name}</div>
                        <div className="text-caption text-ink-400">{l.qty} delivered{l.batches?.length ? ` · batch ${l.batches.map((b) => b.batchNo).join(', ')}` : ''}</div>
                        {err && chosen.some((x) => x.i === i) ? <div className="text-caption text-critical-700">{err}</div> : null}
                      </div>
                      <Input type="number" min={0} max={l.qty} value={qty[key] ?? 0} onChange={(e) => setQty((q) => ({ ...q, [key]: Math.max(0, Math.min(l.qty, Math.floor(Number(e.target.value) || 0))) }))} aria-label={`Packs of ${l.name} to return`} className="tnum w-20 text-right" />
                    </li>
                  )
                })}
              </ul>
              {errors.lines ? <p className="mt-1 text-caption text-critical-700">{errors.lines}</p> : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="ret-reason">Reason <span className="text-critical-600">*</span></Label>
                <Select id="ret-reason" value={reason} onValueChange={(v) => setReason(v as ReturnReason)} options={REASONS} placeholder="Choose" invalid={Boolean(errors.reason)} ariaLabel="Reason" />
                {errors.reason ? <p className="mt-1 text-caption text-critical-700">{errors.reason}</p> : null}
              </div>
              <div>
                <Label>Photos <span className="text-caption font-normal text-ink-400">(optional, up to 5)</span></Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {photos.map((p) => (
                    <span key={p.id} className="inline-flex max-w-[160px] items-center gap-1 rounded bg-ink-50 px-1.5 py-0.5 text-caption text-ink-700">
                      <span className="truncate">{p.name}</span>
                      <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))}><X className="size-3" /></button>
                    </span>
                  ))}
                  {photos.length < 5 ? <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}Add</Button> : null}
                  <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void addPhotos(e.target.files)} />
                </div>
                {errors.photoFileIds ? <p className="mt-1 text-caption text-critical-700">{errors.photoFileIds}</p> : null}
              </div>
            </div>

            <label className={cn('flex cursor-pointer items-start gap-2.5 rounded-chip px-3 py-2.5 ring-1 ring-inset', override ? 'bg-caution-50 ring-caution-200' : 'ring-ink-100')}>
              <Checkbox checked={override} onCheckedChange={(v) => setOverride(v === true)} className="mt-0.5" />
              <span>
                <span className="block text-body-sm font-medium text-ink-800">Override the return window</span>
                <span className="block text-caption text-ink-500">Open it even though the patient’s return window has passed. Recorded in the audit log with your note.</span>
              </span>
            </label>

            <div>
              <Label htmlFor="ret-note">Note{reason === 'other' || override ? <span className="text-critical-600"> *</span> : null}</Label>
              <Textarea id="ret-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={override ? 'Why the window is overridden, e.g. TEST: patient was travelling' : 'What went wrong (the pharmacy sees it)'} aria-invalid={Boolean(errors.note)} maxLength={500} />
              {errors.note ? <p className="mt-1 text-caption text-critical-700">{errors.note}</p> : null}
            </div>
          </div>
        ) : null}
        {serverError ? <p role="alert" className="mt-3 mb-1 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{serverError}</p> : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={() => void submit()} disabled={busy || !order || order.status !== 'delivered'}>{busy ? 'Opening…' : 'Open return'}</Button>
      </DialogFooter>
    </DialogContent>
  )
}
