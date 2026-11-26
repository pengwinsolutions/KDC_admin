import type { Metadata } from 'next'
import { ReturnRequestScreen } from '@/features/patient-portal/pharmacy/ReturnRequestScreen'

export const metadata: Metadata = { title: 'Return or report a problem' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <ReturnRequestScreen code={code} />
}
