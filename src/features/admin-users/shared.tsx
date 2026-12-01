import { toast } from 'sonner'
import { StatusBadge } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { act } from '@/lib/task'
import { resendInvite, setAdminStatus, type InvitationOutcome } from '@/services/adminUsers.service'
import { confirmAction } from '@/store/overlay.store'
import type { AccessSource, AdminUser } from '@/types'

/** What really happened to the invitation email. Activation ("Forgot password, or new here?") emails a code too, so email must work for that as well. */
export const invitationText = (r: InvitationOutcome, email: string) =>
  r.emailQueued
    ? `Invitation email on its way to ${email}. They activate the account with “Forgot password, or new here?” on the sign-in page.`
    : `No invitation email was sent: ${r.reason ?? 'email is unavailable'}. Tell them to use “Forgot password, or new here?” on the sign-in page with ${email}; that sends a code by email too, so email must be working first.`

/** A success toast when the email went out; a warning that stays a while when it didn't. */
export function showInvitation(r: InvitationOutcome, email: string, prefix = '') {
  const text = `${prefix}${invitationText(r, email)}`
  if (r.emailQueued) toast.success(text)
  else toast.warning(text, { duration: 15000 })
}

/** POST resend-invite, then say whether the email really went out. */
export async function resendInvitation(u: Pick<AdminUser, 'id' | 'email'>, after?: () => void) {
  try {
    showInvitation(await resendInvite(u.id), u.email)
    after?.()
  } catch (e) {
    toast.error(errorText(e))
  }
}

/** Disabling signs them out at once; the reason goes to the audit log. */
export const disableAdmin = (u: Pick<AdminUser, 'id' | 'name'>, done: () => void) =>
  confirmAction({
    title: `Disable ${u.name}?`,
    description: 'They are signed out and lose access immediately. You can enable them again later.',
    confirmLabel: 'Disable',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'e.g. Left the company' },
    onConfirm: async (reason) => {
      await act(() => setAdminStatus(u.id, 'disabled', reason), 'Admin disabled')
      done()
    },
  })

/** "Role defaults" / "Custom access" (Super Admins always have full access). */
export function AccessBadge({ source, superAdmin }: { source?: AccessSource; superAdmin?: boolean }) {
  if (superAdmin) return <StatusBadge label="Full access" tone="gold" />
  return source === 'custom' ? <StatusBadge label="Custom access" tone="info" /> : <StatusBadge label="Role defaults" tone="neutral" />
}
