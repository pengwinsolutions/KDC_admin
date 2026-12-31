'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createContext, useContext } from 'react'
import { PageHeader } from '@/components/data/primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { cn } from '@/lib/utils'
import { getStore, type StoreInfo } from '@/services/portal/store'
import { managesPharmacies } from '@/store/session.store'
import { NeedsServer } from '../inventory/shared'
import { ADMIN_STORE_SCOPE, StoreScopeProvider, useStoreCaps } from '../pharmacy-portal/store-scope'
// Wave 3: the store's delivery flow (dispatch / reattempt / deliver dialogs, as the portal shell hosts them).
import { DeliveryDialogHost } from '../pharmacy-portal/delivery-actions'
import { StoreSetupScreen } from './StoreForm'

const HouseStoreContext = createContext<{ store: StoreInfo; reload: () => void } | null>(null)

/** The KDC+ Store's own record (set up), for the store's pages. */
export function useHouseStore() {
  const v = useContext(HouseStoreContext)
  if (!v) throw new Error('useHouseStore outside the KDC+ Store layout')
  return v
}

const SECTIONS: { path: string; label: string; exact?: boolean }[] = [
  { path: '', label: 'Overview', exact: true },
  { path: '/orders', label: 'Orders' },
  { path: '/pos', label: 'Counter billing' },
  { path: '/deliveries', label: 'Deliveries' },
  { path: '/inventory', label: 'Inventory' },
  { path: '/receipts', label: 'Receive stock' },
  { path: '/purchase-orders', label: 'Purchase orders' },
  { path: '/suppliers', label: 'Suppliers' },
  { path: '/reorder', label: 'Reorder' },
  // Wave 4: the Partner portal's screens, in the store's scope (/admin/store/supplier-returns, /stock-counts, /recalls).
  { path: '/supplier-returns', label: 'Supplier returns' },
  { path: '/stock-counts', label: 'Stock counts' },
  { path: '/recalls', label: 'Recalls' },
  { path: '/movements', label: 'Movements' },
  { path: '/reports/expiry', label: 'Expiry report' },
  { path: '/settings', label: 'Settings' },
]

function StoreNav() {
  const pathname = usePathname()
  const root = ADMIN_STORE_SCOPE.root
  return (
    <nav aria-label="KDC+ Store" className="scrollbar-thin -mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0">
      <ul className="flex w-fit min-w-max gap-1 rounded-[14px] bg-white p-1 shadow-tile">
        {SECTIONS.map((s) => {
          const href = root + s.path
          const active = s.exact ? pathname === href : pathname === href || pathname.startsWith(href + '/')
          return (
            <li key={s.path}>
              <Link href={href} aria-current={active ? 'page' : undefined} className={cn('inline-flex h-9 items-center rounded-[10px] px-3.5 text-body-sm font-medium whitespace-nowrap transition-all', active ? 'bg-linear-to-r from-brand-600 to-violet-600 font-semibold text-white shadow-cta' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800')}>
                {s.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function Gate({ children }: { children: React.ReactNode }) {
  const caps = useStoreCaps()
  const res = useResource(getStore)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (res.loading && !res.data) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  const store = res.data
  if (!store) {
    if (caps.operate && managesPharmacies()) return <StoreSetupScreen onDone={res.reload} />
    return (
      <>
        <PageHeader title="KDC+ Store" description="KDC+’s own pharmacy." />
        <p className="rounded-card bg-white p-5 text-body-sm text-ink-600 shadow-tile" role="status">The KDC+ Store isn’t set up yet. A Pharmacy Admin can set it up with its seller details.</p>
      </>
    )
  }
  return (
    <HouseStoreContext.Provider value={{ store, reload: res.reload }}>
      <StoreNav />
      {children}
      <DeliveryDialogHost />
    </HouseStoreContext.Provider>
  )
}

/**
 * Admin → Pharmacy → KDC+ Store: the pharmacy-portal screens, bound to `/admin/store`
 * (see store-scope), plus suppliers, purchase orders and reorder. Until the store is
 * set up, every page shows the setup form.
 */
export function KdcStoreLayout({ children }: { children: React.ReactNode }) {
  if (!LIVE) {
    return (
      <>
        <PageHeader title="KDC+ Store" description="KDC+’s own pharmacy: stock, suppliers and purchase orders." />
        <div className="rounded-card bg-white shadow-tile">
          <NeedsServer what="The KDC+ Store" />
        </div>
      </>
    )
  }
  return (
    <StoreScopeProvider kind="admin">
      <Gate>{children}</Gate>
    </StoreScopeProvider>
  )
}
