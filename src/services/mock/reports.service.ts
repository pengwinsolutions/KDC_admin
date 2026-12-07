import type { ScheduledReport, ScheduledReportPatch } from '@/types'
import { DAY, nowMs } from '@/lib/clock'
import { dayMonth } from '@/lib/format'
import { audit, commit, db, nextId, query, respond } from './core'
import type { ListParams } from '@/types'

/** GET /v1/reports/summary?days= */
export const getReport = (days: number) =>
  respond(() => {
    const d = db()
    const now = nowMs()
    const from = now - days * DAY
    const inRange = (iso: string) => {
      const t = new Date(iso).getTime()
      return t >= from && t <= now
    }
    const paid = d.transactions.filter((t) => t.status === 'paid' && inRange(t.at))
    const appts = d.appointments.filter((a) => inRange(a.scheduledAt))
    const bucketDays = days <= 30 ? 3 : 7
    const buckets = Math.ceil(days / bucketDays)
    const trend = Array.from({ length: buckets }, (_, i) => {
      const end = now - (buckets - 1 - i) * bucketDays * DAY
      const start = end - bucketDays * DAY
      const win = paid.filter((t) => new Date(t.at).getTime() > start && new Date(t.at).getTime() <= end)
      const of = (type: string) => win.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0)
      return { label: dayMonth(new Date(end).toISOString()), Consultations: of('Consultation'), Pharmacy: of('Pharmacy'), Diagnostics: of('Diagnostics'), Membership: of('Membership') }
    })
    const totalBy = (type: string) => paid.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0)
    const stream = [
      { name: 'Consultations', value: totalBy('Consultation') },
      { name: 'Pharmacy', value: totalBy('Pharmacy') },
      { name: 'Diagnostics', value: totalBy('Diagnostics') },
      { name: 'Membership', value: totalBy('Membership') },
    ]
    const completed = appts.filter((a) => a.status === 'completed')
    const doctorMap = new Map<string, { name: string; specialty: string; consults: number; gross: number }>()
    for (const a of completed) {
      const r = doctorMap.get(a.doctorId) ?? { name: a.doctorName, specialty: a.specialty, consults: 0, gross: 0 }
      r.consults += 1
      r.gross += a.fee
      doctorMap.set(a.doctorId, r)
    }
    const specialtyMap = new Map<string, number>()
    for (const a of completed) specialtyMap.set(a.specialty, (specialtyMap.get(a.specialty) ?? 0) + a.fee)
    const cancelled = appts.filter((a) => a.status === 'cancelled').length
    const noShow = appts.filter((a) => a.status === 'no_show').length
    const topTests = new Map<string, number>()
    for (const b of d.bookings) if (inRange(b.slotAt) && b.status !== 'cancelled') topTests.set(b.testName, (topTests.get(b.testName) ?? 0) + 1)
    const newPatients = d.patients.filter((p) => inRange(p.registeredAt)).length
    const newMembers = d.members.filter((m) => inRange(m.startedAt)).length
    return {
      totals: {
        revenue: stream.reduce((s, x) => s + x.value, 0), consults: completed.length,
        cancelRate: appts.length ? (cancelled / appts.length) * 100 : 0, noShowRate: appts.length ? (noShow / appts.length) * 100 : 0, newPatients, newMembers,
      },
      trend, stream,
      topDoctors: [...doctorMap.values()].sort((a, b) => b.gross - a.gross).slice(0, 10),
      bySpecialty: [...specialtyMap].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      topTests: [...topTests].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6),
    }
  })

/** GET /v1/reports/schedules */
export const listScheduledReports = (params: ListParams) => respond(() => query(db().scheduledReports, params, { search: ['name', 'recipients'] }))

/** The reports that can be scheduled (the server's catalogue in live mode). */
const REPORT_KINDS = [
  { value: 'collections', label: 'Collections by stream' },
  { value: 'consultations', label: 'Consultation volume' },
  { value: 'monthly', label: 'Monthly summary' },
  { value: 'specialties', label: 'Fees by specialty' },
  { value: 'tests', label: 'Most-booked tests' },
  { value: 'support', label: 'Support tickets' },
  { value: 'doctors', label: 'Doctor performance' },
  { value: 'transactions', label: 'Payments received' },
  { value: 'refunds', label: 'Refunds' },
  { value: 'payouts', label: 'Payouts and TDS' },
]

/** GET /v1/reports/catalog */
export const listReportKinds = () => respond(() => REPORT_KINDS)

/** POST /v1/reports/schedules */
export const scheduleReport = (input: Omit<ScheduledReport, 'id' | 'nextRun'>) =>
  respond(() => {
    const d = db()
    const step = input.frequency === 'Daily' ? 1 : input.frequency === 'Weekly' ? 7 : 30
    const row: ScheduledReport = { ...input, report: REPORT_KINDS.find((k) => k.value === input.kind)?.label, id: nextId('KDC-RP-', d.scheduledReports), nextRun: new Date(nowMs() + step * DAY).toISOString() }
    d.scheduledReports.unshift(row)
    commit('scheduledReports')
    audit('Scheduled report', row.name)
    return row
  })

/** PATCH /v1/reports/schedules/:id */
export const updateScheduledReport = (id: string, patch: ScheduledReportPatch) =>
  respond(() => {
    const row = db().scheduledReports.find((r) => r.id === id)
    if (!row) throw new Error('Schedule not found')
    Object.assign(row, patch, patch.kind ? { report: REPORT_KINDS.find((k) => k.value === patch.kind)?.label } : {})
    commit('scheduledReports')
    audit(patch.status === 'paused' ? 'Paused scheduled report' : patch.status === 'active' ? 'Resumed scheduled report' : 'Edited scheduled report', id)
    return row
  })

/** POST /v1/reports/schedules/:id/run */
export const runScheduledReport = (id: string) =>
  respond(() => {
    audit('Sent scheduled report now', id)
    return true
  })

/** DELETE /v1/reports/schedules/:id */
export const deleteScheduledReport = (id: string) =>
  respond(() => {
    const d = db()
    d.scheduledReports = d.scheduledReports.filter((r) => r.id !== id)
    commit('scheduledReports')
    audit('Removed scheduled report', id)
    return true
  })
