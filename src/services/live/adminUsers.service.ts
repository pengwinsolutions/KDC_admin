import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import { ACCESS_ACTIONS, groupOf, moduleSlug } from '@/lib/access'
import type { AccessSource, AdminAccess, AdminStatus, AdminUser, ListParams, Paged, Permission, PermissionModuleDef, Role } from '@/types'
import type { AdminUserInput, InvitationOutcome, NewHospital } from '../mock/adminUsers.service'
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
  hospital: string | null
  accessSource: AccessSource
}

interface RoleRow {
  id: number
  slug: string
  name: string
  description: string
  isSystem: boolean
  hospital?: string
  permissions: string[]
  userCount: number
}

const STATUS: Record<UserStatus, AdminStatus> = { pending: 'invited', active: 'active', blocked: 'disabled', deactivated: 'disabled' }
const STATUS_QUERY: Record<AdminStatus, UserStatus> = { invited: 'pending', active: 'active', disabled: 'blocked' }

const ACTIONS: Permission[] = ACCESS_ACTIONS

function toAdmin(r: AdminRow): AdminUser {
  return {
    id: String(r.id),
    name: r.name ?? r.email ?? `Admin ${r.id}`,
    email: r.email ?? '',
    mobile: r.mobile ?? '',
    roleId: r.roles[0] ? String(r.roles[0].id) : '',
    status: STATUS[r.status],
    twoFactor: r.twoFactorEnabled,
    hospital: r.hospital ?? undefined,
    lastLoginAt: r.lastLoginAt ?? undefined,
    accessSource: r.accessSource ?? 'role',
  }
}

function toRole(r: RoleRow, modules: string[]): Role {
  const permissions: Record<string, Permission[]> = {}
  for (const name of modules) {
    const slug = moduleSlug(name)
    const granted = ACTIONS.filter((a) => r.permissions.includes(`${slug}.${a}`))
    if (granted.length) permissions[name] = granted
  }
  return { id: String(r.id), name: r.name, description: r.description, hospital: r.hospital || undefined, system: r.isSystem, permissions, slugs: [...r.permissions].sort() }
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

/**
 * POST /admin/admin-users. With a password they're active at once (and change it at
 * first sign-in). Without one the server emails an invitation when email is set up; either way
 * they set their password with "Forgot password, or new here?" on the sign-in page.
 */
export async function inviteAdminUser(input: AdminUserInput): Promise<AdminUser & { invitation: InvitationOutcome | null }> {
  const row = await api.post<AdminRow & { invitation: InvitationOutcome | null }>('/admin/admin-users', {
    name: input.name.trim(),
    email: input.email.trim(),
    ...(input.mobile?.trim() ? { mobile: input.mobile } : {}),
    roleIds: [Number(input.roleId)],
    ...(input.twoFactor !== undefined ? { twoFactorEnabled: Boolean(input.twoFactor) } : {}),
    ...(input.hospital?.trim() ? { hospital: input.hospital.trim() } : {}),
    ...(input.permissions ? { permissions: input.permissions } : {}),
    ...(input.password ? { password: input.password } : {}),
  })
  return { ...toAdmin(row), invitation: row.invitation }
}

/** POST /admin/admin-users/hospital: a hospital and its main login, active at once; they change the password at first sign-in. */
export async function createHospital(input: NewHospital): Promise<AdminUser> {
  return toAdmin(await api.post<AdminRow>('/admin/admin-users/hospital', input))
}

/** GET /admin/admin-users/:id. */
export async function getAdminUser(id: string): Promise<AdminUser> {
  return toAdmin(await api.get<AdminRow>(`/admin/admin-users/${encodeURIComponent(id)}`))
}

/** POST /admin/admin-users/:id/resend-invite: whether the email was queued, or why not. */
export function resendInvite(id: string): Promise<InvitationOutcome> {
  return api.post<InvitationOutcome>(`/admin/admin-users/${encodeURIComponent(id)}/resend-invite`)
}

/** PATCH /admin/admin-users/:id: name, mobile, role and two-step sign-in. The email can't be changed. */
export async function updateAdminUser(id: string, input: Partial<AdminUserInput>): Promise<AdminUser> {
  if (input.email !== undefined) {
    const current = await api.get<AdminRow>(`/admin/admin-users/${encodeURIComponent(id)}`)
    if ((current.email ?? '').toLowerCase() !== input.email.trim().toLowerCase()) throw new ApiError('An admin’s email can’t be changed. Invite the new address instead.', 422)
  }
  return toAdmin(
    await api.patch<AdminRow>(`/admin/admin-users/${encodeURIComponent(id)}`, {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.mobile !== undefined ? { mobile: input.mobile.trim() || null } : {}),
      ...(input.roleId ? { roleIds: [Number(input.roleId)] } : {}),
      ...(input.twoFactor !== undefined ? { twoFactorEnabled: Boolean(input.twoFactor) } : {}),
      ...(input.hospital?.trim() ? { hospital: input.hospital.trim(), renameHospital: Boolean(input.renameHospital) } : {}),
    }),
  )
}

/** Disable = POST /admin/users/:id/block {reason} (signs them out; audited); active = /activate (an admin who never set a password goes back to invited). */
export async function setAdminStatus(id: string, status: AdminStatus, reason?: string): Promise<AdminUser> {
  if (status === 'disabled') await api.post(`/admin/users/${encodeURIComponent(id)}/block`, { reason: reason?.trim() || 'Disabled from the admin panel' })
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

/** PATCH /admin/roles/:id {name, description} (system roles are refused). */
export async function updateRole(id: string, name: string, description: string): Promise<Role> {
  const [r, names] = await Promise.all([api.patch<RoleRow>(`/admin/roles/${encodeURIComponent(id)}`, { name: name.trim(), description: description.trim() }), modules()])
  return toRole(r, names)
}

/**
 * PATCH /admin/roles/:id with the role's full set of permission slugs, from the
 * catalogue matrix (field agents, the audit log and extras such as `labs.report` included).
 */
export async function saveRolePermissions(id: string, slugs: string[]): Promise<Role> {
  const [r, names] = await Promise.all([api.patch<RoleRow>(`/admin/roles/${encodeURIComponent(id)}`, { permissions: [...new Set(slugs)] }), modules()])
  return toRole(r, names)
}

/** DELETE /admin/roles/:id (refused for system roles and roles still held). */
export async function deleteRole(id: string): Promise<boolean> {
  await api.del(`/admin/roles/${encodeURIComponent(id)}`)
  return true
}

// ------------------------------------------------------------ per-person access

interface CatalogRow {
  slug: string
  module: string
  action: string
  description: string
}

/**
 * GET /admin/permissions, as matrix rows: every module the backend knows (field
 * agents and the audit log included), with extra actions such as `labs.report`.
 * The catalogue's descriptions read "View: Patients" / "Publish and amend reports: Labs".
 */
export async function getPermissionCatalog(): Promise<PermissionModuleDef[]> {
  const rows = await api.get<CatalogRow[]>('/admin/permissions')
  const modules = new Map<string, PermissionModuleDef>()
  for (const r of rows) {
    const [what, label] = r.description.includes(': ') ? r.description.split(': ', 2) : [r.action, r.module]
    const m = modules.get(r.module) ?? { key: r.module, label, group: groupOf(r.module), grid: {}, extras: [] }
    if ((ACTIONS as string[]).includes(r.action)) m.grid[r.action as Permission] = r.slug
    else m.extras.push({ slug: r.slug, label: what })
    modules.set(r.module, m)
  }
  return [...modules.values()]
}

/** Whether the signed-in admin holds Super Admin, the only role that may hand-pick access (GET /me). */
export async function canCustomiseAccess(): Promise<boolean> {
  const me = await api.get<{ roles?: { slug: string }[] }>('/me')
  return (me.roles ?? []).some((r) => r.slug === 'super-admin')
}

/** GET /admin/admin-users/:id/access. */
export function getAdminAccess(id: string): Promise<AdminAccess> {
  return api.get<AdminAccess>(`/admin/admin-users/${encodeURIComponent(id)}/access`)
}

/** PUT /admin/admin-users/:id/access: exactly these permissions instead of the role's, from their next request. */
export function setAdminAccess(id: string, permissions: string[]): Promise<AdminAccess> {
  return api.put<AdminAccess>(`/admin/admin-users/${encodeURIComponent(id)}/access`, { permissions })
}

/** DELETE /admin/admin-users/:id/access: back to the role's permissions. */
export function resetAdminAccess(id: string): Promise<AdminAccess> {
  return api.del<AdminAccess>(`/admin/admin-users/${encodeURIComponent(id)}/access`)
}
