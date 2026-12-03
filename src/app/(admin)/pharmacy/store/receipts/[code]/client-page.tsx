'use client'
import { useRouteParams } from '@/lib/static-route'
import { PharmacyReceiptScreen } from '@/features/pharmacy-portal/ReceiptScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/store/receipts/[code]')
  return <PharmacyReceiptScreen code={code} />
}
