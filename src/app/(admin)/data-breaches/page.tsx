import type { Metadata } from 'next'
import { BreachesScreen } from '@/features/breaches/BreachesScreen'

export const metadata: Metadata = { title: 'Data breaches' }

export default function Page() {
  return <BreachesScreen />
}
