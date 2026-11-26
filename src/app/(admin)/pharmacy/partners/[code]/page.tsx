import type { Metadata } from 'next'
import { PartnerDetailScreen } from '@/features/pharmacy/PartnerDetailScreen'

export const metadata: Metadata = { title: 'Pharmacy partner' }

const TABS = ['details', 'settings', 'compliance', 'availability', 'inventory', 'movements', 'registers', 'finance', 'activity'] as const
type Tab = (typeof TABS)[number]

/** A partner pharmacy on a page of its own; `?tab=` opens a tab (settings, compliance, …). */
export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { code } = await params
  const sp = await searchParams
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) as Tab | undefined
  return <PartnerDetailScreen code={decodeURIComponent(code)} initialTab={tab && TABS.includes(tab) ? tab : 'details'} />
}
