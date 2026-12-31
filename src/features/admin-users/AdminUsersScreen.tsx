'use client'
import { LIVE } from '@/lib/api/config'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ExternalLink, Hospital, Pencil, Plus, Power, RotateCcw, Save, Send, ShieldCheck, SlidersHorizontal, Trash2, UserPlus } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { EmptyState, ErrorState, PageHeader, Panel, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { dateTime } from '@/lib/format'
import { ROLE_GROUPS, roleGroup, roleLabel, roleOptions } from '@/lib/access'
import { opts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { cn } from '@/lib/utils'
import { canCustomiseAccess, createHospital, createRole, deleteAdminUser, deleteRole, getPermissionCatalog, getRoleCounts, listAdminUsers, listRoles, saveRolePermissions, setAdminStatus, updateRole, type NewHospital } from '@/services/adminUsers.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { AdminUser, Role } from '@/types'
import { AccessMatrix } from './AccessMatrix'
import { AccessBadge, disableAdmin, resendInvitation } from './shared'

const page = (u: AdminUser, tab?: 'access') => `/admin-users/${encodeURIComponent(u.id)}${tab ? `?tab=${tab}` : ''}`

export function AdminUsersScreen() {
  const router = useRouter()
  const [signal, reload] = useReloader()
  // Outlives the roles panel's remount on reload, so saving keeps the role you were editing open.
  const [roleId, setRoleId] = useState<Role['id'] | ''>('')
  const { data: roles, error: rolesError, reload: reloadRoles } = useResource(listRoles, String(signal))
  const { data: superAdmin } = useResource(canCustomiseAccess)

  if (rolesError) return <Panel><ErrorState message={rolesError} onRetry={reloadRoles} /></Panel>
  if (!roles) return <Skeleton className="h-96 rounded-card" />

  const roleName = (id: string) => {
    const role = roles.find((r) => r.id === id)
    return role ? roleLabel(role) : id
  }
  const filters: FilterDef[] = [
    { key: 'roleId', label: 'Roles', options: roleOptions(roles) },
    { key: 'status', label: 'Statuses', options: opts(['active', 'invited', 'disabled']) },
  ]

  const newHospital = () =>
    openForm<NewHospital>({
      title: 'New hospital',
      description: 'Creates the hospital and its manager’s login. They can sign in straight away.',
      fields: [
        { name: 'hospital', label: 'Hospital name', required: true, full: true, placeholder: 'CareWell Hospital' },
        { name: 'name', label: 'Manager name', required: true, full: true },
        { name: 'mobile', label: 'User ID (mobile number)', type: 'tel', required: true, placeholder: '98765 43210', hint: 'They sign in with this number.' },
        { name: 'password', label: 'Password', required: true, hint: 'At least 8 characters. They choose their own at first sign-in.', validate: (v) => (String(v).length < 8 ? 'At least 8 characters.' : undefined) },
        { name: 'email', label: 'Email ID', type: 'email', required: true, full: true, hint: 'Sign-in codes are emailed here, so it must be a real inbox.' },
      ],
      submitLabel: 'Create hospital',
      onSubmit: async (v) => {
        await act(() => createHospital(v), (u) => `${v.hospital} created. ${u.name} signs in with ${u.mobile} and the password you set.`)
        reload()
      },
    })

  const columns: Column<AdminUser>[] = [
    { key: 'name', header: 'Name', sortable: true, cell: (u) => <PersonCell name={u.name} sub={u.email} />, csv: (u) => u.name },
    { key: 'roleId', header: 'Role', sortable: !LIVE, cell: (u) => roleName(u.roleId), csv: (u) => roleName(u.roleId) },
    { key: 'accessSource', header: 'Access', hideBelow: 'md', cell: (u) => <AccessBadge source={u.accessSource} superAdmin={roles.find((r) => r.id === u.roleId)?.system} />, csv: (u) => (u.accessSource === 'custom' ? 'Custom access' : 'Same as role') },
    { key: 'mobile', header: 'Mobile', hideBelow: 'lg', cell: (u) => <span className="tnum whitespace-nowrap">{u.mobile}</span>, csv: (u) => u.mobile },
    { key: 'twoFactor', header: 'Email code', hideBelow: 'md', cell: (u) => (u.twoFactor ? <StatusBadge label="On" tone="success" /> : <StatusBadge label="Off" tone="neutral" />), csv: (u) => (u.twoFactor ? 'On' : 'Off') },
    { key: 'lastLoginAt', header: 'Last login', sortable: true, hideBelow: 'lg', cell: (u) => <span className="whitespace-nowrap">{dateTime(u.lastLoginAt)}</span>, csv: (u) => dateTime(u.lastLoginAt) },
    { key: 'status', header: 'Status', sortable: !LIVE, cell: (u) => <StatusBadge status={u.status} />, csv: (u) => u.status },
  ]

  // Inviting, editing, enabling and disabling admins are admin_users.edit's (custom access: admin_users.view, checked again on the server).
  const canEdit = can('admin_users.edit')
  const actions = (u: AdminUser): RowAction[] => [
    // One page shows and edits everything about them.
    { label: canEdit ? 'Edit' : 'Open', icon: canEdit ? Pencil : ExternalLink, onSelect: () => router.push(page(u)) },
    { label: 'Access', icon: SlidersHorizontal, onSelect: () => router.push(page(u, 'access')) },
    ...(!canEdit ? [] : [
    ...(u.status === 'invited' ? [{ label: 'Resend invite', icon: Send, onSelect: () => resendInvitation(u, reload) }] : []),
    u.status === 'disabled' ? { label: 'Enable', icon: Power, onSelect: () => fire(() => setAdminStatus(u.id, 'active'), 'Admin enabled', reload) } : { label: 'Disable', icon: Power, onSelect: () => disableAdmin(u, reload) },
    ]),
    ...(LIVE || !canEdit ? [] : [{ label: 'Remove', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Remove ${u.name}?`, confirmLabel: 'Remove', destructive: true, onConfirm: async () => { await act(() => deleteAdminUser(u.id), 'Admin removed'); reload() } }) }]),
  ]

  return (
    <>
      <PageHeader title="Admin users & roles" description="Everyone who can sign in here, and what each role can open." actions={superAdmin ? <><Button variant="secondary" onClick={newHospital}><Hospital />New hospital</Button><Button asChild><Link href="/admin-users/new"><UserPlus />Create user</Link></Button></> : undefined} />
      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="roles">Roles & permissions</TabsTrigger>
        </TabsList>
        <TabsContent value="users"><DataTable fetcher={listAdminUsers} columns={columns} onRowClick={(u) => router.push(page(u))} rowKey={(u) => u.id} filters={filters} searchPlaceholder="Search name or email" actions={actions} reloadSignal={signal} defaultSort={{ key: 'name', dir: 'asc' }} exportName="kdc-admin-users" emptyTitle="No admin users" /></TabsContent>
        <TabsContent value="roles"><RolesPanel key={signal} mayCreateUsers={Boolean(superAdmin)} roles={roles} onChanged={reload} activeId={roleId} setActiveId={setRoleId} /></TabsContent>
      </Tabs>
    </>
  )
}

/** Name and description; the ticks are in the role's matrix. */
const editRole = (role: Role, onChanged: () => void) =>
  openForm<{ name: string; description: string }>({
    title: `Edit ${role.name}`,
    fields: [
      { name: 'name', label: 'Role name', required: true, full: true },
      { name: 'description', label: 'Description', type: 'textarea', full: true, hint: 'What it can open is ticked in the table beside the list.' },
    ],
    initial: { name: role.name, description: role.description },
    submitLabel: 'Save changes',
    onSubmit: async (v) => { await act(() => updateRole(role.id, v.name, v.description), 'Role updated'); onChanged() },
  })

function RolesPanel({ mayCreateUsers, roles, onChanged, activeId, setActiveId }: { mayCreateUsers: boolean; roles: Role[]; onChanged: () => void; activeId: Role['id'] | ''; setActiveId: (id: Role['id']) => void }) {
  const counts = useResource(getRoleCounts)
  const active = roles.find((r) => r.id === activeId) ?? roles[0]

  const addRole = () =>
    openForm<{ name: string; description: string }>({
      title: 'New role',
      description: 'It opens next, so you can tick what it allows.',
      fields: [
        { name: 'name', label: 'Role name', required: true, full: true },
        { name: 'description', label: 'Description', type: 'textarea', required: true, full: true },
      ],
      submitLabel: 'Create role',
      onSubmit: async (v) => { setActiveId((await act(() => createRole(v.name, v.description), 'Role created. Now tick what it allows and save.')).id); onChanged() },
    })

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[380px_minmax(0,1fr)]">
      <Panel title="Roles" flush actions={can('admin_users.edit') ? <Button variant="ghost" size="sm" onClick={addRole}><Plus />New</Button> : undefined}>
        <div className="p-2">
        {ROLE_GROUPS.map((group) => {
          const list = roles.filter((r) => roleGroup(r) === group)
          return list.length ? (
        <section key={group} className="mb-2">
        <h3 className="px-3 pt-2 pb-1 text-caption font-semibold text-ink-400">{group}</h3>
        <ul>
          {list.map((r) => (
            <li key={r.id} className={cn('flex items-center rounded-[10px]', r.id === active?.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
              <button type="button" onClick={() => setActiveId(r.id)} aria-current={r.id === active?.id} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-3 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-medium text-ink-800">{roleLabel(r)}</span>
                  <span className="tnum block text-caption text-ink-400">{counts.data?.[r.id] ?? 0} users</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        </section>
          ) : null
        })}
        </div>
      </Panel>
      {active ? <PermissionMatrix key={active.id} mayCreateUsers={mayCreateUsers} role={active} onChanged={onChanged} /> : <Panel><EmptyState title="No roles" /></Panel>}
    </div>
  )
}

function PermissionMatrix({ mayCreateUsers, role, onChanged }: { mayCreateUsers: boolean; role: Role; onChanged: () => void }) {
  const catalog = useResource(getPermissionCatalog)
  const saved = new Set(role.slugs ?? [])
  const [draft, setDraft] = useState(saved)
  const dirty = draft.size !== saved.size || [...draft].some((s) => !saved.has(s))
  const locked = Boolean(role.system)
  const readOnly = locked || !can('admin_users.edit')

  return (
    <Panel
      title={role.name}
      description={role.description}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {mayCreateUsers ? <Button asChild variant="secondary" size="sm"><Link href={`/admin-users/new?role=${encodeURIComponent(role.id)}`}><UserPlus />Add user</Link></Button> : null}
          {locked ? <StatusBadge label="Can’t be changed" tone="neutral" /> : readOnly ? null : <>
          <Button variant="ghost" size="sm" onClick={() => editRole(role, onChanged)}><Pencil />Edit details</Button>
          <Button variant="destructive-soft" size="sm" onClick={() => confirmAction({ title: `Remove ${role.name}?`, confirmLabel: 'Remove role', destructive: true, onConfirm: async () => { await act(() => deleteRole(role.id), 'Role removed'); onChanged() } })}><Trash2 />Remove role</Button>
          </>}
        </div>
      }
    >
      {catalog.error ? <ErrorState message={catalog.error} onRetry={catalog.reload} /> : !catalog.data ? <Skeleton className="h-64 rounded-card" /> : (
        <AccessMatrix catalog={catalog.data} value={draft} baseline={saved} onChange={readOnly ? undefined : setDraft} readOnly={readOnly} />
      )}
      {!readOnly ? (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" disabled={!dirty} onClick={() => setDraft(saved)}><RotateCcw />Discard</Button>
          <Button disabled={!dirty} onClick={() => fire(() => saveRolePermissions(role.id, [...draft]), 'Permissions saved', onChanged)}><Save />Save permissions</Button>
        </div>
      ) : locked ? <p className="mt-3 flex items-center gap-1.5 text-caption text-ink-400"><ShieldCheck className="size-3.5" />System roles always have full access.</p> : null}
    </Panel>
  )
}
