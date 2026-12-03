'use client'
import { useRouteParams, useSearchRecord } from '@/lib/static-route'
import { PartnerDetailScreen } from '@/features/pharmacy/PartnerDetailScreen'

const TABS = ['details', 'settings', 'compliance', 'availability', 'inventory', 'movements', 'registers', 'finance', 'activity'] as const
type Tab = (typeof TABS)[number]

/** A partner pharmacy on a page of its own; `?tab=` opens a tab (settings, compliance, …). */
export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/partners/[code]')
  const sp = useSearchRecord()
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) as Tab | undefined
  return <PartnerDetailScreen code={decodeURIComponent(code)} initialTab={tab && TABS.includes(tab) ? tab : 'details'} />
}
