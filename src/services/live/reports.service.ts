import { api } from '@/lib/api/http'
import { listQuery, mapPage } from '@/lib/api/list'
import type { ListParams, Paged, ScheduledReport, ScheduledReportPatch } from '@/types'
import type * as mock from '../mock/reports.service'

type Report = Awaited<ReturnType<typeof mock.getReport>>

/** GET /admin/reports/summary?days= (same shape; the server also sends refunds, net and the previous period). */
export function getReport(days: number): Promise<Report> {
  return api.get<Report>('/admin/reports/summary', { days })
}

interface ScheduleRow {
  id: string
  name: string
  kind: string
  report: string
  frequencyText: string
  recipientsText: string
  nextRun: string | null
  status: 'active' | 'paused'
  lastRun: string | null
  lastStatus: string | null
  lastError: string | null
}
const toRow = (s: ScheduleRow): ScheduledReport => ({
  id: s.id, name: s.name, kind: s.kind, report: s.report, frequency: s.frequencyText, recipients: s.recipientsText, nextRun: s.nextRun ?? '',
  status: s.status, lastRun: s.lastRun, lastStatus: s.lastStatus, lastError: s.lastError,
})

/** GET /admin/reports/schedules. */
export async function listScheduledReports(params: ListParams): Promise<Paged<ScheduledReport>> {
  const page = await api.get<Paged<ScheduleRow>>('/admin/reports/schedules', listQuery(params, { sort: { recipients: null } }))
  return mapPage(page, toRow)
}

/** GET /admin/reports/catalog: the reports this admin may schedule. */
export async function listReportKinds(): Promise<{ value: string; label: string }[]> {
  const rows = await api.get<{ key: string; name: string }[]>('/admin/reports/catalog')
  return rows.map((k) => ({ value: k.key, label: k.name }))
}

/** POST /admin/reports/schedules {name, kind, frequency, recipients}. */
export async function scheduleReport(input: Omit<ScheduledReport, 'id' | 'nextRun'>): Promise<ScheduledReport> {
  return toRow(await api.post<ScheduleRow>('/admin/reports/schedules', { name: input.name, kind: input.kind, frequency: input.frequency, recipients: input.recipients }))
}

/** PATCH /admin/reports/schedules/:code: edit, pause (status paused) or resume (active). */
export async function updateScheduledReport(id: string, patch: ScheduledReportPatch): Promise<ScheduledReport> {
  return toRow(await api.patch<ScheduleRow>(`/admin/reports/schedules/${encodeURIComponent(id)}`, patch))
}

/** POST /admin/reports/schedules/:code/run: sends it now (within a minute); the schedule carries on as before. */
export async function runScheduledReport(id: string): Promise<boolean> {
  await api.post(`/admin/reports/schedules/${encodeURIComponent(id)}/run`)
  return true
}

/** DELETE /admin/reports/schedules/:code. */
export async function deleteScheduledReport(id: string): Promise<boolean> {
  await api.del(`/admin/reports/schedules/${encodeURIComponent(id)}`)
  return true
}
