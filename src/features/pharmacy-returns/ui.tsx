'use client'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { RETURN_STATUS_LABEL, type ReturnStatus } from '@/services/pharmacy-money.service'

export const RETURN_TONE: Record<ReturnStatus, Tone> = { requested: 'pending', approved: 'info', rejected: 'danger', received: 'info', refunded: 'success', cancelled: 'neutral' }

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  return <StatusBadge label={RETURN_STATUS_LABEL[status] ?? status} tone={RETURN_TONE[status] ?? 'neutral'} />
}

export const PAYMENT_LABEL: Record<string, string> = { cod: 'Cash on delivery', online: 'Paid online' }

/** What happens next, for the queue and the detail. */
export const NEXT_STEP: Partial<Record<ReturnStatus, string>> = {
  requested: 'Approve or reject',
  approved: 'Waiting for the packs to come back',
  received: 'Refund the credit note',
}
