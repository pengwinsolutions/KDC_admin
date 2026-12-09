'use client'
import { ArrowRightLeft, Banknote, Bell, Bike, BookCheck, HandCoins, CalendarClock, ClipboardCheck, ClipboardList, ClipboardPen, FileSpreadsheet, History, LayoutDashboard, PackagePlus, Pill, ReceiptText, Repeat, Settings2, ShieldAlert, ShieldCheck, Truck, Undo2, Users, FileHeart } from 'lucide-react'
// Wave 5: returns, credit notes, settlements, GST registers, insights.
import { ChartColumn, FileMinus2, Landmark, PillBottle, RotateCcw, ScanBarcode, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { usePathname } from 'next/navigation'
import { PortalShell, type PortalConfig } from '@/components/layout/portal-shell'
import { usePortalPermissions, useSyncPortalPermissions } from './usePortalPermissions'
import { PharmacyNotificationsBell } from './notifications/NotificationsBell'
import { DeliveryDialogHost } from './delivery-actions'
import { HeaderStatusPill } from './settings/store-status'
import { useOnboardingGate } from './onboarding/store'
import { OnboardingLocked, OnboardingScreen } from './onboarding/OnboardingScreen'

/** What a store can open before KDC+ approves it: its onboarding (home), settings, documents, staff, notifications and log. */
const ONBOARDING_PAGES = ['/pharmacy-portal', '/pharmacy-portal/settings', '/pharmacy-portal/compliance', '/pharmacy-portal/staff', '/pharmacy-portal/notifications', '/pharmacy-portal/activity']
const openWhileOnboarding = (path: string) => ONBOARDING_PAGES.some((h) => path === h || (h !== '/pharmacy-portal' && path.startsWith(`${h}/`)))

const CONFIG: PortalConfig = {
  kind: 'pharmacy',
  dark: true,
  label: 'Pharmacy',
  nav: [
    { group: 'Store', items: [
      { href: '/pharmacy-portal', label: 'Overview', icon: LayoutDashboard },
      { href: '/pharmacy-portal/orders', label: 'Orders', icon: ClipboardList, permission: 'orders.view' },
      // In-clinic prescriptions doctors near the store sent for collection.
      { href: '/pharmacy-portal/prescriptions', label: 'Prescriptions', icon: FileHeart, permission: 'prescriptions.view' },
      { href: '/pharmacy-portal/deliveries', label: 'Deliveries', icon: Bike, permission: 'delivery.view' },
      { href: '/pharmacy-portal/cash', label: 'Cash hand-in', icon: HandCoins, permission: 'delivery.approve' },
      { href: '/pharmacy-portal/returns', label: 'Returns', icon: RotateCcw, permission: 'returns.view' },
    ] },
    { group: 'Billing', items: [
      // Walk-in sales at the counter (POS).
      { href: '/pharmacy-portal/pos', label: 'Counter billing', icon: ScanBarcode, permission: 'billing.view' },
      { href: '/pharmacy-portal/invoices', label: 'Invoices', icon: ReceiptText, permission: 'billing.view' },
      { href: '/pharmacy-portal/returns/credit-notes', label: 'Credit notes', icon: FileMinus2, permission: 'billing.view' },
    ] },
    { group: 'Stock', items: [
      { href: '/pharmacy-portal/inventory', label: 'Inventory', icon: Pill, permission: 'inventory.view' },
      { href: '/pharmacy-portal/receipts', label: 'Receive stock', icon: PackagePlus, permission: 'purchasing.view' },
      // Wave 4: counts and the recall inbox.
      { href: '/pharmacy-portal/stock-counts', label: 'Stock counts', icon: ClipboardCheck, permission: 'inventory.view' },
      { href: '/pharmacy-portal/recalls', label: 'Recalls', icon: ShieldAlert, permission: 'inventory.view' },
      // New medicines: the store asks KDC+ to add one to the shared catalogue.
      { href: '/pharmacy-portal/medicine-requests', label: 'Medicine requests', icon: PillBottle, permission: 'inventory.view' },
    ] },
    // Wave 4: purchasing (the KDC+ Store's screens, scoped to this store).
    { group: 'Purchasing', items: [
      { href: '/pharmacy-portal/purchase-orders', label: 'Purchase orders', icon: ClipboardPen, permission: 'purchasing.view' },
      { href: '/pharmacy-portal/reorder', label: 'Reorder suggestions', icon: Repeat, permission: 'purchasing.view' },
      { href: '/pharmacy-portal/suppliers', label: 'Suppliers', icon: Truck, permission: 'purchasing.view' },
      { href: '/pharmacy-portal/supplier-returns', label: 'Supplier returns', icon: Undo2, permission: 'purchasing.view' },
    ] },
    { group: 'Reports', items: [
      { href: '/pharmacy-portal/insights', label: 'Insights', icon: ChartColumn, permission: 'dashboard.view' },
      { href: '/pharmacy-portal/movements', label: 'Movements', icon: ArrowRightLeft, permission: 'reports.view' },
      { href: '/pharmacy-portal/reports/expiry', label: 'Expiry report', icon: CalendarClock, permission: 'reports.view' },
      { href: '/pharmacy-portal/reports/registers', label: 'Drug registers', icon: BookCheck, permission: 'reports.view' },
      { href: '/pharmacy-portal/reports/purchasing', label: 'Purchasing reports', icon: FileSpreadsheet, permission: 'reports.export' },
      { href: '/pharmacy-portal/reports/gst', label: 'GST registers', icon: Landmark, permission: 'reports.view' },
      { href: '/pharmacy-portal/finance', label: 'Settlements', icon: Wallet, permission: 'finance.view' },
      { href: '/pharmacy-portal/earnings', label: 'Earnings', icon: Banknote, permission: 'finance.view' },
    ] },
    { group: 'Account', items: [
      { href: '/pharmacy-portal/settings', label: 'Store settings', icon: Settings2, permission: 'settings.view' },
      { href: '/pharmacy-portal/compliance', label: 'Compliance', icon: ShieldCheck, permission: 'compliance.view' },
      { href: '/pharmacy-portal/notifications', label: 'Notifications', icon: Bell },
      { href: '/pharmacy-portal/staff', label: 'Staff', icon: Users, permission: 'staff.view' },
      { href: '/pharmacy-portal/activity', label: 'Activity log', icon: History, permission: 'audit.view' },
    ] },
  ],
  subtitle: (s) => s.pharmacy?.name,
  // Wave 3: the store's Open / Closed / Paused / Compliance hold pill (settings.view), beside the bell.
  headerExtra: (
    <>
      <HeaderStatusPill />
      <PharmacyNotificationsBell />
    </>
  ),
}

/** The Partner portal's frame; nav items and pages follow the person's permissions (the server enforces them). */
export function PharmacyPortalShell({ children }: { children: React.ReactNode }) {
  useSyncPortalPermissions()
  const permissions = usePortalPermissions()
  // Not approved yet (onboarding / in review): the home page is the onboarding wizard and only the account pages open.
  const onboarding = useOnboardingGate()
  const pathname = usePathname()
  const config = useMemo(() => {
    if (!onboarding) return { ...CONFIG, permissions }
    const nav = CONFIG.nav
      .map((g) => ({ ...g, items: g.items.filter((i) => openWhileOnboarding(i.href)).map((i) => (i.href === '/pharmacy-portal' ? { ...i, label: 'Onboarding', icon: ClipboardCheck } : i)) }))
      .filter((g) => g.items.length)
    return { ...CONFIG, nav, permissions }
  }, [permissions, onboarding])
  return (
    <PortalShell config={config}>
      {!onboarding ? children : pathname === '/pharmacy-portal' ? <OnboardingScreen /> : openWhileOnboarding(pathname) ? children : <OnboardingLocked />}
      {/* Wave 2: dispatch, reattempt and deliver dialogs, opened from any portal page. */}
      <DeliveryDialogHost />
    </PortalShell>
  )
}
