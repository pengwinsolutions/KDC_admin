'use client'
import { useState } from 'react'
import { MessageSquarePlus, UserRoundCog } from 'lucide-react'
import { PageHeader, Panel } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { ChangeDoctorDialog } from '@/features/appointments/ChangeDoctorDialog'
import { MODE_LABEL } from '@/features/doctors/shared'
import { useResource } from '@/hooks/useResource'
import { dateTime } from '@/lib/format'
import { getNeedsDoctor, type NeedsDoctor } from '@/services/hospital.service'
import { askAbout } from './HospitalAppointmentsScreen'

export const WHY: Record<NeedsDoctor['why'], string> = {
  unavailable: 'Doctor isn’t taking visits (on leave, suspended or left)',
  not_joined: 'Time has come and the doctor hasn’t joined',
  off_duty: 'Doctor is off duty today',
  hours: 'Outside the doctor’s hours now',
}
const columns: SimpleColumn<NeedsDoctor>[] = [
  { key: 'when', header: 'When', cell: (a) => <span className="whitespace-nowrap">{dateTime(a.scheduledAt)}</span> },
  { key: 'patient', header: 'Patient', cell: (a) => <div>{a.patientName}<span className="tnum block text-caption text-ink-400">{a.id}</span></div> },
  { key: 'doctor', header: 'Doctor', cell: (a) => <div>{a.doctorName}<span className="block text-caption text-ink-400">{a.specialty}</span></div> },
  { key: 'mode', header: 'Mode', hideBelow: 'lg', cell: (a) => MODE_LABEL[a.mode] },
  { key: 'why', header: 'Why', cell: (a) => <span className="font-medium text-critical-700">{WHY[a.why]}</span> },
]

/** /hospital/needs-doctor: booked visits whose doctor probably can't take them. */
export function HospitalNeedsDoctorScreen() {
  const res = useResource(getNeedsDoctor)
  const [swapping, setSwapping] = useState<NeedsDoctor | null>(null)
  return (
    <>
      <PageHeader title="Needs a doctor" description="Booked visits of the next 30 days whose doctor probably can’t take them, soonest first. Give each to another doctor, or ask the Doctors team." actions={<Button variant="secondary" onClick={res.reload}>Check again</Button>} />
      <Panel flush>
        <SimpleTable
          rows={res.data ?? null} columns={columns} rowKey={(a) => a.id} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="Every visit has its doctor" emptyBody="Visits appear here when a doctor goes off duty, changes their hours, is suspended or doesn’t join." caption="Visits that need another doctor"
          actions={(a) => (
            <div className="flex justify-end gap-1">
              <Button size="sm" onClick={() => setSwapping(a)}><UserRoundCog />Change doctor</Button>
              <Button variant="ghost" size="sm" title="Ask the Doctors team" aria-label={`Ask the Doctors team about ${a.id}`} onClick={() => void askAbout(a)}><MessageSquarePlus /></Button>
            </div>
          )}
        />
      </Panel>
      {swapping ? <ChangeDoctorDialog appointment={swapping} forHospital onClose={() => setSwapping(null)} onDone={res.reload} /> : null}
    </>
  )
}
