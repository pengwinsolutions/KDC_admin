'use client'
import { useRouteParams } from '@/lib/static-route'
import { SupplierReturnScreen } from '@/features/pharmacy-portal/purchasing/SupplierReturnScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy-portal/supplier-returns/[code]')
  return <SupplierReturnScreen code={code} />
}
