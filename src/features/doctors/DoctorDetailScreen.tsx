'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowLeft, Ban, CalendarOff, Pencil, RotateCcw } from 'lucide-react'
import { Avatar, EmptyState, ErrorState, KV, Panel, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, count, humanize, rupee } from '@/lib/format'
import { getDoctor, getDoctorActivity } from '@/services/doctors.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { changeDoctorStatus, editDoctor, suspendDoctor } from './doctor-actions'

export function DoctorDetailScreen({ id }: { id: string }) {
  const fetchDoctor = useCallback(() => getDoctor(id), [id])
  const fetchActivity = useCallback(() => getDoctorActivity(id), [id])
  const doctor = useResource(fetchDoctor, id)
  const activity = useResource(fetchActivity, id)
  const reload = () => {
    doctor.reload()
    activity.reload()
  }

  if (doctor.error) return <Panel><ErrorState message={doctor.error} onRetry={doctor.reload} /></Panel>
  if (!doctor.data) return <Skeleton className="h-96 rounded-card" />
  const d = doctor.data
  const a = activity.data

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link href="/doctors"><ArrowLeft />All doctors</Link></Button>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-3">
          <Panel>
            <div className="flex items-center gap-3">
              <Avatar name={d.name} size="lg" />
              <div className="min-w-0">
                <h1 className="truncate font-display text-title-md text-ink-900">{d.name}</h1>
                <p className="text-caption text-ink-400">{d.specialty}</p>
              </div>
            </div>
            <div className="mt-3"><StatusBadge status={d.status} /></div>
            {d.statusReason ? <p className="mt-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{d.statusReason}</p> : null}
            <p className="mt-3 text-body-sm text-ink-600">{d.about}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => openForm(editDoctor(d, reload))}><Pencil />Edit</Button>
              {d.status === 'on_leave' ? <Button variant="secondary" size="sm" onClick={() => changeDoctorStatus(d, 'active', reload)}><RotateCcw />Mark active</Button> : <Button variant="secondary" size="sm" onClick={() => changeDoctorStatus(d, 'on_leave', reload)}><CalendarOff />Mark on leave</Button>}
              {d.status === 'suspended' ? <Button variant="secondary" size="sm" onClick={() => changeDoctorStatus(d, 'active', reload)}><RotateCcw />Reinstate</Button> : <Button variant="destructive-soft" size="sm" onClick={() => confirmAction(suspendDoctor(d, reload))}><Ban />Suspend</Button>}
            </div>
          </Panel>
          <Panel title="Credentials">
            <KV className="sm:grid-cols-1" items={[['Qualification', d.qualification], ['Registration', d.regNo], ['State medical council', d.council], ['Verified on', date(d.verifiedAt)], ['Experience', `${d.experience} years`], ['Languages', d.languages.join(', ')]]} />
          </Panel>
          <Panel title="Payout account">
            <KV items={[['Bank', d.bank.name], ['Account', d.bank.account], ['Holder', d.bank.holder], ['IFSC', d.bank.ifsc]]} />
          </Panel>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Video fee" value={rupee(d.fees.video)} />
            <StatTile label="Audio fee" value={rupee(d.fees.audio)} />
            <StatTile label="In-person fee" value={rupee(d.fees.clinic)} />
            <StatTile label="Commission" value={`${d.commissionPct}%`} hint="Platform fee" />
          </div>
          <Panel title="Contact and clinic">
            <KV items={[['Hospital', d.hospital], ['Locality', `${d.locality}, ${d.city}`], ['Mobile', d.mobile], ['Email', d.email], ['Rating', d.rating ? `${d.rating.toFixed(1)} (${count(d.reviews)} reviews)` : 'No reviews yet'], ['Lifetime consults', count(d.consults)]]} />
          </Panel>
          <Panel title="Recent appointments" description={a ? `${count(a.completed)} completed · ${count(a.cancelled)} cancelled in the mock window` : undefined}>
            {!a ? <Skeleton className="h-40" /> : a.appointments.length ? (
              <ul className="divide-y divide-ink-50">
                {a.appointments.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink-800">{x.patientName} · {humanize(x.mode)}</span>
                      <span className="tnum block truncate text-caption text-ink-400">{x.id} · {dateTime(x.scheduledAt)}</span>
                    </span>
                    <StatusBadge status={x.status} />
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No appointments yet" />}
          </Panel>
          <Panel title="Recent payouts" actions={<Button variant="ghost" size="sm" asChild><Link href="/finance/payouts">All payouts</Link></Button>}>
            {!a ? <Skeleton className="h-24" /> : a.payouts.length ? (
              <ul className="divide-y divide-ink-50">
                {a.payouts.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="tnum">{rupee(x.net)} <span className="text-caption text-ink-400">· cycle {date(x.cycle)}</span></span>
                    <StatusBadge status={x.status} />
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No payouts yet" />}
          </Panel>
        </div>
      </div>
    </>
  )
}
