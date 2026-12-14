import { DAY, nowMs } from '@/lib/clock'
import { ApiError } from '@/lib/api/errors'
import type { ListParams, Paged } from '@/types'
import type { AgentLogin, AgentBulkResult, AgentContact, AgentDelivery, AgentInput, AgentJob, AgentJobOutcome, AgentLiveState, AgentNote, AgentStats, AgentTimelineEntry, AgentWeek, CashEntry, CashSummary, DeliveryOutcome, FieldAgentDetail, FieldAgentRow } from '../agents.types'
import { respond } from './core'
import type { ServiceArea } from '../agents.types'

/**
 * Demo field agents: a fictional pool, generated deterministically and kept in memory
 * (a reload starts over). Same shapes and rules as the server (live/agents.service).
 */

let seed = 20261005
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]
const iso = (ms: number) => new Date(ms).toISOString()
const pad = (n: number) => String(n).padStart(2, '0')
/** YYYY-MM-DD in India. */
const day = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(ms))
const at = (d: string, hhmm: string) => Date.parse(`${d}T${hhmm}:00+05:30`)

const PEOPLE: [string, string, string[]][] = [
  ['Rakesh Sastry', 'Hyderabad', ['500034', '500033', '500049']],
  ['Pooja Reddy', 'Hyderabad', ['500081', '500032', '500084']],
  ['Anil Naidu', 'Hyderabad', ['500072', '500085']],
  ['Sravani Goud', 'Hyderabad', ['500016', '500003']],
  ['Imran Shaikh', 'Hyderabad', ['500028', '500008', '500029']],
  ['Divya Yadav', 'Hyderabad', ['500050', '500019']],
  ['Karan Sethi', 'Mumbai', ['400050', '400052', '400058']],
  ['Parth Shah', 'Mumbai', ['400076', '400072']],
  ['Nithya Sundaram', 'Bengaluru', ['560034', '560095', '560102']],
  ['Manoj Gowda', 'Bengaluru', ['560037', '560066']],
  ['Lakshmi Iyer', 'Chennai', ['600020', '600041']],
  ['Rohit Malhotra', 'Delhi', ['110017', '110024']],
  ['Sunita Pawar', 'Pune', ['411014', '411001']],
]
const AREAS = ['Banjara Hills', 'Jubilee Hills', 'Madhapur', 'Gachibowli', 'Kukatpally', 'Miyapur', 'Ameerpet', 'Begumpet', 'Kondapur', 'Somajiguda']
const LABS = [
  { code: 'KDC-LB-3QNE', name: 'Tenet Diagnostics — Banjara Hills' },
  { code: 'KDC-LB-7HX2', name: 'Vijaya Diagnostics — Himayatnagar' },
  { code: 'KDC-LB-9MKD', name: 'Lucid Labs — Madhapur' },
]
const WINDOWS = ['06:30', '07:00', '07:30', '08:00', '09:00', '12:00', '14:00']

interface Agent {
  row: FieldAgentRow
  detail: Omit<FieldAgentDetail, keyof FieldAgentRow>
  mobile: string
  email: string | null
  emergencyPhone: string | null
  jobs: AgentJob[]
  cash: CashEntry[]
  deliveries: AgentDelivery[]
  notes: AgentNote[]
  timeline: AgentTimelineEntry[]
}

let pool: Agent[] | null = null
let codeSeq = 0

function code() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return `KDC-AG-${Array.from({ length: 4 }, () => pick(chars.split(''))).join('')}`
}

function job(slotStartMs: number, status: string, collectedMs: number | null, now: number): AgentJob {
  const end = slotStartMs + 3600_000
  const onTime = collectedMs === null ? null : collectedMs <= end
  const outcome: AgentJobOutcome = collectedMs !== null ? (onTime ? 'collected' : 'late') : status === 'cancelled' ? 'cancelled' : status === 'collecting' || status === 'agent_on_the_way' ? 'in_progress' : end < now ? 'missed' : slotStartMs > now ? 'upcoming' : 'in_progress'
  const area = pick(AREAS)
  const s = new Date(slotStartMs)
  const hh = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })
  return {
    code: `KDC-DX-${Math.floor(rand() * 1e8).toString(36).toUpperCase().padStart(8, 'X')}`,
    status,
    slotStart: iso(slotStartMs),
    slotEnd: iso(end),
    slot: `${hh.format(s)}–${hh.format(new Date(end))}`,
    area,
    pincode: `5000${pad(10 + Math.floor(rand() * 80))}`,
    locality: area,
    lab: pick(LABS),
    people: rand() < 0.2 ? 2 : 1,
    paymentType: rand() < 0.4 ? 'cash' : 'online',
    amount: pick([350, 520, 780, 1150, 1499, 2200]),
    collectedAt: collectedMs === null ? null : iso(collectedMs),
    onTime,
    codeFailure: rand() < 0.04,
    outcome,
  }
}

const PHARMACIES = [
  { code: 'KDC-PS-P4YY', name: 'Apollo Pharmacy — Banjara Hills' },
  { code: 'KDC-PS-M3QK', name: 'MedPlus — Madhapur' },
]

/** A few weeks of fictional medicine deliveries, one maybe out now. */
function demoDeliveries(i: number, now: number): AgentDelivery[] {
  const out: AgentDelivery[] = []
  for (let k = 0; k < 9; k++) {
    const t = now - (k * 2.5 + 0.2) * DAY - i * 3600_000
    const failed = k % 5 === 3
    const live = k === 0 && i % 2 === 1
    const cod = k % 2 === 0
    const amount = 180 + ((k * 137 + i * 31) % 900)
    out.push({
      orderCode: `KDC-PH-D${String(i).padStart(2, '0')}${String(k).padStart(2, '0')}MK`,
      attempt: failed ? 1 : 1 + (k % 7 === 6 ? 1 : 0),
      pharmacy: PHARMACIES[k % PHARMACIES.length],
      status: live ? 'out_for_delivery' : failed ? 'returned' : 'delivered',
      outcome: live ? 'out' : failed ? 'failed' : 'delivered',
      failureReason: failed ? 'not_home' : null,
      note: null,
      current: live,
      dispatchedAt: iso(t),
      pickedUpAt: iso(t + 10 * 60_000),
      endedAt: live ? null : iso(t + 50 * 60_000),
      slot: null,
      locality: pick(AREAS),
      paymentMethod: cod ? 'cod' : 'online',
      amount,
      cashCollectedPaise: cod && !failed && !live ? amount * 100 : null,
    })
  }
  return out
}

function deliveryStats(ds: AgentDelivery[], now: number) {
  const recent = ds.filter((d) => d.endedAt && Date.parse(d.endedAt) >= now - 30 * DAY)
  const failed = recent.filter((d) => d.outcome === 'failed').length
  return { active: ds.filter((d) => d.outcome === 'out' && d.current).length, delivered30d: recent.length - failed, failed30d: failed, failedPct30d: recent.length ? Math.round((failed * 10000) / recent.length) / 100 : null }
}

function build(): Agent[] {
  const now = nowMs()
  const today = day(now)
  return PEOPLE.map(([name, city, pins], i) => {
    const lateRate = name === 'Anil Naidu' ? 0.3 : 0.06
    const blocked = name === 'Sunita Pawar'
    const inactive = name === 'Manoj Gowda'
    const jobs: AgentJob[] = []
    // Twelve weeks of history.
    for (let d = 84; d >= 1; d--) {
      const n = city === 'Hyderabad' ? (rand() < 0.55 ? 1 : rand() < 0.3 ? 2 : 0) : rand() < 0.35 ? 1 : 0
      for (let k = 0; k < n; k++) {
        const ds = day(now - d * DAY)
        const start = at(ds, pick(WINDOWS))
        const cancelled = rand() < 0.05
        const late = rand() < lateRate
        jobs.push(job(start, cancelled ? 'cancelled' : 'report_ready', cancelled ? null : start + (late ? 75 : 20 + Math.floor(rand() * 30)) * 60_000, now))
      }
    }
    // Today and the next days.
    if (!blocked && !inactive) {
      const todays = city === 'Hyderabad' ? 2 + (i % 3) : i % 2
      for (let k = 0; k < todays; k++) {
        const start = at(today, WINDOWS[(k * 2 + i) % WINDOWS.length])
        const status = start + 3600_000 < now ? 'report_ready' : start < now ? (i % 4 === 0 ? 'collecting' : i % 4 === 1 ? 'agent_on_the_way' : 'agent_assigned') : 'agent_assigned'
        jobs.push(job(start, status, status === 'report_ready' ? start + 25 * 60_000 : null, now))
      }
      for (let d = 1; d <= 2; d++) if (rand() < 0.6) jobs.push(job(at(day(now + d * DAY), pick(WINDOWS)), 'agent_assigned', null, now))
    }
    jobs.sort((a, b) => a.slotStart.localeCompare(b.slotStart))

    // Cash: cash jobs collected, deposits every few days; some agents reconciled, two holding a lot.
    const cash: CashEntry[] = []
    let balance = 0
    const holdsALot = name === 'Parth Shah' || name === 'Rakesh Sastry'
    const reconciled = name === 'Lakshmi Iyer' || name === 'Rohit Malhotra' || blocked
    for (const j of jobs) {
      if (!j.collectedAt || j.paymentType !== 'cash') continue
      const t = Date.parse(j.collectedAt)
      balance += j.amount
      cash.push({ id: `pay-${j.code}`, type: 'collected', amount: j.amount, delta: j.amount, balance, at: j.collectedAt, bookingCode: j.code, orderCode: null, reference: `KDC-PY-${j.code.slice(7)}`, note: 'Cash (agent)', by: name })
      const deposit = reconciled ? true : holdsALot ? t < now - 20 * DAY && rand() < 0.3 : t < now - 2 * DAY && rand() < 0.35
      if (deposit && balance > 0) {
        const amount = balance
        balance = 0
        cash.push({ id: `dep-${j.code}`, type: 'deposited', amount, delta: -amount, balance, at: iso(t + 5 * 3600_000), bookingCode: null, orderCode: null, reference: `Deposit slip ${String(4000 + cash.length).padStart(6, '0')} / HDFC`, note: null, by: 'Priya Raghavan' })
      }
    }
    const heldSince = (() => {
      let left = balance
      let since: string | null = null
      for (let k = cash.length - 1; k >= 0 && left > 0; k--) if (cash[k].type === 'collected') {
        left -= cash[k].amount
        since = cash[k].at
      }
      return since
    })()
    const deposits = cash.filter((c) => c.type === 'deposited')
    const summary: CashSummary = { cashInHand: balance, collected: cash.filter((c) => c.type === 'collected').reduce((s, c) => s + c.amount, 0), deposited: deposits.reduce((s, c) => s + c.amount, 0), adjusted: 0, lastDepositAt: deposits.at(-1)?.at ?? null, heldSince }

    const since30 = now - 30 * DAY
    const recent = jobs.filter((j) => Date.parse(j.slotStart) >= since30 && Date.parse(j.slotStart) < now)
    const collected = recent.filter((j) => j.collectedAt)
    const todays = jobs.filter((j) => j.slotStart.slice(0, 10) === today || day(Date.parse(j.slotStart)) === today)
    const open = todays.filter((j) => ['agent_assigned', 'agent_on_the_way', 'collecting'].includes(j.status))
    const capacity = name === 'Imran Shaikh' ? 3 : i % 5 === 0 ? 10 : 8
    const current = jobs.find((j) => j.status === 'collecting') ?? jobs.find((j) => j.status === 'agent_on_the_way') ?? open.find((j) => j.status === 'agent_assigned') ?? null
    const live: AgentLiveState = blocked || inactive ? 'off' : current?.status === 'collecting' ? 'on_job' : current?.status === 'agent_on_the_way' ? 'on_the_way' : open.length ? 'assigned_today' : 'idle'
    const mobile = `70003${pad(Math.floor(i / 100))}${String(i + 1).padStart(3, '0')}`.slice(0, 10)
    const c = code()
    const joined = day(now - (120 + i * 37) * DAY)
    const row: FieldAgentRow = {
      code: c,
      name,
      city,
      status: blocked ? 'blocked' : inactive ? 'inactive' : 'active',
      agentStatus: inactive ? 'inactive' : 'active',
      mobile: `${mobile.slice(0, 2)}•••••${mobile.slice(-3)}`,
      contactMasked: true,
      liveState: live,
      currentJob: current && live !== 'off' && live !== 'idle' ? { code: current.code, status: current.status, slotStart: current.slotStart, slot: current.slot, locality: current.locality } : null,
      jobsToday: todays.filter((j) => j.status !== 'cancelled').length,
      openToday: open.length,
      completedToday: todays.filter((j) => j.collectedAt).length,
      capacity,
      utilisationPct: Math.round((todays.filter((j) => j.status !== 'cancelled').length * 100) / capacity),
      cashInHand: balance,
      collections30d: collected.length,
      onTimePct30d: collected.length ? Math.round((collected.filter((j) => j.onTime).length * 10000) / collected.length) / 100 : null,
      codeFailures30d: recent.filter((j) => j.codeFailure).length,
      rejectedRatePct30d: collected.length ? Math.round((Math.min(collected.length, i % 3) * 10000) / collected.length) / 100 : null,
      lastActiveAt: blocked ? iso(now - 40 * DAY) : iso(now - (live === 'idle' ? 26 : 0.4) * 3600_000 - i * 600_000),
      labsServed: 1 + (i % 3),
      pincodes: pins,
      vehicleType: name === 'Parth Shah' ? 'public_transport' : 'two_wheeler',
      joinedOn: joined,
      createdAt: iso(Date.parse(`${joined}T10:00:00+05:30`)),
      services: ['sample_collection'],
      deliveries: { active: 0, delivered30d: 0, failed30d: 0, failedPct30d: null },
    }
    const delivers = city === 'Hyderabad' && i % 3 === 1 && !blocked
    const deliveries: AgentDelivery[] = delivers ? demoDeliveries(i, now) : []
    row.services = delivers ? (i === 1 ? ['medicine_delivery'] : ['sample_collection', 'medicine_delivery']) : ['sample_collection']
    row.deliveries = deliveryStats(deliveries, now)
    const labsServed = LABS.slice(0, row.labsServed).map((l, k) => ({ ...l, jobs: Math.max(1, Math.round(collected.length / (k + 1.5))), lastAt: iso(now - (k + 1) * DAY) }))
    return {
      row,
      mobile,
      email: null,
      emergencyPhone: `70004${String(i + 1).padStart(5, '0')}`,
      jobs,
      cash,
      deliveries,
      notes: i === 0 ? [{ id: 'n1', body: 'Knows Banjara Hills and Jubilee Hills lanes well; prefers morning slots.', pinned: true, author: 'Priya Raghavan', createdAt: iso(now - 9 * DAY) }] : name === 'Anil Naidu' ? [{ id: 'n2', body: 'Late on several 07:00 slots this month. Spoke to him on the 2nd; review again next week.', pinned: false, author: 'Farhan Qureshi', createdAt: iso(now - 3 * DAY) }] : [],
      timeline: [
        { id: `t-${c}-1`, action: 'agent.created', label: 'Registered by staff', at: row.createdAt, actor: { name: 'Priya Raghavan', type: 'admin' }, ip: null, changes: { name, mobile: `${mobile.slice(0, 2)}•••••${mobile.slice(-3)}` } },
        ...(row.lastActiveAt ? [{ id: `t-${c}-2`, action: 'auth.login', label: 'Signed in to the agent app', at: row.lastActiveAt, actor: { name, type: 'agent' }, ip: null, changes: null }] : []),
        ...cash.filter((e) => e.type === 'deposited').slice(-3).map((e) => ({ id: `t-${e.id}`, action: 'agent.cash_deposited', label: 'Cash deposited', at: e.at, actor: { name: 'Priya Raghavan', type: 'admin' }, ip: null, changes: { amount: e.amount, reference: e.reference } })),
      ].sort((a, b) => b.at.localeCompare(a.at)),
      detail: {
        email: null,
        profile: { capacityPerDay: capacity, vehicleType: row.vehicleType, vehicleNumber: row.vehicleType === 'two_wheeler' ? `TS09E${String.fromCharCode(65 + (i % 26))}${4500 + i * 7}` : null, idProofType: i % 3 === 0 ? 'driving_licence' : 'aadhaar', idProofLast4: String(1000 + i * 731).slice(-4), emergencyName: pick(['Lakshmi', 'Ramesh', 'Swathi', 'Venkat', 'Meena']), emergencyRelation: pick(['Spouse', 'Father', 'Mother', 'Brother']), emergencyPhone: `70•••••${String(i + 1).padStart(3, '0')}`, joinedOn: joined, homePincode: pins[0], servicePincodes: pins, services: row.services },
        activeDeliveries: [],
        today: [],
        upcoming: [],
        labs: labsServed,
        cash: summary,
        notes: 0,
      },
    }
  })
}

const db = () => (pool ??= build())
const find = (c: string) => {
  const a = db().find((x) => x.row.code === c)
  if (!a) throw new ApiError('Agent not found', 404)
  return a
}
const summaryOf = (a: Agent): CashSummary => {
  const balance = a.cash.at(-1)?.balance ?? 0
  const deps = a.cash.filter((c) => c.type === 'deposited')
  let left = balance
  let since: string | null = null
  for (let k = a.cash.length - 1; k >= 0 && left > 0; k--) if (a.cash[k].type === 'collected') {
      left -= a.cash[k].amount
      since = a.cash[k].at
    }
  return { cashInHand: balance, collected: a.cash.filter((c) => c.type === 'collected').reduce((s, c) => s + c.amount, 0), deposited: deps.reduce((s, c) => s + c.amount, 0), adjusted: a.cash.filter((c) => c.type === 'adjustment').reduce((s, c) => s + c.amount, 0), lastDepositAt: deps.at(-1)?.at ?? null, heldSince: since }
}
const LIVE_ORDER: AgentLiveState[] = ['on_job', 'on_the_way', 'assigned_today', 'idle', 'off']

function matches(r: FieldAgentRow, f: Record<string, string | undefined>, q?: string) {
  if (f.city && r.city?.toLowerCase() !== f.city.toLowerCase()) return false
  if (f.service && !r.services.includes(f.service as FieldAgentRow['services'][number])) return false
  if (f.status && r.status !== f.status) return false
  if (f.liveState === 'on_duty' ? !['on_job', 'on_the_way', 'assigned_today'].includes(r.liveState) : f.liveState && r.liveState !== f.liveState) return false
  if (f.hasCash === 'true' && !(r.cashInHand > 0)) return false
  if (f.pincode && !r.pincodes.includes(f.pincode)) return false
  if (f.utilisationMin && r.utilisationPct < Number(f.utilisationMin)) return false
  if (f.onTimeBelow && !(r.onTimePct30d !== null && r.onTimePct30d < Number(f.onTimeBelow))) return false
  if (q) {
    const a = db().find((x) => x.row.code === r.code)!
    if (!`${r.name} ${r.code} ${a.mobile}`.toLowerCase().includes(q.toLowerCase())) return false
  }
  return true
}

export const listAgents = (params: ListParams): Promise<Paged<FieldAgentRow>> =>
  respond(() => {
    let rows = db().map((a) => a.row).filter((r) => matches(r, params.filters ?? {}, params.q?.trim()))
    const { key, dir } = params.sort ?? { key: 'liveState', dir: 'asc' as const }
    const val = (r: FieldAgentRow): number | string | null => {
      switch (key) {
        case 'liveState': return LIVE_ORDER.indexOf(r.liveState)
        case 'utilisation': return r.utilisationPct
        case 'onTimePct': return r.onTimePct30d
        case 'collections': return r.collections30d
        case 'codeFailures': return r.codeFailures30d
        case 'lastActiveAt': return r.lastActiveAt
        default: return (r as unknown as Record<string, number | string | null>)[key] ?? null
      }
    }
    const f = dir === 'asc' ? 1 : -1
    rows = [...rows].sort((a, b) => {
      const x = val(a)
      const y = val(b)
      if (x === null || y === null) return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return c * f || a.name.localeCompare(b.name)
    })
    const start = (params.page - 1) * params.pageSize
    return { rows: rows.slice(start, start + params.pageSize), total: rows.length, page: params.page, pageSize: params.pageSize }
  })

export const getAgentStats = (): Promise<AgentStats> =>
  respond(() => {
    const rows = db().map((a) => a.row)
    const states = Object.fromEntries(LIVE_ORDER.map((s) => [s, rows.filter((r) => r.liveState === s).length])) as Record<AgentLiveState, number>
    const all = db().flatMap((a) => a.jobs)
    const today = day(nowMs())
    const t = all.filter((j) => day(Date.parse(j.slotStart)) === today && j.status !== 'cancelled')
    const y = all.filter((j) => day(Date.parse(j.slotStart)) === day(nowMs() - DAY) && j.status !== 'cancelled')
    const m = all.filter((j) => Date.parse(j.slotStart) >= nowMs() - 30 * DAY && Date.parse(j.slotStart) < nowMs() && j.collectedAt)
    const pct = (xs: AgentJob[]) => {
      const c = xs.filter((j) => j.collectedAt)
      return c.length ? Math.round((c.filter((j) => j.onTime).length * 10000) / c.length) / 100 : null
    }
    const capacity = rows.filter((r) => r.status === 'active').reduce((s, r) => s + r.capacity, 0)
    return {
      total: rows.length,
      active: rows.filter((r) => r.status === 'active').length,
      onDutyNow: states.on_job + states.on_the_way + states.assigned_today,
      liveStates: states,
      today: { jobs: t.length, completed: t.filter((j) => j.collectedAt).length, open: t.filter((j) => !j.collectedAt).length, unassigned: 6, onTimePct: pct(t), codeFailures: t.filter((j) => j.codeFailure).length, capacity, utilisationPct: capacity ? Math.round((t.length * 100) / capacity) : null },
      yesterday: { jobs: y.length, completed: y.filter((j) => j.collectedAt).length, onTimePct: pct(y), codeFailures: y.filter((j) => j.codeFailure).length },
      onTimePct30d: pct(m),
      cashInHand: rows.reduce((s, r) => s + r.cashInHand, 0),
      holdingCash: rows.filter((r) => r.cashInHand > 0).length,
      overloaded: rows.filter((r) => r.utilisationPct >= 90).length,
      lowOnTime: rows.filter((r) => r.onTimePct30d !== null && r.onTimePct30d < 80).length,
    }
  })

export const changeAgentMobile = (c: string, mobile: string, _reason: string): Promise<{ code: string; mobile: string }> =>
  respond(() => {
    const a = find(c)
    a.mobile = mobile
    return { code: c, mobile }
  })

export const setAgentPassword = (c: string, password?: string): Promise<AgentLogin> =>
  respond(() => {
    const a = find(c)
    return { username: a.mobile, agentCode: c, password: password || 'Demo-Agent-2026', generated: !password }
  })

export const revealAgentContact = (c: string): Promise<AgentContact> =>
  respond(() => {
    const a = find(c)
    return { mobile: a.mobile, email: a.email, emergencyPhone: a.emergencyPhone }
  })

export const exportAgents = async (params: ListParams): Promise<{ rows: number; name: string }> => {
  const page = await listAgents({ ...params, page: 1, pageSize: 10_000 })
  const head = ['Agent code', 'Name', 'City', 'Status', 'Live state', 'Jobs today', 'Cash in hand (INR)', 'On time (30 days, %)', 'Collections (30 days)']
  const safe = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const lines = [head, ...page.rows.map((r) => [r.code, r.name, r.city, r.status, r.liveState, r.jobsToday, r.cashInHand, r.onTimePct30d, r.collections30d])].map((l) => l.map(safe).join(','))
  const name = `kdc-field-agents-${day(nowMs())}.csv`
  const { saveBlob } = await import('@/lib/api/http')
  saveBlob(new Blob([`﻿${lines.join('\r\n')}\r\n`], { type: 'text/csv' }), name)
  return { rows: page.rows.length, name }
}

function apply(a: Agent, v: Partial<AgentInput> & { status?: 'active' | 'inactive' }) {
  const r = a.row
  const p = a.detail.profile
  if (v.name) r.name = v.name
  if (v.city) r.city = v.city
  if (v.status) {
    r.agentStatus = v.status
    if (r.status !== 'blocked') r.status = v.status
    r.liveState = v.status === 'inactive' ? 'off' : r.currentJob ? r.liveState : 'idle'
  }
  if (v.capacityPerDay) {
    r.capacity = p.capacityPerDay = v.capacityPerDay
    r.utilisationPct = Math.round((r.jobsToday * 100) / v.capacityPerDay)
  }
  if (v.vehicleType !== undefined) r.vehicleType = p.vehicleType = v.vehicleType || null
  if (v.vehicleNumber !== undefined) p.vehicleNumber = v.vehicleNumber.replace(/[\s-]/g, '').toUpperCase() || null
  if (v.idProofType !== undefined) p.idProofType = v.idProofType || null
  if (v.idProofLast4 !== undefined) p.idProofLast4 = v.idProofLast4 || null
  if (v.emergencyName !== undefined) p.emergencyName = v.emergencyName || null
  if (v.emergencyRelation !== undefined) p.emergencyRelation = v.emergencyRelation || null
  if (v.emergencyPhone === null) a.emergencyPhone = p.emergencyPhone = null
  else if (v.emergencyPhone) {
    a.emergencyPhone = v.emergencyPhone
    p.emergencyPhone = `${v.emergencyPhone.slice(0, 2)}•••••${v.emergencyPhone.slice(-3)}`
  }
  if (v.joinedOn !== undefined) r.joinedOn = p.joinedOn = v.joinedOn || null
  if (v.homePincode !== undefined) p.homePincode = v.homePincode || null
  if (v.servicePincodes) r.pincodes = p.servicePincodes = [...new Set(v.servicePincodes)].sort()
  if (v.services?.length) r.services = p.services = [...new Set(v.services)]
  a.timeline.unshift({ id: `t-${Date.now()}`, action: v.status ? (v.status === 'inactive' ? 'agent.deactivated' : 'agent.activated') : 'agent.updated', label: v.status ? (v.status === 'inactive' ? 'Deactivated' : 'Activated') : 'Details changed', at: new Date(nowMs()).toISOString(), actor: { name: 'You', type: 'admin' }, ip: null, changes: { after: v } })
}

export const bulkAgents = (codes: string[], action: 'activate' | 'deactivate' | 'set_capacity', opts: { reason?: string; value?: number } = {}): Promise<AgentBulkResult> =>
  respond(() => {
    const out: AgentBulkResult = { done: [], failed: [] }
    for (const c of codes) {
      const a = db().find((x) => x.row.code === c)
      if (!a) out.failed.push({ code: c, message: 'No such agent' })
      else if (action === 'activate' && a.row.agentStatus === 'active') out.failed.push({ code: c, message: 'Already active' })
      else if (action === 'activate' && a.row.status === 'blocked') out.failed.push({ code: c, message: 'The account is blocked: unblock it under Admin users first' })
      else if (action === 'deactivate' && a.row.agentStatus === 'inactive') out.failed.push({ code: c, message: 'Already inactive' })
      else {
        apply(a, action === 'set_capacity' ? { capacityPerDay: opts.value } : { status: action === 'activate' ? 'active' : 'inactive' })
        out.done.push(c)
      }
    }
    return out
  })

export const getFieldAgent = (c: string): Promise<FieldAgentDetail> =>
  respond(() => {
    const a = find(c)
    const now = nowMs()
    const today = day(now)
    const ahead = a.jobs.filter((j) => j.slotStart >= iso(at(today, '00:00')) && j.status !== 'cancelled')
    return { ...a.row, ...a.detail, today: ahead.filter((j) => day(Date.parse(j.slotStart)) === today), upcoming: ahead.filter((j) => day(Date.parse(j.slotStart)) !== today), cash: summaryOf(a), notes: a.notes.length, activeDeliveries: a.deliveries.filter((d) => d.outcome === 'out' && d.current) }
  })

export const updateFieldAgent = async (c: string, v: Partial<AgentInput>) => {
  await respond(() => apply(find(c), v))
  return getFieldAgent(c)
}

export const registerFieldAgent = (v: AgentInput): Promise<{ code: string }> =>
  respond(() => {
    if (db().some((a) => a.mobile === v.mobile)) throw new ApiError('An agent with this mobile or email already exists', 409)
    const now = nowMs()
    const c = code()
    codeSeq++
    const row: FieldAgentRow = { code: c, name: v.name, city: v.city, status: 'active', agentStatus: 'active', mobile: `${v.mobile!.slice(0, 2)}•••••${v.mobile!.slice(-3)}`, contactMasked: true, liveState: 'idle', currentJob: null, jobsToday: 0, openToday: 0, completedToday: 0, capacity: v.capacityPerDay || 8, utilisationPct: 0, cashInHand: 0, collections30d: 0, onTimePct30d: null, codeFailures30d: 0, rejectedRatePct30d: null, lastActiveAt: null, labsServed: 0, pincodes: [...v.servicePincodes].sort(), vehicleType: v.vehicleType || null, joinedOn: v.joinedOn || null, createdAt: iso(now), services: v.services?.length ? [...new Set(v.services)] : ['sample_collection'], deliveries: { active: 0, delivered30d: 0, failed30d: 0, failedPct30d: null } }
    db().push({
      row,
      mobile: v.mobile!,
      email: v.email || null,
      emergencyPhone: v.emergencyPhone || null,
      jobs: [],
      cash: [],
      deliveries: [],
      notes: [],
      timeline: [{ id: `t-new-${codeSeq}`, action: 'agent.created', label: 'Registered by staff', at: iso(now), actor: { name: 'You', type: 'admin' }, ip: null, changes: { name: v.name } }],
      detail: { email: v.email || null, profile: { capacityPerDay: row.capacity, vehicleType: row.vehicleType, vehicleNumber: v.vehicleNumber || null, idProofType: v.idProofType || null, idProofLast4: v.idProofLast4 || null, emergencyName: v.emergencyName || null, emergencyRelation: v.emergencyRelation || null, emergencyPhone: v.emergencyPhone ? `${v.emergencyPhone.slice(0, 2)}•••••${v.emergencyPhone.slice(-3)}` : null, joinedOn: row.joinedOn, homePincode: v.homePincode || null, servicePincodes: row.pincodes, services: row.services }, activeDeliveries: [], today: [], upcoming: [], labs: [], cash: { cashInHand: 0, collected: 0, deposited: 0, adjusted: 0, lastDepositAt: null, heldSince: null }, notes: 0 },
    })
    return { code: c }
  })

export const setAgentStatus = async (c: string, status: 'active' | 'inactive', reason?: string) => {
  await respond(() => apply(find(c), { status }))
  void reason
  return getFieldAgent(c)
}

export const listAgentJobs = (c: string, page: number, outcome?: AgentJobOutcome | ''): Promise<Paged<AgentJob>> =>
  respond(() => {
    const start = iso(at(day(nowMs()), '00:00'))
    const rows = find(c).jobs.filter((j) => j.slotStart < start && (!outcome || j.outcome === outcome)).reverse()
    return { rows: rows.slice((page - 1) * 20, page * 20), total: rows.length, page, pageSize: 20 }
  })

export const getAgentPerformance = (c: string): Promise<AgentWeek[]> =>
  respond(() => {
    const a = find(c)
    const now = nowMs()
    const today = day(now)
    const wd = new Date(`${today}T12:00:00+05:30`).getUTCDay()
    const monday = Date.parse(`${today}T00:00:00+05:30`) - ((wd + 6) % 7) * DAY
    return Array.from({ length: 12 }, (_, k) => {
      const from = monday - (11 - k) * 7 * DAY
      const js = a.jobs.filter((j) => Date.parse(j.slotStart) >= from && Date.parse(j.slotStart) < from + 7 * DAY && Date.parse(j.slotStart) < now)
      const done = js.filter((j) => j.collectedAt)
      const onTime = done.filter((j) => j.onTime).length
      return {
        weekStart: day(from + DAY / 2),
        jobs: js.filter((j) => j.status !== 'cancelled').length,
        collections: done.length,
        onTime,
        late: done.length - onTime,
        cancelled: js.filter((j) => j.status === 'cancelled').length,
        codeFailures: js.filter((j) => j.codeFailure).length,
        rejected: 0,
        cashCollected: a.cash.filter((e) => e.type === 'collected' && Date.parse(e.at) >= from && Date.parse(e.at) < from + 7 * DAY).reduce((s, e) => s + e.amount, 0),
        onTimePct: done.length ? Math.round((onTime * 10000) / done.length) / 100 : null,
      }
    })
  })

export const listAgentDeliveries = (c: string, page: number, outcome?: DeliveryOutcome | ''): Promise<Paged<AgentDelivery>> =>
  respond(() => {
    const rows = find(c).deliveries.filter((d) => !outcome || d.outcome === outcome)
    return { rows: rows.slice((page - 1) * 20, page * 20), total: rows.length, page, pageSize: 20 }
  })

const ledger = (a: Agent, page: number) => {
  const newest = [...a.cash].reverse()
  return { rows: newest.slice((page - 1) * 25, page * 25), total: newest.length, page, pageSize: 25, summary: summaryOf(a) }
}
export const getAgentCash = (c: string, page: number) => respond(() => ledger(find(c), page))

function move(a: Agent, type: 'deposited' | 'adjustment', amount: number, reference: string | null, note: string | null) {
  const balance = (a.cash.at(-1)?.balance ?? 0) + (type === 'deposited' ? -amount : amount)
  a.cash.push({ id: `e-${Date.now()}`, type, amount, delta: type === 'deposited' ? -amount : amount, balance, at: iso(nowMs()), bookingCode: null, orderCode: null, reference, note, by: 'You' })
  a.row.cashInHand = balance
  a.timeline.unshift({ id: `t-${Date.now()}`, action: type === 'deposited' ? 'agent.cash_deposited' : 'agent.cash_adjusted', label: type === 'deposited' ? 'Cash deposited' : 'Cash adjusted', at: iso(nowMs()), actor: { name: 'You', type: 'admin' }, ip: null, changes: { amount, reference, note } })
}
export const depositAgentCash = (c: string, body: { amount: number; reference: string; note?: string }) =>
  respond(() => {
    const a = find(c)
    const inHand = a.cash.at(-1)?.balance ?? 0
    if (body.amount > inHand) throw new ApiError('Check the amount', 422, { amount: [inHand > 0 ? `At most the cash in hand (₹${inHand})` : 'This agent holds no cash'] })
    move(a, 'deposited', body.amount, body.reference, body.note || null)
    return ledger(a, 1)
  })
export const adjustAgentCash = (c: string, body: { amount: number; note: string }) =>
  respond(() => {
    const a = find(c)
    const inHand = a.cash.at(-1)?.balance ?? 0
    if (inHand + body.amount < 0) throw new ApiError('Check the amount', 422, { amount: [`The cash in hand is ₹${inHand}`] })
    move(a, 'adjustment', body.amount, null, body.note)
    return ledger(a, 1)
  })

export const getAgentTimeline = (c: string, page: number): Promise<Paged<AgentTimelineEntry>> =>
  respond(() => {
    const t = find(c).timeline
    return { rows: t.slice((page - 1) * 25, page * 25), total: t.length, page, pageSize: 25 }
  })

export const listAgentNotes = (c: string) => respond(() => [...find(c).notes].sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.createdAt.localeCompare(x.createdAt)))
export const addAgentNote = (c: string, body: string, pinned: boolean) =>
  respond(() => {
    const n: AgentNote = { id: `n-${Date.now()}`, body, pinned, author: 'You', createdAt: iso(nowMs()) }
    find(c).notes.push(n)
    return n
  })
export const setAgentNotePinned = (c: string, id: string, pinned: boolean) =>
  respond(() => {
    const n = find(c).notes.find((x) => x.id === id)
    if (!n) throw new ApiError('Note not found', 404)
    n.pinned = pinned
    return n
  })

const DEMO_AREAS: ServiceArea[] = [
  { pincode: '500034', areas: ['Banjara Hills'], bookings30d: 18, agentsCovering: 1 },
  { pincode: '500033', areas: ['Jubilee Hills'], bookings30d: 12, agentsCovering: 0 },
  { pincode: '500049', areas: ['Miyapur'], bookings30d: 9, agentsCovering: 0 },
  { pincode: '500081', areas: ['Madhapur', 'HITEC City'], bookings30d: 6, agentsCovering: 2 },
]
export const listServiceAreas = (_city: string, q = '') =>
  respond(() => DEMO_AREAS.filter((a) => !q.trim() || a.pincode.includes(q.trim()) || a.areas.some((n) => n.toLowerCase().includes(q.trim().toLowerCase()))))
