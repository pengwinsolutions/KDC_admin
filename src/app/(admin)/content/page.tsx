import type { Metadata } from 'next'
import { ContentScreen } from '@/features/content/ContentScreen'

export const metadata: Metadata = { title: 'Content management' }

export default function Page() {
  return <ContentScreen />
}
