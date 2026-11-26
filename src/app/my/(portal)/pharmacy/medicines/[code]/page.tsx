import type { Metadata } from 'next'
import { MedicineDetailScreen } from '@/features/patient-portal/pharmacy/MedicineDetailScreen'

export const metadata: Metadata = { title: 'Medicine' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <MedicineDetailScreen code={decodeURIComponent(code)} />
}
