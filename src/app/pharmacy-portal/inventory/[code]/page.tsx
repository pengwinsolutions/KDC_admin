import type { Metadata } from 'next'
import { PharmacyInventoryItemScreen } from '@/features/pharmacy-portal/InventoryItemScreen'

export const metadata: Metadata = { title: 'Stock' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PharmacyInventoryItemScreen code={code} />
}
