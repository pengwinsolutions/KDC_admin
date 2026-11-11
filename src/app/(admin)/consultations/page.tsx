import type { Metadata } from 'next'
import { ConsultationsScreen } from '@/features/consultations/ConsultationsScreen'

export const metadata: Metadata = { title: 'Consultation monitoring' }

export default function Page() {
  return <ConsultationsScreen />
}
