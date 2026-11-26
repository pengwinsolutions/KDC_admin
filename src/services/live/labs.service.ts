import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { BookingStatus, Lab, LabBooking, LabTest, ListParams, Paged } from '@/types'
import type { LabInput, LabTestInput } from '../mock/labs.service'

/* ---------------------------------------------------------------- helpers */

/**
 * Small partner lists (labs, pharmacies, the test catalogue) can't be sorted or
 * filtered by every column on the server. They're fetched whole (a few hundred
 * rows at most) and searched, filtered, sorted and paged here, like the demo.
 */
export function localPage<T>(rows: T[], params: ListParams, filter: Record<string, (row: T, value: string) => boolean> = {}): Paged<T> {
  let out = rows
  for (const [key, value] of Object.entries(params.filters ?? {})) {
    if (!value) continue
    const f = filter[key] ?? ((r: T, v: string) => String((r as Record<string, unknown>)[key]) === v)
    out = out.filter((r) => f(r, value))
  }
  if (params.sort) {
    const { key, dir } = params.sort
    const factor = dir === 'asc' ? 1 : -1
    out = [...out].sort((a, b) => {
      const x = (a as Record<string, unknown>)[key]
      const y = (b as Record<string, unknown>)[key]
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * factor
      return String(x ?? '').localeCompare(String(y ?? ''), 'en-IN', { numeric: true }) * factor
    })
  }
  const start = (params.page - 1) * params.pageSize
  return { rows: out.slice(start, start + params.pageSize), total: out.length, page: params.page, pageSize: params.pageSize }
}

/** Category names (shown) → slugs (sent). */
let testCategories: Promise<Map<string, string>> | null = null
/** After a category is added or renamed (Labs → Tests → Categories). */
export function forgetTestCategories() {
  testCategories = null
}
async function testCategorySlug(name: string): Promise<string> {
  testCategories ??= api
    .get<{ name: string; slug: string }[]>('/public/test-categories')
    .then((rows) => new Map(rows.map((c) => [c.name, c.slug])))
    .catch((e) => {
      testCategories = null
      throw e
    })
  const slug = (await testCategories).get(name)
  if (!slug) throw new ApiError(`Unknown category “${name}”.`, 422, { category: ['Unknown category'] })
  return slug
}

/**
 * A partner with no commission of its own uses the platform default; the server
 * sends null and the panel's field shows 0. Saving the form must not turn that
 * into a real 0% override, so the original nulls are remembered per code.
 */
const defaultCommission = new Set<string>()
function commissionFor(code: string | null, value: number | undefined): { commissionPct?: number | null } {
  if (value === undefined) return {}
  if (code && defaultCommission.has(code) && Number(value) === 0) return {}
  return { commissionPct: Number(value) }
}

/* ---------------------------------------------------------------- labs */

interface LabRow {
  id: string
  name: string
  city: string
  locality: string
  nabl: { number: string; expiry: string }
  rating: number | null
  reviews: number
  homeCollection: boolean
  phone: string
  commissionPct: number | null
  tests: number
  status: Lab['status']
}

const toLab = (l: LabRow): Lab => {
  if (l.commissionPct === null) defaultCommission.add(l.id)
  else defaultCommission.delete(l.id)
  return {
    id: l.id,
    name: l.name,
    city: l.city,
    locality: l.locality,
    nabl: l.nabl.number,
    nablExpiry: l.nabl.expiry,
    rating: Number(l.rating ?? 0),
    reviews: l.reviews,
    homeCollection: l.homeCollection,
    phone: l.phone,
    commissionPct: Number(l.commissionPct ?? 0),
    tests: l.tests,
    status: l.status,
  }
}

async function allLabs(status?: string): Promise<Lab[]> {
  const page = await allPages((p, limit) => api.get<Paged<LabRow>>('/admin/labs', { page: p, limit, status }), 5000)
  return page.rows.map(toLab)
}

/** GET /admin/labs (whole list; filtered, sorted and paged here). */
export async function listLabs(params: ListParams): Promise<Paged<Lab>> {
  const status = params.filters?.status || undefined
  const q = params.q?.trim().toLowerCase()
  let rows = await allLabs(status)
  if (q) rows = rows.filter((l) => [l.id, l.name, l.city, l.locality, l.nabl].some((v) => v.toLowerCase().includes(q)))
  return localPage(rows, { ...params, filters: { ...params.filters, status: undefined } }, { homeCollection: (r, v) => String(r.homeCollection) === v })
}

function labBody(code: string | null, input: Partial<LabInput>) {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.locality !== undefined ? { locality: input.locality } : {}),
    ...(input.nabl !== undefined ? { nablNo: input.nabl } : {}),
    ...(input.nablExpiry !== undefined ? { nablExpiry: String(input.nablExpiry).slice(0, 10) } : {}),
    ...(input.homeCollection !== undefined ? { homeCollection: Boolean(input.homeCollection) } : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...commissionFor(code, input.commissionPct),
  }
}

/** POST /admin/labs. The test price list is set separately (PUT /admin/labs/:code/prices); a new lab offers no tests yet. */
export async function createLab(input: LabInput): Promise<Lab> {
  return toLab(await api.post<LabRow>('/admin/labs', labBody(null, input)))
}

/** PATCH /admin/labs/:code */
export async function updateLab(id: string, input: Partial<LabInput>): Promise<Lab> {
  return toLab(await api.patch<LabRow>(`/admin/labs/${encodeURIComponent(id)}`, labBody(id, input)))
}

/** Labs are never deleted (bookings and reports point to them): removing one deactivates it, so it gets no new bookings. */
export async function deleteLab(id: string): Promise<boolean> {
  await api.patch(`/admin/labs/${encodeURIComponent(id)}`, { status: 'inactive' })
  return true
}

/** GET /admin/labs/stats */
export async function getLabStats(): Promise<{ active: number; nablExpiring: number; inProgress: number; reportsReady: number }> {
  const s = await api.get<{ activeLabs: number; nablExpiring: number; inProgress: number; reportsReady: number }>('/admin/labs/stats')
  return { active: s.activeLabs, nablExpiring: s.nablExpiring, inProgress: s.inProgress, reportsReady: s.reportsReady }
}

/* ---------------------------------------------------------------- bookings */

interface BookingRow {
  id: string
  status: string
  method: 'home_collection' | 'lab_visit'
  patient: { code?: string; name: string }
  lab: { code: string; name: string } | null
  technician: { code: string; name: string } | null
  slot: { startsAt: string }
  testNames: string[]
  people: { tests: { code?: string; name: string }[] }[]
  bill: { total: number; memberSaving: number }
  cancellation: { reason: string | null } | null
}

const toBooking = (b: BookingRow): LabBooking => {
  const tests = b.people.flatMap((p) => p.tests)
  return {
    id: b.id,
    patientId: b.patient.code ?? '',
    patientName: b.patient.name,
    testId: tests[0]?.code ?? '',
    testName: b.testNames.join(', '),
    labId: b.lab?.code ?? '',
    labName: b.lab?.name ?? '',
    method: b.method === 'home_collection' ? 'Home Collection' : 'Walk-in',
    slotAt: b.slot.startsAt,
    price: b.bill.total,
    memberSaving: b.bill.memberSaving,
    // The server has more steps (agent assigned, on the way, collecting); the badge shows them as they are.
    status: b.status as BookingStatus,
    technician: b.technician?.name,
    cancelReason: b.cancellation?.reason ?? undefined,
  }
}

/** GET /admin/lab-bookings */
export function listBookings(params: ListParams): Promise<Paged<LabBooking>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<BookingRow>>(
        '/admin/lab-bookings',
        listQuery(p, {
          sort: { price: 'total', id: null, patientName: null, testName: null, status: null },
          filters: { method: (v) => ({ method: v === 'Home Collection' ? 'home_collection' : 'lab_visit' }) },
        }),
      ),
      toBooking,
    ),
  )
}

/**
 * The panel's one status menu maps to the server's steps:
 * - cancelled → POST /admin/lab-bookings/:code/cancel (refunds what was paid);
 * - sample_collected (a lab visit's check-in) and processing → POST …/advance, which
 *   checks it is the next step. Home collections are moved on by the field agent.
 * - report_ready happens when the report is published with its results and files.
 */
export async function setBookingStatus(id: string, status: BookingStatus, reason?: string): Promise<LabBooking> {
  const path = `/admin/lab-bookings/${encodeURIComponent(id)}`
  if (status === 'cancelled') return toBooking(await api.post<BookingRow>(`${path}/cancel`, { reason: reason?.trim() || 'Cancelled by KDC+' }))
  if (status === 'sample_collected' || status === 'processing') return toBooking(await api.post<BookingRow>(`${path}/advance`))
  if (status === 'report_ready') throw new ApiError('A booking becomes “report ready” when its report is published with the results and the report file. Publishing reports from the panel is not available yet.', 501)
  throw new ApiError('A booking can’t be moved back to scheduled.', 409)
}

/* ---------------------------------------------------------------- tests */

interface TestRow {
  id: string
  name: string
  shortName: string
  category: { name: string; slug: string }
  parameters: number
  mrp: number
  price: number
  fasting: string
  reportHours: number
  homeCollection: boolean
  sampleTypes: string[]
  description?: string | null
  status: LabTest['status']
}

/** 6 → "6 hours", 48 → "2 days". */
export const reportText = (hours: number) => (hours >= 48 && hours % 24 === 0 ? `${hours / 24} days` : `${hours} hour${hours === 1 ? '' : 's'}`)

/** "12 hours", "2 days", "same day" → hours. */
export function reportHours(text: string): number {
  const t = text.trim().toLowerCase()
  if (/^same[- ]day$/.test(t)) return 12
  if (/^next[- ]day$/.test(t)) return 24
  const m = /^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|d|day|days)?$/.exec(t)
  if (!m) throw new ApiError('Write the report time as hours or days, e.g. “12 hours” or “2 days”.', 422, { reportIn: ['Write it as “12 hours” or “2 days”'] })
  const n = Number(m[1]) * (m[2]?.startsWith('d') ? 24 : 1)
  const hours = Math.round(n)
  if (hours < 1 || hours > 720) throw new ApiError('The report time must be between 1 hour and 30 days.', 422, { reportIn: ['Between 1 hour and 30 days'] })
  return hours
}

const toTest = (t: TestRow): LabTest => ({
  id: t.id,
  name: t.name,
  short: t.shortName,
  category: t.category.name,
  parameters: t.parameters,
  price: t.price,
  mrp: t.mrp,
  fasting: t.fasting,
  reportIn: reportText(t.reportHours),
  homeCollection: t.homeCollection,
  description: t.description ?? '',
  status: t.status,
})

/** GET /admin/lab-tests (whole catalogue; filtered, sorted and paged here). */
export async function listLabTests(params: ListParams): Promise<Paged<LabTest>> {
  const category = params.filters?.category ? await testCategorySlug(params.filters.category) : undefined
  const page = await allPages((p, limit) => api.get<Paged<TestRow>>('/admin/lab-tests', { page: p, limit, q: params.q?.trim() || undefined, status: params.filters?.status || undefined, category }), 5000)
  return localPage(page.rows.map(toTest), { ...params, filters: { homeCollection: params.filters?.homeCollection } }, { homeCollection: (r, v) => String(r.homeCollection) === v })
}

const lines = (v: string, commas: boolean) => [...new Set(v.split(commas ? /[\n,]+/ : /\n+/).map((x) => x.trim()).filter(Boolean))]
const tubesOf = (v: string) => [...new Set(v.split(/[,\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean))]

async function testBody(input: Omit<Partial<LabTestInput>, 'sampleTypes'> & { sampleTypes?: string[] }) {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.short !== undefined ? { shortName: input.short } : {}),
    ...(input.category !== undefined ? { category: await testCategorySlug(input.category) } : {}),
    ...(input.parameters !== undefined ? { parameters: Number(input.parameters) } : {}),
    ...(input.mrp !== undefined ? { mrp: Number(input.mrp) } : {}),
    ...(input.price !== undefined ? { basePrice: Number(input.price) } : {}),
    ...(input.fasting !== undefined ? { fasting: input.fasting } : {}),
    ...(input.reportIn !== undefined ? { reportHours: reportHours(input.reportIn) } : {}),
    ...(input.homeCollection !== undefined ? { homeCollection: Boolean(input.homeCollection) } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.sampleTypes !== undefined ? { sampleTypes: input.sampleTypes } : {}),
    ...(input.prep !== undefined ? { prep: lines(input.prep, false) } : {}),
    ...(input.covers !== undefined ? { covers: lines(input.covers, true) } : {}),
    ...(input.audience !== undefined ? { audience: lines(input.audience, true) } : {}),
  }
}

/**
 * POST /admin/lab-tests. The server needs the sample tubes the test uses
 * (EDTA, SST, FLU, CIT, URN) for the collection checklist; the panel's form
 * doesn't ask for them yet, and guessing would mislead the field agent.
 */
export async function createLabTest(input: LabTestInput): Promise<LabTest> {
  const tubes = tubesOf(input.sampleTypes ?? '')
  if (!tubes.length) throw new ApiError('Enter the sample tubes this test needs (EDTA, SST, FLU, CIT or URN).', 422, { sampleTypes: ['Enter at least one tube'] })
  return toTest(await api.post<TestRow>('/admin/lab-tests', await testBody({ ...input, sampleTypes: tubes })))
}

/** PATCH /admin/lab-tests/:code (tubes, prep, covers and audience can change after create). */
export async function updateLabTest(id: string, input: Partial<LabTestInput>): Promise<LabTest> {
  const { sampleTypes, ...rest } = input
  const tubes = sampleTypes === undefined ? undefined : tubesOf(sampleTypes)
  if (tubes && !tubes.length) throw new ApiError('Enter the sample tubes this test needs (EDTA, SST, FLU, CIT or URN).', 422, { sampleTypes: ['Enter at least one tube'] })
  return toTest(await api.patch<TestRow>(`/admin/lab-tests/${encodeURIComponent(id)}`, await testBody({ ...rest, sampleTypes: tubes })))
}

/** Tests can't be deleted on the server (bookings and reports name them); Deactivate takes one off sale. */
export async function deleteLabTest(): Promise<boolean> {
  throw new ApiError('Tests can’t be deleted because past bookings and reports name them. Use Deactivate to take it off sale.', 501)
}
