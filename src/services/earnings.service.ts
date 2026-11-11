import type { DoctorEarning, EarningLine, ListParams } from '@/types'
import { DAY, nowMs } from '@/lib/clock'
import { byId, db, query, respond } from './core'

function earnings(days: number): DoctorEarning[] {
  const d = db()
  const since = nowMs() - days * DAY
  const tdsRate = d.settings.tdsRate / 100
  const threshold = d.settings.tdsThreshold
  const rows = new Map<string, DoctorEarning>()
  for (const doc of d.doctors) rows.set(doc.id, { id: doc.id, doctorId: doc.id, doctorName: doc.name, specialty: doc.specialty, commissionPct: doc.commissionPct, consults: 0, gross: 0, commission: 0, tds: 0, net: 0, paid: 0, outstanding: 0 })
  for (const a of d.appointments) {
    if (a.status !== 'completed' || new Date(a.scheduledAt).getTime() < since) continue
    const r = rows.get(a.doctorId)
    if (!r) continue
    r.consults += 1
    r.gross += a.fee
    r.commission += Math.round((a.fee * r.commissionPct) / 100)
  }
  // Section 194J applies once fees to a doctor cross the threshold in the period shown.
  for (const r of rows.values()) {
    const taxable = r.gross - r.commission
    r.tds = taxable > threshold ? Math.round(taxable * tdsRate) : 0
    r.net = taxable - r.tds
  }
  for (const p of d.payouts) {
    if (p.status === 'paid' && new Date(p.cycle).getTime() >= since) {
      const r = rows.get(p.doctorId)
      if (r) r.paid += p.net
    }
  }
  for (const r of rows.values()) r.outstanding = Math.max(0, r.net - r.paid)
  return [...rows.values()].filter((r) => r.consults > 0)
}

/** GET /v1/earnings/doctors?days= */
export const listDoctorEarnings = (params: ListParams) =>
  respond(() => query(earnings(Number(params.filters?.days ?? 30)), { ...params, filters: { ...params.filters, days: undefined } }, { search: ['doctorName', 'specialty', 'doctorId'] }))

/** GET /v1/earnings/stats?days= */
export const getEarningsStats = (days = 30) =>
  respond(() => {
    const rows = earnings(days)
    const sum = (k: 'gross' | 'commission' | 'tds' | 'net' | 'outstanding') => rows.reduce((s, r) => s + r[k], 0)
    return { doctors: rows.length, gross: sum('gross'), commission: sum('commission'), tds: sum('tds'), net: sum('net'), outstanding: sum('outstanding') }
  })

/** GET /v1/earnings/doctors/:id/lines */
export const getEarningLines = (doctorId: string, days = 30) =>
  respond(() => {
    const d = db()
    const doctor = byId(d.doctors, doctorId)
    const since = nowMs() - days * DAY
    return d.appointments
      .filter((a) => a.doctorId === doctorId && a.status === 'completed' && new Date(a.scheduledAt).getTime() >= since)
      .map((a): EarningLine => {
        const commission = Math.round((a.fee * doctor.commissionPct) / 100)
        return { id: a.id, at: a.scheduledAt, patientName: a.patientName, mode: a.mode, fee: a.fee, commission, earning: a.fee - commission }
      })
  })
