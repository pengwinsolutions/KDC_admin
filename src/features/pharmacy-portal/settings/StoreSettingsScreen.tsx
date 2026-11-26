'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { CalendarClock, CalendarOff, FileText, Lock, MapPinned, PauseCircle, PlayCircle, Save, ShieldAlert, Store, Undo2 } from 'lucide-react'
import { ErrorState, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { confirmAction } from '@/store/overlay.store'
import {
  CHANGE_FIELD_LABEL,
  changeRequestDocument,
  getProfile,
  listChangeRequests,
  resumeOrders,
  saveProfile,
  withdrawChangeRequest,
  type ChangeField,
  type ChangeRequest,
  type StoreProfile,
  type StoreStatus,
} from '@/services/portal/settings'
import { useUrlSync } from '../../kdc-store/ui'
import { ChangeRequestDialog, PauseDialog } from './dialogs'
import { HolidaysTab } from './HolidaysTab'
import { HoursTab } from './HoursTab'
import { ServiceAreaTab } from './ServiceAreaTab'
import { SETTINGS_TABS, type SettingsTab } from './tabs'
import { Callout, FieldError, fieldErrors, openFile, useCan } from './shared'
import { publishStoreStatus, StatusPill, statusText, whenText } from './store-status'

const TAB_LABEL: Record<SettingsTab, string> = { profile: 'Store profile', hours: 'Opening hours', holidays: 'Holidays', area: 'Delivery area' }
const TAB_ICON: Record<SettingsTab, React.ComponentType<{ className?: string }>> = { profile: Store, hours: CalendarClock, holidays: CalendarOff, area: MapPinned }

/** Store settings (settings.view): profile, hours, holidays, delivery area, and pause / resume new orders. */
export function StoreSettingsScreen({ initialTab = 'profile' }: { initialTab?: SettingsTab }) {
  const can = useCan()
  const canEdit = can('settings.edit')
  const sync = useUrlSync()
  const [tab, setTabState] = useState<SettingsTab>(initialTab)
  const [pausing, setPausing] = useState(false)
  const res = useResource(getProfile, '', { keepOnError: true })
  const [fresh, setFresh] = useState<StoreProfile | null>(null)
  const profile = fresh && res.data && fresh.code === res.data.code ? fresh : res.data

  const setTab = (t: string) => {
    setTabState(t as SettingsTab)
    sync({ tab: t === 'profile' ? null : t })
  }
  const took = (p: StoreProfile) => {
    setFresh(p)
    publishStoreStatus(p.storeStatus, p.status === 'active')
  }
  const reload = useCallback(() => {
    setFresh(null)
    res.reload()
  }, [res])
  const onStatus = (s: StoreStatus) => {
    if (profile) took({ ...profile, storeStatus: s })
  }

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!profile) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    )
  }

  const s = profile.storeStatus
  const paused = Boolean(s.pause) || !s.acceptingOrders
  const resume = () =>
    confirmAction({
      title: 'Resume new orders?',
      description: 'KDC+ can assign your store new orders again (within your opening hours).',
      confirmLabel: 'Resume orders',
      onConfirm: async () => took(await act(() => resumeOrders(), 'New orders resumed')),
    })

  return (
    <>
      <PageHeader
        title="Store settings"
        description="How and when your store takes KDC+ orders. KDC+ won’t assign you new orders while you’re paused or closed for the delivery window."
        actions={
          <>
            <StatusPill status={s} active={profile.status === 'active'} />
            {canEdit && !s.complianceHold ? (
              paused ? (
                <Button variant="success" onClick={resume}>
                  <PlayCircle />
                  Resume orders
                </Button>
              ) : (
                <Button variant="destructive-soft" onClick={() => setPausing(true)}>
                  <PauseCircle />
                  Pause new orders
                </Button>
              )
            ) : null}
          </>
        }
      />
      <StatusBanners profile={profile} canEdit={canEdit} onResume={resume} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          {SETTINGS_TABS.map((t) => {
            const Icon = TAB_ICON[t]
            return (
              <TabsTrigger key={t} value={t} className="inline-flex items-center gap-1.5">
                <Icon className="size-4" />
                {TAB_LABEL[t]}
              </TabsTrigger>
            )
          })}
        </TabsList>
        <TabsContent value="profile">
          <ProfileTab profile={profile} canEdit={canEdit} canRequest={can('settings.approve')} onSaved={took} onChanged={reload} />
        </TabsContent>
        <TabsContent value="hours">
          <HoursTab canEdit={canEdit} onStatus={onStatus} />
        </TabsContent>
        <TabsContent value="holidays">
          <HolidaysTab canEdit={canEdit} onChanged={reload} />
        </TabsContent>
        <TabsContent value="area">
          <ServiceAreaTab canEdit={canEdit} onChanged={(p) => (p ? took(p) : reload())} />
        </TabsContent>
      </Tabs>
      <PauseDialog open={pausing} onOpenChange={setPausing} onDone={took} />
    </>
  )
}

function StatusBanners({ profile, canEdit, onResume }: { profile: StoreProfile; canEdit: boolean; onResume: () => void }) {
  const s = profile.storeStatus
  const t = statusText(s, profile.status === 'active')
  const banners: React.ReactNode[] = []
  if (s.complianceHold) {
    banners.push(
      <Callout key="hold" tone="danger" icon={ShieldAlert} title="On compliance hold: no new orders" action={<Button size="sm" variant="destructive" asChild><Link href="/pharmacy-portal/compliance">Upload renewal</Link></Button>}>
        {s.complianceHold.reason ?? 'Your drug licence has expired.'} KDC+ won’t assign new orders until the renewed licence is uploaded and verified.
      </Callout>,
    )
  }
  if (s.pause || !s.acceptingOrders) {
    banners.push(
      <Callout key="pause" tone="warn" icon={PauseCircle} title={s.pause?.until ? `New orders paused until ${whenText(s.pause.until)}` : 'New orders paused until you resume'} action={canEdit ? <Button size="sm" variant="success" onClick={onResume}><PlayCircle />Resume now</Button> : undefined}>
        {s.pause?.reason ? `Reason: ${s.pause.reason}. ` : ''}Orders you already have carry on as usual.
      </Callout>,
    )
  } else if (t.state === 'closed') {
    banners.push(
      <Callout key="closed" tone="info" icon={CalendarClock} title={t.label}>
        {s.holidayToday ? `Today is a holiday${s.holidayToday.reason ? ` (${s.holidayToday.reason})` : ''}. ` : 'Outside today’s opening hours. '}KDC+ assigns orders due when you’re open.
      </Callout>,
    )
  }
  if (!banners.length) return null
  return <div className="mb-4 space-y-2">{banners}</div>
}

/* ---------------------------------------------------------------- profile */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MOBILE = /^[6-9][0-9]{9}$/

function ProfileTab({ profile, canEdit, canRequest, onSaved, onChanged }: { profile: StoreProfile; canEdit: boolean; canRequest: boolean; onSaved: (p: StoreProfile) => void; onChanged: () => void }) {
  const [field, setField] = useState<ChangeField | null>(null)
  const [signal, setSignal] = useState(0)
  const pendingField = new Set(profile.pendingChanges.map((c) => c.field))
  const l = profile.legal
  const a = l.address
  const legal: { field: ChangeField; label: string; value: React.ReactNode }[] = [
    { field: 'legal_name', label: 'Legal name', value: l.legalName },
    { field: 'licence_no', label: 'Drug licence number', value: l.licenceNo ? <span className="tnum">{l.licenceNo}{profile.dlValidUntil ? <span className="text-ink-400"> · valid until {date(profile.dlValidUntil)}</span> : null}</span> : null },
    { field: 'gstin', label: 'GSTIN', value: l.gstin ? <span className="tnum">{l.gstin}</span> : null },
    { field: 'pharmacist', label: 'Registered pharmacist', value: l.pharmacistName ? `${l.pharmacistName}${l.pharmacistRegNo ? ` · ${l.pharmacistRegNo}` : ''}` : null },
    { field: 'address', label: 'Store address', value: [a.addressLine, a.locality, a.city, a.state, a.pincode].filter(Boolean).join(', ') || null },
  ]
  const changed = () => {
    setSignal((n) => n + 1)
    onChanged()
  }

  return (
    <div className="space-y-4">
      {profile.pendingChanges.length ? (
        <Callout tone="info" icon={FileText} title={`${profile.pendingChanges.length} change${profile.pendingChanges.length === 1 ? '' : 's'} waiting for KDC+`}>
          <p>KDC+ checks the documents and applies the change; you’ll be notified.</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {profile.pendingChanges.map((c) => (
              <li key={c.id} className="inline-flex items-center gap-1 rounded-chip bg-white/80 py-0.5 pr-1 pl-2.5 text-caption ring-1 ring-inset ring-brand-100">
                <span className="font-medium">{c.label || CHANGE_FIELD_LABEL[c.field]}</span>
                {canRequest ? (
                  <button type="button" onClick={() => withdrawRequest(c, changed)} className="rounded-chip px-1.5 py-0.5 font-medium text-critical-700 hover:bg-critical-50">
                    Withdraw
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </Callout>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <ContactPanel key={`${profile.operational.phone}|${profile.operational.email}`} profile={profile} canEdit={canEdit} onSaved={onSaved} />
        <Panel title="Legal details" description="On your licence and tax invoices. KDC+ changes these after checking your documents." flush>
          <ul className="divide-y divide-ink-50">
            {legal.map((x) => (
              <li key={x.field} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-caption text-ink-400">
                    <Lock className="size-3" aria-hidden />
                    {x.label}
                  </p>
                  <p className="break-words text-body-sm text-ink-800">{x.value ?? <span className="text-ink-300">Not on file</span>}</p>
                </div>
                {pendingField.has(x.field) ? (
                  <StatusBadge label="Change pending" tone="pending" />
                ) : canRequest ? (
                  <Button variant="ghost" size="sm" onClick={() => setField(x.field)}>
                    Request a change
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <ChangeRequestsPanel signal={signal} canWithdraw={canRequest} onChanged={changed} />
      <ChangeRequestDialog profile={profile} field={field} onClose={() => setField(null)} onDone={changed} />
    </div>
  )
}

function ContactPanel({ profile, canEdit, onSaved }: { profile: StoreProfile; canEdit: boolean; onSaved: (p: StoreProfile) => void }) {
  const o = profile.operational
  const [phone, setPhone] = useState(o.phone ?? '')
  const [email, setEmail] = useState(o.email ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const dirty = phone !== (o.phone ?? '') || email !== (o.email ?? '')

  const save = async () => {
    const e: Record<string, string> = {}
    const p = phone.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '')
    if (p && !MOBILE.test(p)) e.phone = 'Enter a 10-digit Indian mobile number.'
    if (!p && o.phone) e.phone = 'The store needs a display phone.'
    if (email.trim() && !EMAIL.test(email.trim())) e.email = 'Enter a valid email address.'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const next = await saveProfile({ ...(p && p !== o.phone ? { phone: p } : {}), ...(email.trim() !== (o.email ?? '') ? { email: email.trim() || null } : {}) })
      toast.success('Store contact saved')
      onSaved(next)
    } catch (err) {
      const f = fieldErrors(err)
      setErrors(f)
      if (!Object.keys(f).length) toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Store contact" description="Shown on the pickup card, invoices and to KDC+ operations.">
      <div className="space-y-3">
        <div>
          <Label htmlFor="store-name">Store name</Label>
          <Input id="store-name" value={profile.name} disabled />
          <p className="mt-0.5 text-caption text-ink-400">Code {profile.code}. Ask KDC+ to rename the store.</p>
        </div>
        <div>
          <Label htmlFor="store-phone">Display phone</Label>
          <Input id="store-phone" type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 14))} disabled={!canEdit} placeholder="98765 43210" className="tnum" aria-invalid={Boolean(errors.phone)} />
          <FieldError>{errors.phone}</FieldError>
        </div>
        <div>
          <Label htmlFor="store-email">Store email</Label>
          <Input id="store-email" type="email" value={email} onChange={(e) => setEmail(e.target.value.slice(0, 120))} disabled={!canEdit} placeholder="orders@yourstore.in" aria-invalid={Boolean(errors.email)} />
          <FieldError>{errors.email}</FieldError>
        </div>
        {canEdit ? (
          <div className="flex justify-end gap-2 pt-1">
            {dirty ? <Button variant="secondary" onClick={() => (setPhone(o.phone ?? ''), setEmail(o.email ?? ''), setErrors({}))}>Discard</Button> : null}
            <Button onClick={() => void save()} disabled={!dirty || busy}>
              <Save />
              {busy ? 'Saving…' : 'Save contact'}
            </Button>
          </div>
        ) : null}
      </div>
    </Panel>
  )
}

const CR_TONE = { pending: 'pending', approved: 'success', rejected: 'danger', withdrawn: 'neutral' } as const
const CR_LABEL = { pending: 'Waiting for KDC+', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' } as const

/** "A → B" for a change request's values (address joined, names with registration). */
const valueText = (v: Record<string, unknown> | null) =>
  v
    ? Object.values(v)
        .filter((x) => x !== null && x !== undefined && x !== '')
        .map(String)
        .join(', ')
    : '—'

const withdrawRequest = (c: ChangeRequest, onChanged: () => void) =>
  confirmAction({
    title: `Withdraw the ${(c.label || CHANGE_FIELD_LABEL[c.field]).toLowerCase()} change?`,
    description: 'KDC+ won’t review it. You can send a new request later.',
    confirmLabel: 'Withdraw request',
    destructive: true,
    onConfirm: async () => {
      await act(() => withdrawChangeRequest(c.id), 'Request withdrawn')
      onChanged()
    },
  })

function ChangeRequestsPanel({ signal, canWithdraw, onChanged }: { signal: number; canWithdraw: boolean; onChanged: () => void }) {
  const fetch = useCallback(() => listChangeRequests(undefined, 1, 50), [])
  const res = useResource(fetch, String(signal))
  const rows = res.data?.rows ?? null
  if (rows && !rows.length) return null
  return (
    <Panel title="Your change requests" description="Legal detail changes sent to KDC+, newest first." flush>
      <SimpleTable
        rows={rows}
        loading={res.loading}
        error={res.error}
        onRetry={res.reload}
        rowKey={(c) => String(c.id)}
        caption="Change requests"
        columns={[
          { key: 'field', header: 'Detail', cell: (c) => <span className="font-medium text-ink-800">{c.label || CHANGE_FIELD_LABEL[c.field]}</span> },
          {
            key: 'change',
            header: 'Change',
            cell: (c) => (
              <div className="max-w-md min-w-0">
                <p className="truncate text-caption text-ink-400 line-through" title={valueText(c.oldValue)}>{valueText(c.oldValue)}</p>
                <p className="truncate text-body-sm text-ink-800" title={valueText(c.newValue)}>{valueText(c.newValue)}</p>
                {c.status === 'rejected' && c.decisionNote ? <p className="mt-0.5 text-caption text-critical-700">KDC+: {c.decisionNote}</p> : null}
              </div>
            ),
          },
          { key: 'by', header: 'Requested', hideBelow: 'md', cell: (c) => <div className="text-caption"><div className="tnum whitespace-nowrap text-ink-700">{dateTime(c.createdAt)}</div><div className="text-ink-400">{c.requestedBy?.name ?? '—'}</div></div> },
          { key: 'status', header: 'Status', cell: (c) => <div><StatusBadge label={CR_LABEL[c.status]} tone={CR_TONE[c.status]} />{c.decidedAt ? <div className="tnum mt-0.5 text-caption text-ink-400">{date(c.decidedAt)}</div> : null}</div> },
        ]}
        actions={(c) => (
          <span className="inline-flex gap-1">
            {c.documentFileId ? (
              <Button variant="ghost" size="sm" onClick={() => void openFile(() => changeRequestDocument(c.id), `change-request-${c.id}`).catch((e) => toast.error(errorText(e)))} aria-label="View the document">
                <FileText />
                <span className="hidden sm:inline">Document</span>
              </Button>
            ) : null}
            {canWithdraw && c.status === 'pending' ? (
              <Button variant="ghost" size="sm" onClick={() => withdrawRequest(c, onChanged)}>
                <Undo2 />
                Withdraw
              </Button>
            ) : null}
          </span>
        )}
      />
    </Panel>
  )
}
