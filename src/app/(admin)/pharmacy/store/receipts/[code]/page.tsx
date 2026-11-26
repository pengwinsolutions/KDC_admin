import type { Metadata } from 'next'
import { PharmacyReceiptScreen } from '@/features/pharmacy-portal/ReceiptScreen'

export const metadata: Metadata = { title: 'Receipt' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PharmacyReceiptScreen code={code} />
}
