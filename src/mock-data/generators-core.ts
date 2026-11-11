import type { Appointment, Consultation, Doctor, DoctorApplication, ApplicationDocument, ApplicationQualification, Member, Patient, Plan } from '@/types'
import { AARAV_SAVED, BLUEPRINT_APPOINTMENTS, BLUEPRINT_DOCTORS, BLUEPRINT_PATIENTS, BLUEPRINT_PLANS } from './blueprint'
import { BANKS, BLOOD, ALLERGIES, CITIES, CONDITIONS, FIRST_FEMALE, FIRST_MALE, HOSPITALS, LANGUAGES, LAST_NAMES, PAY_METHODS, REVIEWERS, SPECIALTIES, VISIT_REASONS } from './reference'
import { at, mobile, rng, type Rng } from './random'

const cityPairs = CITIES.map((c) => [c, c.weight] as const)

function uniqueNamer(r: Rng) {
  const seen = new Set<string>()
  return (gender: 'Male' | 'Female') => {
    for (;;) {
      const name = `${r.pick(gender === 'Male' ? FIRST_MALE : FIRST_FEMALE)} ${r.pick(LAST_NAMES)}`
      if (!seen.has(name)) {
        seen.add(name)
        return name
      }
    }
  }
}

const slug = (name: string) => name.replace(/^Dr\.\s*/, '').toLowerCase().replace(/[^a-z]+/g, '.')

export function generatePatients(total = 640): Patient[] {
  const r = rng(101)
  const name = uniqueNamer(r)
  const seeded: Patient[] = BLUEPRINT_PATIENTS.map((p) => ({
    id: p.id, name: p.name, age: p.age, gender: p.gender, blood: p.blood, mobile: p.mobile, email: p.email, city: p.city,
    conditions: [...p.conditions], allergies: [...p.allergies], family: 'family' in p ? [...p.family] : [],
    registeredAt: at(p.since, 10, 15), lastActiveAt: at(p.last, 9, 40), consults: p.consults, status: 'active', isMember: p.id === 'KDC-PT-4821905',
  }))
  const rest: Patient[] = Array.from({ length: total - seeded.length }, (_, i) => {
    const gender = r.chance(0.5) ? 'Male' : 'Female'
    const n = name(gender)
    const age = r.int(18, 76)
    const since = r.int(12, 1400)
    return {
      id: `KDC-PT-${1000000 + i * 13751 + r.int(0, 9999)}`,
      name: n, age, gender, blood: r.pick(BLOOD), mobile: mobile(r), email: `${slug(n)}${r.int(1, 99)}@example.in`,
      city: r.weighted(cityPairs).city,
      conditions: r.chance(0.55) ? r.sample(CONDITIONS, r.int(1, 2)) : [],
      allergies: r.chance(0.18) ? r.sample(ALLERGIES, r.int(1, 2)) : [],
      family: [], registeredAt: at(since, r.int(8, 21), r.int(0, 59)),
      lastActiveAt: at(Math.min(since, r.int(0, 120)), r.int(8, 22), r.int(0, 59)),
      consults: r.int(0, 24),
      status: r.weighted([['active', 88], ['inactive', 9], ['suspended', 3]] as const),
      isMember: false,
    }
  })
  return [...seeded, ...rest]
}

export function generateDoctors(total = 184): Doctor[] {
  const r = rng(202)
  const name = uniqueNamer(r)
  const rest: Doctor[] = Array.from({ length: total - BLUEPRINT_DOCTORS.length }, (_, i) => {
    const gender = r.chance(0.46) ? 'Female' : 'Male'
    const n = name(gender)
    const place = r.weighted(cityPairs)
    const sp = r.pick(SPECIALTIES)
    const exp = r.int(3, 28)
    const video = sp.fee + r.int(-2, 6) * 50
    const [bankName, ifsc] = r.pick(BANKS)
    return {
      id: `KDC-DR-${10490 + i}`,
      name: `Dr. ${n}`, qualification: sp.qual, specialty: sp.name, experience: exp, rating: Math.round((3.9 + r.next()) * 10) / 10,
      reviews: r.int(40, 1800), languages: ['English', ...r.sample(LANGUAGES.slice(1), r.int(1, 2))], hospital: r.pick(HOSPITALS),
      city: place.city, locality: r.pick(place.localities), gender, regNo: `${place.prefix}/${r.int(11000, 89999)}`, council: place.council,
      mobile: mobile(r), email: `${slug(n)}@kdcplus.in`, fees: { video, audio: video - 150, clinic: video + 200 }, consults: r.int(180, 14000),
      commissionPct: r.chance(0.82) ? 12 : r.pick([8, 10, 15]), availableToday: r.chance(0.55),
      status: r.weighted([['active', 84], ['on_leave', 8], ['suspended', 3], ['inactive', 5]] as const),
      joinedAt: at(r.int(20, 1200), 11, 0), verifiedAt: at(r.int(15, 20), 16, 30),
      bank: { name: bankName, holder: n, account: `•••• •••• ${r.digits(4)}`, ifsc },
      about: `${sp.name} with ${exp} years of clinical experience, consulting in ${place.city}.`,
    }
  })
  return [...BLUEPRINT_DOCTORS, ...rest]
}

export function generateMembers(patients: Patient[], plans: Plan[] = BLUEPRINT_PLANS, total = 420): Member[] {
  const r = rng(303)
  const aarav = patients[0]
  const annual = plans[0]
  const out: Member[] = [{
    id: 'KDC-MB-40001', patientId: aarav.id, name: aarav.name, mobile: aarav.mobile, city: aarav.city, planId: 'annual', planName: annual.name,
    pricePaid: annual.price, discount: annual.discount, startedAt: at(266, 10, 0), renewsAt: at(-99, 10, 0), status: 'active', autoRenew: true, saved: AARAV_SAVED,
  }]
  const pool = r.sample(patients.slice(1).filter((p) => p.status !== 'suspended'), total - 1)
  pool.forEach((p, i) => {
    const plan = r.weighted([[plans[0], 54], [plans[1], 28], [plans[2], 18]] as const)
    const ageDays = r.int(2, Math.round(plan.months * 30 * 1.15))
    const renewIn = plan.months * 30 - ageDays
    const cancelled = r.chance(0.05)
    const status = cancelled ? 'cancelled' : renewIn < 0 ? 'expired' : renewIn <= 21 ? 'expiring' : 'active'
    out.push({
      id: `KDC-MB-${40002 + i}`, patientId: p.id, name: p.name, mobile: p.mobile, city: p.city, planId: plan.id, planName: plan.name,
      pricePaid: plan.price, discount: plan.discount, startedAt: at(ageDays, r.int(8, 22), r.int(0, 59)), renewsAt: at(-renewIn, 10, 0), status,
      autoRenew: !cancelled && r.chance(0.62),
      saved: { consultations: r.int(0, 28) * 25, pharmacy: r.int(0, 24) * 25, diagnostics: r.int(0, 20) * 25 },
      cancelReason: cancelled ? r.pick(['Not using benefits', 'Switched provider', 'Price']) : undefined,
    })
  })
  return out
}

export function generateAppointments(doctors: Doctor[], patients: Patient[], members: Member[], total = 3200): Appointment[] {
  const r = rng(404)
  const memberRate = new Map(members.filter((m) => m.status === 'active' || m.status === 'expiring').map((m) => [m.patientId, m.discount]))
  const bookable = doctors.filter((d) => d.status === 'active' || d.status === 'on_leave')
  const weighted = bookable.map((d, i) => [d, i < 8 ? 26 : 6] as const)
  const arjun = doctors[0]
  const seeded: Appointment[] = BLUEPRINT_APPOINTMENTS.map((a) => {
    const p = patients[a.p]
    return {
      id: a.id, patientId: p.id, patientName: p.name, doctorId: arjun.id, doctorName: arjun.name, specialty: arjun.specialty, mode: a.mode,
      scheduledAt: at(a.day, a.h, a.m), durationMin: a.dur, status: a.status, reason: a.reason, fee: a.fee, platformFee: 49, memberDiscount: 0,
      isFollowUp: a.fu, paidVia: 'UPI · okhdfcbank', location: a.mode === 'clinic' ? 'Consulting Room 4, Block B' : undefined,
      cancelReason: a.status === 'cancelled' ? a.reason : undefined,
    }
  })
  const rows = Array.from({ length: total - seeded.length }, (_, i): Appointment => {
    // Bookings skew recent, like a product that is growing.
    const day = r.chance(0.08) ? -r.int(1, 14) : Math.floor(Math.pow(r.next(), 1.35) * 128)
    const hour = r.int(9, 20)
    const minute = r.pick([0, 15, 30, 45])
    const doctor = r.weighted(weighted)
    const patient = r.pick(patients)
    const mode = r.weighted([['video', 62], ['audio', 18], ['clinic', 20]] as const)
    let status: Appointment['status']
    if (day < 0) status = r.chance(0.92) ? 'upcoming' : 'cancelled'
    else if (day === 0) status = hour < 11 ? 'completed' : hour === 11 ? r.pick(['in_progress', 'waiting'] as const) : 'upcoming'
    else status = r.weighted([['completed', 82], ['cancelled', 12], ['no_show', 6]] as const)
    const fee = doctor.fees[mode]
    const rate = memberRate.get(patient.id) ?? 0
    return {
      id: `KDC-AP-${84000 + i}`, patientId: patient.id, patientName: patient.name, doctorId: doctor.id, doctorName: doctor.name, specialty: doctor.specialty,
      mode, scheduledAt: at(day, hour, minute), durationMin: mode === 'video' ? 15 : mode === 'audio' ? 12 : 20, status, reason: r.pick(VISIT_REASONS),
      fee, platformFee: 49, memberDiscount: Math.round((fee * rate) / 100), isFollowUp: r.chance(0.34), paidVia: r.pick(PAY_METHODS),
      location: mode === 'clinic' ? `${doctor.hospital}, ${doctor.locality}` : undefined,
      cancelReason: status === 'cancelled' ? r.pick(['Cancelled by patient', 'Doctor unavailable', 'Payment reversed', 'Rescheduled elsewhere']) : undefined,
    }
  })
  return [...seeded, ...rows].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
}

/** Video and audio sessions: everything live today plus the last ten days of history. */
export function generateConsultations(appointments: Appointment[]): Consultation[] {
  const r = rng(505)
  const dayZero = at(0, 0, 0)
  const recent = appointments.filter((a) => a.mode !== 'clinic' && a.scheduledAt >= at(10, 0, 0) && a.scheduledAt <= at(0, 12, 0) && ['completed', 'in_progress', 'waiting', 'no_show'].includes(a.status))
  const rows = recent.map((a, i): Consultation => {
    const isToday = a.scheduledAt >= dayZero
    const state: Consultation['state'] =
      a.status === 'waiting' ? 'waiting' : a.status === 'in_progress' ? 'live' : a.status === 'no_show' || r.chance(0.05) ? 'dropped' : 'ended'
    const quality = r.weighted([['good', 76], ['fair', 18], ['poor', 6]] as const)
    const ended = state === 'ended'
    return {
      id: `KDC-CN-${600000 + i}`, appointmentId: a.id, patientName: a.patientName, doctorName: a.doctorName, specialty: a.specialty, mode: a.mode as 'video' | 'audio',
      startedAt: a.scheduledAt, elapsedMin: state === 'waiting' ? 0 : state === 'live' ? r.int(2, 13) : r.int(6, 19), waitMin: r.int(0, isToday ? 14 : 9), state, quality,
      packetLossPct: quality === 'good' ? r.int(0, 2) : quality === 'fair' ? r.int(3, 6) : r.int(7, 14),
      latencyMs: quality === 'good' ? r.int(40, 120) : quality === 'fair' ? r.int(130, 240) : r.int(260, 520),
      reconnects: quality === 'poor' ? r.int(1, 4) : 0, prescriptionSent: ended && r.chance(0.9), rxId: ended ? `KDC-RX-2026-${r.int(61000, 91999)}` : undefined,
      flagged: quality === 'poor' && r.chance(0.5), flagReason: undefined,
    }
  })
  return rows.map((c) => (c.flagged ? { ...c, flagReason: 'Repeated reconnects during session' } : c))
}

const DOC_LABELS = (top: string) => [
  ['Medical registration', 'registration.pdf', true], [`Qualification — ${top}`, `${top.toLowerCase()}_certificate.pdf`, true],
  ['Profile photograph', 'profile.jpg', true], ['Government photo ID', 'government_id.pdf', true], ['Experience certificate', 'experience.pdf', false],
] as const

export function generateApplications(total = 72): DoctorApplication[] {
  const r = rng(606)
  const name = uniqueNamer(r)
  const plan: DoctorApplication['status'][] = [
    ...Array<DoctorApplication['status']>(24).fill('submitted'), ...Array<DoctorApplication['status']>(16).fill('in_review'),
    ...Array<DoctorApplication['status']>(8).fill('docs_requested'), ...Array<DoctorApplication['status']>(9).fill('ready'),
    ...Array<DoctorApplication['status']>(9).fill('approved'), ...Array<DoctorApplication['status']>(6).fill('rejected'),
  ]
  return Array.from({ length: total }, (_, i): DoctorApplication => {
    const status = plan[i % plan.length]
    const gender = r.chance(0.5) ? 'Female' : 'Male'
    const n = name(gender)
    const place = r.weighted(cityPairs)
    const sp = r.pick(SPECIALTIES)
    const degrees = sp.qual.split(', ').reverse().map((q) => q.replace(/\s*\(.*\)/, ''))
    const top = degrees[0]
    const done = status === 'ready' || status === 'approved'
    const age = status === 'submitted' ? r.int(0, 4) : r.int(2, 12)
    const docState = (req: boolean): ApplicationDocument['state'] => {
      if (done || status === 'rejected') return 'verified'
      if (status === 'submitted') return req && r.chance(0.06) ? 'missing' : 'pending'
      if (status === 'in_review') return r.chance(0.5) ? 'verified' : 'pending'
      return r.chance(0.35) ? 'rejected' : 'verified'
    }
    const documents: ApplicationDocument[] = DOC_LABELS(top).map(([label, file, required], j) => {
      const state = docState(required)
      return {
        id: `doc${j + 1}`, label, file: state === 'missing' ? '' : file, size: state === 'missing' ? '' : `${(r.int(4, 24) / 10).toFixed(1)} MB`, state, required,
        note: state === 'rejected' ? r.pick(['Document is blurred', 'Expired — upload current copy', 'Name does not match registration']) : undefined,
      }
    })
    const qualifications: ApplicationQualification[] = degrees.map((d, j) => ({
      id: `q${j + 1}`, degree: d, org: r.pick(['Osmania Medical College, Hyderabad', 'Gandhi Medical College, Secunderabad', 'Grant Medical College, Mumbai', 'Bangalore Medical College', 'Madras Medical College', 'Maulana Azad Medical College, Delhi', 'Government Medical College, Kozhikode']),
      years: `${2018 - j * 4 - r.int(0, 8)} – ${2021 - j * 4 - r.int(0, 3)}`,
      state: done || status === 'rejected' ? 'verified' : status === 'in_review' && r.chance(0.5) ? 'verified' : 'pending',
    }))
    const video = sp.fee + r.int(-2, 5) * 50
    return {
      id: `KDC-VR-${5100 + i}`, name: `Dr. ${n}`, gender, specialty: sp.name, qualification: sp.qual, experience: r.int(2, 24), mobile: mobile(r), email: `${slug(n)}@example.in`,
      city: place.city, locality: r.pick(place.localities), hospital: r.pick(HOSPITALS), regNo: `${place.prefix}/${r.int(11000, 89999)}`, council: place.council,
      languages: ['English', ...r.sample(LANGUAGES.slice(1), 2)], fees: { video, audio: video - 150, clinic: video + 200 },
      submittedAt: at(age, r.int(9, 20), r.int(0, 59)), slaDueAt: at(age - 2, 18, 0), status,
      reviewer: status === 'submitted' && r.chance(0.7) ? undefined : r.pick(REVIEWERS), documents, qualifications,
      councilCheck: done || status === 'rejected' ? 'matched' : status === 'in_review' && r.chance(0.4) ? 'matched' : 'not_run',
      decision: status === 'approved' ? { outcome: 'approved', reason: 'All credentials verified', by: r.pick(REVIEWERS), at: at(r.int(1, 8), 15, 20) }
        : status === 'rejected' ? { outcome: 'rejected', reason: r.pick(['Registration could not be verified with the council', 'Qualification certificate invalid', 'Incomplete documentation after reminders']), by: r.pick(REVIEWERS), at: at(r.int(1, 8), 12, 40) } : undefined,
    }
  })
}
