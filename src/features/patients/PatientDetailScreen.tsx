'use client'
import { LIVE } from '@/lib/api/config'
import Link from 'next/link'
import { useCallback } from 'react'
import { AlertTriangle, ArrowLeft, Ban, Bell, Pencil, RotateCcw } from 'lucide-react'
import { Avatar, EmptyState, ErrorState, KV, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, humanize, rupee } from '@/lib/format'
import { getPatient, getPatientActivity } from '@/services/patients.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { patientToInitial, reactivatePatient, savePatient, sendPatientNotification, suspendPatient } from './patient-actions'

function Row({ left, sub, right }: { left: string; sub?: string; right: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink-800">{left}</span>
        {sub ? <span className="tnum block truncate text-caption text-ink-400">{sub}</span> : null}
      </span>
      <span className="shrink-0">{right}</span>
    </li>
  )
}

export function PatientDetailScreen({ id }: { id: string }) {
  const fetchPatient = useCallback(() => getPatient(id), [id])
  const fetchActivity = useCallback(() => getPatientActivity(id), [id])
  const patient = useResource(fetchPatient, id)
  const activity = useResource(fetchActivity, id)
  const reload = () => {
    patient.reload()
    activity.reload()
  }

  if (patient.error) return <Panel><ErrorState message={patient.error} onRetry={patient.reload} /></Panel>
  if (!patient.data) return <Skeleton className="h-96 rounded-card" />
  const p = patient.data
  const a = activity.data

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link href="/patients"><ArrowLeft />All patients</Link></Button>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-3">
          <Panel>
            <div className="flex items-center gap-3">
              <Avatar name={p.name} size="lg" gold={p.isMember} />
              <div className="min-w-0">
                <h1 className="truncate font-display text-title-md text-ink-900">{p.name}</h1>
                <p className="tnum text-caption text-ink-400">{p.id}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <StatusBadge status={p.status} />
              {p.isMember ? <StatusBadge label="KDC+ Plus" tone="gold" /> : null}
            </div>
            {p.status === 'suspended' && p.suspendReason ? <p className="mt-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Suspended: {p.suspendReason}</p> : null}
            <KV className="mt-4" items={[['Mobile', p.mobile], ['Email', p.email], ['Age and gender', `${p.age} · ${p.gender}`], ['Blood group', p.blood], ['City', p.city], ['Registered', date(p.registeredAt)]]} />
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => openForm(savePatient(p, patientToInitial(p), reload))}><Pencil />Edit</Button>
              {!LIVE ? <Button variant="secondary" size="sm" onClick={() => openForm(sendPatientNotification(p))}><Bell />Notify</Button> : null}
              {p.status === 'suspended' ? (
                <Button variant="secondary" size="sm" onClick={() => reactivatePatient(p, reload)}><RotateCcw />Reactivate</Button>
              ) : (
                <Button variant="destructive-soft" size="sm" onClick={() => confirmAction(suspendPatient(p, reload))}><Ban />Suspend</Button>
              )}
            </div>
          </Panel>
          <Panel title="Medical information">
            <h3 className="text-caption text-ink-400">Allergies</h3>
            {p.allergies.length ? (
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {p.allergies.map((x) => <li key={x} className="inline-flex items-center gap-1 rounded-chip bg-critical-50 px-2 py-0.5 text-caption font-medium text-critical-700"><AlertTriangle className="size-3" />{x}</li>)}
              </ul>
            ) : <p className="text-body-sm text-ink-500">No known allergies</p>}
            <h3 className="mt-3 text-caption text-ink-400">Conditions</h3>
            {p.conditions.length ? <ul className="mt-1 space-y-1 text-body-sm text-ink-700">{p.conditions.map((c) => <li key={c}>{c}</li>)}</ul> : <p className="text-body-sm text-ink-500">None recorded</p>}
            {p.family.length ? (
              <>
                <h3 className="mt-3 text-caption text-ink-400">Family members</h3>
                <ul className="mt-1 space-y-1 text-body-sm text-ink-700">{p.family.map((f) => <li key={f.name}>{f.name} <span className="text-ink-400">· {f.relation}, {f.age}</span></li>)}</ul>
              </>
            ) : null}
          </Panel>
        </div>
        <Panel>
          {!a ? <Skeleton className="h-64" /> : (
            <Tabs defaultValue="appointments">
              <TabsList>
                <TabsTrigger value="appointments">Appointments ({a.appointments.length})</TabsTrigger>
                <TabsTrigger value="orders">Pharmacy ({a.orders.length})</TabsTrigger>
                <TabsTrigger value="bookings">Lab tests ({a.bookings.length})</TabsTrigger>
                <TabsTrigger value="payments">Payments ({a.transactions.length})</TabsTrigger>
                <TabsTrigger value="membership">Membership</TabsTrigger>
              </TabsList>
              <TabsContent value="appointments">
                {a.appointments.length ? <ul className="divide-y divide-ink-50">{a.appointments.map((x) => <Row key={x.id} left={`${x.doctorName} · ${humanize(x.mode)}`} sub={`${x.id} · ${dateTime(x.scheduledAt)}`} right={<StatusBadge status={x.status} />} />)}</ul> : <EmptyState title="No appointments" />}
              </TabsContent>
              <TabsContent value="orders">
                {a.orders.length ? <ul className="divide-y divide-ink-50">{a.orders.map((x) => <Row key={x.id} left={`${x.itemCount} items · ${rupee(x.total)}`} sub={`${x.id} · ${dateTime(x.placedAt)}`} right={<StatusBadge status={x.status} />} />)}</ul> : <EmptyState title="No pharmacy orders" />}
              </TabsContent>
              <TabsContent value="bookings">
                {a.bookings.length ? <ul className="divide-y divide-ink-50">{a.bookings.map((x) => <Row key={x.id} left={x.testName} sub={`${x.labName} · ${dateTime(x.slotAt)}`} right={<StatusBadge status={x.status} />} />)}</ul> : <EmptyState title="No lab bookings" />}
              </TabsContent>
              <TabsContent value="payments">
                {a.transactions.length ? <ul className="divide-y divide-ink-50">{a.transactions.map((x) => <Row key={x.id} left={`${x.title} · ${rupee(x.amount)}`} sub={`${x.id} · ${date(x.at)}`} right={<StatusBadge status={x.status} />} />)}</ul> : <EmptyState title="No payments" />}
              </TabsContent>
              <TabsContent value="membership">
                {a.membership ? (
                  <KV items={[['Plan', a.membership.planName], ['Status', <StatusBadge key="s" status={a.membership.status} />], ['Discount', `${a.membership.discount}%`], ['Paid', rupee(a.membership.pricePaid)], ['Since', date(a.membership.startedAt)], ['Renews', date(a.membership.renewsAt)]]} />
                ) : <EmptyState title="Not a KDC+ Plus member" />}
              </TabsContent>
            </Tabs>
          )}
        </Panel>
      </div>
    </>
  )
}
