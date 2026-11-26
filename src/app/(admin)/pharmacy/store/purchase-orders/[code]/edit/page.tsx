import type { Metadata } from 'next'
import { PurchaseOrderEditorScreen } from '@/features/kdc-store/PurchaseOrderEditor'

export const metadata: Metadata = { title: 'Edit purchase order' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PurchaseOrderEditorScreen code={code} />
}
