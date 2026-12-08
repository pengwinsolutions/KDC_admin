'use client'
import { PageHeader, Panel } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { activateStaff, blockStaff, createStaffLogin, inviteStaff, listStaff, resendStaffInvite, resetStaffPassword, revokeStaffInvite, setStaffAccess, updateStaffProfile } from '@/services/portal/pharmacy'
import { useSessionStore } from '@/store/session.store'
import type { PharmacyStaff } from '@/types'
import { StaffManager, type StaffActions } from '../pharmacy/StaffManager'
import { reloadPortalPermissions, usePortalPermissions } from './usePortalPermissions'

const ACTIONS: StaffActions = {
  invite: (input) => inviteStaff(input),
  resend: (id, share) => resendStaffInvite(id, share),
  revoke: (id) => revokeStaffInvite(id),
  setBlocked: (id, blocked) => (blocked ? blockStaff(id) : activateStaff(id)),
  setAccess: (id, input) => setStaffAccess(id, input),
  updateProfile: (id, profile) => updateStaffProfile(id, profile),
  // A ready login (user ID + temporary password, sent to them) instead of an invitation link.
  createLogin: (input) => createStaffLogin(input),
  resetPassword: (id) => resetStaffPassword(id),
}

/**
 * The store's team (staff.view; the shell keeps everyone else out). With staff.edit:
 * invite people with a role preset or custom access, change their access and
 * profile, resend or withdraw invitations, disable or enable them. A manager who
 * isn't the owner works only within the access they hold, never on the owner or
 * themself (the server enforces the same).
 */
export function PharmacyStaffScreen() {
  const session = useSessionStore((s) => s.session)
  const me = session?.email
  const owner = session?.pharmacyRole === 'owner'
  const store = session?.pharmacy?.name ?? 'your store'
  const mine = usePortalPermissions()
  const staff = useResource(listStaff)
  const canManage = owner || Boolean(mine?.includes('staff.edit'))
  const within = (r: PharmacyStaff) => owner || r.permissions.every((p) => mine?.includes(p))
  return (
    <>
      <PageHeader title="Staff" description="The people who work in your store’s Partner portal, and what each of them can do. Create a login (their email and a temporary password they change at first sign-in) or send an invitation link that expires after 72 hours." />
      <Panel>
        <StaffManager
          pharmacyName={store}
          rows={staff.data}
          loading={staff.loading}
          error={staff.error}
          reload={() => {
            staff.reload()
            reloadPortalPermissions()
          }}
          actions={ACTIONS}
          withRole={false}
          manageable={(r) => r.role !== 'owner' && r.email !== me && within(r)}
          profileEditable={(r) => owner && r.email === me}
          canManage={canManage}
          limitTo={owner ? null : (mine ?? [])}
          inviteLabel="Invite staff"
        />
      </Panel>
    </>
  )
}
