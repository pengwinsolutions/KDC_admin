import { api } from '@/lib/api/http'
import { can } from '@/store/session.store'
import type * as mock from '../mock/dashboard.service'
import { getReviewCounts } from '../pharmacy-partner.service'

type Overview = Awaited<ReturnType<typeof mock.getOverview>>
type NavCounts = Awaited<ReturnType<typeof mock.getNavCounts>>

/**
 * GET /admin/dashboard/overview. The server leaves out (null) what this admin's
 * role may not see; the cards show 0 and the lists are empty for those.
 */
export async function getOverview(): Promise<Overview> {
  const o = await api.get<Omit<Overview, 'kpis'> & { kpis: Record<keyof Overview['kpis'], number | null> }>('/admin/dashboard/overview')
  const kpis = Object.fromEntries(Object.entries(o.kpis).map(([k, v]) => [k, v ?? 0])) as Overview['kpis']
  return { ...o, kpis, series: o.series ?? [], queuePreview: o.queuePreview ?? [], ticketsPreview: o.ticketsPreview ?? [] }
}

/** GET /admin/badges, the lab queues (GET /admin/lab-bookings/queues) for admins with labs.view, and the pharmacy review queues (Wave 3) for pharmacy.view. */
export async function getNavCounts(): Promise<NavCounts> {
  const [b, q] = await Promise.all([
    api.get<Record<keyof NavCounts, number | null>>('/admin/badges'),
    can('labs.view') ? api.get<{ unassigned: number; overdueReports: number; codeLocked: number }>('/admin/lab-bookings/queues').catch(() => null) : null,
  ])
  const ph = can('pharmacy.view') ? await getReviewCounts().catch(() => null) : null
  const labs = q ? q.unassigned + q.overdueReports + q.codeLocked : 0
  return { verification: b.verification ?? 0, approvals: b.approvals ?? 0, support: b.support ?? 0, notifications: b.notifications ?? 0, labs, pharmacy: ph ? ph.changes + ph.documents : 0 }
}
