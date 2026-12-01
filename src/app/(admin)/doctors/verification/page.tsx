import type { Metadata } from 'next'
import { VerificationQueueScreen } from '@/features/verification/VerificationQueueScreen'

export const metadata: Metadata = { title: 'Verification queue' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?q=` starts the queue searched (a notification links here with the doctor's code). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = one((await searchParams).q)?.slice(0, 100) || undefined
  return <VerificationQueueScreen key={q} initialSearch={q} />
}
