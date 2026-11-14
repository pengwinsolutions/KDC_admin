// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/adminUsers.service'
import * as mock from './mock/adminUsers.service'

const impl: typeof mock = LIVE ? live : mock
export const { listAdminUsers, inviteAdminUser, updateAdminUser, setAdminStatus, deleteAdminUser, listRoles, getRoleCounts, createRole, saveRolePermissions, deleteRole } = impl
export type { AdminUserInput } from './mock/adminUsers.service'
