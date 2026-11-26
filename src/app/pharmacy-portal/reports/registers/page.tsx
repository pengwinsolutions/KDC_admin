import type { Metadata } from 'next'
import { RegistersScreen } from '@/features/pharmacy-portal/RegistersScreen'

export const metadata: Metadata = { title: 'Drug registers' }

const DAY = /^\d{4}-\d{2}-\d{2}$/
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams
  const from = one(q.from)
  const to = one(q.to)
  return <RegistersScreen initialSchedule={one(q.schedule) === 'X' ? 'X' : 'H1'} initialFrom={from && DAY.test(from) ? from : undefined} initialTo={to && DAY.test(to) ? to : undefined} />
}
