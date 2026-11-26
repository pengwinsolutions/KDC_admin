import { PORTAL_CATALOG } from './permissions'

/**
 * A short line for a staff list: "Everything" for owners, else the modules they
 * can open, strongest action first ("Orders (approve), Inventory (edit), …").
 * The editor itself is StaffAccessEditor.
 */
export function permissionSummary(role: 'owner' | 'employee', list: readonly string[]): string {
  if (role === 'owner') return 'Everything'
  if (!list.length) return 'No access'
  const parts = PORTAL_CATALOG.flatMap((m) => {
    const top = (['approve', 'edit', 'view'] as const).find((a) => m.grid[a] && list.includes(m.grid[a]!))
    return top ? [top === 'view' ? m.label : `${m.label} (${top})`] : []
  })
  return parts.length > 5 ? `${parts.slice(0, 5).join(', ')} +${parts.length - 5} more` : parts.join(', ')
}
