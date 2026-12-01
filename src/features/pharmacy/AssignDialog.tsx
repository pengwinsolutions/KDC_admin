'use client'
import { useCallback, useState } from 'react'
import { AlertTriangle, Ban, CalendarOff, CheckCircle2, Clock4, Loader2, MapPinOff, PackageX, PauseCircle, Search, ShieldAlert, Store, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { getAssignOptions, assignToPharmacy, type AssignOption, type AssignRule } from '@/services/pharmacy-partner.service'
import { opsOf, type AdminPharmacyOrder } from '@/services/pharmacy.service'
import { declineLabel, type OrderDecline } from '@/services/portal/delivery'
import type { PharmacyOrder } from '@/types'
import { Chip, type ChipTone } from './partner/shared'

/** How each assignment rule reads as a chip (docs/pharmacy-wave3-api.md, "Admin assignment"). */
const RULE: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  inactive: { label: 'Inactive', icon: Ban },
  compliance_hold: { label: 'Compliance hold', icon: ShieldAlert },
  paused: { label: 'Paused', icon: PauseCircle },
  holiday: { label: 'Holiday', icon: CalendarOff },
  closed_for_slot: { label: 'Closed for the slot', icon: Clock4 },
  pincode_not_served: { label: 'PIN code not served', icon: MapPinOff },
  closed_now: { label: 'Closed now', icon: Clock4 },
  no_service_area: { label: 'No service area', icon: MapPinOff },
  other_city: { label: 'Another city', icon: MapPinOff },
}
const ruleChip = (r: AssignRule, tone: ChipTone) => {
  const x = RULE[r.code] ?? { label: r.code.replace(/_/g, ' '), icon: AlertTriangle }
  return <Chip key={r.code} tone={tone} icon={x.icon} title={r.message}>{x.label}</Chip>
}

type Group = 'ready' | 'override' | 'blocked'
const groupOf = (o: AssignOption): Group => (!o.stock.ok ? 'blocked' : o.ok ? 'ready' : o.canOverride ? 'override' : 'blocked')
const GROUP_LABEL: Record<Group, string> = { ready: 'Ready to take it', override: 'Refused, can be overridden', blocked: 'Can’t take it' }

/**
 * Admin: assign (or reassign) a pharmacy order with the Wave 3 store rules. Every active
 * pharmacy is listed with its stock and any refusal; an overridable refusal allows "Assign
 * anyway" with a required reason (audited, the other admins are told). Compliance hold,
 * inactive and short stock can't be overridden.
 */
export function AssignDialog({ order, onClose, onDone }: { order: PharmacyOrder | null; onClose: () => void; onDone: (o: AdminPharmacyOrder) => void }) {
  return (
    <Dialog open={Boolean(order)} onOpenChange={(o) => !o && onClose()}>
      {order ? <Body key={order.id} order={order} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  )
}

function Body({ order, onClose, onDone }: { order: PharmacyOrder; onClose: () => void; onDone: (o: AdminPharmacyOrder) => void }) {
  const fetcher = useCallback(() => getAssignOptions(order.id), [order.id])
  const res = useResource(fetcher, order.id)
  const ops = opsOf(order)
  const declines: OrderDecline[] = ops?.declines ?? []
  const declined = new Map(declines.map((d) => [d.pharmacy?.code ?? '', d]))
  const last = declines[declines.length - 1]
  const [choice, setChoice] = useState('')
  const [q, setQ] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [refusals, setRefusals] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const rows = res.data ?? []
  const shown = rows.filter((o) => !q || `${o.name} ${o.code} ${o.locality ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  const picked = rows.find((o) => o.code === (choice || rows.find((r) => groupOf(r) === 'ready' && !r.current && !declined.has(r.code))?.code))
  const needsOverride = Boolean(picked && groupOf(picked) === 'override')
  const reassign = Boolean(order.pharmacyId || ops?.handedBackAt)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!picked) return setError('Choose a pharmacy.')
    if (picked.current) return setError('It already has this order.')
    if (groupOf(picked) === 'blocked') return setError('This pharmacy can’t take the order.')
    const why = reason.trim()
    if (needsOverride && (why.length < 5 || why.length > 255)) return setError('Say why you’re assigning it anyway (5–255 characters).')
    // Keep this choice when the list reloads (after a refusal).
    setChoice(picked.code)
    setBusy(true)
    setError(null)
    setRefusals([])
    try {
      const r = await assignToPharmacy(order.id, picked.code, needsOverride ? { reason: why } : undefined)
      toast.success(r.overridden.length ? `Assigned to ${r.order.pharmacyName} anyway` : `Assigned to ${r.order.pharmacyName}`)
      for (const w of r.warnings) toast.warning(w.message)
      onDone(r.order)
      onClose()
    } catch (err) {
      setBusy(false)
      if (err instanceof ApiError && err.errorCode === 'assignment_refused') {
        const list = Array.isArray(err.details?.refusals) ? (err.details.refusals as { message?: string }[]).map((x) => String(x.message ?? '')) : []
        setError(err.message)
        setRefusals(list.filter((m) => m && m !== err.message))
        res.reload()
      } else setError(err instanceof ApiError ? (err.fields.pharmacyCode?.[0] ?? err.fields.overrideReason?.[0] ?? err.message) : errorText(err))
    }
  }

  const groups = (['ready', 'override', 'blocked'] as Group[]).map((g) => ({ g, items: shown.filter((o) => groupOf(o) === g).sort((a, b) => Number(declined.has(a.code)) - Number(declined.has(b.code))) })).filter((x) => x.items.length)
  return (
    <DialogContent
      title={reassign ? `Reassign ${order.id}` : `Assign ${order.id} to a pharmacy`}
      description={`${ops?.handedBackAt && last ? `${last.pharmacy?.name ?? 'The pharmacy'} handed it back: ${declineLabel(last.reasonCode)}${last.note ? ` (“${last.note}”)` : ''}. ` : ''}Stock is reserved from the pharmacy’s batches, earliest expiry first; its accept clock starts afresh. The order’s status doesn’t change.`}
      className="max-w-2xl"
    >
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="space-y-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pharmacy, code or locality" aria-label="Search pharmacies" className="h-9 pl-9" />
          </div>
          {res.error ? (
            <p className="text-caption text-critical-700">Couldn’t load pharmacies: {res.error} <button type="button" className="underline" onClick={res.reload}>Retry</button></p>
          ) : !res.data ? (
            <div className="flex h-32 items-center justify-center text-ink-400"><Loader2 className="size-5 animate-spin" /></div>
          ) : !shown.length ? (
            <p className="rounded-chip bg-ink-50 px-3 py-3 text-body-sm text-ink-600">{q ? 'No pharmacy matches.' : 'No active pharmacies.'}</p>
          ) : (
            <div role="radiogroup" aria-label="Pharmacy" className="scrollbar-thin max-h-[52vh] space-y-3 overflow-y-auto pr-1">
              {groups.map(({ g, items }) => (
                <fieldset key={g} className="space-y-1.5">
                  <legend className="mb-1 flex items-center gap-1.5 text-caption font-semibold tracking-wide text-ink-400 uppercase">
                    <span className={cn('size-2 rounded-full', g === 'ready' ? 'bg-vital-500' : g === 'override' ? 'bg-caution-500' : 'bg-ink-300')} aria-hidden />
                    {GROUP_LABEL[g]} <span className="tnum font-normal">({items.length})</span>
                  </legend>
                  {items.map((o) => <OptionRow key={o.code} o={o} group={g} on={picked?.code === o.code} declined={declined.get(o.code)} onPick={() => { setChoice(o.code); setError(null); setRefusals([]) }} />)}
                </fieldset>
              ))}
            </div>
          )}
          {needsOverride && picked ? (
            <div className="rounded-tile bg-caution-50 p-3 ring-1 ring-caution-200 ring-inset">
              <p className="mb-1 flex items-center gap-1.5 text-body-sm font-medium text-caution-800"><AlertTriangle className="size-4" />Assign anyway?</p>
              <ul className="mb-2 list-disc space-y-0.5 pl-5 text-caption text-caution-800">{picked.refusals.map((r) => <li key={r.code}>{r.message}</li>)}</ul>
              <Label htmlFor="override-reason">Reason for overriding <span className="text-critical-600">*</span></Label>
              <Textarea id="override-reason" value={reason} onChange={(e) => { setReason(e.target.value.slice(0, 255)); setError(null) }} placeholder="e.g. Confirmed by phone: the pharmacist is in and can deliver to this PIN code today" rows={2} aria-invalid={Boolean(error) && reason.trim().length < 5} />
              <p className="mt-1 text-caption text-caution-700">Recorded in the order history and the audit log; the other pharmacy admins are told.</p>
            </div>
          ) : null}
          {error ? (
            <div role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">
              <p className="font-medium">{error}</p>
              {refusals.length ? <ul className="mt-1 list-disc pl-5">{refusals.map((m) => <li key={m}>{m}</li>)}</ul> : null}
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant={needsOverride ? 'gold' : 'primary'} disabled={busy || !picked || picked.current || groupOf(picked) === 'blocked'}>
            <Store />
            {busy ? 'Assigning…' : needsOverride ? 'Assign anyway' : reassign ? 'Reassign' : 'Assign'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

function OptionRow({ o, group, on, declined, onPick }: { o: AssignOption; group: Group; on: boolean; declined?: OrderDecline; onPick: () => void }) {
  const disabled = group === 'blocked' || o.current
  const why = !o.stock.ok ? 'Not enough stock' : o.refusals.find((r) => !r.overridable)?.message
  return (
    <label className={cn('flex gap-3 rounded-tile px-3 py-2.5 ring-1 ring-inset transition-colors', disabled ? 'cursor-not-allowed bg-ink-50/50 ring-ink-100' : 'cursor-pointer', !disabled && (on ? (group === 'override' ? 'bg-caution-50 ring-caution-300' : 'bg-brand-50 ring-brand-300') : 'ring-ink-100 hover:bg-ink-50'))}>
      <input type="radio" name="assign-pharmacy" value={o.code} checked={on} disabled={disabled} onChange={onPick} className="mt-1 size-4 accent-brand-600" aria-describedby={`assign-${o.code}-why`} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn('text-body-sm font-medium', disabled ? 'text-ink-500' : 'text-ink-900')}>{o.name}</span>
          {o.kind === 'house' ? <Chip tone="info">KDC+ Store</Chip> : null}
          {o.current ? <Chip tone="info">Has it now</Chip> : null}
          {declined ? <Chip tone="muted" icon={Undo2} title={declined.note ?? undefined}>Declined: {declineLabel(declined.reasonCode).toLowerCase()}</Chip> : null}
          {group === 'ready' && !o.warnings.length ? <Chip tone="ok" icon={CheckCircle2}>Ready</Chip> : null}
        </span>
        <span className="tnum block text-caption text-ink-400">{[o.code, o.locality].filter(Boolean).join(' · ')}</span>
        {o.refusals.length || o.warnings.length || !o.stock.ok ? (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {o.refusals.map((r) => ruleChip(r, r.overridable ? 'warn' : 'bad'))}
            {!o.stock.ok ? <Chip tone="bad" icon={PackageX}>Short stock</Chip> : null}
            {o.warnings.map((w) => ruleChip(w, 'muted'))}
          </span>
        ) : null}
        <span id={`assign-${o.code}-why`} className="mt-1 block space-y-0.5">
          {o.refusals.map((r) => <span key={r.code} className={cn('block text-caption', r.overridable ? 'text-caution-700' : 'text-critical-700')}>{r.message}{r.overridable ? '' : ' Can’t be overridden.'}</span>)}
          {o.stock.short.map((s) => <span key={s.name} className="tnum block text-caption text-critical-700">{s.name}: {s.unavailable ? 'marked unavailable' : `needs ${s.need}, has ${s.available}`}</span>)}
          {o.warnings.map((w) => <span key={w.code} className="block text-caption text-ink-400">{w.message}</span>)}
          {disabled && why && !o.refusals.length && o.stock.ok ? <span className="block text-caption text-critical-700">{why}</span> : null}
        </span>
      </span>
    </label>
  )
}
