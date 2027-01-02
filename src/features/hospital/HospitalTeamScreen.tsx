'use client'
import { toast } from 'sonner'
import { KeyRound, Pencil, Power, Send, Trash2, UserPlus } from 'lucide-react'
import { PageHeader, Panel, PersonCell, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { showInvitation } from '@/features/admin-users/shared'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, dateTime } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { addHospitalEmployee, createHospitalRole, deleteHospitalRole, disableHospitalEmployee, enableHospitalEmployee, getHospitalTeam, resendHospitalInvite, updateHospitalEmployee, updateHospitalRole, type HospitalEmployee, type HospitalRole } from '@/services/hospital.service'
import { confirmAction, openForm, type FormField } from '@/store/overlay.store'

const SECTIONS = [
  { slug: 'hospital_business.edit', name: 'business', label: 'Business', what: 'appointments, change doctor, requests, reports, earnings, payments, fees, schedules' },
  { slug: 'hospital.edit', name: 'doctors', label: 'Doctors', what: 'add doctors, applications, schedules, leave, scorecards, consultations, reviews, answers to audit and business' },
  { slug: 'hospital_audit.view', name: 'audit', label: 'Audit', what: 'findings, doctor scorecards and activity, consultations, records, refunds, registrations' },
]
const STATUS: Record<HospitalEmployee['status'], string> = { pending: 'invited', active: 'active', blocked: 'disabled', deactivated: 'disabled' }

const roleColumns: SimpleColumn<HospitalRole>[] = [
  { key: 'name', header: 'Role', cell: (r) => <div><span className="block font-medium text-ink-800">{r.name}</span><span className="block text-caption text-ink-400">{r.description}</span></div> },
  { key: 'sections', header: 'Opens', cell: (r) => SECTIONS.filter((s) => r.permissions.includes(s.slug)).map((s) => s.label).join(', ') },
  { key: 'employees', header: 'Employees', align: 'right', cell: (r) => count(r.employees) },
]
const employeeColumns: SimpleColumn<HospitalEmployee>[] = [
  { key: 'name', header: 'Employee', cell: (e) => <PersonCell name={e.name ?? e.email ?? ''} sub={e.email ?? undefined} /> },
  { key: 'role', header: 'Role', cell: (e) => e.role?.name ?? '—' },
  { key: 'mobile', header: 'Mobile', hideBelow: 'lg', cell: (e) => <span className="tnum whitespace-nowrap">{e.mobile ?? '—'}</span> },
  { key: 'lastLoginAt', header: 'Last sign-in', hideBelow: 'lg', cell: (e) => <span className="whitespace-nowrap">{e.lastLoginAt ? dateTime(e.lastLoginAt) : '—'}</span> },
  { key: 'status', header: 'Status', cell: (e) => <StatusBadge status={STATUS[e.status]} /> },
]

/** /hospital/team and /hospital/roles: the hospital's main login creates roles, and employees who have them. */
export function HospitalTeamScreen({ show }: { show: 'employees' | 'roles' }) {
  const { data, loading, error, reload } = useResource(getHospitalTeam)
  const roles = data?.roles ?? []

  const roleForm = (r?: HospitalRole) =>
    openForm<Record<string, string | boolean>>({
      title: r ? `Edit ${r.name}` : 'Create role',
      description: r?.employees ? 'The change applies at once to every employee who has this role.' : 'Choose what employees with this role can open.',
      fields: [
        { name: 'name', label: 'Role name', required: true, full: true, placeholder: 'e.g. Front desk' },
        { name: 'description', label: 'Description', full: true },
        ...SECTIONS.map((s): FormField => ({ name: s.name, label: `${s.label}: ${s.what}`, type: 'switch', full: true })),
      ],
      initial: r ? { name: r.name, description: r.description, ...Object.fromEntries(SECTIONS.map((s) => [s.name, r.permissions.includes(s.slug)])) } : undefined,
      submitLabel: r ? 'Save changes' : 'Create role',
      onSubmit: async (v) => {
        const body = { name: String(v.name), description: String(v.description), permissions: SECTIONS.filter((s) => v[s.name]).map((s) => s.slug) }
        await act(() => (r ? updateHospitalRole(r.id, body) : createHospitalRole(body)), r ? 'Role updated' : 'Role created')
        reload()
      },
    })

  const employeeForm = (e?: HospitalEmployee, role?: HospitalRole) =>
    openForm<{ name: string; email: string; mobile: string; password: string; roleId: string }>({
      title: e ? `Edit ${e.name ?? e.email}` : role ? `Create ${role.name} login` : 'Create employee',
      description: e ? `${e.email}: the email can’t be changed (add the new address instead).` : `${role?.description ? `${role.description.replace(/\.$/, '')}. ` : ''}They can sign in straight away with the user ID and password you set here.`,
      fields: [
        { name: 'name', label: 'Full name', required: true, full: true },
        ...(e ? [] : [{ name: 'email', label: 'Email ID', type: 'email', required: true, hint: 'Sign-in codes are emailed here, so it must be a real inbox.' } satisfies FormField]),
        { name: 'mobile', label: e ? 'Mobile' : 'User ID (mobile number)', type: 'tel', required: !e, placeholder: '+91 98765 43210', hint: e ? undefined : 'They sign in with this number.' },
        ...(e ? [] : [{ name: 'password', label: 'Password', full: true, hint: 'At least 8 characters; they choose their own at first sign-in. Leave it empty to email them an invitation instead.', validate: (v) => (v && String(v).length < 8 ? 'At least 8 characters.' : undefined) } satisfies FormField]),
        { name: 'roleId', label: 'Role', type: 'select', required: true, full: true, options: roles.map((r) => ({ value: String(r.id), label: r.name })) },
      ],
      initial: e ? { name: e.name ?? '', mobile: e.mobile ?? '', roleId: e.role ? String(e.role.id) : '' } : role ? { roleId: String(role.id) } : undefined,
      submitLabel: e ? 'Save changes' : 'Create employee',
      onSubmit: async (v) => {
        if (e) await act(() => updateHospitalEmployee(e.id, { name: v.name, mobile: v.mobile || null, ...(Number(v.roleId) !== e.role?.id ? { roleId: Number(v.roleId) } : {}) }), 'Employee updated')
        else {
          const added = await act(() => addHospitalEmployee({ name: v.name, ...(v.mobile ? { mobile: v.mobile } : {}), email: v.email.toLowerCase(), roleId: Number(v.roleId), ...(v.password ? { password: v.password } : {}) }), v.password ? `${v.name} created. They sign in with ${v.mobile} and the password you set.` : 'Employee added')
          if (added.invitation) showInvitation(added.invitation, v.email)
        }
        reload()
      },
    })

  const resend = (e: HospitalEmployee) => resendHospitalInvite(e.id).then((r) => showInvitation(r, e.email ?? ''), (err) => toast.error(errorText(err)))

  const disable = (e: HospitalEmployee) =>
    confirmAction({
      title: `Disable ${e.name ?? e.email}?`,
      description: 'They are signed out and lose access immediately. You can enable them again later.',
      confirmLabel: 'Disable',
      destructive: true,
      reason: { label: 'Reason', placeholder: 'e.g. Left the hospital', validate: (v) => (v.length < 3 ? 'At least 3 characters.' : undefined) },
      onConfirm: async (reason) => {
        await act(() => disableHospitalEmployee(e.id, reason), 'Employee disabled')
        reload()
      },
    })

  const removeRole = (r: HospitalRole) =>
    r.employees
      ? toast.error(`${count(r.employees)} of your employees ${r.employees === 1 ? 'has' : 'have'} this role. Give them another role first.`)
      : confirmAction({ title: `Delete ${r.name}?`, confirmLabel: 'Delete role', destructive: true, onConfirm: async () => { await act(() => deleteHospitalRole(r.id), 'Role deleted'); reload() } })

  return (
    <>
      <PageHeader
        title={show === 'employees' ? 'Employees' : 'Roles & access'}
        description={show === 'employees' ? `Who can sign in for ${data?.hospital ?? 'your hospital'}. Each person opens only their team’s pages, for your hospital only.` : 'What each role can open. The ready-made roles are KDC+’s; create your own for any other mix.'}
        actions={show === 'employees' ? <Button onClick={() => employeeForm()} disabled={!data}><UserPlus />Create employee</Button> : <Button onClick={() => roleForm()} disabled={!data}><KeyRound />Create role</Button>}
      />
      {show === 'employees' ? (
      <>
      {/* One card per team: KDC+'s ready-made role that opens just that section. */}
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {SECTIONS.map((s) => {
          const role = roles.find((r) => !r.own && r.permissions.length === 1 && r.permissions[0] === s.slug)
          return role ? (
            <Panel key={s.slug} title={`${s.label} team`} description={`${count(role.employees)} ${role.employees === 1 ? 'employee' : 'employees'}`}>
              <p className="mb-3 text-body-sm text-ink-500">Opens {s.what}.</p>
              <Button variant="secondary" size="sm" onClick={() => employeeForm(undefined, role)}><UserPlus />Add to {s.label} team</Button>
            </Panel>
          ) : null
        })}
      </div>
      <Panel flush>
        <SimpleTable
          rows={data?.employees ?? null}
          columns={employeeColumns}
          rowKey={(e) => String(e.id)}
          loading={loading}
          error={error}
          onRetry={reload}
          caption="Employees"
          actions={(e) =>
            e.manageable ? (
              <div className="flex justify-end gap-1">
                {e.status === 'pending' ? <Button variant="ghost" size="sm" onClick={() => resend(e)}><Send />Resend invite</Button> : null}
                <Button variant="ghost" size="sm" onClick={() => employeeForm(e)}><Pencil />Edit</Button>
                {e.status === 'blocked' ? <Button variant="ghost" size="sm" onClick={() => fire(() => enableHospitalEmployee(e.id), 'Employee enabled', reload)}><Power />Enable</Button> : <Button variant="ghost" size="sm" onClick={() => disable(e)}><Power />Disable</Button>}
              </div>
            ) : <span className="block text-right text-caption text-ink-400">Ask KDC+ to change</span>
          }
        />
      </Panel>
      </>
      ) : (
      <Panel flush>
        <SimpleTable
          rows={data?.roles ?? null}
          columns={roleColumns}
          rowKey={(r) => String(r.id)}
          loading={loading}
          error={error}
          onRetry={reload}
          emptyTitle="No roles yet"
          caption="Roles"
          actions={(r) => (
            <div className="flex items-center justify-end gap-1">
              <Button variant="ghost" size="sm" aria-label={`Create a ${r.name} employee`} onClick={() => employeeForm(undefined, r)}><UserPlus />Create employee</Button>
              {r.own ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => roleForm(r)}><Pencil />Edit</Button>
                  <Button variant="ghost" size="sm" onClick={() => removeRole(r)}><Trash2 />Delete</Button>
                </>
              ) : <span className="text-caption text-ink-400">Ready-made</span>}
            </div>
          )}
        />
      </Panel>
      )}
    </>
  )
}
