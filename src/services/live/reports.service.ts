import { api } from '@/lib/api/http'
import { listQuery, mapPage } from '@/lib/api/list'
import type { ListParams, Paged, ScheduledReport } from '@/types'
import type * as mock from '../mock/reports.service'

type Report = Awaited<ReturnType<typeof mock.getReport>>

/** GET /admin/reports/summary?days= (same shape; the server also sends refunds, net and the previous period). */
export function getReport(days: number): Promise<Report> {
  return api.get<Report>('/admin/reports/summary', { days })
}

interface ScheduleRow {
  id: string
  name: string
  frequencyText: string
  recipientsText: string
  nextRun: string | null
}
const toRow = (s: ScheduleRow): ScheduledReport => ({ id: s.id, name: s.name, frequency: s.frequencyText, recipients: s.recipientsText, nextRun: s.nextRun ?? '' })

/** GET /admin/reports/schedules. */
export async function listScheduledReports(params: ListParams): Promise<Paged<ScheduledReport>> {
  const page = await api.get<Paged<ScheduleRow>>('/admin/reports/schedules', listQuery(params, { sort: { recipients: null } }))
  return mapPage(page, toRow)
}

/** POST /admin/reports/schedules: the panel's form has no report picker yet, so the server sends "Collections by stream". */
export async function scheduleReport(input: Omit<ScheduledReport, 'id' | 'nextRun'>): Promise<ScheduledReport> {
  return toRow(await api.post<ScheduleRow>('/admin/reports/schedules', { name: input.name, frequency: input.frequency, recipients: input.recipients }))
}

/** DELETE /admin/reports/schedules/:code. */
export async function deleteScheduledReport(id: string): Promise<boolean> {
  await api.del(`/admin/reports/schedules/${encodeURIComponent(id)}`)
  return true
}
