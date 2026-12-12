import type { InviteOutcome, IssuedCredentials, ListParams, OrderStatus, Paged, Pharmacy, PharmacyStaff, PharmacyStaffAccessInput, PharmacyStaffInput, PharmacyStaffProfile } from '@/types'
import type { InventoryRow, Movement } from '../portal/inventory'
import { nowIso } from '@/lib/clock'
import { ApiError, audit, byId, commit, db, nextId, query, respond } from './core'
import { ALL_PERMISSIONS, normalise, presetOf, type PharmacyPermission } from '@/features/pharmacy-portal/permissions'

const FLOW: OrderStatus[] = ['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivered']
export const nextOrderStatus = (s: OrderStatus): OrderStatus | null => {
  const i = FLOW.indexOf(s)
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null
}

/** GET /v1/pharmacy/orders */
export const listOrders = (params: ListParams) =>
  respond(() => query(db().orders, params, {
    search: ['id', 'patientName', 'pharmacyName'],
    filter: { rx: (r, v) => (v === 'pending' ? r.rxRequired && !r.rxVerified : r.rxRequired === (v === 'required')) },
  }))

/** GET /v1/pharmacy/stats */
export const getPharmacyStats = () =>
  respond(() => {
    const { orders, pharmacies } = db()
    return {
      active: orders.filter((o) => ['placed', 'confirmed', 'packed', 'out_for_delivery'].includes(o.status)).length,
      rxPending: orders.filter((o) => o.rxRequired && !o.rxVerified).length,
      delivered: orders.filter((o) => o.status === 'delivered').length,
      partners: pharmacies.filter((p) => p.status === 'active').length,
      // Wave 2 queues: the demo has no SLA or declines.
      handedBack: 0,
      late: 0,
      unassigned: orders.filter((o) => ['placed', 'confirmed'].includes(o.status) && !o.pharmacyId).length,
    }
  })

/** POST /v1/pharmacy/orders/:id/advance */
/** `details`: live only (the partner pharmacy when confirming, the rider when sending out); the demo assigns them itself. */
export const advanceOrder = (id: string, details: { pharmacyCode?: string; riderName?: string; riderMobile?: string; otp?: string } = {}) =>
  respond(() => {
    void details
    const row = byId(db().orders, id)
    if (row.rxRequired && !row.rxVerified) throw new ApiError('Verify the prescription before moving this order on.', 422)
    const next = nextOrderStatus(row.status)
    if (!next) throw new ApiError('This order cannot move any further.', 409)
    row.status = next
    if (next === 'out_for_delivery') row.rider = row.rider ?? 'Suresh K.'
    commit('orders')
    audit(`Moved order to ${next}`, id)
    return row
  })

/** GET /v1/pharmacy/orders/:id (the demo has no tax snapshots or batches). */
export const getOrder = (id: string) => respond(() => ({ ...byId(db().orders, id) }))

export const revealOrderPatientContact = (id: string) =>
  respond(() => {
    const o = byId(db().orders, id)
    audit('Revealed the patient mobile', id)
    return { name: o.patientName as string | null, mobile: o.patientMobile ?? null }
  })

/** Partner stock lives only on the KDC+ server; the demo shows that instead of made-up batches. */
export const listPartnerInventory = (code: string, params: ListParams): Promise<Paged<InventoryRow>> => respond(() => ({ rows: [], total: 0, page: params.page, pageSize: params.pageSize }))
export const listPartnerMovements = (code: string, params: ListParams): Promise<Paged<Movement>> => respond(() => ({ rows: [], total: 0, page: params.page, pageSize: params.pageSize }))

/** POST /v1/pharmacy/orders/:id/assign */
export const assignOrder = (id: string, pharmacyCode: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.orders, id)
    const store = byId(d.pharmacies, pharmacyCode)
    if (!['placed', 'confirmed', 'packed'].includes(row.status)) throw new ApiError('Only open orders can be assigned.', 409)
    row.pharmacyId = store.id
    row.pharmacyName = store.name
    commit('orders')
    audit(`Assigned order to ${store.name}`, id)
    return row
  })

/** POST /v1/pharmacy/orders/:id/verify-prescription */
export const verifyPrescription = (id: string) =>
  respond(() => {
    const row = byId(db().orders, id)
    row.rxVerified = true
    commit('orders')
    audit('Verified prescription', id)
    return row
  })

/** POST /v1/pharmacy/orders/:id/cancel */
export const cancelOrder = (id: string, reason: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.orders, id)
    row.status = 'cancelled'
    row.cancelReason = reason
    const tx = d.transactions.find((t) => t.ref === id && t.status === 'paid')
    if (tx) Object.assign(tx, { status: 'refunded', refundedAt: nowIso(), refundReason: reason })
    commit('orders', 'transactions')
    audit('Cancelled order', id)
    return row
  })

/** GET /v1/pharmacy/partners */
export const listPharmacies = (params: ListParams) =>
  respond(() => query(db().pharmacies, params, { search: ['id', 'name', 'city', 'licence', 'gstin'] }))

/**
 * Wave 3 store settings on a partner (live only; the demo's partners have none of them).
 * `lat`/`lng`: the map position (pickup card); `requirePharmacistReg`: Rx verification needs a
 * registered pharmacist; the pause and compliance hold are read-only here (Settings tab).
 */
export interface PartnerWave3 {
  email?: string | null
  lat?: number | null
  lng?: number | null
  requirePharmacistReg?: boolean
  acceptingOrders?: boolean
  pausedUntil?: string | null
  pauseReason?: string | null
  complianceHoldAt?: string | null
  complianceHoldReason?: string | null
  /** No commission of its own: the platform default applies (commissionPct is then 0). */
  commissionDefault?: boolean
}
export type PartnerPharmacy = Pharmacy & PartnerWave3

export type PharmacyInput = Omit<Pharmacy, 'id' | 'rating'> & Pick<PartnerWave3, 'email' | 'lat' | 'lng' | 'requirePharmacistReg'>
/** GET /v1/pharmacy/partners/:id */
export const getPharmacy = (id: string) => respond((): PartnerPharmacy => byId(db().pharmacies, id))


/** POST /v1/pharmacy/partners */
export const createPharmacy = (input: PharmacyInput) =>
  respond(() => {
    const d = db()
    const row: Pharmacy = { ...input, id: nextId('KDC-PS-', d.pharmacies), rating: 4.5 }
    d.pharmacies.unshift(row)
    commit('pharmacies')
    audit('Added pharmacy partner', row.id)
    return row
  })

/** PATCH /v1/pharmacy/partners/:id */
export const updatePharmacy = (id: string, input: Partial<PharmacyInput>) =>
  respond(() => {
    const row = byId(db().pharmacies, id)
    Object.assign(row, input)
    commit('pharmacies')
    audit('Updated pharmacy partner', id)
    return row
  })

/** The short "Onboard a pharmacy" form: KDC+ creates the store and its owner's login; the pharmacy enters the rest. */
export interface OnboardInput {
  name: string
  city?: string
  /** Blank (null): the platform default. */
  commissionPct?: number | null
  owner: { name: string; email: string; mobile?: string }
  /** Left out: the server generates one. */
  password?: string
}

export interface OnboardResult {
  pharmacy: PartnerPharmacy
  owner: PharmacyStaff
  credentials: IssuedCredentials
}

/** Demo: sign-in logins need the KDC+ server (as for createPharmacyLogin). */
export const onboardPharmacy = (input: OnboardInput) =>
  respond((): OnboardResult => {
    void input
    throw new ApiError('Onboarding a pharmacy creates a sign-in login, which needs the KDC+ server.', 422)
  })

/** Demo: in review → active. */
export const approveOnboarding = (code: string, note?: string) =>
  respond((): PartnerPharmacy => {
    const row = byId(db().pharmacies, code) as PartnerPharmacy
    if (row.status !== 'in_review') throw new ApiError('Only a pharmacy waiting for review can be approved.', 409)
    Object.assign(row, { status: 'active', approvedAt: nowIso(), onboardingNote: note?.trim() || null })
    commit('pharmacies')
    audit('Approved pharmacy onboarding', code)
    return row
  })

/** Demo: back to onboarding with KDC+'s note. */
export const requestOnboardingChanges = (code: string, note: string) =>
  respond((): PartnerPharmacy => {
    const row = byId(db().pharmacies, code) as PartnerPharmacy
    if (note.trim().length < 3) throw new ApiError('Tell the pharmacy what to change.', 422, { note: ['At least 3 characters.'] })
    Object.assign(row, { status: 'onboarding', onboardingNote: note.trim() })
    commit('pharmacies')
    audit('Asked the pharmacy for onboarding changes', code)
    return row
  })

/** Demo: pharmacy people live in memory only (the demo has no pharmacy sign-in). */
const staffByStore = new Map<string, PharmacyStaff[]>()

/** GET /v1/pharmacy/partners/:id/staff */
export const listPharmacyStaff = (code: string) =>
  respond(() => {
    byId(db().pharmacies, code)
    return [...(staffByStore.get(code) ?? [])]
  })

/** POST /v1/pharmacy/partners/:id/staff */
export const invitePharmacyStaff = (code: string, input: PharmacyStaffInput) =>
  respond(() => {
    byId(db().pharmacies, code)
    const rows = staffByStore.get(code) ?? []
    if (rows.some((r) => r.email.toLowerCase() === input.email.toLowerCase())) throw new ApiError('Someone with this email is already on the team.', 422)
    const custom = input.role === 'employee' && Boolean(input.permissions)
    const preset = input.role === 'owner' ? null : presetOf(input.preset).key
    const permissions = input.role === 'owner' ? ALL_PERMISSIONS : input.permissions ? normalise(input.permissions) : presetOf(preset).permissions
    rows.push({
      id: `${code}-${rows.length + 1}`,
      name: input.name,
      email: input.email.toLowerCase(),
      mobile: input.mobile ?? null,
      role: input.role,
      status: 'pending',
      lastLoginAt: null,
      createdAt: nowIso(),
      permissions,
      customPermissions: custom,
      preset,
      designation: input.role === 'owner' ? 'owner' : (input.designation ?? null),
      pharmacistRegNo: input.pharmacistRegNo ?? null,
      regCouncil: input.regCouncil ?? null,
      regValidUntil: input.regValidUntil ?? null,
    })
    staffByStore.set(code, rows)
    audit(`Invited pharmacy ${input.role} ${input.email}`, code)
    return null as InviteOutcome | null
  })

/** Demo: invitation links need the KDC+ server. */
export const resendPharmacyInvite = (code: string, id: string, shareLink: boolean) =>
  respond((): InviteOutcome | null => {
    staffOf(code, id)
    throw new ApiError(shareLink ? 'Invitation links need the KDC+ server.' : 'Invitation emails need the KDC+ server.', 422)
  })

export const createPharmacyLogin = (code: string, input: PharmacyStaffInput & { password?: string }) =>
  respond((): IssuedCredentials => {
    byId(db().pharmacies, code)
    void input
    throw new ApiError('Creating sign-in logins needs the KDC+ server.', 422)
  })

export const resetPharmacyLogin = (code: string, id: string, password?: string) =>
  respond((): IssuedCredentials => {
    staffOf(code, id)
    void password
    throw new ApiError('Resetting passwords needs the KDC+ server.', 422)
  })

export const revokePharmacyInvite = (code: string, id: string): Promise<void> => respond(() => void staffOf(code, id))

export const setPharmacyStaffBlocked = (code: string, id: string, blocked: boolean, reason?: string): Promise<void> =>
  respond(() => {
    const r = staffOf(code, id)
    r.status = blocked ? 'blocked' : 'active'
    audit(`${blocked ? 'Disabled' : 'Enabled'} pharmacy account ${r.email}${reason ? `: ${reason}` : ''}`, code)
  })

export const signOutPharmacyStaff = (code: string, id: string): Promise<void> => respond(() => void staffOf(code, id))

/** PUT /admin/pharmacies/:code/staff/:id/access {preset?, permissions | null (the preset's defaults)}. */
export const setPharmacyStaffAccess = (code: string, id: string, input: PharmacyStaffAccessInput) =>
  respond((): PharmacyStaff => {
    const r = staffOf(code, id)
    if (r.role === 'owner') throw new ApiError('The pharmacy owner always has every permission.', 403)
    const unknown = (input.permissions ?? []).filter((s) => !ALL_PERMISSIONS.includes(s as PharmacyPermission))
    if (unknown.length) throw new ApiError(`Unknown permission: ${unknown.join(', ')}`, 422)
    r.preset = presetOf(input.preset ?? r.preset).key
    r.permissions = input.permissions ? normalise(input.permissions) : presetOf(r.preset).permissions
    r.customPermissions = Boolean(input.permissions)
    audit(`Changed portal access of ${r.email}`, code)
    return { ...r }
  })

/** Demo: the old coarse permissions need the KDC+ server to translate; null resets to the standard preset. */
export const setPharmacyStaffPermissions = (code: string, id: string, permissions: string[] | null) =>
  permissions === null ? setPharmacyStaffAccess(code, id, { preset: 'staff', permissions: null }) : respond((): PharmacyStaff => { throw new ApiError('Old-style permissions need the KDC+ server.', 422) })

/** PATCH /admin/pharmacies/:code/staff/:id/profile */
export const updatePharmacyStaffProfile = (code: string, id: string, profile: PharmacyStaffProfile) =>
  respond((): PharmacyStaff => {
    const r = staffOf(code, id)
    Object.assign(r, Object.fromEntries(Object.entries(profile).filter(([, v]) => v !== undefined)))
    audit(`Updated the profile of ${r.email}`, code)
    return { ...r }
  })

function staffOf(code: string, id: string): PharmacyStaff {
  const r = (staffByStore.get(code) ?? []).find((s) => s.id === id)
  if (!r) throw new ApiError('Staff member not found', 404)
  return r
}
