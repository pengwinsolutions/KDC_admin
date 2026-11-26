import type { Metadata } from 'next'
import { DeliveriesScreen } from '@/features/pharmacy-portal/DeliveriesScreen'
import type { BoardStatus } from '@/services/portal/delivery'

// Kept here: a client module's constants aren't usable in a server component.
const TABS: BoardStatus[] = ['packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'returned']

export const metadata: Metadata = { title: 'Deliveries' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=` opens a tab; `?scope=mine` shows only the signed-in person's deliveries. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = one(sp.status) as BoardStatus | undefined
  return <DeliveriesScreen initialStatus={status && TABS.includes(status) ? status : undefined} initialScope={one(sp.scope) === 'mine' ? 'mine' : undefined} />
}
