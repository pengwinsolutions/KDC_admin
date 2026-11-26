'use client'
import { PurchaseOrdersScreen, type PoTab } from '../../kdc-store/PurchaseOrdersScreen'
import { useStoreCaps } from '../store-scope'
import { exportPurchaseOrders } from './exports'

/** The KDC+ Store's purchase-order list in the Partner portal; with reports.export, Export uses the server's CSV report. */
export function PortalPurchaseOrdersScreen(props: { initialStatus?: PoTab; initialSupplier?: string; initialSearch?: string; initialPage?: number; initialFrom?: string; initialTo?: string }) {
  const { poExport } = useStoreCaps()
  return <PurchaseOrdersScreen {...props} onExport={poExport ? exportPurchaseOrders : undefined} />
}
