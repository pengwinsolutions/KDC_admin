import { ADMIN_MODULES as MODULES, CITIES as CITY_LIST } from '@/mock-data'
import { api } from '@/lib/api/http'
import { can } from '@/store/session.store'

/**
 * Live vocabularies. Screens read these synchronously, so the arrays are filled
 * in place by `loadReference()` before any admin screen renders (AdminShell).
 *
 * - Cities (with their state councils) and the panel's module names are fixed
 *   lists of public facts, the same as in the demo.
 * - Specialties and categories come from the server's catalogue.
 * - Reviewers and support staff are the active admins who can do that work.
 */
export const ADMIN_MODULES: string[] = [...MODULES]
export const CITIES = CITY_LIST
/** slug: the server's filter key, which survives a rename. */
export const SPECIALTIES: { name: string; qual: string; fee: number; slug?: string }[] = []
export const MEDICINE_CATEGORIES: string[] = []
export const TEST_CATEGORIES: string[] = []
export const REVIEWERS: string[] = []
export const SUPPORT_AGENTS: string[] = []

/** Staff names → admin ids, for assigning tickets and applications by the name the panel shows. */
export const staffIds = { reviewers: new Map<string, number>(), support: new Map<string, number>() }

const fill = <T>(target: T[], values: T[]) => target.splice(0, target.length, ...values)

let loaded: Promise<void> | null = null

/** Loads every vocabulary once per sign-in. Lists the admin may not read stay empty. */
export function loadReference(): Promise<void> {
  loaded ??= (async () => {
    const quiet = <T>(p: Promise<T>, fallback: T) => p.catch(() => fallback)
    const [specialties, medicineCategories, testCategories, reviewers, support] = await Promise.all([
      quiet(api.get<{ name: string; slug: string }[]>('/public/specialties'), []),
      quiet(api.get<{ name: string }[]>('/public/medicine-categories'), []),
      quiet(api.get<{ name: string }[]>('/public/test-categories'), []),
      // Only asked for when the admin works in that module; otherwise the list stays empty.
      can('verification.view') ? quiet(api.get<{ id: number; name: string }[]>('/admin/staff', { can: 'verification.edit' }), []) : [],
      can('support.view') ? quiet(api.get<{ id: number; name: string }[]>('/admin/staff', { can: 'support.view' }), []) : [],
    ])
    fill(SPECIALTIES, specialties.map((s) => ({ name: s.name, qual: '', fee: 0, slug: s.slug })))
    fill(MEDICINE_CATEGORIES, medicineCategories.map((c) => c.name))
    fill(TEST_CATEGORIES, testCategories.map((c) => c.name))
    fill(REVIEWERS, reviewers.map((r) => r.name))
    fill(SUPPORT_AGENTS, support.map((r) => r.name))
    staffIds.reviewers = new Map(reviewers.map((r) => [r.name, r.id]))
    staffIds.support = new Map(support.map((r) => [r.name, r.id]))
  })().catch((e) => {
    loaded = null
    throw e
  })
  return loaded
}

/** After sign-out: the next admin gets their own lists. */
export function forgetReference() {
  loaded = null
}
