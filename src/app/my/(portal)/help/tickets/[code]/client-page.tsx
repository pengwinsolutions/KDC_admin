'use client'
import { useRouteParams } from '@/lib/static-route'
import { TicketScreen } from '@/features/patient-portal/account/TicketScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/help/tickets/[code]')
  return <TicketScreen code={decodeURIComponent(code)} />
}
