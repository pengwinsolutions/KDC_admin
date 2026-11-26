import type { Metadata } from 'next'
import { ReturnDetailScreen } from '@/features/pharmacy-returns/ReturnDetailScreen'

export const metadata: Metadata = { title: 'Pharmacy return' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <ReturnDetailScreen code={decodeURIComponent(code)} />
}
