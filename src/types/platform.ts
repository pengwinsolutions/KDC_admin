export type NotificationCategory = 'Verification' | 'Payments' | 'Support' | 'Pharmacy' | 'Diagnostics' | 'System'

export interface AdminNotification {
  id: string
  category: NotificationCategory
  title: string
  body: string
  at: string
  unread: boolean
  href?: string
}

export type CampaignStatus = 'draft' | 'scheduled' | 'sent' | 'cancelled'

export interface Campaign {
  id: string
  title: string
  body: string
  audience: string
  channel: string
  status: CampaignStatus
  scheduledAt: string
  reached: number
}

export type PublishStatus = 'draft' | 'published' | 'archived'

export interface Banner {
  id: string
  title: string
  placement: string
  link: string
  status: PublishStatus
  startsAt: string
  endsAt: string
  clicks: number
}

export interface Article {
  id: string
  title: string
  category: string
  author: string
  summary: string
  status: PublishStatus
  updatedAt: string
  reads: number
}

export interface Faq {
  id: string
  question: string
  answer: string
  topic: string
  status: PublishStatus
  updatedAt: string
}

export type TicketStatus = 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed'
export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent'

export interface TicketMessage {
  id: string
  from: 'requester' | 'support' | 'note'
  name: string
  at: string
  text: string
}

export interface SupportTicket {
  id: string
  subject: string
  requesterType: 'Patient' | 'Doctor'
  requesterName: string
  category: string
  priority: TicketPriority
  status: TicketStatus
  assignee?: string
  createdAt: string
  updatedAt: string
  thread: TicketMessage[]
}

export type AdminStatus = 'active' | 'invited' | 'disabled'

export interface AdminUser {
  id: string
  name: string
  email: string
  mobile: string
  roleId: string
  status: AdminStatus
  twoFactor: boolean
  lastLoginAt?: string
}

export type Permission = 'view' | 'edit' | 'approve'

export interface Role {
  id: string
  name: string
  description: string
  system?: boolean
  permissions: Record<string, Permission[]>
}

export interface SystemSettings {
  id: string
  companyName: string
  supportEmail: string
  supportPhone: string
  gstin: string
  timezone: string
  platformFee: number
  cancellationHours: number
  videoMinutes: number
  audioMinutes: number
  clinicMinutes: number
  defaultCommission: number
  tdsRate: number
  tdsThreshold: number
  payoutCycle: string
  gstOnPlatformFee: number
  sessionTimeoutMin: number
  enforce2fa: boolean
  ipAllowlist: string
  notifyEmail: boolean
  notifySms: boolean
  notifyWhatsapp: boolean
  maintenanceMode: boolean
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  entity: string
}

export interface ScheduledReport {
  id: string
  name: string
  frequency: string
  recipients: string
  nextRun: string
}
