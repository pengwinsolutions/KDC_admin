import { api } from '@/lib/api/http'
import { listQuery, pagedList } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'
import type { RecallDetail, RecallInput, RecallIssued, RecallSummary } from '../recalls.types'

const BASE = '/admin/pharmacy/recalls'
const path = (code: string) => `${BASE}/${encodeURIComponent(code)}`

/** GET /admin/pharmacy/recalls?status=active|closed&q= (pharmacy.view), newest first. */
export function listRecalls(params: ListParams): Promise<Paged<RecallSummary>> {
  return pagedList(params, (p) => api.get<Paged<RecallSummary>>(BASE, listQuery({ ...p, sort: undefined })))
}

/** GET /admin/pharmacy/recalls/:code (pharmacy.view): progress per pharmacy. */
export function getRecall(code: string): Promise<RecallDetail> {
  return api.get<RecallDetail>(path(code))
}

/** POST /admin/pharmacy/recalls (pharmacy.approve): blocks the batches at every pharmacy at once. */
export function issueRecall(input: RecallInput): Promise<RecallDetail & { issued: RecallIssued }> {
  return api.post(BASE, input)
}

/** POST /admin/pharmacy/recalls/:code/close (pharmacy.approve): the batches stay recalled. */
export function closeRecall(code: string, note?: string): Promise<RecallDetail> {
  return api.post<RecallDetail>(`${path(code)}/close`, note ? { note } : {})
}
