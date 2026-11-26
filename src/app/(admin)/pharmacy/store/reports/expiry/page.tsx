import type { Metadata } from 'next'
import { PharmacyExpiryReportScreen } from '@/features/pharmacy-portal/ExpiryReportScreen'
import type { ExpiryTier } from '@/services/portal/inventory'

export const metadata: Metadata = { title: 'KDC+ Store expiry report' }

const TIERS: ExpiryTier[] = ['expired', '30', '90', 'later']

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).tier
  const tier = (Array.isArray(raw) ? raw[0] : raw) as ExpiryTier | undefined
  return <PharmacyExpiryReportScreen initialTier={tier && TIERS.includes(tier) ? tier : undefined} />
}
