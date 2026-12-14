/**
 * Labs operations (docs/labs-ops-spec.md): the booking queues and their actions,
 * reports, lab set-up (prices, signatories, service areas, capacity), test
 * categories, the field-agent pool and analytics. Live only: in the demo these
 * screens say they need the KDC+ server (like the KDC+ Store).
 *
 * Permissions (the server enforces them; the panel hides what isn't allowed):
 * labs.view reads everything, labs.edit runs ops actions and lab set-up,
 * labs.report publishes and amends reports, agents.view / agents.edit the agent pool
 * and assigning. Amounts (refunds, totals) are always computed by the server.
 */
import { api } from '@/lib/api/http'
import { allPages, listQuery, pagedList } from '@/lib/api/list'
import type { ListParams, Option, Paged } from '@/types'

const enc = encodeURIComponent

/* ---------------------------------------------------------------- vocabularies */

export const BOOKING_STATUSES = ['pending_payment', 'scheduled', 'agent_assigned', 'agent_on_the_way', 'collecting', 'sample_collected', 'processing', 'report_ready', 'cancelled'] as const
export type LabBookingStatus = (typeof BOOKING_STATUSES)[number]

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Awaiting payment',
  scheduled: 'Scheduled',
  agent_assigned: 'Agent assigned',
  agent_on_the_way: 'Agent on the way',
  collecting: 'Collecting',
  sample_collected: 'Sample collected',
  processing: 'Processing',
  report_ready: 'Report ready',
  cancelled: 'Cancelled',
}

export const QUEUES = [
  { value: 'unassigned', label: 'Unassigned', count: 'unassigned' },
  { value: 'today', label: 'Today', count: 'today' },
  { value: 'collecting_now', label: 'Collecting now', count: 'collectingNow' },
  { value: 'awaiting_processing', label: 'Awaiting processing', count: 'awaitingProcessing' },
  { value: 'overdue_reports', label: 'Overdue reports', count: 'overdueReports' },
  { value: 'code_locked', label: 'Code locked', count: 'codeLocked' },
  { value: 'rejected_samples', label: 'Rejected samples', count: 'rejectedSamples' },
  { value: 'missed', label: 'Missed', count: 'missed' },
] as const
export type Queue = (typeof QUEUES)[number]['value']
export type QueueCounts = Record<(typeof QUEUES)[number]['count'], number>

export const COLLECTION_WINDOWS = ['06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '12:00', '13:00', '14:00'] as const
export const SAMPLE_TYPES = ['EDTA', 'SST', 'FLU', 'CIT', 'URN'] as const
export const RESULT_FLAGS = ['normal', 'borderline', 'high', 'low', 'critical'] as const
export type ResultFlag = (typeof RESULT_FLAGS)[number]
export const REPORT_CATEGORIES = ['blood', 'imaging', 'other'] as const
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export interface Reasons {
  cancel: Option[]
  reschedule: Option[]
  sampleRejection: Option[]
}

let reasons: Promise<Reasons> | null = null
/** GET /admin/lab-bookings/reasons (once per page load). */
export function getReasons(): Promise<Reasons> {
  reasons ??= api.get<Reasons>('/admin/lab-bookings/reasons').catch((e) => {
    reasons = null
    throw e
  })
  return reasons
}

/* ---------------------------------------------------------------- bookings */

export interface Sample {
  id: number
  tubeType: string
  barcode: string
  status: 'collected' | 'rejected' | 'superseded'
  rejectReason: string | null
  collectedAt: string | null
}

export interface BookingPerson {
  id: number
  name: string | null
  gender: string | null
  age: number | null
  mobile: string | null
  addedByAgent: boolean
  tests: { code: string; name: string; price: number }[]
  samples: Sample[]
  report: { code: string; status: 'processing' | 'ready'; version: number; amendedAt: string | null } | null
  dropped: boolean
  dropRefund: number | null
}

export interface Bill {
  subtotal: number
  visitDiscount: number
  memberSaving: number
  homeFee: number
  total: number
  cashDue: number
  cashDueCollected: boolean
}

export interface BookingRow {
  code: string
  status: LabBookingStatus
  stage: string
  method: 'home_collection' | 'lab_visit'
  patient: { code?: string; name: string }
  lab: { code: string; name: string; locality?: string; city: string; phone?: string } | null
  agent: { code: string; name: string } | null
  slot: { date: string; window: string; startsAt: string; endsAt: string }
  testNames: string[]
  people: BookingPerson[]
  bill: Bill
  cashDue: number
  cashDueCollected: boolean
  /** Not sent by the admin views yet (see the report); read when present. */
  cashDuePaid?: number
  paymentType: 'online' | 'cash'
  paymentStatus: string
  paidVia: string | null
  codeLocked: boolean
  rescheduleCount: number
  recollection: boolean
  lastReasonCode: string | null
  cancellation: { by: string | null; reason: string | null; code: string | null; at: string | null; refundAmount: number | null } | null
  createdAt: string
  allowedActions: string[]
}

export interface BookingDetail extends BookingRow {
  address: { line?: string; area?: string; city?: string; pincode?: string; phone?: string; label?: string; lat?: number | null; lng?: number | null } | null
  history: { from: string | null; to: string; actorType: string; actorName: string | null; reason: string | null; at: string }[]
  payments: { code: string; method: string; status: string; amount: number; refunded: number | null; cashDue: boolean; at: string }[]
  assignments: { agentCode: string; agentName: string; status: string; at: string; assignedAt: string; reason: string | null }[]
  callLogs: { event: string; message: string | null; at: string }[]
  notes: { note: string; authorName: string | null; at: string }[]
}

/** GET /admin/lab-bookings (queue, filters and search on the server). */
export function listLabBookings(params: ListParams): Promise<Paged<BookingRow>> {
  return pagedList(params, (p) =>
    api.get<Paged<BookingRow>>(
      '/admin/lab-bookings',
      listQuery(p, {
        sort: { slot: 'slotAt', total: 'total', createdAt: 'createdAt' },
        filters: { lab: 'labCode', agent: 'agentCode' },
      }),
    ),
  )
}

export const getQueueCounts = () => api.get<QueueCounts>('/admin/lab-bookings/queues')
export const getLabBooking = (code: string) => api.get<BookingDetail>(`/admin/lab-bookings/${enc(code)}`)

const B = (code: string, action: string) => `/admin/lab-bookings/${enc(code)}/${action}`
export const assignAgent = (code: string, agentCode: string) => api.post<BookingDetail>(B(code, 'assign'), { agentCode })
export const assignBulk = (codes: string[], agentCode: string) => api.post<{ assigned: string[]; failed: { code: string; message: string }[] }>('/admin/lab-bookings/assign-bulk', { codes, agentCode })
export const rescheduleBooking = (code: string, body: { slotStart: string; reason: string; note?: string }) => api.post<BookingDetail>(B(code, 'reschedule'), body)
export const rejectSample = (code: string, body: { bookingPatientId: number; reason: string; note?: string; action: 'recollect' | 'drop_person' | 'cancel_booking'; slotStart?: string }) => api.post<BookingDetail>(B(code, 'samples/reject'), body)
export const cancelBooking = (code: string, body: { reason: string; note?: string }) => api.post<BookingDetail>(B(code, 'cancel'), body)
export const advanceBooking = (code: string) => api.post<BookingDetail>(B(code, 'advance'))
export const resetCode = (code: string) => api.post<BookingDetail>(B(code, 'reset-code'))
export const addNote = (code: string, note: string) => api.post<BookingDetail>(B(code, 'notes'), { note })

/**
 * What a person's drop refunds, as the server works it out (lab-ops rejectSample):
 * their tests less their pro-rata share of the visit and member discounts; people
 * added at the door pay list price as cash due. The home-collection fee is never
 * refunded. Only paid money comes back; an unpaid cash booking just owes less.
 */
export function dropPreview(b: BookingRow, person: BookingPerson): { share: number; refund: number; note: string } {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const tests = r2(person.tests.reduce((s, t) => s + t.price, 0))
  const atDoor = person.addedByAgent && b.bill.cashDue > 0
  const discounts = r2(b.bill.visitDiscount + b.bill.memberSaving)
  const share = atDoor ? tests : r2(tests - (b.bill.subtotal > 0 ? (tests * discounts) / b.bill.subtotal : 0))
  if (atDoor) return b.cashDueCollected ? { share, refund: share, note: 'Their cash due was collected, so it is refunded.' } : { share, refund: 0, note: 'Their cash due hasn’t been collected; it is reduced instead.' }
  if (b.paymentStatus === 'paid' || b.paymentStatus === 'partially_refunded') return { share, refund: share, note: 'Refunded to the original payment.' }
  return { share, refund: 0, note: 'Nothing has been paid yet: the booking total goes down instead.' }
}

/* ---------------------------------------------------------------- reports */

export interface ResultRow {
  name: string
  value: string
  unit?: string | null
  rangeText?: string | null
  flag: ResultFlag
}

export interface Signatory {
  id: number
  name: string
  qualification: string
  regNo: string
  signatureFileId: number | null
  active: boolean
}

export interface LabReport {
  code: string
  bookingCode: string | null
  name: string
  category: string
  status: 'processing' | 'ready'
  version: number
  amendedAt: string | null
  amendReason: string | null
  reportedAt: string | null
  person: { id: number; name: string | null } | null
  lab: { code: string; name: string } | null
  signatory: { id: number | null; name: string; qualification: string; regNo: string } | null
  summary: string | null
  flagged: number
  borderline: number
  results: ResultRow[]
  files: { id: number; name: string; pages: number; primary: boolean }[]
  versions: { version: number; reason: string | null; at: string | null; by: string | null; signatory: { name: string; qualification?: string; regNo?: string } | null; summary: string | null; results: ResultRow[] | null; files: { fileId?: number; id?: number; name?: string; pages?: number }[] | null }[]
}

export const getReport = (code: string) => api.get<LabReport>(`/admin/lab-reports/${enc(code)}`)
export const uploadReportFile = (file: File) => api.upload(file, 'lab_report')
export const reportFileContent = (fileId: number) => api.file(`/files/${fileId}/content`)

export interface ReportBody {
  signatoryId: number
  summary?: string
  results?: ResultRow[]
  files?: { fileId: number; pages: number }[]
}
export const publishReport = (bookingCode: string, body: ReportBody & { patientId: number; category?: string; files: { fileId: number; pages: number }[] }) => api.post(B(bookingCode, 'reports'), body)
export const amendReport = (reportCode: string, body: ReportBody & { reason: string }) => api.post(`/admin/lab-reports/${enc(reportCode)}/amend`, body)

/* ---------------------------------------------------------------- labs */

export interface LabSummary {
  code: string
  name: string
  city: string
  locality: string
  status: 'active' | 'inactive'
  homeCollection: boolean
}

export interface LabDetail extends LabSummary {
  nabl: { number: string; expiry: string }
  rating: number | null
  reviews: number
  lat: number | null
  lng: number | null
  phone: string
  commissionPct: number | null
  tests: number
  nablExpiring: boolean
  legalName: string | null
  addressLine: string | null
  pincode: string | null
  state: string | null
  gstin: string | null
  contactPerson: string | null
  email: string | null
  invoicePrefix: string
  cutoffMinutes: number
  defaultSlotCapacity: number
  createdAt: string
  counts: { testsPriced: number; signatories: number; activeSignatories: number; serviceAreas: number }
  capacity: { defaultCapacity: number; cutoffMinutes: number; overrides: number; upcomingBlackouts: number; windowsPerDay: number }
}

/** Every lab (for filters and pickers). */
export async function allLabs(): Promise<LabSummary[]> {
  const all = await allPages((page, limit) => api.get<Paged<LabSummary & { id: string }>>('/admin/labs', { page, limit }))
  return all.rows.map((l) => ({ ...l, code: l.code ?? l.id }))
}

export const getLab = (code: string) => api.get<LabDetail>(`/admin/labs/${enc(code)}`)
export const createLab = (body: Record<string, unknown>) => api.post<LabDetail>('/admin/labs', body)
export const updateLab = (code: string, body: Record<string, unknown>) => api.patch<LabDetail>(`/admin/labs/${enc(code)}`, body)

export interface SlotWindow {
  time: string
  startsAt: string
  endsAt: string
  period: string
  capacity: number
  booked: number
  remaining: number
  available: boolean
  closed: 'past' | 'cutoff' | 'blackout' | 'full' | null
}
export const getSlots = (lab: string, date: string, method?: string) => api.get<{ lab: { code: string; name: string }; date: string; cutoffMinutes: number; blackout: { reason: string } | string | null; windows: SlotWindow[] }>(`/admin/labs/${enc(lab)}/slots`, { date, method })

export interface PriceRow {
  testCode: string
  name: string
  shortName: string
  testStatus: string
  mrp: number
  basePrice: number
  price: number | null
  active: boolean
  priced: boolean
}
export const getPrices = (lab: string) => api.get<PriceRow[]>(`/admin/labs/${enc(lab)}/prices`)
export const setPrices = (lab: string, prices: { testCode: string; price: number; active: boolean }[]) => api.put(`/admin/labs/${enc(lab)}/prices`, { prices })
export const importPrices = (lab: string, rows: { testCode: string; price: number; active?: boolean }[]) => api.post<{ imported: number; prices: PriceRow[] }>(`/admin/labs/${enc(lab)}/prices/import`, { rows })
export const copyBasePrices = (lab: string) => api.post<{ added: number; prices: PriceRow[] }>(`/admin/labs/${enc(lab)}/prices/copy-base`)

export const getSignatories = (lab: string) => api.get<Signatory[]>(`/admin/labs/${enc(lab)}/signatories`)
export const createSignatory = (lab: string, body: Partial<Signatory>) => api.post<Signatory>(`/admin/labs/${enc(lab)}/signatories`, body)
export const updateSignatory = (lab: string, id: number, body: Partial<Signatory>) => api.patch<Signatory>(`/admin/labs/${enc(lab)}/signatories/${id}`, body)

export const getServiceAreas = (lab: string) => api.get<{ pincodes: string[]; servesWholeCity: boolean; city: string }>(`/admin/labs/${enc(lab)}/service-areas`)
export const setServiceAreas = (lab: string, pincodes: string[]) => api.put<{ pincodes: string[]; servesWholeCity: boolean; city: string }>(`/admin/labs/${enc(lab)}/service-areas`, { pincodes })

export interface Capacity {
  defaultCapacity: number
  cutoffMinutes: number
  overrides: { weekday: number; windowStart: string; capacity: number }[]
  blackouts: { date: string; reason: string }[]
}
export const getCapacity = (lab: string) => api.get<Capacity>(`/admin/labs/${enc(lab)}/capacity`)
export const setCapacity = (lab: string, body: Capacity) => api.put<Capacity>(`/admin/labs/${enc(lab)}/capacity`, body)

/* ---------------------------------------------------------------- tests */

export interface TestCategory {
  slug: string
  name: string
  sort: number
  active: boolean
  tests: number
}
export const getCategories = () => api.get<TestCategory[]>('/admin/test-categories')
export const createCategory = (body: { name: string; slug?: string; sort?: number; active?: boolean }) => api.post<TestCategory>('/admin/test-categories', body)
export const updateCategory = (slug: string, body: { name?: string; sort?: number; active?: boolean }) => api.patch<TestCategory>(`/admin/test-categories/${enc(slug)}`, body)
export const getTestDetail = (code: string) => api.get<{ code: string; sampleTypes: string[]; prep: string[]; covers: string[]; audience: string[] }>(`/admin/lab-tests/${enc(code)}`)

/* ---------------------------------------------------------------- agents */

export interface AgentRow {
  code: string
  name: string
  city: string | null
  status: 'active' | 'inactive'
  accountStatus: string
  mobile: string
  date: string
  jobsOnDate: number
  activeJobs: number
}
export interface AgentJob {
  code: string
  status: string
  slotStart: string
  slotEnd: string
  area: string | null
  pincode: string | null
}
export interface AgentDetail {
  code: string
  name: string
  city: string | null
  status: 'active' | 'inactive'
  accountStatus: string
  mobile: string
  email: string | null
  createdAt: string
  today: AgentJob[]
  upcoming: AgentJob[]
  stats: { completed30d: number; onTimePct: number | null; codeFailures: number }
}
/** The assign picker's workload: up to 100 agents (the board pages; the picker filters by city). Mobiles come masked. */
export const getRoster = (q: { city?: string; status?: string; date?: string; service?: 'sample_collection' | 'medicine_delivery' } = {}) => api.get<Paged<AgentRow>>('/admin/agents/roster', { limit: 100, sort: 'name:asc', ...q }).then((r) => r.rows)
export const getAgent = (code: string) => api.get<AgentDetail>(`/admin/agents/${enc(code)}`)
export const updateAgent = (code: string, body: { name?: string; city?: string; status?: 'active' | 'inactive' }) => api.patch<AgentDetail>(`/admin/agents/${enc(code)}`, body)
/** POST /admin/agents (accounts module): registers the agent; they sign in to the agent app with this mobile. */
export const registerAgent = (body: { name: string; mobile: string; email?: string; city?: string }) => api.post<{ agentCode: string }>('/admin/agents', body)

/* ---------------------------------------------------------------- analytics */

export interface LabAnalytics {
  from: string
  to: string
  labCode: string | null
  volume: { bookings: number; completed: number; cancelled: number; byDay: { date: string; bookings: number; completed: number; cancelled: number }[] }
  tat: { bookToCollectMedianMin: number | null; collectToProcessingMedianMin: number | null; processingToReportMedianH: number | null; onTimeReportPct: number | null }
  cancellations: { byReason: { reason: string; label: string; count: number }[]; byActor: { actor: string; count: number }[] }
  agents: { code: string; name: string; jobs: number; onTimePct: number | null; codeFailures: number }[]
  labs: { code: string; name: string; bookings: number; onTimeReportPct: number | null; rejectionRatePct: number | null; revenue: number }[]
}
export const getAnalytics = (q: { from?: string; to?: string; labCode?: string }) => api.get<LabAnalytics>('/admin/labs/analytics', q)
