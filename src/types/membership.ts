export type BenefitArea = 'consultations' | 'pharmacy' | 'diagnostics'

/** Same shape as planConfig in the patient app: percentages set per category by operations. */
export interface PlanConfig {
  discount: Record<BenefitArea, number>
  headlineDiscount: number
}

export interface Plan {
  id: string
  name: string
  price: number
  months: number
  /** Off consultations (and pharmacy / lab tests when those aren't set apart). */
  discount: number
  /** Off medicine orders; undefined: the same as discount. */
  pharmacyDiscount?: number
  /** Off lab tests; undefined: the same as discount. */
  diagnosticsDiscount?: number
  tag?: string
  best?: boolean
  active: boolean
}

export interface PlanChange {
  id: string
  at: string
  by: string
  subject: string
  detail: string
}

export type MemberStatus = 'active' | 'expiring' | 'expired' | 'cancelled'

export interface Member {
  id: string
  patientId: string
  name: string
  mobile: string
  city: string
  planId: string
  planName: string
  pricePaid: number
  discount: number
  startedAt: string
  renewsAt: string
  status: MemberStatus
  autoRenew: boolean
  saved: Record<BenefitArea, number>
  cancelReason?: string
}
