import type { Metadata } from 'next'
import { NewPartnerScreen } from '@/features/pharmacy/PartnerFormScreen'

export const metadata: Metadata = { title: 'Add pharmacy partner' }

export default function Page() {
  return <NewPartnerScreen />
}
