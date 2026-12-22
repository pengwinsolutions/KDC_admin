'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowLeft, Info, Lock, Power, RotateCcw, Save, Send, ShieldCheck, Undo2 } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { accessDiff, isHospitalLogin, offeredRoles, permissionLabel, roleLabel } from '@/lib/access'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { canCustomiseAccess, getAdminAccess, getAdminUser, getPermissionCatalog, listRoles, resetAdminAccess, setAdminAccess, setAdminStatus, updateAdminUser } from '@/services/adminUsers.service'
import { can, useSessionStore } from '@/store/session.store'
import { confirmAction } from '@/store/overlay.store'
import type { AdminAccess, AdminUser, PermissionModuleDef, Role } from '@/types'
import { usePatientUrl } from '../patients/shared'
import { AccessMatrix } from './AccessMatrix'
import { AccessBadge, disableAdmin, resendInvitation } from './shared'

type Tab = 'profile' | 'access'
const DISCARD = 'Discard your unsaved changes?'

/** /admin-users/[id]: one KDC+ team member's profile and access. `?tab=access` opens the access matrix. */
export function AdminUserScreen({ id }: { id: string }) {
  const url = usePatientUrl()
  const tab: Tab = url.get('tab') === 'access' ? 'access' : 'profile'
  const fetcher = useCallback(() => Promise.all([getAdminUser(id), listRoles(), getAdminAccess(id), getPermissionCatalog(), canCustomiseAccess()]), [id])
  const res = useResource(fetcher, id)
  const me = useSessionStore((s) => s.session?.email)
  const [dirty, setDirty] = useState<Record<Tab, boolean>>({ profile: false, access: false })
  const anyDirty = dirty.profile || dirty.access
  const markProfile = useCallback((d: boolean) => setDirty((x) => (x.profile === d ? x : { ...x, profile: d })), [])
  const markAccess = useCallback((d: boolean) => setDirty((x) => (x.access === d ? x : { ...x, access: d })), [])

  useEffect(() => {
    if (!anyDirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [anyDirty])

  const setTab = (t: string) => {
    if (dirty[tab] && !window.confirm(DISCARD)) return
    setDirty((x) => ({ ...x, [tab]: false }))
    url.set({ tab: t === 'profile' ? null : t })
  }
  const leave = (e: React.MouseEvent) => {
    if (anyDirty && !window.confirm(DISCARD)) e.preventDefault()
  }

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  const [user, roles, access, catalog, superAdmin] = res.data
  const canEdit = can('admin_users.edit')
  const mayChangeEmail = canEdit && superAdmin && user.email !== me

  return (
    <>
      <Link href="/admin-users" onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        Admin users &amp; roles
      </Link>
      <PageHeader
        title={user.name}
        description={`${user.email}${access.roles.length ? ` · ${access.roles.map((r) => r.name).join(', ')}` : ''}`}
        actions={
          <>
            <StatusBadge status={user.status} />
            <AccessBadge source={access.source} superAdmin={access.superAdmin} />
            {canEdit && user.status === 'invited' ? <Button variant="secondary" size="sm" onClick={() => resendInvitation(user, res.reload)}><Send />Resend invite</Button> : null}
            {canEdit ? <StatusAction user={user} onChanged={res.reload} /> : null}
          </>
        }
      />
      <Tabs value={tab} onValueChange={setTab} activationMode="manual">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="access">Access</TabsTrigger>
        </TabsList>
        <TabsContent value="profile">
          <ProfileSection key={`${user.id}:${user.roleId}:${user.name}:${user.email}:${user.mobile}:${user.hospital}:${user.twoFactor}`} user={user} roles={roles} access={access} readOnly={!canEdit} mayChangeEmail={mayChangeEmail} onDirty={markProfile} onSaved={res.reload} />
        </TabsContent>
        <TabsContent value="access">
          <AccessSection key={`${access.source}:${access.permissions.join()}`} userId={user.id} name={user.name} access={access} catalog={catalog} onDirty={markAccess} onSaved={res.reload} />
        </TabsContent>
      </Tabs>
    </>
  )
}

function StatusAction({ user, onChanged }: { user: AdminUser; onChanged: () => void }) {
  if (user.status === 'disabled') return <Button variant="secondary" size="sm" onClick={() => fire(() => setAdminStatus(user.id, 'active'), 'Admin enabled', onChanged)}><Power />Enable</Button>
  return (
    <Button
      variant="destructive-soft"
      size="sm"
      onClick={() => disableAdmin(user, onChanged)}
    >
      <Power />Disable
    </Button>
  )
}

// ------------------------------------------------------------------ profile

interface ProfileValues {
  name: string
  email: string
  mobile: string
  roleId: string
  hospital: string
  renameHospital: boolean
  twoFactor: boolean
}

function ProfileSection({ user, roles, access, readOnly, mayChangeEmail, onDirty, onSaved }: { user: AdminUser; roles: Role[]; access: AdminAccess; readOnly: boolean; mayChangeEmail: boolean; onDirty: (d: boolean) => void; onSaved: () => void }) {
  const initial = useMemo<ProfileValues>(() => ({ name: user.name, email: user.email, mobile: user.mobile, roleId: user.roleId, hospital: user.hospital ?? '', renameHospital: false, twoFactor: user.twoFactor }), [user])
  const [v, setV] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = (Object.keys(initial) as (keyof ProfileValues)[]).some((k) => v[k] !== initial[k])
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])
  const forHospital = Boolean(user.hospital) || (access.source === 'custom' && isHospitalLogin(access.permissions)) || isHospitalLogin(roles.find((r) => r.id === v.roleId)?.slugs ?? [])
  const set = <K extends keyof ProfileValues>(k: K, value: ProfileValues[K]) => {
    setV((x) => ({ ...x, [k]: value }))
    setError(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!dirty || busy || readOnly) return
    if (v.name.trim().length < 2) return setError('The name needs at least 2 characters.')
    if (forHospital && v.hospital.trim().length < 2) return setError('Enter the hospital’s name.')
    setBusy(true)
    try {
      await updateAdminUser(user.id, { name: v.name.trim(), email: v.email.trim() !== initial.email ? v.email : undefined, mobile: v.mobile.trim(), roleId: v.roleId !== initial.roleId ? v.roleId : undefined, hospital: v.hospital !== initial.hospital ? v.hospital : undefined, renameHospital: v.renameHospital, twoFactor: v.twoFactor !== initial.twoFactor ? v.twoFactor : undefined })
      toast.success('Profile saved')
      onDirty(false)
      onSaved()
    } catch (err) {
      const message = err instanceof ApiError ? (Object.values(err.fields)[0]?.[0] ?? err.message) : errorText(err)
      setError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        {readOnly ? <p className="flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />Editing needs the Admin users edit permission.</p> : null}
        {error ? <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{error}</p> : null}
        <Panel title="Profile">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="admin-name">Full name</Label>
              <Input id="admin-name" value={v.name} maxLength={120} onChange={(e) => set('name', e.target.value)} disabled={readOnly || busy} />
            </div>
            <div>
              <Label htmlFor="admin-email">Work email {mayChangeEmail ? null : <Lock className="ml-1 inline size-3 text-ink-300" aria-label="Read-only" />}</Label>
              <Input id="admin-email" type="email" autoComplete="off" value={v.email} maxLength={254} onChange={(e) => set('email', e.target.value)} disabled={!mayChangeEmail || busy} />
              <p className="mt-1 text-caption text-ink-400">{mayChangeEmail ? 'Sign-in codes go here. Changing it signs them out.' : 'Sign-in codes go here. Only another Super Admin can change it.'}</p>
            </div>
            <div>
              <Label htmlFor="admin-mobile">Mobile</Label>
              <Input id="admin-mobile" type="tel" inputMode="tel" className="tnum" value={v.mobile} maxLength={14} onChange={(e) => set('mobile', e.target.value)} disabled={readOnly || busy} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="admin-role">Role</Label>
              <Select id="admin-role" value={v.roleId} onValueChange={(x) => set('roleId', x)} options={offeredRoles(roles, initial.roleId).map((r) => ({ value: r.id, label: roleLabel(r) }))} ariaLabel="Role" disabled={readOnly || busy} />
              <p className="mt-1 text-caption text-ink-400">With custom access, the role is kept for reference and for “Reset to role defaults”.</p>
            </div>
            {forHospital ? (
              <div className="sm:col-span-2">
                <Label htmlFor="admin-hospital">Hospital name <span className="text-critical-600">*</span></Label>
                <Input id="admin-hospital" value={v.hospital} maxLength={160} autoComplete="off" placeholder="CareWell Hospital" onChange={(e) => set('hospital', e.target.value)} disabled={readOnly || busy} />
                <p className="mt-1 text-caption text-ink-400">It sees only the doctors this hospital’s logins add. Logins with the same hospital name share its doctors, so spell it the same for every team.</p>
                {user.hospital && v.hospital.trim() && v.hospital.trim() !== user.hospital ? (
                  <label className="mt-2 flex items-center justify-between gap-3 rounded-chip bg-caution-50 px-3 py-2">
                    <span>
                      <span className="block text-body-sm font-medium text-ink-800">Rename the whole hospital</span>
                      <span className="block text-caption text-ink-500">{v.renameHospital ? `All of ${user.hospital}’s logins, roles and doctors get the new name.` : `Off: only this login moves to ${v.hospital.trim()}. Its doctors and roles stay with ${user.hospital}.`}</span>
                    </span>
                    <Switch checked={v.renameHospital} onCheckedChange={(c) => set('renameHospital', c)} disabled={readOnly || busy} aria-label="Rename the whole hospital" />
                  </label>
                ) : null}
              </div>
            ) : null}
            <label className="flex items-center justify-between gap-3 rounded-chip bg-ink-50/60 px-3 py-2 sm:col-span-2">
              <span>
                <span className="block text-body-sm font-medium text-ink-800">Two-step sign-in (email code)</span>
                <span className="block text-caption text-ink-400">Only a Super Admin, or the admin themself, can turn it off.</span>
              </span>
              <Switch checked={v.twoFactor} onCheckedChange={(c) => set('twoFactor', c)} disabled={readOnly || busy} aria-label="Two-step sign-in" />
            </label>
          </div>
        </Panel>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <Panel title="Account">
          <KV items={[['Status', <StatusBadge key="s" status={user.status} />], ['Last login', dateTime(user.lastLoginAt)], ['Two-step sign-in', user.twoFactor ? 'On' : 'Off']]} />
          {user.status === 'invited' ? (
            <p className="mt-3 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">
              Invitation pending: they haven’t set a password yet. They activate the account on the sign-in page with “Forgot password, or new here?” and {user.email}, which emails them a code.
            </p>
          ) : null}
        </Panel>
        <p className="flex gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500"><Info className="mt-0.5 size-3.5 shrink-0" />Every change is recorded in the audit log with your name.</p>
      </aside>
      {!readOnly ? (
        <SaveBar dirty={dirty} className="lg:col-span-2">
          <Button type="button" variant="secondary" disabled={!dirty || busy} onClick={() => setV(initial)}><Undo2 />Discard</Button>
          <Button type="submit" disabled={!dirty || busy}><Save />{busy ? 'Saving…' : 'Save profile'}</Button>
        </SaveBar>
      ) : null}
    </form>
  )
}

function SaveBar({ dirty, summary, className, children }: { dirty: boolean; summary?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={`sticky bottom-0 z-20 rounded-card bg-white/95 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur ${className ?? ''}`}>
      <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
        <span className="mr-auto text-caption text-ink-400">{summary ?? (dirty ? 'Unsaved changes' : 'No changes')}</span>
        {children}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------- access

function AccessSection({ userId, name, access, catalog, onDirty, onSaved }: { userId: string; name: string; access: AdminAccess; catalog: PermissionModuleDef[]; onDirty: (d: boolean) => void; onSaved: () => void }) {
  const saved = useMemo(() => new Set(access.permissions), [access.permissions])
  const roleDefaults = useMemo(() => new Set(access.rolePermissions), [access.rolePermissions])
  const [draft, setDraft] = useState<Set<string>>(saved)
  const [busy, setBusy] = useState(false)
  const { added, removed } = accessDiff(saved, draft)
  const dirty = added.length + removed.length > 0
  const editable = access.editable
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  // Slugs the backend knows but the matrix doesn't show are kept as they are.
  const shown = useMemo(() => new Set(catalog.flatMap((m) => [...Object.values(m.grid), ...m.extras.map((e) => e.slug)])), [catalog])
  const hidden = access.permissions.filter((s) => !shown.has(s))

  const list = (slugs: string[]) => {
    const names = slugs.map((s) => permissionLabel(s, catalog))
    return names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ')
  }

  const save = () => {
    const next = [...new Set([...draft, ...hidden])].sort()
    const parts = [added.length ? `Adds ${added.length}: ${list(added)}.` : '', removed.length ? `Removes ${removed.length}: ${list(removed)}.` : ''].filter(Boolean)
    confirmAction({
      title: `Save custom access for ${name}?`,
      description: `${parts.join(' ')} ${next.length === 0 ? 'With nothing ticked they can sign in but open no page. ' : ''}It applies from their next click, without signing out. Their role stays assigned; “Reset to role defaults” brings it back.`,
      confirmLabel: `Save access (+${added.length} / −${removed.length})`,
      destructive: next.length === 0,
      onConfirm: async () => {
        setBusy(true)
        try {
          await act(() => setAdminAccess(userId, next), 'Access saved')
          onDirty(false)
          onSaved()
        } finally {
          setBusy(false)
        }
      },
    })
  }

  const reset = () => {
    const diff = accessDiff(saved, roleDefaults)
    confirmAction({
      title: `Reset ${name} to role defaults?`,
      description: `Their access becomes what ${access.roles.map((r) => r.name).join(', ') || 'their role'} grants (+${diff.added.length} / −${diff.removed.length}). The hand-picked set is discarded.`,
      confirmLabel: 'Reset to role defaults',
      onConfirm: async () => {
        await act(() => resetAdminAccess(userId), 'Access reset to role defaults')
        onDirty(false)
        onSaved()
      },
    })
  }

  return (
    <div className="space-y-4">
      <Panel
        title="Access"
        description={access.source === 'custom' ? 'Hand-picked by a Super Admin: used instead of the role’s permissions.' : `From ${access.roles.map((r) => r.name).join(', ') || 'their role'}.${editable ? ' Tick or untick to give this person custom access.' : ''}`}
        actions={
          <>
            <AccessBadge source={access.source} superAdmin={access.superAdmin} />
            {editable && access.source === 'custom' ? <Button variant="secondary" size="sm" disabled={busy} onClick={reset}><RotateCcw />Reset to role defaults</Button> : null}
          </>
        }
      >
        {!editable ? (
          <p className="mb-3 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">
            {access.superAdmin ? <ShieldCheck className="size-4" /> : <Lock className="size-4" />}
            {access.readOnlyReason ?? 'Read-only'}
          </p>
        ) : null}
        <AccessMatrix catalog={catalog} value={draft} baseline={saved} onChange={editable ? setDraft : undefined} readOnly={!editable || busy} />
        {access.source === 'custom' ? (
          <p className="mt-3 text-caption text-ink-400">
            Compared with role defaults: {(() => { const d = accessDiff(roleDefaults, saved); return `+${d.added.length} / −${d.removed.length}` })()}.
          </p>
        ) : null}
      </Panel>
      {editable ? (
        <SaveBar
          dirty={dirty}
          summary={dirty ? <span><span className="font-medium text-vital-700">+{added.length}</span> / <span className="font-medium text-critical-700">−{removed.length}</span> unsaved {added.length + removed.length === 1 ? 'change' : 'changes'}</span> : undefined}
        >
          <Button variant="secondary" disabled={!dirty || busy} onClick={() => setDraft(saved)}><Undo2 />Discard</Button>
          <Button disabled={!dirty || busy} onClick={save}><Save />{busy ? 'Saving…' : 'Save access'}</Button>
        </SaveBar>
      ) : null}
    </div>
  )
}
