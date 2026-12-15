import { can } from '@/store/session.store'
import { Banknote, RotateCcw, Megaphone, MessageSquareText, Send, Activity, BadgeCheck, BarChart3, Bell, Bike, Building2, ChartLine, CalendarClock, ClipboardCheck, ClipboardList, CreditCard, FileCheck2, FileSpreadsheet, Gauge, Landmark, Undo2, Crown, FileText, FlaskConical, HandCoins, Headphones, Hospital, LayoutDashboard, Microscope, Percent, Pill, ScrollText, Settings, ShieldCheck, Stethoscope, Store, TestTubes, Truck, Users, Wallet, Gem } from 'lucide-react'
import type { ComponentType } from 'react'

export interface NavItem {
  href: string
  label: string
  icon: ComponentType<{ className?: string }>
  /** labs: home collections unassigned + reports overdue + collection codes locked. pharmacy: partner change requests + documents to review. */
  badge?: 'verification' | 'approvals' | 'support' | 'notifications' | 'labs' | 'pharmacy'
  gold?: boolean
  /** The permission needed to open it (live mode). None: every admin. */
  perm?: string
  /** Hidden from admins who hold this (they have the full page instead). */
  unless?: string
}

export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
    { href: '/reports', label: 'Reports & analytics', icon: BarChart3, perm: 'reports.view' },
  ] },
  { group: 'People', items: [
    { href: '/patients', label: 'Patients', icon: Users, perm: 'patients.view' },
    // A hospital's own login: the doctors it added.
    { href: '/hospital', label: 'My doctors', icon: Hospital, perm: 'hospital.edit', unless: 'doctors.view' },
    { href: '/doctors', label: 'Doctors', icon: Stethoscope, perm: 'doctors.view' },
    { href: '/doctors/verification', label: 'Verification queue', icon: ClipboardCheck, badge: 'verification', perm: 'verification.view' },
    { href: '/doctors/approvals', label: 'Approvals', icon: BadgeCheck, badge: 'approvals', perm: 'verification.view' },
  ] },
  { group: 'Care', items: [
    { href: '/appointments', label: 'Appointments', icon: CalendarClock, perm: 'appointments.view' },
    { href: '/consultations', label: 'Consultations', icon: Activity, perm: 'consultations.view' },
  ] },
  { group: 'Commerce', items: [
    { href: '/pharmacy', label: 'Pharmacy', icon: Building2, perm: 'pharmacy.view' },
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
  ] },
]

export const mayOpen = (i: NavItem) => (!i.perm || can(i.perm)) && !(i.unless && can(i.unless))

/** The groups and items this admin may open. */
export const visibleNav = () => NAV.map((g) => ({ ...g, items: g.items.filter(mayOpen) })).filter((g) => g.items.length)

export const ALL_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))

/** The nav item a path belongs to: the longest href that prefixes it. */
export function activeHref(pathname: string) {
  return ALL_NAV.filter((i) => pathname === i.href || pathname.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]?.href
}
