'use client'
import { statusLabel } from '@/components/data/primitives'
import { rupee } from '@/lib/format'
import { plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { nextOrderStatus, type PortalOrder, type StoreOrdersApi } from '@/services/portal/pharmacy'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { BatchPick } from '@/services/portal/inventory'
import type { PharmacyOrder } from '@/types'
import type { StoreCaps } from './store-scope'

export const CANCEL_REASONS = ['Medicine out of stock', 'Prescription not valid', 'Patient cancelled', 'Delivery not serviceable', 'Store closed']

const OPEN = ['placed', 'confirmed', 'packed', 'out_for_delivery']
export const canCancel = (o: PharmacyOrder) => ['placed', 'confirmed', 'packed'].includes(o.status)
export const needsVerify = (o: PharmacyOrder) => o.rxRequired && !o.rxVerified && OPEN.includes(o.status)
/** The next stage, once any prescription is verified. */
export const nextStep = (o: PharmacyOrder) => (needsVerify(o) ? null : nextOrderStatus(o.status))

/** `next`, if this person may take that step: confirming and packing need `pack`, dispatching and delivering `dispatch`. */
export const canTake = <T extends string>(caps: Pick<StoreCaps, 'pack' | 'dispatch'>, next: T | null): T | null => (!next ? null : next === 'out_for_delivery' || next === 'delivered' ? (caps.dispatch ? next : null) : caps.pack ? next : null)

const moved = (r: PortalOrder) => `Order moved to ${statusLabel(r.status).toLowerCase()}`
const MOBILE = /^[6-9]\d{9}$/

/** Verify, advance and cancel the store's own orders (through `api`: the partner portal's or the KDC+ Store's); `done` receives the updated order. */
export function orderActions(api: StoreOrdersApi, done: (o: PortalOrder) => void) {
  const { advanceOrder, cancelOrder, rejectPrescription, verifyOrder } = api
  const quiet = (p: Promise<PortalOrder>) => p.then(done, () => undefined)
  return {
    verify: (o: PharmacyOrder) =>
      confirmAction({
        title: `Verify the prescription for ${o.id}?`,
        description: 'Confirm the uploaded prescription is valid and covers every prescription medicine in this order.',
        confirmLabel: 'Prescription is valid',
        onConfirm: async () => done(await act(() => verifyOrder(o.id), 'Prescription verified')),
      }),
    reject: (o: PharmacyOrder) =>
      confirmAction({
        title: `Reject the prescription for ${o.id}?`,
        description: `The order is cancelled and anything ${o.patientName} paid online is refunded.`,
        confirmLabel: 'Reject and cancel',
        destructive: true,
        reason: { label: 'Why isn’t it valid?', options: plainOpts(['Prescription is unclear or incomplete', 'Prescription has expired', 'Doesn’t cover the medicines ordered', 'Not a valid prescription']) },
        onConfirm: async (note) => done(await act(() => rejectPrescription(o.id, note), 'Prescription rejected; order cancelled')),
      }),
    /** `batches`: packing from other batches than the FEFO allocation (the order detail's picker). */
    advance: (o: PharmacyOrder, batches?: BatchPick[]) => {
      const next = nextOrderStatus(o.status)
      if (!next) return
      if (next === 'packed' && batches?.length) return quiet(act(() => advanceOrder(o.id, { batches }), moved))
      if (next === 'out_for_delivery') {
        return openForm<{ riderName: string; riderMobile: string }>({
          title: `Send ${o.id} out for delivery`,
          description: 'The patient sees the rider’s name and number in the KDC+ app.',
          fields: [
            { name: 'riderName', label: 'Rider name', required: true },
            { name: 'riderMobile', label: 'Rider mobile', required: true, placeholder: '98765 43210', validate: (v) => (MOBILE.test(String(v).replace(/\D/g, '').slice(-10)) ? undefined : 'Enter a valid 10-digit mobile number starting with 6–9.') },
          ],
          submitLabel: 'Out for delivery',
          onSubmit: async (v) => done(await act(() => advanceOrder(o.id, { riderName: v.riderName, riderMobile: v.riderMobile.replace(/\D/g, '').slice(-10) }), moved)),
        })
      }
      // The parcel is handed over only against the patient's delivery code (KDC+ app and SMS).
      if (next === 'delivered') {
        return openForm<{ otp: string }>({
          title: `Deliver ${o.id}`,
          description: `Ask ${o.patientName || 'the patient'} for the 4-digit delivery code in their KDC+ app or SMS. Don’t hand over the parcel without it. After 5 wrong codes it locks until KDC+ resets it.`,
          fields: [
            {
              name: 'otp',
              label: 'Delivery code',
              type: 'tel',
              required: true,
              full: true,
              placeholder: '4-digit code',
              validate: (v) => (/^\d{4}$/.test(String(v).replace(/\s/g, '')) ? undefined : 'Enter the 4-digit code from the patient’s KDC+ app or SMS.'),
            },
          ],
          submitLabel: 'Mark delivered',
          onSubmit: async (v) => done(await act(() => advanceOrder(o.id, { otp: v.otp.replace(/\s/g, '') }), moved)),
        })
      }
      return quiet(act(() => advanceOrder(o.id), moved))
    },
    cancel: (o: PharmacyOrder) =>
      confirmAction({
        title: `Cancel ${o.id}?`,
        description: `Anything ${o.patientName} paid online (${rupee(o.total)}) is refunded.`,
        confirmLabel: 'Cancel order',
        destructive: true,
        reason: { label: 'Reason', options: plainOpts(CANCEL_REASONS) },
        onConfirm: async (reason) => done(await act(() => cancelOrder(o.id, reason), 'Order cancelled')),
      }),
  }
}
