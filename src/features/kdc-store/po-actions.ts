'use client'
import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { rupee } from '@/lib/format'
import { plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import type { PurchaseOrder, PurchaseOrderSummary, PurchasingApi } from '@/services/portal/store'
import { confirmAction } from '@/store/overlay.store'
import type { StoreCaps } from '../pharmacy-portal/store-scope'
import { inFlight } from './in-flight'

type Po = PurchaseOrderSummary & { lines?: PurchaseOrder['lines'] }

/** The in-flight key of an action on a PO (see in-flight.ts); `useInFlight(poKey('receive', code))` disables its button. */
export const poKey = (action: 'order' | 'receive' | 'cancel' | 'close' | 'duplicate' | 'pdf', code: string) => `po:${action}:${code}`

const received = (p: Po) => (p.qtyReceived ?? 0) > 0 || Boolean(p.lines?.some((l) => l.qtyReceived > 0))

/** What this person may do with a PO now (the server checks again). */
export function poAbilities(p: Po, caps: StoreCaps) {
  return {
    edit: caps.poEdit && p.status === 'draft',
    order: caps.poApprove && p.status === 'draft',
    receive: caps.poEdit && (p.status === 'ordered' || p.status === 'partially_received'),
    cancel: caps.poApprove && (p.status === 'draft' || p.status === 'ordered') && !received(p),
    close: caps.poApprove && p.status === 'partially_received',
    duplicate: caps.poEdit,
    pdf: caps.poPdf,
  }
}

const CANCEL_REASONS = ['Raised by mistake', 'Supplier can’t supply', 'Prices changed', 'No longer needed']
const CLOSE_REASONS = ['Supplier short-supplied; rest not coming', 'Balance no longer needed', 'Balance ordered elsewhere']

/**
 * The PO actions. `go` navigates (receipt draft, new draft); `done` gets the updated PO; `api` is the store's (useStoreScope().purchasing).
 */
export function poActions({ go, done, href, api }: { go: (path: string) => void; done: (p: PurchaseOrder) => void; href: (path: string) => string; api: PurchasingApi }) {
  const { cancelPurchaseOrder, closePurchaseOrder, duplicatePurchaseOrder, orderPurchaseOrder, purchaseOrderPdf, receivePurchaseOrder } = api
  return {
    order: (p: Po) =>
      confirmAction({
        title: `Place ${p.code} with ${p.supplier?.name ?? 'the supplier'}?`,
        description: `${p.totals ? `${rupee(p.totals.total)} incl. GST. ` : ''}The PO is confirmed and its totals are frozen. If email is set up, the supplier is emailed the PO.`,
        confirmLabel: 'Place order',
        onConfirm: async () => {
          const r = await act(() => inFlight(poKey('order', p.code), () => orderPurchaseOrder(p.code)), (x) => (x.emailed ? `${x.code} ordered and emailed to the supplier` : `${x.code} ordered`))
          if (r.emailed === false) toast.message('The supplier wasn’t emailed (email isn’t set up or they have no address). Download the PDF to send it.')
          done(r)
        },
      }),
    /** A receipt draft with the outstanding lines, to fill in batch, expiry and MRP (the server returns an open draft rather than a second one). */
    receive: async (p: Po) => {
      try {
        const r = await inFlight(poKey('receive', p.code), () => receivePurchaseOrder(p.code))
        toast.success(`Receipt ${r.code} started from ${p.code}`)
        go(href(`/receipts/${encodeURIComponent(r.code)}`))
      } catch (e) {
        toast.error(errorText(e))
      }
    },
    cancel: (p: Po) =>
      confirmAction({
        title: `Cancel ${p.code}?`,
        description: 'Nothing has been received against it. The PO is kept as cancelled.',
        confirmLabel: 'Cancel PO',
        destructive: true,
        reason: { label: 'Reason', options: plainOpts(CANCEL_REASONS) },
        onConfirm: async (reason) => done(await act(() => inFlight(poKey('cancel', p.code), () => cancelPurchaseOrder(p.code, reason)), `${p.code} cancelled`)),
      }),
    close: (p: Po) =>
      confirmAction({
        title: `Close ${p.code} short?`,
        description: 'What is still outstanding is no longer expected. Received stock stays.',
        confirmLabel: 'Close short',
        destructive: true,
        reason: { label: 'Reason', options: plainOpts(CLOSE_REASONS) },
        onConfirm: async (reason) => done(await act(() => inFlight(poKey('close', p.code), () => closePurchaseOrder(p.code, reason)), `${p.code} closed`)),
      }),
    duplicate: async (p: Po) => {
      try {
        const d = await inFlight(poKey('duplicate', p.code), () => duplicatePurchaseOrder(p.code))
        toast.success(`Draft ${d.code} created from ${p.code}`)
        go(href(`/purchase-orders/${encodeURIComponent(d.code)}/edit`))
      } catch (e) {
        toast.error(errorText(e))
      }
    },
    pdf: async (p: Po) => {
      try {
        const f = await inFlight(poKey('pdf', p.code), () => purchaseOrderPdf(p.code))
        saveBlob(f.blob, f.name ?? `${p.code}.pdf`)
      } catch (e) {
        toast.error(errorText(e))
      }
    },
  }
}
