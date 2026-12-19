import type { AdminAccess, AdminStatus, AdminUser, ListParams, Permission, PermissionModuleDef, Role } from '@/types'
import { ADMIN_MODULES } from '@/mock-data'
import { ACCESS_ACTIONS, accessDiff, groupOf, moduleLabel, moduleSlug } from '@/lib/access'
import { mapPage } from '@/lib/api/list'
import { useSessionStore } from '@/store/session.store'
import { ApiError, actorName, audit, byId, commit, db, nextId, query, respond } from './core'

/** Demo rows keep a hand-picked permission set here while access is custom. */
type DemoAdmin = AdminUser & { customPermissions?: string[] }

const SUPER_ADMIN_ROLE = 'super-admin'
const withSource = (u: DemoAdmin): AdminUser => {
  const { customPermissions, ...rest } = u
  return { ...rest, accessSource: customPermissions && u.roleId !== SUPER_ADMIN_ROLE ? 'custom' : 'role' }
}

/** GET /v1/admin-users */
export const listAdminUsers = (params: ListParams) =>
  respond(() => mapPage(query(db().adminUsers, params, { search: ['name', 'email', 'id', 'mobile'] }), withSource))

/** GET /v1/admin-users/:id */
export const getAdminUser = (id: string) => respond(() => withSource(byId(db().adminUsers, id)))

/** `permissions`: start with custom access (Super Admin only). `password`: create the account now instead of inviting. */
export type AdminUserInput = Pick<AdminUser, 'name' | 'email' | 'mobile' | 'roleId'> & { twoFactor?: boolean; hospital?: string; renameHospital?: boolean; permissions?: string[]; password?: string }

/** Whether the invitation email went out; when not, why (they can still use "Forgot password, or new here?"). */
export interface InvitationOutcome {
  emailQueued: boolean
  reason: string | null
}

/** POST /v1/admin-users */
export const inviteAdminUser = (input: AdminUserInput) =>
  respond((): AdminUser & { invitation: InvitationOutcome | null } => {
    const d = db()
    if (d.adminUsers.some((u) => u.email === input.email)) throw new ApiError('An admin with this email already exists.', 409)
    if (input.permissions && !isSuperAdmin()) throw new ApiError('Only a Super Admin can choose an admin’s access.', 403)
    const { permissions, password, ...fields } = input
    const row: DemoAdmin = { ...fields, id: nextId('KDC-AD-', d.adminUsers), status: password ? 'active' : 'invited', twoFactor: input.twoFactor ?? true, ...(permissions ? { customPermissions: [...permissions].sort() } : {}) }
    d.adminUsers.unshift(row)
    commit('adminUsers')
    audit(password ? 'Created admin user' : 'Invited admin user', row.id)
    return { ...withSource(row), invitation: password ? null : DEMO_INVITATION }
  })

export interface NewHospital {
  hospital: string
  /** The manager. */
  name: string
  /** The user ID they sign in with: their 10-digit mobile number. */
  mobile: string
  password: string
  email: string
}

/** POST /v1/admin-users/hospital */
export const createHospital = ({ hospital, name, mobile, email }: NewHospital) =>
  respond(() => {
    const d = db()
    if (d.adminUsers.some((u) => u.hospital?.toLowerCase() === hospital.toLowerCase())) throw new ApiError(`Another hospital is already called ${hospital}`, 409)
    if (d.adminUsers.some((u) => u.email === email || u.mobile === mobile)) throw new ApiError('An admin with this user ID (mobile) or email already exists', 409)
    const row: DemoAdmin = { name, mobile, email, hospital, roleId: 'hospital', id: nextId('KDC-AD-', d.adminUsers), status: 'active', twoFactor: true }
    d.adminUsers.unshift(row)
    commit('adminUsers')
    audit('Created hospital', row.id)
    return withSource(row)
  })

/** Demo build: nothing is emailed. */
const DEMO_INVITATION: InvitationOutcome = { emailQueued: false, reason: 'Demo build: no email is sent' }

/** POST /v1/admin-users/:id/resend-invite */
export const resendInvite = (id: string) =>
  respond(() => {
    const row = byId(db().adminUsers, id)
    if (row.status !== 'invited') throw new ApiError('Only invited admins who haven’t set a password yet can be sent the invitation again.', 409)
    audit('Resent admin invitation', id)
    return DEMO_INVITATION
  })

/** PATCH /v1/admin-users/:id */
export const updateAdminUser = (id: string, input: Partial<AdminUserInput>) =>
  respond(() => {
    const row: DemoAdmin = byId(db().adminUsers, id)
    const fields = { ...input }
    delete fields.permissions
    Object.assign(row, fields)
    if (row.roleId === SUPER_ADMIN_ROLE) delete row.customPermissions
    commit('adminUsers')
    audit('Updated admin user', id)
    return withSource(row)
  })

/** POST /v1/admin-users/:id/status */
export const setAdminStatus = (id: string, status: AdminStatus, reason?: string) =>
  respond(() => {
    const row = byId(db().adminUsers, id)
    row.status = status
    commit('adminUsers')
    audit(`Set admin status to ${status}${reason ? `: ${reason}` : ''}`, id)
    return withSource(row)
  })

/** DELETE /v1/admin-users/:id */
export const deleteAdminUser = (id: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.adminUsers, id)
    if (row.name === actorName()) throw new ApiError('You cannot remove your own account.', 409)
    d.adminUsers = d.adminUsers.filter((u) => u.id !== id)
    commit('adminUsers')
    audit('Removed admin user', id)
    return true
  })

/** Permission slugs a demo role grants (its matrix, module names turned into slugs). */
const roleSlugs = (r: Role) => Object.entries(r.permissions).flatMap(([name, actions]) => actions.map((a) => `${moduleSlug(name)}.${a}`)).sort()

/** GET /v1/roles */
export const listRoles = () => respond(() => db().roles.map((r): Role => ({ ...r, permissions: { ...r.permissions }, slugs: roleSlugs(r) })))

// ------------------------------------------------------------ per-person access

/** GET /v1/permissions: the demo catalogue is the role matrix's modules × view/edit/approve. */
export const getPermissionCatalog = () =>
  respond((): PermissionModuleDef[] =>
    ADMIN_MODULES.map((label) => {
      const key = moduleSlug(label)
      return { key, label: moduleLabel(label), group: groupOf(key), grid: Object.fromEntries(ACCESS_ACTIONS.map((a) => [a, `${key}.${a}`])), extras: [] }
    }),
  )

/** Demo: the signed-in person is a Super Admin when their session says so (the demo sign-in defaults to it). */
const isSuperAdmin = () => useSessionStore.getState().session?.role === 'Super Admin'

/** Whether the signed-in admin may hand-pick people's access (Super Admins only). */
export const canCustomiseAccess = () => respond(() => isSuperAdmin(), 60)

function accessOf(row: DemoAdmin): AdminAccess {
  const role = db().roles.find((r) => r.id === row.roleId)
  const superAdmin = row.roleId === SUPER_ADMIN_ROLE
  const rolePermissions = role ? roleSlugs(role) : []
  const custom = !superAdmin && row.customPermissions !== undefined
  const readOnlyReason = !isSuperAdmin() ? 'Only a Super Admin can change an admin’s access' : row.name === actorName() ? 'You can’t change your own access. Ask another Super Admin.' : superAdmin ? 'A Super Admin always has full access; their access can’t be customised' : null
  return {
    source: custom ? 'custom' : 'role',
    roles: role ? [{ slug: role.id, name: role.name }] : [],
    permissions: custom ? [...row.customPermissions!].sort() : rolePermissions,
    rolePermissions,
    superAdmin,
    editable: readOnlyReason === null,
    readOnlyReason,
  }
}

function mayChange(row: DemoAdmin) {
  const a = accessOf(row)
  if (!a.editable) throw new ApiError(a.readOnlyReason ?? 'You can’t change this admin’s access.', 403)
  return a
}

/** GET /v1/admin-users/:id/access */
export const getAdminAccess = (id: string) => respond(() => accessOf(byId(db().adminUsers, id)))

/** PUT /v1/admin-users/:id/access */
export const setAdminAccess = (id: string, permissions: string[]) =>
  respond(() => {
    const row: DemoAdmin = byId(db().adminUsers, id)
    const before = mayChange(row)
    const { added, removed } = accessDiff(before.permissions, permissions)
    row.customPermissions = [...new Set(permissions)].sort()
    commit('adminUsers')
    audit(`Changed access (+${added.length} / −${removed.length})`, id)
    return accessOf(row)
  })

/** DELETE /v1/admin-users/:id/access */
export const resetAdminAccess = (id: string) =>
  respond(() => {
    const row: DemoAdmin = byId(db().adminUsers, id)
    mayChange(row)
    delete row.customPermissions
    commit('adminUsers')
    audit('Reset access to role defaults', id)
    return accessOf(row)
  })

/** GET /v1/roles/members-count */
export const getRoleCounts = () =>
  respond(() => Object.fromEntries(db().roles.map((r) => [r.id, db().adminUsers.filter((u) => u.roleId === r.id).length])) as Record<string, number>)

/** POST /v1/roles */
export const createRole = (name: string, description: string) =>
  respond(() => {
    const d = db()
    const id = name.toLowerCase().replace(/[^a-z]+/g, '-')
    if (d.roles.some((r) => r.id === id)) throw new ApiError('A role with this name already exists.', 409)
    const row: Role = { id, name, description, permissions: {} }
    d.roles.push(row)
    commit('roles')
    audit('Created role', name)
    return row
  })

/** PATCH /v1/roles/:id: name and description. */
export const updateRole = (id: string, name: string, description: string) =>
  respond(() => {
    const row = byId(db().roles, id)
    if (row.system) throw new ApiError('System roles cannot be changed.', 409)
    row.name = name.trim()
    row.description = description.trim()
    commit('roles')
    audit('Renamed role', row.name)
    return row
  })

/** PUT /v1/roles/:id/permissions: the role's full set of permission slugs (the demo keeps them as its matrix). */
export const saveRolePermissions = (id: string, slugs: string[]) =>
  respond(() => {
    const row = byId(db().roles, id)
    if (row.system) throw new ApiError('System roles cannot be changed.', 409)
    const held = new Set(slugs)
    const permissions: Record<string, Permission[]> = {}
    for (const name of ADMIN_MODULES) {
      const granted = ACCESS_ACTIONS.filter((a) => held.has(`${moduleSlug(name)}.${a}`))
      if (granted.length) permissions[name] = granted
    }
    row.permissions = permissions
    commit('roles')
    audit('Changed role permissions', row.name)
    return row
  })

/** DELETE /v1/roles/:id */
export const deleteRole = (id: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.roles, id)
    if (row.system) throw new ApiError('System roles cannot be removed.', 409)
    if (d.adminUsers.some((u) => u.roleId === id)) throw new ApiError('Move users off this role before removing it.', 409)
    d.roles = d.roles.filter((r) => r.id !== id)
    commit('roles')
    audit('Removed role', row.name)
    return true
  })
