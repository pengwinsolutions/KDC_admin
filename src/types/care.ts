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
}

export type ConsultationState = 'waiting' | 'live' | 'ended' | 'dropped'
export type CallQuality = 'good' | 'fair' | 'poor'

export interface Consultation {
  id: string
  appointmentId: string
  patientName: string
  doctorName: string
  specialty: string
  mode: 'video' | 'audio'
  startedAt: string
  elapsedMin: number
  waitMin: number
  state: ConsultationState
  quality: CallQuality
  packetLossPct: number
  latencyMs: number
  reconnects: number
  prescriptionSent: boolean
  rxId?: string
  flagged: boolean
  flagReason?: string
}
