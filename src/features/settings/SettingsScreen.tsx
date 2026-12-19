'use client'
import { LIVE } from '@/lib/api/config'
import { BadgeCheck, Bell, Bot, Building2, CalendarClock, KeyRound, LockKeyhole, Pill, ChevronRight, CreditCard, Database, FlaskConical, FlaskRound, HardDrive, Landmark, Mail, MapPin, MessageSquare, Pencil, RotateCcw, ScrollText, ShieldCheck, Smartphone, Stethoscope, ToggleRight, Video, Wallet, type LucideIcon } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ErrorState, KV, PageHeader, Panel, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { nowIso } from '@/lib/clock'
import { date, dateTime, rupee, toDateInput } from '@/lib/format'
import { GSTIN_STRICT } from '@/lib/india'
import { plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { errorText } from '@/lib/api/errors'
import { toast } from 'sonner'
import { useState } from 'react'
import { getSettings, resetDemoData, updateSettings } from '@/services/settings.service'
import { listFeatureFlags, listIntegrations } from '@/services/integrations.service'
import { getDatabaseStatus, testDatabase, type DatabaseStatus } from '@/services/system.service'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/app.store'
import { confirmAction, openForm, type FormField } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Integration, SystemSettings } from '@/types'
import { PharmacyMoneyPanel } from '../pharmacy-finance/PharmacyMoneyPanel'
import { AuditLogTable } from './AuditLog'
import { DirectoryPanel } from './DirectoryPanel'
import { FeatureFlagsPanel } from './FeatureFlagsPanel'
import { IntegrationsPanel } from './IntegrationsPanel'
import { PROVIDERS, STATUS } from './integrations.meta'

interface Section {
  id: string
  title: string
  description: string
  icon: typeof Bell
  fields: FormField[]
  rows: (s: SystemSettings) => [string, React.ReactNode][]
  /** Who can edit it; settings.edit unless said. */
  permission?: 'settings.approve'
}

const onOff = (v: boolean) => (v ? 'On' : 'Off')
/** A card's summary straight from its fields: each label with the value as the form shows it. */
const rowsFrom = (fields: FormField[]) => (s: SystemSettings): [string, React.ReactNode][] =>
  fields.map((f) => {
    const v = (s as unknown as Record<string, unknown>)[f.name]
    return [f.label, f.type === 'switch' ? onOff(Boolean(v)) : f.type === 'select' ? (f.options?.find((o) => o.value === String(v))?.label ?? String(v)) : v === '' || v == null ? '—' : f.type === 'date' ? date(String(v)) : String(v)]
  })
const int = (name: string, label: string, min: number, max?: number, hint?: string): FormField => ({ name, label, type: 'number', required: true, min, max, hint })
const sw = (name: string, label: string): FormField => ({ name, label, type: 'switch', full: true })
const SEMVER = (v: unknown) => (/^\d+\.\d+\.\d+$/.test(String(v).trim()) ? undefined : 'Enter a version like 1.0.0.')
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((label, i) => ({ value: String(i), label }))

const ORG_EXTRA: FormField[] = [
  { name: 'appName', label: 'App name', required: true },
  { name: 'websiteUrl', label: 'Website', required: true, placeholder: 'https://kdcplus.com', validate: (v) => (/^https?:\/\/\S+$/.test(String(v).trim()) ? undefined : 'Enter an address starting with https://.') },
  { name: 'logoUrl', label: 'Logo address (https, optional)', full: true, placeholder: 'https://cdn.kdcplus.com/logo.png', validate: (v) => (!String(v ?? '').trim() || /^https:\/\/\S+$/.test(String(v).trim()) ? undefined : 'Enter an https:// address, or leave it blank.') },
]
const APP_FIELDS: FormField[] = [
  { name: 'minAppPatient', label: 'Patient app: lowest version allowed', required: true, placeholder: '1.0.0', validate: SEMVER },
  { name: 'minAppDoctor', label: 'Doctor app: lowest version allowed', required: true, placeholder: '1.0.0', validate: SEMVER },
  { name: 'minAppAgent', label: 'Agent app: lowest version allowed', required: true, placeholder: '1.0.0', validate: SEMVER },
  { name: 'maintenanceMessage', label: 'Message shown during maintenance', type: 'textarea', required: true, full: true },
]
const SIGN_IN_FIELDS: FormField[] = [
  int('otpLengthPatient', 'Code digits: patients', 4, 8), int('otpLengthDoctor', 'Code digits: doctors', 4, 8),
  int('otpLengthAgent', 'Code digits: agents', 4, 8), int('otpLengthAdmin', 'Code digits: admins', 4, 8),
  int('otpTtlSeconds', 'Code valid for (seconds)', 60, 900), int('otpMaxAttempts', 'Wrong tries per code', 3, 10),
  int('otpResendSeconds', 'Wait before resending (seconds)', 15, 300), int('otpMaxSendsPerHour', 'Codes per number per hour', 3, 20),
  int('passwordMinLength', 'Password: minimum length', 8, 64), int('passwordMaxFailedAttempts', 'Password: wrong tries before lock', 3, 20),
  int('passwordLockMinutes', 'Password: lock for (minutes)', 1, 1440), int('doctorChallengeMinutes', 'Doctor sign-in: code step valid for (minutes)', 2, 60),
  int('sessionPatientMin', 'Patients: access lasts (minutes)', 5, 1440), int('refreshPatientDays', 'Patients: stay signed in (days)', 1, 365),
  int('sessionDoctorMin', 'Doctors: access lasts (minutes)', 5, 1440), int('refreshDoctorDays', 'Doctors: stay signed in (days)', 1, 365),
  int('sessionAgentMin', 'Agents: access lasts (minutes)', 5, 1440), int('refreshAgentDays', 'Agents: stay signed in (days)', 1, 365),
  int('sessionTimeoutMin', 'Admins: access lasts (minutes)', 5, 480), int('refreshAdminDays', 'Admins: stay signed in (days)', 1, 365),
]
const CONSULT_FIELDS: FormField[] = [
  int('bookingHorizonDays', 'Book up to (days ahead)', 1, 365), int('lateCancelFeePercent', 'Late cancellation fee (%)', 0, 100),
  int('slotHoldMinutes', 'Slot held while booking (minutes)', 2, 30), int('paymentHoldMinutes', 'Wait for payment (minutes)', 5, 60, 'Medicine orders, lab bookings and subscriptions.'),
  int('waitingRoomOpensMinutes', 'Waiting room opens (minutes before)', 0, 60), int('noShowAfterMinutes', 'No-show after (minutes)', 0, 60),
  int('doctorLateRefundMinutes', 'Refund if the doctor hasn’t joined after (minutes)', 5, 120), int('freeFollowUpDays', 'Free follow-up within (days)', 0, 60),
  int('recordAccessDays', 'Doctor sees records for (days after the consultation)', 1, 365), int('prescriptionValidityDays', 'Prescriptions valid for (days)', 1, 365),
  int('doctorFeeMin', 'Doctor fee: lowest (₹)', 0), { ...int('doctorFeeMax', 'Doctor fee: highest (₹)', 0), validate: (v, all) => (Number(v) >= Number(all.doctorFeeMin) ? undefined : 'Must be at least the lowest fee.') },
]
const PHARMACY_LAB_FIELDS: FormField[] = [
  {
    name: 'pharmacyFulfilment',
    label: 'Medicine orders',
    type: 'select',
    required: true,
    full: true,
    options: [
      { value: 'pickup', label: 'Store pickup: the patient collects from the nearest pharmacy (no delivery fee)' },
      { value: 'delivery', label: 'Home delivery to the patient’s address' },
    ],
  },
  int('pharmacyDeliveryFee', 'Medicine delivery fee (₹)', 0, 500), int('pharmacyFreeDeliveryAbove', 'Free delivery above (₹)', 0, 100000),
  int('pharmacyAcceptMinutes', 'Pharmacy must accept within (minutes)', 1, 1440), int('pharmacyPackLeadMinutes', 'Packed before the delivery window (minutes)', 0, 720),
  int('pharmacyCommission', 'Pharmacy commission (%)', 0, 100), int('diagnosticsCommission', 'Lab test commission (%)', 0, 100),
  int('homeCollectionFee', 'Home sample collection fee (₹)', 0, 1000), int('labVisitDiscount', 'Discount for visiting the lab (₹)', 0, 5000),
  int('agentCashAlertAbove', 'Alert when an agent holds more cash than (₹)', 0, 1000000, '0 turns the alert off.'),
  { ...sw('pharmacyAutoRoute', 'Send medicine orders to the best pharmacy automatically'), hint: 'Off: operations assign every order.' },
]
const ONBOARDING_FIELDS: FormField[] = [
  int('verificationSlaHours', 'Review doctor applications within (hours)', 1, 720),
  sw('verifyRegistration', 'Require: medical registration'), sw('verifyQualification', 'Require: qualification'),
  sw('verifyPhoto', 'Require: photo'), sw('verifyGovernmentId', 'Require: government ID'),
]
const FINANCE_EXTRA: FormField[] = [
  int('membershipGst', 'GST on subscriptions (%)', 0, 100),
  { name: 'payoutWeekday', label: 'Payout day', type: 'select', required: true, options: WEEKDAYS },
  int('payoutClearanceHours', 'Hold earnings before payout (hours)', 0, 720),
]
const UPLOAD_FIELDS: FormField[] = [
  int('maxFileSizeMb', 'Largest file (MB)', 1, 50),
  sw('uploadPdf', 'Allow PDF'), sw('uploadJpeg', 'Allow JPEG'), sw('uploadPng', 'Allow PNG'), sw('uploadHeic', 'Allow HEIC (iPhone photos)'), sw('uploadWebp', 'Allow WebP'),
]
/** Blank, or at least two characters (the server's rule). */
const optionalText = (v: unknown) => (String(v).trim().length === 1 ? 'At least 2 characters.' : undefined)
const day = (name: string, label: string): FormField => ({ name, label, type: 'date', validate: (v) => (String(v) > toDateInput(nowIso()) ? 'Not in the future.' : undefined) })
const PRIVACY_FIELDS: FormField[] = [
  { name: 'officerName', label: 'Grievance Officer: name', hint: 'Shown to patients. Leave the name, email and phone blank if nobody is appointed.', validate: (v, all) => (!v && (all.officerEmail || all.officerPhone) ? 'Enter the name too, or clear all three.' : optionalText(v)) },
  { name: 'officerEmail', label: 'Grievance Officer: email', type: 'email', validate: (v, all) => (!v && (all.officerName || all.officerPhone) ? 'Enter the email too, or clear all three.' : undefined) },
  { name: 'officerPhone', label: 'Grievance Officer: phone', hint: 'Optional.', validate: (v) => (!v || /^[+\d][\d\s-]{6,19}$/.test(String(v).trim()) ? undefined : 'Enter a phone number: digits, spaces or dashes, optionally starting with +.') },
  { name: 'cin', label: 'Company registration number (CIN)', placeholder: 'U85110TG2024PTC123456', validate: (v) => (!v || /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(String(v).trim()) ? undefined : 'Enter the 21-character CIN in capitals, e.g. U85110TG2024PTC123456.') },
  { name: 'jurisdictionCity', label: 'Court city', hint: 'The city whose courts hear disputes, shown on the legal pages.', validate: optionalText },
  { ...sw('guardianIdRequired', 'Require guardian ID'), hint: 'On: patients can’t add a child until staff approve their ID.' },
  int('deletedAccountDays', 'Keep deleted account details for (days)', 0, 3650, 'Name, contact details and sign-ins, for lawful requests. 0 keeps none.'),
  { name: 'clinicalYears', label: 'Keep clinical records of deleted accounts for (years)', placeholder: 'Keep', hint: 'After this many years their consultation notes, prescriptions and lab reports are erased for good. Blank keeps them.', validate: (v) => (!v || (/^\d+$/.test(String(v).trim()) && Number(v) >= 3 && Number(v) <= 30) ? undefined : 'A whole number from 3 to 30, or blank.') },
  day('retentionApprovedOn', 'Retention periods approved on'),
  { ...sw('backupsEnabled', 'Back up the database every day'), hint: 'Off: no new backups are made unless someone starts one.' },
  int('backupKeepDays', 'Keep backups for (days)', 7, 365, 'Older backups are deleted, but never the last good one.'),
  { name: 'incidentLead', label: 'Breach procedure: who leads it', validate: optionalText },
  day('breachPlanApprovedOn', 'Breach procedure approved on'),
  day('breachPlanRehearsedOn', 'Breach procedure last rehearsed on'),
]

const STORAGE_OPTIONS = [
  { value: 'storage.s3', label: 'S3-compatible storage (Cloudflare R2, Amazon S3)' },
  { value: 'storage.local', label: 'Local disk (development only)' },
]

const SECTIONS: Section[] = [
  {
    id: 'general', title: 'Organisation', description: 'Details shown on invoices and emails.', icon: Building2,
    fields: [
      { name: 'companyName', label: 'Legal name', required: true, full: true },
      { name: 'supportEmail', label: 'Support email', type: 'email', required: true },
      { name: 'supportPhone', label: 'Support phone', type: 'tel', required: true, placeholder: '+91 40 4000 1234', validate: (v) => (/^[+\d][\d\s-]{6,19}$/.test(String(v).trim()) ? undefined : 'Enter a phone number: digits, spaces or dashes, optionally starting with +.') },
      { name: 'gstin', label: 'GSTIN', required: true, placeholder: '36AAACK1234M1Z5', validate: (v) => (GSTIN_STRICT.test(String(v).trim().toUpperCase()) ? undefined : 'Enter a valid 15-character GSTIN, e.g. 36AAACK1234M1Z5.') },
      { name: 'timezone', label: 'Time zone', type: 'select', required: true, options: plainOpts(['Asia/Kolkata (IST)']) },
      ...ORG_EXTRA,
    ],
    rows: (s) => [['Legal name', s.companyName], ['GSTIN', s.gstin], ['Support email', s.supportEmail], ['Support phone', s.supportPhone], ['Time zone', s.timezone], ...rowsFrom(ORG_EXTRA)(s)],
  },
  {
    id: 'booking', title: 'Booking and fees', description: 'Applied to new bookings.', icon: Stethoscope,
    fields: [
      { name: 'platformFee', label: 'Platform fee (₹)', type: 'number', required: true, min: 0, max: 500 },
      { name: 'cancellationHours', label: 'Free cancellation (hours)', type: 'number', required: true, min: 0, max: 72 },
      { name: 'videoMinutes', label: 'Video slot (min)', type: 'number', required: true, min: 5, max: 60 },
      { name: 'clinicMinutes', label: 'In-person slot (min)', type: 'number', required: true, min: 5, max: 90 },
      { name: 'memberFreeConsultations', label: 'Free consultations for KDC+ Plus members (no payment; KDC+ pays the doctor’s fee)', type: 'switch', full: true },
    ],
    rows: (s) => [['Platform fee', rupee(s.platformFee)], ['Free cancellation', `${s.cancellationHours} ${s.cancellationHours === 1 ? 'hour' : 'hours'} before`], ['Video slot', `${s.videoMinutes} min`], ['In-person slot', `${s.clinicMinutes} min`], ['KDC+ Plus consultations', s.memberFreeConsultations ? 'Free' : 'Plan discount']],
  },
  {
    id: 'finance', title: 'Finance and tax', description: 'Commission, TDS and settlement cycle.', icon: Landmark,
    fields: [
      { name: 'defaultCommission', label: 'Default commission (%)', type: 'number', required: true, min: 0, max: 50 },
      { name: 'tdsRate', label: 'TDS rate, Section 194J (%)', type: 'number', required: true, min: 0, max: 30 },
      { name: 'tdsThreshold', label: 'TDS threshold (₹)', type: 'number', required: true, min: 0 },
      { name: 'gstOnPlatformFee', label: 'GST on platform fee (%)', type: 'number', required: true, min: 0, max: 28 },
      { name: 'payoutCycle', label: 'Payout cycle', type: 'select', required: true, options: plainOpts(['Weekly', 'Fortnightly', 'Monthly']) },
      ...FINANCE_EXTRA,
    ],
    rows: (s) => [['Default commission', `${s.defaultCommission}%`], ['TDS, Section 194J', `${s.tdsRate}%`], ['TDS threshold', rupee(s.tdsThreshold)], ['GST on platform fee', `${s.gstOnPlatformFee}%`], ['Payout cycle', s.payoutCycle], ...rowsFrom(FINANCE_EXTRA)(s)],
  },
  {
    id: 'security', title: 'Security', description: 'Access rules for this console.', icon: ShieldCheck,
    fields: [
      // Admins' session timeout is under Sign-in rules (it needs settings approval). Not on the server yet (two-step sign-in is set per admin under Admin users): demo only.
      ...(LIVE ? [] : [
        { name: 'ipAllowlist', label: 'IP allowlist', placeholder: 'Comma separated, blank for any', full: true },
        { name: 'enforce2fa', label: 'Require two-factor authentication', type: 'switch' as const, full: true },
      ]),
      { name: 'maintenanceMode', label: 'Maintenance mode', type: 'switch', full: true },
    ],
    rows: (s) => [...(LIVE ? [] : [['Two-factor', onOff(s.enforce2fa)], ['IP allowlist', s.ipAllowlist || 'Any IP']] as [string, string][]), ['Maintenance mode', onOff(s.maintenanceMode)]],
  },
  {
    id: 'notifications', title: 'Notification channels', description: 'Channels used for alerts and campaigns. Credentials are under Integrations.', icon: Bell,
    fields: [
      { name: 'notifyPush', label: 'Push notifications', type: 'switch', full: true },
      { name: 'notifyEmail', label: 'Email', type: 'switch', full: true },
      { name: 'notifySms', label: 'SMS', type: 'switch', full: true },
      // WhatsApp isn't on the server yet: demo only.
      ...(LIVE ? [] : [{ name: 'notifyWhatsapp', label: 'WhatsApp', type: 'switch' as const, full: true }]),
    ],
    rows: (s) => [['Push', onOff(s.notifyPush)], ['Email', onOff(s.notifyEmail)], ['SMS', onOff(s.notifySms)], ...(LIVE ? [] : [['WhatsApp', onOff(s.notifyWhatsapp)]] as [string, string][])],
  },
  {
    id: 'consultations', title: 'Consultation rules', description: 'Booking window, holds, no-shows, follow-ups and fees doctors can set.', icon: CalendarClock,
    fields: CONSULT_FIELDS, rows: rowsFrom(CONSULT_FIELDS),
  },
  {
    id: 'pharmacy-labs', title: 'Medicines and lab tests', description: 'Delivery and collection fees, pharmacy timings and commissions.', icon: Pill,
    fields: PHARMACY_LAB_FIELDS, rows: rowsFrom(PHARMACY_LAB_FIELDS),
  },
  {
    id: 'onboarding', title: 'Doctor verification', description: 'Documents doctors must upload, and how fast applications are reviewed.', icon: BadgeCheck,
    fields: ONBOARDING_FIELDS, rows: rowsFrom(ONBOARDING_FIELDS),
  },
  {
    id: 'sign-in', title: 'Sign-in rules', description: 'Sign-in codes, passwords and how long people stay signed in. Needs settings approval rights.', icon: KeyRound,
    fields: SIGN_IN_FIELDS, rows: rowsFrom(SIGN_IN_FIELDS), permission: 'settings.approve',
  },
  {
    id: 'apps', title: 'Apps and maintenance', description: 'Lowest app versions allowed, and the maintenance message.', icon: Smartphone,
    fields: APP_FIELDS, rows: rowsFrom(APP_FIELDS),
  },
  {
    id: 'uploads', title: 'File uploads', description: 'Where new prescriptions, reports and documents are stored, and what may be uploaded. Set up the storage itself under File storage.', icon: HardDrive,
    fields: [
      { name: 'storageProvider', label: 'Store new uploads in', type: 'select', required: true, full: true, options: STORAGE_OPTIONS, hint: 'The choice must be switched on and verified under File storage, or uploads fail. Files already uploaded stay where they are.' },
      ...UPLOAD_FIELDS,
    ],
    rows: (s) => [['New uploads go to', STORAGE_OPTIONS.find((o) => o.value === s.storageProvider)?.label ?? s.storageProvider], ...rowsFrom(UPLOAD_FIELDS)(s)],
  },
  {
    id: 'privacy', title: 'Privacy and legal', description: 'Grievance Officer, guardian ID, how long data is kept, backups and the breach procedure.', icon: LockKeyhole,
    fields: PRIVACY_FIELDS, rows: rowsFrom(PRIVACY_FIELDS),
  },
]

/* ------------------------------------------------------------------ cards */

type CardId = string
interface CardDef {
  id: CardId
  title: string
  description: string
  icon: LucideIcon
  tint: string
  /** Wider side panel for tables. */
  wide?: boolean
}

const INTEGRATION_CARDS: (CardDef & { category: Integration['category'] })[] = [
  { id: 'payments', category: 'payments', title: 'Payments', description: 'Cashfree: online payments for consultations, medicines, lab tests and subscriptions.', icon: CreditCard, tint: 'from-blue-500 to-indigo-600' },
  { id: 'video', category: 'video', title: 'Video calls', description: 'LiveKit and VideoSDK.live: the media server for consultations.', icon: Video, tint: 'from-violet-500 to-purple-600' },
  { id: 'push', category: 'push', title: 'Push notifications', description: 'Firebase Cloud Messaging: alerts on patients’, doctors’ and agents’ phones.', icon: Smartphone, tint: 'from-amber-400 to-orange-500' },
  { id: 'sms', category: 'sms', title: 'SMS', description: 'MSG91: sign-in codes and text alerts with DLT templates.', icon: MessageSquare, tint: 'from-cyan-500 to-sky-600' },
  { id: 'email', category: 'email', title: 'Email', description: 'SMTP: receipts, invoices and account emails.', icon: Mail, tint: 'from-fuchsia-500 to-pink-600' },
  { id: 'maps', category: 'maps', title: 'Maps', description: 'Google Maps: addresses, clinic locations and agent routes.', icon: MapPin, tint: 'from-teal-500 to-emerald-600' },
  { id: 'storage', category: 'storage', title: 'File storage', description: 'Local disk or S3: prescriptions, lab reports and documents.', icon: HardDrive, tint: 'from-slate-500 to-slate-700' },
  { id: 'ai', category: 'ai', title: 'AI assistant', description: 'Anthropic Claude: the chat assistant in the patient app.', icon: Bot, tint: 'from-orange-400 to-rose-500' },
]

const CONFIG_TINTS: Record<string, string> = { general: 'from-blue-500 to-blue-600', booking: 'from-cyan-500 to-cyan-600', finance: 'from-indigo-500 to-indigo-600', security: 'from-violet-500 to-violet-600', notifications: 'from-fuchsia-500 to-fuchsia-600', uploads: 'from-slate-500 to-slate-700', consultations: 'from-teal-500 to-teal-600', 'pharmacy-labs': 'from-emerald-500 to-emerald-600', onboarding: 'from-amber-500 to-amber-600', 'sign-in': 'from-rose-500 to-rose-600', apps: 'from-sky-500 to-sky-600', privacy: 'from-ink-500 to-ink-700' }

/** ?tab= links from before the cards (e.g. a "payments aren't set up" notice) open the matching card. */
const LEGACY_TABS: Record<string, CardId> = { integrations: 'payments', features: 'features', audit: 'audit', demo: 'demo', config: '' }

export function SettingsScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const open = params.get('open') ?? LEGACY_TABS[params.get('tab') ?? ''] ?? ''
  const setOpen = (id: CardId) => router.replace(id ? `/settings?open=${id}` : '/settings', { scroll: false })
  const { data, error, reload } = useResource(getSettings)
  const integrations = useResource(listIntegrations)
  const flags = useResource(listFeatureFlags)
  const db = useResource(getDatabaseStatus)
  const simulateFailure = useAppStore((s) => s.simulateFailure)
  const setSimulateFailure = useAppStore((s) => s.setSimulateFailure)

  if (error && !simulateFailure) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>

  const edit = (section: Section, current: SystemSettings) =>
    openForm<Partial<SystemSettings>>({
      title: `Edit ${section.title.toLowerCase()}`,
      fields: section.fields,
      initial: current as unknown as Record<string, string | number | boolean>,
      submitLabel: 'Save',
      onSubmit: async (v) => { await act(() => updateSettings(v, section.title), `${section.title} saved`); reload() },
    })

  const reset = () =>
    confirmAction({
      title: 'Reset demo data?', description: 'Every change made in this browser is discarded and the seeded data comes back.', confirmLabel: 'Reset data', destructive: true,
      onConfirm: async () => {
        await act(resetDemoData, 'Demo data reset')
        reload()
        router.refresh()
      },
    })

  const all = integrations.data ?? []
  const verified = all.filter((i) => i.enabled && i.status === 'valid').length
  const failing = all.filter((i) => i.status === 'invalid').length
  const notSet = all.filter((i) => i.status === 'unconfigured').length
  const flagsOn = flags.data?.filter((f) => f.enabled).length

  const configCards: CardDef[] = SECTIONS.map((sec) => ({ id: sec.id, title: sec.title, description: sec.description, icon: sec.icon, tint: CONFIG_TINTS[sec.id] ?? 'from-brand-500 to-brand-600' }))
  configCards.push({ id: 'pharmacy-money', title: 'Pharmacy money', description: 'Partner pharmacy returns, substitutions and settlements.', icon: Wallet, tint: 'from-emerald-500 to-teal-600' })
  const platformCards: CardDef[] = [
    { id: 'database', title: 'Database', description: 'The MySQL database the server runs on: status and connection test.', icon: Database, tint: 'from-sky-500 to-blue-700' },
    ...(LIVE ? [{ id: 'directory', title: 'Specialties & councils', description: 'Departments patients browse and doctors apply under, and the medical councils doctors register with.', icon: Stethoscope, tint: 'from-rose-500 to-pink-600' }] : []),
    { id: 'features', title: 'Features', description: 'Switch app features on or off for patients, doctors and agents.', icon: ToggleRight, tint: 'from-lime-500 to-green-600' },
    // GET /admin/audit-logs is audit_logs.view's, not settings.view's.
    ...(can('audit_logs.view') ? [{ id: 'audit', title: 'Audit log', description: 'Who changed what, and when.', icon: ScrollText, tint: 'from-ink-500 to-ink-700', wide: true }] : []),
    ...(!LIVE ? [{ id: 'demo', title: 'Demo data', description: 'This build has no backend. Data lives in this browser.', icon: FlaskRound, tint: 'from-caution-400 to-caution-600' }] : []),
  ]
  const every = [...configCards, ...INTEGRATION_CARDS, ...platformCards]
  const current = every.find((c) => c.id === open)
  const section = SECTIONS.find((sec) => sec.id === open)
  const integ = INTEGRATION_CARDS.find((c) => c.id === open)

  return (
    <>
      <PageHeader title="System settings" description="Every platform setting and connection in one place. Open a card for its details, to edit it, or to test the connection." />

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile label="Connections verified" value={integrations.data ? `${verified} / ${all.length}` : '—'} hint="Switched on and tested" icon={ShieldCheck} />
        <StatTile label="Failing tests" value={integrations.data ? String(failing) : '—'} hint={failing ? 'Open the card to see why' : 'None'} icon={FlaskConical} alert={failing > 0} />
        <StatTile label="Not set up" value={integrations.data ? String(notSet) : '—'} hint="Providers without credentials" icon={Pencil} />
        <StatTile label="Database" value={db.data ? (db.data.ok ? 'Connected' : 'Down') : LIVE ? '—' : 'Demo'} hint={db.data?.ok ? `${db.data.latencyMs ?? '—'} ms · ${db.data.database}` : db.data?.error ?? 'Status from the server'} icon={Database} alert={db.data ? !db.data.ok : false} />
      </div>

      <CardGroup title="Platform configuration" description="Business rules, fees, tax, security and channels.">
        {configCards.map((c) => {
          const sec = SECTIONS.find((x) => x.id === c.id)
          const rows = sec && data ? sec.rows(data).slice(0, 2) : []
          return (
            <SettingCard key={c.id} card={c} onOpen={() => setOpen(c.id)}>
              {rows.length ? (
                <dl className="grid grid-cols-2 gap-2">
                  {rows.map(([k, v]) => (
                    <div key={k} className="min-w-0 rounded-[10px] bg-ink-50/70 px-2.5 py-1.5">
                      <dt className="truncate text-micro text-ink-400">{k}</dt>
                      <dd className="tnum truncate text-caption font-semibold text-ink-800">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="text-caption text-ink-400">Open to view and edit.</p>}
            </SettingCard>
          )
        })}
      </CardGroup>

      <CardGroup title="Integrations and connections" description="Credentials are encrypted on the server. Each provider has a Test connection.">
        {INTEGRATION_CARDS.map((c) => {
          const items = all.filter((i) => i.category === c.category)
          return (
            <SettingCard key={c.id} card={c} onOpen={() => setOpen(c.id)}>
              <ul className="space-y-1.5">
                {items.length ? items.map((i) => {
                  const st = STATUS[i.status]
                  return (
                    <li key={i.key} className="flex items-center justify-between gap-2 text-caption">
                      <span className="flex min-w-0 items-center gap-1.5 truncate font-medium text-ink-700">
                        <span className={cn('size-1.5 shrink-0 rounded-full', i.enabled ? 'bg-vital-500' : 'bg-ink-200')} aria-hidden />
                        {PROVIDERS[i.key]?.title ?? i.label}
                      </span>
                      <StatusBadge label={i.enabled ? st.label : i.status === 'unconfigured' ? st.label : `${st.label} · off`} tone={st.tone} />
                    </li>
                  )
                }) : <li className="text-caption text-ink-400">{integrations.data ? 'No providers' : 'Loading…'}</li>}
              </ul>
            </SettingCard>
          )
        })}
      </CardGroup>

      <CardGroup title="Platform" description="Database, app features and the audit trail.">
        {platformCards.map((c) => (
          <SettingCard key={c.id} card={c} onOpen={() => setOpen(c.id)}>
            {c.id === 'database' ? (
              db.data ? (
                <div className="flex flex-wrap items-center gap-2 text-caption">
                  <StatusBadge label={db.data.ok ? 'Connected' : 'Unreachable'} tone={db.data.ok ? 'success' : 'danger'} />
                  <span className="tnum text-ink-500">{db.data.database} · MySQL {db.data.version ?? '—'}</span>
                </div>
              ) : <p className="text-caption text-ink-400">{LIVE ? 'Checking…' : 'Available with the server'}</p>
            ) : c.id === 'features' ? (
              <p className="text-caption text-ink-500">{flagsOn !== undefined ? <><span className="font-semibold text-ink-800">{flagsOn}</span> of {flags.data!.length} features on</> : 'Loading…'}</p>
            ) : (
              <p className="text-caption text-ink-400">Open to view.</p>
            )}
          </SettingCard>
        ))}
      </CardGroup>

      <Sheet open={Boolean(current)} onOpenChange={(o) => (!o ? setOpen('') : undefined)}>
        {current ? (
          <SheetContent
            title={<span className="flex items-center gap-2.5"><IconBadge icon={current.icon} tint={current.tint} />{current.title}</span>}
            description={current.description}
            className={current.wide ? 'max-w-[960px]' : 'max-w-[720px]'}
            footer={section && data && can(section.permission ?? 'settings.edit') ? <Button onClick={() => edit(section, data)}><Pencil />Edit {section.title.toLowerCase()}</Button> : undefined}
          >
            {section ? (
              data ? <KV items={section.rows(data)} /> : <Skeleton className="h-40" />
            ) : integ ? (
              <IntegrationsPanel category={integ.category} />
            ) : open === 'pharmacy-money' ? (
              <PharmacyMoneyPanel />
            ) : open === 'database' ? (
              <DatabaseDetail status={db.data ?? null} onChange={db.reload} />
            ) : open === 'features' ? (
              <FeatureFlagsPanel />
            ) : open === 'directory' ? (
              <DirectoryPanel />
            ) : open === 'audit' ? (
              <AuditLogTable />
            ) : open === 'demo' ? (
              <div>
                <div className="flex items-center justify-between gap-4 border-b border-ink-50 py-3">
                  <div>
                    <p className="font-medium text-ink-800">Simulate API failures</p>
                    <p className="text-caption text-ink-400">Every service call fails, so you can see the error states.</p>
                  </div>
                  <Switch aria-label="Simulate API failures" checked={simulateFailure} onCheckedChange={(v) => { setSimulateFailure(v); fire(async () => v, v ? 'API failures on. Lists will now show their error state.' : 'API failures off', reload) }} />
                </div>
                <div className="flex items-center justify-between gap-4 pt-3">
                  <div>
                    <p className="font-medium text-ink-800">Reset demo data</p>
                    <p className="text-caption text-ink-400">Discards every change saved in this browser.</p>
                  </div>
                  <Button variant="destructive-soft" onClick={reset}><RotateCcw />Reset data</Button>
                </div>
              </div>
            ) : null}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}

function CardGroup({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 className="flex items-center gap-2.5 font-display text-[17px] font-bold text-ink-900">
          <span className="h-5 w-1 rounded-full bg-linear-to-b from-brand-500 to-violet-500" aria-hidden />
          {title}
        </h2>
        <p className="text-caption text-ink-400">{description}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{children}</div>
    </section>
  )
}

function IconBadge({ icon: Icon, tint, size = 'sm' }: { icon: LucideIcon; tint: string; size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('grid shrink-0 place-items-center bg-linear-to-br text-white shadow-[0_8px_16px_-8px_rgba(7,23,36,0.45)]', tint, size === 'lg' ? 'size-11 rounded-[13px]' : 'size-8 rounded-[10px]')}>
      <Icon className={size === 'lg' ? 'size-5' : 'size-4'} />
    </span>
  )
}

function SettingCard({ card, onOpen, children }: { card: CardDef; onOpen: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onOpen} className="group flex min-h-[176px] flex-col rounded-[20px] bg-white p-4 text-left shadow-tile transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600">
      <div className="flex items-start gap-3">
        <IconBadge icon={card.icon} tint={card.tint} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate font-display text-[15px] font-bold text-ink-900">{card.title}</h3>
            <ChevronRight className="size-4 shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
          </div>
          <p className="mt-0.5 line-clamp-2 text-caption text-ink-500">{card.description}</p>
        </div>
      </div>
      <div className="mt-auto pt-3">{children}</div>
    </button>
  )
}

/** The database status, read-only, with a connection test. */
function DatabaseDetail({ status, onChange }: { status: DatabaseStatus | null; onChange: () => void }) {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<DatabaseStatus | null>(null)
  const s = result ?? status
  const run = async () => {
    setRunning(true)
    try {
      const r = await testDatabase()
      setResult(r)
      if (r) toast[r.ok ? 'success' : 'error'](r.ok ? `Database connected · ${r.latencyMs} ms` : 'Database unreachable')
      onChange()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setRunning(false)
    }
  }
  if (!LIVE) return <p className="text-body-sm text-ink-500">The demo build has no server or database.</p>
  if (!s) return <Skeleton className="h-48" />
  return (
    <div className="space-y-4">
      <div className={cn('flex items-center gap-3 rounded-[16px] px-4 py-3', s.ok ? 'bg-vital-50 text-vital-700' : 'bg-critical-50 text-critical-700')} role="status">
        <Database className="size-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{s.ok ? 'Connected' : 'Can’t reach the database'}</p>
          <p className="text-caption opacity-80">{s.ok ? `Answered in ${s.latencyMs} ms · checked ${dateTime(s.checkedAt)}` : s.error}</p>
        </div>
        <Button size="sm" onClick={() => void run()} disabled={running}><FlaskConical />{running ? 'Testing…' : 'Test connection'}</Button>
      </div>
      <KV
        items={[
          ['Host', `${s.host}:${s.port}`],
          ['Database', s.database],
          ['User', s.user],
          ['MySQL version', s.version ?? '—'],
          ['Tables', s.tables ?? '—'],
          ['Size', s.sizeMb !== null ? `${s.sizeMb} MB` : '—'],
          ['Migrations applied', s.migrationsApplied ?? '—'],
          ['Last migration', s.lastMigrationAt ? dateTime(s.lastMigrationAt) : '—'],
        ]}
      />
      <p className="rounded-[14px] bg-ink-50/70 px-4 py-3 text-caption text-ink-500">
        The connection is set in the server’s environment (<code className="font-mono">DATABASE_HOST</code>, <code className="font-mono">DATABASE_NAME</code>, … in <code className="font-mono">.env</code>), not here: the server needs the database before it can read any setting, so a wrong value saved here could never be undone from this screen. Change it on the server and restart.
      </p>
    </div>
  )
}
