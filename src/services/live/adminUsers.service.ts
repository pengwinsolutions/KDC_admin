import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { AdminStatus, AdminUser, ListParams, Paged, Permission, Role } from '@/types'
import type { AdminUserInput } from '../mock/adminUsers.service'
import { ADMIN_MODULES } from './reference.service'

/**
 * Admin → Admin users and roles against /admin/admin-users and /admin/roles.
 * Ids are the server's numeric ids as strings. An admin can hold several roles;
 * the panel shows and sets one (the first).
 */

type UserStatus = 'pending' | 'active' | 'blocked' | 'deactivated'

interface AdminRow {
  id: number
  name: string | null
  mobile: string | null
  email: string | null
  status: UserStatus
  lastLoginAt: string | null
  roles: { id: number; name: string }[]
  twoFactorEnabled: boolean
}

interface RoleRow {
  id: number
  slug: string
  name: string
  description: string
  isSystem: boolean
  permissions: string[]
  userCount: number
}

const STATUS: Record<UserStatus, AdminStatus> = { pending: 'invited', active: 'active', blocked: 'disabled', deactivated: 'disabled' }
const STATUS_QUERY: Record<AdminStatus, UserStatus> = { invited: 'pending', active: 'active', disabled: 'blocked' }

/** Panel module name ("Admin users") ↔ permission module slug ("admin_users"). */
const moduleSlug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '_')
const ACTIONS: Permission[] = ['view', 'edit', 'approve']

function toAdmin(r: AdminRow): AdminUser {
  return {
    id: String(r.id),
    name: r.name ?? r.email ?? `Admin ${r.id}`,
    email: r.email ?? '',
    mobile: r.mobile ?? '',
    roleId: r.roles[0] ? String(r.roles[0].id) : '',
    status: STATUS[r.status],
    twoFactor: r.twoFactorEnabled,
    lastLoginAt: r.lastLoginAt ?? undefined,
  }
}

function toRole(r: RoleRow, modules: string[]): Role {
  const permissions: Record<string, Permission[]> = {}
  for (const name of modules) {
    const slug = moduleSlug(name)
    const granted = ACTIONS.filter((a) => r.permissions.includes(`${slug}.${a}`))
    if (granted.length) permissions[name] = granted
  }
  return { id: String(r.id), name: r.name, description: r.description, system: r.isSystem, permissions }
}

/** GET /admin/admin-users. Role and status columns can't be sorted on the server. */
export function listAdminUsers(params: ListParams): Promise<Paged<AdminUser>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<AdminRow>>(
        '/admin/admin-users',
        listQuery(p, {
          sort: { name: 'name', lastLoginAt: 'lastLoginAt', roleId: null, status: null, email: null },
          filters: { status: (v) => ({ status: STATUS_QUERY[v as AdminStatus] }), roleId: 'roleId' },
        }),
      ),
      toAdmin,
    ),
  )
}

/** POST /admin/admin-users. They set their password with "Forgot password, or new here?" on the sign-in page. */
export async function inviteAdminUser(input: AdminUserInput): Promise<AdminUser> {
  return toAdmin(
    await api.post<AdminRow>('/admin/admin-users', {
      name: input.name.trim(),
      email: input.email.trim(),
      ...(input.mobile?.trim() ? { mobile: input.mobile } : {}),
      roleIds: [Number(input.roleId)],
    }),
  )
}

/** PATCH /admin/admin-users/:id: name, mobile and role. The email can't be changed. */
export async function updateAdminUser(id: string, input: Partial<AdminUserInput>): Promise<AdminUser> {
  if (input.email !== undefined) {
    const current = await api.get<AdminRow>(`/admin/admin-users/${encodeURIComponent(id)}`)
    if ((current.email ?? '').toLowerCase() !== input.email.trim().toLowerCase()) throw new ApiError('An admin’s email can’t be changed. Invite the new address instead.', 422)
  }
  return toAdmin(
    await api.patch<AdminRow>(`/admin/admin-users/${encodeURIComponent(id)}`, {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.mobile?.trim() ? { mobile: input.mobile } : {}),
      ...(input.roleId ? { roleIds: [Number(input.roleId)] } : {}),
    }),
  )
}

/** Disable = POST /admin/users/:id/block (signs them out); active = /activate (an admin who never set a password goes back to invited). */
export async function setAdminStatus(id: string, status: AdminStatus): Promise<AdminUser> {
  if (status === 'disabled') await api.post(`/admin/users/${encodeURIComponent(id)}/block`, { reason: 'Disabled from the admin panel' })
  else if (status === 'active') await api.post(`/admin/users/${encodeURIComponent(id)}/activate`)
  else throw new ApiError('An admin becomes invited only when first added.', 422)
  return toAdmin(await api.get<AdminRow>(`/admin/admin-users/${encodeURIComponent(id)}`))
}

/** Admin accounts aren't deleted: the audit log keeps who did what. */
export function deleteAdminUser(): Promise<boolean> {
  return Promise.reject(new ApiError('Admins can’t be removed, so the audit log stays complete. Disable the account instead.', 501))
}

const modules = async (): Promise<string[]> => ADMIN_MODULES

/** GET /admin/roles. */
export async function listRoles(): Promise<Role[]> {
  const [rows, names] = await Promise.all([api.get<RoleRow[]>('/admin/roles'), modules()])
  return rows.map((r) => toRole(r, names))
}

/** Users per role, from GET /admin/roles. */
export async function getRoleCounts(): Promise<Record<string, number>> {
  const rows = await api.get<RoleRow[]>('/admin/roles')
  return Object.fromEntries(rows.map((r) => [String(r.id), r.userCount]))
}

/** POST /admin/roles: a new role starts with no permissions. */
export async function createRole(name: string, description: string): Promise<Role> {
  const [r, names] = await Promise.all([api.post<RoleRow>('/admin/roles', { name: name.trim(), description: description.trim(), permissions: [] }), modules()])
  return toRole(r, names)
}

/**
 * PATCH /admin/roles/:id with permission slugs. Permissions of modules the panel's
 * matrix doesn't show (field agents, audit log) are kept as they are.
 */
export async function saveRolePermissions(id: string, permissions: Record<string, Permission[]>): Promise<Role> {
  const names = await modules()
  const current = await api.get<RoleRow>(`/admin/roles/${encodeURIComponent(id)}`)
  const shown = new Set(names.map(moduleSlug))
  const kept = current.permissions.filter((slug) => !shown.has(slug.split('.')[0]))
  const chosen = Object.entries(permissions).flatMap(([name, actions]) => actions.map((a) => `${moduleSlug(name)}.${a}`))
  const r = await api.patch<RoleRow>(`/admin/roles/${encodeURIComponent(id)}`, { permissions: [...new Set([...kept, ...chosen])] })
  return toRole(r, names)
}

/** DELETE /admin/roles/:id (refused for system roles and roles still held). */
export async function deleteRole(id: string): Promise<boolean> {
  await api.del(`/admin/roles/${encodeURIComponent(id)}`)
  return true
}
