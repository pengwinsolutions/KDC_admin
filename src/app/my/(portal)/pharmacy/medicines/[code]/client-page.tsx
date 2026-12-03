'use client'
import { useRouteParams } from '@/lib/static-route'
import { MedicineDetailScreen } from '@/features/patient-portal/pharmacy/MedicineDetailScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/pharmacy/medicines/[code]')
  return <MedicineDetailScreen code={decodeURIComponent(code)} />
}
