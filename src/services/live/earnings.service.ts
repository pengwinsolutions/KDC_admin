import { api } from '@/lib/api/http'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { DoctorEarning, EarningLine, ListParams, Paged } from '@/types'
import type * as mock from '../mock/earnings.service'

type EarningRow = Omit<DoctorEarning, 'specialty'> & { specialty: string | null }

/**
 * GET /admin/earnings/doctors?days=. The server orders by gross fees and has no
 * sort or specialty filter, so those are not sent.
 */
export function listDoctorEarnings(params: ListParams): Promise<Paged<DoctorEarning>> {
  return pagedList(params, async (p) => {
    const query = listQuery({ ...p, sort: undefined }, { filters: { specialty: null } })
    return mapPage(await api.get<Paged<EarningRow>>('/admin/earnings/doctors', query), (r) => ({ ...r, specialty: r.specialty ?? '' }))
  })
}

/** GET /admin/earnings/stats?days=. */
export function getEarningsStats(days = 30): ReturnType<typeof mock.getEarningsStats> {
  return api.get('/admin/earnings/stats', { days })
}

interface LineRow {
  id: string
  at: string
  patientName: string | null
  mode: EarningLine['mode']
  fee: number
  commission: number
  earning: number
}

/** GET /admin/earnings/doctors/:code/lines?days= (no-show and late-cancel credits and reversals included). */
export async function getEarningLines(doctorId: string, days = 30): Promise<EarningLine[]> {
  const rows = await api.get<LineRow[]>(`/admin/earnings/doctors/${encodeURIComponent(doctorId)}/lines`, { days })
  return rows.map((r) => ({ id: r.id, at: r.at, patientName: r.patientName ?? '', mode: r.mode, fee: r.fee, commission: r.commission, earning: r.earning }))
}
