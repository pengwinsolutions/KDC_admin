'use client'
import { useRouteParams } from '@/lib/static-route'
import { EditPartnerScreen } from '@/features/pharmacy/PartnerFormScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/partners/[code]/edit')
  return <EditPartnerScreen code={decodeURIComponent(code)} />
}
