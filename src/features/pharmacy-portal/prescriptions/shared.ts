import type { Tone } from '@/components/data/primitives'
import type { RxCallOutcome, RxShareStatus } from '@/services/portal/prescriptions'

export const RX_STATUS: Record<RxShareStatus, { label: string; tone: Tone }> = {
  new: { label: 'New', tone: 'info' },
  viewed: { label: 'To dispense', tone: 'pending' },
  dispensed: { label: 'Dispensed', tone: 'success' },
  withdrawn: { label: 'Withdrawn by doctor', tone: 'danger' },
}

export const CALL_OUTCOME: Record<RxCallOutcome, { label: string; tone: Tone }> = {
  will_collect: { label: 'Will collect', tone: 'success' },
  not_collecting: { label: 'Not collecting', tone: 'neutral' },
  no_answer: { label: 'No answer', tone: 'pending' },
  call_back: { label: 'Call back', tone: 'pending' },
}

const GENDER: Record<string, string> = { male: 'M', female: 'F', other: 'Other' }

/** "34 y · F" */
export const ageGender = (p: { age: number | null; gender: string | null }) =>
  [p.age !== null ? `${p.age} y` : null, p.gender ? (GENDER[p.gender] ?? p.gender) : null].filter(Boolean).join(' · ')

/** Past its valid-until date (IST calendar day). */
export function isExpired(validUntil: string | null) {
  if (!validUntil) return false
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  return validUntil < today
}

/** "Cetzine 10 mg", but "Dolo 650" (not "Dolo 650 650 mg"): the strength only when the name doesn't already carry it. */
export function withStrength(name: string, strength: string | null | undefined): string {
  const s = strength?.trim()
  if (!s) return name
  const n = name.toLowerCase()
  const lead = /^[\d.]+/.exec(s)?.[0]
  if (n.includes(s.toLowerCase()) || (lead && new RegExp(`(^|[^\\d.])${lead.replace('.', '\\.')}([^\\d]|$)`).test(n))) return name
  return `${name} ${s}`
}

/** Adds the unit unless the recorded value already carries one ("58 kg", "99%"). */
const withUnit = (v: string | undefined, unit: string) => (v ? (/[a-z%]/i.test(v) ? v : `${v}${unit}`) : null)

/** "BP 121/78 mmHg · Pulse 76 /min · SpO₂ 99% · 58 kg" */
export const vitalsLine = (v: { bp?: string; pulse?: string; spo2?: string; weight?: string }) =>
  [v.bp && `BP ${withUnit(v.bp, ' mmHg')}`, v.pulse && `Pulse ${withUnit(v.pulse, ' /min')}`, v.spo2 && `SpO₂ ${withUnit(v.spo2, '%')}`, v.weight && withUnit(v.weight, ' kg')].filter(Boolean).join(' · ')
