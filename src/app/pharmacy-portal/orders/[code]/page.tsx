import type { Metadata } from 'next'
import { PharmacyOrderDetailScreen } from '@/features/pharmacy-portal/OrderDetailScreen'

export const metadata: Metadata = { title: 'Order' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PharmacyOrderDetailScreen code={code} />
}
