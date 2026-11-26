'use client'
import { ArrowRightLeft, Banknote, Bell, Bike, BookCheck, HandCoins, CalendarClock, ClipboardCheck, ClipboardList, ClipboardPen, FileSpreadsheet, History, LayoutDashboard, PackagePlus, Pill, ReceiptText, Repeat, Settings2, ShieldAlert, ShieldCheck, Truck, Undo2, Users } from 'lucide-react'
// Wave 5: returns, credit notes, settlements, GST registers, insights.
import { ChartColumn, FileMinus2, Landmark, RotateCcw, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { PortalShell, type PortalConfig } from '@/components/layout/portal-shell'
import { usePortalPermissions, useSyncPortalPermissions } from './usePortalPermissions'
import { PharmacyNotificationsBell } from './notifications/NotificationsBell'
import { DeliveryDialogHost } from './delivery-actions'
import { HeaderStatusPill } from './settings/store-status'

const CONFIG: PortalConfig = {
  kind: 'pharmacy',
  dark: true,
  label: 'Pharmacy',
  nav: [
    { group: 'Store', items: [
      { href: '/pharmacy-portal', label: 'Overview', icon: LayoutDashboard },
      { href: '/pharmacy-portal/orders', label: 'Orders', icon: ClipboardList, permission: 'orders.view' },
      { href: '/pharmacy-portal/deliveries', label: 'Deliveries', icon: Bike, permission: 'delivery.view' },
      { href: '/pharmacy-portal/cash', label: 'Cash hand-in', icon: HandCoins, permission: 'delivery.approve' },
      { href: '/pharmacy-portal/returns', label: 'Returns', icon: RotateCcw, permission: 'returns.view' },
    ] },
    { group: 'Billing', items: [
      { href: '/pharmacy-portal/invoices', label: 'Invoices', icon: ReceiptText, permission: 'billing.view' },
      { href: '/pharmacy-portal/returns/credit-notes', label: 'Credit notes', icon: FileMinus2, permission: 'billing.view' },
    ] },
    { group: 'Stock', items: [
      { href: '/pharmacy-portal/inventory', label: 'Inventory', icon: Pill, permission: 'inventory.view' },
      { href: '/pharmacy-portal/receipts', label: 'Receive stock', icon: PackagePlus, permission: 'purchasing.view' },
      // Wave 4: counts and the recall inbox.
      { href: '/pharmacy-portal/stock-counts', label: 'Stock counts', icon: ClipboardCheck, permission: 'inventory.view' },
      { href: '/pharmacy-portal/recalls', label: 'Recalls', icon: ShieldAlert, permission: 'inventory.view' },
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
  const config = useMemo(() => ({ ...CONFIG, permissions }), [permissions])
  return (
    <PortalShell config={config}>
      {children}
      {/* Wave 2: dispatch, reattempt and deliver dialogs, opened from any portal page. */}
      <DeliveryDialogHost />
    </PortalShell>
  )
}
