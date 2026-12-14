/** Labs → Field agents (the dispatch and workforce board). Shared by the live and demo services. */

export type AgentLiveState = 'on_job' | 'on_the_way' | 'assigned_today' | 'idle' | 'off'
/** One status per agent: blocked is the account (Admin users), else the agent status. */
export type AgentStatus = 'active' | 'inactive' | 'blocked'
export type AgentVehicle = 'two_wheeler' | 'four_wheeler' | 'bicycle' | 'public_transport' | 'none'
export type AgentIdProof = 'aadhaar' | 'pan' | 'driving_licence' | 'voter_id' | 'passport'
export type AgentJobOutcome = 'collected' | 'late' | 'cancelled' | 'missed' | 'in_progress' | 'upcoming'
/** Skills (`field_agents.services`): home sample collection and/or KDC+ medicine delivery (docs/delivery-fleet-api.md). */
export type AgentService = 'sample_collection' | 'medicine_delivery'
export const AGENT_SERVICES: AgentService[] = ['sample_collection', 'medicine_delivery']
export const SERVICE_LABEL: Record<AgentService, string> = { sample_collection: 'Sample collection', medicine_delivery: 'Medicine delivery' }
/** Agents saved before skills existed have none recorded: they collect samples. */
export const servicesOf = (s: readonly string[] | null | undefined): AgentService[] => {
  const v = (s ?? []).filter((x): x is AgentService => (AGENT_SERVICES as string[]).includes(x))
  return v.length ? v : ['sample_collection']
}
export type DeliveryOutcome = 'out' | 'delivered' | 'failed'
export const DELIVERY_OUTCOME_LABEL: Record<DeliveryOutcome, string> = { out: 'Out now', delivered: 'Delivered', failed: 'Failed' }

/** Medicine deliveries over the last 30 days (attempts ended), and those out now. */
export interface AgentDeliveryStats {
  active: number
  delivered30d: number
  failed30d: number
  failedPct30d: number | null
}

/** One delivery attempt the agent rode (GET /admin/agents/:code/deliveries). */
export interface AgentDelivery {
  orderCode: string
  attempt: number
  pharmacy: { code: string; name: string } | null
  /** The order's status now. */
  status: string
  /** This attempt's outcome. */
  outcome: DeliveryOutcome
  failureReason: string | null
  note: string | null
  /** Still theirs (not reassigned). */
  current: boolean
  dispatchedAt: string | null
  pickedUpAt: string | null
  endedAt: string | null
  slot: string | null
  locality: string | null
  paymentMethod: string | null
  amount: number
  cashCollectedPaise: number | null
}

export const LIVE_STATE_LABEL: Record<AgentLiveState, string> = {
  on_job: 'Collecting',
  on_the_way: 'On the way',
  assigned_today: 'Assigned today',
  idle: 'Idle',
  off: 'Off duty',
}
export const VEHICLE_LABEL: Record<AgentVehicle, string> = { two_wheeler: 'Two-wheeler', four_wheeler: 'Car', bicycle: 'Bicycle', public_transport: 'Public transport', none: 'None' }
export const ID_PROOF_LABEL: Record<AgentIdProof, string> = { aadhaar: 'Aadhaar', pan: 'PAN', driving_licence: 'Driving licence', voter_id: 'Voter ID', passport: 'Passport' }
export const OUTCOME_LABEL: Record<AgentJobOutcome, string> = { collected: 'On time', late: 'Late', cancelled: 'Cancelled', missed: 'Missed', in_progress: 'In progress', upcoming: 'Upcoming' }

export interface AgentCurrentJob {
  code: string
  status: string
  slotStart: string
  slot: string
  locality: string | null
}

export interface FieldAgentRow {
  code: string
  name: string
  city: string | null
  status: AgentStatus
  /** The agent status alone (assignable or not), whatever the account. */
  agentStatus: 'active' | 'inactive'
  mobile: string | null
  contactMasked: boolean
  liveState: AgentLiveState
  currentJob: AgentCurrentJob | null
  jobsToday: number
  openToday: number
  completedToday: number
  capacity: number
  utilisationPct: number
  cashInHand: number
  collections30d: number
  onTimePct30d: number | null
  codeFailures30d: number
  rejectedRatePct30d: number | null
  lastActiveAt: string | null
  labsServed: number
  pincodes: string[]
  vehicleType: AgentVehicle | null
  joinedOn: string | null
  createdAt: string
  services: AgentService[]
  deliveries: AgentDeliveryStats
}

export interface AgentStats {
  total: number
  active: number
  onDutyNow: number
  liveStates: Record<AgentLiveState, number>
  today: { jobs: number; completed: number; open: number; unassigned: number; onTimePct: number | null; codeFailures: number; capacity: number; utilisationPct: number | null }
  yesterday: { jobs: number; completed: number; onTimePct: number | null; codeFailures: number }
  onTimePct30d: number | null
  cashInHand: number
  holdingCash: number
  overloaded: number
  lowOnTime: number
}

export interface AgentJob {
  code: string
  status: string
  slotStart: string
  slotEnd: string
  slot: string
  area: string | null
  pincode: string | null
  locality: string | null
  lab: { code: string; name: string } | null
  people: number
  paymentType: string
  amount: number
  collectedAt: string | null
  onTime: boolean | null
  codeFailure: boolean
  outcome: AgentJobOutcome
}

export interface AgentProfile {
  capacityPerDay: number
  vehicleType: AgentVehicle | null
  vehicleNumber: string | null
  idProofType: AgentIdProof | null
  idProofLast4: string | null
  emergencyName: string | null
  emergencyRelation: string | null
  /** Masked until revealed. */
  emergencyPhone: string | null
  joinedOn: string | null
  homePincode: string | null
  servicePincodes: string[]
  services: AgentService[]
}

export interface CashSummary {
  cashInHand: number
  collected: number
  deposited: number
  adjusted: number
  lastDepositAt: string | null
  heldSince: string | null
}

/** Agent-app sign-in details an admin set: shown once (only a hash is kept). */
export interface AgentLogin {
  /** The mobile number (the agent ID also works). */
  username: string
  agentCode: string
  password: string
  generated: boolean
}

export interface FieldAgentDetail extends FieldAgentRow {
  email: string | null
  /** Agent-app password: none yet, or still the temporary one an admin set. */
  /** passwordHelp: the agent asked from the app for a new password (open support ticket); resetting it resolves the ticket. */
  signIn?: { hasPassword: boolean; mustChangePassword: boolean; passwordHelp?: { ticket: string; at: string } | null }
  profile: AgentProfile
  today: AgentJob[]
  upcoming: AgentJob[]
  labs: { code: string; name: string; jobs: number; lastAt: string }[]
  cash: CashSummary
  notes: number
  /** Medicine deliveries out with them now. */
  activeDeliveries: AgentDelivery[]
}

export interface AgentWeek {
  weekStart: string
  jobs: number
  collections: number
  onTime: number
  late: number
  cancelled: number
  codeFailures: number
  rejected: number
  cashCollected: number
  onTimePct: number | null
}

export interface CashEntry {
  id: string
  type: 'collected' | 'deposited' | 'adjustment'
  amount: number
  delta: number
  balance: number
  at: string
  bookingCode: string | null
  /** A medicine order's COD collected by the agent (fleet delivery). */
  orderCode: string | null
  reference: string | null
  note: string | null
  by: string | null
}

export interface AgentNote {
  id: string
  body: string
  pinned: boolean
  author: string | null
  createdAt: string
}

export interface AgentTimelineEntry {
  id: string
  action: string
  label: string
  at: string
  actor: { name: string | null; type: string } | null
  ip: string | null
  changes: Record<string, unknown> | null
}

export interface AgentBulkResult {
  done: string[]
  failed: { code: string; message: string }[]
}

/** Register and edit. Mobile and email only on register. Empty strings clear a field. */
export interface AgentInput {
  name: string
  mobile?: string
  /** Register only: the agent-app password (username: the mobile). */
  password?: string
  email?: string
  city: string
  capacityPerDay: number
  vehicleType: AgentVehicle | ''
  vehicleNumber: string
  idProofType: AgentIdProof | ''
  idProofLast4: string
  emergencyName: string
  emergencyRelation: string
  /** Edit: left out keeps the stored number, null removes it. */
  emergencyPhone?: string | null
  joinedOn: string
  homePincode: string
  servicePincodes: string[]
  /** At least one. */
  services: AgentService[]
}

export type AgentContact = { mobile: string; email: string | null; emergencyPhone: string | null }

/** A PIN code an agent can be given: its area names, demand and current coverage. */
export interface ServiceArea {
  pincode: string
  areas: string[]
  /** Home collections booked there in the last 30 days. */
  bookings30d: number
  /** Active agents already covering it. */
  agentsCovering: number
}
