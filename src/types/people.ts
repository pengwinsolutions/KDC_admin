export type Gender = 'Male' | 'Female'
export type ConsultMode = 'video' | 'audio' | 'clinic'

export type PatientStatus = 'active' | 'inactive' | 'suspended'

export interface FamilyMember {
  name: string
  relation: string
  age: number
  gender: Gender
  blood: string
}

export interface Patient {
  id: string
  name: string
  age: number
  gender: Gender
  blood: string
  mobile: string
  email: string
  city: string
  conditions: string[]
  allergies: string[]
  family: FamilyMember[]
  registeredAt: string
  lastActiveAt: string
  consults: number
  status: PatientStatus
  isMember: boolean
  suspendReason?: string
}

export type DoctorStatus = 'active' | 'on_leave' | 'suspended' | 'inactive'

export interface BankDetails {
  name: string
  holder: string
  account: string
  ifsc: string
}

export interface Doctor {
  id: string
  name: string
  qualification: string
  specialty: string
  experience: number
  rating: number
  reviews: number
  languages: string[]
  hospital: string
  city: string
  locality: string
  gender: Gender
  regNo: string
  council: string
  mobile: string
  email: string
  fees: Record<ConsultMode, number>
  consults: number
  commissionPct: number
  availableToday: boolean
  status: DoctorStatus
  joinedAt: string
  verifiedAt: string
  bank: BankDetails
  about: string
  statusReason?: string
}

export type ApplicationStatus = 'submitted' | 'in_review' | 'docs_requested' | 'ready' | 'approved' | 'rejected'
export type DocumentState = 'pending' | 'verified' | 'rejected' | 'missing'
export type CouncilCheck = 'not_run' | 'matched' | 'mismatch'

export interface ApplicationDocument {
  id: string
  label: string
  file: string
  size: string
  state: DocumentState
  note?: string
  required: boolean
}

export interface ApplicationQualification {
  id: string
  degree: string
  org: string
  years: string
  state: DocumentState
  note?: string
}

export interface Decision {
  outcome: 'approved' | 'rejected'
  reason: string
  note?: string
  by: string
  at: string
}

export interface DoctorApplication {
  id: string
  name: string
  gender: Gender
  specialty: string
  qualification: string
  experience: number
  mobile: string
  email: string
  city: string
  locality: string
  hospital: string
  regNo: string
  council: string
  languages: string[]
  fees: Record<ConsultMode, number>
  submittedAt: string
  slaDueAt: string
  status: ApplicationStatus
  reviewer?: string
  documents: ApplicationDocument[]
  qualifications: ApplicationQualification[]
  councilCheck: CouncilCheck
  decision?: Decision
  linkedDoctorId?: string
}
