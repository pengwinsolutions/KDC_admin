'use client'
import { toast } from 'sonner'
import { Pencil, Power, Send, UserPlus } from 'lucide-react'
import { PageHeader, Panel, PersonCell, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { NoAccess } from '@/components/layout/no-access'
import { Button } from '@/components/ui/button'
import { showInvitation } from '@/features/admin-users/shared'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { addPharmacyEmployee, disablePharmacyEmployee, enablePharmacyEmployee, listPharmacyEmployees, resendPharmacyInvite, updatePharmacyEmployee, type PharmacyEmployee } from '@/services/pharmacy-team.service'
import { confirmAction, openForm, type FormField } from '@/store/overlay.store'
import { can } from '@/store/session.store'

const STATUS: Record<PharmacyEmployee['status'], string> = { pending: 'invited', active: 'active', blocked: 'disabled', deactivated: 'disabled' }

const columns: SimpleColumn<PharmacyEmployee>[] = [
  { key: 'name', header: 'Employee', cell: (e) => <PersonCell name={e.name ?? e.email ?? ''} sub={e.email ?? undefined} /> },
  { key: 'mobile', header: 'User ID (mobile)', hideBelow: 'md', cell: (e) => <span className="tnum whitespace-nowrap">{e.mobile ?? '—'}</span> },
  { key: 'lastLoginAt', header: 'Last sign-in', hideBelow: 'lg', cell: (e) => <span className="whitespace-nowrap">{e.lastLoginAt ? dateTime(e.lastLoginAt) : '—'}</span> },
  { key: 'status', header: 'Status', cell: (e) => <StatusBadge status={STATUS[e.status]} /> },
]

/** /pharmacy/team: a Pharmacy Admin adds the people who work on orders, medicines and stock. */
export function PharmacyTeamScreen() {
  if (!can('pharmacy_team.edit')) return <NoAccess what="pharmacy employees" home="/pharmacy" hint="Only a Pharmacy Admin or a Super Admin can add employees." />
  return <Team />
}

function Team() {
  const { data, loading, error, reload } = useResource(listPharmacyEmployees)

  const form = (e?: PharmacyEmployee) =>
    openForm<{ name: string; email: string; mobile: string; password: string }>({
      title: e ? `Edit ${e.name ?? e.email}` : 'Add pharmacy employee',
      description: e ? `${e.email}: only a Super Admin can change the email.` : 'They can work on pharmacy orders, medicines and stock. They can’t give approvals or add employees.',
      fields: [
        { name: 'name', label: 'Full name', required: true, full: true },
        ...(e ? [] : [{ name: 'email', label: 'Email ID', type: 'email', required: true, hint: 'Sign-in codes are emailed here, so it must be a real inbox.' } satisfies FormField]),
        { name: 'mobile', label: 'User ID (mobile number)', type: 'tel', required: true, placeholder: '98765 43210', hint: 'They sign in with this number.' },
        ...(e ? [] : [{ name: 'password', label: 'Password', full: true, hint: 'At least 8 characters; they choose their own at first sign-in. Leave it empty to email them an invitation instead.', validate: (v) => (v && String(v).length < 8 ? 'At least 8 characters.' : undefined) } satisfies FormField]),
      ],
      initial: e ? { name: e.name ?? '', mobile: e.mobile ?? '' } : undefined,
      submitLabel: e ? 'Save changes' : 'Add pharmacy employee',
      onSubmit: async (v) => {
        if (e) await act(() => updatePharmacyEmployee(e.id, { name: v.name, mobile: v.mobile }), 'Employee updated')
        else {
          const added = await act(() => addPharmacyEmployee({ name: v.name, email: v.email.toLowerCase(), mobile: v.mobile, ...(v.password ? { password: v.password } : {}) }), v.password ? `${v.name} added. They sign in with ${v.mobile} and the password you set.` : 'Employee added')
          if (added.invitation) showInvitation(added.invitation, v.email)
        }
        reload()
      },
    })

  const resend = (e: PharmacyEmployee) => resendPharmacyInvite(e.id).then((r) => showInvitation(r, e.email ?? ''), (err) => toast.error(errorText(err)))

  const disable = (e: PharmacyEmployee) =>
    confirmAction({
      title: `Disable ${e.name ?? e.email}?`,
      description: 'They are signed out and lose access immediately. You can enable them again later.',
      confirmLabel: 'Disable',
      destructive: true,
      reason: { label: 'Reason', placeholder: 'e.g. Left the pharmacy', validate: (v) => (v.length < 3 ? 'At least 3 characters.' : undefined) },
      onConfirm: async (reason) => {
        await act(() => disablePharmacyEmployee(e.id, reason), 'Employee disabled')
        reload()
      },
    })

  return (
    <>
      <PageHeader title="Pharmacy employees" description="KDC+ staff who work on pharmacy orders, medicines and stock. A partner pharmacy adds its own staff in the Partner portal." actions={<Button onClick={() => form()}><UserPlus />Add pharmacy employee</Button>} />
      <Panel flush>
        <SimpleTable
          rows={data ?? null}
          columns={columns}
          rowKey={(e) => String(e.id)}
          loading={loading}
          error={error}
          onRetry={reload}
          emptyTitle="No employees yet"
          caption="Pharmacy employees"
          actions={(e) =>
            e.manageable ? (
              <div className="flex justify-end gap-1">
                {e.status === 'pending' ? <Button variant="ghost" size="sm" onClick={() => resend(e)}><Send />Resend invite</Button> : null}
                <Button variant="ghost" size="sm" onClick={() => form(e)}><Pencil />Edit</Button>
                {e.status === 'blocked' ? <Button variant="ghost" size="sm" onClick={() => fire(() => enablePharmacyEmployee(e.id), 'Employee enabled', reload)}><Power />Enable</Button> : <Button variant="ghost" size="sm" onClick={() => disable(e)}><Power />Disable</Button>}
              </div>
            ) : <span className="block text-right text-caption text-ink-400">Ask a Super Admin to change</span>
          }
        />
      </Panel>
    </>
  )
}
