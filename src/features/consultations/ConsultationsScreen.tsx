'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Activity, AlarmClock, Clock4, Flag, FlagOff, Pause, Play, Radio, Square, Signal, UserRoundCog, WifiOff } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { KV, PageHeader, PersonCell, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, dateTime, humanize } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { ChangeDoctorDialog } from '@/features/appointments/ChangeDoctorDialog'
import { getAppointment } from '@/services/appointments.service'
import { clearFlag, endConsultation, flagConsultation, getConsultationStats, listConsultationHistory, listLiveConsultations, tickLiveConsultations } from '@/services/consultations.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Appointment, Consultation } from '@/types'
import { PrescriptionSheet } from './PrescriptionSheet'

// The live view only carries video calls; history also has in-person visits. Audio is retired.
const modeFilter: FilterDef = { key: 'mode', label: 'Modes', options: [{ value: 'video', label: 'Video' }, { value: 'clinic', label: 'In-person' }] }
const baseFilters: FilterDef[] = [
  { key: 'quality', label: 'Quality', options: opts(['good', 'fair', 'poor']) },
  { key: 'flagged', label: 'Flags', options: [{ value: 'yes', label: 'Flagged' }, { value: 'no', label: 'Not flagged' }] },
]
const modeLabel = (m: Consultation['mode']) => (m === 'clinic' ? 'In-person' : humanize(m))
/** Null until the video provider reports a measurement. */
const measured = (v: number | null, unit: string) => (v === null ? 'Not measured' : `${v}${unit}`)
/** Waiting, live and dropped sessions can all be ended; only an ended one can't. */
const canEnd = (c: Consultation) => c.state !== 'ended'
/** Only before the doctor starts it; the change itself is appointments.edit's. */
const canChangeDoctor = (c: Consultation) => c.state === 'waiting' && can('appointments.edit')
// Session history sorts on the server, which only knows start (and creation) time.
const HISTORY_SORT = new Set(['id', 'startedAt'])

const FLAG_REASONS = plainOpts(['Repeated reconnects during session', 'Doctor joined late', 'Patient complaint', 'Clinical quality review'])

export function ConsultationsScreen() {
  const [selected, setSelected] = useState<Consultation | null>(null)
  const [rxCode, setRxCode] = useState<string | null>(null)
  const [signal, reload] = useReloader()
  const [swapping, setSwapping] = useState<Appointment | null>(null)
  const [auto, setAuto] = useState(true)
  const stats = useResource(getConsultationStats, String(signal))

  useEffect(() => {
    if (!auto) return
    const t = setInterval(() => tickLiveConsultations().then(reload, () => undefined), 12000)
    return () => clearInterval(t)
  }, [auto, reload])

  const refresh = () => {
    reload()
    setSelected(null)
  }

  const changeDoctor = (c: Consultation) => getAppointment(c.appointmentId).then(setSwapping, (e) => toast.error(errorText(e)))

  const flag = (c: Consultation) =>
    confirmAction({ title: `Flag ${c.id} for review?`, confirmLabel: 'Flag', reason: { label: 'Reason', options: FLAG_REASONS }, onConfirm: async (reason) => { await act(() => flagConsultation(c.id, reason), 'Session flagged'); refresh() } })
  const end = (c: Consultation) =>
    confirmAction({
      title: `End ${c.id}?`,
      description:
        c.state === 'waiting'
          ? `The consultation between ${c.doctorName} and ${c.patientName} never started: the booking is cancelled and refunded in full.`
          : c.state === 'dropped'
            ? `The call between ${c.doctorName} and ${c.patientName} dropped. Ending it closes the session and completes the consultation if it had started (otherwise the booking is cancelled and refunded).`
            : `Ends the call between ${c.doctorName} and ${c.patientName} immediately.`,
      confirmLabel: 'End session', destructive: true, reason: { label: 'Reason', placeholder: 'Why is this session being ended by operations?' }, onConfirm: async (reason) => { await act(() => endConsultation(c.id, reason), 'Session ended'); refresh() } })

  const columns: Column<Consultation>[] = [
    { key: 'id', header: 'Session', sortable: true, cell: (c) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{c.id}</span>, csv: (c) => c.id },
    { key: 'doctorName', header: 'Doctor', sortable: true, cell: (c) => <PersonCell name={c.doctorName} sub={c.specialty} />, csv: (c) => c.doctorName },
    { key: 'patientName', header: 'Patient', sortable: true, hideBelow: 'md', cell: (c) => c.patientName, csv: (c) => c.patientName },
    { key: 'mode', header: 'Mode', hideBelow: 'lg', cell: (c) => modeLabel(c.mode), csv: (c) => modeLabel(c.mode) },
    { key: 'startedAt', header: 'Started', sortable: true, hideBelow: 'lg', cell: (c) => <span className="whitespace-nowrap">{dateTime(c.startedAt)}</span>, csv: (c) => dateTime(c.startedAt) },
    { key: 'waitMin', header: 'Wait', sortable: true, align: 'right', hideBelow: 'md', cell: (c) => `${c.waitMin} min`, csv: (c) => c.waitMin },
    { key: 'latencyMs', header: 'Latency', sortable: true, align: 'right', hideBelow: 'xl', cell: (c) => measured(c.latencyMs, ' ms'), csv: (c) => c.latencyMs ?? '' },
    { key: 'quality', header: 'Call quality', sortable: true, cell: (c) => <StatusBadge status={c.quality} />, csv: (c) => c.quality },
    { key: 'state', header: 'State', sortable: true, cell: (c) => <span className="inline-flex items-center gap-1.5"><StatusBadge status={c.state} />{c.flagged ? <Flag className="size-3.5 text-critical-600" aria-label="Flagged" /> : null}</span>, csv: (c) => c.state },
  ]

  const columnsFor = (isLive: boolean): Column<Consultation>[] => columns.map((col) => (isLive || !col.sortable || HISTORY_SORT.has(col.key) ? col : { ...col, sortable: false }))

  // Flag, clear and end are consultations.edit's.
  const canEdit = can('consultations.edit')
  const actions = (c: Consultation): RowAction[] => [
    { label: 'View session', icon: Activity, onSelect: () => setSelected(c) },
    ...(!canEdit ? [] : [c.flagged ? { label: 'Clear flag', icon: FlagOff, onSelect: () => fire(() => clearFlag(c.id), 'Flag cleared', refresh) } : { label: 'Flag for review', icon: Flag, onSelect: () => flag(c) }]),
    ...(canChangeDoctor(c) ? [{ label: 'Change doctor', icon: UserRoundCog, onSelect: () => changeDoctor(c) }] : []),
    ...(canEdit && canEnd(c) ? [{ label: 'End session', icon: Square, destructive: true, onSelect: () => end(c) }] : []),
  ]

  const s = stats.data
  const table = (fetcher: typeof listLiveConsultations, isLive: boolean) => (
    <DataTable fetcher={fetcher} columns={columnsFor(isLive)} rowKey={(c) => c.id} filters={isLive ? baseFilters : [modeFilter, ...baseFilters]} searchPlaceholder="Search session, doctor, patient" onRowClick={setSelected} actions={actions} reloadSignal={signal} defaultSort={{ key: 'startedAt', dir: 'desc' }} exportName={isLive ? 'kdc-live-sessions' : 'kdc-session-history'} emptyTitle={isLive ? 'No live sessions right now' : 'No session history'} toolbar={isLive ? <Button variant="secondary" onClick={() => setAuto((a) => !a)}>{auto ? <Pause /> : <Play />}{auto ? 'Pause refresh' : 'Resume refresh'}</Button> : undefined} />
  )

  return (
    <>
      <PageHeader title="Consultation monitoring" description="Live video sessions, with call quality and flags." />
      <StatRow loading={!s} count={5}>
        {s ? (
          <>
            <StatTile label="Live now" value={count(s.live)} icon={Radio} />
            <StatTile label="In waiting room" value={count(s.waiting)} icon={AlarmClock} />
            <StatTile label="Average wait" value={`${s.avgWait} min`} icon={Clock4} />
            <StatTile label="Poor connections" value={count(s.poor)} icon={WifiOff} alert={s.poor > 0} />
            <StatTile label="Flagged sessions" value={count(s.flagged)} icon={Flag} hint={s.avgLatency === null ? 'Latency not measured yet' : `Avg latency ${s.avgLatency} ms`} />
          </>
        ) : null}
      </StatRow>
      <Tabs defaultValue="live">
        <TabsList>
          <TabsTrigger value="live">Live and waiting</TabsTrigger>
          <TabsTrigger value="history">Session history</TabsTrigger>
        </TabsList>
        <TabsContent value="live">{table(listLiveConsultations, true)}</TabsContent>
        <TabsContent value="history">{table(listConsultationHistory, false)}</TabsContent>
      </Tabs>
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent title={selected.id} description={selected.appointmentId} badge={<StatusBadge status={selected.state} />} footer={canEdit || canChangeDoctor(selected) ? <>
            {canChangeDoctor(selected) ? <Button variant="secondary" onClick={() => changeDoctor(selected)}><UserRoundCog />Change doctor</Button> : null}
            {!canEdit ? null : selected.flagged ? <Button variant="secondary" onClick={() => fire(() => clearFlag(selected.id), 'Flag cleared', refresh)}><FlagOff />Clear flag</Button> : <Button variant="secondary" onClick={() => flag(selected)}><Flag />Flag</Button>}
            {canEdit && canEnd(selected) ? <Button variant="destructive" onClick={() => end(selected)}><Square />End session</Button> : null}
          </> : undefined}>
            <KV items={[['Doctor', selected.doctorName], ['Patient', selected.patientName], ['Specialty', selected.specialty], ['Mode', modeLabel(selected.mode)], ['Started', dateTime(selected.startedAt)], ['Elapsed', `${selected.elapsedMin} min`], ['Waited', `${selected.waitMin} min`], ['Prescription', selected.prescriptionSent && selected.rxId ? <button type="button" className="font-medium text-brand-700 underline-offset-2 hover:underline" onClick={() => { const code = selected.rxId!; setSelected(null); setRxCode(code) }}>{selected.rxId}</button> : 'Not sent']]} />
            <div className="mt-4 rounded-tile bg-ink-50 p-3.5">
              <div className="mb-2 flex items-center gap-2 font-medium text-ink-800"><Signal className="size-4 text-ink-400" />Connection <StatusBadge status={selected.quality} /></div>
              <KV items={[['Latency', measured(selected.latencyMs, ' ms')], ['Packet loss', measured(selected.packetLossPct, '%')], ['Reconnects', measured(selected.reconnects, '')]]} />
            </div>
            {selected.flagged ? <p className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Flagged: {selected.flagReason}</p> : null}
          </SheetContent>
        ) : null}
      </Sheet>
      {swapping ? <ChangeDoctorDialog appointment={swapping} onClose={() => setSwapping(null)} onDone={refresh} /> : null}
      <PrescriptionSheet code={rxCode} onClose={() => setRxCode(null)} />
    </>
  )
}
