'use client'
import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Bike, Camera, CheckCircle2, Lock, UserRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { create } from 'zustand'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { ApiError, errorText } from '@/lib/api/errors'
import { rupee, toDateInput } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import {
  CANCEL_REASONS,
  DECLINE_REASONS,
  FAILURE_REASONS,
  MAX_CODE_ATTEMPTS,
  MAX_DELIVERY_ATTEMPTS,
  NOT_COLLECTED_REASONS,
  acceptOrder,
  cancelPortalOrder,
  declineOrder,
  deliverOrder,
  dispatchOrder,
  isFleet,
  listRiderOptions,
  markNotCollected,
  reattemptOrder,
  recordFailedDelivery,
  returnToStore,
  updatePrescriber,
  uploadProof,
  verifyWithPrescriber,
  type CancelReason,
  type DeclineReason,
  type FailureReason,
  type NotCollectedReason,
  type DeliveryBase,
  type FleetRider,
  type Rider,
  type RiderChoice,
} from '@/services/portal/delivery'
import { portalOrderOf, type PortalOrder } from '@/services/portal/pharmacy'
import { VEHICLE_LABEL, type AgentVehicle } from '@/services/agents.types'
import { confirmAction, openForm, type FieldValue } from '@/store/overlay.store'

/**
 * The Partner portal's Wave 2 actions (docs/pharmacy-wave2-api.md): accept, decline
 * (hand back), the restricted cancel, verify with the prescriber, dispatch, deliver
 * against the patient's code, failed delivery, reattempt and return to store.
 * `done` gets the updated order, or null when the order left the store (declined).
 * Dispatch, reattempt and deliver are dialogs of their own, hosted by the portal shell.
 */

const MOBILE = /^[6-9]\d{9}$/
const tenDigits = (v: string) => v.replace(/\D/g, '').slice(-10)
const noteRule = (required: (all: Record<string, FieldValue>) => boolean) => (v: FieldValue, all: Record<string, FieldValue>) => {
  const t = String(v ?? '').trim()
  if (!t) return required(all) ? 'Add a short note.' : undefined
  return t.length < 3 ? 'At least 3 characters.' : t.length > 255 ? 'At most 255 characters.' : undefined
}

export const PHARMACIST_REQUIRED = 'This store requires a registered pharmacist to verify prescriptions, and your staff profile has no current pharmacist registration. Ask the owner to add your registration number and validity in Staff, or ask a registered pharmacist to verify.'

/** Wave 3: the server names the pharmacist rule (`errorCode`); the registration has lapsed. */
export const PHARMACIST_EXPIRED = 'Your pharmacist registration has lapsed (or has no valid-until date), and this store requires a current one to verify prescriptions. Update it in your staff profile, or upload the renewed registration in Compliance for KDC+ to verify.'

/**
 * A 403 on verify, for someone who holds the permission, is the registered-pharmacist rule:
 * `pharmacist_reg_required` (no registration) or `pharmacist_reg_expired` (lapsed). An older
 * server without `errorCode` gets the general "required" message, as before.
 */
const pharmacistRule = (e: unknown) => {
  if (!(e instanceof ApiError) || e.status !== 403) return e
  if (e.errorCode === 'pharmacist_reg_expired') return new ApiError(PHARMACIST_EXPIRED, 403, {}, e.errorCode)
  if (e.errorCode === 'pharmacist_reg_required' || !e.errorCode) return new ApiError(PHARMACIST_REQUIRED, 403, {}, e.errorCode)
  return e
}

/** The backend refuses a failed attempt on a KDC+ agent's order (409: the agent has the parcel); say why instead of opening the form. Delivering with the patient's code is allowed. */
export const FLEET_RECORDS = 'A KDC+ delivery agent has this order: they record a failed attempt in the KDC+ Agent app.'
const fleetGuard = (o: PortalOrder) => {
  if (!isFleet(o.ops)) return false
  toast.info(FLEET_RECORDS)
  return true
}

type Done = (o: PortalOrder | null) => void

/** `base`: the KDC+ Store passes `/admin/store` (Wave 3: its delivery routes); intake actions are portal-only. */
export function wave2Actions(done: Done, opts: { onPharmacistBlock?: (message: string) => void; base?: DeliveryBase } = {}) {
  const base = opts.base ?? '/pharmacy-portal'
  const view = (p: Promise<unknown>) => p.then((r) => portalOrderOf(r))
  return {
    accept: (o: PortalOrder) => act(() => view(acceptOrder(o.id)), 'Order accepted').then(done, () => undefined),

    decline: (o: PortalOrder) =>
      openForm<{ reasonCode: DeclineReason; note: string }>({
        title: `Hand ${o.id} back to KDC+?`,
        description: 'KDC+ reassigns it to another pharmacy. Its reserved stock is released, and the order leaves your list.',
        fields: [
          { name: 'reasonCode', label: 'Reason', type: 'select', required: true, full: true, options: DECLINE_REASONS },
          { name: 'note', label: 'Note', type: 'textarea', full: true, placeholder: 'What should KDC+ know?', validate: noteRule((all) => all.reasonCode === 'other') },
        ],
        submitLabel: 'Hand back',
        onSubmit: async (v) => {
          await act(() => declineOrder(o.id, v.reasonCode, v.note), 'Order handed back to KDC+')
          done(null)
        },
      }),

    cancel: (o: PortalOrder) =>
      openForm<{ reasonCode: CancelReason; note: string }>({
        title: `Cancel ${o.id}?`,
        description: `Only when the patient asked, or the prescription isn’t valid. ${o.paymentMethod === 'cod' ? 'Cash on delivery: nothing was charged.' : `Anything ${o.patientName} paid online (${rupee(o.total)}) is refunded.`} For any other reason, hand the order back instead.`,
        fields: [
          { name: 'reasonCode', label: 'Reason', type: 'select', required: true, full: true, options: CANCEL_REASONS },
          { name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: noteRule(() => false) },
        ],
        submitLabel: 'Cancel order',
        onSubmit: async (v) => done(await act(() => view(cancelPortalOrder(o.id, v.reasonCode, v.note)), 'Order cancelled')),
      }),

    /** Verify, recording the prescriber when the person may (prescriptions.edit). */
    verify: (o: PortalOrder, withPrescriber: boolean) => {
      const run = async (input: Parameters<typeof verifyWithPrescriber>[1]) => {
        try {
          return await act(() => view(verifyWithPrescriber(o.id, input)).catch((e) => Promise.reject(pharmacistRule(e))), 'Prescription verified')
        } catch (e) {
          if (e instanceof ApiError && e.status === 403) opts.onPharmacistBlock?.(e.message)
          throw e
        }
      }
      if (!withPrescriber) {
        return confirmAction({
          title: `Verify the prescription for ${o.id}?`,
          description: 'Confirm the uploaded prescription is valid and covers every prescription medicine in this order. Your name (and registration) is recorded as the verifier.',
          confirmLabel: 'Prescription is valid',
          onConfirm: async () => done(await run({})),
        })
      }
      const r = o.ops.rxRecord
      return openForm<{ prescriberName: string; prescriberRegNo: string; rxDate: string }>({
        title: `Verify the prescription for ${o.id}`,
        description: 'Check the prescription covers every prescription medicine in this order. Record the prescriber as written on it. Your name (and registration) is recorded as the verifier.',
        fields: [
          { name: 'prescriberName', label: 'Prescriber name', placeholder: 'Dr. …', full: true },
          { name: 'prescriberRegNo', label: 'Prescriber reg. no.' },
          { name: 'rxDate', label: 'Prescription date', type: 'date', validate: (v) => (v && String(v) > toDateInput(new Date().toISOString()) ? 'Can’t be in the future.' : undefined) },
        ],
        initial: { prescriberName: r.prescriberName ?? '', prescriberRegNo: r.prescriberRegNo ?? '', rxDate: r.rxDate ?? '' },
        submitLabel: 'Prescription is valid',
        onSubmit: async (v) => done(await run({ ...(v.prescriberName ? { prescriberName: v.prescriberName } : {}), ...(v.prescriberRegNo ? { prescriberRegNo: v.prescriberRegNo } : {}), ...(v.rxDate ? { rxDate: v.rxDate } : {}) })),
      })
    },

    prescriber: (o: PortalOrder) => {
      const r = o.ops.rxRecord
      return openForm<{ prescriberName: string; prescriberRegNo: string; rxDate: string }>({
        title: 'Prescriber details',
        description: `As written on the prescription for ${o.id}. Changes are kept in the activity log.`,
        fields: [
          { name: 'prescriberName', label: 'Prescriber name', placeholder: 'Dr. …', full: true },
          { name: 'prescriberRegNo', label: 'Prescriber reg. no.' },
          { name: 'rxDate', label: 'Prescription date', type: 'date', validate: (v) => (v && String(v) > toDateInput(new Date().toISOString()) ? 'Can’t be in the future.' : undefined) },
        ],
        initial: { prescriberName: r.prescriberName ?? '', prescriberRegNo: r.prescriberRegNo ?? '', rxDate: r.rxDate ?? '' },
        submitLabel: 'Save',
        onSubmit: async (v) => {
          // Blank clears what was there; untouched blanks are left out (an empty body is refused).
          const body: Record<string, string | null> = {}
          for (const k of ['prescriberName', 'prescriberRegNo', 'rxDate'] as const) {
            if (v[k]) body[k] = v[k]
            else if (r[k]) body[k] = null
          }
          if (!Object.keys(body).length) return
          done(await act(() => view(updatePrescriber(o.id, body)), 'Prescriber details saved'))
        },
      })
    },

    failed: (o: PortalOrder) =>
      fleetGuard(o) ||
      openForm<{ reason: FailureReason; note: string }>({
        title: `Delivery failed for ${o.id}`,
        description: `The delivery code stops working and ${o.patientName} is told. ${o.ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS ? 'You can send it out again, or return it to the store.' : 'This was the last attempt: it must be returned to the store.'}`,
        fields: [
          { name: 'reason', label: 'What happened?', type: 'select', required: true, full: true, options: FAILURE_REASONS },
          { name: 'note', label: 'Note', type: 'textarea', full: true, validate: noteRule((all) => all.reason === 'other') },
        ],
        submitLabel: 'Record failed delivery',
        onSubmit: async (v) => done(await act(() => view(recordFailedDelivery(o.id, v.reason, v.note, base)), 'Failed delivery recorded')),
      }),

    returnToStore: (o: PortalOrder) =>
      openForm<{ note: string }>({
        title: `Return ${o.id} to the store?`,
        description: [
          'The packed medicines go back into the same batches as sellable stock, and the order is closed as returned.',
          o.paymentMethod === 'cod' ? 'Cash on delivery: nothing was collected, so there is nothing to refund.' : `${o.patientName}’s online payment of ${rupee(o.total)} is refunded in full.`,
          'The patient and KDC+ are told. This can’t be undone.',
        ].join(' '),
        fields: [{ name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: noteRule(() => false) }],
        submitLabel: 'Return to store',
        onSubmit: async (v) => done(await act(() => view(returnToStore(o.id, v.note, base)), 'Returned to store')),
      }),

    /** A pickup order the patient never collected: cancelled, stock back on the shelf. */
    notCollected: (o: PortalOrder) =>
      openForm<{ reason: NotCollectedReason; note: string }>({
        title: `${o.id} wasn’t collected?`,
        description: [
          'The order is cancelled and its medicines go back on the shelf as sellable stock. The pickup code stops working.',
          o.paymentStatus === 'paid' ? `${o.patientName}’s online payment of ${rupee(o.total)} is refunded in full.` : 'Pay at the store: nothing was collected, so there is nothing to refund.',
          `${o.patientName} is told. This can’t be undone.`,
        ].join(' '),
        fields: [
          { name: 'reason', label: 'What happened?', type: 'select', required: true, full: true, options: NOT_COLLECTED_REASONS },
          { name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: noteRule(() => false) },
        ],
        submitLabel: 'Mark not collected',
        onSubmit: async (v) => done(await act(() => view(markNotCollected(o.id, v.reason, v.note, base)), 'Marked not collected')),
      }),

    dispatch: (o: PortalOrder, self: boolean) => (self ? takeMyself(o, done) : openDeliveryDialog({ kind: 'dispatch', order: o, done, base })),
    reattempt: (o: PortalOrder, self: boolean) =>
      self
        ? confirmAction({ title: `Go out again with ${o.id}?`, description: 'The patient gets a new delivery code.', confirmLabel: 'Out for delivery', onConfirm: async () => done(await act(() => view(reattemptOrder(o.id, {}, base)), 'Out for delivery again')) })
        : openDeliveryDialog({ kind: 'reattempt', order: o, done, base }),
    deliver: (o: PortalOrder) => openDeliveryDialog({ kind: 'deliver', order: o, done, base }),
    /** A store-pickup order is packed: it waits at the counter and the patient gets the pickup code (no rider). */
    readyForPickup: (o: PortalOrder) =>
      confirmAction({
        title: `${o.id} is ready for pickup?`,
        description: `${o.patientName} is told to collect it from your store, with a pickup code to give you at the counter.`,
        confirmLabel: 'Ready for pickup',
        onConfirm: async () => done(await act(() => dispatchOrder(o.id, {}, base).then(portalOrderOf), 'Ready for pickup')),
      }),
  }
}

/** A rider limited to their own deliveries takes a packed order out themself (no body). */
function takeMyself(o: PortalOrder, done: Done) {
  confirmAction({
    title: `Take ${o.id} out for delivery?`,
    description: `You become the rider. ${o.patientName} gets a delivery code to give you at the door.`,
    confirmLabel: 'I’m taking it',
    onConfirm: async () => done(await act(() => dispatchOrder(o.id, {}).then(portalOrderOf), 'Out for delivery')),
  })
}

/** Takes a packed order out by its code (riders limited to their own deliveries can't see unassigned ones). */
export const pickUpByCode = (code: string) => act(() => dispatchOrder(code.trim().toUpperCase(), {}).then(portalOrderOf), 'Out for delivery')

/* ---------------------------------------------------------------- dialog host */

type DeliveryDialog = { kind: 'dispatch' | 'reattempt' | 'deliver'; order: PortalOrder; done: Done; base: DeliveryBase }
const useDeliveryDialog = create<{ dialog: DeliveryDialog | null }>(() => ({ dialog: null }))
const openDeliveryDialog = (dialog: DeliveryDialog) => useDeliveryDialog.setState({ dialog })

/** Mounted once by the portal shell. */
export function DeliveryDialogHost() {
  const dialog = useDeliveryDialog((s) => s.dialog)
  const close = () => useDeliveryDialog.setState({ dialog: null })
  return (
    <Dialog open={Boolean(dialog)} onOpenChange={(o) => !o && close()}>
      {dialog?.kind === 'deliver' ? <DeliverBody key={dialog.order.id} order={dialog.order} done={dialog.done} base={dialog.base} onClose={close} /> : dialog ? <RiderBody key={`${dialog.kind}:${dialog.order.id}`} kind={dialog.kind} order={dialog.order} done={dialog.done} base={dialog.base} onClose={close} /> : null}
    </Dialog>
  )
}

/* ---------------------------------------------------------------- choose the rider */

function RiderBody({ kind, order, done, base, onClose }: { kind: 'dispatch' | 'reattempt'; order: PortalOrder; done: Done; base: DeliveryBase; onClose: () => void }) {
  // The KDC+ Store has no riders of its own: KDC+ delivery agents or someone else.
  const ownRiders = base === '/pharmacy-portal'
  const [riders, setRiders] = useState<Rider[] | null>(null)
  const [fleet, setFleet] = useState<FleetRider[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const same = kind === 'reattempt' ? order.ops.rider : null
  const sameFleet = kind === 'reattempt' && isFleet(order.ops)
  const [choice, setChoice] = useState<string>(same ? 'same' : '')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    listRiderOptions(order.id, base).then(
      ({ rows: r, fleet: f }) => {
        if (!alive) return
        setRiders(r)
        setFleet(f)
        if (!same) setChoice((c) => c || (r.length ? String(r.find((x) => !x.outNow)?.staffId ?? r[0].staffId) : f.length ? `fleet:${f[0].code}` : 'outside'))
      },
      (e) => {
        if (!alive) return
        setLoadError(errorText(e))
        setRiders([])
        if (!same) setChoice('outside')
      },
    )
    return () => {
      alive = false
    }
  }, [same, order.id, base])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    let body: RiderChoice = {}
    if (choice === 'outside') {
      if (name.trim().length < 2) errs.riderName = 'Enter the rider’s name.'
      if (!MOBILE.test(tenDigits(mobile))) errs.riderMobile = 'Enter a valid 10-digit mobile number starting with 6–9.'
      body = { riderName: name.trim(), riderMobile: tenDigits(mobile) }
    } else if (choice.startsWith('fleet:')) body = { fleetAgentCode: choice.slice(6) }
    else if (choice && choice !== 'same') body = { riderStaffId: Number(choice) }
    else if (!choice) errs.rider = 'Choose a rider.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const r = await act(() => (kind === 'dispatch' ? dispatchOrder(order.id, body, base) : reattemptOrder(order.id, body, base)).then(portalOrderOf), kind === 'dispatch' ? 'Out for delivery' : 'Out for delivery again')
      done(r)
      onClose()
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, v[0]])))
      setBusy(false)
    }
  }

  const attempt = order.ops.delivery.attempts + 1
  const fleetChosen = choice.startsWith('fleet:') || (choice === 'same' && sameFleet)
  const group = (label: string) => <p className="pt-1.5 text-caption font-semibold tracking-wide text-ink-400 uppercase first:pt-0">{label}</p>
  const option = (value: string, title: React.ReactNode, sub: React.ReactNode, icon: React.ReactNode, aside?: React.ReactNode) => (
    <label key={value} className={cn('flex min-h-14 cursor-pointer items-center gap-3 rounded-tile px-3 py-2 ring-1 ring-inset transition-colors', choice === value ? 'bg-brand-50 ring-brand-300' : 'ring-ink-100 hover:bg-ink-50')}>
      <input type="radio" name="rider" value={value} checked={choice === value} onChange={() => setChoice(value)} className="size-4 accent-brand-600" />
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-ink-500 ring-1 ring-ink-100">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-medium text-ink-800">{title}</span>
        {sub ? <span className="block truncate text-caption text-ink-500">{sub}</span> : null}
      </span>
      {aside}
    </label>
  )
  const fleetOption = (f: FleetRider) =>
    option(
      `fleet:${f.code}`,
      <>{f.name} <span className="tnum font-normal text-ink-400">{f.code}</span></>,
      [f.vehicleType ? (VEHICLE_LABEL[f.vehicleType as AgentVehicle] ?? f.vehicleType) : null, f.outNow ? `${f.outNow} out now` : 'None out now', `${f.today.total} job${f.today.total === 1 ? '' : 's'} today`].filter(Boolean).join(' · '),
      <BadgeCheck className="size-4 text-vital-600" />,
      <span className="tnum shrink-0 text-right text-caption text-ink-400" title="Cash this agent holds for KDC+">{rupee(f.cashInHand)}<span className="block">in hand</span></span>,
    )
  return (
    <DialogContent title={kind === 'dispatch' ? `Send ${order.id} out for delivery` : `Send ${order.id} out again`} description={`Attempt ${attempt} of ${MAX_DELIVERY_ATTEMPTS}. ${order.patientName} gets a new 4-digit delivery code and the rider’s name${fleetChosen ? '' : ' and number'}.`} className="max-w-lg">
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody>
          <fieldset className="space-y-2 pb-2">
            <legend className="mb-1.5 text-caption font-medium text-ink-600">Rider</legend>
            {same ? option('same', sameFleet ? `Same KDC+ agent: ${same.name}` : `Same rider: ${same.name}`, sameFleet ? (order.ops.fleetAgent?.code ?? 'KDC+ delivery agent') : same.mobile ? `+91 ${same.mobile}` : null, sameFleet ? <BadgeCheck className="size-4 text-vital-600" /> : <Bike className="size-4" />) : null}
            {ownRiders ? group('Our riders') : null}
            {riders === null ? <div className="h-14 animate-pulse rounded-tile bg-ink-50" /> : riders.map((r) => option(String(r.staffId), r.name, [r.mobile ? `+91 ${r.mobile}` : null, r.outNow ? `${r.outNow} out now` : 'Free'].filter(Boolean).join(' · '), <Bike className="size-4" />))}
            {ownRiders && riders && !riders.length && !loadError ? <p className="text-caption text-ink-400">No riders on your staff yet. Invite one with the Delivery role in Staff.</p> : null}
            {riders !== null && fleet.length ? (
              <>
                {group('KDC+ delivery agents')}
                {fleet.filter((f) => !(sameFleet && f.code === order.ops.fleetAgent?.code)).map(fleetOption)}
              </>
            ) : null}
            {group('Someone else')}
            {option('outside', 'Someone else', 'An outside rider, by name and mobile', <UserRound className="size-4" />)}
            {loadError ? <p className="text-caption text-critical-700">Couldn’t load riders: {loadError}</p> : null}
            {errors.rider || errors.riderStaffId || errors.fleetAgentCode ? <p className="text-caption text-critical-700">{errors.rider ?? errors.riderStaffId ?? errors.fleetAgentCode}</p> : null}
          </fieldset>
          {choice === 'outside' ? (
            <div className="grid grid-cols-1 gap-3 pb-2 sm:grid-cols-2">
              <div>
                <Label htmlFor="rider-name">Rider name <span className="text-critical-600">*</span></Label>
                <Input id="rider-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(errors.riderName)} autoComplete="off" />
                {errors.riderName ? <p className="mt-1 text-caption text-critical-700">{errors.riderName}</p> : null}
              </div>
              <div>
                <Label htmlFor="rider-mobile">Rider mobile <span className="text-critical-600">*</span></Label>
                <Input id="rider-mobile" type="tel" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="98765 43210" aria-invalid={Boolean(errors.riderMobile)} className="tnum" />
                {errors.riderMobile ? <p className="mt-1 text-caption text-critical-700">{errors.riderMobile}</p> : null}
              </div>
            </div>
          ) : null}
          {fleetChosen ? <p className="mb-2 rounded-chip bg-vital-50 px-3 py-2 text-caption text-vital-700">The KDC+ agent picks it up here and records the delivery in the KDC+ Agent app.{order.paymentMethod === 'cod' ? ` They collect ${rupee(order.total)} and hold it for KDC+${ownRiders ? ', which settles it with you (it won’t be in your cash hand-ins)' : ''}.` : ''}</p> : order.paymentMethod === 'cod' ? <p className="mb-2 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-700">Cash on delivery: the rider collects {rupee(order.total)}.</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || riders === null}><Bike />{busy ? 'Working…' : 'Out for delivery'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

/* ---------------------------------------------------------------- deliver with the patient's code */

function DeliverBody({ order, done, base, onClose }: { order: PortalOrder; done: Done; base: DeliveryBase; onClose: () => void }) {
  // The KDC+ Store takes no photo proof (its route refuses one).
  const withPhoto = base === '/pharmacy-portal'
  const [otp, setOtp] = useState('')
  const [deliveredTo, setDeliveredTo] = useState('')
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null)
  // Kept after a wrong code, so the photo isn't uploaded twice.
  const uploaded = useRef<{ file: File; id: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [left, setLeft] = useState(MAX_CODE_ATTEMPTS - order.ops.delivery.codeAttempts)
  const [locked, setLocked] = useState(order.ops.delivery.codeLocked)
  const [busy, setBusy] = useState(false)
  const codeRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.url) : undefined), [photo])

  const pick = (f: File | undefined) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return setError('The proof must be a photo.')
    if (f.size > 10 * 1024 * 1024) return setError('That photo is over 10 MB. Take a smaller one.')
    setError(null)
    setPhoto({ file: f, url: URL.createObjectURL(f) })
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{4}$/.test(otp)) {
      setError('Enter the 4-digit code from the patient’s KDC+ app or SMS.')
      codeRef.current?.focus()
      return
    }
    if (deliveredTo.trim() && deliveredTo.trim().length < 2) return setError('Enter who took the parcel, or leave it blank.')
    setBusy(true)
    setError(null)
    try {
      let podFileId: number | undefined
      if (photo && withPhoto) {
        if (uploaded.current?.file !== photo.file) uploaded.current = { file: photo.file, id: (await uploadProof(photo.file)).id }
        podFileId = uploaded.current.id
      }
      const r = await deliverOrder(order.id, { otp, deliveredTo, podFileId }, base).then(portalOrderOf)
      await act(() => Promise.resolve(r), 'Delivered')
      done(r)
      onClose()
    } catch (err) {
      setBusy(false)
      if (err instanceof ApiError && err.fields.otp?.[0]) {
        const msg = err.fields.otp[0]
        const n = /(\d+) tr/.exec(msg)
        if (n) setLeft(Number(n[1]))
        setError(msg)
        setOtp('')
        codeRef.current?.focus()
      } else if (err instanceof ApiError && err.status === 409 && /locked/i.test(err.message)) {
        setLocked(true)
        setError(null)
      } else setError(errorText(err))
    }
  }

  return (
    <DialogContent title={`Deliver ${order.id}`} description={`Ask ${order.patientName} for the 4-digit delivery code in their KDC+ app or SMS.`} className="max-w-md">
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="space-y-4 pb-2">
          {order.paymentMethod === 'cod' ? (
            <div className="rounded-tile bg-gold-50 px-4 py-3 ring-1 ring-gold-200">
              <p className="text-caption text-gold-700">Cash on delivery: collect</p>
              <p className="tnum font-display text-[26px] leading-8 font-bold text-ink-900">{rupee(order.total)}</p>
            </div>
          ) : null}
          {locked ? (
            <div role="alert" className="flex items-start gap-3 rounded-tile bg-critical-50 px-4 py-3 text-critical-700">
              <Lock className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div>
                <p className="font-medium">Delivery code locked</p>
                <p className="text-body-sm">After {MAX_CODE_ATTEMPTS} wrong codes the code is locked. Ask KDC+ to reset it; the patient then gets a new code. Don’t hand over the parcel until then.</p>
              </div>
            </div>
          ) : (
            <div>
              <Label htmlFor="deliver-otp">Delivery code <span className="text-critical-600">*</span></Label>
              <input
                ref={codeRef}
                id="deliver-otp"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{4}"
                maxLength={4}
                autoFocus
                aria-invalid={Boolean(error)}
                aria-describedby="deliver-otp-help"
                placeholder="• • • •"
                className={cn('tnum mt-1 block h-16 w-full rounded-tile bg-white text-center font-display text-[34px] font-bold tracking-[0.5em] text-ink-900 ring-1 ring-inset outline-none placeholder:text-ink-200 focus:ring-2 focus:ring-brand-500', error ? 'ring-critical-300' : 'ring-ink-100')}
              />
              <p id="deliver-otp-help" className={cn('mt-1 text-caption', error ? 'text-critical-700' : 'text-ink-400')} role={error ? 'alert' : undefined}>
                {error ?? `${left} tr${left === 1 ? 'y' : 'ies'} left before the code locks.`}
              </p>
            </div>
          )}
          {!locked ? (
            <>
              <div>
                <Label htmlFor="deliver-to">Handed to (if not the patient)</Label>
                <Input id="deliver-to" value={deliveredTo} onChange={(e) => setDeliveredTo(e.target.value.slice(0, 80))} placeholder="e.g. Security, Gate 2" autoComplete="off" />
              </div>
              {withPhoto ? <div>
                <span className="text-caption font-medium text-ink-600">Proof photo (optional)</span>
                {photo ? (
                  <div className="relative mt-1 overflow-hidden rounded-tile ring-1 ring-ink-100">
                    {/* A local object URL preview. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.url} alt="Proof of delivery" className="mx-auto max-h-48 w-auto" />
                    <Button type="button" size="icon-sm" variant="secondary" className="absolute top-2 right-2" aria-label="Remove photo" onClick={() => setPhoto(null)}><X /></Button>
                  </div>
                ) : (
                  <label className="mt-1 flex h-14 cursor-pointer items-center justify-center gap-2 rounded-tile text-body-sm font-medium text-brand-700 ring-1 ring-ink-100 ring-dashed ring-inset hover:bg-ink-50">
                    <Camera className="size-5" aria-hidden />
                    Take or choose a photo
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
                  </label>
                )}
              </div> : null}
            </>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>{locked ? 'Close' : 'Cancel'}</Button>
          {!locked ? <Button type="submit" variant="success" size="lg" disabled={busy || otp.length !== 4}><CheckCircle2 />{busy ? 'Checking…' : 'Mark delivered'}</Button> : null}
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
