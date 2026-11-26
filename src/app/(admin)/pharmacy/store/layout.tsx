import { KdcStoreLayout } from '@/features/kdc-store/StoreLayout'

/** Admin → Pharmacy → KDC+ Store: every page runs in the store's scope (API /admin/store) and waits for its setup. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <KdcStoreLayout>{children}</KdcStoreLayout>
}
