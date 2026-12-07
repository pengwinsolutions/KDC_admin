import type { ConsultMode } from './people'

export type AppointmentStatus = 'waiting' | 'upcoming' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'

export interface Appointment {
  id: string
  patientId: string
  patientName: string
  doctorId: string
  doctorName: string
  specialty: string
  mode: ConsultMode
  scheduledAt: string
  durationMin: number
  status: AppointmentStatus
  reason: string
  fee: number
  platformFee: number
  memberDiscount: number
  isFollowUp: boolean
  paidVia: string
  /** Live: what the patient owes or paid (fee + platform fee − discount), its payment state and the prescription issued. */
  total?: number
  paymentStatus?: string
  prescriptionCode?: string
  location?: string
  cancelReason?: string
  /** Live: the server's own status (the panel folds pending_payment, requested and confirmed into "upcoming"). */
  rawStatus?: 'pending_payment' | 'requested' | 'confirmed' | 'waiting' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
  /** Live: who cancelled, when, and what was refunded or kept as a late fee. */
  cancellation?: { by: string | null; at: string | null; refundAmount: number | null; lateFee: number | null }
  lateMinutes?: number | null
  /** The doctor ended the call but hasn't completed the visit (notes or prescription to come). */
  awaitingNotes?: boolean
  /** Live detail only (GET /admin/appointments/:code): every status change. */
  history?: { from: string | null; to: string; by: string; reason: string | null; at: string }[]
}

export type ConsultationState = 'waiting' | 'live' | 'ended' | 'dropped'
export type CallQuality = 'good' | 'fair' | 'poor'

export interface Consultation {
  id: string
  appointmentId: string
  patientName: string
  doctorName: string
  specialty: string
  /** 'audio' is retired and only appears on old sessions; 'clinic' is an in-person visit. */
  mode: 'video' | 'audio' | 'clinic'
  startedAt: string
  elapsedMin: number
  waitMin: number
  state: ConsultationState
  quality: CallQuality
  /** Null until the video provider reports a measurement. */
  packetLossPct: number | null
  latencyMs: number | null
  reconnects: number | null
  prescriptionSent: boolean
  rxId?: string
  flagged: boolean
  flagReason?: string
}

/** GET /admin/prescriptions/:code: an issued or cancelled prescription. */
export interface PrescriptionDetail {
  code: string
  status: 'draft' | 'issued' | 'cancelled'
  active: boolean
  appointmentCode: string
  doctor: { name: string; qualification: string | null; specialty: string | null; regNo: string | null }
  patient: { name: string | null; age: number | null; gender: string | null }
  diagnosis: string[]
  items: { name: string; strength: string | null; dosage: string | null; frequency: string | null; duration: string | null; food: string | null; instructions: string | null }[]
  advice: string[]
  investigations: string[]
  issuedAt: string | null
  validUntil: string | null
  cancelledAt: string | null
  cancelReason: string | null
}
