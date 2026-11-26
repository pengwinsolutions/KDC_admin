import type { Metadata } from 'next'
import { SupplierScreen } from '@/features/kdc-store/SupplierScreen'

export const metadata: Metadata = { title: 'Supplier' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <SupplierScreen code={code} />
}
