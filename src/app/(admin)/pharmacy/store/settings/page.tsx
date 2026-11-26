import type { Metadata } from 'next'
import { StoreSettingsPage } from '@/features/kdc-store/StoreSettingsPage'

export const metadata: Metadata = { title: 'KDC+ Store settings' }

export default function Page() {
  return <StoreSettingsPage />
}
