/** Pharmacy people as the backend lists them (portal and admin), mapped for the panel. */
import type { InviteOutcome, PharmacyStaff, PharmacyStaffInput } from '@/types'
import { ALL_PERMISSIONS, DEFAULT_PRESET, EMPLOYEE_DEFAULTS } from '@/features/pharmacy-portal/permissions'

export interface StaffRow {
  id: number | string
  name: string | null
  email: string
  mobile: string | null
  role?: string | null
  status: string
  lastLoginAt: string | null
  createdAt: string | null
  invitedBy?: { id: number; name: string | null } | null
  invite?: PharmacyStaff['invite']
  permissions?: string[]
  customPermissions?: boolean
  customAccess?: boolean
  preset?: string | null
  designation?: string | null
  pharmacistRegNo?: string | null
  regCouncil?: string | null
  regValidUntil?: string | null
}

export const toStaff = (r: StaffRow): PharmacyStaff => ({
  id: String(r.id),
  name: r.name ?? r.email,
  email: r.email,
  mobile: r.mobile ?? null,
  role: r.role === 'owner' ? 'owner' : 'employee',
  status: r.status,
  lastLoginAt: r.lastLoginAt ?? null,
  createdAt: r.createdAt ?? null,
  invitedBy: r.invitedBy ? (r.invitedBy.name ?? 'KDC+') : null,
  invite: r.invite ?? null,
  // A server without per-person permissions: owners everything, staff the defaults.
  permissions: r.permissions ?? (r.role === 'owner' ? ALL_PERMISSIONS : EMPLOYEE_DEFAULTS),
  customPermissions: Boolean(r.customAccess ?? r.customPermissions),
  preset: r.role === 'owner' ? null : (r.preset ?? (r.customAccess || r.customPermissions ? null : DEFAULT_PRESET)),
  designation: r.designation ?? (r.role === 'owner' ? 'owner' : null),
  pharmacistRegNo: r.pharmacistRegNo ?? null,
  regCouncil: r.regCouncil ?? null,
  regValidUntil: r.regValidUntil ?? null,
})

/** The invite body's employee fields: preset, custom permissions and profile (empty ones left out). */
export const inviteExtras = (input: Pick<PharmacyStaffInput, 'role' | 'preset' | 'permissions' | 'designation' | 'pharmacistRegNo' | 'regCouncil' | 'regValidUntil'>) => ({
  ...(input.role === 'employee' && input.preset ? { preset: input.preset } : {}),
  ...(input.role === 'employee' && input.permissions ? { permissions: input.permissions } : {}),
  ...(input.designation ? { designation: input.designation } : {}),
  ...(input.pharmacistRegNo ? { pharmacistRegNo: input.pharmacistRegNo } : {}),
  ...(input.regCouncil ? { regCouncil: input.regCouncil } : {}),
  ...(input.regValidUntil ? { regValidUntil: input.regValidUntil } : {}),
})

/** The invitation part of an invite or resend reply, with the link made absolute for this panel. */
export function toOutcome(r: InviteOutcome | null | undefined): InviteOutcome | null {
  if (!r) return null
  const link = r.link && typeof window !== 'undefined' ? new URL(r.link, window.location.origin).toString() : r.link
  return { ...r, link }
}

/** A list, or a page of one: either way, the rows. */
export const rowsOf = <T,>(r: T[] | { rows: T[] }): T[] => (Array.isArray(r) ? r : (r?.rows ?? []))
