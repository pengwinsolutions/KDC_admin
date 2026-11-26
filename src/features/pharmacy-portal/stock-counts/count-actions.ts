'use client'
import { plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import type { StockControlApi, StockCount, StockCountSummary } from '@/services/portal/stock-control'
import { confirmAction, openForm } from '@/store/overlay.store'
import { inFlight } from '../../kdc-store/in-flight'
import type { StoreCaps } from '../store-scope'

export const countKey = (action: 'save' | 'submit' | 'approve' | 'reopen' | 'cancel', code: string) => `sc:${action}:${code}`

/** What this person may do with a count now (the server checks again; approvers can't approve their own submission unless they own the store). */
export function countAbilities(c: StockCountSummary, caps: StoreCaps) {
  return {
    enter: caps.countEdit && c.status === 'counting',
    submit: caps.countEdit && c.status === 'counting',
    reopen: caps.countApprove && c.status === 'submitted',
    approve: caps.countApprove && c.status === 'submitted',
    cancel: (c.status === 'counting' && (caps.countEdit || caps.countApprove)) || (c.status === 'submitted' && caps.countApprove),
  }
}

const REOPEN_REASONS = ['Recount the lines with differences', 'Some lines look miscounted', 'Stock moved during the count']
const CANCEL_REASONS = ['Started by mistake', 'Wrong scope', 'Will recount later', 'Stock moved too much during the count']

/** `api`: the store's (useStoreScope().stock). */
export function countActions(api: StockControlApi, done: (c: StockCount) => void, onApproveError?: (e: unknown) => void) {
  const { approveStockCount, cancelStockCount, reopenStockCount, submitStockCount } = api
  return {
    submit: (c: StockCountSummary, beforeSubmit?: () => Promise<unknown>) =>
      confirmAction({
        title: `Submit ${c.code} for approval?`,
        description: 'Counting stops; someone with approval rights reviews the differences and posts them to stock.',
        confirmLabel: 'Submit',
        onConfirm: async () => {
          if (beforeSubmit) await beforeSubmit()
          done(await act(() => inFlight(countKey('submit', c.code), () => submitStockCount(c.code)), `${c.code} sent for approval`))
        },
      }),
    reopen: (c: StockCountSummary) =>
      confirmAction({
        title: `Send ${c.code} back for counting?`,
        description: 'Counters can change their entries again, then submit.',
        confirmLabel: 'Send back',
        reason: { label: 'Reason', options: plainOpts(REOPEN_REASONS) },
        onConfirm: async (reason) => done(await act(() => inFlight(countKey('reopen', c.code), () => reopenStockCount(c.code, reason)), `${c.code} sent back`)),
      }),
    approve: (c: StockCountSummary, summary: string) =>
      openForm<{ note: string }>({
        title: `Approve ${c.code}?`,
        description: `${summary} Each difference is posted to its batch as a stock count correction, against the batch as it is now.`,
        fields: [{ name: 'note', label: 'Approval note', type: 'textarea', full: true, validate: (v) => (String(v).length > 255 ? 'At most 255 characters.' : undefined) }],
        submitLabel: 'Approve and post',
        onSubmit: async (v) => {
          try {
            done(await act(() => inFlight(countKey('approve', c.code), () => approveStockCount(c.code, v.note)), `${c.code} approved: stock corrected`))
          } catch (e) {
            onApproveError?.(e)
            throw e
          }
        },
      }),
    cancel: (c: StockCountSummary) =>
      confirmAction({
        title: `Cancel ${c.code}?`,
        description: 'Nothing is posted to stock. The batches are free for another count.',
        confirmLabel: 'Cancel count',
        destructive: true,
        reason: { label: 'Reason', options: plainOpts(CANCEL_REASONS) },
        onConfirm: async (reason) => done(await act(() => inFlight(countKey('cancel', c.code), () => cancelStockCount(c.code, reason)), `${c.code} cancelled`)),
      }),
  }
}
