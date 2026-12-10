'use client'
import { PersonCell, StatusBadge, type Tone } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { dateTime } from '@/lib/format'
import type { FormField } from '@/store/overlay.store'
import type { PharmacyStaff } from '@/types'
import { permissionSummary } from '../pharmacy-portal/PermissionsEditor'
import { designationLabel, presetLabel } from '../pharmacy-portal/permissions'

const MOBILE = /^[6-9]\d{9}$/

/** 10 digits from "+91 98765 43210", "098765…", or '' when empty. */
export const mobileDigits = (v: string) => v.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')

/** The invite form's fields; `withRole` adds owner / employee (KDC+ admins only). */
export function staffFields(withRole: boolean): FormField[] {
  return [
    { name: 'name', label: 'Full name', required: true, full: true },
    { name: 'email', label: 'Email', type: 'email', required: true, hint: 'We email them a link to set their password. It works once, for 72 hours.' },
    { name: 'mobile', label: 'Mobile (optional)', placeholder: '98765 43210', validate: (v) => (!String(v).trim() || MOBILE.test(mobileDigits(String(v))) ? undefined : 'Enter a valid 10-digit mobile number starting with 6–9.') },
    ...(withRole ? [{ name: 'role', label: 'Role', type: 'select' as const, required: true, options: [{ value: 'owner', label: 'Owner (orders, stock, staff and earnings)' }, { value: 'employee', label: 'Staff (access you choose)' }] }] : []),
  ]
}

export const roleLabel = (r: PharmacyStaff['role']) => (r === 'owner' ? 'Owner' : 'Staff')

/** Where the account stands: invited (link open), invite expired / withdrawn, active or disabled. */
export function accessOf(r: PharmacyStaff): { label: string; tone: Tone; key: 'invited' | 'expired' | 'revoked' | 'active' | 'disabled' | 'closed' } {
  if (r.status === 'blocked') return { label: 'Disabled', tone: 'danger', key: 'disabled' }
  if (r.status === 'deactivated') return { label: 'Closed', tone: 'neutral', key: 'closed' }
  if (r.status === 'active') return { label: 'Active', tone: 'success', key: 'active' }
  if (r.invite?.state === 'expired') return { label: 'Invite expired', tone: 'neutral', key: 'expired' }
  if (r.invite?.state === 'revoked') return { label: 'Invite withdrawn', tone: 'neutral', key: 'revoked' }
  // Invited before invitation links (they set a password with “Forgot password”).
  if (r.invite === null && r.status === 'pending') return { label: 'No open invite', tone: 'neutral', key: 'revoked' }
  return { label: 'Invited', tone: 'pending', key: 'invited' }
}

export function StaffList({ rows, loading, error, onRetry, actions }: { rows: PharmacyStaff[] | null; loading: boolean; error: string | null; onRetry: () => void; actions?: (r: PharmacyStaff) => React.ReactNode }) {
  const columns: SimpleColumn<PharmacyStaff>[] = [
    { key: 'name', header: 'Person', cell: (r) => <PersonCell name={r.name} sub={r.mobile ? `${r.email} · +91 ${r.mobile}` : r.email} /> },
    {
      key: 'role',
      header: 'Role',
      cell: (r) => (
        <span className="flex flex-col items-start gap-0.5">
          {r.role === 'owner' ? <StatusBadge label="Owner" tone="gold" /> : r.customPermissions ? <StatusBadge label="Custom access" tone="info" /> : <StatusBadge label={presetLabel(r.preset) ?? roleLabel(r.role)} tone="neutral" />}
          {r.role === 'employee' && r.customPermissions && r.preset ? <span className="text-micro whitespace-nowrap text-ink-400">Based on {presetLabel(r.preset)}</span> : null}
          {r.designation && r.designation !== 'owner' ? <span className="text-micro whitespace-nowrap text-ink-500">{designationLabel(r.designation)}{r.pharmacistRegNo ? ` · Reg. ${r.pharmacistRegNo}` : ''}</span> : r.role === 'owner' && r.pharmacistRegNo ? <span className="text-micro whitespace-nowrap text-ink-500">Reg. {r.pharmacistRegNo}</span> : null}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => {
        const a = accessOf(r)
        return (
          <span className="flex flex-col items-start gap-0.5">
            <StatusBadge label={a.label} tone={a.tone} />
            {a.key === 'invited' && r.invite ? <span className="text-micro whitespace-nowrap text-ink-400">Link expires {dateTime(r.invite.expiresAt)}</span> : null}
            {r.invitedBy ? <span className="text-micro whitespace-nowrap text-ink-400">Invited by {r.invitedBy}</span> : null}
          </span>
        )
      },
    },
    {
      key: 'access',
      header: 'Can do',
      hideBelow: 'md',
      cell: (r) => (
        <span className="flex max-w-64 flex-col items-start gap-0.5">
          <span className="text-caption text-ink-700">{permissionSummary(r.role, r.permissions)}</span>
          {r.role === 'employee' ? <span className="text-micro text-ink-400">{r.permissions.length} permission{r.permissions.length === 1 ? '' : 's'}{r.customPermissions ? ', hand-picked' : `, ${presetLabel(r.preset) ?? 'preset'} defaults`}</span> : null}
        </span>
      ),
    },
    { key: 'lastLoginAt', header: 'Last sign-in', hideBelow: 'md', cell: (r) => <span className="inline-block min-w-20">{r.lastLoginAt ? dateTime(r.lastLoginAt) : 'Never'}</span> },
  ]
  return <SimpleTable rows={rows} columns={columns} rowKey={(r) => r.id} loading={loading} error={error} onRetry={onRetry} actions={actions} caption="Pharmacy staff" emptyTitle="No one yet" emptyBody="Invite the people who will handle this store’s orders." />
}
