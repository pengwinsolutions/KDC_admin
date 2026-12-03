'use client'
import { useRouteParams } from '@/lib/static-route'
import { ReturnDetailScreen } from '@/features/pharmacy-returns/ReturnDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/returns/[code]')
  return <ReturnDetailScreen code={decodeURIComponent(code)} />
}
