/**
 * Lab tests for the patient web portal: the same endpoints as the KDC+ patient app
 * (KDC_patient_app/src/services/live/diagnostics.ts, flows-commerce.ts): the public
 * catalogue (/public/test-categories, /public/lab-tests, /public/labs, /public/lab-slots)
 * and the patient's bookings (/patient/diagnostics/bookings). The server prices,
 * holds and validates every booking; the portal only shows what it says.
 */
import { api } from '@/lib/api/http'
import { num, type ReportView } from './patient'

const enc = encodeURIComponent
interface Page<T> {
  rows: T[]
  total: number
  page: number
  pageSize: number
}

/* ---------------------------------------------------------------- catalogue */

export interface TestCategory {
  name: string
  slug: string
  tests: number
}

export interface LabTest {
  code: string
  name: string
  shortName: string
  category: { name: string; slug: string } | null
  parameters: number
  mrp: number | string
  price: number | string
  discountPct: number
  fasting: string
  reportHours: number
  homeCollection: boolean
  sampleTypes: string[]
  /** "Starts from": the cheapest active lab's price (in the patient's city when one there offers it); null when no lab does. */
  fromPrice?: number | string | null
}

/** The one "Starts from" rule everywhere: the cheapest lab serving the patient (the server's fromPrice), else the listed price. */
export const startsFrom = (t: Pick<LabTest, 'price' | 'fromPrice'>) => num(t.fromPrice ?? t.price)

export interface LabTestDetail extends LabTest {
  description: string | null
  prep: string[] | null
  covers: string[] | null
  audience: string[] | null
}

/** The app's search chips, and the server's names for them. */
export const TEST_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'home_collection', label: 'Home collection' },
  { id: 'no_fasting', label: 'No fasting' },
  { id: 'under_700', label: 'Under ₹700' },
  { id: 'same_day', label: 'Same-day report' },
] as const
export type TestFilter = (typeof TEST_FILTERS)[number]['id']

export const listTestCategories = () => api.get<TestCategory[]>('/public/test-categories')

export const searchTests = (q: { text?: string; category?: string; filter?: TestFilter; page?: number; limit?: number; city?: string | null }) =>
  api.get<Page<LabTest>>('/public/lab-tests', { q: q.text?.trim() || undefined, category: q.category || undefined, filter: q.filter ?? 'all', page: q.page ?? 1, limit: q.limit ?? 50, city: q.city || undefined })

export const getTest = (code: string, city?: string | null) => api.get<LabTestDetail>(`/public/lab-tests/${enc(code)}`, { city: city || undefined })

/** "1 parameter", "26 parameters" */
export const paramsText = (n: number) => `${n} ${n === 1 ? 'parameter' : 'parameters'}`

/** "12 hours", "1 day" */
export function reportTime(hours: number) {
  if (hours >= 24 && hours % 24 === 0) return `${hours / 24} ${hours === 24 ? 'day' : 'days'}`
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
}

/** Tube codes the labs use, in words. */
const SAMPLE: Record<string, string> = { EDTA: 'Blood (EDTA)', SST: 'Blood (serum)', FLU: 'Blood (fluoride)', CIT: 'Blood (citrate)', URN: 'Urine' }
export const sampleText = (types: string[]) => (types.length ? [...new Set(types.map((t) => SAMPLE[t] ?? t))].join(', ') : 'At the lab')

export const needsFasting = (t: Pick<LabTest, 'fasting'>) => Boolean(t.fasting) && t.fasting !== 'Not required'

/* ---------------------------------------------------------------- labs */

export type CollectionMethod = 'home_collection' | 'lab_visit'

export interface LabOffer {
  code: string
  name: string
  city: string | null
  locality: string | null
  nabl: { number: string; expiry: string } | null
  rating: number | string
  reviews?: number
  homeCollection: boolean
  /** The lab's total for all the requested tests, for one person. */
  price: number | string
  distanceKm: number | null
  reportHours: number
}

export type LabSort = 'price' | 'rating' | 'nearest'
/**
 * Labs that price every one of `tests`; with home collection and a pincode, only labs that collect there;
 * with a city, only labs there; with lat/lng, each lab's distanceKm (and `nearest` sorts by it).
 */
export const searchLabs = (q: { tests: string[]; method?: CollectionMethod; pincode?: string | null; city?: string | null; at?: { lat: number; lng: number } | null; sort?: LabSort }) =>
  api.get<LabOffer[]>('/public/labs', {
    tests: q.tests.join(','),
    method: q.method,
    pincode: q.method === 'home_collection' ? q.pincode || undefined : undefined,
    city: q.city || undefined,
    lat: q.at?.lat,
    lng: q.at?.lng,
    sort: q.sort === 'nearest' && !q.at ? 'price' : (q.sort ?? 'price'),
  })

/** Labs in the patient's city; when none there offers the tests, every city (`local: false`). */
export async function labsNear(q: { tests: string[]; city?: string | null; at?: { lat: number; lng: number } | null; method?: CollectionMethod; pincode?: string | null }): Promise<{ labs: LabOffer[]; local: boolean }> {
  if (q.city) {
    const here = await searchLabs(q)
    if (here.length) return { labs: here, local: true }
  }
  return { labs: await searchLabs({ ...q, city: null }), local: !q.city }
}

/* ---------------------------------------------------------------- slots */

export interface LabWindow {
  /** "07:00", the window's start in IST (what a booking sends). */
  time: string
  startsAt: string
  endsAt: string
  period: 'Morning' | 'Afternoon'
  capacity: number
  booked: number
  remaining: number
  available: boolean
  closed: 'past' | 'cutoff' | 'blackout' | 'full' | null
}

export interface LabDay {
  lab: { code: string; name: string }
  date: string
  cutoffMinutes: number
  blackout: string | null
  windows: LabWindow[]
}

export const labSlots = (labCode: string, date: string) => api.get<LabDay>('/public/lab-slots', { date, labCode })

export const CLOSED_TEXT: Record<Exclude<LabWindow['closed'], null>, string> = { past: 'Closed', cutoff: 'Closed', blackout: 'Lab closed', full: 'Full' }
/** A day's chip: "Closed" when every window has passed or closed, "Lab closed" on a blackout, else "Full". */
export const dayClosedText = (d: Pick<LabDay, 'blackout' | 'windows'> | null | undefined) =>
  !d ? 'Full' : d.blackout ? 'Lab closed' : d.windows.every((w) => w.closed === 'past' || w.closed === 'cutoff') ? 'Closed' : 'Full'

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return { clock: `${h % 12 || 12}:${String(m).padStart(2, '0')}`, meridiem: h < 12 ? 'AM' : 'PM' }
}
/** "07:00" → "7:00 AM – 8:00 AM" (the app's collection window wording). */
export function windowText(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  const s = clock(hhmm)
  const e = clock(`${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
  return `${s.clock} ${s.meridiem} – ${e.clock} ${e.meridiem}`
}

/** Today and the next days as YYYY-MM-DD in IST. */
export function istDays(n: number): string[] {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [y, mo, d] = today.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, mo - 1, d + i)).toISOString().slice(0, 10))
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "2026-11-26" → { dow: 'Thu', day: 26, month: 'Nov', long: 'Thu, 26 Nov 2026' } */
export function dayParts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const dow = DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return { dow, day: d, month: MON[m - 1], long: `${dow}, ${d} ${MON[m - 1]} ${y}` }
}

/* ---------------------------------------------------------------- rules & membership */

export interface PatientRules {
  labVisitDiscount: number
  /** Added to a home collection's total (0: free). */
  homeCollectionFee: number
  bookingHorizonDays: number
  slotHoldMinutes: number
}

/**
 * What the server tells the app: the lab-visit discount, the home collection fee, which features
 * are on (cash, home collection) and whether online payment is set up (`payments` is null when not).
 */
export async function getPatientConfig(): Promise<{ rules: PatientRules; features: Record<string, boolean>; onlinePayments: boolean }> {
  const c = await api.get<{ rules: Partial<PatientRules>; features: Record<string, boolean>; payments?: { provider: 'cashfree'; environment: 'sandbox' | 'production' } | null }>('/config/public', { app: 'patient' })
  return {
    rules: { labVisitDiscount: c.rules?.labVisitDiscount ?? 0, homeCollectionFee: num(c.rules?.homeCollectionFee ?? 0), bookingHorizonDays: c.rules?.bookingHorizonDays ?? 7, slotHoldMinutes: c.rules?.slotHoldMinutes ?? 10 },
    features: c.features ?? {},
    onlinePayments: Boolean(c.payments?.provider),
  }
}

/** A price at the member rate (the server rounds the saving to the rupee). */
export const memberPrice = (price: number, pct: number) => (pct > 0 ? price - Math.round((price * pct) / 100) : price)

/** The member rate (percent) on diagnostics, 0 without an active KDC+ Plus membership. */
export async function diagnosticsRate(): Promise<number> {
  const m = await api.get<{ status: string; rates?: { diagnostics?: number } }>('/patient/membership').catch(() => null)
  return m?.status === 'active' ? (m.rates?.diagnostics ?? 0) : 0
}

/* ---------------------------------------------------------------- bookings */

export type LabBookingStatus = 'pending_payment' | 'scheduled' | 'agent_assigned' | 'agent_on_the_way' | 'collecting' | 'sample_collected' | 'processing' | 'report_ready' | 'cancelled'

export interface LabBooking {
  code: string
  status: LabBookingStatus | string
  /** The server's words for where the booking is. */
  stage: string
  method: CollectionMethod
  lab: { code: string; name: string; locality?: string | null }
  slot: { date: string; window: string; startsAt: string; endsAt: string }
  address: { line: string; area?: string | null; city?: string | null; pincode?: string | null; label?: string } | null
  people: {
    id: number
    memberId: number | null
    name: string
    addedByAgent?: boolean
    dropped?: boolean
    tests: { code: string; name: string; price: number | string }[]
    report: { code: string; status: string } | null
    /** Their sample: collected, rejected by the lab (collected again), or not taken yet. */
    sample?: 'collected' | 'rejected' | 'pending'
  }[]
  bill: { subtotal: number | string; visitDiscount: number | string; memberSaving: number | string; homeFee: number | string; total: number | string; cashDue?: number | string | null; cashDueCollected?: boolean; cashDueOutstanding?: number | string }
  paymentType: 'online' | 'cash'
  paymentStatus: string
  /** An online booking held until it's paid. */
  paymentRequired: boolean
  holdExpiresAt?: string | null
  technician: { name: string; id: string | number } | null
  /** The 4-digit code the patient reads to the technician; only while it's valid. */
  collectionCode: string | null
  canCancel: boolean
  /** What cancelling now refunds (cash collected at the door included); null when the patient can't cancel. */
  cancelRefund?: number | string | null
  canReschedule?: boolean
  reschedulesLeft?: number
  /** Too many wrong codes at the door: operations issues a new code. */
  codeLocked?: boolean
  /** The window ended without the collection starting. */
  missed?: boolean
  /** The lab rejected someone's sample; they're collected again in `slot`. */
  recollection?: { reason: string | null; people: { id: number; name: string; reason: string | null }[]; slot: LabBooking['slot'] } | null
  cancellation: { by?: string | null; reason?: string | null; at?: string | null; refundAmount?: number | string | null } | null
  createdAt: string
  history?: { from: string | null; to: string; by?: string | null; reason?: string | null; at: string }[]
}

export interface BookLabTests {
  testCodes: string[]
  labCode: string
  method: CollectionMethod
  date: string
  window: string
  addressId?: number
  memberIds: number[]
  paymentType: 'online' | 'cash'
}

/** With an `idempotencyKey`, sending the same booking again (a retry after a timeout) returns the first booking instead of holding a second slot. */
export const bookLabTests = (body: BookLabTests, idempotencyKey?: string) => api.post<LabBooking>('/patient/diagnostics/bookings', body, idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined)

export type BookingScope = 'all' | 'active' | 'completed'
export async function listLabBookings(scope: BookingScope = 'all'): Promise<LabBooking[]> {
  const r = await api.get<Page<LabBooking>>('/patient/diagnostics/bookings', { scope, limit: 50 })
  return r?.rows ?? []
}

export const getLabBooking = (code: string) => api.get<LabBooking>(`/patient/diagnostics/bookings/${enc(code)}`)
export const cancelLabBooking = (code: string, reason?: string) => api.post<LabBooking>(`/patient/diagnostics/bookings/${enc(code)}/cancel`, reason ? { reason } : {})
export const rescheduleLabBooking = (code: string, slotStart: string) => api.post<LabBooking>(`/patient/diagnostics/bookings/${enc(code)}/reschedule`, { slotStart })

/** The app's five tracking steps (domain/orderTracking.ts) and where each status sits on them. */
export const LAB_STEPS = ['Booking confirmed', 'Technician assigned', 'Sample collected', 'Processing at lab', 'Report ready'] as const
/** A lab visit has no technician: the second step is the visit itself. */
export const LAB_VISIT_STEPS = ['Booking confirmed', 'Visit the lab', 'Sample collected', 'Processing at lab', 'Report ready'] as const
export const labSteps = (m: CollectionMethod) => (m === 'lab_visit' ? LAB_VISIT_STEPS : LAB_STEPS)
/** @deprecated The caption follows the real stage now: use stageCaption(). */
export const STEP_CAPTION = ['Booking confirmed', 'Technician assigned', 'Sample collected', 'Processing at lab', 'Report ready'] as const
const STEP_OF: Record<string, number> = { pending_payment: 0, scheduled: 0, agent_assigned: 1, agent_on_the_way: 1, collecting: 1, sample_collected: 2, processing: 3, report_ready: 4 }
export const labStep = (status: string) => STEP_OF[status] ?? 0

/** The tracking caption for where the booking really is (the server's stage, in words for the method). */
export function stageCaption(b: Pick<LabBooking, 'status' | 'stage' | 'method' | 'recollection' | 'missed' | 'paymentRequired'>) {
  if (b.paymentRequired) return 'Waiting for payment'
  if (b.missed) return b.method === 'lab_visit' ? 'Visit window passed' : 'Collection window passed'
  if (b.recollection && ['scheduled', 'agent_assigned'].includes(b.status)) return 'Sample to be collected again'
  if (b.method === 'lab_visit' && b.status === 'scheduled') return 'Visit the lab in your slot'
  if (b.method === 'lab_visit' && b.status === 'sample_collected') return 'Sample taken at the lab'
  return b.stage
}

/**
 * When the booking reached each step on its latest pass: a move back (a reschedule withdrawing
 * the technician, or a recollection after the lab rejected a sample) starts the steps after it again.
 */
export function stepTimes(b: LabBooking): (string | undefined)[] {
  let out: (string | undefined)[] = []
  for (const h of b.history ?? []) {
    const s = STEP_OF[h.to]
    if (s === undefined || h.to === h.from) continue
    const from = h.from ? STEP_OF[h.from] : undefined
    if (from !== undefined && s < from) {
      // Back to an earlier step: what came after it no longer holds.
      out = out.slice(0, s)
      out[s] = h.at
      continue
    }
    if (h.to !== 'pending_payment' && !out[s]) out[s] = h.at
  }
  out[0] ??= b.createdAt
  return out
}

export const methodText = (m: CollectionMethod) => (m === 'lab_visit' ? 'Lab visit' : 'Home collection')
export const bookingTitle = (b: Pick<LabBooking, 'people'>) => {
  const names = [...new Set(b.people.flatMap((p) => p.tests.map((t) => t.name)))]
  return names.length > 1 ? `${names[0]} + ${names.length - 1} more` : (names[0] ?? 'Lab tests')
}
export const bookingPlace = (b: LabBooking) =>
  b.method === 'lab_visit' ? [b.lab.name, b.lab.locality].filter(Boolean).join(', ') : b.address ? [b.address.line, b.address.area, b.address.city, b.address.pincode].filter(Boolean).join(', ') : ''
/** "Thu, 26 Nov 2026 · 7:00 AM – 8:00 AM" (IST) */
export const slotText = (b: Pick<LabBooking, 'slot'>) => `${dayParts(b.slot.date).long} · ${istTime(b.slot.startsAt)} – ${istTime(b.slot.endsAt)}`
const istFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
export const istTime = (iso: string) => istFmt.format(new Date(iso)).toUpperCase()

export const billTotal = (b: LabBooking) => num(b.bill.total)

/* ---------------------------------------------------------------- lab reports */

export type ReportFilter = 'all' | 'blood' | 'imaging' | 'attention'
/** A report row with the lab booking it came from (to track it while it's processing). */
export type LabReportRow = ReportView & { bookingCode?: string | null }
/** GET /patient/reports with the server's filter (blood, imaging, values outside the range) and person. */
export async function listReportsBy(filter: ReportFilter, memberId?: number): Promise<ReportView[]> {
  const r = await api.get<{ rows: ReportView[] }>('/patient/reports', { filter, memberId, limit: 50 })
  return r?.rows ?? []
}
/** One page of reports, searched on the server (report name and lab). */
export const pageReports = (q: { filter: ReportFilter; memberId?: number; text?: string; page: number; limit?: number }) =>
  api.get<Page<LabReportRow>>('/patient/reports', { filter: q.filter, memberId: q.memberId, q: q.text?.trim() || undefined, page: q.page, limit: q.limit ?? 50 })
