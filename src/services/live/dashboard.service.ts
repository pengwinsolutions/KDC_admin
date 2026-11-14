import { api } from '@/lib/api/http'
import type * as mock from '../mock/dashboard.service'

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

/** GET /admin/badges. */
export async function getNavCounts(): Promise<NavCounts> {
  const b = await api.get<Record<keyof NavCounts, number | null>>('/admin/badges')
  return { verification: b.verification ?? 0, approvals: b.approvals ?? 0, support: b.support ?? 0, notifications: b.notifications ?? 0 }
}
