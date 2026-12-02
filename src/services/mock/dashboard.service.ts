import { DAY, nowMs } from '@/lib/clock'
import { dayMonth } from '@/lib/format'
import { db, respond } from './core'

/** GET /v1/dashboard/overview */
export const getOverview = () =>
  respond(() => {
    const d = db()
    const now = nowMs()
    const time = (iso: string) => new Date(iso).getTime()
    const inRange = (iso: string, from: number, to = now) => time(iso) >= from && time(iso) <= to
    const days30 = now - 30 * DAY
    const days60 = now - 60 * DAY
    const paid = d.transactions.filter((t) => t.status === 'paid')
    const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0)
    const revenue30 = sum(paid.filter((t) => inRange(t.at, days30)))
    const revenuePrev = sum(paid.filter((t) => inRange(t.at, days60, days30)))
    const done = d.appointments.filter((a) => a.status === 'completed')
    const consults30 = done.filter((a) => inRange(a.scheduledAt, days30)).length
    const consultsPrev = done.filter((a) => inRange(a.scheduledAt, days60, days30)).length
    const members = d.members.filter((m) => m.status === 'active' || m.status === 'expiring')
    const newMembers = d.members.filter((m) => inRange(m.startedAt, days30)).length
    const queue = d.applications.filter((a) => ['submitted', 'in_review', 'docs_requested', 'ready'].includes(a.status))
    const openTickets = d.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress')
    const pendingPayouts = d.payouts.filter((p) => p.status === 'scheduled')

    const series = Array.from({ length: 30 }, (_, i) => {
      const end = now - (29 - i) * DAY
      const start = end - DAY
      const window = paid.filter((t) => time(t.at) > start && time(t.at) <= end)
      const of = (type: string) => sum(window.filter((t) => t.type === type))
      return { label: dayMonth(new Date(end).toISOString()), Consultations: of('Consultation'), Pharmacy: of('Pharmacy'), Diagnostics: of('Diagnostics'), Membership: of('Membership') }
    })

    const recent = d.appointments.filter((a) => inRange(a.scheduledAt, days30))
    const byMode = (['video', 'audio', 'clinic'] as const).map((m) => ({ name: m === 'clinic' ? 'In-person' : m === 'video' ? 'Video' : 'Audio', value: recent.filter((a) => a.mode === m).length }))
    const specialtyCounts = new Map<string, number>()
    for (const a of recent) specialtyCounts.set(a.specialty, (specialtyCounts.get(a.specialty) ?? 0) + 1)
    const topSpecialties = [...specialtyCounts].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6)

    return {
      kpis: {
        revenue30, revenueDelta: revenuePrev ? ((revenue30 - revenuePrev) / revenuePrev) * 100 : 0,
        consults30, consultsDelta: consultsPrev ? ((consults30 - consultsPrev) / consultsPrev) * 100 : 0,
        activePatients: d.patients.filter((p) => p.status === 'active').length, patientsTotal: d.patients.length,
        activeDoctors: d.doctors.filter((x) => x.status === 'active').length, doctorsTotal: d.doctors.length,
        members: members.length, newMembers, memberRevenue30: sum(paid.filter((t) => t.type === 'Membership' && inRange(t.at, days30))),
        queue: queue.length, queueBreached: queue.filter((a) => time(a.slaDueAt) < now && a.status !== 'ready').length,
        openTickets: openTickets.length, urgentTickets: openTickets.filter((t) => t.priority === 'Urgent').length,
        payoutDue: pendingPayouts.reduce((s, p) => s + p.net, 0), payoutDueCount: pendingPayouts.length,
      },
      series, byMode, topSpecialties,
      queuePreview: queue.filter((a) => a.status !== 'ready').slice(0, 5).map((a) => ({ id: a.id, name: a.name, specialty: a.specialty, status: a.status, slaDueAt: a.slaDueAt })),
      ticketsPreview: openTickets.filter((t) => t.priority === 'Urgent' || t.priority === 'High').slice(0, 5).map((t) => ({ id: t.id, subject: t.subject, priority: t.priority, requesterName: t.requesterName, updatedAt: t.updatedAt })),
      /** KPI keys this role may not see (the demo shows everything). */
      hidden: [] as string[],
    }
  })

/** GET /v1/badges: counts shown next to sidebar items */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- same signature as the live one (data version)
export const getNavCounts = (_version = 0) =>
  respond(() => {
    const d = db()
    return {
      verification: d.applications.filter((a) => ['submitted', 'in_review', 'docs_requested'].includes(a.status)).length,
      approvals: d.applications.filter((a) => a.status === 'ready').length,
      support: d.tickets.filter((t) => t.status === 'open').length,
      notifications: d.notifications.filter((n) => n.unread).length,
      // Lab operations queues are live only.
      labs: 0,
      // Pharmacy review queues (Wave 3) are live only.
      pharmacy: 0,
    }
  }, 40)
