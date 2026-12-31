'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowLeft, Award, Ban, CalendarClock, CalendarOff, Copy, ExternalLink, Eye, EyeOff, FileText, History, Info, IndianRupee, Lock, LockOpen, MapPin, Pencil, Pin, PinOff, RotateCcw, ShieldCheck, Star, StickyNote, Timer, Trash2, TrendingUp, UserRound, UserX, Video, Wallet } from 'lucide-react'
import { DataTable, type Column } from '@/components/data/data-table'
import { Avatar, EmptyState, ErrorState, InfoCard, KV, Panel, SectionTitle, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime, humanize, rupee } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { errorText } from '@/lib/api/errors'
import { documentFile } from '@/services/live/verification.service'
import { todayIst } from '@/services/portal/patient-account'
import { cn } from '@/lib/utils'
import {
  addDoctorNote,
  getDoctor,
  getDoctorFinance,
  getDoctorPerformance,
  getDoctorSchedule,
  addDoctorTimeOff,
  removeDoctorTimeOff,
  getDoctorTimeline,
  getDoctorVerification,
  listDoctorAppointments,
  listDoctorNotes,
  listDoctorReviews,
  setDoctorAccountBlocked,
  setDoctorNotePinned,
  setDoctorReviewPublished,
} from '@/services/doctors.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { Dialog } from '@/components/ui/dialog'
import { ScheduleEditor } from './ScheduleEditor'
import { ApolloToggle } from './ApolloToggle'
import { can } from '@/store/session.store'
import type { Appointment, ConsultMode, DoctorDetail, DoctorTimeOffInput, DoctorVerificationRecord, DoctorPerformanceWindow, ListParams, PatientNote, PatientTimelineEntry } from '@/types'
import { TimelineItem } from '../patients/PatientDetailScreen'
import { ConsultsByMonth, EarningsByMonth, RatingTrend } from './charts'
import { changeDoctorStatus, editHref, markOnLeave, suspendDoctor } from './doctor-actions'
import { Commission, DoctorStatusBadge, Duty, MODE_LABEL, Rating, When, pct, relative, slotLabel, useDoctorUrl } from './shared'

const TABS = ['overview', 'schedule', 'appointments', 'earnings', 'reviews', 'verification', 'notes', 'activity'] as const
type Tab = (typeof TABS)[number]
const MAX_NOTE = 2000
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Audio consultations are retired; a legacy audio fee stays on the record but isn't shown here. */
const MODES: ConsultMode[] = ['video', 'clinic']

const copy = (text: string) =>
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(`Copied ${text}`),
    () => toast.error('Couldn’t copy'),
  )

const VERIFICATION_LABEL: Record<string, string> = { approved: 'Verified', draft: 'Not submitted', submitted: 'Submitted', in_review: 'In review', docs_requested: 'Documents requested', ready: 'Ready for decision', rejected: 'Rejected' }

export function DoctorProfile({ id }: { id: string }) {
  const url = useDoctorUrl()
  const finance = can('payouts.view')
  const canAppointments = can('appointments.view')
  const visible = TABS.filter((t) => (t !== 'earnings' || finance) && (t !== 'appointments' || canAppointments))
  const tab: Tab = (visible as readonly string[]).includes(url.get('tab')) ? (url.get('tab') as Tab) : 'overview'
  const setTab = (t: string) => url.set({ tab: t === 'overview' ? null : t, page: null })
  const fetchDoctor = useCallback(() => getDoctor(id), [id])
  const doctor = useResource(fetchDoctor, id)
  const canEdit = can('doctors.edit')

  if (doctor.error)
    return (
      <>
        <BackLink />
        <ErrorState message={doctor.error} onRetry={doctor.reload} />
      </>
    )
  if (!doctor.data)
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-36 rounded-card" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[100px] rounded-tile" />)}</div>
        <Skeleton className="h-72 rounded-card" />
      </div>
    )
  const d = doctor.data
  const reload = doctor.reload
  const practising = d.status !== 'applicant'
  const inQueue = d.application && ['submitted', 'in_review', 'docs_requested', 'ready'].includes(d.application.status)

  return (
    <>
      <BackLink />
      <section className="mb-4 overflow-hidden rounded-[22px] bg-white shadow-tile">
        <div className="hero-gradient h-20" aria-hidden />
        <div className="flex flex-wrap items-start gap-4 px-5 pb-5 sm:px-6">
          <span className="-mt-9 rounded-full bg-white p-1 shadow-card"><Avatar name={d.name} size="lg" /></span>
          <div className="min-w-0 flex-1 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-title-md text-ink-900">{d.name}</h1>
              <DoctorStatusBadge d={d} />
              <StatusBadge status={d.verificationStatus} label={VERIFICATION_LABEL[d.verificationStatus]} />
              {d.isApollo ? <StatusBadge label="Apollo" tone="info" /> : null}
              {practising ? <Duty duty={d.duty} className="ml-1" /> : null}
            </div>
            <p className="mt-0.5 text-body-sm text-ink-500">
              {[d.title, d.specialty, d.qualification, d.experience !== null ? `${d.experience} yrs` : null].filter(Boolean).join(' · ')}
            </p>
            <p className="tnum mt-0.5 flex flex-wrap items-center gap-x-2 text-body-sm text-ink-500">
              <span>{d.code}</span>
              <span>·</span>
              <Rating rating={d.rating} reviews={d.reviews} />
              {d.hospital ? <span>· {d.hospital}{d.city ? `, ${d.city}` : ''}</span> : null}
            </p>
            <ApolloToggle userId={d.id} value={Boolean(d.isApollo)} onChanged={reload} className="mt-3 max-w-md" />
            {d.hiddenReasons?.length ? (
              <div role="status" className="mt-2 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">
                <p className="font-semibold">Not shown in the patient app</p>
                <ul className="mt-0.5 list-disc pl-4">
                  {d.hiddenReasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {d.statusReason && d.status !== 'active' ? <p className={cn('mt-2 rounded-chip px-3 py-2 text-caption', d.status === 'suspended' ? 'bg-critical-50 text-critical-700' : 'bg-ink-50 text-ink-600')}>{humanize(d.status)}: {d.statusReason}</p> : null}
          </div>
          <div className="flex w-full flex-wrap gap-2">
            {canEdit ? (
              <Button variant="secondary" size="sm" asChild>
                <Link href={editHref(d)}><Pencil />Edit</Link>
              </Button>
            ) : null}
            {canEdit && practising ? (
              <>
                {d.status === 'active' ? <Button variant="secondary" size="sm" onClick={() => confirmAction(markOnLeave(d, reload))}><CalendarOff />Mark on leave</Button> : null}
                {d.status === 'on_leave' ? <Button variant="secondary" size="sm" onClick={() => void changeDoctorStatus(d, 'active', reload)}><RotateCcw />Mark active</Button> : null}
                {d.status === 'suspended' || d.status === 'inactive' ? <Button variant="secondary" size="sm" onClick={() => void changeDoctorStatus(d, 'active', reload)}><RotateCcw />Reactivate</Button> : null}
                {d.status !== 'suspended' ? <Button variant="destructive-soft" size="sm" onClick={() => confirmAction(suspendDoctor(d, reload))}><Ban />Suspend</Button> : null}
              </>
            ) : null}
            {/* The sign-in account (blocking signs the doctor out; a doctor who deactivated their own account comes back with Reactivate). */}
            {canEdit && d.accountStatus === 'blocked' ? (
              <Button variant="secondary" size="sm" onClick={() => confirmAction({ title: `Unblock ${d.name}’s login?`, description: 'They can sign in to the doctor app again. An account that never set a password goes back to invite pending.', confirmLabel: 'Unblock login', onConfirm: async () => { await act(() => setDoctorAccountBlocked(d.id, false), 'Login unblocked'); reload() } })}><LockOpen />Unblock login</Button>
            ) : canEdit && (d.accountStatus === 'active' || d.accountStatus === 'pending') ? (
              <Button variant="ghost" size="sm" onClick={() => confirmAction({ title: `Block ${d.name}’s login?`, description: 'They are signed out, taken off duty and can’t sign in to the doctor app until unblocked. All their upcoming appointments are cancelled and the patients fully refunded (unblocking doesn’t restore them). Recorded in the audit log.', confirmLabel: 'Block login', destructive: true, reason: { label: 'Reason', placeholder: 'Why is this login being blocked?', validate: (r) => (r.length < 3 || r.length > 255 ? '3 to 255 characters.' : undefined) }, onConfirm: async (reason) => { await act(() => setDoctorAccountBlocked(d.id, true, reason), 'Login blocked'); reload() } })}><Lock />Block login</Button>
            ) : null}
            {d.application && can('verification.view') ? (
              <Button variant={inQueue ? 'primary' : 'ghost'} size="sm" asChild>
                <Link href={inQueue ? `/doctors/verification/${encodeURIComponent(d.application.id)}` : '/doctors/approvals'}><ShieldCheck />{inQueue ? 'Review application' : 'View in verification'}</Link>
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => copy(d.code)}><Copy />Copy ID</Button>
          </div>
        </div>
      </section>

      <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile label="Consults (30 days)" value={count(d.consults30d)} hint={`${count(d.consults)} all time`} icon={Video} />
        <StatTile label="Rating" value={d.reviews ? d.rating.toFixed(2) : '—'} hint={d.reviews ? `${count(d.reviews)} reviews` : 'No reviews yet'} alert={d.reviews > 0 && d.rating < 3.5} icon={Star} />
        <StatTile label="No-show rate (90 days)" value={pct(d.noShowRate90d)} hint={`30d ${pct(d.noShowRate30d)} · cancelled ${pct(d.cancellationRate90d)}`} alert={(d.noShowRate30d ?? 0) >= 10 && (d.noShowRate30d ?? 0) > (d.noShowRate90d ?? 0)} icon={UserX} />
        {d.earnings30d ? (
          <>
            <StatTile label="Earnings (30 days)" value={rupee(d.earnings30d.net)} hint={`Gross ${rupee(d.earnings30d.gross)} · before TDS`} icon={IndianRupee} />
            <StatTile label="Pending payout" value={rupee(d.pendingPayout ?? 0)} hint="Earned, not yet paid out" icon={Wallet} />
          </>
        ) : (
          <>
            <StatTile label="Next free slot" value={<span className="text-[20px]">{d.nextSlotAt ? slotLabel(d.nextSlotAt) : '—'}</span>} hint={d.nextSlotAt ? 'In the next 7 days' : 'None in the next 7 days'} icon={CalendarClock} />
            <StatTile label="Last active" value={<span className="text-[20px]">{relative(d.lastActiveAt)}</span>} hint={d.lastActiveAt ? dateTime(d.lastActiveAt) : 'Never'} icon={Timer} />
          </>
        )}
      </div>

      <Panel>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="schedule">Schedule</TabsTrigger>
            {canAppointments ? <TabsTrigger value="appointments">Appointments</TabsTrigger> : null}
            {finance ? <TabsTrigger value="earnings">Earnings &amp; payouts</TabsTrigger> : null}
            <TabsTrigger value="reviews">Reviews ({count(d.reviews)})</TabsTrigger>
            <TabsTrigger value="verification">Documents &amp; verification</TabsTrigger>
            <TabsTrigger value="notes">Notes ({d.noteCount})</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="overview"><Overview d={d} /></TabsContent>
          <TabsContent value="schedule">{tab === 'schedule' ? <Schedule d={d} canEdit={canEdit} /> : null}</TabsContent>
          {canAppointments ? <TabsContent value="appointments">{tab === 'appointments' ? <Appointments d={d} /> : null}</TabsContent> : null}
          {finance ? <TabsContent value="earnings">{tab === 'earnings' ? <Earnings id={d.id} /> : null}</TabsContent> : null}
          <TabsContent value="reviews">{tab === 'reviews' ? <Reviews id={d.id} /> : null}</TabsContent>
          <TabsContent value="verification">{tab === 'verification' ? <Verification d={d} /> : null}</TabsContent>
          <TabsContent value="notes">{tab === 'notes' ? <Notes id={d.id} canAdd={canEdit} onChanged={reload} /> : null}</TabsContent>
          <TabsContent value="activity">{tab === 'activity' ? <Activity id={d.id} /> : null}</TabsContent>
        </Tabs>
      </Panel>
    </>
  )
}

function BackLink() {
  return (
    <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
      <Link href="/doctors"><ArrowLeft />All doctors</Link>
    </Button>
  )
}

const notOffered = <span className="text-ink-400">Not offered</span>

function Overview({ d }: { d: DoctorDetail }) {
  const perf = useResource(useCallback(() => getDoctorPerformance(d.id), [d.id]), d.id)
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <InfoCard icon={UserRound} title="Profile" tint="from-blue-500 to-blue-600">
          <KV
            items={[
              ['Doctor code', d.code],
              ['Specialty', [d.specialty, d.subSpecialty].filter(Boolean).join(' · ') || '—'],
              ['Gender', d.gender || '—'],
              ['Languages', d.languages.length ? d.languages.join(', ') : '—'],
              ['Joined', date(d.joinedAt)],
              ['Last active', <When key="la" iso={d.lastActiveAt} />],
            ]}
          />
          {d.about ? <p className="mt-3 text-body-sm text-ink-600">{d.about}</p> : null}
        </InfoCard>
        <InfoCard icon={Award} title="Credentials" tint="from-violet-500 to-violet-600">
          <KV
            items={[
              ['Qualification', d.qualification || '—'],
              ['Registration', d.regNo || '—'],
              ['Medical council', d.council || '—'],
              ['Verified on', d.verifiedAt ? date(d.verifiedAt) : <span key="v" className="text-caution-700">Not verified yet</span>],
              ['Experience', d.experience !== null ? `${d.experience} years` : '—'],
            ]}
          />
        </InfoCard>
        <InfoCard icon={MapPin} title="Contact and clinic" tint="from-cyan-500 to-cyan-600">
          <KV
            items={[
              ['Mobile', d.mobile || '—'],
              ['Email', d.email || '—'],
              ['Hospital', d.hospital || '—'],
              ['Clinic', d.clinic.name || '—'],
              ['Address', [d.clinic.address, d.locality, d.city, d.clinic.pincode].filter(Boolean).join(', ') || '—'],
              ['Clinic phone', d.clinic.phone || '—'],
            ]}
          />
        </InfoCard>
      </div>
      <div className="min-w-0 space-y-4">
        <InfoCard icon={IndianRupee} title="Fees by consultation type" tint="from-indigo-500 to-indigo-600">
          <ul className="grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <li key={m} className={cn('rounded-tile border bg-white p-3', d.fees[m] === null ? 'border-dashed border-ink-100' : 'border-ink-100')}>
                <div className="text-caption text-ink-500">{MODE_LABEL[m]}</div>
                <div className="tnum mt-0.5 font-display text-title-sm text-ink-900">{d.fees[m] === null ? notOffered : rupee(d.fees[m]!)}</div>
              </li>
            ))}
          </ul>
          <KV className="mt-3" items={[['Commission', <Commission key="c" c={d.commission} />], ['Free follow-up', d.freeFollowUp ? 'Yes' : 'No'], ['Slot length', `${d.slotMinutes} min`]]} />
          <p className="mt-2 text-caption text-ink-400">Doctors choose which consultation types they offer in the app. Fee and commission changes apply to new bookings only.</p>
        </InfoCard>
        <InfoCard icon={TrendingUp} title="Performance" tint="from-fuchsia-500 to-fuchsia-600">
          {perf.error ? <ErrorState message={perf.error} onRetry={perf.reload} /> : !perf.data ? <Skeleton className="h-40" /> : (
            <>
              <PerformanceTable w30={perf.data.windows.d30} w90={perf.data.windows.d90} />
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="mb-1 text-caption font-medium text-ink-600">Completed consultations by month</p>
                  <ConsultsByMonth data={perf.data.months} />
                </div>
                <div className="min-w-0">
                  <p className="mb-1 text-caption font-medium text-ink-600">Average rating by month</p>
                  <RatingTrend data={perf.data.months} />
                </div>
              </div>
            </>
          )}
        </InfoCard>
      </div>
    </div>
  )
}

function PerformanceTable({ w30, w90 }: { w30: DoctorPerformanceWindow; w90: DoctorPerformanceWindow }) {
  const rows: [string, (w: DoctorPerformanceWindow) => React.ReactNode][] = [
    ['Appointments ended', (w) => count(w.ended)],
    ['Completed', (w) => count(w.completed)],
    ['Cancelled', (w) => `${count(w.cancelled)} (${pct(w.cancellationRate)})`],
    ['Cancelled by the doctor', (w) => count(w.cancelledBy.doctor)],
    ['No-shows', (w) => `${count(w.noShows)} (${pct(w.noShowRate)})`],
    ['Average consult length', (w) => (w.avgDurationMinutes === null ? '—' : `${w.avgDurationMinutes} min`)],
    ['Ratings · average', (w) => `${count(w.ratings)} · ${w.avgRating === null ? '—' : w.avgRating.toFixed(2)}`],
  ]
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-body-sm">
        <thead>
          <tr className="text-left text-caption text-ink-400">
            <th className="py-1 pr-3 font-medium" />
            <th className="py-1 pr-3 text-right font-medium">30 days</th>
            <th className="py-1 text-right font-medium">90 days</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-50">
          {rows.map(([label, f]) => (
            <tr key={label}>
              <td className="py-1.5 pr-3 text-ink-600">{label}</td>
              <td className="tnum py-1.5 pr-3 text-right text-ink-800">{f(w30)}</td>
              <td className="tnum py-1.5 text-right text-ink-800">{f(w90)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const TIME_OFF_REASONS = ['leave', 'personal', 'meeting', 'emergency', 'other'] as const

function Schedule({ d, canEdit }: { d: DoctorDetail; canEdit: boolean }) {
  const id = d.id
  const res = useResource(useCallback(() => getDoctorSchedule(id), [id]), id)
  const [editing, setEditing] = useState(false)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <Skeleton className="h-60" />
  const s = res.data
  const today = todayIst()
  const addTimeOff = () =>
    openForm<{ reason: DoctorTimeOffInput['reason']; fromDate: string; toDate: string; allDay: boolean; startTime: string; endTime: string; note: string }>({
      title: `Add time off · ${d.name}`,
      description: 'Patients can’t book in this time. Appointments already booked in it are cancelled and the patients refunded in full.',
      fields: [
        { name: 'reason', label: 'Reason', type: 'select', required: true, options: TIME_OFF_REASONS.map((r) => ({ value: r, label: humanize(r) })) },
        { name: 'allDay', label: 'All day', type: 'switch' },
        { name: 'fromDate', label: 'From', type: 'date', required: true, validate: (v) => (String(v) < today ? 'Not in the past.' : undefined) },
        { name: 'toDate', label: 'To', type: 'date', required: true, validate: (v, all) => (String(v) < String(all.fromDate) ? 'On or after the start date.' : undefined) },
        { name: 'startTime', label: 'Start time', type: 'time', hint: 'When not all day.', validate: (v, all) => (!all.allDay && !v ? 'Set a start time, or choose all day.' : undefined) },
        { name: 'endTime', label: 'End time', type: 'time', validate: (v, all) => (!all.allDay && (!v || String(v) <= String(all.startTime)) ? 'After the start time.' : undefined) },
        { name: 'note', label: 'Note (optional)', type: 'textarea', full: true, placeholder: 'e.g. Called in sick' },
      ],
      initial: { reason: 'leave', allDay: true, fromDate: today, toDate: today },
      submitLabel: 'Add time off',
      onSubmit: async (v) => {
        const r = await addDoctorTimeOff(id, { reason: v.reason, fromDate: v.fromDate, toDate: v.toDate, allDay: v.allDay, ...(v.allDay ? {} : { startTime: v.startTime, endTime: v.endTime }), ...(v.note ? { note: v.note } : {}) })
        toast.success(r.cancelledAppointments.length ? `Time off added · ${r.cancelledAppointments.length} appointment${r.cancelledAppointments.length === 1 ? '' : 's'} cancelled and refunded` : 'Time off added')
        res.reload()
      },
    })
  const removeTimeOff = (b: (typeof s.upcomingBlocks)[number]) =>
    confirmAction({
      title: 'Remove this time off?',
      description: 'Patients can book these hours again. Appointments it cancelled stay cancelled.',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        await act(() => removeDoctorTimeOff(id, b.id), 'Time off removed')
        res.reload()
      },
    })
  const block = (b: (typeof s.upcomingBlocks)[number], removable = false) => (
    <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-sm">
      <span>
        <span className="font-medium text-ink-800">{humanize(b.reason)}</span>
        <span className="tnum text-ink-500"> · {b.fromDate === b.toDate ? date(b.fromDate) : `${date(b.fromDate)} – ${date(b.toDate)}`}{b.allDay ? ' · all day' : ` · ${b.startTime}–${b.endTime}`}</span>
      </span>
      <span className="flex items-center gap-2">
        {b.note ? <span className="text-caption text-ink-400">{b.note}</span> : null}
        {removable ? (
          <Button variant="ghost" size="sm" onClick={() => removeTimeOff(b)} aria-label={`Remove time off from ${b.fromDate}`}>
            <Trash2 />
          </Button>
        ) : null}
      </span>
    </li>
  )
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="min-w-0">
        <SectionTitle className="mt-0">Weekly hours</SectionTitle>
        <p className="mb-2 text-caption text-ink-500">
          {s.weeklyHours} hours a week · {s.slotMinutes}-minute slots{s.breakFrom ? ` · break ${s.breakFrom}–${s.breakTo}` : ''} · {s.onDuty ? 'switched on duty' : 'off duty'}
        </p>
        <ul className="divide-y divide-ink-50">
          {s.days.map((d) => (
            <li key={d.weekday} className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-sm">
              <span className="w-24 font-medium text-ink-800">{WEEKDAYS[d.weekday]}</span>
              <span className="tnum flex-1 text-ink-600">{d.on ? d.sessions.map((x) => `${x.from}–${x.to}`).join(', ') : <span className="text-ink-300">Not working</span>}</span>
              <span className="text-caption text-ink-400">{d.modes.map((m) => MODE_LABEL[m]).join(' · ')}</span>
            </li>
          ))}
        </ul>
        {canEdit ? (
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setEditing(true)}>
            <Pencil />
            Edit timings
          </Button>
        ) : (
          <p className="mt-2 text-caption text-ink-400">Set by the doctor in the app, or by operations with doctor edit access.</p>
        )}
        <Dialog open={editing} onOpenChange={setEditing}>
          {editing ? <ScheduleEditor doctorId={id} name={d.name} schedule={s} offered={d.modes} onCancel={() => setEditing(false)} onSaved={() => (setEditing(false), res.reload())} /> : null}
        </Dialog>
      </div>
      <div className="min-w-0 space-y-5">
        <section>
          <SectionTitle className="mt-0">Next 7 days</SectionTitle>
          <ul className="grid grid-cols-7 gap-1.5" aria-label="Free slots per day">
            {s.week.map((w) => (
              <li key={w.date} className={cn('rounded-tile border p-1.5 text-center', w.blocked ? 'border-caution-200 bg-caution-50' : w.free ? 'border-ink-100' : 'border-dashed border-ink-100')} title={w.blocked ? 'Blocked all day' : `${w.free} free, ${w.taken} taken${w.firstFree ? `, first free ${w.firstFree}` : ''}`}>
                <div className="text-caption text-ink-400">{WEEKDAYS[w.weekday].slice(0, 3)} {Number(w.date.slice(8, 10))}</div>
                <div className={cn('tnum font-medium', w.blocked ? 'text-caution-700' : w.free ? 'text-ink-800' : 'text-ink-300')}>{w.blocked ? 'Off' : w.free}</div>
                <div className="text-[10px] text-ink-400">{w.blocked ? 'blocked' : w.free === 1 ? 'free slot' : 'free slots'}</div>
              </li>
            ))}
          </ul>
          {s.nextSlots.length ? (
            <p className="mt-2 flex flex-wrap gap-1.5 text-caption">
              {s.nextSlots.slice(0, 8).map((x) => <span key={x.startsAt} className="tnum rounded-chip bg-brand-50 px-2 py-0.5 text-brand-700">{slotLabel(x.startsAt)}</span>)}
            </p>
          ) : <p className="mt-2 text-body-sm text-ink-500">No free slots in the next 7 days.</p>}
        </section>
        <section>
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Upcoming time off</SectionTitle>
            {canEdit ? (
              <Button variant="secondary" size="sm" onClick={addTimeOff}>
                <CalendarOff />
                Add time off
              </Button>
            ) : null}
          </div>
          {s.upcomingBlocks.length ? <ul className="divide-y divide-ink-50">{s.upcomingBlocks.map((b) => block(b, canEdit))}</ul> : <p className="text-body-sm text-ink-500">None planned.</p>}
        </section>
        {s.recentBlocks.length ? (
          <section>
            <SectionTitle>Recent time off (60 days)</SectionTitle>
            <ul className="divide-y divide-ink-50">{s.recentBlocks.map((b) => block(b))}</ul>
          </section>
        ) : null}
      </div>
    </div>
  )
}

const apptColumns: Column<Appointment>[] = [
  { key: 'id', header: 'Appointment', cell: (a) => <span className="tnum font-medium text-ink-800">{a.id}</span> },
  { key: 'scheduledAt', header: 'When', sortable: true, cell: (a) => <span className="tnum whitespace-nowrap">{dateTime(a.scheduledAt)}</span> },
  { key: 'patientName', header: 'Patient', hideBelow: 'md', cell: (a) => a.patientName },
  { key: 'mode', header: 'Type', hideBelow: 'md', cell: (a) => MODE_LABEL[a.mode] },
  { key: 'fee', header: 'Fee', sortable: true, align: 'right', hideBelow: 'lg', cell: (a) => <span className="tnum">{rupee(a.fee)}</span> },
  { key: 'status', header: 'Status', sortable: true, cell: (a) => <StatusBadge status={a.status} /> },
]

function Appointments({ d }: { d: DoctorDetail }) {
  const fetcher = useCallback((p: ListParams) => listDoctorAppointments(d, p), [d])
  return (
    <>
      <DataTable fetcher={fetcher} columns={apptColumns} rowKey={(a) => a.id} searchPlaceholder="Search code, patient" defaultSort={{ key: 'scheduledAt', dir: 'desc' }} pageSize={10} emptyTitle="No appointments" emptyBody="Consultations booked with this doctor appear here." />
      <p className="mt-2 text-caption text-ink-400">Reschedule, cancel or refund in <Link className="text-brand-700 underline" href="/appointments">Appointments</Link>.</p>
    </>
  )
}

function Earnings({ id }: { id: string }) {
  const res = useResource(useCallback(() => getDoctorFinance(id), [id]), id)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (res.loading && !res.data) return <Skeleton className="h-60" />
  const f = res.data
  if (!f) return <EmptyState title="Finance details are hidden" body="Earnings, payouts and bank details need the Payouts view permission." />
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Gross fees (6 months)" value={rupee(f.totals.gross)} />
        <StatTile label="Commission" value={rupee(f.totals.commission)} hint={<Commission c={f.commission} />} />
        <StatTile label="TDS deducted" value={rupee(f.totals.tds)} hint="Section 194J" />
        <StatTile label="Paid out" value={rupee(f.totals.paidOut)} />
        <StatTile label="Pending" value={rupee(f.pending.total)} hint={`${rupee(f.pending.available)} cleared · ${rupee(f.pending.clearing)} clearing`} />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0">
          <SectionTitle className="mt-0">Doctor’s share by month</SectionTitle>
          <EarningsByMonth data={f.months} />
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-body-sm">
              <thead>
                <tr className="text-left text-caption text-ink-400">
                  {['Month', 'Consults', 'Gross', 'Commission', 'Net', 'TDS', 'Paid out'].map((h, i) => <th key={h} className={cn('py-1 pr-3 font-medium', i > 0 && 'text-right')}>{h}</th>)}
                </tr>
              </thead>
              <tbody className="tnum divide-y divide-ink-50 whitespace-nowrap">
                {f.months.map((m) => (
                  <tr key={m.month}>
                    <td className="py-1.5 pr-3 text-ink-700">{m.month}</td>
                    <td className="py-1.5 pr-3 text-right">{count(m.consults)}</td>
                    <td className="py-1.5 pr-3 text-right">{rupee(m.gross)}</td>
                    <td className="py-1.5 pr-3 text-right text-ink-500">{rupee(m.commission)}</td>
                    <td className="py-1.5 pr-3 text-right font-medium">{rupee(m.net)}</td>
                    <td className="py-1.5 pr-3 text-right text-ink-500">{rupee(m.tds)}</td>
                    <td className="py-1.5 pr-3 text-right">{rupee(m.paidOut)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="space-y-3">
          <Panel title="Payout account">
            {f.bank ? (
              <>
                <KV className="sm:grid-cols-1" items={[['Bank', f.bank.bankName], ['Account', <span key="a" className="tnum">{f.bank.account}</span>], ['Holder', f.bank.holder], ['IFSC', f.bank.ifsc], ['Type', f.bank.type], ['PAN', f.bank.pan], ['Status', <StatusBadge key="s" status={f.bank.status} />]]} />
                {f.bank.failureReason ? <p className="mt-2 text-caption text-critical-700">{f.bank.failureReason}</p> : null}
                <p className="mt-2 text-caption text-ink-400">Masked. The full number is shown per payout in <Link className="text-brand-700 underline" href="/finance/payouts">Payouts</Link> (needs payout approval; each view is audited).</p>
              </>
            ) : <p className="text-body-sm text-ink-500">Not added. The doctor adds a bank account in the app before payouts can be sent.</p>}
          </Panel>
        </aside>
      </div>
      <section>
        <SectionTitle><span className="inline-flex items-center gap-1.5"><Wallet className="size-4 text-ink-400" />Payouts</span></SectionTitle>
        {f.payouts.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-body-sm">
              <thead>
                <tr className="text-left text-caption text-ink-400">
                  {['Payout', 'Cycle', 'Consults', 'Net', 'TDS', 'Status', 'UTR / reason'].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="tnum divide-y divide-ink-50 whitespace-nowrap">
                {f.payouts.map((p) => (
                  <tr key={p.code}>
                    <td className="py-1.5 pr-3 font-medium text-ink-800">{p.code}</td>
                    <td className="py-1.5 pr-3">{date(p.cycle)}</td>
                    <td className="py-1.5 pr-3">{count(p.consults)}</td>
                    <td className="py-1.5 pr-3">{rupee(p.net)}</td>
                    <td className="py-1.5 pr-3 text-ink-500">{rupee(p.tds)}</td>
                    <td className="py-1.5 pr-3"><StatusBadge status={p.status} /></td>
                    <td className="py-1.5 pr-3 text-caption text-ink-500">{p.utr ?? p.failureReason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="No payouts yet" body="Payouts are built each cycle from cleared earnings." />}
      </section>
    </div>
  )
}

function Reviews({ id }: { id: string }) {
  const [page, setPage] = useState(1)
  const [rating, setRating] = useState<number | undefined>()
  const key = `${id}|${page}|${rating ?? ''}`
  const res = useResource(useCallback(() => listDoctorReviews(id, page, rating), [id, page, rating]), key)
  const canModerate = can('doctors.edit')
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <Skeleton className="h-60" />
  const r = res.data
  const max = Math.max(1, ...Object.values(r.distribution))
  const pages = Math.max(1, Math.ceil(r.total / r.pageSize))
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside>
        <div className="flex items-baseline gap-2">
          <span className="tnum font-display text-[32px] text-ink-900">{r.average === null ? '—' : r.average.toFixed(2)}</span>
          <span className="text-caption text-ink-500">{count(r.count)} ratings · {count(r.published)} public</span>
        </div>
        <ul className="mt-3 space-y-1" aria-label="Rating distribution; choose a row to filter">
          {(['5', '4', '3', '2', '1'] as const).map((k) => (
            <li key={k}>
              <button type="button" onClick={() => { setRating(rating === Number(k) ? undefined : Number(k)); setPage(1) }} className={cn('flex w-full items-center gap-2 rounded-chip px-1 py-0.5 text-caption hover:bg-ink-50', rating === Number(k) && 'bg-brand-50')} aria-pressed={rating === Number(k)}>
                <span className="w-6 text-ink-600">{k}<Star className="ml-0.5 inline size-3 fill-gold-400 text-gold-400" /></span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-50"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(r.distribution[k] / max) * 100}%` }} /></span>
                <span className="tnum w-8 text-right text-ink-500">{count(r.distribution[k])}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-caption text-ink-400">Patients aren’t named: reviews are anonymous to the doctor and the public.</p>
      </aside>
      <div className="min-w-0">
        {r.rows.length ? (
          <ul className="divide-y divide-ink-50">
            {r.rows.map((x) => (
              <li key={x.id} className="py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Rating rating={x.rating} reviews={1} compact />
                  {x.tags.map((t) => <span key={t} className="rounded-chip bg-ink-50 px-1.5 py-0.5 text-caption text-ink-600">{t}</span>)}
                  {!x.published ? <StatusBadge label="Hidden" tone="neutral" /> : null}
                  {canModerate ? (
                    x.published ? (
                      <Button variant="ghost" size="sm" onClick={() => confirmAction({ title: 'Hide this review?', description: 'Patients won’t see it and it stops counting towards the public rating. Recorded in the audit log.', confirmLabel: 'Hide review', destructive: true, onConfirm: async () => { await act(() => setDoctorReviewPublished(id, x.id, false), 'Review hidden'); res.reload() } })}><EyeOff />Hide</Button>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => fire(() => setDoctorReviewPublished(id, x.id, true), 'Review shown again', res.reload)}><Eye />Show</Button>
                    )
                  ) : null}
                  <span className="tnum ml-auto text-caption text-ink-400">{x.appointmentCode} · {MODE_LABEL[x.mode as ConsultMode] ?? x.mode} · <When iso={x.createdAt} /></span>
                </div>
                {x.note ? <p className="mt-1 text-body-sm text-ink-700">{x.note}</p> : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState title={rating ? `No ${rating}-star reviews` : 'No reviews yet'} body="Patients rate a consultation after it ends." />}
        {pages > 1 ? (
          <div className="mt-3 flex items-center gap-2 text-caption text-ink-500">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span className="tnum">Page {page} of {pages}</span>
            <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Opens an uploaded document in a new tab (the content route needs the session, so it's fetched first). */
async function openDocument(fileId: string, label: string) {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null // the new tab can't reach back into this one
  try {
    const f = await documentFile(Number(fileId))
    const url = URL.createObjectURL(f.blob)
    if (tab) tab.location.href = url
    else window.location.href = url
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    toast.error(`Couldn’t open the ${label.toLowerCase()}: ${errorText(e)}`)
  }
}

const OPEN_CYCLE = ['submitted', 'in_review', 'docs_requested', 'ready']

/** Where verification stands and the one thing to do next, with the way in to the step-by-step review. */
function VerificationNextStep({ d, v }: { d: DoctorDetail; v: DoctorVerificationRecord }) {
  const open = v.cycles.find((c) => !c.decidedAt && OPEN_CYCLE.includes(c.status))
  const required = v.documents.filter((x) => x.required)
  const docsDone = required.filter((x) => x.state === 'verified').length
  const qualsDone = v.qualifications.filter((q) => q.state === 'verified').length
  const councilDone = open?.councilCheck === 'matched'
  const href = open ? `/doctors/verification/${encodeURIComponent(open.id)}` : null
  const mayReview = can('verification.view')

  if (v.status === 'approved') {
    return (
      <div className="mb-5 flex items-start gap-3 rounded-tile border border-vital-200 bg-vital-50 p-4">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-vital-700" />
        <div>
          <p className="font-medium text-ink-900">Verified{v.verifiedAt ? ` on ${date(v.verifiedAt)}` : ''}</p>
          <p className="text-body-sm text-ink-600">{d.name}’s documents, qualifications and council registration were checked and approved.</p>
        </div>
      </div>
    )
  }
  if (!open) {
    const draft = v.status === 'draft' || !v.cycles.length
    return (
      <div className="mb-5 flex items-start gap-3 rounded-tile border border-ink-100 bg-ink-50 p-4">
        <Info className="mt-0.5 size-5 shrink-0 text-ink-500" />
        <div>
          <p className="font-medium text-ink-900">{draft ? 'Waiting for the doctor to submit' : v.status === 'rejected' ? 'Application rejected' : 'Nothing to review right now'}</p>
          <p className="text-body-sm text-ink-600">
            {draft
              ? `${d.name} hasn’t submitted the application yet. Once they upload their documents and submit in the doctor app, it appears here with a “Start verification” button.`
              : v.status === 'rejected'
                ? 'If they re-apply in the doctor app, the new application appears here for review.'
                : 'There is no open application for this doctor.'}
          </p>
        </div>
      </div>
    )
  }

  const waiting = open.status === 'docs_requested'
  const started = docsDone + qualsDone > 0 || councilDone
  const steps: { label: string; detail: string; done: boolean }[] = [
    { label: 'Check each document', detail: `${docsDone} of ${required.length} required verified`, done: required.length > 0 && docsDone === required.length },
    { label: 'Verify qualifications', detail: v.qualifications.length ? `${qualsDone} of ${v.qualifications.length} verified` : 'None added', done: qualsDone === v.qualifications.length },
    { label: 'Check the council register', detail: open.councilCheck === 'mismatch' ? 'Didn’t match' : councilDone ? 'Matched' : 'Not checked yet', done: councilDone },
    { label: 'Approve or reject', detail: 'Unlocks when everything above is done', done: false },
  ]
  return (
    <div className={cn('mb-5 rounded-tile border p-4', waiting ? 'border-ink-100 bg-ink-50' : 'border-brand-200 bg-brand-50')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-ink-900">{waiting ? 'Waiting for the doctor to re-upload documents' : started ? 'Verification in progress' : 'This application is ready to verify'}</p>
          <p className="text-body-sm text-ink-600">
            {waiting
              ? `You asked for: ${open.requestMessage ?? 'more documents'}. The review continues when they upload them.`
              : `Submitted ${dateTime(open.submittedAt)} · review due ${dateTime(open.slaDueAt)}. Open the review to see each document side by side and verify it.`}
          </p>
        </div>
        {href && mayReview ? (
          <Button asChild size="md">
            <Link href={href}><ShieldCheck />{waiting ? 'Open the review' : started ? 'Continue verification' : 'Start verification'}</Link>
          </Button>
        ) : null}
      </div>
      <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((st, i) => (
          <li key={st.label} className="flex items-start gap-2 rounded-chip bg-white/70 px-3 py-2 ring-1 ring-ink-100">
            <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold', st.done ? 'bg-vital-600 text-white' : 'bg-ink-100 text-ink-600')}>{st.done ? '✓' : i + 1}</span>
            <span className="min-w-0">
              <span className="block text-body-sm font-medium text-ink-800">{st.label}</span>
              <span className="block text-caption text-ink-500">{st.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      {!mayReview ? <p className="mt-3 text-caption text-ink-500">Verifying doctors needs the Verification permission. Ask an administrator who has it.</p> : null}
    </div>
  )
}

function Verification({ d }: { d: DoctorDetail }) {
  const res = useResource(useCallback(() => getDoctorVerification(d.id), [d.id]), d.id)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <Skeleton className="h-60" />
  const v = res.data
  const open = v.cycles.find((c) => !c.decidedAt && OPEN_CYCLE.includes(c.status))
  const reviewHref = open && can('verification.view') ? `/doctors/verification/${encodeURIComponent(open.id)}` : null
  return (
    <>
      <VerificationNextStep d={d} v={v} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <section>
            <SectionTitle className="mt-0">Documents</SectionTitle>
            <ul className="divide-y divide-ink-50">
              {v.documents.map((x) => (
                <li key={x.type} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <FileText className="size-4 shrink-0 text-ink-400" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink-800">{x.label}{x.required ? '' : ' (optional)'}</span>
                      <span className="block truncate text-caption text-ink-400">{x.file ? `${x.file.name} · ${Math.max(1, Math.round(x.file.sizeBytes / 1024))} KB` : 'Not uploaded'}{x.reviewedAt ? ` · reviewed ${date(x.reviewedAt)}` : ''}{x.note ? ` · ${x.note}` : ''}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {x.file ? (
                      <Button variant="ghost" size="sm" onClick={() => openDocument(x.file!.id, x.label)} aria-label={`View ${x.label}`}><ExternalLink />View</Button>
                    ) : null}
                    {x.state === 'review' && reviewHref ? (
                      <Button variant="secondary" size="sm" asChild><Link href={reviewHref}>Verify</Link></Button>
                    ) : null}
                    <StatusBadge status={x.state === 'review' ? 'in_review' : x.state} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <SectionTitle>Qualifications</SectionTitle>
            {v.qualifications.length ? (
              <ul className="divide-y divide-ink-50">
                {v.qualifications.map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                    <span className="min-w-0"><span className="font-medium text-ink-800">{q.degree}</span> <span className="text-ink-500">· {q.institution} · {q.yearFrom}–{q.yearTo ?? 'present'}</span></span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {q.state === 'pending' && reviewHref ? <Button variant="secondary" size="sm" asChild><Link href={reviewHref}>Verify</Link></Button> : null}
                      <StatusBadge status={q.state === 'pending' ? 'in_review' : q.state} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-body-sm text-ink-500">None added.</p>}
          </section>
        </div>
        <section className="min-w-0">
          <SectionTitle className="mt-0">Applications</SectionTitle>
          {v.cycles.length ? (
            <ol className="space-y-2">
              {v.cycles.map((c) => (
                <li key={c.id} className="rounded-tile border border-ink-100 p-3 text-body-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="tnum font-medium text-ink-800">Submitted {dateTime(c.submittedAt)}</span>
                    <StatusBadge status={c.outcome ?? c.status} />
                  </div>
                  <KV
                    className="mt-2"
                    items={[
                      ['Reviewer', c.reviewer ?? 'Unassigned'],
                      ['Council register', <StatusBadge key="cc" status={c.councilCheck} />],
                      ...(c.requestMessage ? ([['Documents requested', c.requestMessage]] as [string, React.ReactNode][]) : []),
                      ...(c.decidedAt ? ([['Decision', `${humanize(c.outcome ?? '')} by ${c.decidedBy ?? 'staff'} on ${date(c.decidedAt)}`], ['Reason', c.reason ?? '—']] as [string, React.ReactNode][]) : ([['Review due', dateTime(c.slaDueAt)]] as [string, React.ReactNode][])),
                    ]}
                  />
                </li>
              ))}
            </ol>
          ) : <EmptyState title="No application yet" body={`${d.name} hasn’t submitted documents for verification.`} />}
        </section>
      </div>
    </>
  )
}

function Notes({ id, canAdd, onChanged }: { id: string; canAdd: boolean; onChanged: () => void }) {
  const notes = useResource(useCallback(() => listDoctorNotes(id), [id]), id)
  const [body, setBody] = useState('')
  const [pinned, setPinned] = useState(false)
  const [busy, setBusy] = useState(false)
  const left = MAX_NOTE - body.length

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim() || left < 0 || busy) return
    setBusy(true)
    try {
      await act(() => addDoctorNote(id, body.trim(), pinned), 'Note added')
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
      await act(() => setDoctorNotePinned(id, n.id, !n.pinned), n.pinned ? 'Note unpinned' : 'Note pinned')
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
        ) : <EmptyState title="No notes yet" body="Internal notes help the next person who works with this doctor." />}
      </div>
      <aside>
        {canAdd ? (
          <form onSubmit={add} className="rounded-tile border border-ink-100 p-3">
            <label htmlFor="doctor-note" className="mb-1 flex items-center gap-1.5 text-body-sm font-medium text-ink-800"><StickyNote className="size-4 text-ink-400" />Add an internal note</label>
            <Textarea id="doctor-note" value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={MAX_NOTE + 200} placeholder="e.g. Agreed 15% commission until March; prefers WhatsApp for payout queries." aria-describedby="doctor-note-help" />
            <div id="doctor-note-help" className="mt-1 flex items-center justify-between text-caption">
              <span className="text-ink-400">Staff only; never shown to the doctor.</span>
              <span className={cn('tnum', left < 0 ? 'text-critical-700' : 'text-ink-400')}>{count(left)}</span>
            </div>
            <label className="mt-2 flex items-center gap-2 text-body-sm text-ink-700">
              <Checkbox checked={pinned} onCheckedChange={(v) => setPinned(v === true)} aria-label="Pin to top" />
              Pin to top
            </label>
            <Button type="submit" className="mt-3 w-full" disabled={busy || !body.trim() || left < 0}>{busy ? 'Adding…' : 'Add note'}</Button>
          </form>
        ) : (
          <p className="rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">Adding notes needs the Doctors edit permission.</p>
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
    getDoctorTimeline(id, page, views).then(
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
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-caption text-ink-500"><History className="size-4" />From the audit log: who did what, when and from where.</p>
        <label className="flex items-center gap-2 text-body-sm text-ink-700">
          <Checkbox checked={views} onCheckedChange={(v) => { setState(null); setPage(1); setViews(v === true) }} aria-label="Include record views" />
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

