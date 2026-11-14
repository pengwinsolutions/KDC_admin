// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/reference.service'
import * as mock from './mock/reference.service'

/** Vocabularies for filters and forms. The demo's are fixed lists; live ones are loaded after sign-in (AdminShell). */
interface Reference {
  ADMIN_MODULES: readonly string[]
  CITIES: (typeof mock.CITIES)[number][] | typeof mock.CITIES
  MEDICINE_CATEGORIES: readonly string[]
  REVIEWERS: readonly string[]
  SPECIALTIES: readonly { name: string; qual: string; fee: number }[]
  SUPPORT_AGENTS: readonly string[]
  TEST_CATEGORIES: readonly string[]
}

const impl: Reference = LIVE ? live : mock
export const { ADMIN_MODULES, CITIES, MEDICINE_CATEGORIES, REVIEWERS, SPECIALTIES, SUPPORT_AGENTS, TEST_CATEGORIES } = impl
