import type { Metadata } from 'next'
import { ActivityScreen } from '@/features/pharmacy-portal/ActivityScreen'

export const metadata: Metadata = { title: 'Activity log' }

const DAY = /^\d{4}-\d{2}-\d{2}$/
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams
  const from = one(q.from)
  const to = one(q.to)
  const actor = one(q.actor)
  const page = Number(one(q.page))
  return (
    <ActivityScreen
      initial={{
        actor: actor && /^\d+$/.test(actor) ? actor : undefined,
        action: one(q.action)?.slice(0, 100) || undefined,
        from: from && DAY.test(from) ? from : undefined,
        to: to && DAY.test(to) ? to : undefined,
        page: Number.isInteger(page) && page > 1 ? page : undefined,
      }}
    />
  )
}
