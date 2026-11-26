/** Admin → Notifications: the inbox summary, maker-checker campaigns, templates and the delivery log. */

export type ChannelKey = 'in_app' | 'push' | 'sms' | 'email'
export type DeliveryChannel = 'push' | 'sms' | 'email'
export type CampaignState = 'draft' | 'pending_approval' | 'scheduled' | 'sending' | 'sent' | 'cancelled' | 'rejected'
export type AudienceKey = 'all_patients' | 'members' | 'non_members' | 'all_doctors' | 'city_patients'
export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'failed' | 'skipped'
export type Priority = 'urgent' | 'high' | 'normal'

export interface Count2 {
  total: number
  unread: number
}

export interface InboxSummary {
  total: number
  unread: number
  urgentUnread: number
  categories: ({ category: string } & Count2)[]
  action: Count2
  info: Count2
}

export interface InboxScope {
  category?: string
  kind?: 'action' | 'info'
  q?: string
}

export interface BulkOutcome<Id = string> {
  done: Id[]
  failed: { id: Id; message: string }[]
}

export interface PersonRef {
  id: number | string
  name: string
  you: boolean
}

export interface CampaignRecord {
  id: string
  title: string
  body: string
  audience: string
  audienceKey: AudienceKey
  city: string | null
  channel: string
  channelKey: ChannelKey
  providerTemplateId: string | null
  status: CampaignState
  /** The proposed (draft, pending) or approved send time; null: as soon as it's approved. */
  scheduledAt: string | null
  startedAt: string | null
  sentAt: string | null
  recipients: number
  reached: number
  pending: number
  failed: number
  skipped: number
  createdAt: string
  updatedAt: string | null
  cancelledAt: string | null
  createdBy: PersonRef | null
  submittedBy: PersonRef | null
  submittedAt: string | null
  approvedBy: PersonRef | null
  approvedAt: string | null
  rejectedBy: PersonRef | null
  rejectedAt: string | null
  rejectedReason: string | null
  /** Four eyes: the viewer wrote or submitted it. */
  youCannotApprove: boolean
}

export interface CampaignPeriod {
  campaigns: number
  reach: number
  deliveries: number
  accepted: number
  failed: number
  skipped: number
  deliveryRate: number | null
}

export interface CampaignStats {
  byStatus: Record<CampaignState, number>
  total: number
  last30: CampaignPeriod
  previous30: CampaignPeriod
  nextScheduled: { id: string; title: string; scheduledAt: string; channel: string } | null
}

export interface CampaignReport {
  id: string
  channel: ChannelKey
  funnel: { targeted: number; queued: number; sent: number; delivered: number | null; failed: number; skipped: number; read: number }
  failures: { status: DeliveryStatus; reason: string; count: number }[]
  timeline: { at: string; action: string; actor: string; actorType: string; details: Record<string, unknown> }[]
}

export interface AudienceOption {
  key: AudienceKey
  label: string
  accountType: 'patient' | 'doctor'
  total: number | null
  optedIn: number | null
  needsCity: boolean
}

export interface AudienceCatalog {
  audiences: AudienceOption[]
  cities: { city: string; patients: number }[]
  limits: Record<ChannelKey, { title: number; body: number }>
  optIn: { patient: string; doctor: string }
}

export interface CampaignDraft {
  title: string
  body: string
  audienceKey: AudienceKey
  city?: string | null
  channelKey: ChannelKey
  providerTemplateId?: string | null
  /** ISO; null: send as soon as it's approved. */
  scheduledAt: string | null
}

export interface TemplateChannel {
  channel: ChannelKey
  title: string
  body: string
  providerTemplateId: string | null
  active: boolean
  customised: boolean
  ready: boolean
  default: { title: string; body: string }
  updatedAt: string | null
  updatedBy: string | null
}

export interface TemplateEvent {
  event: string
  audience: 'patient' | 'doctor' | 'agent' | 'admin' | 'pharmacy'
  category: string
  description: string
  preference: string | null
  permission: string | null
  variables: string[]
  priority: Priority
  actionable: boolean
  customised: boolean
  lastEditedAt: string | null
  lastEditedBy: string | null
  smsMax: number
  channels: TemplateChannel[]
}

export interface TemplateInput {
  title?: string
  body: string
  providerTemplateId?: string | null
  active?: boolean
}

export interface Delivery {
  id: string
  event: string
  channel: DeliveryChannel
  to: { name: string | null; accountType: string; recipient: string | null }
  title: string | null
  status: DeliveryStatus
  attempts: number
  error: string | null
  provider: string | null
  providerMessageId: string | null
  campaign: string | null
  nextAttemptAt: string | null
  sentAt: string | null
  createdAt: string
}

export type DeliveryCounts = Record<DeliveryStatus, number>

export interface DeliveryStats {
  hours: number
  push: DeliveryCounts
  sms: DeliveryCounts
  email: DeliveryCounts
}

export interface FailureReason {
  channel: DeliveryChannel
  status: 'failed' | 'skipped'
  reason: string
  count: number
}

export interface ChannelHealth {
  channel: DeliveryChannel
  provider: string
  integration: string
  label: string
  channelOn: boolean
  enabled: boolean
  status: string
  configured: boolean
  usable: boolean
  healthy: boolean
  lastCheckedAt: string | null
  lastSuccessAt: string | null
  lastFailureAt: string | null
  lastFailureReason: string | null
  queued: number
}
