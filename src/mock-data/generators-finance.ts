import type { Appointment, CommissionRule, Doctor, LabBooking, Member, Payout, PharmacyOrder, Transaction } from '@/types'
import { DAY, DEMO_NOW } from '@/lib/clock'
import { PAY_METHODS } from './reference'
import { at, rng } from './random'

export function generateTransactions(appointments: Appointment[], orders: PharmacyOrder[], bookings: LabBooking[], members: Member[]): Transaction[] {
  const r = rng(1212)
  let n = 0
  const id = () => `KDC-TX-${String(700000 + n++)}`
  const gateway = () => `pay_${r.digits(4)}${String.fromCharCode(65 + r.int(0, 25), 65 + r.int(0, 25))}${r.digits(6)}`
  const refundAt = (iso: string) => new Date(new Date(iso).getTime() + 2 * DAY).toISOString()
  const failures = ['UPI collect request expired', 'Card declined by issuer', 'Bank server timeout']
  const rows: Transaction[] = []

  for (const a of appointments) {
    const refunded = a.status === 'cancelled'
    rows.push({ id: id(), type: 'Consultation', patientId: a.patientId, patientName: a.patientName, title: `${a.doctorName} — ${a.mode === 'clinic' ? 'In-person' : a.mode === 'video' ? 'Video' : 'Audio'}`, ref: a.id, amount: a.fee - a.memberDiscount + a.platformFee, method: a.paidVia, gatewayRef: gateway(), status: refunded ? 'refunded' : 'paid', at: a.scheduledAt, refundedAt: refunded ? refundAt(a.scheduledAt) : undefined, refundReason: refunded ? a.cancelReason : undefined })
    if (r.chance(0.035)) rows.push({ id: id(), type: 'Consultation', patientId: a.patientId, patientName: a.patientName, title: `${a.doctorName} — retry`, ref: a.id, amount: a.fee + a.platformFee, method: r.pick(PAY_METHODS), gatewayRef: gateway(), status: 'failed', at: a.scheduledAt, failureReason: r.pick(failures) })
  }
  for (const o of orders) {
    const refunded = o.status === 'cancelled' || o.status === 'returned'
    rows.push({ id: id(), type: 'Pharmacy', patientId: o.patientId, patientName: o.patientName, title: `Medicine order — ${o.itemCount} items`, ref: o.id, amount: o.total, method: r.pick(PAY_METHODS), gatewayRef: gateway(), status: refunded ? 'refunded' : o.status === 'placed' ? 'pending' : 'paid', at: o.placedAt, refundedAt: refunded ? refundAt(o.placedAt) : undefined, refundReason: refunded ? o.cancelReason ?? 'Order returned' : undefined })
  }
  for (const b of bookings) {
    const refunded = b.status === 'cancelled'
    rows.push({ id: id(), type: 'Diagnostics', patientId: b.patientId, patientName: b.patientName, title: `${b.testName} — ${b.labName}`, ref: b.id, amount: b.price, method: r.pick(PAY_METHODS), gatewayRef: gateway(), status: refunded ? 'refunded' : 'paid', at: b.slotAt, refundedAt: refunded ? refundAt(b.slotAt) : undefined, refundReason: refunded ? b.cancelReason : undefined })
  }
  for (const m of members) {
    rows.push({ id: id(), type: 'Membership', patientId: m.patientId, patientName: m.name, title: `KDC+ Plus — ${m.planName}`, ref: m.id, amount: m.pricePaid, method: r.pick(PAY_METHODS), gatewayRef: gateway(), status: 'paid', at: m.startedAt })
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at))
}

/** Twelve weekly cycles ending with the upcoming run on 8 Oct 2026, built from real completed appointments. */
export function generatePayouts(doctors: Doctor[], appointments: Appointment[]): Payout[] {
  const r = rng(1313)
  const CYCLE_8_OCT = at(-3, 0, 0)
  const cycles = Array.from({ length: 12 }, (_, i) => new Date(new Date(CYCLE_8_OCT).getTime() - i * 7 * DAY).toISOString())
  const byId = new Map(doctors.map((d) => [d.id, d]))
  const rows: Payout[] = []
  let n = 0
  cycles.forEach((cycle, ci) => {
    const end = new Date(cycle).getTime()
    const start = end - 7 * DAY
    const grouped = new Map<string, Appointment[]>()
    for (const a of appointments) {
      const t = new Date(a.scheduledAt).getTime()
      if (a.status === 'completed' && t >= start && t < end && t <= DEMO_NOW) grouped.set(a.doctorId, [...(grouped.get(a.doctorId) ?? []), a])
    }
    for (const [doctorId, list] of grouped) {
      const d = byId.get(doctorId)
      if (!d) continue
      const gross = list.reduce((s, a) => s + a.fee, 0)
      const commission = Math.round((gross * d.commissionPct) / 100)
      const tds = Math.round((gross - commission) * 0.1)
      const status: Payout['status'] = ci === 0 ? 'scheduled' : ci === 1 ? r.weighted([['paid', 90], ['processing', 10]] as const) : r.weighted([['paid', 94], ['failed', 4], ['on_hold', 2]] as const)
      rows.push(makePayout(d, cycle, n++, list.length, gross, commission, tds, status, r))
    }
  })
  const arjun = doctors[0]
  const pin = (cycle: string, consults: number, gross: number, commission: number, tds: number, status: Payout['status']) => {
    const i = rows.findIndex((p) => p.doctorId === arjun.id && p.cycle === cycle)
    const row = makePayout(arjun, cycle, i >= 0 ? Number(rows[i].id.slice(7)) - 30000 : n++, consults, gross, commission, tds, status, r)
    if (i >= 0) rows[i] = row
    else rows.push(row)
  }
  // The doctor app's Earnings screen: ₹96,400 paid on 1 Oct, ₹41,200 next up.
  pin(cycles[1], 152, 121717, 14606, 10711, 'paid')
  pin(cycles[0], 65, 52020, 6242, 4578, 'scheduled')
  return rows.sort((a, b) => b.cycle.localeCompare(a.cycle) || b.net - a.net)
}

function makePayout(d: Doctor, cycle: string, n: number, consults: number, gross: number, commission: number, tds: number, status: Payout['status'], r: ReturnType<typeof rng>): Payout {
  return {
    id: `KDC-PO-${30000 + n}`, doctorId: d.id, doctorName: d.name, specialty: d.specialty, cycle, consults, gross, commission, tds, net: gross - commission - tds, status,
    bank: `${d.bank.name} ${d.bank.account.slice(-9)}`, ifsc: d.bank.ifsc, utr: status === 'paid' ? `HDFCN2026${r.digits(9)}` : undefined, paidAt: status === 'paid' ? cycle : undefined,
    note: status === 'failed' ? 'Beneficiary account validation failed' : status === 'on_hold' ? 'Held pending document renewal' : undefined,
  }
}

export const COMMISSION_RULES: CommissionRule[] = [
  { id: 'KDC-CR-01', name: 'Consultation default', stream: 'consultation', scope: 'All doctors', percent: 12, effectiveFrom: at(380), status: 'active', isDefault: true },
  { id: 'KDC-CR-02', name: 'Pharmacy default', stream: 'pharmacy', scope: 'All pharmacy partners', percent: 8, effectiveFrom: at(380), status: 'active', isDefault: true },
  { id: 'KDC-CR-03', name: 'Diagnostics default', stream: 'diagnostics', scope: 'All lab partners', percent: 15, effectiveFrom: at(380), status: 'active', isDefault: true },
  { id: 'KDC-CR-04', name: 'Neurology launch rate', stream: 'consultation', scope: 'Specialty: Neurologist', percent: 10, effectiveFrom: at(140), status: 'active' },
  { id: 'KDC-CR-05', name: 'Psychiatry incentive', stream: 'consultation', scope: 'Specialty: Psychiatrist', percent: 8, effectiveFrom: at(90), status: 'active' },
  { id: 'KDC-CR-06', name: 'Paediatrics festive rate', stream: 'consultation', scope: 'Specialty: Paediatrician', percent: 10, effectiveFrom: at(-26), status: 'scheduled' },
  { id: 'KDC-CR-07', name: 'KDC+ Pharmacy (own stores)', stream: 'pharmacy', scope: 'Partner: KDC+ Pharmacy', percent: 0, effectiveFrom: at(380), status: 'active' },
  { id: 'KDC-CR-08', name: 'High-volume pharmacy tier', stream: 'pharmacy', scope: 'Partners over ₹5 L per month', percent: 6, effectiveFrom: at(60), status: 'active' },
  { id: 'KDC-CR-09', name: 'Dr. Lal PathLabs contract', stream: 'diagnostics', scope: 'Partner: Dr. Lal PathLabs', percent: 18, effectiveFrom: at(200), status: 'active' },
  { id: 'KDC-CR-10', name: 'Thyrocare contract', stream: 'diagnostics', scope: 'Partner: Thyrocare', percent: 12, effectiveFrom: at(200), status: 'active' },
  { id: 'KDC-CR-11', name: 'Full body package promo', stream: 'diagnostics', scope: 'Category: Full Body Checkup', percent: 20, effectiveFrom: at(30), status: 'paused' },
]

