import type { Metadata } from 'next'
import { SupplierReturnScreen } from '@/features/pharmacy-portal/purchasing/SupplierReturnScreen'

export const metadata: Metadata = { title: 'Supplier return' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <SupplierReturnScreen code={code} />
}
