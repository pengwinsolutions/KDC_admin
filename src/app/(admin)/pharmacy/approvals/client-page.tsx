'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyApprovalsScreen, type ApprovalsTab } from '@/features/pharmacy/ApprovalsScreen'

const TABS: ApprovalsTab[] = ['pharmacies', 'medicines', 'changes', 'documents', 'expiring']

/** `?tab=medicines|changes|documents|expiring` opens that queue (the notification deep links land here). */
export function ClientPage() {
  const sp = useSearchRecord()
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) as ApprovalsTab | undefined
  return <PharmacyApprovalsScreen initialTab={tab && TABS.includes(tab) ? tab : 'pharmacies'} />
}
