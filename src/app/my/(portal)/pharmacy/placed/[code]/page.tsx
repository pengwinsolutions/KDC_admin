import type { Metadata } from 'next'
import { OrderPlacedScreen } from '@/features/patient-portal/pharmacy/OrderPlacedScreen'

export const metadata: Metadata = { title: 'Order placed' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <OrderPlacedScreen code={decodeURIComponent(code)} />
}
