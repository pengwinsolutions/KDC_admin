import type { AdminStatus, AdminUser, ListParams, Permission, Role } from '@/types'
import { ApiError, actorName, audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/admin-users */
export const listAdminUsers = (params: ListParams) =>
  respond(() => query(db().adminUsers, params, { search: ['name', 'email', 'id', 'mobile'] }))

export type AdminUserInput = Pick<AdminUser, 'name' | 'email' | 'mobile' | 'roleId'>

/** POST /v1/admin-users */
export const inviteAdminUser = (input: AdminUserInput) =>
  respond(() => {
    const d = db()
    if (d.adminUsers.some((u) => u.email === input.email)) throw new ApiError('An admin with this email already exists.', 409)
    const row: AdminUser = { ...input, id: nextId('KDC-AD-', d.adminUsers), status: 'invited', twoFactor: false }
    d.adminUsers.unshift(row)
    commit('adminUsers')
    audit('Invited admin user', row.id)
    return row
  })

/** PATCH /v1/admin-users/:id */
export const updateAdminUser = (id: string, input: Partial<AdminUserInput>) =>
  respond(() => {
    const row = byId(db().adminUsers, id)
    Object.assign(row, input)
    commit('adminUsers')
    audit('Updated admin user', id)
    return row
  })

/** POST /v1/admin-users/:id/status */
export const setAdminStatus = (id: string, status: AdminStatus) =>
  respond(() => {
    const row = byId(db().adminUsers, id)
    row.status = status
    commit('adminUsers')
    audit(`Set admin status to ${status}`, id)
    return row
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

/** GET /v1/roles */
export const listRoles = () => respond(() => db().roles.map((r): Role => ({ ...r, permissions: { ...r.permissions } })))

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

/** PUT /v1/roles/:id/permissions */
export const saveRolePermissions = (id: string, permissions: Record<string, Permission[]>) =>
  respond(() => {
    const row = byId(db().roles, id)
    if (row.system) throw new ApiError('System roles cannot be changed.', 409)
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
