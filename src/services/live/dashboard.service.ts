import { api } from '@/lib/api/http'
import { can } from '@/store/session.store'
import type * as mock from '../mock/dashboard.service'
import { getReviewCounts } from '../pharmacy-partner.service'

type Overview = Awaited<ReturnType<typeof mock.getOverview>>
type NavCounts = Awaited<ReturnType<typeof mock.getNavCounts>>

/**
 * GET /admin/dashboard/overview. The server leaves out (null) what this admin's
 * role may not see: those keys are listed in `hidden` so the cards say so (not 0),
 * and the lists are empty.
 */
export async function getOverview(): Promise<Overview> {
  const o = await api.get<Omit<Overview, 'kpis'> & { kpis: Record<keyof Overview['kpis'], number | null> }>('/admin/dashboard/overview')
  const kpis = Object.fromEntries(Object.entries(o.kpis).map(([k, v]) => [k, v ?? 0])) as Overview['kpis']
  const hidden = Object.entries(o.kpis).filter(([, v]) => v === null).map(([k]) => k)
  return { ...o, kpis, hidden, series: o.series ?? [], queuePreview: o.queuePreview ?? [], ticketsPreview: o.ticketsPreview ?? [] }
}

/**
 * The sidebar and top bar both show these counts and ask for them on every page change. One load
 * is shared: callers at the same moment share the request, and a result is reused for
 * NAV_COUNTS_FRESH_MS unless the data changed (`version`, the app store's dataVersion), so
 * browsing doesn't spend the session's request allowance (the server answers 429 past it, and
 * then real actions fail too).
 */
const NAV_COUNTS_FRESH_MS = 15_000
let navCounts: { version: number; at: number; promise: Promise<NavCounts> } | null = null

export function getNavCounts(version = 0): Promise<NavCounts> {
  const now = Date.now()
  if (navCounts && navCounts.version === version && now - navCounts.at < NAV_COUNTS_FRESH_MS) return navCounts.promise
  const promise = loadNavCounts()
  navCounts = { version, at: now, promise }
  // A failed load isn't kept: the next caller asks again.
  promise.catch(() => {
    if (navCounts?.promise === promise) navCounts = null
  })
  return promise
}

/** GET /admin/badges, the lab queues (GET /admin/lab-bookings/queues) for admins with labs.view, and the pharmacy review queues (Wave 3) for pharmacy.view. */
async function loadNavCounts(): Promise<NavCounts> {
  const [b, q] = await Promise.all([
    api.get<Record<keyof NavCounts, number | null>>('/admin/badges'),
    can('labs.view') ? api.get<{ unassigned: number; overdueReports: number; codeLocked: number }>('/admin/lab-bookings/queues').catch(() => null) : null,
  ])
  const ph = can('pharmacy.view') ? await getReviewCounts().catch(() => null) : null
  const labs = q ? q.unassigned + q.overdueReports + q.codeLocked : 0
  return { verification: b.verification ?? 0, approvals: b.approvals ?? 0, support: b.support ?? 0, notifications: b.notifications ?? 0, labs, pharmacy: ph ? ph.pharmacies + ph.medicines + ph.changes + ph.documents : 0 }
}
