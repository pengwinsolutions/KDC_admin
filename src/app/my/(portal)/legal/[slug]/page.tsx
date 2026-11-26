import type { Metadata } from 'next'
import { LegalScreen } from '@/features/patient-portal/account/LegalScreen'

export const metadata: Metadata = { title: 'Legal' }

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <LegalScreen slug={slug} />
}
