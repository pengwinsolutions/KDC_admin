'use client'
import { useRouteParams } from '@/lib/static-route'
import { SupplierReturnEditorScreen } from '@/features/pharmacy-portal/purchasing/SupplierReturnEditor'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/supplier-returns/[code]/edit')
  return <SupplierReturnEditorScreen code={code} />
}
