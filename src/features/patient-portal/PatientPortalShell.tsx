'use client'
import { Bell, BotMessageSquare, CalendarClock, CreditCard, Crown, FlaskConical, FolderHeart, LayoutDashboard, LifeBuoy, Package, Pill, ScrollText, Stethoscope, TestTubes, UserRound } from 'lucide-react'
import { PortalShell, type PortalConfig } from '@/components/layout/portal-shell'
import { useResource } from '@/hooks/useResource'
import { getPatientFeatures } from '@/services/portal/patient-account'
import { useSessionStore } from '@/store/session.store'

/** The patient app's sections, on the web: book and manage care, records, orders and payments, account. */
const CONFIG: PortalConfig = {
  kind: 'patient',
  label: 'My health',
  nav: [
    { group: 'Care', items: [
      { href: '/my', label: 'Overview', icon: LayoutDashboard },
      { href: '/my/doctors', label: 'Book a doctor', icon: Stethoscope },
      { href: '/my/appointments', label: 'Appointments', icon: CalendarClock },
      { href: '/my/lab-tests', label: 'Lab tests', icon: TestTubes },
      { href: '/my/pharmacy', label: 'Pharmacy', icon: Pill },
    ] },
    { group: 'Records', items: [
      { href: '/my/records', label: 'Health records', icon: FolderHeart },
      { href: '/my/prescriptions', label: 'Prescriptions', icon: ScrollText },
      { href: '/my/reports', label: 'Lab reports', icon: FlaskConical },
    ] },
    { group: 'Orders & payments', items: [
      { href: '/my/orders', label: 'Orders', icon: Package },
      { href: '/my/payments', label: 'Payments & invoices', icon: CreditCard },
      { href: '/my/subscription', label: 'KDC+ Plus', icon: Crown },
    ] },
    { group: 'Account', items: [
      { href: '/my/profile', label: 'Profile & family', icon: UserRound },
      { href: '/my/notifications', label: 'Notifications', icon: Bell },
      { href: '/my/assistant', label: 'KDC+ Assistant', icon: BotMessageSquare },
      { href: '/my/help', label: 'Help & support', icon: LifeBuoy },
    ] },
  ],
  tabs: [
    { href: '/my', label: 'Home', icon: LayoutDashboard },
    { href: '/my/doctors', label: 'Doctors', icon: Stethoscope },
    { href: '/my/appointments', label: 'Appointments', icon: CalendarClock },
    { href: '/my/orders', label: 'Orders', icon: Package },
    { href: '/my/profile', label: 'Profile', icon: UserRound },
  ],
  subtitle: (s) => (s.mobile ? `+91 ${s.mobile}` : undefined),
  // The app's words.
  signOut: { label: 'Log out', confirm: { title: 'Log out of KDC+?', body: 'You will need your mobile number and a new code to sign in again.' } },
}

/** While the profile is being set up nothing else opens (ProfileGate), so no navigation is offered. */
const SETUP: PortalConfig = { ...CONFIG, nav: [], tabs: [] }
/** Sections an admin can switch off (Settings → Features), hidden as in the app. */
const FEATURE: Record<string, string> = { '/my/lab-tests': 'diagnostics', '/my/pharmacy': 'pharmacy', '/my/subscription': 'membership' }

export function PatientPortalShell({ children }: { children: React.ReactNode }) {
  const settingUp = useSessionStore((s) => s.session?.kind === 'patient' && s.session.profileCompleted === false)
  const on = useResource(getPatientFeatures).data
  const config = { ...CONFIG, nav: CONFIG.nav.map((g) => ({ ...g, items: g.items.filter((i) => !FEATURE[i.href] || (on?.(FEATURE[i.href]) ?? true)) })) }
  return <PortalShell config={settingUp ? SETUP : config}>{children}</PortalShell>
}
