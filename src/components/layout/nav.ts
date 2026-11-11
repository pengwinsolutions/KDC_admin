import { Activity, BadgeCheck, BarChart3, Bell, Building2, CalendarClock, ClipboardCheck, CreditCard, Crown, FileText, FlaskConical, HandCoins, Headphones, LayoutDashboard, Percent, Pill, Settings, ShieldCheck, Stethoscope, TestTubes, Users, Wallet, Gem } from 'lucide-react'
import type { ComponentType } from 'react'

export interface NavItem {
  href: string
  label: string
  icon: ComponentType<{ className?: string }>
  badge?: 'verification' | 'approvals' | 'support' | 'notifications'
  gold?: boolean
}

export const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/reports', label: 'Reports & analytics', icon: BarChart3 },
  ] },
  { group: 'People', items: [
    { href: '/patients', label: 'Patients', icon: Users },
    { href: '/doctors', label: 'Doctors', icon: Stethoscope },
    { href: '/doctors/verification', label: 'Verification queue', icon: ClipboardCheck, badge: 'verification' },
    { href: '/doctors/approvals', label: 'Approvals', icon: BadgeCheck, badge: 'approvals' },
  ] },
  { group: 'Care', items: [
    { href: '/appointments', label: 'Appointments', icon: CalendarClock },
    { href: '/consultations', label: 'Consultations', icon: Activity },
  ] },
  { group: 'Commerce', items: [
    { href: '/pharmacy', label: 'Pharmacy', icon: Building2 },
    { href: '/pharmacy/medicines', label: 'Medicines', icon: Pill },
    { href: '/labs', label: 'Labs', icon: FlaskConical },
    { href: '/labs/tests', label: 'Lab tests', icon: TestTubes },
  ] },
  { group: 'KDC+ Plus', items: [
    { href: '/membership', label: 'Members', icon: Crown, gold: true },
    { href: '/membership/plans', label: 'Plans', icon: Gem, gold: true },
  ] },
  { group: 'Finance', items: [
    { href: '/finance/transactions', label: 'Transactions', icon: CreditCard },
    { href: '/finance/commissions', label: 'Commissions', icon: Percent },
    { href: '/finance/earnings', label: 'Doctor earnings', icon: Wallet },
    { href: '/finance/payouts', label: 'Payouts', icon: HandCoins },
  ] },
  { group: 'Engagement', items: [
    { href: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
    { href: '/content', label: 'Content', icon: FileText },
    { href: '/support', label: 'Support tickets', icon: Headphones, badge: 'support' },
  ] },
  { group: 'Administration', items: [
    { href: '/admin-users', label: 'Admin users & roles', icon: ShieldCheck },
    { href: '/settings', label: 'System settings', icon: Settings },
  ] },
]

export const ALL_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))

/** The nav item a path belongs to: the longest href that prefixes it. */
export function activeHref(pathname: string) {
  return ALL_NAV.filter((i) => pathname === i.href || pathname.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0]?.href
}
