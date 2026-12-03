'use client'
import { useSearchRecord } from '@/lib/static-route'
import { VerificationQueueScreen } from '@/features/verification/VerificationQueueScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?q=` starts the queue searched (a notification links here with the doctor's code). */
export function ClientPage() {
  const q = one(useSearchRecord().q)?.slice(0, 100) || undefined
  return <VerificationQueueScreen key={q} initialSearch={q} />
}
