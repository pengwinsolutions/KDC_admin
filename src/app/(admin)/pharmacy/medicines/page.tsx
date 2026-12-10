import type { Metadata } from 'next'
import { MedicinesScreen } from '@/features/medicines/MedicinesScreen'

export const metadata: Metadata = { title: 'Medicines' }

export default function Page() {
  return <MedicinesScreen />
}
