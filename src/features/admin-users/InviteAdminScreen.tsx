'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Info, Send, SlidersHorizontal, UserPlus } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { visibleNav } from '@/components/layout/nav'
import { NoAccess } from '@/components/layout/no-access'
import { useResource } from '@/hooks/useResource'
import { accessDiff, isHospitalLogin, roleOptions } from '@/lib/access'
import { ApiError, errorText } from '@/lib/api/errors'
import { canCustomiseAccess, getPermissionCatalog, inviteAdminUser, listRoles } from '@/services/adminUsers.service'
import { can } from '@/store/session.store'
import type { PermissionModuleDef, Role } from '@/types'
import { AccessMatrix } from './AccessMatrix'
import { showInvitation } from './shared'

const loadAll = () => Promise.all([listRoles(), canCustomiseAccess(), getPermissionCatalog().catch(() => [] as PermissionModuleDef[])])

/** /admin-users/new: create a login for any role, with a password now or by emailed invitation; a Super Admin can start them with custom access. */
/** Super Admins only (the server refuses anyone else); pharmacy and hospital managers add employees on their team pages. */
export function InviteAdminScreen() {
  if (!can('admin_users.edit')) return <NoAccess what="creating admin users" home="/dashboard" hint="Creating users needs edit access to Admin users." />
  return <InviteAdminForm />
}

function InviteAdminForm() {
  const res = useResource(loadAll)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  const [roles, superAdmin, catalog] = res.data
  if (!superAdmin) return <NoAccess what="creating admin users" home="/dashboard" hint="Only a Super Admin can create admin users." />
  return <InviteForm roles={roles} superAdmin={superAdmin} mayCustomise={superAdmin && catalog.length > 0} catalog={catalog} />
}

type Errors = Partial<Record<'name' | 'email' | 'mobile' | 'password' | 'roleId' | 'hospital' | 'permissions', string>>

function InviteForm({ roles, superAdmin, mayCustomise, catalog }: { roles: Role[]; superAdmin: boolean; mayCustomise: boolean; catalog: PermissionModuleDef[] }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [method, setMethod] = useState<'password' | 'invite'>('password')
  const [password, setPassword] = useState('')
  const asked = useSearchParams().get('role')
  const startRole = roles.find((r) => r.id === asked)
  const [roleId, setRoleId] = useState(startRole?.id ?? '')
  const [hospital, setHospital] = useState(startRole?.hospital ?? '')
  const [twoFactor, setTwoFactor] = useState(true)
  const [customise, setCustomise] = useState(false)
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const creating = method === 'password'
  const role = roles.find((r) => r.id === roleId)
  const roleDefaults = useMemo(() => new Set(role?.slugs ?? []), [role])
  const superAdminRole = role?.system === true
  // Until they change something, the matrix follows the chosen role.
  const access = picked ?? roleDefaults
  const diff = accessDiff(roleDefaults, access)
  const custom = mayCustomise && customise && !superAdminRole
  const forHospital = isHospitalLogin(custom ? access : roleDefaults)
  const dirty = !done && Boolean(name || email || mobile || password || roleId !== (startRole?.id ?? '') || picked)

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const fixed = (k: keyof Errors) => setErrors((x) => ({ ...x, [k]: undefined }))

  // A hospital's own role is only for that hospital's logins, so its name is filled in.
  const chooseRole = (id: string) => {
    setRoleId(id)
    fixed('roleId')
    const own = roles.find((r) => r.id === id)?.hospital
    if (own) setHospital(own)
  }

  const leave = (e?: React.MouseEvent) => {
    if (dirty && !window.confirm('Discard this new user?')) {
      e?.preventDefault()
      return false
    }
    return true
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (busy) return
    const problems: Errors = {}
    if (name.trim().length < 2) problems.name = 'At least 2 characters.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) problems.email = 'Enter a valid email.'
    if ((creating || mobile.trim()) && !/^[6-9]\d{9}$/.test(mobile.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''))) problems.mobile = creating ? 'Enter a 10-digit Indian mobile number.' : 'A 10-digit Indian mobile number, or leave it empty.'
    if (creating && password.length < 8) problems.password = 'At least 8 characters.'
    if (!roleId) problems.roleId = 'Choose a role.'
    if (forHospital && hospital.trim().length < 2) problems.hospital = 'Enter the hospital’s name.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    setBusy(true)
    try {
      const created = await inviteAdminUser({ name: name.trim(), email: email.trim().toLowerCase(), mobile: mobile.trim(), roleId, twoFactor: twoFactor || !superAdmin, ...(forHospital ? { hospital: hospital.trim() } : {}), ...(custom ? { permissions: [...access].sort() } : {}), ...(creating ? { password } : {}) })
      setDone(true)
      if (created.invitation) showInvitation(created.invitation, created.email, `Admin invited${custom ? ' with custom access' : ''}. `)
      else toast.success(`${created.name} created. They sign in with ${created.mobile} and the password you set.`)
      router.push(`/admin-users/${encodeURIComponent(created.id)}${custom ? '?tab=access' : ''}`)
    } catch (e) {
      const fields: Errors = {}
      if (e instanceof ApiError) for (const [k, m] of Object.entries(e.fields)) if (m?.[0]) fields[(k === 'roleIds' ? 'roleId' : k) as keyof Errors] = m[0]
      if (e instanceof ApiError && e.status === 409) fields[/mobile/i.test(e.message) ? 'mobile' : 'email'] = e.message
      setErrors(fields)
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const err = (k: keyof Errors) => (errors[k] ? <p className="mt-1 text-caption text-critical-700">{errors[k]}</p> : null)

  return (
    <form onSubmit={submit} noValidate>
      <Link href="/admin-users" onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        Admin users &amp; roles
      </Link>
      <PageHeader title="Create user" description="Choose their role first. It decides what they can open." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="1. Role and sign-in">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="invite-role">Role <span className="text-critical-600">*</span></Label>
                <Select id="invite-role" value={roleId} onValueChange={chooseRole} options={roleOptions(roles)} placeholder="Choose a role" ariaLabel="Role" invalid={Boolean(errors.roleId)} disabled={busy} />
                {errors.roleId ? err('roleId') : <p className="mt-1 text-caption text-ink-400">{role?.description ?? 'Pick the smallest role that covers their job. Super Admin and Admin open almost everything.'}</p>}
              </div>
              {forHospital ? (
                <div className="sm:col-span-2">
                  <Label htmlFor="invite-hospital">Hospital name <span className="text-critical-600">*</span></Label>
                  <Input id="invite-hospital" value={hospital} maxLength={160} autoComplete="off" placeholder="CareWell Hospital" onChange={(e) => { setHospital(e.target.value); fixed('hospital') }} aria-invalid={Boolean(errors.hospital)} disabled={busy} />
                  {errors.hospital ? err('hospital') : <p className="mt-1 text-caption text-ink-400">It sees only the doctors this hospital’s logins add. Logins with the same hospital name share its doctors, so spell it the same for every team.</p>}
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <Label htmlFor="invite-method">How they get in</Label>
                <Select id="invite-method" value={method} onValueChange={(v) => setMethod(v as typeof method)} options={[{ value: 'password', label: 'Create now with a user ID and password' }, { value: 'invite', label: 'Email an invitation (they set their own password)' }]} ariaLabel="How they get in" disabled={busy} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="invite-name">Full name <span className="text-critical-600">*</span></Label>
                <Input id="invite-name" value={name} maxLength={120} autoComplete="off" onChange={(e) => { setName(e.target.value); fixed('name') }} aria-invalid={Boolean(errors.name)} disabled={busy} />
                {err('name')}
              </div>
              <div>
                <Label htmlFor="invite-email">Email ID <span className="text-critical-600">*</span></Label>
                <Input id="invite-email" type="email" inputMode="email" value={email} maxLength={191} autoComplete="off" onChange={(e) => { setEmail(e.target.value); fixed('email') }} aria-invalid={Boolean(errors.email)} disabled={busy} />
                {errors.email ? err('email') : creating ? <p className="mt-1 text-caption text-ink-400">Sign-in codes are emailed here, so it must be a real inbox.</p> : null}
              </div>
              <div>
                <Label htmlFor="invite-mobile">{creating ? <>User ID (mobile number) <span className="text-critical-600">*</span></> : 'Mobile'}</Label>
                <Input id="invite-mobile" type="tel" inputMode="tel" className="tnum" placeholder="+91 98765 43210" value={mobile} maxLength={16} onChange={(e) => { setMobile(e.target.value); fixed('mobile') }} aria-invalid={Boolean(errors.mobile)} disabled={busy} />
                {errors.mobile ? err('mobile') : creating ? <p className="mt-1 text-caption text-ink-400">They sign in with this number.</p> : null}
              </div>
              {creating ? (
                <div className="sm:col-span-2">
                  <Label htmlFor="invite-password">Password <span className="text-critical-600">*</span></Label>
                  <Input id="invite-password" value={password} maxLength={128} autoComplete="off" onChange={(e) => { setPassword(e.target.value); fixed('password') }} aria-invalid={Boolean(errors.password)} disabled={busy} />
                  {errors.password ? err('password') : <p className="mt-1 text-caption text-ink-400">At least 8 characters. Share it with them; they choose their own at first sign-in.</p>}
                </div>
              ) : null}
              <label className="flex items-center justify-between gap-3 rounded-chip bg-ink-50/60 px-3 py-2 sm:col-span-2">
                <span>
                  <span className="block text-body-sm font-medium text-ink-800">Two-step sign-in (email code)</span>
                  <span className="block text-caption text-ink-400">A code is emailed at every sign-in. {superAdmin ? 'Only a Super Admin can turn it off.' : 'Only a Super Admin can turn it off, so it stays on.'}</span>
                </span>
                <Switch checked={twoFactor || !superAdmin} onCheckedChange={setTwoFactor} disabled={busy || !superAdmin} aria-label="Two-step sign-in" />
              </label>
            </div>
          </Panel>

          {mayCustomise ? (
            <Panel
              title="2. Access (optional)"
              description={superAdminRole ? 'A Super Admin always has full access.' : customise ? 'They get exactly what is ticked, instead of the role’s permissions.' : 'They get everything their role allows. Turn this on only if one person needs more or less.'}
              actions={
                <label className="inline-flex items-center gap-2 text-body-sm text-ink-700">
                  <SlidersHorizontal className="size-4 text-ink-400" />
                  Customise access
                  <Switch checked={customise && !superAdminRole} onCheckedChange={setCustomise} disabled={busy || superAdminRole || !roleId} aria-label="Customise access" />
                </label>
              }
            >
              {!roleId ? (
                <p className="text-body-sm text-ink-400">Choose a role first.</p>
              ) : !customise || superAdminRole ? (
                <p className="text-body-sm text-ink-400">Nothing to do here: what they can open is listed under “What this login is for”.</p>
              ) : (
                <>
                  <AccessMatrix catalog={catalog} value={access} baseline={customise ? roleDefaults : undefined} onChange={customise && !superAdminRole ? setPicked : undefined} readOnly={!customise || superAdminRole || busy} />
                  {customise && !superAdminRole ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-caption text-ink-500">
                      <span>Compared with {role?.name}: <span className="font-medium text-vital-700">+{diff.added.length}</span> / <span className="font-medium text-critical-700">−{diff.removed.length}</span></span>
                      {picked ? <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(null)}>Start again from the role</Button> : null}
                    </div>
                  ) : null}
                </>
              )}
            </Panel>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          {role ? (
            <Panel title="What this login is for" description={role.description}>
              <p className="mb-2 text-caption font-medium text-ink-500">Their menu:</p>
              <dl className="space-y-2 text-body-sm">
                {visibleNav((p) => (custom ? access : roleDefaults).has(p)).map((g) => (
                  <div key={g.group}>
                    <dt className="font-medium text-ink-800">{g.group}</dt>
                    <dd className="text-ink-500">{g.items.map((i) => i.label).join(', ')}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ) : null}
          <Panel title={creating ? 'After you create' : 'After you invite'}>
            <ul className="list-disc space-y-1.5 pl-4 text-body-sm text-ink-600">
              <li>{creating ? 'They can sign in straight away, and must change the password first.' : 'They stay “Invited” until they set a password.'}</li>
              <li>Their menu shows only what their access allows.</li>
              {mayCustomise ? <li>You can change their access later from their page; custom access applies from their next click.</li> : null}
            </ul>
          </Panel>
          <p className="flex gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500"><Info className="mt-0.5 size-3.5 shrink-0" />This is recorded in the audit log with your name.</p>
        </aside>
      </div>

      <div className="sticky bottom-0 z-20 mt-4 rounded-card bg-white/95 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur">
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
          <span className="mr-auto text-caption text-ink-400">{customise && !superAdminRole && roleId ? `Custom access: ${access.size} permissions` : roleId ? 'Same access as the role' : ''}</span>
          <Button type="button" variant="secondary" onClick={() => { if (leave()) router.push('/admin-users') }} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{creating ? <><UserPlus />{busy ? 'Creating…' : 'Create user'}</> : <><Send />{busy ? 'Sending…' : 'Send invite'}</>}</Button>
        </div>
      </div>
    </form>
  )
}
