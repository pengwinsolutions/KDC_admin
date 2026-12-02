'use client'
import { createContext, useContext } from 'react'
import { LIVE } from '@/lib/api/config'
import { inventoryApi, type InventoryApi, type StoreApiBase } from '@/services/portal/inventory'
import { storeOrdersApi, type StoreOrdersApi } from '@/services/portal/pharmacy'
import { purchasingApi, type PurchasingApi } from '@/services/portal/store'
import { stockControlApi, type StockControlApi } from '@/services/portal/stock-control'
import { kindOf, useSessionStore, type AdminSession } from '@/store/session.store'
import type { PharmacyPermission } from './permissions'
import { usePortalPermissions } from './usePortalPermissions'

/**
 * The pharmacy-portal screens serve two stores:
 * - a partner's own store, in the pharmacy portal (`/pharmacy-portal/*` pages and API),
 *   for its owner and employees;
 * - the KDC+ Store (KDC+'s house pharmacy), in the admin panel (`/pharmacy/store/*`
 *   pages, `/admin/store/*` API), for admins by permission.
 *
 * A screen reads where its API and pages are, and what this person may do, from this
 * scope. The pharmacy portal is the default, so its pages need no provider.
 */
export type StoreKind = 'portal' | 'admin'

export interface StoreScope {
  kind: StoreKind
  apiBase: StoreApiBase
  /** Where the store's pages live; `href('/inventory')` → `/pharmacy-portal/inventory`. */
  root: string
  href: (path?: string) => string
  inv: InventoryApi
  orders: StoreOrdersApi
  /** Suppliers, purchase orders, reorder suggestions (the KDC+ Store's screens in `features/kdc-store`, reused by partners since Wave 4). */
  purchasing: PurchasingApi
  /** Supplier returns, stock counts, the recall inbox (Wave 4; both stores, the KDC+ Store without CSV reports). */
  stock: StockControlApi
}

function makeScope(kind: StoreKind, apiBase: StoreApiBase, root: string): StoreScope {
  return { kind, apiBase, root, href: (path = '') => `${root}${path}`, inv: inventoryApi(apiBase), orders: storeOrdersApi(apiBase), purchasing: purchasingApi(apiBase), stock: stockControlApi(apiBase) }
}

// Module-level, so the bound calls are stable (useResource needs stable fetchers).
export const PORTAL_SCOPE = makeScope('portal', '/pharmacy-portal', '/pharmacy-portal')
export const ADMIN_STORE_SCOPE = makeScope('admin', '/admin/store', '/pharmacy/store')

const ScopeContext = createContext<StoreScope>(PORTAL_SCOPE)

export function StoreScopeProvider({ kind, children }: { kind: StoreKind; children: React.ReactNode }) {
  return <ScopeContext.Provider value={kind === 'admin' ? ADMIN_STORE_SCOPE : PORTAL_SCOPE}>{children}</ScopeContext.Provider>
}

export const useStoreScope = () => useContext(ScopeContext)

/**
 * What this person may do in the store. The server enforces all of it; the screens only hide what would be refused.
 *
 * | cap | Partner portal (access matrix; owner: all) | KDC+ Store (admin) |
 * |---|---|---|
 * | `dashboard` (store stats) | `dashboard.view` | `pharmacy.view` |
 * | `viewOrders` | `orders.view` | `pharmacy.view` |
 * | `pack` (confirm, pack) | `orders.edit` | `pharmacy.edit` |
 * | `dispatch` (out for delivery, delivered) | `delivery.edit` | `pharmacy.edit` |
 * | `cancelOrders` | `orders.approve` | `pharmacy.edit` |
 * | `moveOrders` | `pack` or `dispatch` | `pharmacy.edit` |
 * | `viewRx` (prescription files) | `prescriptions.view` | `pharmacy.view` |
 * | `verifyRx` | `prescriptions.approve` | `pharmacy.approve` |
 * | `viewStock` | `inventory.view` | `pharmacy.view` |
 * | `racks` (rack locations) | `inventory.edit` | `pharmacy.edit` |
 * | `receive` (receipts) | `purchasing.edit` | `pharmacy.edit` |
 * | `adjust` (adjust/write off, quarantine, reorder levels) | `inventory.approve` | `pharmacy.approve` |
 * | `reports` (expiry report, movements) | `reports.view` | `pharmacy.view` |
 * | `costs` (purchase costs and values) | `inventory.costs` | `pharmacy.approve` |
 *
 * Wave 2 intake (Partner portal only): `intake` (accept / decline / prescriber routes exist), `accept` ⇔ `orders.edit`,
 * `decline` ⇔ `orders.approve`, `editPrescriber` ⇔ `prescriptions.edit`, `ownDeliveries` ⇔ `delivery.own_only` (never the owner).
 *
 * Wave 2 delivery (`delivery`: the dispatch / deliver / failed / reattempt / return routes exist; both stores since Wave 3):
 * `deliveryView` / `deliveryEdit` / `deliveryApprove` ⇔ portal `delivery.view|edit|approve`, KDC+ Store `pharmacy.view|edit|approve`.
 * `ownRiders` (staff riders, cash hand-ins) and `deliveryProof` (photo at delivery): Partner portal only; the KDC+ Store
 * sends orders with KDC+ delivery agents or a named outside rider and takes no photo.
 *
 * And, for the KDC+ Store's own screens: `manage` ⇔ `pharmacy.approve` (order/cancel/close POs, spend),
 * `operate` ⇔ `pharmacy.edit` (drafts, suppliers), `view` ⇔ `pharmacy.view`. In the portal `manage` is the
 * owner, `operate` either order or receiving work, `view` anything at all.
 *
 * Wave 4, purchasing (both stores; the `features/kdc-store` screens read these, not `manage`/`operate`):
 * | cap | Partner portal | KDC+ Store |
 * |---|---|---|
 * | `poView` (suppliers, POs, reorder, supplier returns) | `purchasing.view` | `pharmacy.view` |
 * | `poEdit` (drafts, suppliers, receiving, duplicate, reorder → draft) | `purchasing.edit` | `pharmacy.edit` |
 * | `poApprove` (place, cancel, close; dispatch / credit returns) | `purchasing.approve` | `pharmacy.approve` |
 * | `poMoney` (rates, totals, spend) | `inventory.costs` | `pharmacy.edit` |
 * | `poSpend` (supplier spend) | `inventory.costs` | `pharmacy.approve` |
 * | `poPdf` (PO PDF, debit note) | `purchasing.view` + `inventory.costs` | `pharmacy.edit` |
 * | `poExport` (PO / return CSV from the server) | `reports.export` + `purchasing.view` | — |
 * | `exportCsv` (any list or report as CSV) | `reports.export` | whoever sees it |
 * | `counts` / `countEdit` / `countApprove` (stock counts, recall inbox) | `inventory.view|edit|approve` | `pharmacy.view|edit|approve` |
 */
export interface StoreCaps {
  manage: boolean
  operate: boolean
  view: boolean
  dashboard: boolean
  verifyRx: boolean
  viewRx: boolean
  viewOrders: boolean
  moveOrders: boolean
  pack: boolean
  dispatch: boolean
  cancelOrders: boolean
  viewStock: boolean
  racks: boolean
  receive: boolean
  adjust: boolean
  reports: boolean
  /** Download a list or report as CSV (portal: reports.export; KDC+ Store: whoever sees it). */
  exportCsv: boolean
  costs: boolean
  intake: boolean
  accept: boolean
  decline: boolean
  editPrescriber: boolean
  deliveryView: boolean
  deliveryEdit: boolean
  deliveryApprove: boolean
  ownDeliveries: boolean
  delivery: boolean
  ownRiders: boolean
  deliveryProof: boolean
  poView: boolean
  poEdit: boolean
  poApprove: boolean
  poMoney: boolean
  poSpend: boolean
  poPdf: boolean
  poExport: boolean
  countEdit: boolean
  countApprove: boolean
}

const NO_WAVE2 = { intake: false, accept: false, decline: false, editPrescriber: false, deliveryView: false, deliveryEdit: false, deliveryApprove: false, ownDeliveries: false, delivery: false, ownRiders: false, deliveryProof: false }

const NO_WAVE4 = { poView: false, poEdit: false, poApprove: false, poMoney: false, poSpend: false, poPdf: false, poExport: false, countEdit: false, countApprove: false }

const NONE: StoreCaps = { ...NO_WAVE2, ...NO_WAVE4, manage: false, operate: false, view: false, dashboard: false, verifyRx: false, viewRx: false, viewOrders: false, moveOrders: false, pack: false, dispatch: false, cancelOrders: false, viewStock: false, racks: false, receive: false, adjust: false, reports: false, exportCsv: false, costs: false }

/** `permissions`: the partner's portal permissions (usePortalPermissions); null while loading shows nothing extra. */
export function capsFor(kind: StoreKind, session: AdminSession | null, permissions: readonly PharmacyPermission[] | null = null): StoreCaps {
  if (kind === 'portal') {
    if (kindOf(session) !== 'pharmacy') return NONE
    const owner = session?.pharmacyRole === 'owner'
    const has = (slug: PharmacyPermission) => owner || Boolean(permissions?.includes(slug))
    const c = {
      dashboard: has('dashboard.view'),
      viewOrders: has('orders.view'),
      pack: has('orders.edit'),
      dispatch: has('delivery.edit'),
      cancelOrders: has('orders.approve'),
      viewRx: has('prescriptions.view'),
      verifyRx: has('prescriptions.approve'),
      viewStock: has('inventory.view'),
      racks: has('inventory.edit'),
      receive: has('purchasing.edit'),
      adjust: has('inventory.approve'),
      reports: has('reports.view'),
      exportCsv: has('reports.export'),
      costs: has('inventory.costs'),
    }
    const moveOrders = c.pack || c.dispatch
    const wave2 = {
      intake: true,
      accept: c.pack,
      decline: c.cancelOrders,
      editPrescriber: has('prescriptions.edit'),
      deliveryView: has('delivery.view'),
      deliveryEdit: c.dispatch,
      deliveryApprove: has('delivery.approve'),
      // Owners hold every slug, own-only included, but it never limits them.
      ownDeliveries: !owner && Boolean(permissions?.includes('delivery.own_only')),
      delivery: true,
      ownRiders: true,
      deliveryProof: true,
    }
    const wave4 = {
      poView: has('purchasing.view'),
      poEdit: has('purchasing.edit'),
      poApprove: has('purchasing.approve'),
      poMoney: c.costs,
      poSpend: c.costs,
      poPdf: has('purchasing.view') && c.costs,
      poExport: has('reports.export') && has('purchasing.view'),
      countEdit: c.racks,
      countApprove: c.adjust,
    }
    return { ...c, ...wave2, ...wave4, moveOrders, manage: owner, operate: moveOrders || c.receive, view: owner || Boolean(permissions?.length) }
  }
  if (kindOf(session) !== 'admin') return NONE
  // The demo grants every permission.
  const has = (slug: string) => !LIVE || Boolean(session?.permissions?.includes(slug))
  const manage = has('pharmacy.approve')
  const operate = has('pharmacy.edit')
  const view = manage || operate || has('pharmacy.view')
  return {
    ...NO_WAVE2,
    ...NO_WAVE4,
    // Wave 4: the store's purchasing screens, as they always were (money and PDFs from pharmacy.edit).
    poView: view,
    poEdit: operate,
    poApprove: manage,
    poMoney: operate,
    poSpend: manage,
    poPdf: operate,
    // Wave 4: the store's stock counts and recall inbox (/admin/store/stock-counts, /recalls).
    countEdit: operate,
    countApprove: manage,
    // Wave 3: the store's delivery routes (/admin/store/deliveries, orders/:code/dispatch …).
    delivery: true,
    deliveryView: view,
    deliveryEdit: operate,
    deliveryApprove: manage,
    manage,
    operate,
    view,
    dashboard: view,
    verifyRx: manage,
    viewRx: view,
    viewOrders: view,
    moveOrders: operate,
    pack: operate,
    dispatch: operate,
    cancelOrders: operate,
    viewStock: view,
    racks: operate,
    receive: operate,
    adjust: manage,
    reports: view,
    exportCsv: view,
    costs: manage,
  }
}

export function useStoreCaps(): StoreCaps {
  const { kind } = useStoreScope()
  const session = useSessionStore((s) => s.session)
  const permissions = usePortalPermissions()
  return capsFor(kind, session, permissions)
}
