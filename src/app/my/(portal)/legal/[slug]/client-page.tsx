'use client'
import { useRouteParams } from '@/lib/static-route'
import { LegalScreen } from '@/features/patient-portal/account/LegalScreen'

export function ClientPage() {
  const { slug } = useRouteParams('/my/legal/[slug]')
  return <LegalScreen slug={slug} />
}
