import type { Metadata } from 'next'
import { PurchaseOrderScreen } from '@/features/kdc-store/PurchaseOrderScreen'

export const metadata: Metadata = { title: 'Purchase order' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PurchaseOrderScreen code={code} />
}
