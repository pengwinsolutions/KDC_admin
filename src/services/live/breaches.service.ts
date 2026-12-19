import { api } from '@/lib/api/http'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { Breach, BreachInput, ListParams, Paged } from '@/types'

type ApiBreach = Omit<Breach, 'id'> & { code: string }
const toBreach = ({ code, ...b }: ApiBreach): Breach => ({ id: code, ...b })
const path = (id: string) => `/admin/breaches/${encodeURIComponent(id)}`

/** GET /admin/breaches?status= (newest discovered first). */
export const listBreaches = (params: ListParams): Promise<Paged<Breach>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<ApiBreach>>('/admin/breaches', listQuery(p)), toBreach))

export const getBreach = async (id: string) => toBreach(await api.get<ApiBreach>(path(id)))
export const createBreach = async (input: BreachInput) => toBreach(await api.post<ApiBreach>('/admin/breaches', input))
/** PATCH: null clears. 409 when closing before the three reports are recorded. */
export const updateBreach = async (id: string, input: BreachInput) => toBreach(await api.patch<ApiBreach>(path(id), input))
/** Tells each patient once (in-app, push and email), however often it is sent. No `patientCodes`: every patient. */
export const notifyBreach = async (id: string, patientCodes?: string[]) =>
  toBreach(await api.post<ApiBreach>(`${path(id)}/notify`, patientCodes ? { audience: 'listed', patientCodes } : { audience: 'all' }))
