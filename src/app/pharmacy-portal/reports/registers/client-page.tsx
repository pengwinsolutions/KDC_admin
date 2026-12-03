'use client'
import { useSearchRecord } from '@/lib/static-route'
import { RegistersScreen } from '@/features/pharmacy-portal/RegistersScreen'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export function ClientPage() {
  const q = useSearchRecord()
  const from = one(q.from)
  const to = one(q.to)
  return <RegistersScreen initialSchedule={one(q.schedule) === 'X' ? 'X' : 'H1'} initialFrom={from && DAY.test(from) ? from : undefined} initialTo={to && DAY.test(to) ? to : undefined} />
}
