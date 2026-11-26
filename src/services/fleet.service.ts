/**
 * Admin → Pharmacy orders: give an order to a KDC+ delivery agent (docs/delivery-fleet-api.md).
 * Live only (the demo has no fleet): candidates come from the agents roster
 * (`service=medicine_delivery`, the pharmacy's city), dispatch is
 * POST /admin/pharmacy/orders/:code/dispatch {fleetAgentCode} — packed → out, failed → out
 * again, out → reassign. The server checks eligibility again (city, pincodes, status).
 */
import { api } from '@/lib/api/http'
import type { Paged, PharmacyOrder } from '@/types'
import { getPharmacy } from './pharmacy.service'
import { toOrder, type AdminPharmacyOrder, type OrderRow } from './live/pharmacy.service'
import type { AgentVehicle } from './agents.types'

export interface FleetCandidate {
  code: string
  name: string
  city: string | null
  vehicleType: AgentVehicle | null
  /** Medicine orders out with them now (any pharmacy). */
  outNow: number
  /** Lab jobs today, and how many are still open. */
  labJobsToday: number
  openLabJobs: number
  cashInHand: number
  /** Empty: the whole city. */
  pincodes: string[]
  /** Their pincodes include the pharmacy's or the drop pincode (or they cover the whole city). */
  covers: boolean
  status: 'active' | 'inactive' | 'blocked'
}

type RosterRow = {
  code: string
  name: string
  city: string | null
  vehicleType: AgentVehicle | null
  displayStatus: FleetCandidate['status']
  jobsToday: number
  openToday: number
  cashInHand: number
  pincodes: string[]
  deliveries?: { active: number }
}

/** The 6-digit pincode at the end of a flattened address. */
export const pincodeIn = (address: string | null | undefined) => (address?.match(/\b[1-9]\d{5}\b/g) ?? []).at(-1) ?? null

/** Active delivery agents in the pharmacy's city, least busy first; `city` and pincodes come from the pharmacy. */
export async function listFleetCandidates(order: PharmacyOrder): Promise<{ city: string | null; pharmacyPincode: string | null; dropPincode: string | null; rows: FleetCandidate[] }> {
  const pharmacy = order.pharmacyId ? await getPharmacy(order.pharmacyId).catch(() => null) : null
  const city = pharmacy?.city ?? null
  const pharmacyPincode = pharmacy?.pincode ?? null
  const dropPincode = pincodeIn(order.address)
  const page = await api.get<Paged<RosterRow>>('/admin/agents/roster', { service: 'medicine_delivery', status: 'active', ...(city ? { city } : {}), page: 1, limit: 100 })
  const rows = page.rows
    .map((r): FleetCandidate => ({
      code: r.code,
      name: r.name,
      city: r.city,
      vehicleType: r.vehicleType,
      outNow: Number(r.deliveries?.active ?? 0),
      labJobsToday: Number(r.jobsToday ?? 0),
      openLabJobs: Number(r.openToday ?? 0),
      cashInHand: Number(r.cashInHand ?? 0),
      pincodes: r.pincodes ?? [],
      covers: !r.pincodes?.length || [pharmacyPincode, dropPincode].some((p) => p && r.pincodes.includes(p)),
      status: r.displayStatus,
    }))
    .sort((a, b) => Number(b.covers) - Number(a.covers) || a.outNow - b.outNow || a.openLabJobs - b.openLabJobs || a.name.localeCompare(b.name))
  return { city, pharmacyPincode, dropPincode, rows }
}

/** POST /admin/pharmacy/orders/:code/dispatch (pharmacy.edit): give (or reassign) the order to a KDC+ delivery agent. */
export async function dispatchToFleetAgent(orderCode: string, fleetAgentCode: string): Promise<AdminPharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(orderCode)}/dispatch`, { fleetAgentCode }))
}
