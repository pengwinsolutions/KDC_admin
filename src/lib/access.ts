import type { Permission, PermissionModuleDef, Role } from '@/types'

/**
 * Per-person access helpers shared by the access matrix, the services and the
 * invite page. Slugs are the backend's `<module>.<action>` permission slugs.
 */

export const ACCESS_ACTIONS: Permission[] = ['view', 'edit', 'approve']

/** How the access matrix groups modules (catalogue order is kept inside a group). Unknown modules land in "Other". */
const GROUP_OF: Record<string, string> = {
  dashboard: 'Overview',
  reports: 'Overview',
  patients: 'Care',
  doctors: 'Care',
  verification: 'Care',
  appointments: 'Care',
  consultations: 'Care',
  pharmacy: 'Commerce',
  pharmacy_team: 'Commerce',
  labs: 'Commerce',
  agents: 'Commerce',
  hospital: 'Care',
  hospital_business: 'Care',
  hospital_audit: 'Care',
  hospital_team: 'Care',
  membership: 'Commerce',
  payments: 'Finance',
  commissions: 'Finance',
  payouts: 'Finance',
  notifications: 'Engagement',
  content: 'Engagement',
  support: 'Engagement',
  admin_users: 'Administration',
  settings: 'Administration',
  audit_logs: 'Administration',
}
export const ACCESS_GROUPS = ['Overview', 'Care', 'Commerce', 'Finance', 'Engagement', 'Administration', 'Other']
export const groupOf = (moduleKey: string) => GROUP_OF[moduleKey] ?? 'Other'

/** Permissions that let the holder manage admins, roles or settings approvals: flagged in the matrix. */
export const PRIVILEGED = new Set(['admin_users.view', 'admin_users.edit', 'admin_users.approve', 'settings.approve'])

/** An account that works for one hospital, so it needs the hospital's name (the server's rule: permissions.catalog.ts). */
export const isHospitalLogin = (slugs: Iterable<string>) => {
  const held = new Set(slugs)
  return ['hospital.edit', 'hospital_business.edit', 'hospital_audit.view', 'hospital_team.edit'].some((p) => held.has(p)) && !held.has('doctors.view')
}

export const ROLE_GROUPS = ['KDC+ team', 'Pharmacy', 'Hospital']
/** Who a role is for: the KDC+ team, the pharmacy, or a hospital's own logins. */
export function roleGroup(r: Role) {
  const slugs = r.slugs ?? []
  if (r.hospital || isHospitalLogin(slugs)) return 'Hospital'
  return slugs.length && slugs.every((s) => s.startsWith('pharmacy')) ? 'Pharmacy' : 'KDC+ team'
}
/** Roles for a dropdown, under those headings. */
export const roleOptions = (roles: Role[]) => ROLE_GROUPS.flatMap((group) => roles.filter((r) => roleGroup(r) === group).map((r) => ({ value: r.id, label: roleLabel(r), group })))

/** A role's name; with the hospital's, for one a hospital made for its own team. */
export const roleLabel = (r: Pick<Role, 'name' | 'hospital'>) => (r.hospital ? `${r.name} (${r.hospital})` : r.name)

/** Panel module name ("Admin users") ↔ permission module slug ("admin_users"). */
export const moduleSlug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '_')

/** What people read for a role-matrix module name; the name (and so its slug) stays as it is. */
const MODULE_LABEL: Record<string, string> = { Membership: 'KDC+ Plus subscriptions' }
export const moduleLabel = (name: string) => MODULE_LABEL[name] ?? name

/** Every slug a module offers: its grid cells, then its extras. */
export const slugsOf = (m: PermissionModuleDef) => [...ACCESS_ACTIONS.flatMap((a) => (m.grid[a] ? [m.grid[a]!] : [])), ...m.extras.map((e) => e.slug)]

/**
 * Applies the matrix rules after a change: anything beyond View in a module
 * implies View. For the modules whose View was just unticked (`clearedViewOf`),
 * it clears the rest of the module instead.
 */
export function withImplied(next: Set<string>, catalog: PermissionModuleDef[], clearedViewOf: string[] = []): Set<string> {
  const out = new Set(next)
  for (const m of catalog) {
    const view = m.grid.view
    if (!view) continue
    const others = slugsOf(m).filter((s) => s !== view)
    if (clearedViewOf.includes(m.key) && !out.has(view)) others.forEach((s) => out.delete(s))
    else if (others.some((s) => out.has(s))) out.add(view)
  }
  return out
}

/** What saving `next` over `current` adds and removes, sorted. */
export function accessDiff(current: Iterable<string>, next: Iterable<string>) {
  const a = new Set(current)
  const b = new Set(next)
  return { added: [...b].filter((s) => !a.has(s)).sort(), removed: [...a].filter((s) => !b.has(s)).sort() }
}

/** "Patients · Edit" for a slug, from the catalogue (falls back to the slug). */
export function permissionLabel(slug: string, catalog: PermissionModuleDef[]): string {
  const [key, action] = slug.split('.')
  const m = catalog.find((x) => x.key === key)
  if (!m) return slug
  const extra = m.extras.find((e) => e.slug === slug)
  return `${m.label} · ${extra ? extra.label : action.charAt(0).toUpperCase() + action.slice(1)}`
}
