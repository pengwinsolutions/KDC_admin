import type { Metadata } from 'next'
import { SupplierReturnEditorScreen } from '@/features/pharmacy-portal/purchasing/SupplierReturnEditor'

export const metadata: Metadata = { title: 'Edit supplier return' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <SupplierReturnEditorScreen code={code} />
}
