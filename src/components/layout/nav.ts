import { can, pharmacyTeamOnly } from '@/store/session.store'
import { CalendarCheck2, LockKeyhole, ShieldAlert, MessagesSquare, UserRoundMinus, UserRoundSearch, AlarmClock, ArrowLeftRight, ClipboardPen, FileWarning, MonitorDot, Timer, UserRoundX, UserSearch,  Ban, CalendarOff, CalendarRange, CalendarX2, IndianRupee, Star, UserPlus, UserX, Banknote, RotateCcw, Megaphone, MessageSquareText, Send, Activity, BadgeCheck, BarChart3, Bell, Bike, Building2, ChartLine, CalendarClock, CalendarDays, Clock4, ClipboardCheck, ClipboardList, CreditCard, FileCheck2, FileSpreadsheet, Gauge, Landmark, Undo2, Crown, FileText, FlaskConical, HandCoins, Headphones, LayoutDashboard, Microscope, Percent, Pill, ScrollText, Settings, ShieldCheck, Stethoscope, Store, TestTubes, Truck, Users, Wallet, Gem } from 'lucide-react'
import type { ComponentType } from 'react'

export interface NavItem {
  href: string
  label: string
  icon: ComponentType<{ className?: string }>
  /** labs: home collections unassigned + reports overdue + collection codes locked. pharmacy: partner change requests + documents to review. */
  badge?: 'verification' | 'approvals' | 'support' | 'notifications' | 'labs' | 'pharmacy'
  gold?: boolean
  /** The permission needed to open it (live mode); of several, any one. None: every admin. */
  perm?: string | string[]
  /** Hidden from admins who hold this (they have the full page instead). */
  unless?: string
}

export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
    { href: '/reports', label: 'Reports & analytics', icon: BarChart3, perm: 'reports.view' },
  ] },
  // A hospital's own logins, for its own doctors only: hospital_business, hospital and hospital_audit each open their own groups.
  { group: 'Hospital', items: [
    { href: '/hospital/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: ['hospital_business.edit', 'hospital.edit', 'hospital_audit.view'], unless: 'doctors.view' },
  ] },
  { group: 'Team', items: [
    { href: '/hospital/team', label: 'Employees', icon: Users, perm: 'hospital_team.edit', unless: 'doctors.view' },
    { href: '/hospital/roles', label: 'Roles & access', icon: ShieldCheck, perm: 'hospital_team.edit', unless: 'doctors.view' },
  ] },
  { group: 'Appointments', items: [
    { href: '/hospital/today', label: 'Today', icon: CalendarDays, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/needs-doctor', label: 'Needs a doctor', icon: UserRoundSearch, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/appointments', label: 'All appointments', icon: CalendarClock, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/completed', label: 'Completed', icon: CalendarCheck2, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/cancellations', label: 'Cancellations', icon: CalendarX2, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/patient-no-shows', label: 'No-shows', icon: UserRoundMinus, perm: 'hospital_business.edit', unless: 'doctors.view' },
  ] },
  { group: 'Business', items: [
    { href: '/hospital/reports', label: 'Reports', icon: BarChart3, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/earnings', label: 'Earnings', icon: Wallet, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/payments', label: 'Payments', icon: HandCoins, perm: 'hospital_business.edit', unless: 'doctors.view' },
    { href: '/hospital/fees', label: 'Doctors & fees', icon: IndianRupee, perm: 'hospital_business.edit', unless: 'doctors.view' },
  ] },
  { group: 'Teamwork', items: [
    { href: '/hospital/requests', label: 'Team requests', icon: MessagesSquare, perm: ['hospital_business.edit', 'hospital.edit'], unless: 'doctors.view' },
  ] },
  { group: 'Doctors', items: [
    { href: '/hospital', label: 'My doctors', icon: Stethoscope, perm: 'hospital.edit', unless: 'doctors.view' },
    { href: '/hospital/new', label: 'Add doctor', icon: UserPlus, perm: 'hospital.edit', unless: 'doctors.view' },
    { href: '/hospital/applications', label: 'Applications', icon: ClipboardCheck, perm: 'hospital.edit', unless: 'doctors.view' },
  ] },
  { group: 'Availability', items: [
    { href: '/hospital/schedules', label: 'Schedules', icon: CalendarRange, perm: ['hospital.edit', 'hospital_business.edit'], unless: 'doctors.view' },
    { href: '/hospital/leave', label: 'Leave & time off', icon: CalendarOff, perm: ['hospital.edit', 'hospital_business.edit'], unless: 'doctors.view' },
  ] },
  { group: 'Quality', items: [
    { href: '/hospital/reviews', label: 'Patient reviews', icon: Star, perm: 'hospital.edit', unless: 'doctors.view' },
  ] },
  { group: 'Audit', items: [
    { href: '/hospital/findings', label: 'Audit findings', icon: ClipboardPen, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/scorecards', label: 'Doctor scorecards', icon: Gauge, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/audit', label: 'Working hours', icon: Clock4, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/consultations', label: 'Consultations', icon: Activity, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
  ] },
  { group: 'Checks', items: [
    { href: '/hospital/late', label: 'Joined late', icon: AlarmClock, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/missed', label: 'Didn’t come', icon: UserX, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/doctor-cancelled', label: 'Cancelled by doctor', icon: Ban, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/no-shows', label: 'Patient didn’t come', icon: UserRoundX, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/short', label: 'Very short', icon: Timer, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/left-open', label: 'Left open', icon: MonitorDot, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/no-records', label: 'No notes or prescription', icon: FileWarning, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/refunds', label: 'Cancellations & refunds', icon: Undo2, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
  ] },
  { group: 'Records', items: [
    { href: '/hospital/doctor-activity', label: 'Doctor activity', icon: UserSearch, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/doctor-changes', label: 'Doctor changes', icon: ArrowLeftRight, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/registrations', label: 'Registrations', icon: BadgeCheck, perm: ['hospital_audit.view', 'hospital.edit'], unless: 'doctors.view' },
    { href: '/hospital/activity', label: 'Employee activity', icon: ScrollText, perm: 'hospital_audit.view', unless: 'doctors.view' },
  ] },
  { group: 'People', items: [
    { href: '/patients', label: 'Patients', icon: Users, perm: 'patients.view' },
    { href: '/doctors', label: 'Doctors', icon: Stethoscope, perm: 'doctors.view' },
    { href: '/doctors/verification', label: 'Verification queue', icon: ClipboardCheck, badge: 'verification', perm: 'verification.view' },
    { href: '/doctors/approvals', label: 'Approvals', icon: BadgeCheck, badge: 'approvals', perm: 'verification.view' },
  ] },
  { group: 'Care', items: [
    { href: '/appointments', label: 'Appointments', icon: CalendarClock, perm: 'appointments.view' },
    { href: '/consultations', label: 'Consultations', icon: Activity, perm: 'consultations.view' },
  ] },
  { group: 'Pharmacy', items: [
    { href: '/pharmacy', label: 'Orders & partners', icon: Building2, perm: 'pharmacy.view' },
    // The shared medicine catalogue: one medicine or category at a time, or in bulk from a spreadsheet.
    { href: '/pharmacy/medicines', label: 'Medicines', icon: Pill, perm: 'pharmacy.view' },
    { href: '/pharmacy/medicines/import', label: 'Import medicines', icon: FileSpreadsheet, perm: 'pharmacy.edit' },
    // Wave 3: partners' legal change requests and compliance documents waiting for KDC+.
    { href: '/pharmacy/approvals', label: 'Pharmacy approvals', icon: FileCheck2, badge: 'pharmacy', perm: 'pharmacy.view' },
    // Wave 5: post-delivery returns at every partner, and partners' KPIs side by side.
    { href: '/pharmacy/returns', label: 'Pharmacy returns', icon: Undo2, perm: 'pharmacy.view' },
    { href: '/pharmacy/insights', label: 'Partner KPIs', icon: Gauge, perm: 'pharmacy.view' },
    // KDC+'s own pharmacy (its sub-pages are tabs inside /pharmacy/store).
    { href: '/pharmacy/store', label: 'KDC+ Store', icon: Store, perm: 'pharmacy.view' },
    { href: '/pharmacy/store/purchase-orders', label: 'Purchase orders', icon: ClipboardList, perm: 'pharmacy.view' },
    { href: '/pharmacy/store/suppliers', label: 'Suppliers', icon: Truck, perm: 'pharmacy.view' },
    { href: '/pharmacy/team', label: 'Pharmacy employees', icon: Users, perm: 'pharmacy_team.edit' },
  ] },
  // Labs (diagnostics); its pages are also tabs inside /labs.
  { group: 'Labs', items: [
    { href: '/labs', label: 'Lab operations', icon: FlaskConical, badge: 'labs', perm: 'labs.view' },
    { href: '/labs/partners', label: 'Partner labs', icon: Microscope, perm: 'labs.view' },
    { href: '/labs/tests', label: 'Lab tests', icon: TestTubes, perm: 'labs.view' },
    { href: '/labs/agents', label: 'Field & delivery agents', icon: Bike, perm: 'agents.view' },
    { href: '/labs/analytics', label: 'Lab analytics', icon: ChartLine, perm: 'labs.view' },
  ] },
  { group: 'KDC+ Plus', items: [
    { href: '/subscriptions', label: 'Subscribers', icon: Crown, gold: true, perm: 'membership.view' },
    { href: '/subscriptions/plans', label: 'Plans', icon: Gem, gold: true, perm: 'membership.view' },
  ] },
  { group: 'Finance', items: [
    { href: '/finance/transactions', label: 'Transactions', icon: CreditCard, perm: 'payments.view' },
    { href: '/finance/refunds', label: 'Refunds', icon: RotateCcw, perm: 'payments.view' },
    { href: '/finance/commissions', label: 'Commissions', icon: Percent, perm: 'commissions.view' },
    { href: '/finance/earnings', label: 'Doctor earnings', icon: Wallet, perm: 'payouts.view' },
    { href: '/finance/payouts', label: 'Payouts', icon: HandCoins, perm: 'payouts.view' },
    { href: '/finance/bank-accounts', label: 'Doctor bank accounts', icon: Banknote, perm: 'payouts.view' },
    // Wave 5: partner pharmacy settlements (maker-checker) and their GST registers.
    { href: '/pharmacy/settlements', label: 'Pharmacy settlements', icon: Landmark, perm: 'payouts.view' },
    { href: '/pharmacy/gst', label: 'Pharmacy GST', icon: FileSpreadsheet, perm: 'reports.view' },
  ] },
  { group: 'Engagement', items: [
    // The inbox is everyone's; its other sections are also tabs inside /notifications.
    { href: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
    { href: '/notifications/campaigns', label: 'Campaigns', icon: Megaphone, perm: 'notifications.view' },
    { href: '/notifications/templates', label: 'Message templates', icon: MessageSquareText, perm: 'notifications.view' },
    { href: '/notifications/deliveries', label: 'Delivery log', icon: Send, perm: 'notifications.view' },
    { href: '/content', label: 'Content', icon: FileText, perm: 'content.view' },
    { href: '/support', label: 'Support tickets', icon: Headphones, badge: 'support', perm: 'support.view' },
  ] },
  { group: 'Administration', items: [
    { href: '/admin-users', label: 'Admin users & roles', icon: ShieldCheck, perm: 'admin_users.view' },
    { href: '/settings', label: 'System settings', icon: Settings, perm: 'settings.view' },
    // Also a card in Settings; its own page so audit_logs.view works without settings.view.
    { href: '/audit-log', label: 'Audit log', icon: ScrollText, perm: 'audit_logs.view' },
    { href: '/data-breaches', label: 'Data breaches', icon: ShieldAlert, perm: 'audit_logs.view' },
    { href: '/privacy', label: 'Privacy & compliance', icon: LockKeyhole, perm: ['settings.view', 'patients.view', 'audit_logs.view'] },
  ] },
]

const opens = (i: NavItem, has: (perm: string) => boolean) => (!i.perm || [i.perm].flat().some(has)) && !(i.unless && has(i.unless))
/** For the signed-in admin. A Pharmacy Admin has Pharmacy employees instead of Admin users & roles. */
export const mayOpen = (i: NavItem) => opens(i, can) && !(i.href === '/admin-users' && pharmacyTeamOnly())

/** Whose hospital panel it is, shown under the logo. */
export function hospitalTeam() {
  if (can('hospital_team.edit')) return 'Hospital admin'
  const teams = [['hospital_business.edit', 'Business team'], ['hospital.edit', 'Doctors team'], ['hospital_audit.view', 'Audit team']].filter(([p]) => can(p))
  return teams.length === 1 ? teams[0][1] : 'KDC+ partner'
}

/** The groups and items this admin may open; with `has`, what a role's holder would. */
export const visibleNav = (has?: (perm: string) => boolean) => NAV.map((g) => ({ ...g, items: g.items.filter((i) => (has ? opens(i, has) : mayOpen(i))) })).filter((g) => g.items.length)

export const ALL_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))

/** The nav item a path belongs to: the longest href that prefixes it. */
export function activeHref(pathname: string) {
  return ALL_NAV.filter((i) => pathname === i.href || pathname.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]?.href
}
