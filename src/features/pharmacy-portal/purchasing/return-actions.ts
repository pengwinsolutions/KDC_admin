'use client'
import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { rupee2 } from '@/features/kdc-store/ui'
import { plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import type { StockControlApi, SupplierReturn, SupplierReturnSummary } from '@/services/portal/stock-control'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { StoreCaps } from '../store-scope'
import { inFlight } from '../../kdc-store/in-flight'

/** The in-flight key of an action on a return; `useInFlight(returnKey('pdf', code))` disables its button. */
export const returnKey = (action: 'dispatch' | 'credit' | 'close' | 'cancel' | 'pdf', code: string) => `sr:${action}:${code}`

/** What this person may do with a supplier return now (the server checks again). */
export function returnAbilities(r: SupplierReturnSummary, caps: StoreCaps) {
  return {
    edit: caps.poEdit && r.status === 'draft',
    cancel: caps.poEdit && r.status === 'draft',
    dispatch: caps.poApprove && r.status === 'draft',
    credit: caps.poApprove && r.status === 'dispatched',
    close: caps.poApprove && r.status === 'dispatched',
    pdf: caps.poPdf,
  }
}

const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
const CANCEL_REASONS = ['Raised by mistake', 'Stock sold or used instead', 'Supplier won’t take it back', 'Will write off instead']
const CLOSE_REASONS = ['Supplier refused credit', 'Settled outside the system', 'Credit not expected any more']

/** Supplier-return actions; `done` gets the updated return; `api` is the store's (useStoreScope().stock). */
export function returnActions(api: StockControlApi, done: (r: SupplierReturn) => void) {
  const { cancelSupplierReturn, closeSupplierReturn, creditSupplierReturn, dispatchSupplierReturn, supplierReturnPdf } = api
  return {
    dispatch: (r: SupplierReturnSummary) =>
      openForm<{ dispatchNote: string }>({
        title: `Dispatch ${r.code} to ${r.supplier?.name ?? 'the supplier'}?`,
        description: `${r.packs} pack${r.packs === 1 ? '' : 's'} leave stock now and a debit note number is issued. The value is frozen at the batches’ landed cost.`,
        fields: [{ name: 'dispatchNote', label: 'Dispatch note', type: 'textarea', full: true, placeholder: 'Courier and LR number, or who collected it', validate: (v) => (String(v).length > 255 ? 'At most 255 characters.' : undefined) }],
        submitLabel: 'Dispatch',
        onSubmit: async (v) => done(await act(() => inFlight(returnKey('dispatch', r.code), () => dispatchSupplierReturn(r.code, v.dispatchNote)), (x) => `${x.code} dispatched${x.debitNoteNo ? `: debit note ${x.debitNoteNo}` : ''}`)),
      }),
    credit: (r: SupplierReturnSummary) =>
      openForm<{ creditNoteNo: string; creditNoteDate: string; amount: number }>({
        title: `Record the credit for ${r.code}`,
        description: r.totals ? `The return is worth ${rupee2(r.totals.total)} incl. GST at landed cost. Enter what the supplier’s credit note says.` : 'Enter what the supplier’s credit note says.',
        fields: [
          { name: 'creditNoteNo', label: 'Credit note no.', required: true, validate: (v) => (String(v).trim().length > 40 ? 'At most 40 characters.' : undefined) },
          { name: 'creditNoteDate', label: 'Credit note date', type: 'date', required: true, validate: (v) => (r.debitNoteDate && String(v) < r.debitNoteDate ? `On or after the debit note date (${r.debitNoteDate}).` : String(v) > today() ? 'Can’t be in the future.' : undefined) },
          { name: 'amount', label: 'Amount credited (₹, incl. GST)', type: 'number', required: true, min: 0.01, full: true, validate: (v) => (!(Number(v) > 0) ? 'More than 0.' : r.totals && Number(v) > r.totals.total + 0.001 ? `At most the return total, ${rupee2(r.totals.total)}.` : undefined) },
        ],
        initial: { creditNoteDate: today(), ...(r.totals ? { amount: r.totals.total } : {}) },
        submitLabel: 'Mark credited',
        onSubmit: async (v) => done(await act(() => inFlight(returnKey('credit', r.code), () => creditSupplierReturn(r.code, v)), `${r.code} credited`)),
      }),
    close: (r: SupplierReturnSummary) =>
      confirmAction({
        title: `Close ${r.code} without a credit?`,
        description: 'The goods have gone back but no credit note is coming. The return is kept as closed.',
        confirmLabel: 'Close return',
        destructive: true,
        reason: { label: 'Reason', options: plainOpts(CLOSE_REASONS) },
        onConfirm: async (reason) => done(await act(() => inFlight(returnKey('close', r.code), () => closeSupplierReturn(r.code, reason)), `${r.code} closed`)),
      }),
    cancel: (r: SupplierReturnSummary) =>
      confirmAction({
        title: `Cancel draft ${r.code}?`,
        description: 'Nothing has left stock. The draft is kept as cancelled.',
        confirmLabel: 'Cancel return',
        destructive: true,
        reason: { label: 'Reason', options: plainOpts(CANCEL_REASONS) },
        onConfirm: async (reason) => done(await act(() => inFlight(returnKey('cancel', r.code), () => cancelSupplierReturn(r.code, reason)), `${r.code} cancelled`)),
      }),
    pdf: async (r: SupplierReturnSummary) => {
      try {
        const f = await inFlight(returnKey('pdf', r.code), () => supplierReturnPdf(r.code))
        saveBlob(f.blob, f.name ?? `${r.debitNoteNo?.replace(/\//g, '-') ?? r.code}.pdf`)
      } catch (e) {
        toast.error(errorText(e))
      }
    },
  }
}
