import { StatusBadge } from '@/components/data/primitives'
import type { InvitationOutcome } from '@/services/adminUsers.service'
import type { AccessSource } from '@/types'

/** What really happened to the invitation email. */
export const invitationText = (r: InvitationOutcome, email: string) =>
  r.emailQueued ? `Invitation email on its way to ${email}.` : `No email was sent (${r.reason ?? 'email unavailable'}). Ask them to use “Forgot password, or new here?” on the sign-in page.`

/** "Role defaults" / "Custom access" (Super Admins always have full access). */
export function AccessBadge({ source, superAdmin }: { source?: AccessSource; superAdmin?: boolean }) {
  if (superAdmin) return <StatusBadge label="Full access" tone="gold" />
  return source === 'custom' ? <StatusBadge label="Custom access" tone="info" /> : <StatusBadge label="Role defaults" tone="neutral" />
}
