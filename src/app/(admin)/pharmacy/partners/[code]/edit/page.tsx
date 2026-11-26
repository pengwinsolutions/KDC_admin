import type { Metadata } from 'next'
import { EditPartnerScreen } from '@/features/pharmacy/PartnerFormScreen'

export const metadata: Metadata = { title: 'Edit pharmacy partner' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <EditPartnerScreen code={decodeURIComponent(code)} />
}
