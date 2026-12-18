'use client'
import { useCallback, useMemo, useState } from 'react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, humanize, rupee } from '@/lib/format'
import { getRegistrations, listDoctorActivity, type DoctorActivity } from '@/services/hospital.service'
import type { ListParams } from '@/types'
import { asOptions } from './findings'
import { lastDays, PeriodPicker } from './period'

/** The server's DOCTOR_ACTIONS. */
const ACTIONS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.doctor_registered': 'Registered',
  'doctor.verification_submitted': 'Sent their application',
  'doctor.profile_updated': 'Changed their profile or fees',
  'doctor.qualifications_updated': 'Qualifications changed',
  'doctor.schedule_changed': 'Weekly schedule changed',
  'doctor.duty_changed': 'Went on or off duty',
  'doctor.time_off_added': 'Time off added',
  'doctor.time_off_removed': 'Time off removed',
  'bank_account.submitted': 'Sent a bank account',
  'auth.password_changed': 'Changed their password',
  'auth.password_reset': 'Reset their password',
  'doctor.updated': 'Details changed',
  'doctor.status_changed': 'Status changed',
  'doctor.deactivated': 'Left KDC+',
}
const FIELDS: Record<string, string> = { feeVideo: 'video fee', feeAudio: 'audio fee', feeClinic: 'in-clinic fee', modeVideo: 'video consultations', modeAudio: 'audio consultations', modeClinic: 'in-clinic consultations', photoFileId: 'photo', lat: 'map pin', lng: 'map pin' }
const what = (a: DoctorActivity) => (a.onDuty === null ? (ACTIONS[a.action] ?? a.action) : a.onDuty ? 'Went on duty' : 'Went off duty')
const money = (n: number | null) => (n === null ? 'not set' : rupee(n))
function details(a: DoctorActivity) {
  if (a.dates) return `${a.dates.from === a.dates.to ? date(a.dates.from) : `${date(a.dates.from)} to ${date(a.dates.to)}`}${a.cancelledVisits ? `, ${a.cancelledVisits} ${a.cancelledVisits === 1 ? 'visit' : 'visits'} cancelled` : ''}`
  if (a.status) return `${humanize(a.status.from)} to ${humanize(a.status.to)}`
  const fees = Object.entries(a.fees).map(([k, [before, after]]) => `${FIELDS[k] ?? k} ${money(before)} to ${money(after)}`)
  return [...fees, ...new Set(a.fields.filter((f) => !(f in a.fees)).map((f) => FIELDS[f] ?? humanize(f).toLowerCase()))].join(', ')
}

const columns: Column<DoctorActivity>[] = [
  { key: 'at', header: 'When', cell: (a) => <span className="whitespace-nowrap">{dateTime(a.at)}</span>, csv: (a) => dateTime(a.at) },
  { key: 'doctor', header: 'Doctor', cell: (a) => <span className="font-medium text-ink-800">{a.doctor ?? '—'}</span>, csv: (a) => a.doctor ?? '' },
  { key: 'action', header: 'What happened', cell: what, csv: what },
  { key: 'details', header: 'Details', hideBelow: 'md', cell: (a) => details(a) || '—', csv: details },
  { key: 'by', header: 'By', cell: (a) => (a.by === 'doctor' ? 'Doctor' : 'KDC+'), csv: (a) => (a.by === 'doctor' ? 'Doctor' : 'KDC+') },
]

/** /hospital/doctor-activity: what the doctors did in their app, and what KDC+ changed for them. */
export function HospitalDoctorActivityScreen() {
  const [period, setPeriod] = useState(() => lastDays(30))
  const fetcher = useCallback((p: ListParams) => listDoctorActivity(period, p), [period])
  const doctors = useResource(getRegistrations).data?.rows
  const filters = useMemo<FilterDef[]>(() => [{ key: 'doctor', label: 'Doctors', options: (doctors ?? []).map((d) => ({ value: d.code, label: d.name })) }, { key: 'action', label: 'Actions', options: asOptions(ACTIONS) }], [doctors])
  return (
    <>
      <PageHeader title="Doctor activity" description="What your doctors did in the doctor app, and what KDC+ changed for them, newest first. It can’t be edited." />
      <PeriodPicker value={period} onChange={setPeriod} />
      <DataTable key={`${period.from}:${period.to}`} fetcher={fetcher} columns={columns} rowKey={(a) => String(a.id)} filters={filters} searchPlaceholder="Search doctor" exportName={`hospital-doctor-activity-${period.from}-to-${period.to}`} emptyTitle="No activity in these dates" />
    </>
  )
}
