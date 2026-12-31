// KDC+'s own Pharmacy Employee logins, managed by a Pharmacy Admin (pharmacy_team.edit). Live only.
import { api } from '@/lib/api/http'
import type { InvitationOutcome } from '@/services/adminUsers.service'

export interface PharmacyEmployee {
  id: number
  name: string | null
  email: string | null
  mobile: string | null
  status: 'pending' | 'active' | 'blocked' | 'deactivated'
  lastLoginAt: string | null
  /** False: KDC+'s admins look after this login. */
  manageable: boolean
}

const TEAM = '/admin/pharmacy/team'
export const listPharmacyEmployees = () => api.get<PharmacyEmployee[]>(TEAM)
export const addPharmacyEmployee = (body: { name: string; email: string; mobile: string; password?: string }) => api.post<PharmacyEmployee & { invitation: InvitationOutcome | null }>(TEAM, body)
export const updatePharmacyEmployee = (id: number, body: { name: string; mobile: string }) => api.patch<PharmacyEmployee>(`${TEAM}/${id}`, body)
export const disablePharmacyEmployee = (id: number, reason: string) => api.post(`${TEAM}/${id}/block`, { reason })
export const enablePharmacyEmployee = (id: number) => api.post(`${TEAM}/${id}/activate`)
export const resendPharmacyInvite = (id: number) => api.post<InvitationOutcome>(`${TEAM}/${id}/resend-invite`)
