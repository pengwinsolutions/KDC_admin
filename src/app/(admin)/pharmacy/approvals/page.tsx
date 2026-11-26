import type { Metadata } from 'next'
import { PharmacyApprovalsScreen, type ApprovalsTab } from '@/features/pharmacy/ApprovalsScreen'

export const metadata: Metadata = { title: 'Pharmacy approvals' }

const TABS: ApprovalsTab[] = ['changes', 'documents', 'expiring']

/** `?tab=documents|expiring` opens that queue (the notification deep links land here). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) as ApprovalsTab | undefined
  return <PharmacyApprovalsScreen initialTab={tab && TABS.includes(tab) ? tab : 'changes'} />
}
