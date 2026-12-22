'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Activity as ActivityIcon, AlertTriangle, ArrowLeft, Ban, Bell, ChevronRight, Copy, Crown, ExternalLink, FileText, FlaskConical, Gift, History, MapPin, Pencil, Pill, Pin, PinOff, RotateCcw, ShieldCheck, Smartphone, StickyNote, Trash2, UserRound, Users, Plus, Video, Wallet } from 'lucide-react'
import { EmptyState, ErrorState, InfoCard, KV, Panel, SectionTitle, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/input'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { count, date, dateTime, humanize, rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { addPatientNote, getPatient, getPatientActivity, getPatientTimeline, listPatientDocuments, listPatientNotes, openPatientDocument, setPatientNotePinned } from '@/services/patients.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { PatientDetail, PatientDocument, PatientNote, PatientTimelineEntry, PharmacyOrder } from '@/types'
import { giveSubscription } from '../membership/give'
import { OrderLines } from '../pharmacy/OrderLines'
import { addAddress, addMember, editAddress, editMedical, editMember, makeDefaultAddress, removeAddress, removeMember } from './care-actions'
import { changeMobileForm, editHref, reactivatePatient, sendPatientNotification, suspendPatient } from './patient-actions'
import { PatientAvatar, When, relative, usePatientUrl } from './shared'

const TABS = ['overview', 'appointments', 'orders', 'labs', 'payments', 'membership', 'addresses', 'documents', 'notes', 'activity'] as const
type Tab = (typeof TABS)[number]
const MAX_NOTE = 2000

function Row({ left, sub, right, href, onClick }: { left: React.ReactNode; sub?: React.ReactNode; right: React.ReactNode; href?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink-800">{left}</span>
        {sub ? <span className="tnum block truncate text-caption text-ink-400">{sub}</span> : null}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {right}
        {href || onClick ? <ChevronRight className="size-4 text-ink-300" aria-hidden /> : null}
      </span>
    </>
  )
  const cls = 'flex w-full items-center justify-between gap-3 py-2 text-left'
  return (
    <li>
      {href ? (
        <Link href={href} className={cn(cls, '-mx-2 rounded-chip px-2 hover:bg-ink-50')}>{body}</Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn(cls, '-mx-2 w-[calc(100%+1rem)] rounded-chip px-2 hover:bg-ink-50')}>{body}</button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  )
}

const copy = (text: string) =>
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(`Copied ${text}`),
    () => toast.error('Couldn’t copy'),
  )

export function PatientDetailScreen({ id }: { id: string }) {
  const router = useRouter()
  const url = usePatientUrl()
  const tab: Tab = (TABS as readonly string[]).includes(url.get('tab')) ? (url.get('tab') as Tab) : 'overview'
  const setTab = (t: string) => url.set({ tab: t === 'overview' ? null : t, page: null })
  const fetchPatient = useCallback(() => getPatient(id), [id])
  const fetchActivity = useCallback(() => getPatientActivity(id), [id])
  const patient = useResource(fetchPatient, id)
  const activity = useResource(fetchActivity, id)
  const [order, setOrder] = useState<PharmacyOrder | null>(null)
  const canEdit = can('patients.edit')
  const reload = () => {
    patient.reload()
    activity.reload()
  }

  if (patient.error)
    return (
      <>
        <BackLink />
        <ErrorState message={patient.error} onRetry={patient.reload} />
      </>
    )
  if (!patient.data)
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-40 rounded-card" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[100px] rounded-tile" />)}</div>
        <Skeleton className="h-72 rounded-card" />
      </div>
    )
  const p = patient.data
  const a = activity.data

  return (
    <>
      <BackLink />
      {/* Header card */}
      <section className="mb-4 overflow-hidden rounded-[22px] bg-white shadow-tile">
        <div className={p.isMember ? 'h-20 bg-linear-to-r from-amber-300 via-yellow-400 to-amber-500' : 'hero-gradient h-20'} aria-hidden />
        <div className="flex flex-wrap items-start gap-4 px-5 pb-5 sm:px-6">
          <span className="-mt-9 rounded-full bg-white p-1 shadow-card"><PatientAvatar name={p.name} member={p.isMember} size="lg" /></span>
          <div className="min-w-0 flex-1 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-title-md text-ink-900">{p.name}</h1>
              <StatusBadge status={p.status} />
              {p.isMember ? <StatusBadge label={p.memberPlan ? `KDC+ Plus · ${p.memberPlan}` : 'KDC+ Plus'} tone="gold" /> : null}
              {p.profileCompleted === false ? <StatusBadge label="Onboarding not finished" tone="pending" /> : null}
            </div>
            <p className="tnum mt-0.5 text-body-sm text-ink-500">
              {[p.code ?? p.id, p.age ? `${p.age} yrs` : null, p.gender || null, p.blood ? `Blood ${p.blood}` : null, [p.city, p.state].filter(Boolean).join(', ') || null].filter(Boolean).join(' · ')}
            </p>
            <p className="tnum mt-0.5 break-all text-body-sm text-ink-600">
              {p.mobile || 'No mobile'}
              {p.email ? <span className="text-ink-400"> · {p.email}</span> : null}
            </p>
            {p.allergies.length ? (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Allergies">
                {p.allergies.map((x) => (
                  <li key={x} className="inline-flex items-center gap-1 rounded-chip bg-critical-50 px-2 py-0.5 text-caption font-medium text-critical-700 ring-1 ring-critical-200">
                    <AlertTriangle className="size-3" />
                    Allergy: {x}
                  </li>
                ))}
              </ul>
            ) : null}
            {p.status === 'suspended' && p.suspendReason ? <p className="mt-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Suspended: {p.suspendReason}</p> : null}
          </div>
          <div className="flex w-full flex-wrap gap-2 pt-3 sm:w-auto">
            {canEdit ? (
              <Button variant="secondary" size="sm" asChild>
                <Link href={editHref(p)}><Pencil />Edit</Link>
              </Button>
            ) : null}
            {canEdit ? <Button variant="secondary" size="sm" onClick={() => openForm(changeMobileForm(p, reload))}><Smartphone />Change mobile</Button> : null}
            {canEdit ? <Button variant="secondary" size="sm" onClick={() => openForm(sendPatientNotification(p))}><Bell />Message</Button> : null}
            {canEdit ? (
              p.status === 'suspended' ? (
                <Button variant="secondary" size="sm" onClick={() => reactivatePatient(p, reload)}><RotateCcw />Reactivate</Button>
              ) : (
                <Button variant="destructive-soft" size="sm" onClick={() => confirmAction(suspendPatient(p, reload))}><Ban />Suspend</Button>
              )
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => copy(p.code ?? p.id)}><Copy />Copy ID</Button>
          </div>
        </div>
      </section>

      {/* KPI tiles */}
      <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Consults" value={count(p.consults)} hint={`${count(p.appointmentCount ?? 0)} appointments in all`} icon={Video} />
        <StatTile label="Pharmacy orders" value={count(p.orderCount ?? a?.orders.length ?? 0)} icon={Pill} />
        <StatTile label="Lab bookings" value={count(p.labBookingCount ?? a?.bookings.length ?? 0)} icon={FlaskConical} />
        <StatTile label="Lifetime value" value={rupee(p.lifetimeValue ?? 0)} hint="Paid minus refunds" gold={p.isMember} icon={Wallet} />
        <StatTile label="Last activity" value={<span className="text-[20px]">{relative(p.lastActivityAt)}</span>} hint={p.lastActivityAt ? dateTime(p.lastActivityAt) : 'No activity yet'} icon={ActivityIcon} />
      </div>

      <Panel>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            {/* A tab whose list this role can't read is left out (it would only ever say 0). */}
            {can('appointments.view') ? <TabsTrigger value="appointments">Appointments{a ? ` (${a.appointments.length})` : ''}</TabsTrigger> : null}
            {can('pharmacy.view') ? <TabsTrigger value="orders">Pharmacy{a ? ` (${a.orders.length})` : ''}</TabsTrigger> : null}
            {can('labs.view') ? <TabsTrigger value="labs">Lab tests{a ? ` (${a.bookings.length})` : ''}</TabsTrigger> : null}
            {can('payments.view') ? <TabsTrigger value="payments">Payments{a ? ` (${a.transactions.length})` : ''}</TabsTrigger> : null}
            {can('membership.view') ? <TabsTrigger value="membership">Subscription</TabsTrigger> : null}
            <TabsTrigger value="addresses">Addresses ({p.addresses.length})</TabsTrigger>
            <TabsTrigger value="documents">Documents ({p.documentCount})</TabsTrigger>
            <TabsTrigger value="notes">Notes ({p.noteCount})</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <Overview p={p} canEdit={canEdit} onChanged={reload} />
          </TabsContent>

          <TabsContent value="appointments">
            {!a ? <Skeleton className="h-40" /> : a.appointments.length ? (
              <ul className="divide-y divide-ink-50">
                {a.appointments.map((x) => <Row key={x.id} left={`${x.doctorName} · ${humanize(x.mode)}`} sub={`${x.id} · ${dateTime(x.scheduledAt)}${x.specialty ? ` · ${x.specialty}` : ''}`} right={<StatusBadge status={x.status} />} />)}
              </ul>
            ) : <EmptyState title="No appointments" body="Consultations this patient books appear here." />}
            {a?.appointments.length ? <p className="mt-2 text-caption text-ink-400">Latest {a.appointments.length}. Manage appointments in <Link className="text-brand-700 underline" href="/appointments">Appointments</Link>.</p> : null}
          </TabsContent>

          <TabsContent value="orders">
            {!a ? <Skeleton className="h-40" /> : a.orders.length ? (
              <ul className="divide-y divide-ink-50">
                {a.orders.map((x) => <Row key={x.id} onClick={() => setOrder(x)} left={`${count(x.itemCount)} item${x.itemCount === 1 ? '' : 's'} · ${rupee(x.total)}`} sub={`${x.id} · ${dateTime(x.placedAt)}${x.pharmacyName ? ` · ${x.pharmacyName}` : ''}`} right={<StatusBadge status={x.status} />} />)}
              </ul>
            ) : <EmptyState title="No pharmacy orders" />}
          </TabsContent>

          <TabsContent value="labs">
            {!a ? <Skeleton className="h-40" /> : a.bookings.length ? (
              <ul className="divide-y divide-ink-50">
                {a.bookings.map((x) => <Row key={x.id} href={LIVE ? `/labs?open=${encodeURIComponent(x.id)}` : undefined} left={x.testName} sub={`${x.id} · ${x.labName} · ${dateTime(x.slotAt)}`} right={<StatusBadge status={x.status} />} />)}
              </ul>
            ) : <EmptyState title="No lab bookings" />}
          </TabsContent>

          <TabsContent value="payments">
            {!a ? <Skeleton className="h-40" /> : a.transactions.length ? (
              <ul className="divide-y divide-ink-50">
                {a.transactions.map((x) => <Row key={x.id} left={`${x.title} · ${rupee(x.amount)}`} sub={`${x.id} · ${dateTime(x.at)}${x.method ? ` · ${x.method}` : ''}`} right={<StatusBadge status={x.status} />} />)}
              </ul>
            ) : <EmptyState title="No payments" />}
            <p className="mt-2 text-caption text-ink-400">Lifetime value {rupee(p.lifetimeValue ?? 0)}: every paid amount minus refunds, across consultations, pharmacy, diagnostics and subscriptions.</p>
          </TabsContent>

          <TabsContent value="membership">
            {can('membership.edit') && !p.isMember && p.status !== 'suspended' ? <Button className="mb-4" onClick={() => void giveSubscription(p, reload)}><Gift />Give subscription</Button> : null}
            <Membership p={p} activity={a?.membership ?? null} />
          </TabsContent>

          <TabsContent value="addresses">
            {p.addresses.length ? (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {p.addresses.map((ad) => (
                  <li key={ad.id} className="rounded-tile border border-ink-100 p-3 text-body-sm">
                    <div className="mb-1 flex items-center gap-2">
                      <MapPin className="size-4 text-ink-400" />
                      <span className="font-medium text-ink-800">{humanize(ad.label)}</span>
                      {ad.isDefault ? <StatusBadge label="Default" tone="info" /> : null}
                    </div>
                    <p className="text-ink-700">{ad.line}</p>
                    <p className="text-ink-500">{[ad.area, ad.city, ad.pincode].filter(Boolean).join(', ')}</p>
                    <p className="tnum mt-1 text-caption text-ink-400">Phone {ad.phone}</p>
                    {canEdit ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Button variant="ghost" size="sm" onClick={() => editAddress(p, ad, reload)}><Pencil />Edit</Button>
                        {!ad.isDefault ? <Button variant="ghost" size="sm" onClick={() => void makeDefaultAddress(p, ad, reload)}><MapPin />Make default</Button> : null}
                        <Button variant="ghost" size="sm" onClick={() => removeAddress(p, ad, reload)}><Trash2 />Remove</Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No saved addresses" body="Patients add delivery and collection addresses in the app." />}
            {canEdit && p.medical.some((m) => m.isSelf) ? (
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => addAddress(p, reload)}><Plus />Add address</Button>
            ) : null}
          </TabsContent>

          <TabsContent value="documents">
            <Documents id={p.id} />
          </TabsContent>

          <TabsContent value="notes">
            <Notes id={p.id} canAdd={canEdit} onChanged={patient.reload} />
          </TabsContent>

          <TabsContent value="activity">
            <Activity id={p.id} />
          </TabsContent>
        </Tabs>
      </Panel>

      <Sheet open={Boolean(order)} onOpenChange={(o) => !o && setOrder(null)}>
        {order ? (
          <SheetContent
            title={order.id}
            description={dateTime(order.placedAt)}
            badge={<StatusBadge status={order.status} />}
            footer={<Button variant="secondary" onClick={() => router.push('/pharmacy')}><ExternalLink />Pharmacy orders</Button>}
          >
            <KV items={[['Pharmacy', order.pharmacyName || 'Not assigned'], ['Deliver to', order.address || '—'], ['Prescription', order.rxRequired ? (order.rxVerified ? 'Verified' : 'Awaiting verification') : 'Not required'], ['Cancellation', order.cancelReason ?? '—']]} />
            <SectionTitle>Items</SectionTitle>
            {order.lines?.length ? <OrderLines lines={order.lines} /> : <p className="text-body-sm text-ink-500">{count(order.itemCount)} items</p>}
            <SectionTitle>Bill</SectionTitle>
            <dl className="tnum space-y-1 text-body-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd>{rupee(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">KDC+ Plus saving</dt><dd>{order.memberSaving ? `−${rupee(order.memberSaving)}` : '—'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd>{order.delivery ? rupee(order.delivery) : 'Free'}</dd></div>
              <div className="flex justify-between border-t border-ink-50 pt-1 font-medium text-ink-900"><dt>Total</dt><dd>{rupee(order.total)}</dd></div>
            </dl>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}

function BackLink() {
  return (
    <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
      <Link href="/patients"><ArrowLeft />All patients</Link>
    </Button>
  )
}

function Overview({ p, canEdit, onChanged }: { p: PatientDetail; canEdit: boolean; onChanged: () => void }) {
  const self = p.medical.find((m) => m.isSelf)
  const family = p.medical.filter((m) => !m.isSelf)
  const list = (items: string[], empty: string) => (items.length ? items.join(', ') : <span className="text-ink-400">{empty}</span>)
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <InfoCard icon={UserRound} title="Profile" tint="from-blue-500 to-blue-600">
          <KV
            items={[
              ['Patient code', p.code ?? p.id],
              ['Account ID', p.id],
              ['Mobile', p.mobile || '—'],
              ['Mobile network', networkLabel(p.mobileNetwork)],
              ['Email', p.email || '—'],
              ['City', p.city || '—'],
              ['State', p.state || '—'],
              ['Registered', dateTime(p.registeredAt)],
              ['Consent to store health data', p.consentAt ? dateTime(p.consentAt) : <span key="c" className="text-caution-700">Not given yet</span>],
              ['Family members', count(p.familyCount ?? family.length)],
            ]}
          />
        </InfoCard>
        <InfoCard icon={Smartphone} title="Sign-in and devices" tint="from-violet-500 to-violet-600">
          {p.access ? (
            <KV
              items={[
                ['Last sign-in', p.access.lastLoginAt ? <When key="l" iso={p.access.lastLoginAt} /> : 'Never'],
                ['Last seen', p.access.lastSeenAt ? <When key="s" iso={p.access.lastSeenAt} /> : '—'],
                ['Devices', count(p.access.devices)],
                ['Active sessions', count(p.access.activeSessions)],
                ['Last IP', p.access.lastIp ?? '—'],
                ['Last device', p.access.lastDevice ?? '—'],
              ]}
            />
          ) : <p className="text-body-sm text-ink-500">Not available.</p>}
        </InfoCard>
      </div>
      <div className="space-y-4">
        <InfoCard icon={ShieldCheck} title="Medical information" tint="from-cyan-500 to-cyan-600" actions={canEdit && self?.memberId ? <Button variant="ghost" size="sm" onClick={() => editMedical(p, self, onChanged)}><Pencil />Edit</Button> : null}>
          {self ? (
            <KV
              items={[
                ['Blood group', self.blood || '—'],
                ['Height · weight', [self.heightCm ? `${self.heightCm} cm` : null, self.weightKg ? `${self.weightKg} kg` : null].filter(Boolean).join(' · ') || '—'],
                ['Allergies', self.allergies.length ? <span key="a" className="font-medium text-critical-700">{self.allergies.join(', ')}</span> : <span key="a" className="text-ink-400">No known allergies</span>],
                ['Conditions', list(self.conditions, 'None recorded')],
                ['Medications', list(self.medications, 'None recorded')],
                ['Surgeries', list(self.surgeries, 'None recorded')],
                ['Emergency contact', self.emergencyContact ? `${self.emergencyContact.name} (${self.emergencyContact.relation}) · ${self.emergencyContact.mobile}` : '—'],
              ]}
            />
          ) : <p className="text-body-sm text-ink-500">The patient hasn’t finished their profile in the app.</p>}
          <p className="mt-3 text-caption text-ink-400">Entered by the patient in the app{canEdit ? ', or by support (recorded in Activity)' : ''}.</p>
        </InfoCard>
        <InfoCard icon={Users} title="Family" tint="from-fuchsia-500 to-fuchsia-600" actions={canEdit && self ? <Button variant="ghost" size="sm" onClick={() => addMember(p, onChanged)}><Plus />Add member</Button> : null}>
          {family.length ? (
            <ul className="divide-y divide-ink-50">
              {family.map((f) => (
                <li key={`${f.name}-${f.relation}`} className="py-2 text-body-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-ink-800">{f.name}</span>
                    <span className="tnum text-caption text-ink-500">{f.relation} · {f.age} yrs · {f.gender}{f.blood ? ` · ${f.blood}` : ''}</span>
                  </div>
                  {f.allergies.length ? <p className="mt-0.5 text-caption font-medium text-critical-700">Allergies: {f.allergies.join(', ')}</p> : null}
                  {f.conditions.length ? <p className="mt-0.5 text-caption text-ink-500">Conditions: {f.conditions.join(', ')}</p> : null}
                  {canEdit && f.memberId ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Button variant="ghost" size="sm" onClick={() => editMember(p, f, onChanged)}><Pencil />Edit</Button>
                      <Button variant="ghost" size="sm" onClick={() => editMedical(p, f, onChanged)}><ShieldCheck />Medical</Button>
                      <Button variant="ghost" size="sm" onClick={() => removeMember(p, f, onChanged)}><Trash2 />Remove</Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-body-sm text-ink-500">No family members added.</p>}
        </InfoCard>
      </div>
    </div>
  )
}


function Membership({ p, activity }: { p: PatientDetail; activity: { planName: string; status: string; discount: number; pricePaid: number; startedAt: string; renewsAt: string; saved?: Record<string, number> } | null }) {
  const m = p.membership
  if (!m && !activity) return <EmptyState title="Not a KDC+ Plus subscriber" body="Subscribers get discounts on consultations, medicines and lab tests." />
  const saved = activity?.saved ? Object.values(activity.saved).reduce((t, n) => t + n, 0) : null
  return (
    <div className="max-w-2xl">
      <div className="mb-3 flex items-center gap-2">
        <Crown className="size-5 text-gold-600" />
        <span className="font-display text-title-sm text-ink-900">{m?.plan ?? activity?.planName}</span>
        <StatusBadge status={m?.status ?? activity?.status ?? ''} />
      </div>
      <KV
        items={[
          ['Subscription', m?.code ?? '—'],
          ['Since', date(m?.startedAt ?? activity?.startedAt)],
          ['Renews', date(m?.renewsAt ?? activity?.renewsAt)],
          ['Auto-renew', m ? (m.autoRenew ? 'On' : 'Off') : '—'],
          ...(activity ? ([['Discount', `${activity.discount}%`], ['Paid', activity.pricePaid ? rupee(activity.pricePaid) : 'Free, given by KDC+']] as [string, React.ReactNode][]) : []),
          ...(saved !== null ? ([['Saved so far', rupee(saved)]] as [string, React.ReactNode][]) : []),
        ]}
      />
      <p className="mt-3 text-caption text-ink-400">Extend, cancel or change auto-renew in <Link className="text-brand-700 underline" href="/subscriptions">Subscriptions</Link>.</p>
    </div>
  )
}

function Documents({ id }: { id: string }) {
  const fetcher = useCallback(() => listPatientDocuments(id), [id])
  const docs = useResource(fetcher, id)
  const [opening, setOpening] = useState<string | null>(null)
  if (docs.error) return <ErrorState message={docs.error} onRetry={docs.reload} />
  if (!docs.data) return <Skeleton className="h-32" />
  if (!docs.data.length) return <EmptyState title="No documents" body="Reports and prescriptions the patient files in the app appear here." />
  const open = async (d: PatientDocument) => {
    setOpening(d.id)
    try {
      await openPatientDocument(d)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setOpening(null)
    }
  }
  return (
    <ul className="divide-y divide-ink-50">
      {docs.data.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-3 py-2">
          <span className="flex min-w-0 items-center gap-2.5">
            <FileText className="size-4 shrink-0 text-ink-400" />
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink-800">{d.title}</span>
              <span className="tnum block truncate text-caption text-ink-400">{humanize(d.kind)}{d.memberName ? ` · ${d.memberName}` : ''} · {date(d.createdAt)} · {Math.max(1, Math.round(d.sizeBytes / 1024))} KB</span>
            </span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => void open(d)} disabled={opening === d.id}>{opening === d.id ? 'Opening…' : 'Download'}</Button>
        </li>
      ))}
    </ul>
  )
}

function Notes({ id, canAdd, onChanged }: { id: string; canAdd: boolean; onChanged: () => void }) {
  const fetcher = useCallback(() => listPatientNotes(id), [id])
  const notes = useResource(fetcher, id)
  const [body, setBody] = useState('')
  const [pinned, setPinned] = useState(false)
  const [busy, setBusy] = useState(false)
  const left = MAX_NOTE - body.length

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim() || left < 0 || busy) return
    setBusy(true)
    try {
      await act(() => addPatientNote(id, body.trim(), pinned), 'Note added')
      setBody('')
      setPinned(false)
      notes.reload()
      onChanged()
    } catch {
      // act() showed the error; keep the text.
    } finally {
      setBusy(false)
    }
  }
  const togglePin = async (n: PatientNote) => {
    try {
      await act(() => setPatientNotePinned(id, n.id, !n.pinned), n.pinned ? 'Note unpinned' : 'Note pinned')
      notes.reload()
    } catch {
      // shown by act()
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        {notes.error ? <ErrorState message={notes.error} onRetry={notes.reload} /> : !notes.data ? <Skeleton className="h-32" /> : notes.data.length ? (
          <ul className="space-y-2">
            {notes.data.map((n) => (
              <li key={n.id} className={cn('rounded-tile border p-3', n.pinned ? 'border-gold-200 bg-gold-50/60' : 'border-ink-100')}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 text-body-sm break-words whitespace-pre-wrap text-ink-800">{n.body}</p>
                  {canAdd ? (
                    <Button variant="ghost" size="icon-sm" onClick={() => void togglePin(n)} aria-label={n.pinned ? 'Unpin note' : 'Pin note'} title={n.pinned ? 'Unpin' : 'Pin to top'}>
                      {n.pinned ? <PinOff /> : <Pin />}
                    </Button>
                  ) : n.pinned ? <Pin className="size-4 text-gold-600" aria-label="Pinned" /> : null}
                </div>
                <p className="mt-1.5 text-caption text-ink-400">
                  {n.pinned ? <span className="mr-1 font-medium text-gold-700">Pinned ·</span> : null}
                  {n.author ?? 'Former staff member'} · <When iso={n.createdAt} />
                </p>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No notes yet" body="Internal notes help the next person who talks to this patient." />}
      </div>
      <aside>
        {canAdd ? (
          <form onSubmit={add} className="rounded-tile border border-ink-100 p-3">
            <label htmlFor="note-body" className="mb-1 flex items-center gap-1.5 text-body-sm font-medium text-ink-800"><StickyNote className="size-4 text-ink-400" />Add an internal note</label>
            <Textarea id="note-body" value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={MAX_NOTE + 200} placeholder="e.g. Prefers calls after 6 pm; daughter manages bookings." aria-describedby="note-help" />
            <div id="note-help" className="mt-1 flex items-center justify-between text-caption">
              <span className="text-ink-400">Staff only; never shown to the patient.</span>
              <span className={cn('tnum', left < 0 ? 'text-critical-700' : 'text-ink-400')}>{count(left)}</span>
            </div>
            <label className="mt-2 flex items-center gap-2 text-body-sm text-ink-700">
              <Checkbox checked={pinned} onCheckedChange={(v) => setPinned(v === true)} aria-label="Pin to top" />
              Pin to top
            </label>
            <Button type="submit" className="mt-3 w-full" disabled={busy || !body.trim() || left < 0}>{busy ? 'Adding…' : 'Add note'}</Button>
          </form>
        ) : (
          <p className="rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">Adding notes needs the Patients edit permission.</p>
        )}
      </aside>
    </div>
  )
}

function Activity({ id }: { id: string }) {
  const [views, setViews] = useState(false)
  const [page, setPage] = useState(1)
  const [tick, setTick] = useState(0)
  const key = `${id}|${views}|${page}|${tick}`
  const [state, setState] = useState<{ key: string; rows: PatientTimelineEntry[]; total: number; error: string | null } | null>(null)

  useEffect(() => {
    let alive = true
    getPatientTimeline(id, page, views).then(
      (r) => alive && setState((s) => ({ key, rows: page > 1 && s ? [...s.rows.filter((x) => !r.rows.some((y) => y.id === x.id)), ...r.rows] : r.rows, total: r.total, error: null })),
      (e: Error) => alive && setState((s) => ({ key, rows: s?.rows ?? [], total: s?.total ?? 0, error: e.message })),
    )
    return () => {
      alive = false
    }
  }, [id, page, views, key])

  const loading = state?.key !== key
  const rows = state?.rows ?? []
  const more = state ? rows.length < state.total : false
  const toggleViews = (v: boolean) => {
    setState(null)
    setPage(1)
    setViews(v)
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-caption text-ink-500"><History className="size-4" />From the audit log: who did what, when and from where.</p>
        <label className="flex items-center gap-2 text-body-sm text-ink-700">
          <Checkbox checked={views} onCheckedChange={(v) => toggleViews(v === true)} aria-label="Include record views" />
          Include record views
        </label>
      </div>
      {state?.error && !rows.length ? <ErrorState message={state.error} onRetry={() => setTick((t) => t + 1)} /> : !state ? <Skeleton className="h-40" /> : !rows.length ? <EmptyState title="No activity recorded" /> : (
        <ol className="relative border-l border-ink-100 pl-4">
          {rows.map((e) => <TimelineItem key={e.id} e={e} />)}
        </ol>
      )}
      {more ? <Button variant="secondary" size="sm" className="mt-3" onClick={() => setPage((n) => n + 1)} disabled={loading}>{loading ? 'Loading…' : 'Load older'}</Button> : null}
      {state && rows.length ? <p className="tnum mt-2 text-caption text-ink-400">{count(rows.length)} of {count(state.total)} entries</p> : null}
    </div>
  )
}

const ACTOR_LABEL: Record<string, string> = { admin: 'Staff', patient: 'Patient', system: 'System', doctor: 'Doctor', agent: 'Field agent', pharmacy: 'Pharmacy', anonymous: 'Unknown' }

export function TimelineItem({ e }: { e: PatientTimelineEntry }) {
  const changes = e.changes && Object.keys(e.changes).length ? e.changes : null
  const diff = changes && typeof changes.before === 'object' && typeof changes.after === 'object' ? { before: changes.before as Record<string, unknown>, after: changes.after as Record<string, unknown> } : null
  const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  const tone = /blocked|deleted/.test(e.action) ? 'bg-critical-500' : /activated|bought|registered|created/.test(e.action) ? 'bg-vital-500' : /viewed|revealed|exported/.test(e.action) ? 'bg-ink-300' : 'bg-brand-500'
  return (
    <li className="relative pb-4">
      <span className={cn('absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-2 ring-white', tone)} aria-hidden />
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium text-ink-800">{e.label}</span>
        <time dateTime={e.at} title={dateTime(e.at)} className="tnum text-caption text-ink-400">{dateTime(e.at)}</time>
      </div>
      <p className="text-caption text-ink-500">
        {e.actor ? `${e.actor.name ?? ACTOR_LABEL[e.actor.type] ?? e.actor.type}${e.actor.name ? ` · ${ACTOR_LABEL[e.actor.type] ?? e.actor.type}` : ''}` : 'System'}
        {e.ip ? <span className="tnum"> · IP {e.ip}</span> : null}
        {e.source === 'lifecycle' ? ' · lifecycle' : null}
      </p>
      {changes ? (
        <details className="mt-1 text-caption">
          <summary className="cursor-pointer text-brand-700 select-none">{diff ? 'Show before / after' : 'Show details'}</summary>
          {diff ? (
            <table className="mt-1 w-full max-w-lg text-left">
              <thead><tr className="text-ink-400"><th className="py-0.5 pr-3 font-medium">Field</th><th className="py-0.5 pr-3 font-medium">Before</th><th className="py-0.5 font-medium">After</th></tr></thead>
              <tbody>
                {Object.keys({ ...diff.before, ...diff.after }).map((k) => (
                  <tr key={k} className="align-top">
                    <td className="py-0.5 pr-3 text-ink-500">{humanize(k)}</td>
                    <td className="py-0.5 pr-3 break-all text-ink-500 line-through decoration-ink-300">{show(diff.before[k])}</td>
                    <td className="py-0.5 break-all text-ink-800">{k in diff.after ? show(diff.after[k]) : '(unchanged)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <dl className="mt-1 grid max-w-lg grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
              {Object.entries(changes).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-500">{humanize(k)}</dt>
                  <dd className="break-all text-ink-800">{show(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </details>
      ) : null}
    </li>
  )
}

const NETWORKS: Record<string, string> = { jio: 'Jio', airtel: 'Airtel', vi: 'Vi (Vodafone Idea)', bsnl: 'BSNL', other: 'Other' }
/** The operator as patients chose it at registration; — when they haven't. */
function networkLabel(code?: string) {
  return code ? (NETWORKS[code] ?? code) : '—'
}
