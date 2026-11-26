import type { LabBooking } from '@/services/portal/patient-labs'
import { Badge, type Tone } from '../ui/premium'

const TONE: Record<string, Tone> = {
  pending_payment: 'caution',
  scheduled: 'brand',
  agent_assigned: 'brand',
  agent_on_the_way: 'brand',
  collecting: 'brand',
  sample_collected: 'brand',
  processing: 'brand',
  report_ready: 'vital',
  cancelled: 'ink',
}

/** A booking's status in the server's words (its `stage`), coloured the same everywhere; a missed window, a recollection or a locked code say so. */
export function BookingBadge({ b }: { b: Pick<LabBooking, 'status' | 'stage' | 'paymentRequired' | 'method'> & Partial<Pick<LabBooking, 'missed' | 'recollection' | 'codeLocked'>> }) {
  const [tone, text]: [Tone, string] = b.paymentRequired
    ? ['caution', 'Payment pending']
    : b.status === 'cancelled'
      ? ['ink', 'Cancelled']
      : b.missed
        ? ['caution', b.method === 'lab_visit' ? 'Visit missed' : 'Collection missed']
        : b.codeLocked
          ? ['caution', 'Code locked']
          : b.recollection
            ? ['caution', 'Recollection']
            : [TONE[b.status] ?? 'ink', b.stage]
  return (
    <Badge tone={tone} dot>
      {text}
    </Badge>
  )
}

/** How the booking is paid, as the app says it. */
export function payText(b: Pick<LabBooking, 'status' | 'paymentType' | 'paymentStatus' | 'paymentRequired' | 'method'>) {
  if (b.paymentRequired) return 'Payment pending'
  if (b.status === 'cancelled' && !['paid', 'refunded', 'partially_refunded'].includes(b.paymentStatus)) return 'Not charged'
  if (b.paymentStatus === 'partially_refunded') return 'Partly refunded'
  if (b.paymentStatus === 'refunded') return 'Refunded'
  if (b.paymentStatus === 'paid') return b.paymentType === 'cash' ? 'Paid at collection' : 'Paid online'
  return b.paymentType === 'cash' ? (b.method === 'lab_visit' ? 'Pay at the lab' : 'Pay at collection') : 'Payment pending'
}
