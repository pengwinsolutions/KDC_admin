// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/adminUsers.service'
import * as mock from './mock/adminUsers.service'

const impl: typeof mock = LIVE ? live : mock
export const { listAdminUsers, getAdminUser, inviteAdminUser, createHospital, resendInvite, updateAdminUser, setAdminStatus, deleteAdminUser, listRoles, getRoleCounts, createRole, updateRole, saveRolePermissions, deleteRole, getPermissionCatalog, canCustomiseAccess, getAdminAccess, setAdminAccess, resetAdminAccess } = impl
export type { AdminUserInput, InvitationOutcome, NewHospital } from './mock/adminUsers.service'
