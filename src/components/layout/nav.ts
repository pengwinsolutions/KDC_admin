import { can } from '@/store/session.store'
import { Activity, BadgeCheck, BarChart3, Bell, Building2, CalendarClock, ClipboardCheck, CreditCard, Crown, FileText, FlaskConical, HandCoins, Headphones, LayoutDashboard, Percent, Pill, Settings, ShieldCheck, Stethoscope, TestTubes, Users, Wallet, Gem } from 'lucide-react'
import type { ComponentType } from 'react'

export interface NavItem {
  href: string
  label: string
  icon: ComponentType<{ className?: string }>
  badge?: 'verification' | 'approvals' | 'support' | 'notifications'
  gold?: boolean
  /** The permission needed to open it (live mode). None: every admin. */
  perm?: string
}

export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
    { href: '/reports', label: 'Reports & analytics', icon: BarChart3, perm: 'reports.view' },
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
  { group: 'Commerce', items: [
    { href: '/pharmacy', label: 'Pharmacy', icon: Building2, perm: 'pharmacy.view' },
    { href: '/pharmacy/medicines', label: 'Medicines', icon: Pill, perm: 'pharmacy.view' },
    { href: '/labs', label: 'Labs', icon: FlaskConical, perm: 'labs.view' },
    { href: '/labs/tests', label: 'Lab tests', icon: TestTubes, perm: 'labs.view' },
  ] },
  { group: 'KDC+ Plus', items: [
    { href: '/membership', label: 'Members', icon: Crown, gold: true, perm: 'membership.view' },
    { href: '/membership/plans', label: 'Plans', icon: Gem, gold: true, perm: 'membership.view' },
  ] },
  { group: 'Finance', items: [
    { href: '/finance/transactions', label: 'Transactions', icon: CreditCard, perm: 'payments.view' },
    { href: '/finance/commissions', label: 'Commissions', icon: Percent, perm: 'commissions.view' },
    { href: '/finance/earnings', label: 'Doctor earnings', icon: Wallet, perm: 'payouts.view' },
    { href: '/finance/payouts', label: 'Payouts', icon: HandCoins, perm: 'payouts.view' },
  ] },
  { group: 'Engagement', items: [
    { href: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
    { href: '/content', label: 'Content', icon: FileText, perm: 'content.view' },
    { href: '/support', label: 'Support tickets', icon: Headphones, badge: 'support', perm: 'support.view' },
  ] },
  { group: 'Administration', items: [
    { href: '/admin-users', label: 'Admin users & roles', icon: ShieldCheck, perm: 'admin_users.view' },
    { href: '/settings', label: 'System settings', icon: Settings, perm: 'settings.view' },
  ] },
]

/** The groups and items this admin may open. */
export const visibleNav = () => NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(i.perm)) })).filter((g) => g.items.length)

export const ALL_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))

/** The nav item a path belongs to: the longest href that prefixes it. */
export function activeHref(pathname: string) {
  return ALL_NAV.filter((i) => pathname === i.href || pathname.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]?.href
}
