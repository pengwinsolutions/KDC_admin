import type { Metadata } from 'next'
import { CatalogueImportScreen } from '@/features/pharmacy/catalogue-import/CatalogueImportScreen'

export const metadata: Metadata = { title: 'Import medicines' }

export default function Page() {
  return <CatalogueImportScreen />
}
