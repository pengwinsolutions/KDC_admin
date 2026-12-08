import type { ConsultMode } from './people'

export type TxType = 'Consultation' | 'Pharmacy' | 'Diagnostics' | 'Membership'
export type TxStatus = 'paid' | 'pending' | 'failed' | 'refunded' | 'partially_refunded' | 'cancelled'

export interface Transaction {
  id: string
  type: TxType
  patientId: string
  patientName: string
  title: string
  ref: string
  amount: number
  /** Rupees already refunded (live: a partial refund leaves the rest refundable). */
  refundedAmount?: number
  method: string
  gatewayRef: string
  status: TxStatus
  at: string
  refundedAt?: string
  refundReason?: string
  failureReason?: string
}

export type CommissionStream = 'consultation' | 'pharmacy' | 'diagnostics'
export type RuleStatus = 'active' | 'paused' | 'scheduled'

export interface CommissionRule {
  id: string
  name: string
  stream: CommissionStream
  scope: string
  percent: number
  effectiveFrom: string
  status: RuleStatus
  isDefault?: boolean
}

export interface CommissionLedgerRow {
  id: string
  at: string
  stream: CommissionStream
  counterparty: string
  ref: string
  gross: number
  rate: number
  commission: number
  net: number
}

export interface DoctorEarning {
  id: string
  doctorId: string
  doctorName: string
  specialty: string
  commissionPct: number
  consults: number
  gross: number
  commission: number
  tds: number
  net: number
  paid: number
  outstanding: number
}

export interface EarningLine {
  id: string
  at: string
  patientName: string
  mode: ConsultMode
  fee: number
  commission: number
  earning: number
  /** Live: what earned it; a `reversal` is a refunded consultation taken back after it was paid out or put in a payout. */
  kind?: 'consultation' | 'no_show' | 'late_cancel' | 'reversal'
  /** Live: `reversed` was refunded before any payout, so it is not paid. */
  status?: 'processing' | 'paid' | 'reversed'
}

export type PayoutStatus = 'scheduled' | 'processing' | 'paid' | 'failed' | 'on_hold'

export interface Payout {
  id: string
  doctorId: string
  doctorName: string
  specialty: string
  cycle: string
  consults: number
  gross: number
  commission: number
  tds: number
  net: number
  status: PayoutStatus
  bank: string
  ifsc: string
  utr?: string
  paidAt?: string
  note?: string
}
