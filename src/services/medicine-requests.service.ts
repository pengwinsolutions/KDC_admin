// Medicine requests: a partner pharmacy asks KDC+ to add a medicine missing from the shared
// catalogue (/pharmacy-portal/medicine-requests); KDC+ approves (creating it) or declines
// (/admin/pharmacy/medicine-requests). Live only.
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'
import type { NewCategory } from './catalogue-import.service'

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const strOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))

export type MedicineRequestStatus = 'pending' | 'approved' | 'rejected'
export const DOSAGE_FORMS = ['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'ointment', 'cream', 'gel', 'drops', 'inhaler', 'powder', 'sachet', 'solution', 'spray', 'other'] as const
export const DRUG_SCHEDULES = ['otc', 'H', 'H1', 'X', 'G'] as const
export const GST_RATES = [0, 5, 12, 18] as const

/** The new medicine's fields (as POST /admin/medicines takes them). */
export interface MedicineDetails {
  name: string
  generic: string
  salts: string[]
  brand: string
  manufacturer?: string | null
  pack: string
  strength?: string | null
  dosageForm?: string | null
  unitsPerPack?: number | null
  mrp: number
  price: number
  gstRate?: number | null
  hsnCode?: string | null
  category: string
  schedule?: string | null
  rxRequired?: boolean
}

export interface MedicineRequest {
  code: string
  status: MedicineRequestStatus
  name: string
  pack: string
  details: MedicineDetails
  note: string | null
  pharmacy: { code: string; name: string }
  requestedBy: string | null
  createdAt: string
  medicineCode: string | null
  review: { at: string; note: string | null } | null
}

const toRequest = (r: Raw): MedicineRequest => {
  const p = obj(r.pharmacy)
  const rv = r.review ? obj(r.review) : null
  return {
    code: str(r.code),
    status: (str(r.status) || 'pending') as MedicineRequestStatus,
    name: str(r.name),
    pack: str(r.pack),
    details: obj(r.details) as unknown as MedicineDetails,
    note: strOrNull(r.note),
    pharmacy: { code: str(p.code), name: str(p.name) },
    requestedBy: strOrNull(r.requestedBy),
    createdAt: str(r.createdAt),
    medicineCode: strOrNull(r.medicineCode),
    review: rv ? { at: str(rv.at), note: strOrNull(rv.note) } : null,
  }
}
const page = (r: unknown): Paged<MedicineRequest> => {
  const o = obj(r)
  const rows = Array.isArray(o.rows) ? (o.rows as Raw[]) : []
  return { rows: rows.map(toRequest), total: Number(o.total ?? rows.length), page: Number(o.page ?? 1), pageSize: Number(o.pageSize ?? rows.length) }
}

export interface RequestQuery {
  status?: MedicineRequestStatus | ''
  q?: string
  page?: number
  limit?: number
}
const query = (p: RequestQuery) => ({ status: p.status || undefined, q: p.q?.trim() || undefined, page: p.page ?? 1, limit: p.limit ?? 25 })

/** Category slugs and names (the public list: active categories). */
export async function medicineCategories(): Promise<{ slug: string; name: string }[]> {
  const r = await api.get<unknown>('/public/medicine-categories')
  const rows = Array.isArray(r) ? r : (obj(r).rows as unknown[]) ?? []
  return rows.map((x) => ({ slug: str(obj(x).slug), name: str(obj(x).name) })).filter((c) => c.slug)
}

/* ---------------------------------------------------------------- Partner portal */

export const listMyMedicineRequests = async (p: RequestQuery) => page(await api.get<unknown>('/pharmacy-portal/medicine-requests', query(p)))
/** Sends the request; `newCategory`: the category KDC+ created for it from the pharmacy's own name (with its new id). */
export const requestMedicine = async (details: MedicineDetails & { note?: string }) => {
  const raw = await api.post<Raw>('/pharmacy-portal/medicine-requests', details)
  const c = obj(raw).newCategory
  return { ...toRequest(raw), newCategory: c && typeof c === 'object' ? (c as NewCategory) : null }
}

/* ---------------------------------------------------------------- KDC+ admin */

export const listMedicineRequests = async (p: RequestQuery) => page(await api.get<unknown>('/admin/pharmacy/medicine-requests', query(p)))
export const approveMedicineRequest = async (code: string, fixes: Partial<MedicineDetails> & { note?: string }) => toRequest(await api.post<Raw>(`/admin/pharmacy/medicine-requests/${encodeURIComponent(code)}/approve`, fixes))
export const rejectMedicineRequest = async (code: string, note: string) => toRequest(await api.post<Raw>(`/admin/pharmacy/medicine-requests/${encodeURIComponent(code)}/reject`, { note: note.trim() }))
