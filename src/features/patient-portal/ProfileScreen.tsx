'use client'
/**
 * Profile & family (the app's Profile, Family members, Saved addresses and Settings):
 * your details, everyone on the account, delivery/collection addresses, notification
 * preferences, legal pages and deleting the account. `?tab=` picks the tab;
 * `?add=member` and `?add=address` (from the booking pickers) open the add form; `&next=`
 * (a /my/ page) is where to go back to once it's saved.
 */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BadgeCheck, Bell, ChevronRight, Download, FileText, HeartPulse, Home, Laptop, Loader2, LogOut, MapPin, Pencil, Plus, ShieldCheck, Star, Trash2, UserRound, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { signOutLive } from '@/lib/api/session'
import { LIVE } from '@/lib/api/config'
import { date } from '@/lib/format'
import { LOGIN } from '@/lib/portal'
import { cn } from '@/lib/utils'
import { addressText, listAddresses, type AddressView } from '@/features/patient-portal/shared/pickers'
import { getMe, listMembers, type MeView, type MemberView } from '@/services/portal/patient'
import {
  LEGAL,
  RECORDS_PRIVACY,
  deleteAccount,
  displayBlood,
  exportMyData,
  formatMobile,
  getPreferences,
  makeDefaultAddress,
  removeAddress,
  requestDeletionCode,
  saveProfile,
  savePreferences,
  titleCase,
  type Preferences,
  type ProfileInput,
} from '@/services/portal/patient-account'
import { SessionsDialog } from '@/components/layout/account-dialogs'
import { useSessionStore } from '@/store/session.store'
import { Avatar, Badge, CardSkeleton, EmptyState, PageHeader, Section, Tile } from './ui/premium'
import { ConfirmDialog, leaveOk, useUnsavedGuard } from './common'
import { AddressDialog, MemberDialog, ProfileFields, profileErrors, serverErrors } from './account/forms'
import { ConsentsSection, IdentitySection, NomineeSection, SharingSection } from './account/privacy'
import { adoptMe } from './account/session'

type Tab = 'personal' | 'family' | 'addresses' | 'settings'
const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'personal', label: 'Personal information', icon: UserRound },
  { id: 'family', label: 'Family members', icon: Users },
  { id: 'addresses', label: 'Saved addresses', icon: MapPin },
  { id: 'settings', label: 'Settings', icon: ShieldCheck },
]

export function PatientProfileScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const add = params.get('add')
  const tabParam = params.get('tab') as Tab | null
  const tab: Tab = add === 'member' ? 'family' : add === 'address' ? 'addresses' : TABS.some((t) => t.id === tabParam) ? tabParam! : 'personal'
  const me = useResource(getMe)
  const members = useResource(listMembers)
  const addresses = useResource(listAddresses)

  /** Unsaved personal details: switching tabs would throw them away, so it asks first. */
  const personalDirty = useRef(false)
  const markPersonal = useCallback((d: boolean) => {
    personalDirty.current = d
  }, [])
  const setTab = (t: string) => {
    if (t !== tab && !leaveOk(personalDirty.current)) return
    router.replace(t === 'personal' ? pathname : `${pathname}?tab=${t}`, { scroll: false })
  }
  /** Only a page of the portal: never another site (no open redirect). */
  const nextParam = params.get('next')
  const next = nextParam && nextParam.startsWith('/my/') && !nextParam.startsWith('//') && !nextParam.includes('\\') ? nextParam : null
  /** After adding from a booking picker: straight back to it (`next`), or offer the way back. */
  const fromPicker = Boolean(add)
  const doneAdding = (what: string) => {
    if (fromPicker && next) {
      toast.success(`${what} saved`)
      router.push(next)
    } else if (fromPicker) {
      router.replace(`${pathname}?tab=${add === 'member' ? 'family' : 'addresses'}`, { scroll: false })
      toast.success(`${what} saved`, { action: { label: 'Back to booking', onClick: () => router.back() }, duration: 8000 })
    }
  }

  return (
    <>
      <PageHeader title="Profile & family" subtitle="Your details, the people you book for, and your account settings." />
      <ProfileSummary me={me.data} members={members.data?.length ?? null} error={me.error} onRetry={me.reload} />
      {/* Manual activation: one change per click, so unsaved changes are asked about once. */}
      <Tabs value={tab} onValueChange={setTab} activationMode="manual" className="mt-5">
        <TabsList className="mb-5">
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="inline-flex items-center gap-1.5">
              <t.icon className="size-4" />
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="personal">
          <PersonalTab me={me.data} onSaved={me.reload} onDirty={markPersonal} />
        </TabsContent>
        <TabsContent value="family">
          <FamilyTab
            members={members.data}
            loading={members.loading}
            error={members.error}
            reload={members.reload}
            addOpen={add === 'member'}
            onAdded={() => {
              members.reload()
              doneAdding('Family member')
            }}
            onAddClosed={() => add && router.replace(`${pathname}?tab=family`, { scroll: false })}
          />
        </TabsContent>
        <TabsContent value="addresses">
          <AddressesTab
            addresses={addresses.data}
            loading={addresses.loading}
            error={addresses.error}
            reload={addresses.reload}
            phone={me.data?.mobile}
            addOpen={add === 'address'}
            onAdded={() => {
              addresses.reload()
              doneAdding('Address')
            }}
            onAddClosed={() => add && router.replace(`${pathname}?tab=addresses`, { scroll: false })}
          />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsTab mobile={me.data?.mobile} />
        </TabsContent>
      </Tabs>
    </>
  )
}

/* ================================================================ summary */

function ProfileSummary({ me, members, error, onRetry }: { me: MeView | null; members: number | null; error: string | null; onRetry: () => void }) {
  if (error) {
    return (
      <Section>
        <p className="text-body-sm text-critical-700" role="alert">{error}</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>Try again</Button>
      </Section>
    )
  }
  if (!me) return <CardSkeleton rows={2} />
  return (
    <section className="flex flex-col gap-5 rounded-card bg-white p-5 shadow-card sm:flex-row sm:items-center sm:p-6">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Avatar name={me.name ?? 'You'} size={64} />
        <div className="min-w-0">
          <p className="truncate font-display text-title-md font-extrabold text-ink-900">{me.name ?? 'Your profile'}</p>
          <p className="tnum truncate text-body-sm text-ink-500">{formatMobile(me.mobile)}{me.email ? ` · ${me.email}` : ''}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone="brand">KDC+ ID {me.code}</Badge>
            {me.bloodGroup ? <Badge tone="critical">{displayBlood(me.bloodGroup)}</Badge> : null}
            <Badge>Member since {date(me.memberSince)}</Badge>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:w-80">
        <Tile href="/my/profile/medical" className="p-3">
          <HeartPulse className="size-5 text-critical-600" />
          <p className="mt-1.5 text-body-sm font-semibold text-ink-900">Medical information</p>
          <p className="text-caption text-ink-400">Allergies, conditions, medication</p>
        </Tile>
        <Tile href="/my/records" className="p-3">
          <FileText className="size-5 text-brand-600" />
          <p className="mt-1.5 text-body-sm font-semibold text-ink-900">Health records</p>
          <p className="text-caption text-ink-400">{members !== null ? `${members} ${members === 1 ? 'profile' : 'profiles'}` : 'Everyone on your account'}</p>
        </Tile>
      </div>
    </section>
  )
}

/* ================================================================ personal */

const toInput = (m: MeView): ProfileInput => ({ name: m.name ?? '', dob: m.dob?.slice(0, 10) ?? '', gender: m.gender ?? '', email: m.email ?? '', bloodGroup: m.bloodGroup ?? '', city: m.city ?? '' })

function PersonalTab({ me, onSaved, onDirty }: { me: MeView | null; onSaved: () => void; onDirty: (dirty: boolean) => void }) {
  const [editing, setEditing] = useState(false)
  if (!me) return <CardSkeleton rows={5} />
  return editing ? (
    <PersonalForm
      me={me}
      onDirty={onDirty}
      onDone={(saved) => {
        onDirty(false)
        setEditing(false)
        if (saved) onSaved()
      }}
    />
  ) : (
    <Section title="Personal information" description="Used on prescriptions, invoices and reports." action={<Button variant="secondary" onClick={() => setEditing(true)}><Pencil />Edit</Button>}>
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {(
          [
            ['Full name', me.name ?? '—'],
            ['Mobile number', <span key="m" className="tnum">{formatMobile(me.mobile)}</span>],
            ['Email address', me.email ?? '—'],
            ['Date of birth', me.dob ? `${date(me.dob)}${me.age != null ? ` · ${me.age} yrs` : ''}` : '—'],
            ['Gender', titleCase(me.gender) || '—'],
            ['Blood group', displayBlood(me.bloodGroup) || '—'],
            ['City', me.city ?? '—'],
            ['KDC+ ID', <span key="c" className="tnum">{me.code}</span>],
            ['Consent', me.consentGiven ? <span key="k" className="inline-flex items-center gap-1 text-vital-700"><BadgeCheck className="size-4" />Given</span> : 'Not given'],
          ] as [string, React.ReactNode][]
        ).map(([k, v]) => (
          <div key={k}>
            <dt className="text-caption text-ink-400">{k}</dt>
            <dd className="mt-0.5 text-body-sm font-medium text-ink-800">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-caption text-ink-400">Your mobile number is how you sign in. To change it, contact KDC+ support.</p>
    </Section>
  )
}

function PersonalForm({ me, onDone, onDirty }: { me: MeView; onDone: (saved: boolean) => void; onDirty: (dirty: boolean) => void }) {
  const [initial] = useState(() => toInput(me))
  const [v, setV] = useState(initial)
  const [tried, setTried] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(v) !== JSON.stringify(initial)
  useUnsavedGuard(dirty && !busy)
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])
  const local = profileErrors(v, initial.dob)
  const save = async () => {
    setTried(true)
    if (Object.values(local).some(Boolean)) return
    setBusy(true)
    try {
      adoptMe(await saveProfile(v))
      toast.success('Profile updated')
      onDone(true)
    } catch (e) {
      setServer(serverErrors(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="Edit personal information">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <ProfileFields value={v} onChange={(x) => { setV(x); setServer({}) }} errors={{ ...(tried ? local : {}), ...server }} withCity />
        <div className="mt-6 flex justify-end gap-2 border-t border-ink-50 pt-5">
          <Button variant="secondary" disabled={busy} onClick={() => (!dirty || window.confirm('Discard your changes?')) && onDone(false)}>Cancel</Button>
          <Button type="submit" className="shadow-cta" disabled={busy || !dirty}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            Save changes
          </Button>
        </div>
      </form>
    </Section>
  )
}

/* ================================================================ family */

function FamilyTab({ members, loading, error, reload, addOpen, onAdded, onAddClosed }: { members: MemberView[] | null; loading: boolean; error: string | null; reload: () => void; addOpen: boolean; onAdded: () => void; onAddClosed: () => void }) {
  const [editing, setEditing] = useState<MemberView | null>(null)
  const [addingHere, setAdding] = useState(false)
  const adding = addingHere || addOpen
  const close = () => {
    setEditing(null)
    if (adding) onAddClosed()
    setAdding(false)
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-ink-500">Manage care for everyone in your household.</p>
        <Button className="shadow-cta" onClick={() => setAdding(true)}><Plus />Add family member</Button>
      </div>
      {error ? (
        <EmptyState title="Couldn’t load your family" body={error} action={<Button onClick={reload}>Try again</Button>} />
      ) : !members && loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <CardSkeleton key={i} rows={2} />)}</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(members ?? []).map((m) => (
            <div key={m.id} className="group rounded-tile bg-white p-5 shadow-tile transition-all duration-150 hover:-translate-y-0.5 hover:shadow-card">
              <div className="flex items-start gap-3">
                <Avatar name={m.name} size={48} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-display text-body font-bold text-ink-900">{m.name}</p>
                    {m.isSelf ? <Badge tone="brand">Primary</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-body-sm text-ink-500">{[m.isSelf ? 'You' : titleCase(m.relation), m.age != null ? `${m.age} yrs` : null, titleCase(m.gender)].filter(Boolean).join(' · ')}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.bloodGroup ? <Badge tone="critical">{displayBlood(m.bloodGroup)}</Badge> : null}
                    <Badge>{m.records} {m.records === 1 ? 'record' : 'records'}</Badge>
                  </div>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => setEditing(m)} aria-label={`Edit ${m.name}`}>
                  <Pencil />
                </Button>
              </div>
              <div className="mt-4 flex gap-3 border-t border-ink-50 pt-3 text-caption font-semibold text-brand-700">
                <Link href={`/my/profile/medical?member=${m.id}`} className="hover:underline">Medical information</Link>
                <Link href={`/my/records?member=${m.id}`} className="hover:underline">Records</Link>
                <button type="button" onClick={() => setEditing(m)} className="ml-auto hover:underline">{m.isSelf ? 'Edit details' : 'Edit or remove'}</button>
              </div>
            </div>
          ))}
          <button type="button" onClick={() => setAdding(true)} className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-tile border-2 border-dashed border-ink-100 text-body-sm font-semibold text-brand-700 transition-colors hover:border-brand-200 hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-brand-600">
            <Plus className="size-5" />
            Add a family member
          </button>
        </div>
      )}
      <p className="flex items-start gap-2 rounded-tile bg-brand-50/60 p-4 text-body-sm text-brand-800">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        Separate records for each member. {RECORDS_PRIVACY}
      </p>
      <MemberDialog
        open={adding || editing !== null}
        member={editing}
        onClose={close}
        onSaved={() => {
          const wasAdding = adding && !editing
          setEditing(null)
          setAdding(false)
          if (wasAdding) onAdded()
          else reload()
        }}
      />
    </div>
  )
}

/* ================================================================ addresses */

function AddressesTab({ addresses, loading, error, reload, phone, addOpen, onAdded, onAddClosed }: { addresses: AddressView[] | null; loading: boolean; error: string | null; reload: () => void; phone?: string; addOpen: boolean; onAdded: () => void; onAddClosed: () => void }) {
  const [editing, setEditing] = useState<AddressView | null>(null)
  const [addingHere, setAdding] = useState(false)
  const adding = addingHere || addOpen
  const [deleting, setDeleting] = useState<AddressView | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const close = () => {
    setEditing(null)
    if (adding) onAddClosed()
    setAdding(false)
  }
  const makeDefault = async (a: AddressView) => {
    setBusyId(a.id)
    try {
      await makeDefaultAddress(a.id)
      toast.success('Default address updated', { description: titleCase(a.label) })
      reload()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusyId(null)
    }
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-ink-500">Used for medicine delivery and home sample collection.</p>
        <Button className="shadow-cta" onClick={() => setAdding(true)}><Plus />Add an address</Button>
      </div>
      {error ? (
        <EmptyState title="Couldn’t load your addresses" body={error} action={<Button onClick={reload}>Try again</Button>} />
      ) : !addresses && loading ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <CardSkeleton key={i} rows={2} />)}</div>
      ) : addresses?.length === 0 ? (
        <EmptyState icon={<MapPin />} title="No saved addresses yet" body="Add your home or office to get medicines delivered and samples collected." action={<Button className="shadow-cta" onClick={() => setAdding(true)}><Plus />Add an address</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(addresses ?? []).map((a) => (
            <section key={a.id} className={cn('rounded-tile bg-white p-5 shadow-tile', a.isDefault && 'ring-2 ring-brand-600')}>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-700">{a.label === 'home' ? <Home className="size-5" /> : <MapPin className="size-5" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-display text-body font-bold text-ink-900">{titleCase(a.label)}</p>
                    {a.isDefault ? <Badge tone="brand" dot>Default</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-body-sm text-ink-600">{addressText(a)}</p>
                  {a.phone ? <p className="tnum mt-0.5 text-caption text-ink-400">{formatMobile(a.phone)}</p> : null}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-ink-50 pt-3">
                <Button variant="ghost" size="sm" onClick={() => setEditing(a)} aria-label={`Edit ${a.label} address`}><Pencil />Edit</Button>
                {!a.isDefault ? (
                  <Button variant="ghost" size="sm" onClick={() => void makeDefault(a)} disabled={busyId === a.id}>
                    {busyId === a.id ? <Loader2 className="animate-spin" /> : <Star />}Set as default
                  </Button>
                ) : null}
                <Button variant="ghost" size="sm" className="ml-auto text-critical-700 hover:bg-critical-50" onClick={() => setDeleting(a)} aria-label={`Delete ${a.label} address`}><Trash2 />Delete</Button>
              </div>
            </section>
          ))}
        </div>
      )}
      <AddressDialog
        open={adding || editing !== null}
        address={editing}
        defaultPhone={phone}
        onClose={close}
        onSaved={() => {
          const wasAdding = adding && !editing
          setEditing(null)
          setAdding(false)
          if (wasAdding) onAdded()
          else reload()
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this address?"
        body={deleting ? `${titleCase(deleting.label)}: ${addressText(deleting)}. Orders and bookings already placed keep their address.` : null}
        confirmLabel="Delete address"
        cancelLabel="Keep it"
        onConfirm={async () => {
          if (!deleting) return
          try {
            await removeAddress(deleting.id)
            toast.success('Address removed')
            setDeleting(null)
            reload()
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </div>
  )
}

/* ================================================================ settings */

const TOGGLES: { key: keyof Preferences['notifications']; label: string; sub: string }[] = [
  { key: 'appointmentReminders', label: 'Appointment reminders', sub: '30 minutes before a consultation' },
  { key: 'prescriptionRefills', label: 'Prescription refills', sub: 'When a course is about to end' },
  { key: 'orderUpdates', label: 'Order and report updates', sub: 'Pharmacy and diagnostics' },
  { key: 'offers', label: 'Offers and health tips', sub: 'Occasional, never more than weekly' },
]
const LANGUAGES = [
  { value: 'English', label: 'English' },
  { value: 'Hindi', label: 'हिन्दी (Hindi)' },
  { value: 'Telugu', label: 'తెలుగు (Telugu)' },
]

function SettingsTab({ mobile }: { mobile?: string }) {
  const prefs = useResource(getPreferences)
  const [local, setLocal] = useState<Preferences | null>(null)
  const p = local ?? prefs.data
  const [saving, setSaving] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [devices, setDevices] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [exporting, setExporting] = useState(false)
  const exportData = async () => {
    setExporting(true)
    try {
      saveBlob(new Blob([JSON.stringify(await exportMyData(), null, 2)], { type: 'application/json' }), 'my-kdc-data.json')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setExporting(false)
    }
  }
  const router = useRouter()
  const signOut = useSessionStore((s) => s.signOut)

  const change = useCallback(
    async (key: string, patch: Parameters<typeof savePreferences>[0], next: Preferences) => {
      const before = p
      setLocal(next)
      setSaving(key)
      try {
        setLocal(await savePreferences(patch))
        toast.success('Preferences saved')
      } catch (e) {
        setLocal(before)
        toast.error(errorText(e))
      } finally {
        setSaving(null)
      }
    },
    [p],
  )

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title={<span className="inline-flex items-center gap-2"><Bell className="size-4 text-ink-400" />Notifications</span>} description="What KDC+ tells you about, by push, SMS and email.">
        {prefs.error ? (
          <p className="text-body-sm text-critical-700" role="alert">{prefs.error} <button className="font-semibold underline" onClick={prefs.reload}>Try again</button></p>
        ) : !p ? (
          <div className="space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-ink-50" />)}</div>
        ) : (
          <ul className="divide-y divide-ink-50">
            {TOGGLES.map((t) => (
              <li key={t.key} className="flex items-center justify-between gap-4 py-3">
                <label htmlFor={`pref-${t.key}`} className="min-w-0 cursor-pointer">
                  <span id={`pref-${t.key}-label`} className="block text-body-sm font-semibold text-ink-800">{t.label}</span>
                  <span id={`pref-${t.key}-sub`} className="block text-caption text-ink-400">{t.sub}</span>
                </label>
                <span className="flex items-center gap-2">
                  {saving === t.key ? <Loader2 className="size-4 animate-spin text-ink-300" /> : null}
                  <Switch
                    id={`pref-${t.key}`}
                    aria-labelledby={`pref-${t.key}-label`}
                    aria-describedby={`pref-${t.key}-sub`}
                    checked={p.notifications[t.key]}
                    disabled={saving !== null}
                    onCheckedChange={(on) => void change(t.key, { notifications: { [t.key]: on } }, { ...p, notifications: { ...p.notifications, [t.key]: on } })}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div className="space-y-5">
        <Section title="Preferences">
          <label htmlFor="pref-lang" className="mb-1.5 block text-body-sm font-medium text-ink-700">Language</label>
          <Select
            id="pref-lang"
            ariaLabel="Language"
            value={p?.language ?? 'English'}
            disabled={!p || saving !== null}
            onValueChange={(language) => p && void change('language', { language }, { ...p, language })}
            options={LANGUAGES}
            className="h-10 sm:w-72"
          />
          <p className="mt-1.5 text-caption text-ink-400">For messages and the KDC+ app. The web portal is in English.</p>
        </Section>
        <Section title="Legal" padded={false}>
          <ul className="divide-y divide-ink-50 pb-2">
            {LEGAL.map((l) => (
              <li key={l.slug}>
                <Link href={`/my/legal/${l.slug}`} className="flex items-center gap-3 px-5 py-3 text-body-sm font-medium text-ink-800 hover:bg-ink-50/60 sm:px-6">
                  <FileText className="size-4 text-ink-400" />
                  <span className="flex-1">{l.label}</span>
                  <ChevronRight className="size-4 text-ink-300" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Account">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-50 pb-4">
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-ink-800">Signed-in devices</p>
              <p className="text-caption text-ink-500">Where your account is signed in now</p>
            </div>
            {LIVE ? <Button variant="secondary" onClick={() => setDevices(true)}><Laptop />Manage</Button> : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-50 py-4">
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-ink-800">Download my data</p>
              <p className="text-caption text-ink-500">Profile, family, addresses, bookings and orders</p>
            </div>
            <Button variant="secondary" onClick={() => void exportData()} disabled={exporting}>{exporting ? <Loader2 className="animate-spin" /> : <Download />}{exporting ? 'Preparing…' : 'Download'}</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-50 py-4">
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-ink-800">Log out</p>
              <p className="text-caption text-ink-500">Sign in again with your mobile number and a code</p>
            </div>
            <Button variant="secondary" onClick={() => setLoggingOut(true)}><LogOut />Log out</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-critical-700">Delete account</p>
              <p className="text-caption text-ink-500">Permanently removes your records</p>
            </div>
            <Button variant="destructive-soft" onClick={() => setDeleting(true)}><Trash2 />Delete account</Button>
          </div>
        </Section>
      </div>
      <IdentitySection />
      <SharingSection />
      <NomineeSection />
      <ConsentsSection />
      <DeleteAccountDialog open={deleting} onOpenChange={setDeleting} mobile={mobile} />
      <Dialog open={devices} onOpenChange={setDevices}>{devices ? <SessionsDialog onDone={() => setDevices(false)} /> : null}</Dialog>
      <ConfirmDialog
        open={loggingOut}
        onOpenChange={setLoggingOut}
        title="Log out of KDC+?"
        body="You will need your mobile number and a new code to sign in again."
        confirmLabel="Log out"
        onConfirm={async () => {
          if (LIVE) await signOutLive('patient')
          else signOut()
          router.replace(LOGIN.patient)
        }}
      />
    </div>
  )
}

/** The app's two steps: confirm, then the code sent by SMS (its length and resend wait are the server's). */
function DeleteAccountDialog({ open, onOpenChange, mobile }: { open: boolean; onOpenChange: (o: boolean) => void; mobile?: string }) {
  const router = useRouter()
  const signOut = useSessionStore((s) => s.signOut)
  const [step, setStep] = useState<'confirm' | 'code'>('confirm')
  const [code, setCode] = useState('')
  /** The server's rules for the code it sent: its length, and how long until another can be sent. */
  const [codeLength, setCodeLength] = useState(6)
  const [resendAt, setResendAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (step !== 'code' || resendAt <= now) return
    const t = window.setTimeout(() => setNow(Date.now()), 1000)
    return () => window.clearTimeout(t)
  }, [step, resendAt, now])
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reset = (o: boolean) => {
    if (busy) return
    if (!o) {
      setStep('confirm')
      setCode('')
      setReason('')
      setError(null)
    }
    onOpenChange(o)
  }
  const sendCode = async () => {
    setBusy(true)
    setError(null)
    try {
      const sent = await requestDeletionCode()
      setCodeLength(sent?.codeLength || 6)
      setResendAt(Date.now() + (sent?.resendAfterSeconds ?? 30) * 1000)
      setNow(Date.now())
      setCode('')
      setStep('code')
      toast.success('We sent a code to your mobile number to confirm')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const confirm = async () => {
    if (!new RegExp(`^\\d{${codeLength}}$`).test(code)) return setError(`Enter all ${codeLength} digits of the code`)
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(code, reason)
      toast.success('Your account has been deleted')
      if (LIVE) await signOutLive('patient')
      else signOut()
      router.replace(LOGIN.patient)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogContent title={step === 'confirm' ? 'Delete your account?' : 'Confirm account deletion'}>
        <DialogBody className="space-y-4 pb-3 text-body-sm text-ink-600">
          {step === 'confirm' ? (
            <p>This permanently erases your profile, family members, medical records and uploaded files from KDC+. We will send a code to confirm. It cannot be undone. Records the law requires us to keep stay for a limited time.</p>
          ) : (
            <>
              <p>Enter the {codeLength}-digit code we sent to <span className="tnum font-semibold text-ink-800">{formatMobile(mobile)}</span>.</p>
              <Input aria-label="Confirmation code" inputMode="numeric" autoComplete="one-time-code" autoFocus className="tnum h-11 text-center text-title-sm tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, codeLength))} placeholder={'•'.repeat(codeLength)} aria-invalid={Boolean(error)} />
              <div>
                <label htmlFor="del-reason" className="mb-1.5 block text-body-sm font-medium text-ink-700">Why are you leaving? (optional)</label>
                <Textarea id="del-reason" value={reason} onChange={(e) => setReason(e.target.value.slice(0, 255))} placeholder="Tell us what we could do better" />
              </div>
              <button type="button" className="text-caption font-semibold text-brand-700 hover:underline disabled:opacity-50" disabled={busy || wait > 0} onClick={() => void sendCode()}>{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}</button>
            </>
          )}
          {error ? <p className="text-caption text-critical-700" role="alert">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => reset(false)} disabled={busy}>Keep my account</Button>
          {step === 'confirm' ? (
            <Button variant="destructive" onClick={() => void sendCode()} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null}Send code
            </Button>
          ) : (
            <Button variant="destructive" onClick={() => void confirm()} disabled={busy || code.length !== codeLength}>
              {busy ? <Loader2 className="animate-spin" /> : <LogOut />}Delete account
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
