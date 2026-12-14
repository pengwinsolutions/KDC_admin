import type {
  Appointment,
  ConsultMode,
  Doctor,
  DoctorBulkAction,
  DoctorDetail,
  DoctorFinance,
  DoctorPerformance,
  DoctorPerformanceWindow,
  DoctorReviews,
  DoctorRow,
  DoctorScheduleSummary,
  DoctorScheduleInput,
  DoctorTimeOffInput,
  DoctorStats,
  DoctorStatus,
  DoctorVerificationRecord,
  DoctorVerificationStatus,
  ListParams,
  Paged,
  PatientBulkResult,
  PatientNote,
  PatientTimelineEntry,
} from '@/types'
import { DAY, nowIso, nowMs } from '@/lib/clock'
import { downloadCsv } from '@/lib/csv'
import { actorName, ApiError, audit, byId, commit, db, query, respond } from './core'

/* Demo data for Admin → Doctors. The figures the server computes per doctor (duty, next slot,
   rates, earnings) are generated from each doctor's id so they stay the same between visits. */

const DEFAULT_COMMISSION = 12
const MODES: ConsultMode[] = ['video', 'audio', 'clinic']

/** 9876543210 → 98•••••210. */
const maskMobile = (m: string) => {
  const d = m.replace(/\D/g, '').slice(-10)
  return d.length > 5 ? `${d.slice(0, 2)}${'•'.repeat(d.length - 5)}${d.slice(-3)}` : m ? '•••' : ''
}
const maskEmail = (e: string) => {
  const at = e.lastIndexOf('@')
  return !e ? '' : at < 1 ? '•••' : `${e.charAt(0)}•••${e.slice(at)}`
}
/** A stable number from an id. */
const seedOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const pick = <T,>(s: number, xs: T[]) => xs[s % xs.length]
const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100
const iso = (ms: number) => new Date(ms).toISOString()
const day = (s: string) => s.slice(0, 10)

/** A verified doctor from the demo seed, with what the server would compute. */
function fromDoctor(d: Doctor): DoctorRow {
  const s = seedOf(d.id)
  const modes = { video: d.fees.video > 0, audio: d.fees.audio > 0, clinic: d.fees.clinic > 0 }
  const fees = Object.fromEntries(MODES.map((m) => [m, modes[m] ? d.fees[m] : null])) as Record<ConsultMode, number | null>
  const override = d.commissionPct !== DEFAULT_COMMISSION ? d.commissionPct : null
  const practising = d.status === 'active'
  const duty = d.status === 'on_leave' ? 'on_leave' : practising && d.availableToday ? 'on_duty' : 'offline'
  const consults30d = practising ? 8 + (s % 30) : d.status === 'on_leave' ? s % 4 : 0
  const noShow90 = round1(2 + (s % 90) / 10)
  const gross = consults30d * (fees.video ?? fees.clinic ?? 500)
  const net = round2(gross * (1 - (override ?? DEFAULT_COMMISSION) / 100))
  const nextSlot = practising ? nowMs() + ((s % 26) + 1) * 30 * 60_000 : null
  return {
    id: d.id,
    code: d.id,
    name: d.name,
    specialty: d.specialty,
    qualification: d.qualification,
    experience: d.experience,
    city: d.city,
    locality: d.locality,
    hospital: d.hospital,
    regNo: d.regNo,
    council: d.council,
    mobile: d.mobile,
    email: d.email,
    contactMasked: false,
    fees,
    modes,
    commission: override !== null ? { override, effective: override, source: 'override' } : { override: null, effective: DEFAULT_COMMISSION, source: 'default' },
    isApollo: Boolean(d.isApollo),
    rating: d.rating,
    reviews: d.reviews,
    consults: d.consults,
    consults30d,
    cancellationRate90d: round1(6 + (s % 140) / 10),
    noShowRate90d: noShow90,
    noShowRate30d: round1(noShow90 + ((s >> 3) % 60) / 10 - 2),
    status: d.status,
    statusReason: d.statusReason,
    verificationStatus: 'approved',
    duty,
    onDuty: duty === 'on_duty',
    nextSlotAt: nextSlot ? iso(nextSlot) : null,
    earnings30d: { gross, net },
    pendingPayout: round2(net * (0.25 + (s % 50) / 100)),
    verifiedAt: d.verifiedAt || null,
    lastActiveAt: iso(nowMs() - (s % 72) * 3_600_000),
    joinedAt: d.joinedAt,
  }
}

const APP_STATUS: Record<string, DoctorVerificationStatus> = { submitted: 'submitted', in_review: 'in_review', docs_requested: 'docs_requested', ready: 'ready', approved: 'approved', rejected: 'rejected' }

/** Applications still in the queue appear as applicants. */
function applicants(): DoctorRow[] {
  return db()
    .applications.filter((a) => !a.linkedDoctorId && a.status !== 'approved')
    .map((a) => ({
      id: a.id,
      code: a.id,
      name: a.name,
      specialty: a.specialty,
      qualification: a.qualification,
      experience: a.experience,
      city: a.city,
      locality: a.locality,
      hospital: a.hospital,
      regNo: a.regNo,
      council: a.council,
      mobile: a.mobile,
      email: a.email,
      contactMasked: false,
      fees: { video: a.fees.video || null, audio: a.fees.audio || null, clinic: a.fees.clinic || null },
      modes: { video: a.fees.video > 0, audio: a.fees.audio > 0, clinic: a.fees.clinic > 0 },
      commission: { override: null, effective: DEFAULT_COMMISSION, source: 'default' },
      rating: 0,
      reviews: 0,
      consults: 0,
      consults30d: 0,
      cancellationRate90d: null,
      noShowRate90d: null,
      noShowRate30d: null,
      status: 'applicant',
      verificationStatus: APP_STATUS[a.status] ?? 'submitted',
      duty: 'offline',
      onDuty: false,
      nextSlotAt: null,
      earnings30d: { gross: 0, net: 0 },
      pendingPayout: 0,
      verifiedAt: null,
      lastActiveAt: a.submittedAt,
      joinedAt: a.submittedAt,
    }))
}

const allRows = () => [...db().doctors.map(fromDoctor), ...applicants()]
const AWAITING = ['submitted', 'in_review', 'docs_requested']
const minFee = (r: DoctorRow) => Math.min(...MODES.map((m) => r.fees[m] ?? Infinity))

function filtered(params: ListParams) {
  const sort = params.sort
  const keyed = sort ? { ...params, sort: { ...sort, key: SORT_KEY[sort.key] ?? sort.key } } : params
  const rows = allRows().map((r) => ({ ...r, minFee: minFee(r), earnings: r.earnings30d?.gross ?? 0, noShow: r.noShowRate90d ?? 0, experienceN: r.experience ?? 0 }))
  return query(rows, keyed, {
    search: ['name', 'code', 'regNo', 'mobile', 'email', 'hospital'],
    filter: {
      verificationStatus: (r, v) => (v === 'awaiting' ? AWAITING.includes(r.verificationStatus) : r.verificationStatus === v),
      mode: (r, v) => r.modes[v as ConsultMode],
      ratingMin: (r, v) => r.rating >= Number(v),
      ratingMax: (r, v) => r.rating <= Number(v),
      feeMin: (r, v) => r.minFee >= Number(v),
      feeMax: (r, v) => r.minFee <= Number(v),
      joinedFrom: (r, v) => day(r.joinedAt) >= v,
      joinedTo: (r, v) => day(r.joinedAt) <= v,
      attention: (r) => (r.reviews > 0 && r.rating < 3.5) || ((r.noShowRate30d ?? 0) >= 10 && (r.noShowRate30d ?? 0) > (r.noShowRate90d ?? 0)),
      view: () => true,
    },
  })
}
const SORT_KEY: Record<string, string> = { fee: 'minFee', earnings: 'earnings', noShowRate: 'noShow', experience: 'experienceN', consults: 'consults30d', joined: 'joinedAt', lastActive: 'lastActiveAt' }
const strip = <T extends DoctorRow>(r: T): DoctorRow => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropping the sort helpers
  const { minFee: _a, earnings: _b, noShow: _c, experienceN: _d, ...rest } = r as T & { minFee?: number; earnings?: number; noShow?: number; experienceN?: number }
  return rest
}

/** GET /admin/doctors (contacts masked). */
export const listDoctors = (params: ListParams) =>
  respond<Paged<DoctorRow>>(() => {
    const page = filtered(params)
    return { ...page, rows: page.rows.map((r) => ({ ...strip(r), mobile: maskMobile(r.mobile), email: maskEmail(r.email), contactMasked: true })) }
  })

/** GET /admin/doctors/stats */
export const getDoctorStats = () =>
  respond<DoctorStats>(() => {
    const rows = allRows()
    const now = new Date(nowMs())
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString()
    const rated = rows.filter((r) => r.reviews > 0)
    const reviews = rated.reduce((s, r) => s + r.reviews, 0)
    const today = db().appointments.filter((a) => day(a.scheduledAt) === day(nowIso()))
    return {
      total: rows.length,
      active: rows.filter((r) => r.status === 'active').length,
      onDutyNow: rows.filter((r) => r.duty === 'on_duty').length,
      onLeave: rows.filter((r) => r.duty === 'on_leave').length,
      suspended: rows.filter((r) => r.status === 'suspended').length,
      awaitingVerification: rows.filter((r) => AWAITING.includes(r.verificationStatus)).length,
      readyForDecision: rows.filter((r) => r.verificationStatus === 'ready').length,
      newThisMonth: rows.filter((r) => r.joinedAt >= monthStart).length,
      newLastMonth: rows.filter((r) => r.joinedAt >= lastMonthStart && r.joinedAt < monthStart).length,
      avgRating: reviews ? round2(rated.reduce((s, r) => s + r.rating * r.reviews, 0) / reviews) : null,
      reviews,
      consultsToday: today.filter((a) => a.status !== 'cancelled').length,
      completedToday: today.filter((a) => a.status === 'completed').length,
    }
  })

/** POST /admin/doctors/:id/reveal-contact */
export const revealDoctorContact = (id: string) =>
  respond<{ mobile: string; email: string }>(() => {
    const r = allRows().find((x) => x.id === id)
    if (!r) throw new ApiError('Doctor not found.', 404)
    audit('Revealed doctor contact details', id)
    return { mobile: r.mobile, email: r.email }
  })

/** GET /admin/doctors/export: built in the browser in the demo, and recorded. */
export const exportDoctors = (params: ListParams) =>
  respond<{ rows: number; name: string }>(() => {
    const rows = filtered({ ...params, page: 1, pageSize: 20_000 }).rows
    const name = `kdc-doctors-${day(nowIso())}.csv`
    downloadCsv(
      name,
      ['Doctor code', 'Name', 'Specialty', 'Registration', 'Mobile', 'Email', 'City', 'Status', 'Verification', 'Duty', 'Video fee', 'Audio fee', 'In-clinic fee', 'Commission in force (%)', 'Rating', 'Reviews', 'Consults (30 days)', 'No-show rate 90d (%)', 'Net earnings 30d (INR)', 'Joined'],
      rows.map((r) => [r.code, r.name, r.specialty, r.regNo, r.mobile, r.email, r.city, r.status, r.verificationStatus, r.duty, r.fees.video ?? '', r.fees.audio ?? '', r.fees.clinic ?? '', r.commission.effective, r.rating, r.reviews, r.consults30d, r.noShowRate90d ?? '', r.earnings30d?.net ?? '', r.joinedAt]),
    )
    audit(`Exported ${rows.length} doctors`, 'doctors')
    return { rows: rows.length, name }
  })

/** POST /admin/doctors/bulk */
export const bulkDoctors = (ids: string[], action: DoctorBulkAction, opts: { reason?: string; pct?: number | null } = {}) =>
  respond<PatientBulkResult>(() => {
    const out: PatientBulkResult = { done: [], failed: [] }
    for (const id of ids) {
      const d = db().doctors.find((x) => x.id === id)
      if (!d) out.failed.push({ id, message: action === 'set_commission' ? 'Not verified yet: set commission after approval in the demo' : 'Not verified yet: use the verification queue' })
      else if (action === 'suspend' && d.status === 'suspended') out.failed.push({ id, message: 'Already suspended' })
      else if (action === 'reactivate' && d.status !== 'suspended' && d.status !== 'inactive') out.failed.push({ id, message: 'Not suspended' })
      else {
        if (action === 'set_commission') d.commissionPct = opts.pct ?? DEFAULT_COMMISSION
        else {
          d.status = action === 'suspend' ? 'suspended' : 'active'
          d.statusReason = action === 'suspend' ? opts.reason : undefined
        }
        audit(action === 'suspend' ? 'Suspended doctor' : action === 'reactivate' ? 'Reactivated doctor' : 'Changed commission', id)
        out.done.push(id)
      }
    }
    commit('doctors')
    return out
  })

function detailOf(id: string): DoctorDetail {
  const d = db().doctors.find((x) => x.id === id)
  const app = d ? db().applications.find((a) => a.linkedDoctorId === id) : db().applications.find((a) => a.id === id)
  const row = d ? fromDoctor(d) : applicants().find((r) => r.id === id)
  if (!row) throw new ApiError('Doctor not found.', 404)
  const s = seedOf(id)
  return {
    ...row,
    title: s % 3 ? 'Senior Consultant' : 'Consultant',
    gender: d?.gender ?? app?.gender ?? '',
    subSpecialty: null,
    specialtyId: null,
    languages: d?.languages ?? app?.languages ?? [],
    about: d?.about ?? '',
    freeFollowUp: s % 2 === 0,
    clinic: { name: `${row.hospital} OPD`, address: `${row.locality}, ${row.city}`, pincode: '500033', phone: '04023607777' },
    slotMinutes: 15,
    qualifications: (app?.qualifications ?? [{ id: 'q1', degree: row.qualification.split(',')[0] || 'MBBS', institution: 'Osmania Medical College', year: '2005', state: 'verified' }]).map((q, i) => ({
      id: String((q as { id?: string }).id ?? i),
      degree: (q as { degree: string }).degree,
      institution: (q as { institution: string }).institution,
      yearFrom: Number((q as { year?: string }).year ?? 2005) - 5,
      yearTo: Number((q as { year?: string }).year ?? 2005),
      state: d ? 'verified' : 'pending',
      note: null,
    })),
    noteCount: notesOf(id).length,
    application: app ? { id: app.id, status: app.status, submittedAt: app.submittedAt, slaDueAt: app.slaDueAt, decidedAt: app.decision?.at ?? null } : d ? { id: `${id}-app`, status: 'approved', submittedAt: d.joinedAt, slaDueAt: d.joinedAt, decidedAt: d.verifiedAt || null } : null,
  }
}

/** GET /admin/doctors/:id */
export const getDoctor = (id: string) => respond<DoctorDetail>(() => detailOf(id))

/** GET /admin/doctors/:id/performance */
export const getDoctorPerformance = (id: string) =>
  respond<DoctorPerformance>(() => {
    const r = detailOf(id)
    const s = seedOf(id)
    const win = (days: number): DoctorPerformanceWindow => {
      const completed = Math.round(r.consults30d * (days / 30))
      const noShows = Math.round(completed * ((r.noShowRate90d ?? 0) / 100))
      const cancelled = Math.round(completed * ((r.cancellationRate90d ?? 0) / 100))
      const ended = completed + noShows + cancelled
      return {
        days,
        ended,
        completed,
        cancelled,
        cancelledBy: { patient: Math.ceil(cancelled * 0.6), doctor: Math.floor(cancelled * 0.2), admin: 0, system: Math.max(0, cancelled - Math.ceil(cancelled * 0.6) - Math.floor(cancelled * 0.2)) },
        noShows,
        cancellationRate: ended ? round1((cancelled / ended) * 100) : null,
        noShowRate: ended ? round1((noShows / ended) * 100) : null,
        avgDurationMinutes: completed ? 11 + (s % 9) : null,
        ratings: Math.round(completed * 0.55),
        avgRating: completed ? r.rating : null,
      }
    }
    const now = new Date(nowMs())
    return {
      windows: { d30: win(30), d90: win(90) },
      months: Array.from({ length: 6 }, (_, i) => {
        const m = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
        const consults = Math.max(0, r.consults30d - 6 + ((s >> i) % 12))
        return { month: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, consults, noShows: Math.round(consults * 0.07), cancelled: Math.round(consults * 0.1), ratings: Math.round(consults * 0.5), avgRating: consults ? round2(Math.min(5, r.rating - 0.2 + ((s >> i) % 5) / 10)) : null }
      }),
    }
  })

/** GET /admin/doctors/:id/finance (null without payouts.view). */
export const getDoctorFinance = (id: string) =>
  respond<DoctorFinance | null>(() => {
    const r = detailOf(id)
    const d = db().doctors.find((x) => x.id === id)
    const pct = r.commission.effective / 100
    const fee = r.fees.video ?? r.fees.clinic ?? 500
    const s = seedOf(id)
    const now = new Date(nowMs())
    const months = Array.from({ length: 6 }, (_, i) => {
      const m = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
      const consults = r.status === 'applicant' ? 0 : Math.max(0, r.consults30d - 6 + ((s >> i) % 12))
      const gross = consults * fee
      const commission = round2(gross * pct)
      const net = round2(gross - commission)
      const tds = net > 20000 ? round2(net * 0.1) : 0
      return { month: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, consults, gross, commission, net, tds, paidOut: i === 5 ? round2(net * 0.4) : round2(net - tds) }
    })
    const sum = (k: 'gross' | 'commission' | 'net' | 'tds' | 'paidOut') => round2(months.reduce((t, x) => t + x[k], 0))
    const payouts = db()
      .payouts.filter((p) => p.doctorId === id)
      .slice(0, 24)
      .map((p) => ({ code: p.id, cycle: p.cycle, consults: p.consults, gross: p.gross, commission: p.commission, tds: p.tds, net: p.net, status: p.status, bank: p.bank, utr: p.utr ?? null, paidAt: p.paidAt ?? null, failureReason: null }))
    const pending = r.pendingPayout ?? 0
    return {
      commission: r.commission,
      months,
      totals: { gross: sum('gross'), commission: sum('commission'), net: sum('net'), tds: sum('tds'), paidOut: sum('paidOut') },
      pending: { available: round2(pending * 0.7), clearing: round2(pending * 0.3), total: pending },
      payouts,
      bank: d?.bank?.account ? { bankName: d.bank.name || 'HDFC Bank', holder: d.bank.holder, account: d.bank.account, ifsc: d.bank.ifsc || 'HDFC0000123', branch: 'Jubilee Hills, Hyderabad', type: 'Savings', status: 'verified', failureReason: null, pan: 'ABCPM••••K', verifiedAt: d.verifiedAt || null, submittedAt: d.joinedAt } : null,
    }
  })

// Demo: the schedule above is generated, so saving is accepted but not shown.
export const saveDoctorSchedule = (_id: string, _input: DoctorScheduleInput): Promise<void> => respond(() => undefined)
export const addDoctorTimeOff = (_id: string, _input: DoctorTimeOffInput): Promise<{ cancelledAppointments: string[] }> => respond(() => ({ cancelledAppointments: [] }))
export const removeDoctorTimeOff = (_id: string, _blockId: string): Promise<void> => respond(() => undefined)

/** GET /admin/doctors/:id/schedule */
export const getDoctorSchedule = (id: string) =>
  respond<DoctorScheduleSummary>(() => {
    const r = detailOf(id)
    const s = seedOf(id)
    const practising = r.status === 'active'
    const days = Array.from({ length: 7 }, (_, weekday) => {
      const on = weekday !== 0 || s % 2 === 0
      return { weekday, on, sessions: on ? [{ from: '09:30', to: '13:00' }, ...(weekday % 2 ? [{ from: '17:00', to: '20:00' }] : [])] : [], modes: MODES.filter((m) => r.modes[m]) }
    })
    const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
    const weekly = days.reduce((t, d) => t + d.sessions.reduce((u, x) => u + minutes(x.to) - minutes(x.from), 0), 0)
    const leaveFrom = iso(nowMs() + ((s % 10) + 3) * DAY).slice(0, 10)
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = iso(nowMs() + i * DAY).slice(0, 10)
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
      const sessions = days[weekday].sessions
      const total = sessions.reduce((u, x) => u + (minutes(x.to) - minutes(x.from)) / 15, 0)
      const taken = practising ? Math.min(total, ((s >> i) % 9) + 2) : 0
      return { date, weekday, free: practising ? Math.max(0, total - taken) : 0, taken, blocked: r.duty === 'on_leave', firstFree: practising && total > taken ? sessions[0]?.from ?? null : null }
    })
    const nextSlots = practising && r.nextSlotAt ? Array.from({ length: 8 }, (_, i) => { const t = Date.parse(r.nextSlotAt!) + i * 15 * 60_000; return { startsAt: iso(t), time: new Date(t).toISOString().slice(11, 16), date: iso(t).slice(0, 10) } }) : []
    return {
      slotMinutes: 15,
      breakFrom: '13:00',
      breakTo: '14:00',
      onDuty: r.onDuty,
      days,
      weeklyHours: round1(weekly / 60),
      upcomingBlocks: s % 3 === 0 ? [{ id: `${id}-b1`, reason: 'leave', fromDate: leaveFrom, toDate: leaveFrom, allDay: true, startTime: null, endTime: null, note: 'CME conference' }] : [],
      recentBlocks: s % 4 === 0 ? [{ id: `${id}-b0`, reason: 'personal', fromDate: iso(nowMs() - 12 * DAY).slice(0, 10), toDate: iso(nowMs() - 11 * DAY).slice(0, 10), allDay: true, startTime: null, endTime: null, note: 'Family function' }] : [],
      week,
      nextSlots,
    }
  })

const REVIEW_NOTES = ['Doctor listened patiently and explained everything in simple words.', 'Very clear advice, felt reassured.', 'Consultation was fine, could have been a little longer.', 'Joined late but was thorough.', null]
const REVIEW_TAGS = ['Patient listener', 'Clear explanation', 'On time', 'Felt rushed', 'Call quality']

/** Reviews hidden or shown again in the demo (the reviews themselves are generated). */
const reviewOverrides = new Map<string, boolean>()

/** GET /admin/doctors/:id/reviews */
export const listDoctorReviews = (id: string, page = 1, rating?: number) =>
  respond<DoctorReviews>(() => {
    const r = detailOf(id)
    const s = seedOf(id)
    const n = Math.min(60, r.reviews)
    const all = Array.from({ length: n }, (_, i) => {
      const k = (s >> (i % 16)) + i
      const stars = k % 10 < 6 ? 5 : k % 10 < 8 ? 4 : k % 10 < 9 ? 3 : (k % 2) + 1
      return { id: `${id}-r${i}`, rating: stars, tags: [pick(k, REVIEW_TAGS)], note: pick(k, REVIEW_NOTES), published: stars > 2 || k % 2 === 0, appointmentCode: `KDC-AP-${String(100000 + ((s + i * 7919) % 900000))}`, mode: pick(k, ['video', 'audio', 'clinic']), createdAt: iso(nowMs() - i * 1.7 * DAY) }
    }).map((x) => ({ ...x, published: reviewOverrides.get(x.id) ?? x.published }))
    const distribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }
    for (const x of all) distribution[String(x.rating) as keyof typeof distribution]++
    const rows = rating ? all.filter((x) => x.rating === rating) : all
    const size = 20
    return { rows: rows.slice((page - 1) * size, page * size), total: rows.length, page, pageSize: size, distribution, average: n ? round2(all.reduce((t, x) => t + x.rating, 0) / n) : null, count: n, published: all.filter((x) => x.published).length }
  })

/** PATCH /admin/doctors/:id/reviews/:reviewId */
export const setDoctorReviewPublished = (id: string, reviewId: string, published: boolean) =>
  respond<void>(() => {
    reviewOverrides.set(reviewId, published)
    audit(published ? 'Showed doctor review' : 'Hid doctor review', id)
  })

/** GET /admin/doctors/:id/verification */
export const getDoctorVerification = (id: string) =>
  respond<DoctorVerificationRecord>(() => {
    const r = detailOf(id)
    const app = db().applications.find((a) => a.id === id || a.linkedDoctorId === id)
    const approved = r.verificationStatus === 'approved'
    const docs = app?.documents ?? [
      { id: 'registration', label: 'Medical registration', file: 'registration.pdf', size: '820 KB', state: 'verified' as const, required: true },
      { id: 'qualification', label: 'Qualification certificate', file: 'qualification.pdf', size: '560 KB', state: 'verified' as const, required: true },
      { id: 'photo', label: 'Profile photo', file: 'photo.jpg', size: '210 KB', state: 'verified' as const, required: true },
      { id: 'government_id', label: 'Government ID', file: 'aadhaar.pdf', size: '330 KB', state: 'verified' as const, required: true },
    ]
    return {
      status: r.verificationStatus,
      verifiedAt: r.verifiedAt,
      documents: docs.map((x) => ({ type: x.id, label: x.label, required: x.required, state: x.state === 'pending' ? 'review' : approved ? 'verified' : x.state, note: x.note ?? null, file: x.file ? { id: `${id}-${x.id}`, name: x.file, sizeBytes: 400_000, mime: x.file.endsWith('.jpg') ? 'image/jpeg' : 'application/pdf' } : null, reviewedAt: approved ? r.verifiedAt : null })),
      qualifications: detailOf(id).qualifications,
      cycles: [{ id: app?.id ?? `${id}-app`, status: r.verificationStatus === 'draft' ? 'submitted' : r.verificationStatus, submittedAt: app?.submittedAt ?? r.joinedAt, slaDueAt: app?.slaDueAt ?? r.joinedAt, reviewer: app?.reviewer ?? (approved ? 'Kavitha Menon' : null), councilCheck: approved ? 'matched' : (app?.councilCheck ?? 'not_run'), councilNote: null, requestMessage: null, outcome: approved ? 'approved' : r.verificationStatus === 'rejected' ? 'rejected' : null, reason: approved ? 'All credentials verified' : null, decidedBy: approved ? 'Kavitha Menon' : null, decidedAt: approved ? r.verifiedAt : null }],
    }
  })

/** GET /admin/doctors/:id/timeline */
export const getDoctorTimeline = (id: string, page: number, includeViews: boolean) =>
  respond<Paged<PatientTimelineEntry>>(() => {
    const r = detailOf(id)
    const entries: PatientTimelineEntry[] = db()
      .audit.filter((a) => a.entity === id && (includeViews || !/viewed/i.test(a.action)))
      .map((a) => ({ id: a.id, source: 'audit', action: a.action, label: a.action, at: a.at, actor: { name: a.actor, type: 'admin' }, ip: '10.0.0.12', changes: null }))
    entries.push({ id: `${id}-login`, source: 'audit', action: 'auth.login', label: 'Signed in', at: r.lastActiveAt ?? r.joinedAt, actor: { name: r.name, type: 'doctor' }, ip: '49.37.12.88', changes: null })
    if (r.verifiedAt) entries.push({ id: `${id}-approved`, source: 'audit', action: 'verification.approved', label: 'Verification approved', at: r.verifiedAt, actor: { name: 'Kavitha Menon', type: 'admin' }, ip: '10.0.0.14', changes: { reason: 'All credentials verified' } })
    entries.push({ id: `${id}-submitted`, source: 'lifecycle', action: 'doctor.verification_submitted', label: 'Application submitted', at: r.joinedAt, actor: { name: r.name, type: 'doctor' }, ip: null, changes: null })
    if (r.status === 'suspended') entries.push({ id: `${id}-suspended`, source: 'audit', action: 'doctor.status_changed', label: 'Practising status changed', at: r.lastActiveAt ?? r.joinedAt, actor: { name: 'Ops team', type: 'admin' }, ip: '10.0.0.12', changes: { from: 'active', to: 'suspended', reason: r.statusReason ?? 'Suspended by an administrator' } })
    entries.sort((a, b) => b.at.localeCompare(a.at))
    const size = 25
    return { rows: entries.slice((page - 1) * size, page * size), total: entries.length, page, pageSize: size }
  })

/* Notes: kept in this browser (demo only). */
const NOTES_KEY = 'kdc-admin-doctor-notes'
let notesCache: Record<string, PatientNote[]> | null = null
function allNotes(): Record<string, PatientNote[]> {
  if (!notesCache) {
    try {
      notesCache = JSON.parse(typeof localStorage === 'undefined' ? '{}' : (localStorage.getItem(NOTES_KEY) ?? '{}')) as Record<string, PatientNote[]>
    } catch {
      notesCache = {}
    }
  }
  return notesCache
}
function saveNotes() {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(allNotes()))
  } catch {
    // storage full or blocked: notes last for this visit
  }
}
function notesOf(id: string): PatientNote[] {
  const all = allNotes()
  all[id] ??= seedOf(id) % 3 === 0 ? [{ id: `${id}-n0`, body: 'Prefers payout questions by email. Clinic closed on Sundays.', pinned: true, author: 'Priya Raghavan', createdAt: iso(nowMs() - 9 * DAY) }] : []
  return [...all[id]].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt))
}

export const listDoctorNotes = (id: string) => respond<PatientNote[]>(() => notesOf(id))

export const addDoctorNote = (id: string, body: string, pinned = false) =>
  respond<PatientNote>(() => {
    const text = body.trim()
    if (!text) throw new ApiError('Write something first.', 422, { body: ['body should not be empty'] })
    if (text.length > 2000) throw new ApiError('Notes are limited to 2,000 characters.', 422, { body: ['body must be at most 2000 characters'] })
    notesOf(id)
    const note: PatientNote = { id: `${id}-n${Date.now()}`, body: text, pinned, author: actorName(), createdAt: nowIso() }
    allNotes()[id].unshift(note)
    saveNotes()
    audit('Added an internal note', id)
    return note
  })

export const setDoctorNotePinned = (id: string, noteId: string, pinned: boolean) =>
  respond<PatientNote>(() => {
    notesOf(id)
    const note = allNotes()[id].find((n) => n.id === noteId)
    if (!note) throw new ApiError('Note not found.', 404)
    note.pinned = pinned
    saveNotes()
    return note
  })

/** The doctor's appointments, newest first (the admin appointments list filtered to them). */
export const listDoctorAppointments = (doctor: Pick<DoctorRow, 'id' | 'code'>, params: ListParams) =>
  respond<Paged<Appointment>>(() => query(db().appointments.filter((a) => a.doctorId === doctor.id), params, { search: ['id', 'patientName', 'reason'] }))

export type DoctorUpdate = {
  title?: string | null
  specialty?: string
  hospital?: string | null
  locality?: string | null
  city?: string | null
  about?: string | null
  email?: string | null
  mobile?: string
  commissionPct?: number | null
  fees?: Partial<Record<ConsultMode, number | null>>
  isApollo?: boolean
  name?: string
  gender?: 'male' | 'female' | 'other'
  regNo?: string
  council?: string
  qualification?: string
  subSpecialty?: string | null
  experienceYears?: number
  languages?: string[]
  clinicName?: string | null
  clinicAddress?: string | null
  pincode?: string | null
  clinicPhone?: string | null
  modes?: Partial<Record<ConsultMode, boolean>>
  freeFollowUp?: boolean
}

export type QualificationInput = { degree: string; institution: string; yearFrom: number; yearTo: number | null }

/** PATCH /admin/doctors/:id */
export const updateDoctor = (id: string, input: DoctorUpdate) =>
  respond<DoctorDetail>(() => {
    const row = byId(db().doctors, id)
    if (input.hospital !== undefined) row.hospital = input.hospital ?? ''
    if (input.locality !== undefined) row.locality = input.locality ?? ''
    if (input.city !== undefined) row.city = input.city ?? ''
    if (input.about !== undefined) row.about = input.about ?? ''
    if (input.email !== undefined) row.email = input.email ?? ''
    if (input.mobile !== undefined) row.mobile = input.mobile
    if (input.specialty) row.specialty = input.specialty
    if (input.commissionPct !== undefined) row.commissionPct = input.commissionPct ?? DEFAULT_COMMISSION
    if (input.isApollo !== undefined) row.isApollo = input.isApollo
    if (input.name !== undefined) row.name = input.name
    if (input.regNo !== undefined) row.regNo = input.regNo.toUpperCase()
    if (input.council !== undefined) row.council = input.council
    if (input.qualification !== undefined) row.qualification = input.qualification
    if (input.experienceYears !== undefined) row.experience = input.experienceYears
    for (const m of MODES) if (input.fees?.[m] !== undefined && input.fees[m] !== null) row.fees[m] = input.fees[m]!
    commit('doctors')
    audit('Updated doctor profile', id)
    return detailOf(id)
  })

/** PUT /admin/doctors/:id/qualifications (the demo keeps its sample list) */
export const replaceDoctorQualifications = (id: string, items: QualificationInput[]) =>
  respond<DoctorDetail>(() => {
    if (!items.length) throw new ApiError('Add at least one qualification', 422)
    audit('Updated doctor qualifications', id)
    return detailOf(id)
  })

/** POST /admin/doctors/:id/status */
export const setDoctorStatus = (id: string, status: DoctorStatus, reason?: string) =>
  respond<DoctorDetail>(() => {
    const row = db().doctors.find((x) => x.id === id)
    if (!row) throw new ApiError('Only verified doctors have a practising status. Use the verification queue first.', 409)
    row.status = status
    row.statusReason = status === 'active' ? undefined : reason
    if (status !== 'active') row.availableToday = false
    commit('doctors')
    audit(`Set doctor status to ${status}`, id)
    return detailOf(id)
  })

/** POST /admin/users/:id/block | /activate. The demo has no sign-in accounts for doctors. */
export const setDoctorAccountBlocked = (id: string, blocked: boolean, reason?: string) =>
  respond<DoctorDetail>(() => {
    void blocked
    void reason
    throw new ApiError('The demo has no doctor sign-in accounts to block.', 501)
  })

/** Specialties for the edit form (names; the demo has no ids). */
export const listSpecialtyOptions = () => respond<{ id: number | null; name: string }[]>(() => [...new Set(db().doctors.map((d) => d.specialty))].map((name) => ({ id: null, name })))
