/**
 * The patient web portal: read-only views on the same endpoints the KDC+ patient app
 * uses (KDC_patient_app/src/services/live/*). Booking and paying stay in the app.
 * Live only: the demo has no patient accounts (the sign-in screen says so).
 */
import { api } from '@/lib/api/http'

/** Rupees from the server's decimal strings ("2500.00") or numbers. */
export const num = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? 0 : Number(v))

const rows = <T,>(r: { rows: T[] } | T[]): T[] => (Array.isArray(r) ? r : (r?.rows ?? []))
const enc = encodeURIComponent

/* ---------------------------------------------------------------- profile & family */

export interface MeView {
  patientId: number
  code: string
  selfMemberId: number | null
  name: string | null
  mobile: string
  email: string | null
  city: string | null
  dob: string | null
  age: number | null
  gender: string | null
  bloodGroup: string | null
  consentGiven: boolean
  profileCompleted: boolean
  memberSince: string
}

export interface MemberView {
  id: number
  relation: string
  isSelf: boolean
  name: string
  dob: string | null
  age: number | null
  gender: string | null
  bloodGroup: string | null
  mobile: string | null
  email: string | null
  records: number
  /** When a parent or guardian consented to keeping this child's record; null for adults, or not yet. */
  guardianConsentAt: string | null
}

export const getMe = () => api.get<MeView>('/patient/me')
export const listMembers = () => api.get<MemberView[]>('/patient/members')

/* ---------------------------------------------------------------- appointments */

export type AppointmentStatus = 'pending_payment' | 'requested' | 'confirmed' | 'waiting' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'

export interface AppointmentView {
  code: string
  status: AppointmentStatus
  mode: 'video' | 'clinic' | string
  date: string
  time: string
  startsAt: string
  endsAt: string
  durationMin: number
  isFollowUp: boolean
  reason: string | null
  prescriptionCode: string | null
  cancellation: { by: string | null; reason: string | null; at: string | null; lateFee: number | string | null; refundAmount: number | string | null } | null
  doctor: { code: string; name: string; specialty: string | null; clinic: { name: string | null; address: string | null; city: string | null } | null } | null
  member: { id: number; name: string; relation: string } | null
  bill: { fee: number | string; platformFee: number | string; memberDiscount: number | string; discountLabel: string | null; total: number | string }
  paymentStatus: string
  paidVia: string | null
}

export type AppointmentScope = 'upcoming' | 'completed' | 'cancelled'

/** Unpaid holds aren't appointments yet (they lapse unless paid in the app). */
export async function listAppointments(scope: AppointmentScope): Promise<AppointmentView[]> {
  const r = rows(await api.get<{ rows: AppointmentView[] }>('/patient/appointments', { scope, limit: 50 }))
  return r.filter((a) => a.status !== 'pending_payment')
}

export const getAppointment = (code: string) => api.get<AppointmentView>(`/patient/appointments/${enc(code)}`)

/* ---------------------------------------------------------------- prescriptions */

export interface PrescriptionView {
  code: string
  status: string
  active: boolean
  appointmentCode: string
  mode: string
  doctor: { code: string; name: string; qualification: string | null; specialty: string | null; regNo: string | null; council: string | null; clinic: string | null }
  patient: { memberId: number | null; name: string | null; age: number | null; gender: string | null }
  vitals: Record<string, string | number | null> | null
  diagnosis: string[]
  items: { medicineId: number | null; medicineCode?: string | null; name: string; strength: string | null; generic: string; dosage: string; frequency: string; duration: string; food: string | null; instructions: string | null }[]
  advice: string[]
  investigations: string[]
  followUp: { required: boolean; date: string | null; mode: string | null; note: string | null } | null
  issuedAt: string | null
  validUntil: string | null
}

export async function listPrescriptions(): Promise<PrescriptionView[]> {
  return rows(await api.get<{ rows: PrescriptionView[] }>('/patient/prescriptions', { scope: 'all', limit: 100 }))
}

export const getPrescription = (code: string) => api.get<PrescriptionView>(`/patient/prescriptions/${enc(code)}`)

/* ---------------------------------------------------------------- lab reports */

export interface ReportView {
  code: string
  name: string
  category: 'blood' | 'imaging' | 'other'
  status: 'processing' | 'ready'
  lab: string | null
  memberId: number | null
  /** Who was tested (people added at the door have no memberId); absent on older servers. */
  person?: string | null
  collectedAt: string | null
  reportedAt: string | null
  flagged: number
  params: number
  pages: number
}

export interface ReportDetail extends ReportView {
  pathologist: string | null
  summary: string | null
  nabl: string | null
  branch: string | null
  results: { name: string; value: string; unit: string | null; range: string | null; flag: 'normal' | 'borderline' | 'high' | 'low' }[]
  files: { fileId: number; kind: string; pages: number; primary: boolean }[]
  reviews: { doctor: { code: string; name: string }; note: string | null; reviewedAt: string }[]
}

export async function listReports(): Promise<ReportView[]> {
  return rows(await api.get<{ rows: ReportView[] }>('/patient/reports', { limit: 50 }))
}

export const getReport = (code: string) => api.get<ReportDetail>(`/patient/reports/${enc(code)}`)
export const reportFile = (code: string, fileId: number) => api.file(`/patient/reports/${enc(code)}/files/${fileId}`)

/* ---------------------------------------------------------------- medicine orders */

export interface OrderView {
  code: string
  status: string
  /** The server's words for where the order is ("Out for delivery"…). */
  stage: string
  bill: { subtotal: number | string; memberSaving: number | string; deliveryFee: number | string; total: number | string }
  paymentMethod: 'online' | 'cod'
  paymentStatus: string
  paidVia: string | null
  paymentRequired: boolean
  deliverySlot: string
  /** pickup: collected at the store (`store`); otherwise sent to the address. */
  fulfilment?: 'delivery' | 'pickup'
  store?: { name: string; address: string; phone: string | null } | null
  address: { line: string; area: string; city?: string | null; pincode?: string | null; label?: string } | null
  rxRequired: boolean
  rxVerified: boolean
  rider: { name: string; mobile: string } | null
  placedAt: string
  deliveredAt: string | null
  cancellation: { reason?: string | null; at?: string | null; refundAmount?: number | string | null } | null
  lines: { medicineCode: string; name: string; qty: number; unitPrice: number | string }[]
  itemCount: number
  pharmacy: { name: string } | string | null
  history?: { from: string | null; to: string; at: string }[]
}

export async function listOrders(): Promise<OrderView[]> {
  return rows(await api.get<{ rows: OrderView[] }>('/patient/pharmacy/orders', { scope: 'all', limit: 50 }))
}

export const getOrder = (code: string) => api.get<OrderView>(`/patient/pharmacy/orders/${enc(code)}`)

export const addressLine = (a: OrderView['address']) => (a ? [a.line, a.area, a.city, a.pincode].filter(Boolean).join(', ') : '')
export const pharmacyName = (p: OrderView['pharmacy']) => (typeof p === 'string' ? p : p?.name) ?? 'A KDC+ partner pharmacy'

/** The tracking steps, as in the app. */
export const ORDER_STEPS = [
  { status: 'placed', label: 'Order placed' },
  { status: 'confirmed', label: 'Confirmed' },
  { status: 'packed', label: 'Packed' },
  { status: 'out_for_delivery', label: 'Out for delivery' },
  { status: 'delivered', label: 'Delivered' },
] as const

const STEP_OF: Record<string, number> = { pending_payment: 0, placed: 0, confirmed: 1, packed: 2, out_for_delivery: 3, delivered: 4 }
export const orderStep = (status: string) => STEP_OF[status] ?? 0

/* ---------------------------------------------------------------- payments & invoices */

export interface PaymentView {
  id: string
  type: 'consultation' | 'pharmacy' | 'diagnostics' | 'membership' | string
  title: string
  date: string
  amount: number | string
  status: 'paid' | 'refunded' | 'partially_refunded' | 'failed'
  method: string | null
  ref: string
  refundedAmount: number | string
  invoiceNumber: string | null
}

export interface SpendSummary {
  consultations: number
  pharmacy: number
  diagnostics: number
  membership: number
  total: number
}

export interface InvoiceView {
  number: string
  issuedAt: string
  purpose: string
  ref: string
  total: number | string
}

export async function listPayments(): Promise<PaymentView[]> {
  return rows(await api.get<{ rows: PaymentView[] }>('/patient/payments', { limit: 50 }))
}

export const PAYMENTS_PAGE = 20
export type PaymentType = 'consultation' | 'pharmacy' | 'diagnostics' | 'membership'
/** One page of the payment history, newest first; `type` is the server's own filter. */
export async function listPaymentsPage(page: number, type?: PaymentType): Promise<{ rows: PaymentView[]; total: number }> {
  const r = await api.get<{ rows: PaymentView[]; total: number }>('/patient/payments', { page, limit: PAYMENTS_PAGE, type })
  return { rows: r?.rows ?? [], total: r?.total ?? 0 }
}

export const getSpendSummary = () => api.get<SpendSummary>('/patient/payments/summary')
export const listInvoices = async () => rows(await api.get<InvoiceView[]>('/patient/invoices'))
export const prescriptionPdf = (code: string) => api.file(`/patient/prescriptions/${enc(code)}/pdf`)
export const invoicePdf = (number: string) => api.file(`/patient/invoices/${enc(number)}/pdf`)
