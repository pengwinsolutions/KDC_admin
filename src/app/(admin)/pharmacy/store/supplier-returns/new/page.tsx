import type { Metadata } from 'next'
import { SupplierReturnEditorScreen } from '@/features/pharmacy-portal/purchasing/SupplierReturnEditor'

export const metadata: Metadata = { title: 'New supplier return' }

export default function Page() {
  return <SupplierReturnEditorScreen />
}
