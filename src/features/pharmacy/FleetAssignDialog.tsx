'use client'
import { useCallback, useState } from 'react'
import { Bike, Loader2, MapPinOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { VEHICLE_LABEL } from '@/services/agents.types'
import { dispatchToFleetAgent, listFleetCandidates } from '@/services/fleet.service'
import { opsOf, type AdminPharmacyOrder } from '@/services/pharmacy.service'
import { MAX_DELIVERY_ATTEMPTS } from '@/services/portal/delivery'
import type { PharmacyOrder } from '@/types'

/** Orders KDC+ can give to (or move between) its delivery agents. */
export const FLEET_STATUSES = ['packed', 'out_for_delivery', 'delivery_failed']
export const canGiveToFleet = (o: PharmacyOrder) => {
  const ops = opsOf(o)
  if (!ops || !o.pharmacyId || !FLEET_STATUSES.includes(o.status)) return false
  return o.status !== 'delivery_failed' || ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS
}
export const fleetActionLabel = (o: PharmacyOrder) => (o.status === 'out_for_delivery' ? 'Reassign to KDC+ agent' : o.status === 'delivery_failed' ? 'Send out with KDC+ agent' : 'Assign KDC+ agent')

/**
 * Admin: pick an available KDC+ delivery agent in the pharmacy's city and dispatch to them.
 * Packed → out for delivery; failed → out again (next attempt); out → reassign (same code).
 */
export function FleetAssignDialog({ order, onClose, onDone }: { order: PharmacyOrder | null; onClose: () => void; onDone: (o: AdminPharmacyOrder) => void }) {
  return (
    <Dialog open={Boolean(order)} onOpenChange={(o) => !o && onClose()}>
      {order ? <Body key={order.id} order={order} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  )
}

function Body({ order, onClose, onDone }: { order: PharmacyOrder; onClose: () => void; onDone: (o: AdminPharmacyOrder) => void }) {
  const ops = opsOf(order)
  const fleetCode = ops?.riderKind === 'fleet' ? (ops.fleetAgent?.code ?? null) : null
  // Out now: that agent has it (reassign needs someone else). Failed: they may take it out again.
  const current = order.status === 'out_for_delivery' ? fleetCode : null
  const last = order.status === 'delivery_failed' ? fleetCode : null
  const fetcher = useCallback(() => listFleetCandidates(order), [order])
  const res = useResource(fetcher, order.id)
  const [choice, setChoice] = useState<string>('')
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const rows = (res.data?.rows ?? []).filter((r) => !q || `${r.name} ${r.code}`.toLowerCase().includes(q.toLowerCase()))
  const picked = choice || rows.find((r) => r.covers && r.code !== current)?.code || ''
  const s = order.status
  const reassign = s === 'out_for_delivery'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!picked) return setError('Choose an agent.')
    if (picked === current) return setError('This agent already has the order.')
    setBusy(true)
    setError(null)
    try {
      const r = await act(() => dispatchToFleetAgent(order.id, picked), (x) => `Given to ${x.rider ?? 'the delivery agent'}`)
      onDone(r)
      onClose()
    } catch (err) {
      setBusy(false)
      setError(err instanceof ApiError ? (err.fields.fleetAgentCode?.[0] ?? err.message) : errorText(err))
    }
  }

  const description = reassign
    ? `Out with ${ops?.rider?.name ?? 'a rider'}${ops?.riderKind === 'fleet' ? ' (KDC+ agent)' : ops?.riderKind === 'staff' ? ' (pharmacy staff)' : ''}. The new agent takes the same attempt and delivery code; ${order.patientName} is told who is coming${ops?.riderKind === 'fleet' ? ' and the previous agent is notified' : ''}.`
    : s === 'delivery_failed'
      ? `Attempt ${(ops?.delivery.attempts ?? 0) + 1} of ${MAX_DELIVERY_ATTEMPTS}. ${order.patientName} gets a new delivery code.`
      : `${order.pharmacyName}: the agent picks it up and ${order.patientName} gets the 4-digit delivery code.`

  return (
    <DialogContent title={reassign ? `Reassign ${order.id}` : `Give ${order.id} to a KDC+ agent`} description={description} className="max-w-lg">
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="space-y-2 pb-2">
          <div className="flex items-center gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code" aria-label="Search agents" className="h-9" />
            {res.data?.city ? <span className="shrink-0 text-caption text-ink-500">{res.data.city}</span> : null}
          </div>
          {res.error ? (
            <p className="text-caption text-critical-700">Couldn’t load agents: {res.error} <button type="button" className="underline" onClick={res.reload}>Retry</button></p>
          ) : !res.data ? (
            <div className="flex h-24 items-center justify-center text-ink-400"><Loader2 className="size-5 animate-spin" /></div>
          ) : !rows.length ? (
            <p className="rounded-chip bg-ink-50 px-3 py-3 text-body-sm text-ink-600">
              {q ? 'No agent matches.' : `No active delivery agents${res.data.city ? ` in ${res.data.city}` : ''}. Give an agent the Medicine delivery skill under Labs → Field & delivery agents.`}
            </p>
          ) : (
            <fieldset className="scrollbar-thin max-h-[46vh] space-y-1.5 overflow-y-auto pr-1">
              <legend className="sr-only">Delivery agent</legend>
              {rows.map((r) => {
                const on = picked === r.code
                const isCurrent = r.code === current
                return (
                  <label key={r.code} className={cn('flex cursor-pointer items-center gap-3 rounded-tile px-3 py-2 ring-1 ring-inset transition-colors', on ? 'bg-brand-50 ring-brand-300' : 'ring-ink-100 hover:bg-ink-50', isCurrent && 'cursor-default opacity-60')}>
                    <input type="radio" name="fleet-agent" value={r.code} checked={on} disabled={isCurrent} onChange={() => { setChoice(r.code); setError(null) }} className="size-4 accent-brand-600" />
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-ink-500 ring-1 ring-ink-100"><Bike className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-sm font-medium text-ink-800">
                        {r.name} <span className="tnum font-normal text-ink-400">{r.code}</span>
                        {isCurrent ? <span className="ml-1 text-caption font-normal text-brand-700">· has it now</span> : r.code === last ? <span className="ml-1 text-caption font-normal text-ink-500">· last attempt</span> : null}
                      </span>
                      <span className="tnum block truncate text-caption text-ink-500">
                        {[r.vehicleType ? VEHICLE_LABEL[r.vehicleType] : 'Vehicle not recorded', r.outNow ? `${r.outNow} out now` : 'None out', `${r.labJobsToday + r.outNow} job${r.labJobsToday + r.outNow === 1 ? '' : 's'} today`].join(' · ')}
                      </span>
                      {!r.covers ? <span className="flex items-center gap-1 text-caption text-caution-700"><MapPinOff className="size-3" />Doesn’t list {[res.data?.pharmacyPincode, res.data?.dropPincode].filter(Boolean).join(' or ') || 'this area'}</span> : null}
                    </span>
                    <span className={cn('tnum shrink-0 text-right text-caption', r.cashInHand ? 'text-ink-600' : 'text-ink-300')} title="Cash in hand (KDC+ custody)">{rupee(r.cashInHand)}<span className="block text-ink-400">in hand</span></span>
                  </label>
                )
              })}
            </fieldset>
          )}
          {(order as Partial<AdminPharmacyOrder>).paymentMethod === 'cod' ? <p className="rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-700">Cash on delivery: the agent collects {rupee(order.total)} and holds it for KDC+ (not the pharmacy).</p> : null}
          {error ? <p role="alert" className="text-caption text-critical-700">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !picked || picked === current}><Bike />{busy ? 'Working…' : reassign ? 'Reassign' : 'Give to agent'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
