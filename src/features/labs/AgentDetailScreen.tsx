'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, ArrowLeft, Banknote, Bike, CheckCircle2, ChevronRight, Copy, Eye, History, IdCard, Loader2, MapPin, PackageX, Pencil, Phone, Pin, PinOff, Power, Scale, ShieldAlert, StickyNote, Timer } from 'lucide-react'
import { EmptyState, ErrorState, KV, Panel, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { AgentPasswordButton } from './AgentLogin'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, date, dateTime, dayMonth, humanize, rupee, time } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { cn } from '@/lib/utils'
import {
  addAgentNote,
  adjustAgentCash,
  depositAgentCash,
  getAgentCash,
  getAgentPerformance,
  getAgentTimeline,
  getFieldAgent,
  ID_PROOF_LABEL,
  DELIVERY_OUTCOME_LABEL,
  listAgentDeliveries,
  listAgentJobs,
  listAgentNotes,
  OUTCOME_LABEL,
  revealAgentContact,
  setAgentNotePinned,
  setAgentStatus,
  changeAgentMobile,
  VEHICLE_LABEL,
  type AgentContact,
  type AgentDelivery,
  type AgentJob,
  type AgentJobOutcome,
  type AgentNote,
  type AgentTimelineEntry,
  type AgentWeek,
  type CashEntry,
  type CashSummary,
  type DeliveryOutcome,
  type FieldAgentDetail,
} from '@/services/agents.service'
import { failureLabel } from '@/services/portal/delivery'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { Delta, Kpi, KpiStrip } from '../kdc-store/ui'
import { relative, usePatientUrl, When } from '../patients/shared'
import { OrderStatusBadge } from '../pharmacy-portal/order-wave2'
import { AGENTS_TITLE, AgentStatusBadge, bookingHref, CASH_WARN_AGENT, FAILED_DELIVERY_WARN_PCT, LiveState, ON_TIME_TARGET, orderHref, pctText, phoneIn, ServiceBadges } from './agent-shared'
import { BookingStatusBadge } from './shared'

const TABS = ['today', 'history', 'deliveries', 'performance', 'cash', 'coverage', 'profile', 'notes', 'activity'] as const
type Tab = (typeof TABS)[number]
const MAX_NOTE = 2000

const copy = (text: string) =>
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(`Copied ${text}`),
    () => toast.error('Couldn’t copy'),
  )

export const editAgentHref = (code: string) => `/labs/agents/${encodeURIComponent(code)}/edit`

/** The server takes a 3–255 character reason to deactivate (PATCH :code and bulk). */
export const deactivateReason = (r: string) => (r.length < 3 ? 'At least 3 characters.' : r.length > 255 ? 'At most 255 characters.' : undefined)

export function deactivateAgent(a: { code: string; name: string }, done: () => void) {
  confirmAction({
    title: `Deactivate ${a.name}?`,
    description: 'They get no new jobs and can’t use the agent app. Jobs already assigned stay with them until reassigned in Lab operations. Recorded in the audit log.',
    confirmLabel: 'Deactivate',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'e.g. On leave until 15 Dec', validate: deactivateReason },
    onConfirm: async (reason) => {
      await act(() => setAgentStatus(a.code, 'inactive', reason), 'Agent deactivated')
      done()
    },
  })
}
export const activateAgent = (a: { code: string }, done: () => void) => fire(() => setAgentStatus(a.code, 'active'), 'Agent activated', done)

/** Cash handed over by the agent: at most the cash in hand (the server checks it again under a lock). */
export function recordDeposit(a: { code: string; name: string }, inHand: number, done: () => void) {
  openForm<{ amount: number; reference: string; note: string }>({
    title: `Record cash deposit · ${a.name}`,
    description: `Cash in hand: ${rupee(inHand)}. Enter what was handed over to KDC+ and the slip or receipt number.`,
    fields: [
      { name: 'amount', label: 'Amount (₹)', type: 'number', required: true, min: 0.01, max: Math.floor(inHand * 100) / 100, validate: (v) => (Number(v) > inHand ? `At most ${rupee(inHand)}` : Number(v) <= 0 ? 'More than ₹0' : undefined) },
      { name: 'reference', label: 'Reference', required: true, placeholder: 'Deposit slip 004512 / HDFC Banjara Hills', hint: 'Bank slip, UPI reference or cash receipt number.', validate: (v) => (String(v).length < 2 ? 'At least 2 characters.' : String(v).length > 80 ? 'At most 80 characters.' : undefined) },
      { name: 'note', label: 'Note', type: 'textarea', full: true, placeholder: 'Optional', validate: (v) => (String(v).length > 255 ? 'At most 255 characters.' : undefined) },
    ],
    initial: { amount: inHand },
    submitLabel: 'Record deposit',
    onSubmit: async (v) => {
      await act(() => depositAgentCash(a.code, { amount: Number(v.amount), reference: v.reference, ...(v.note ? { note: v.note } : {}) }), (r) => `Deposit recorded · ${rupee(r.summary.cashInHand)} still in hand`)
      done()
    },
  })
}

/** A new sign-in number: the agent is signed out and signs in with it and the same password. */
function changeMobile(a: { code: string; name: string }, done: () => void) {
  openForm<{ mobile: string; reason: string }>({
    title: `Change mobile number · ${a.name}`,
    description: 'The new number becomes their sign-in username. They’re signed out of the agent app on every device and sign in again with the new number and the same password. Customers and dispatch see the new number.',
    fields: [
      { name: 'mobile', label: 'New mobile number', type: 'tel', required: true, placeholder: '98765 43210', validate: (v) => (/^[6-9]\d{9}$/.test(String(v).replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')) ? undefined : 'A 10-digit Indian mobile number.') },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true, full: true, placeholder: 'e.g. Agent changed SIM; confirmed on a call with their supervisor', validate: (v) => (String(v).trim().length < 5 ? 'At least 5 characters.' : String(v).length > 300 ? 'At most 300 characters.' : undefined) },
    ],
    submitLabel: 'Change number',
    onSubmit: async (v) => {
      await act(() => changeAgentMobile(a.code, v.mobile, v.reason.trim()), 'Mobile number changed · agent signed out')
      done()
    },
  })
}

function adjustCash(a: { code: string; name: string }, inHand: number, done: () => void) {
  openForm<{ amount: number; note: string }>({
    title: `Adjust cash · ${a.name}`,
    description: `A finance correction, recorded in the audit log. Positive adds to the cash in hand (${rupee(inHand)}), negative takes off; it can’t go below zero.`,
    fields: [
      { name: 'amount', label: 'Amount (₹, signed)', type: 'number', required: true, min: -inHand, max: 1_000_000, validate: (v) => (Number(v) === 0 ? 'Not zero' : inHand + Number(v) < 0 ? `At most −${rupee(inHand)}` : undefined) },
      { name: 'note', label: 'Reason', type: 'textarea', required: true, full: true, placeholder: 'e.g. Short by ₹50 at handover, written off', validate: (v) => (String(v).length < 3 ? 'At least 3 characters.' : String(v).length > 255 ? 'At most 255 characters.' : undefined) },
    ],
    submitLabel: 'Record adjustment',
    onSubmit: async (v) => {
      await act(() => adjustAgentCash(a.code, { amount: Number(v.amount), note: v.note }), 'Adjustment recorded')
      done()
    },
  })
}

export function AgentDetailScreen({ code }: { code: string }) {
  const url = usePatientUrl()
  const tab: Tab = (TABS as readonly string[]).includes(url.get('tab')) ? (url.get('tab') as Tab) : 'today'
  const setTab = (t: string) => url.set({ tab: t === 'today' ? null : t })
  const fetchAgent = useCallback(() => getFieldAgent(code), [code])
  const res = useResource(fetchAgent, code)
  const [contact, setContact] = useState<AgentContact | null>(null)
  const [revealing, setRevealing] = useState(false)
  const canEdit = can('agents.edit')

  if (res.error)
    return (
      <>
        <BackLink />
        <ErrorState message={res.error} onRetry={res.reload} />
      </>
    )
  if (!res.data)
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-32 rounded-card" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[86px] rounded-tile" />)}</div>
        <Skeleton className="h-72 rounded-card" />
      </div>
    )
  const a = res.data
  const delivers = a.services.includes('medicine_delivery')
  const canMobile = canEdit && a.status !== 'blocked'
  // A revealed number would be stale after the change, so it's hidden again.
  const editMobile = () => changeMobile(a, () => { setContact(null); res.reload() })
  const reveal = async () => {
    setRevealing(true)
    try {
      setContact(await revealAgentContact(a.code))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setRevealing(false)
    }
  }

  return (
    <>
      <BackLink />
      <section className="mb-3 rounded-card bg-white p-4 shadow-tile sm:p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-title-sm text-brand-700">{a.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-title-md text-ink-900">{a.name}</h1>
              <AgentStatusBadge status={a.status} />
              <ServiceBadges services={a.services} full />
            </div>
            <p className="tnum mt-0.5 text-body-sm text-ink-500">{[a.code, a.city, a.profile.vehicleType ? VEHICLE_LABEL[a.profile.vehicleType] : null, a.joinedOn ? `joined ${date(a.joinedOn)}` : null].filter(Boolean).join(' · ')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <LiveState state={a.liveState} job={a.currentJob} />
              <span className="tnum flex items-center gap-1.5 text-body-sm text-ink-600">
                {contact ? phoneIn(contact.mobile) : a.mobile}
                {contact ? null : (
                  <button type="button" onClick={() => void reveal()} disabled={revealing} className="grid size-7 place-items-center rounded-full text-ink-400 hover:bg-ink-50 hover:text-ink-700" aria-label="Reveal the mobile (recorded in the audit log)" title="Reveal (recorded in the audit log)">
                    {revealing ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />}
                  </button>
                )}
                {canMobile ? <button type="button" onClick={editMobile} className="text-caption font-medium text-brand-700 underline">Change</button> : null}
              </span>
              <span className="text-caption text-ink-400">Last active <When iso={a.lastActiveAt} /></span>
            </div>
            {a.status === 'blocked' ? <p className="mt-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">The account is blocked under Admin users: the agent can’t sign in or be assigned.</p> : null}
            {a.signIn?.passwordHelp && a.status !== 'blocked' ? (
              <div role="status" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-800">
                <ShieldAlert className="size-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  Asked for a new password <When iso={a.signIn.passwordHelp.at} /> from the agent app.{' '}
                  {canEdit && a.agentStatus === 'active' ? 'Reset it, then share it with them directly (call or in person): the support ticket closes on its own.' : 'Someone with Field agents edit access can reset it.'}{' '}
                  <Link className="font-medium underline" href={`/support?open=${encodeURIComponent(a.signIn.passwordHelp.ticket)}`}>Ticket {a.signIn.passwordHelp.ticket}</Link>
                </span>
                {canEdit && a.agentStatus === 'active' ? <AgentPasswordButton agent={a} onDone={res.reload} /> : null}
              </div>
            ) : null}
            {a.signIn && a.status !== 'blocked' ? (
              <p className={cn('mt-2 rounded-chip px-3 py-2 text-caption', !a.signIn.hasPassword ? 'bg-caution-50 text-caution-700' : 'bg-ink-50 text-ink-600')}>
                {!a.signIn.hasPassword
                  ? 'No app password yet: set one so they can sign in to the Agent app with their mobile number.'
                  : 'Signs in to the Agent app with their mobile number and the password you set. Only admins can change it: use Reset app password.'}
              </p>
            ) : null}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {contact ? (
              <Button size="sm" asChild>
                <a href={`tel:+91${contact.mobile}`}><Phone />Call</a>
              </Button>
            ) : null}
            {canEdit ? (
              <Button variant="secondary" size="sm" asChild>
                <Link href={editAgentHref(a.code)}><Pencil />Edit</Link>
              </Button>
            ) : null}
            {canEdit && a.agentStatus === 'active' && a.status !== 'blocked' ? <AgentPasswordButton agent={a} onDone={res.reload} /> : null}
            {canMobile ? <Button variant="secondary" size="sm" onClick={editMobile}><Phone />Change mobile</Button> : null}
            {canEdit && a.cash.cashInHand > 0 ? <Button variant="secondary" size="sm" onClick={() => recordDeposit(a, a.cash.cashInHand, res.reload)}><Banknote />Record deposit</Button> : null}
            {canEdit && a.status !== 'blocked' ? (
              a.agentStatus === 'active' ? (
                <Button variant="destructive-soft" size="sm" onClick={() => deactivateAgent(a, res.reload)}><Power />Deactivate</Button>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => activateAgent(a, res.reload)}><Power />Activate</Button>
              )
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => copy(a.code)}><Copy />Copy ID</Button>
          </div>
        </div>
      </section>

      <KpiStrip cols={5}>
        <Kpi label="Jobs today" value={<>{a.completedToday}<span className="text-ink-400">/{a.jobsToday}</span></>} hint={`${a.utilisationPct}% of ${a.capacity} a day`} tone={a.utilisationPct >= 100 ? 'warn' : 'default'} icon={Timer} />
        <Kpi label="On time · 30 days" value={pctText(a.onTimePct30d)} hint={a.collections30d ? `${count(a.collections30d)} collections` : 'No collections yet'} tone={a.onTimePct30d !== null && a.onTimePct30d < ON_TIME_TARGET ? 'alert' : 'default'} icon={Timer} />
        <Kpi label="Collections · 30 days" value={count(a.collections30d)} hint={a.rejectedRatePct30d ? `${pctText(a.rejectedRatePct30d, 1)} samples rejected` : 'No rejected samples'} />
        <Kpi label="Cash in hand" value={rupee(a.cashInHand)} hint={a.cash.heldSince ? `held since ${relative(a.cash.heldSince)}` : 'Reconciled'} tone={a.cashInHand >= CASH_WARN_AGENT ? 'warn' : 'default'} icon={Banknote} />
        <Kpi label="Code failures · 30 days" value={count(a.codeFailures30d)} hint="Wrong collection codes" tone={a.codeFailures30d > 0 ? 'alert' : 'default'} icon={ShieldAlert} />
      </KpiStrip>
      {delivers || a.deliveries.active || a.deliveries.delivered30d || a.deliveries.failed30d ? (
        <KpiStrip cols={3}>
          <Kpi label="Deliveries out now" value={count(a.deliveries.active)} hint={a.activeDeliveries[0] ? `${a.activeDeliveries[0].orderCode}${a.activeDeliveries[0].pharmacy ? ` · ${a.activeDeliveries[0].pharmacy.name}` : ''}` : delivers ? 'Free for a medicine order' : 'Medicine delivery skill removed'} icon={Bike} />
          <Kpi label="Delivered · 30 days" value={count(a.deliveries.delivered30d)} hint="Medicine orders" icon={CheckCircle2} />
          <Kpi label="Failed deliveries · 30 days" value={pctText(a.deliveries.failedPct30d)} hint={`${count(a.deliveries.failed30d)} failed attempt${a.deliveries.failed30d === 1 ? '' : 's'}`} tone={a.deliveries.failedPct30d !== null && a.deliveries.failedPct30d > FAILED_DELIVERY_WARN_PCT ? 'alert' : 'default'} icon={PackageX} />
        </KpiStrip>
      ) : null}

      <Panel>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="today">Today &amp; upcoming ({a.today.length + a.upcoming.length})</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
            {delivers || a.deliveries.active || a.deliveries.delivered30d || a.deliveries.failed30d ? <TabsTrigger value="deliveries">Deliveries{a.deliveries.active ? ` (${a.deliveries.active} out)` : ''}</TabsTrigger> : null}
            <TabsTrigger value="performance">Performance</TabsTrigger>
            <TabsTrigger value="cash">Cash</TabsTrigger>
            <TabsTrigger value="coverage">Coverage</TabsTrigger>
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="notes">Notes ({a.notes})</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="today"><Schedule a={a} /></TabsContent>
          <TabsContent value="history"><JobHistory code={a.code} /></TabsContent>
          <TabsContent value="deliveries"><Deliveries a={a} /></TabsContent>
          <TabsContent value="performance"><Performance code={a.code} /></TabsContent>
          <TabsContent value="cash"><Cash a={a} onChanged={res.reload} /></TabsContent>
          <TabsContent value="coverage"><Coverage a={a} /></TabsContent>
          <TabsContent value="profile"><Profile a={a} contact={contact} onReveal={() => void reveal()} onChangeMobile={canMobile ? editMobile : undefined} /></TabsContent>
          <TabsContent value="notes"><Notes code={a.code} canAdd={canEdit} onChanged={res.reload} /></TabsContent>
          <TabsContent value="activity"><Activity code={a.code} /></TabsContent>
        </Tabs>
      </Panel>
    </>
  )
}

function BackLink() {
  return (
    <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
      <Link href="/labs/agents"><ArrowLeft />{AGENTS_TITLE}</Link>
    </Button>
  )
}

const OUTCOME_TONE: Record<AgentJobOutcome, 'success' | 'pending' | 'danger' | 'neutral' | 'info'> = { collected: 'success', late: 'pending', missed: 'danger', cancelled: 'neutral', in_progress: 'info', upcoming: 'neutral' }

function JobRow({ j, showDate }: { j: AgentJob; showDate?: boolean }) {
  const href = bookingHref(j.code)
  const body = (
    <>
      <span className="tnum w-[76px] shrink-0 text-caption font-medium text-ink-800 sm:w-[92px] sm:text-body-sm">
        {showDate ? <span className="block text-caption font-normal text-ink-400">{dayMonth(j.slotStart)}</span> : null}
        {j.slot}
      </span>
      <span className="min-w-0 flex-1">
        <span className="tnum block truncate font-medium text-ink-800">{j.code}</span>
        <span className="mt-0.5 block sm:hidden">{j.outcome === 'late' || j.outcome === 'missed' || j.outcome === 'collected' ? <StatusBadge label={OUTCOME_LABEL[j.outcome]} tone={OUTCOME_TONE[j.outcome]} /> : <BookingStatusBadge status={j.status} />}</span>
        <span className="block truncate text-caption text-ink-400">{[j.locality, j.pincode !== j.locality ? j.pincode : null, j.lab?.name, j.people > 1 ? `${j.people} people` : null, j.paymentType === 'cash' ? `cash ${rupee(j.amount)}` : null].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {j.codeFailure ? <span title="Wrong collection code entered"><ShieldAlert className="size-4 text-critical-500" aria-label="Code failure" /></span> : null}
        <span className="hidden sm:inline-flex">{j.outcome === 'late' || j.outcome === 'missed' || j.outcome === 'collected' ? <StatusBadge label={OUTCOME_LABEL[j.outcome]} tone={OUTCOME_TONE[j.outcome]} /> : <BookingStatusBadge status={j.status} />}</span>
        {href ? <ChevronRight className="size-4 text-ink-300" aria-hidden /> : null}
      </span>
    </>
  )
  const cls = 'flex items-center gap-3 py-2'
  return <li>{href ? <Link href={href} className={cn(cls, '-mx-2 rounded-chip px-2 hover:bg-ink-50')}>{body}</Link> : <div className={cls}>{body}</div>}</li>
}

function Schedule({ a }: { a: FieldAgentDetail }) {
  const byDay = new Map<string, AgentJob[]>()
  for (const j of a.upcoming) {
    const d = date(j.slotStart)
    byDay.set(d, [...(byDay.get(d) ?? []), j])
  }
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section>
        <SectionTitle className="mt-0">Today</SectionTitle>
        {a.today.length ? <ol className="divide-y divide-ink-50">{a.today.map((j) => <JobRow key={j.code} j={j} />)}</ol> : <AllClearLine>No jobs today{a.status === 'active' ? ' — available to assign' : ''}.</AllClearLine>}
      </section>
      <section>
        <SectionTitle className="mt-0">Upcoming</SectionTitle>
        {byDay.size ? (
          [...byDay].map(([d, jobs]) => (
            <div key={d} className="mb-2">
              <p className="text-caption font-semibold tracking-wide text-ink-400 uppercase">{d}</p>
              <ol className="divide-y divide-ink-50">{jobs.map((j) => <JobRow key={j.code} j={j} />)}</ol>
            </div>
          ))
        ) : (
          <AllClearLine>Nothing scheduled after today.</AllClearLine>
        )}
      </section>
    </div>
  )
}

function AllClearLine({ children }: { children: React.ReactNode }) {
  return <p className="rounded-chip bg-ink-50/70 px-3 py-2 text-body-sm text-ink-500">{children}</p>
}

const OUTCOMES: (AgentJobOutcome | '')[] = ['', 'collected', 'late', 'missed', 'cancelled']

function JobHistory({ code }: { code: string }) {
  const [page, setPage] = useState(1)
  const [outcome, setOutcome] = useState<AgentJobOutcome | ''>('')
  const fetcher = useCallback(() => listAgentJobs(code, page, outcome), [code, page, outcome])
  const res = useResource(fetcher, `${code}|${page}|${outcome}`)
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / res.data.pageSize)) : 1
  return (
    <div>
      <div role="tablist" aria-label="Outcome" className="mb-2 flex flex-wrap gap-1.5">
        {OUTCOMES.map((o) => (
          <button key={o || 'all'} type="button" role="tab" aria-selected={outcome === o} onClick={() => { setOutcome(o); setPage(1) }} className={cn('h-8 rounded-full px-3 text-caption font-medium ring-1 ring-inset', outcome === o ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
            {o ? OUTCOME_LABEL[o] : 'All'}
          </button>
        ))}
      </div>
      {res.error ? <ErrorState message={res.error} onRetry={res.reload} /> : !res.data ? <Skeleton className="h-48" /> : !res.data.rows.length ? <AllClearLine>No past jobs{outcome ? ` marked ${OUTCOME_LABEL[outcome].toLowerCase()}` : ''}.</AllClearLine> : (
        <>
          <ol className="divide-y divide-ink-50">{res.data.rows.map((j) => <JobRow key={j.code} j={j} showDate />)}</ol>
          <div className="mt-3 flex items-center justify-between text-caption text-ink-500">
            <span className="tnum">{count(res.data.total)} jobs · page {page} of {pages}</span>
            <span className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Older</Button>
            </span>
          </div>
        </>
      )}
    </div>
  )
}

const DELIVERY_OUTCOMES: (DeliveryOutcome | '')[] = ['', 'out', 'delivered', 'failed']
const DELIVERY_TONE: Record<DeliveryOutcome, 'success' | 'danger' | 'info'> = { out: 'info', delivered: 'success', failed: 'danger' }

function DeliveryRow({ d }: { d: AgentDelivery }) {
  const href = orderHref(d.orderCode)
  const cod = d.paymentMethod === 'cod'
  const when = d.endedAt ?? d.dispatchedAt
  const body = (
    <>
      <span className="tnum w-[76px] shrink-0 text-caption text-ink-500 sm:w-[92px]">
        {when ? <><span className="block">{dayMonth(when)}</span>{time(when)}</> : '—'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="tnum block truncate font-medium text-ink-800">{d.orderCode}{d.attempt > 1 ? <span className="font-normal text-ink-400"> · attempt {d.attempt}</span> : null}</span>
        <span className="block truncate text-caption text-ink-500">{[d.pharmacy?.name, d.locality ? `to ${d.locality}` : null, d.slot].filter(Boolean).join(' · ')}</span>
        <span className="block truncate text-caption text-ink-400">
          {cod ? (d.cashCollectedPaise !== null ? `COD ${rupee(d.cashCollectedPaise / 100)} collected` : `COD ${rupee(d.amount)}`) : 'Prepaid'}
          {d.pickedUpAt ? ` · picked up ${time(d.pickedUpAt)}` : d.outcome === 'out' ? ' · not picked up yet' : ''}
          {!d.current && d.outcome === 'out' ? ' · given to someone else' : ''}
        </span>
        {d.outcome === 'failed' ? <span className="block truncate text-caption text-critical-700">{failureLabel(d.failureReason)}{d.note ? ` · “${d.note}”` : ''}</span> : null}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <StatusBadge label={DELIVERY_OUTCOME_LABEL[d.outcome] ?? d.outcome} tone={DELIVERY_TONE[d.outcome] ?? 'neutral'} />
        {d.status !== d.outcome && !(d.outcome === 'out' && d.status === 'out_for_delivery') ? <span className="hidden sm:inline-flex"><OrderStatusBadge status={d.status} /></span> : null}
      </span>
      {href ? <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden /> : null}
    </>
  )
  const cls = 'flex items-start gap-3 py-2'
  return <li>{href ? <Link href={href} className={cn(cls, '-mx-2 rounded-chip px-2 hover:bg-ink-50')}>{body}</Link> : <div className={cls}>{body}</div>}</li>
}

/** Medicine deliveries they rode (KDC+ fleet): out now first, then the history by outcome. */
function Deliveries({ a }: { a: FieldAgentDetail }) {
  const [page, setPage] = useState(1)
  const [outcome, setOutcome] = useState<DeliveryOutcome | ''>('')
  const fetcher = useCallback(() => listAgentDeliveries(a.code, page, outcome), [a.code, page, outcome])
  const res = useResource(fetcher, `${a.code}|${page}|${outcome}`)
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / res.data.pageSize)) : 1
  return (
    <div className="space-y-4">
      <section>
        <SectionTitle className="mt-0">Out now</SectionTitle>
        {a.activeDeliveries.length ? <ol className="divide-y divide-ink-50">{a.activeDeliveries.map((d) => <DeliveryRow key={`${d.orderCode}:${d.attempt}`} d={d} />)}</ol> : <AllClearLine>No medicine order out with {a.name.split(' ')[0]} now.</AllClearLine>}
      </section>
      <section>
        <SectionTitle>All deliveries</SectionTitle>
        <div role="tablist" aria-label="Outcome" className="mb-2 flex flex-wrap gap-1.5">
          {DELIVERY_OUTCOMES.map((o) => (
            <button key={o || 'all'} type="button" role="tab" aria-selected={outcome === o} onClick={() => { setOutcome(o); setPage(1) }} className={cn('h-8 rounded-full px-3 text-caption font-medium ring-1 ring-inset', outcome === o ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
              {o ? DELIVERY_OUTCOME_LABEL[o] : 'All'}
            </button>
          ))}
        </div>
        {res.error ? <ErrorState message={res.error} onRetry={res.reload} /> : !res.data ? <Skeleton className="h-48" /> : !res.data.rows.length ? <AllClearLine>No deliveries{outcome ? ` marked ${DELIVERY_OUTCOME_LABEL[outcome].toLowerCase()}` : ' yet'}.{!a.services.includes('medicine_delivery') ? ' Give the agent the Medicine delivery skill so pharmacies and KDC+ can send orders with them.' : ''}</AllClearLine> : (
          <>
            <ol className="divide-y divide-ink-50">{res.data.rows.map((d) => <DeliveryRow key={`${d.orderCode}:${d.attempt}`} d={d} />)}</ol>
            <div className="mt-3 flex items-center justify-between text-caption text-ink-500">
              <span className="tnum">{count(res.data.total)} deliveries · page {page} of {pages}</span>
              <span className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
                <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Older</Button>
              </span>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

const axis = { fontSize: 11, fill: '#657E94' }

function WeekTip({ active, payload }: { active?: boolean; payload?: { payload?: AgentWeek & { label: string } }[] }) {
  const w = payload?.[0]?.payload
  if (!active || !w) return null
  return (
    <div className="rounded-chip bg-white px-3 py-2 text-caption shadow-lift">
      <div className="mb-1 font-medium text-ink-700">Week of {w.label}</div>
      {[
        ['On time', count(w.onTime)],
        ['Late', count(w.late)],
        ['On-time %', pctText(w.onTimePct)],
        ['Code failures', count(w.codeFailures)],
        ['Cash collected', rupee(w.cashCollected)],
      ].map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 text-ink-500">{k}<span className="tnum font-medium text-ink-800">{v}</span></div>
      ))}
    </div>
  )
}

function Performance({ code }: { code: string }) {
  const fetcher = useCallback(() => getAgentPerformance(code), [code])
  const res = useResource(fetcher, code)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <Skeleton className="h-72" />
  const weeks = res.data.map((w) => ({ ...w, label: dayMonth(`${w.weekStart}T12:00:00+05:30`) }))
  const total = (k: keyof AgentWeek) => weeks.reduce((s, w) => s + Number(w[k] ?? 0), 0)
  const collections = total('collections')
  // The current week is still running: compare the last full week with the one before.
  const last = weeks.at(-2)
  const prev = weeks.at(-3)
  if (!total('jobs') && !total('cancelled') && !total('cashCollected')) return <EmptyState title="No jobs in the last 12 weeks" body="Weekly collections, on-time % and code failures appear here once the agent works." />
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Collections · 12 weeks', count(collections), null],
          ['On time · 12 weeks', pctText(collections ? (total('onTime') * 100) / collections : null), null],
          ['Code failures · 12 weeks', count(total('codeFailures')), null],
          ['Last full week', count(last?.collections ?? 0), prev?.collections ? (((last?.collections ?? 0) - prev.collections) * 100) / prev.collections : null],
        ].map(([k, v, d]) => (
          <div key={String(k)} className="rounded-tile border border-ink-100 px-3 py-2">
            <dt className="text-caption text-ink-500">{k}</dt>
            <dd className="tnum flex items-baseline gap-2 font-display text-[20px] font-bold text-ink-900">{v}{d !== null ? <span className="text-caption font-normal"><Delta value={d as number} /></span> : null}</dd>
          </div>
        ))}
      </dl>
      <section>
        <SectionTitle className="mt-0">Collections per week <span className="font-normal text-ink-400">· on time and late, with on-time %</span></SectionTitle>
        <div style={{ height: 240 }} role="img" aria-label="Collections per week for 12 weeks, on time and late, with the on-time percentage">
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: 240 }}>
            <ComposedChart data={weeks} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="#EDF2F7" />
              <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={16} />
              <YAxis yAxisId="n" tick={axis} axisLine={false} tickLine={false} allowDecimals={false} width={28} />
              <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tick={axis} axisLine={false} tickLine={false} tickFormatter={(v: number) => `${v}%`} width={36} />
              <Tooltip cursor={{ fill: '#EDF2F7' }} content={<WeekTip />} />
              <ReferenceLine yAxisId="p" y={ON_TIME_TARGET} stroke="#D97706" strokeDasharray="4 4" />
              <Bar yAxisId="n" dataKey="onTime" name="On time" stackId="c" fill="#0068C8" maxBarSize={26} isAnimationActive={false} />
              <Bar yAxisId="n" dataKey="late" name="Late" stackId="c" fill="#F59E0B" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
              <Line yAxisId="p" dataKey="onTimePct" name="On-time %" stroke="#0F2A44" strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1 flex flex-wrap gap-x-4 text-caption text-ink-500">
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#0068C8]" />On time</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#F59E0B]" />Late</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 bg-[#0F2A44]" />On-time %</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0 w-3 border-t border-dashed border-[#D97706]" />{ON_TIME_TARGET}% target</span>
        </p>
      </section>
      <section>
        <SectionTitle>By week</SectionTitle>
        <div className="scrollbar-thin overflow-x-auto">
          <table className="tnum w-full min-w-[520px] text-left text-body-sm">
            <thead className="text-caption text-ink-400">
              <tr>{['Week of', 'Jobs', 'Collected', 'Late', 'On time', 'Code failures', 'Rejected', 'Cash'].map((h) => <th key={h} className={cn('py-1.5 pr-3 font-medium', h !== 'Week of' && 'text-right')}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-ink-50">
              {[...weeks].reverse().map((w) => (
                <tr key={w.weekStart}>
                  <td className="py-1.5 pr-3 text-ink-700">{w.label}</td>
                  <td className="py-1.5 pr-3 text-right">{w.jobs}</td>
                  <td className="py-1.5 pr-3 text-right">{w.collections}</td>
                  <td className={cn('py-1.5 pr-3 text-right', w.late && 'text-caution-700')}>{w.late}</td>
                  <td className={cn('py-1.5 pr-3 text-right', w.onTimePct !== null && w.onTimePct < ON_TIME_TARGET && 'font-medium text-critical-700')}>{pctText(w.onTimePct)}</td>
                  <td className={cn('py-1.5 pr-3 text-right', w.codeFailures && 'text-critical-700')}>{w.codeFailures}</td>
                  <td className="py-1.5 pr-3 text-right">{w.rejected}</td>
                  <td className="py-1.5 text-right">{rupee(w.cashCollected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

const ENTRY_LABEL: Record<CashEntry['type'], string> = { collected: 'Collected', deposited: 'Deposited', adjustment: 'Adjustment' }

function Cash({ a, onChanged }: { a: FieldAgentDetail; onChanged: () => void }) {
  const [page, setPage] = useState(1)
  const fetcher = useCallback(() => getAgentCash(a.code, page), [a.code, page])
  // The agent's cash summary is in the key: a deposit or adjustment (here or from the header) reloads the agent and so the ledger.
  const res = useResource(fetcher, `${a.code}|${page}|${a.cash.cashInHand}|${a.cash.collected}|${a.cash.deposited}|${a.cash.adjusted}`)
  const s: CashSummary = res.data?.summary ?? a.cash
  const changed = () => {
    setPage(1)
    onChanged()
  }
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / res.data.pageSize)) : 1
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <dl className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Cash in hand', rupee(s.cashInHand), s.cashInHand >= CASH_WARN_AGENT],
            ['Held since', s.heldSince ? relative(s.heldSince) : 'Reconciled', false],
            ['Collected (all time)', rupee(s.collected), false],
            ['Deposited', rupee(s.deposited), false],
          ].map(([k, v, warn]) => (
            <div key={String(k)} className={cn('rounded-tile border px-3 py-2', warn ? 'border-caution-200 bg-caution-50/50' : 'border-ink-100')}>
              <dt className="text-caption text-ink-500">{k}</dt>
              <dd className={cn('tnum font-display text-[20px] font-bold', warn ? 'text-caution-700' : 'text-ink-900')}>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          {can('agents.edit') ? <Button size="sm" disabled={s.cashInHand <= 0} onClick={() => recordDeposit(a, s.cashInHand, changed)}><Banknote />Record deposit</Button> : null}
          {can('payments.approve') ? <Button variant="secondary" size="sm" onClick={() => adjustCash(a, s.cashInHand, changed)}><Scale />Adjust</Button> : null}
        </div>
      </div>
      <p className="mb-2 text-caption text-ink-400">
        Collected = cash the agent took at the doorstep: lab payments they recorded, and medicine orders (COD) they delivered as a KDC+ delivery agent. Deposits and adjustments are recorded here; the balance after each entry is shown.{s.lastDepositAt ? ` Last deposit ${dateTime(s.lastDepositAt)}.` : ''}
        {s.adjusted ? ` Adjustments so far ${rupee(s.adjusted)}.` : ''}
      </p>
      {res.error ? <ErrorState message={res.error} onRetry={res.reload} /> : !res.data ? <Skeleton className="h-48" /> : !res.data.rows.length ? <AllClearLine>No cash handled yet.</AllClearLine> : (
        <>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-body-sm">
              <thead className="text-caption text-ink-400">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">When</th>
                  <th className="py-1.5 pr-3 font-medium">Entry</th>
                  <th className="py-1.5 pr-3 font-medium">Reference</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Amount</th>
                  <th className="py-1.5 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {res.data.rows.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="tnum py-1.5 pr-3 whitespace-nowrap text-ink-600">{date(e.at)}<span className="block text-caption text-ink-400">{time(e.at)}</span></td>
                    <td className="py-1.5 pr-3">
                      <StatusBadge label={ENTRY_LABEL[e.type]} tone={e.type === 'collected' ? 'info' : e.type === 'deposited' ? 'success' : 'pending'} />
                      {e.by && e.type !== 'collected' ? <span className="block text-caption text-ink-400">by {e.by}</span> : null}
                    </td>
                    <td className="py-1.5 pr-3 text-ink-700">
                      {e.bookingCode ? (bookingHref(e.bookingCode) ? <Link className="tnum text-brand-700 hover:underline" href={bookingHref(e.bookingCode)!}>{e.bookingCode}</Link> : <span className="tnum">{e.bookingCode}</span>) : null}
                      {e.orderCode ? (
                        <span className="block">
                          {orderHref(e.orderCode) ? <Link className="tnum text-brand-700 hover:underline" href={orderHref(e.orderCode)!}>{e.orderCode}</Link> : <span className="tnum">{e.orderCode}</span>}
                          <span className="text-caption text-ink-400"> · medicine order (COD)</span>
                        </span>
                      ) : null}
                      {e.reference && e.type !== 'collected' ? <span className="block break-words">{e.reference}</span> : null}
                      {e.note && e.type !== 'collected' ? <span className="block text-caption text-ink-400">{e.note}</span> : null}
                    </td>
                    <td className={cn('tnum py-1.5 pr-3 text-right whitespace-nowrap', e.delta < 0 ? 'text-vital-700' : 'text-ink-800')}>{e.delta < 0 ? '−' : '+'}{rupee(Math.abs(e.delta))}</td>
                    <td className="tnum py-1.5 text-right font-medium whitespace-nowrap text-ink-900">{rupee(e.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <div className="mt-3 flex items-center justify-between text-caption text-ink-500">
              <span className="tnum">{count(res.data.total)} entries · page {page} of {pages}</span>
              <span className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</Button>
                <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Older</Button>
              </span>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

function Coverage({ a }: { a: FieldAgentDetail }) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section>
        <SectionTitle className="mt-0">Labs served <span className="font-normal text-ink-400">· last 90 days</span></SectionTitle>
        {a.labs.length ? (
          <ul className="divide-y divide-ink-50">
            {a.labs.map((l) => (
              <li key={l.code} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <Link href={`/labs/partners/${encodeURIComponent(l.code)}`} className="block truncate font-medium text-ink-800 hover:text-brand-700">{l.name}</Link>
                  <span className="tnum block text-caption text-ink-400">{l.code} · last job {relative(l.lastAt)}</span>
                </span>
                <span className="tnum shrink-0 text-body-sm text-ink-700">{count(l.jobs)} jobs</span>
              </li>
            ))}
          </ul>
        ) : <AllClearLine>No lab jobs in the last 90 days.</AllClearLine>}
      </section>
      <section>
        <SectionTitle className="mt-0">Pincodes covered</SectionTitle>
        {a.profile.servicePincodes.length ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Pincodes covered">
            {a.profile.servicePincodes.map((p) => <li key={p} className="tnum inline-flex items-center gap-1 rounded-chip bg-brand-50 px-2 py-0.5 text-caption font-medium text-brand-700"><MapPin className="size-3" />{p}</li>)}
          </ul>
        ) : <AllClearLine>No pincodes listed: assigned anywhere in {a.city ?? 'their city'}.</AllClearLine>}
        <KV className="mt-3" items={[['City', a.city ?? '—'], ['Home pincode', a.profile.homePincode ?? '—']]} />
        <p className="mt-2 text-caption text-ink-400">Bookings are assigned by city; pincodes guide dispatch and the board’s pincode filter.</p>
      </section>
    </div>
  )
}

function Profile({ a, contact, onReveal, onChangeMobile }: { a: FieldAgentDetail; contact: AgentContact | null; onReveal: () => void; onChangeMobile?: () => void }) {
  const p = a.profile
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section>
        <SectionTitle className="mt-0"><span className="inline-flex items-center gap-1.5"><IdCard className="size-4 text-ink-400" />Identity and KYC</span></SectionTitle>
        <KV
          items={[
            ['Agent code', a.code],
            ['Mobile', <span key="m" className="tnum">{contact ? phoneIn(contact.mobile) : <>{a.mobile} <button type="button" className="ml-1 text-caption text-brand-700 underline" onClick={onReveal}>Reveal</button></>}{onChangeMobile ? <button type="button" className="ml-2 text-caption text-brand-700 underline" onClick={onChangeMobile}>Change</button> : null}</span>],
            ['Email', contact ? (contact.email ?? '—') : (a.email ?? '—')],
            ['ID proof', p.idProofType ? `${ID_PROOF_LABEL[p.idProofType]} ····${p.idProofLast4 ?? ''}` : <span key="i" className="text-caution-700">Not recorded</span>],
            ['Joined', p.joinedOn ? date(p.joinedOn) : '—'],
            ['Registered', dateTime(a.createdAt)],
          ]}
        />
        <p className="mt-2 text-caption text-ink-400">Only the last 4 characters of an ID are kept; full ID numbers are never stored.</p>
      </section>
      <section>
        <SectionTitle className="mt-0"><span className="inline-flex items-center gap-1.5"><Bike className="size-4 text-ink-400" />Work</span></SectionTitle>
        <KV
          items={[
            ['Skills', <ServiceBadges key="s" services={p.services} full />],
            ['Capacity', `${p.capacityPerDay} collections a day`],
            ['Vehicle', p.vehicleType ? VEHICLE_LABEL[p.vehicleType] : '—'],
            ['Vehicle number', p.vehicleNumber ?? '—'],
            ['Home pincode', p.homePincode ?? '—'],
          ]}
        />
        <SectionTitle><span className="inline-flex items-center gap-1.5"><AlertTriangle className="size-4 text-ink-400" />Emergency contact</span></SectionTitle>
        <KV items={[['Name', p.emergencyName ? `${p.emergencyName}${p.emergencyRelation ? ` (${p.emergencyRelation})` : ''}` : '—'], ['Phone', contact?.emergencyPhone ? phoneIn(contact.emergencyPhone) : (p.emergencyPhone ?? '—')]]} />
        {can('agents.edit') ? (
          <Button variant="secondary" size="sm" className="mt-3" asChild>
            <Link href={editAgentHref(a.code)}><Pencil />Edit profile</Link>
          </Button>
        ) : null}
      </section>
    </div>
  )
}

function Notes({ code, canAdd, onChanged }: { code: string; canAdd: boolean; onChanged: () => void }) {
  const fetcher = useCallback(() => listAgentNotes(code), [code])
  const notes = useResource(fetcher, code)
  const [body, setBody] = useState('')
  const [pinned, setPinned] = useState(false)
  const [busy, setBusy] = useState(false)
  const left = MAX_NOTE - body.length
  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim() || left < 0 || busy) return
    setBusy(true)
    try {
      await act(() => addAgentNote(code, body.trim(), pinned), 'Note added')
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
  const togglePin = async (n: AgentNote) => {
    try {
      await act(() => setAgentNotePinned(code, n.id, !n.pinned), n.pinned ? 'Note unpinned' : 'Note pinned')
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
        ) : <AllClearLine>No notes yet. Internal notes help whoever dispatches this agent next.</AllClearLine>}
      </div>
      <aside>
        {canAdd ? (
          <form onSubmit={add} className="rounded-tile border border-ink-100 p-3">
            <label htmlFor="agent-note" className="mb-1 flex items-center gap-1.5 text-body-sm font-medium text-ink-800"><StickyNote className="size-4 text-ink-400" />Add an internal note</label>
            <Textarea id="agent-note" value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={MAX_NOTE + 200} placeholder="e.g. Knows Banjara Hills lanes well; prefers morning slots." aria-describedby="agent-note-help" />
            <div id="agent-note-help" className="mt-1 flex items-center justify-between text-caption">
              <span className="text-ink-400">Staff only; never shown in the agent app.</span>
              <span className={cn('tnum', left < 0 ? 'text-critical-700' : 'text-ink-400')}>{count(left)}</span>
            </div>
            <label className="mt-2 flex items-center gap-2 text-body-sm text-ink-700">
              <Checkbox checked={pinned} onCheckedChange={(v) => setPinned(v === true)} aria-label="Pin to top" />
              Pin to top
            </label>
            <Button type="submit" className="mt-3 w-full" disabled={busy || !body.trim() || left < 0}>{busy ? 'Adding…' : 'Add note'}</Button>
          </form>
        ) : (
          <p className="rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">Adding notes needs the Field agents edit permission.</p>
        )}
      </aside>
    </div>
  )
}

const ACTOR_LABEL: Record<string, string> = { admin: 'Staff', system: 'System', agent: 'Field agent', anonymous: 'Unknown' }

function Activity({ code }: { code: string }) {
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const key = `${page}|${attempt}`
  const [state, setState] = useState<{ rows: AgentTimelineEntry[]; total: number; error: string | null; key: string } | null>(null)
  useEffect(() => {
    let alive = true
    getAgentTimeline(code, page).then(
      (r) => alive && setState((s) => ({ rows: page > 1 && s ? [...s.rows, ...r.rows.filter((x) => !s.rows.some((y) => y.id === x.id))] : r.rows, total: r.total, error: null, key })),
      (e: Error) => alive && setState((s) => ({ rows: s?.rows ?? [], total: s?.total ?? 0, error: e.message, key })),
    )
    return () => {
      alive = false
    }
  }, [code, page, key])
  const rows = state?.rows ?? []
  const loading = state?.key !== key
  const failed = !loading && state?.error ? state.error : null
  const retry = () => setAttempt((n) => n + 1)
  return (
    <div>
      <p className="mb-3 flex items-center gap-1.5 text-caption text-ink-500"><History className="size-4" />From the audit log: who did what, when and from where.</p>
      {failed && !rows.length ? <ErrorState message={failed} onRetry={retry} /> : !state || (loading && !rows.length) ? <Skeleton className="h-40" /> : !rows.length ? <AllClearLine>No activity recorded.</AllClearLine> : (
        <ol className="relative border-l border-ink-100 pl-4">
          {rows.map((e) => {
            const tone = /deactivated|blocked/.test(e.action) ? 'bg-critical-500' : /activated|created|deposited/.test(e.action) ? 'bg-vital-500' : /revealed|exported|login/.test(e.action) ? 'bg-ink-300' : 'bg-brand-500'
            const changes = e.changes && Object.keys(e.changes).length ? e.changes : null
            return (
              <li key={e.id} className="relative pb-4">
                <span className={cn('absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-2 ring-white', tone)} aria-hidden />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium text-ink-800">{e.label}</span>
                  <time dateTime={e.at} className="tnum text-caption text-ink-400">{dateTime(e.at)}</time>
                </div>
                <p className="text-caption text-ink-500">
                  {e.actor ? `${e.actor.name ?? ACTOR_LABEL[e.actor.type] ?? e.actor.type}${e.actor.name ? ` · ${ACTOR_LABEL[e.actor.type] ?? humanize(e.actor.type)}` : ''}` : 'System'}
                  {e.ip ? <span className="tnum"> · IP {e.ip}</span> : null}
                </p>
                {changes ? (
                  <details className="mt-1 text-caption">
                    <summary className="cursor-pointer text-brand-700 select-none">Show details</summary>
                    <pre className="mt-1 max-w-lg overflow-x-auto rounded-chip bg-ink-50 p-2 text-[11px] whitespace-pre-wrap break-all text-ink-700">{JSON.stringify(changes, null, 1)}</pre>
                  </details>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
      {failed && rows.length ? (
        <p role="alert" className="mt-3 text-caption text-critical-700">
          Couldn’t load older entries: {failed}{' '}
          <button type="button" className="underline" onClick={retry}>Retry</button>
        </p>
      ) : null}
      {state && !failed && rows.length < state.total ? <Button variant="secondary" size="sm" className="mt-3" onClick={() => setPage((n) => n + 1)} disabled={loading}>{loading ? 'Loading…' : 'Load older'}</Button> : null}
      {state && rows.length ? <p className="tnum mt-2 text-caption text-ink-400">{count(rows.length)} of {count(state.total)} entries</p> : null}
    </div>
  )
}
