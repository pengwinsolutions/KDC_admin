import type { Permission, PermissionModuleDef } from '@/types'

/**
 * The Partner portal's access matrix: what a partner pharmacy's staff member may
 * do, as module × View / Edit / Approve plus a few named extras. Edit, Approve and
 * the extras imply View. Owners hold everything; everyone else a role preset's
 * defaults or, once customised, exactly what was ticked.
 *
 * Mirrors the backend catalog (`KDC_backend/src/modules/pharmacy/pharmacy-permissions.catalog.ts`);
 * the server enforces it, the panel only hides what would be refused. Some modules'
 * features arrive in later waves; they're listed so the matrix is complete.
 */

interface ModuleDef {
  key: string
  label: string
  group: string
  hint: string
  grid: Partial<Record<Permission, string>>
  extras?: { action: string; label: string; hint: string }[]
}

export const PORTAL_GROUPS = ['Store', 'Stock', 'Money & reports', 'Administration']

export const PORTAL_MODULES: ModuleDef[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'Store', hint: 'The store’s day at a glance.', grid: { view: 'See the store dashboard and its numbers.' } },
  { key: 'orders', label: 'Orders', group: 'Store', hint: 'Medicine orders assigned to the store.', grid: { view: 'See orders and their history.', edit: 'Accept, confirm and pack orders.', approve: 'Decline or hand back orders, cancel them, approve substitutions.' } },
  { key: 'prescriptions', label: 'Prescriptions', group: 'Store', hint: 'Uploaded prescriptions on orders.', grid: { view: 'Open prescription files.', edit: 'Edit prescriber details.', approve: 'Verify or reject prescriptions.' } },
  {
    key: 'delivery',
    label: 'Delivery',
    group: 'Store',
    hint: 'Getting packed orders to patients.',
    grid: { view: 'See the delivery board.', edit: 'Assign riders, send out, deliver, record failed deliveries.', approve: 'Return orders to the store, approve cash hand-ins.' },
    extras: [{ action: 'own_only', label: 'Own deliveries only', hint: 'Limits the delivery board to orders assigned to them.' }],
  },
  { key: 'returns', label: 'Returns', group: 'Store', hint: 'Returned medicines and refunds.', grid: { view: 'See returns.', edit: 'Record returns.', approve: 'Approve returns and refunds.' } },
  { key: 'billing', label: 'Billing', group: 'Store', hint: 'Tax invoices, packing slips and counter billing.', grid: { view: 'See invoices, slips and counter bills.', edit: 'Bill at the counter (POS) and export the invoice register (for GST filing).' } },
  {
    key: 'inventory',
    label: 'Inventory',
    group: 'Stock',
    hint: 'Stock, batches and expiry.',
    grid: { view: 'See stock, batches and alerts.', edit: 'Set rack locations and batch notes.', approve: 'Adjust and write off stock, quarantine batches, set reorder levels, approve counts.' },
    extras: [{ action: 'costs', label: 'Purchase costs', hint: 'See purchase rates, receipt totals and stock value at cost.' }],
  },
  { key: 'purchasing', label: 'Purchasing', group: 'Stock', hint: 'Goods receipts and purchase orders.', grid: { view: 'See receipts and purchase orders.', edit: 'Receive stock, draft purchase orders.', approve: 'Place, cancel and close purchase orders.' } },
  { key: 'catalogue', label: 'Catalogue', group: 'Stock', hint: 'Which medicines the store offers.', grid: { edit: 'Change medicine availability and pictures.' } },
  {
    key: 'reports',
    label: 'Reports',
    group: 'Money & reports',
    hint: 'Expiry, movements and sales reports.',
    grid: { view: 'Open reports.' },
    extras: [{ action: 'export', label: 'Export', hint: 'Download reports as CSV or PDF.' }],
  },
  { key: 'finance', label: 'Finance', group: 'Money & reports', hint: 'Earnings, commission and payouts.', grid: { view: 'See earnings and payouts.' } },
  { key: 'settings', label: 'Store settings', group: 'Administration', hint: 'Hours, delivery area and store details.', grid: { view: 'See store settings.', edit: 'Change store settings.', approve: 'Ask KDC+ to change legal details (licence, GSTIN, pharmacist, address, legal name).' } },
  { key: 'compliance', label: 'Compliance', group: 'Administration', hint: 'Licences and compliance documents.', grid: { view: 'See licences and documents.', edit: 'Upload compliance documents.' } },
  { key: 'staff', label: 'Staff', group: 'Administration', hint: 'The store’s team and their access.', grid: { view: 'See the team.', edit: 'Invite and manage staff (only within their own access).' } },
  { key: 'audit', label: 'Activity log', group: 'Administration', hint: 'Who did what in the portal.', grid: { view: 'See the activity log.' } },
]

/** A `<module>.<action>` slug of this catalog. */
export type PharmacyPermission = string

const ACTIONS: Permission[] = ['view', 'edit', 'approve']

/** The catalog in the access matrix's shape. */
export const PORTAL_CATALOG: PermissionModuleDef[] = PORTAL_MODULES.map((m) => ({
  key: m.key,
  label: m.label,
  group: m.group,
  hint: m.hint,
  grid: Object.fromEntries(ACTIONS.filter((a) => m.grid[a]).map((a) => [a, `${m.key}.${a}`])),
  hints: Object.fromEntries(ACTIONS.filter((a) => m.grid[a]).map((a) => [`${m.key}.${a}`, m.grid[a]!])),
  extras: (m.extras ?? []).map((e) => ({ slug: `${m.key}.${e.action}`, label: e.label, hint: e.hint })),
}))

export const ALL_PERMISSIONS: PharmacyPermission[] = PORTAL_CATALOG.flatMap((m) => [...ACTIONS.flatMap((a) => (m.grid[a] ? [m.grid[a]!] : [])), ...m.extras.map((e) => e.slug)])
const KNOWN = new Set(ALL_PERMISSIONS)

/** Known slugs plus their module's View (for Edit, Approve and extras), in catalog order. */
export function normalise(list: Iterable<string>): PharmacyPermission[] {
  const set = new Set<string>()
  for (const s of list) {
    if (!KNOWN.has(s)) continue
    set.add(s)
    const view = `${s.split('.')[0]}.view`
    if (KNOWN.has(view)) set.add(view)
  }
  return ALL_PERMISSIONS.filter((s) => set.has(s))
}

/** "Orders · Approve" / "Inventory · Purchase costs". */
export function permissionLabel(slug: string): string {
  const [key, action] = slug.split('.')
  const m = PORTAL_CATALOG.find((x) => x.key === key)
  if (!m) return slug
  const extra = m.extras.find((e) => e.slug === slug)
  return `${m.label} · ${extra ? extra.label : action.charAt(0).toUpperCase() + action.slice(1)}`
}

/** What one slug allows, in a sentence (tooltips, diff lists). */
export const permissionHint = (slug: string) => PORTAL_CATALOG.flatMap((m) => [...Object.entries(m.hints ?? {}), ...m.extras.map((e) => [e.slug, e.hint ?? ''] as const)]).find(([s]) => s === slug)?.[1] ?? ''

// ------------------------------------------------------------------ role presets

const ALL_BUT = (...without: string[]) => ALL_PERMISSIONS.filter((s) => !without.includes(s))

export interface RolePresetDef {
  key: string
  label: string
  description: string
  permissions: PharmacyPermission[]
}

/** Code-defined starting points (as the backend's ROLE_PRESETS). */
export const ROLE_PRESETS: RolePresetDef[] = [
  { key: 'store_manager', label: 'Store manager', description: 'Runs the store day to day: everything except managing staff.', permissions: ALL_BUT('staff.edit', 'delivery.own_only') },
  { key: 'pharmacist', label: 'Pharmacist', description: 'Orders and prescriptions end to end, stock and rack locations, invoices and reports.', permissions: normalise(['orders.edit', 'orders.approve', 'prescriptions.edit', 'prescriptions.approve', 'inventory.edit', 'billing.view', 'reports.view']) },
  { key: 'billing', label: 'Billing / accounts', description: 'Invoices, return approvals, earnings, reports with export, purchase records and costs.', permissions: normalise(['billing.edit', 'returns.approve', 'finance.view', 'reports.export', 'purchasing.view', 'inventory.costs']) },
  { key: 'inventory', label: 'Inventory / purchase', description: 'Stock, costs and adjustments, receiving and purchase orders, medicine availability.', permissions: normalise(['inventory.edit', 'inventory.approve', 'inventory.costs', 'purchasing.edit', 'purchasing.approve', 'catalogue.edit', 'reports.view']) },
  { key: 'packer', label: 'Packer', description: 'Accepts and packs orders; sees stock and invoices.', permissions: normalise(['orders.edit', 'inventory.view', 'billing.view']) },
  { key: 'delivery', label: 'Delivery', description: 'Their own deliveries: dispatch, deliver and record failed deliveries.', permissions: normalise(['delivery.edit', 'delivery.own_only', 'orders.view']) },
  {
    key: 'staff',
    label: 'Staff (standard)',
    description: 'What staff could always do: orders end to end, stock and receiving, and reports.',
    permissions: normalise(['orders.edit', 'orders.approve', 'prescriptions.approve', 'billing.view', 'delivery.edit', 'delivery.approve', 'inventory.edit', 'purchasing.edit', 'reports.view', 'dashboard.view']),
  },
]

export const DEFAULT_PRESET = 'staff'
export const presetOf = (key: string | null | undefined) => ROLE_PRESETS.find((p) => p.key === key) ?? ROLE_PRESETS.find((p) => p.key === DEFAULT_PRESET)!
export const presetLabel = (key: string | null | undefined) => (key ? (ROLE_PRESETS.find((p) => p.key === key)?.label ?? key) : null)

/** The standard staff permissions: what employees could always do. */
export const EMPLOYEE_DEFAULTS: PharmacyPermission[] = presetOf(DEFAULT_PRESET).permissions

// ------------------------------------------------------------------ staff profile

export const DESIGNATIONS = [
  { value: 'owner', label: 'Owner' },
  { value: 'store_manager', label: 'Store manager' },
  { value: 'pharmacist', label: 'Pharmacist' },
  { value: 'assistant', label: 'Pharmacy assistant' },
  { value: 'billing', label: 'Billing / accounts' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'other', label: 'Other' },
] as const
export type Designation = (typeof DESIGNATIONS)[number]['value']
export const designationLabel = (v: string | null | undefined) => DESIGNATIONS.find((d) => d.value === v)?.label ?? null

export const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((s) => b.includes(s))
