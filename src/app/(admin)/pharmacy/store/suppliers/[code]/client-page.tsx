'use client'
import { useRouteParams } from '@/lib/static-route'
import { SupplierScreen } from '@/features/kdc-store/SupplierScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/store/suppliers/[code]')
  return <SupplierScreen code={code} />
}
