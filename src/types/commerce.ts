export type ActiveStatus = 'active' | 'inactive'

/** A partner pharmacy's lifecycle: KDC+ creates the login (onboarding), the pharmacy fills in its details and submits (in_review), KDC+ approves (active). */
export type PharmacyStatus = 'onboarding' | 'in_review' | ActiveStatus

export interface Pharmacy {
  id: string
  name: string
  city: string
  locality: string
  licence: string
  gstin: string
  phone: string
  rating: number
  coverageKm: number
  commissionPct: number
  status: PharmacyStatus
  /** Self-service onboarding: when the pharmacy submitted its details, KDC+'s last note (changes requested or approval), when KDC+ approved it. */
  onboardingSubmittedAt?: string | null
  onboardingNote?: string | null
  approvedAt?: string | null
  /** Seller-of-record details (Pharmacy Phase 1). The drug licence number is `licence`. */
  legalName?: string
  addressLine?: string
  pincode?: string
  state?: string
  dlValidUntil?: string | null
  pharmacistName?: string
  pharmacistRegNo?: string
  nearExpiryDays?: number
  minShelfLifeDays?: number
  defaultReorderLevel?: number
  invoicePrefix?: string
}

export type OrderStatus = 'placed' | 'confirmed' | 'packed' | 'out_for_delivery' | 'delivery_failed' | 'delivered' | 'cancelled' | 'returned'

export interface OrderLine {
  /** The order item's own id (pharmacy order detail), for batch picks. */
  itemId?: string
  medicineId: string
  name: string
  qty: number
  price: number
  /** Tax snapshot taken when the order was placed. */
  hsnCode?: string | null
  gstRate?: number | null
  /** The stock batches reserved (or dispatched) for this line. */
  batches?: { batchId?: string; batchNo: string; expiryDate: string | null; qty: number }[]
}

export interface PharmacyOrder {
  id: string
  patientId: string
  patientName: string
  /** The mobile the patient signed up with. */
  patientMobile?: string
  /** The contact mobile on the delivery address. */
  patientPhone?: string
  pharmacyId: string
  pharmacyName: string
  lines: OrderLine[]
  itemCount: number
  subtotal: number
  memberSaving: number
  delivery: number
  total: number
  status: OrderStatus
  rxRequired: boolean
  rxVerified: boolean
  placedAt: string
  address: string
  rider?: string
  cancelReason?: string
}

export type MedicineStatus = 'active' | 'discontinued'

export interface Medicine {
  id: string
  name: string
  generic: string
  brand: string
  pack: string
  mrp: number
  price: number
  rx: boolean
  stock: number
  category: string
  status: MedicineStatus
  hsnCode?: string | null
  /** 0, 5, 12 or 18 (%). */
  gstRate?: number | null
  dosageForm?: DosageForm | null
  unitsPerPack?: number | null
  schedule?: DrugSchedule | null
  manufacturer?: string | null
  /** The picture patients see; null shows a generic pack. */
  photoUrl?: string | null
  /** Active ingredients (search and the patients' allergy check). */
  salts?: string[]
  /** e.g. "500 mg" (the doctor's prescription composer). */
  strength?: string | null
  /** The patient product page (admin detail only). */
  about?: string | null
  sideEffects?: string[]
}

export const DOSAGE_FORMS = ['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'ointment', 'cream', 'gel', 'drops', 'inhaler', 'powder', 'sachet', 'solution', 'spray', 'other'] as const
export type DosageForm = (typeof DOSAGE_FORMS)[number]
export const DRUG_SCHEDULES = ['otc', 'H', 'H1', 'X', 'G'] as const
export type DrugSchedule = (typeof DRUG_SCHEDULES)[number]
export const GST_RATES = [0, 5, 12, 18] as const

export interface MedicineCategory {
  id: string
  name: string
  slug: string
  sort: number
  active: boolean
  /** Medicines in it, when the server says. */
  medicineCount?: number
}

export interface Lab {
  id: string
  name: string
  city: string
  locality: string
  nabl: string
  nablExpiry: string
  rating: number
  reviews: number
  homeCollection: boolean
  phone: string
  commissionPct: number
  tests: number
  status: ActiveStatus
}

export type LabTestStatus = 'active' | 'inactive'

export interface LabTest {
  id: string
  name: string
  short: string
  category: string
  parameters: number
  price: number
  mrp: number
  fasting: string
  reportIn: string
  homeCollection: boolean
  description: string
  status: LabTestStatus
}

export type BookingStatus = 'scheduled' | 'sample_collected' | 'processing' | 'report_ready' | 'cancelled'

export interface LabBooking {
  id: string
  patientId: string
  patientName: string
  testId: string
  testName: string
  labId: string
  labName: string
  method: 'Home Collection' | 'Walk-in'
  slotAt: string
  price: number
  memberSaving: number
  status: BookingStatus
  technician?: string
  cancelReason?: string
}

/** A pharmacy partner's people: the owner and the staff they (or KDC+) invited. */
export interface PharmacyStaff {
  id: string
  name: string
  email: string
  mobile: string | null
  role: 'owner' | 'employee'
  /** active, invited (no password yet), blocked… as the server says. */
  status: string
  lastLoginAt: string | null
  createdAt: string | null
  /** Who invited them (live only). */
  invitedBy?: string | null
  /** The newest invitation link: pending (still works), expired, revoked or accepted (live only). */
  invite?: { state: 'pending' | 'expired' | 'revoked' | 'accepted'; expiresAt: string } | null
  /** What they may do in the Partner portal (owners: everything). Access-matrix slugs, see features/pharmacy-portal/permissions.ts. */
  permissions: string[]
  /** Employees: whether their access was customised (false: their preset's defaults). */
  customPermissions: boolean
  /** Employees: the role preset they follow (or started from, when customised); owners null. */
  preset: string | null
  designation: string | null
  pharmacistRegNo: string | null
  regCouncil: string | null
  /** YYYY-MM-DD */
  regValidUntil: string | null
}

/** Designation and pharmacist registration (null clears). */
export interface PharmacyStaffProfile {
  designation?: string | null
  pharmacistRegNo?: string | null
  regCouncil?: string | null
  regValidUntil?: string | null
}

/** An employee's access: a preset and either custom permissions or null (the preset's defaults). */
export interface PharmacyStaffAccessInput {
  preset?: string
  permissions?: string[] | null
}

/** What an invitation (or resend) did: whether the email can go out, and the link when it was handed back (shown once). */
export interface InviteOutcome {
  emailQueued: boolean
  reason: string | null
  expiresAt: string
  link: string | null
}

/**
 * A Partner portal login KDC+ created or reset: the user ID (their email) and the temporary
 * password, returned once by the server (never shown again), and where it was sent.
 */
export interface IssuedCredentials {
  name: string
  userId: string
  password: string
  generated: boolean
  /** This panel's Partner portal sign-in page. */
  loginUrl: string
  sentVia: ('email' | 'sms')[]
  delivery: Record<'email' | 'sms', { status: 'sent' | 'skipped' | 'failed'; reason: string | null; to: string | null }>
}

export interface PharmacyStaffInput {
  name: string
  email: string
  mobile?: string
  role: 'owner' | 'employee'
  /** Employees only: the role preset (left out: the standard staff one). */
  preset?: string
  /** Employees only: custom access; left out: the preset's defaults. */
  permissions?: string[]
  designation?: string
  pharmacistRegNo?: string
  regCouncil?: string
  regValidUntil?: string
}
