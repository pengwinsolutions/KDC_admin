'use client'
import { useSearchRecord } from '@/lib/static-route'
import { DeliveriesScreen } from '@/features/pharmacy-portal/DeliveriesScreen'
import type { BoardStatus } from '@/services/portal/delivery'

const TABS: BoardStatus[] = ['packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'returned']

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=` opens a tab; `?scope=mine` shows only the signed-in person's deliveries. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status) as BoardStatus | undefined
  return <DeliveriesScreen initialStatus={status && TABS.includes(status) ? status : undefined} initialScope={one(sp.scope) === 'mine' ? 'mine' : undefined} />
}
