import type { Metadata } from 'next'
import { PharmacyReturnDetailScreen } from '@/features/pharmacy-portal/returns/ReturnDetailScreen'

export const metadata: Metadata = { title: 'Return' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PharmacyReturnDetailScreen code={decodeURIComponent(code)} />
}
