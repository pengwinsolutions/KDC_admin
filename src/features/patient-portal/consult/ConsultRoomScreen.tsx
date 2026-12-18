'use client'
/**
 * The waiting room and the call, in the browser. As in the app (screens/consultation.tsx,
 * call/LiveCall.tsx): entering marks the patient present (POST /patient/consultations/:code/join)
 * and returns the call credentials (LiveKit or VideoSDK, by `media.provider`); the session is polled for the doctor joining, starting and
 * ending. Before connecting, a device check: camera preview, microphone level, device pickers.
 * In the call: mute, camera, devices, reconnecting, connection lost (rejoin), call ended → feedback.
 * Without credentials (calls not set up on the server) the room says so and still follows the session.
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ConnectionQuality,
  DisconnectReason,
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  createLocalAudioTrack,
  createLocalVideoTrack,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client'
import { AlertTriangle, Camera, Check, Loader2, Mic, MicOff, PhoneOff, Settings2, ShieldCheck, SignalHigh, Video, VideoOff, Volume2, Wifi, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { ErrorState } from '@/components/data/primitives'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { Avatar, Badge, CardSkeleton, PageHeader, Section } from '../ui/premium'
import { getConsultAppointment, getSession, joinSession, leaveSession, photoSrc, reportConnection, type ConsultAppointment, type JoinResult, type MediaCredentials, type SessionView } from '@/services/portal/patient-consult'
import { useSessionStore } from '@/store/session.store'
// Types only: the SDK itself is loaded on demand in the browser (useVideoSdkCall).
import type { Meeting as VsMeeting, Participant as VsParticipant, Stream as VsStream } from '@videosdk.live/js-sdk'
import { MODE, clock, freeCancelUntil, modeOf, useCareRules, useLoad } from './shared'
import { NotFound, canEnterRoom, isUpcoming, phaseNote, phaseOf, refundAfterMinutes, statusHeadline } from './appointment-ui'
import { useVisibleInterval } from '../pharmacy/parts'
import { useCallTile } from './consult-call-tile'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'

type CallMode = 'video' | 'audio'
interface Devices {
  camera: string
  mic: string
  speaker: string
}

const POLL_MS = 4000
const fmtTimer = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
const ended = (s: SessionView | null) => s?.state === 'ended' || s?.appointmentStatus === 'completed'

/**
 * Polls the consultation session while the room is open (`enabled`): not before the patient is
 * in, and never after it ended or the server refuses (a 4xx: the appointment isn't open).
 */
function useSession(code: string, initial: SessionView | null, enabled: boolean) {
  const [session, setSession] = useState<SessionView | null>(initial)
  const [refused, setRefused] = useState(false)
  const run = enabled && !refused && !ended(session)
  useEffect(() => {
    if (!run) return
    let live = true
    let t: ReturnType<typeof setTimeout>
    const tick = () =>
      getSession(code).then(
        (s) => {
          if (!live) return
          setSession(s)
          if (!ended(s)) t = setTimeout(tick, POLL_MS)
        },
        (e) => {
          if (!live) return
          if (e instanceof ApiError && e.status >= 400 && e.status < 500) setRefused(true)
          else t = setTimeout(tick, POLL_MS)
        },
      )
    t = setTimeout(tick, POLL_MS)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [code, run])
  return [session, setSession] as const
}

function useElapsed(since: number | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (since === null) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [since])
  return since === null ? null : Math.max(0, Math.floor((now - since) / 1000))
}

/* ================================================================== screen */

/** The room isn't open for this appointment: say why, with the way on. */
function Closed({ a, title, body, action }: { a: ConsultAppointment; title: string; body: string; action?: { href: string; label: string } }) {
  const detail = `/my/appointments/${encodeURIComponent(a.code)}`
  return (
    <div>
      <PageHeader back={{ href: detail, label: 'Appointment' }} title="Waiting room" subtitle={`${MODE[modeOf(a.mode)].label} · ${clock(a.time)}`} />
      <Section>
        <div className="flex flex-col items-center py-6 text-center">
          <p className="font-display text-title-md font-extrabold text-ink-900">{title}</p>
          <p className="mt-2 max-w-md text-body-sm text-ink-500">{body}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {action ? <Button asChild size="lg" className="shadow-cta"><Link href={action.href}>{action.label}</Link></Button> : null}
            <Button asChild size="lg" variant="secondary"><Link href={detail}>Appointment details</Link></Button>
          </div>
        </div>
      </Section>
    </div>
  )
}

export function ConsultRoomScreen({ code }: { code: string }) {
  const appt = useLoad(() => getConsultAppointment(code), code)
  const rules = useCareRules()
  const a = appt.data ?? appt.stale
  // Until the room opens; once it does, Room_ follows the session itself.
  const waiting = Boolean(a && modeOf(a.mode) !== 'clinic' && (a.status === 'pending_payment' || (isUpcoming(a) && !canEnterRoom(phaseOf(a, rules)))))
  useVisibleInterval(appt.reload, 30_000, waiting)
  if (appt.status === 404) return <NotFound what="Appointment" back={{ href: '/my/appointments', label: 'All appointments' }} />
  if (appt.error && !a) return <div className="rounded-card bg-white shadow-tile"><ErrorState message={appt.error} onRetry={appt.reload} /></div>
  if (!a) return <CardSkeleton rows={6} />
  const detail = `/my/appointments/${encodeURIComponent(code)}`
  // Check the appointment before entering: the server would refuse, and the room would poll in vain.
  if (a.awaitingNotes) return <Closed a={a} title="This consultation has ended" body="Your doctor is preparing the prescription. We’ll notify you as soon as it’s ready." />
  if (a.status === 'completed') return <Closed a={a} title="This consultation has ended" body="Your prescription and notes are on the appointment page." action={a.canGiveFeedback ? { href: `${detail}/complete`, label: 'Rate this consultation' } : undefined} />
  if (a.status === 'cancelled') return <Closed a={a} title="This appointment was cancelled" body="There’s no consultation to join. You can book a new time with the doctor." action={a.doctor ? { href: `/my/doctors/${encodeURIComponent(a.doctor.code)}`, label: 'Book again' } : undefined} />
  if (a.status === 'no_show') return <Closed a={a} title="This consultation was missed" body="Nobody joined the waiting room in time, so it was marked as missed." action={{ href: '/my/help', label: 'Contact support' }} />
  if (a.status === 'pending_payment') return <Closed a={a} title="Waiting for payment" body="This booking isn’t confirmed yet. Pay for it from Appointments to join." action={{ href: '/my/appointments', label: 'Appointments' }} />
  if (modeOf(a.mode) === 'clinic') return <Closed a={a} title="This is a clinic visit" body="There’s no video or audio call for a clinic visit. Please go to the clinic at your appointment time." />
  const phase = phaseOf(a, rules)
  if (phase === 'overdue') return <Closed a={a} title="This appointment’s time has passed" body={phaseNote(a, rules) ?? ''} action={{ href: '/my/help', label: 'Contact support' }} />
  if (!canEnterRoom(phase)) {
    return <Closed a={a} title="The waiting room isn’t open yet" body={`It opens ${rules.waitingRoomOpensMinutes} minutes before the start, at ${freeCancelUntil(a.startsAt, rules.waitingRoomOpensMinutes)}. This page lets you in then, or come back later.`} />
  }
  return <Room_ a={a} />
}

function Room_({ a: opened }: { a: ConsultAppointment }) {
  const [a, setA] = useState(opened)
  const router = useRouter()
  const mode = modeOf(a.mode) as CallMode
  const detail = `/my/appointments/${encodeURIComponent(a.code)}`
  const [join, setJoin] = useState<{ r: JoinResult | null; error: string | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const rules = useCareRules()
  const [session, setSession] = useSession(a.code, null, Boolean(join?.r))
  const [inCall, setInCall] = useState(false)
  const [devices, setDevices] = useState<Devices>({ camera: '', mic: '', speaker: '' })
  const patientName = useSessionStore((s) => s.session?.name) || 'Patient'

  // Enter the waiting room (and again for a fresh token after a lost connection).
  useEffect(() => {
    let live = true
    joinSession(a.code).then(
      (r) => {
        if (!live) return
        setJoin({ r, error: null })
        setSession(r.session)
      },
      (e) => {
        if (!live) return
        setJoin({ r: null, error: errorText(e) || 'We could not open the waiting room. Please try again.' })
      },
    )
    return () => {
      live = false
    }
  }, [a.code, attempt, setSession])

  // Leaving the page leaves the room on the server.
  useEffect(() => () => void leaveSession(a.code).catch(() => undefined), [a.code])

  const finish = useCallback(() => {
    void leaveSession(a.code).catch(() => undefined)
    router.push(`${detail}/complete`)
  }, [a.code, detail, router])
  const leave = useCallback(() => {
    void leaveSession(a.code).catch(() => undefined)
    router.push(detail)
  }, [a.code, detail, router])

  const isOver = ended(session)
  // Cancelled (e.g. refunded because the doctor didn't join), missed, or moved by the doctor or KDC+ while
  // waiting: the appointment page says what happened, the refund and the new time.
  const joinedFor = join?.r?.session.scheduledAt
  const closed = session?.appointmentStatus === 'cancelled' || session?.appointmentStatus === 'no_show'
  const moved = session?.appointmentStatus === 'confirmed' && Boolean(joinedFor) && session.scheduledAt !== joinedFor
  useEffect(() => {
    if (!closed && !moved) return
    if (moved) toast.info('Your consultation was rescheduled', { description: 'See the new time on this page.' })
    router.replace(detail)
  }, [closed, moved, detail, router])
  // KDC+ gave it to another doctor while waiting: the patient stays in the room and sees who is coming.
  const swapped = Boolean(session?.doctorCode && a.doctor && session.doctorCode !== a.doctor.code)
  useEffect(() => {
    if (!swapped) return
    getConsultAppointment(a.code).then(
      (next) => {
        setA(next)
        toast.info('Your doctor has changed', { description: `${next.doctor?.name ?? 'Another doctor'} will see you. You pay nothing extra.` })
      },
      () => undefined,
    )
  }, [swapped, a.code])
  const rescheduleHref = session?.doctorLate ? `${detail}/reschedule` : null
  // The browser joins LiveKit and VideoSDK calls; any other provider counts as calls not set up.
  const offered = join?.r?.media ?? null
  const media = offered && (offered.provider === 'livekit' || offered.provider === 'videosdk') ? offered : null

  if (inCall && media && !isOver) {
    return (
      <LiveCall
        key={attempt}
        a={a}
        mode={mode}
        media={media}
        name={patientName}
        devices={devices}
        session={session}
        rescheduleHref={rescheduleHref}
        onLeave={leave}
        onRejoin={() => {
          setInCall(false)
          setAttempt((n) => n + 1)
          setInCall(true)
        }}
      />
    )
  }

  const status = !session ? 'Connecting…' : isOver ? 'The consultation has ended' : session.state === 'live' ? 'Your consultation is in progress' : session.doctorJoined ? 'Doctor has joined' : 'Waiting for the doctor to join'

  return (
    <div>
      <PageHeader back={{ href: detail, label: 'Appointment' }} title="Waiting room" subtitle={`${MODE[mode].label} · ${clock(a.time)}`} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {join?.error ? (
            <Section>
              <div role="alert" className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-critical-600" aria-hidden />
                <div>
                  <p className="font-display font-bold text-ink-900">We couldn’t open the waiting room</p>
                  <p className="mt-0.5 text-body-sm text-ink-600">{join.error}</p>
                  <Button variant="secondary" size="sm" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
                </div>
              </div>
            </Section>
          ) : null}
          {isOver ? (
            <Section>
              <div className="flex flex-col items-center py-6 text-center">
                <span className="grid size-14 place-items-center rounded-2xl bg-vital-50 text-vital-600"><Check className="size-7" aria-hidden /></span>
                <p className="mt-4 font-display text-title-md font-extrabold text-ink-900">The consultation has ended</p>
                <Button size="lg" variant="success" className="mt-5 shadow-cta" onClick={finish}>Continue</Button>
              </div>
            </Section>
          ) : media ? (
            <PreJoin mode={mode} devices={devices} setDevices={setDevices} onJoin={() => setInCall(true)} />
          ) : join?.r ? (
            <>
              <p className="flex items-start gap-3 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-800">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span><strong>About this consultation.</strong> {join.r.mediaUnavailableReason ?? 'Calls aren’t available right now.'}</span>
              </p>
              <p className="flex items-start gap-3 rounded-tile bg-brand-50 px-4 py-3 text-body-sm text-brand-800">
                <Video className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span><strong>Keep this screen open.</strong> It shows when the doctor starts and ends your consultation.</span>
              </p>
            </>
          ) : !join ? (
            <CardSkeleton rows={5} />
          ) : null}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20">
          <div className="rounded-card bg-white p-5 shadow-card">
            <div className="flex items-center gap-3.5">
              <span className="relative">
                <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={56} />
                <span className={cn('absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full ring-2 ring-white', session?.doctorJoined || session?.state === 'live' ? 'bg-vital-600' : 'bg-ink-200')} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display font-bold text-ink-900">{a.doctor?.name}</p>
                <p className="truncate text-body-sm text-ink-500">{a.doctor?.specialty}</p>
                <p aria-live="polite" className={cn('mt-0.5 text-caption font-semibold', session?.doctorJoined || session?.state === 'live' ? 'text-vital-700' : 'text-ink-400')}>{status}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-caption text-ink-400">Scheduled</p>
                <p className="tnum font-display font-bold text-ink-900">{clock(a.time)}</p>
              </div>
            </div>
            {a.lateMinutes && !isOver ? (
              <p className="mt-4 rounded-tile bg-caution-50 px-3 py-2.5 text-body-sm text-caution-800">{statusHeadline(a, rules)}. You’re next in line. If the doctor hasn’t started {refundAfterMinutes(a, rules)} minutes after the scheduled time while you wait here, it’s cancelled and refunded in full automatically.</p>
            ) : null}
            {rescheduleHref ? (
              <div className="mt-4 rounded-tile bg-caution-50 px-3 py-2.5 text-body-sm text-caution-800">
                <p><strong>{a.doctor?.name ?? 'The doctor'} hasn’t joined yet.</strong> Choose another time for free, or keep waiting: if the doctor doesn’t join within {refundAfterMinutes(a, rules)} minutes of the scheduled time, you’re refunded automatically.</p>
                <Button asChild size="sm" className="mt-3 w-full"><Link href={rescheduleHref}>Reschedule for free</Link></Button>
              </div>
            ) : null}
            <Button variant="secondary" className="mt-5 w-full" onClick={leave}>Leave waiting room</Button>
          </div>
          <p className="flex items-start gap-2.5 rounded-tile bg-white px-4 py-3 text-body-sm text-ink-600 shadow-tile">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
            This consultation is private and encrypted. It is never recorded without your explicit consent.
          </p>
          <Link href={detail} className="block text-center text-body-sm font-medium text-brand-700 hover:underline">Appointment details</Link>
        </aside>
      </div>
    </div>
  )
}

/* ================================================================== device check */

function PreJoin({ mode, devices, setDevices, onJoin }: { mode: CallMode; devices: Devices; setDevices: (d: Devices) => void; onJoin: () => void }) {
  const videoEl = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'checking' | 'ready' | 'denied' | 'nodevice'>('checking')
  const [list, setList] = useState<{ cams: MediaDeviceInfo[]; mics: MediaDeviceInfo[]; outs: MediaDeviceInfo[] }>({ cams: [], mics: [], outs: [] })
  const [level, setLevel] = useState(0)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let live = true
    let video: LocalVideoTrack | null = null
    let audio: LocalAudioTrack | null = null
    let raf = 0
    let ctx: AudioContext | null = null
    ;(async () => {
      try {
        audio = await createLocalAudioTrack(devices.mic ? { deviceId: devices.mic } : undefined)
        if (mode === 'video') video = await createLocalVideoTrack(devices.camera ? { deviceId: devices.camera } : undefined)
        if (!live) return
        if (video && videoEl.current) video.attach(videoEl.current)
        // Microphone level, so the patient sees the mic picks them up.
        ctx = new AudioContext()
        const src = ctx.createMediaStreamSource(new MediaStream([audio.mediaStreamTrack]))
        const an = ctx.createAnalyser()
        an.fftSize = 256
        src.connect(an)
        const buf = new Uint8Array(an.frequencyBinCount)
        const loop = () => {
          an.getByteFrequencyData(buf)
          setLevel(Math.min(1, buf.reduce((s, v) => s + v, 0) / buf.length / 60))
          raf = requestAnimationFrame(loop)
        }
        loop()
        const all = await navigator.mediaDevices.enumerateDevices()
        if (!live) return
        setList({ cams: all.filter((d) => d.kind === 'videoinput'), mics: all.filter((d) => d.kind === 'audioinput'), outs: all.filter((d) => d.kind === 'audiooutput') })
        setState('ready')
      } catch (e) {
        if (!live) return
        const name = (e as { name?: string })?.name
        setState(name === 'NotFoundError' || name === 'OverconstrainedError' ? 'nodevice' : 'denied')
      }
    })()
    return () => {
      live = false
      cancelAnimationFrame(raf)
      void ctx?.close().catch(() => undefined)
      video?.stop()
      audio?.stop()
    }
  }, [mode, devices.camera, devices.mic, retry])

  const what = mode === 'video' ? 'your camera and microphone' : 'your microphone'
  const opts = (l: MediaDeviceInfo[], kind: string) => l.map((d, i) => ({ value: d.deviceId || `default-${i}`, label: d.label || `${kind} ${i + 1}` }))
  const canSink = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype

  if (state === 'denied' || state === 'nodevice') {
    return (
      <Section>
        <div role="alert" className="flex flex-col items-center py-6 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-critical-50 text-critical-600">{mode === 'video' ? <VideoOff className="size-7" aria-hidden /> : <MicOff className="size-7" aria-hidden />}</span>
          <p className="mt-4 font-display text-title-md font-extrabold text-ink-900">{state === 'nodevice' ? (mode === 'video' ? 'No camera or microphone found' : 'No microphone found') : mode === 'video' ? 'Camera and microphone are off' : 'Microphone is off'}</p>
          <p className="mt-2 max-w-md text-body-sm text-ink-500">
            {state === 'nodevice'
              ? `Connect ${what}, then try again.`
              : `KDC+ needs ${what} for the consultation. Allow ${mode === 'video' ? 'them' : 'it'} for this site: click the camera or lock icon in your browser’s address bar, then try again.`}
          </p>
          <Button size="lg" className="mt-5 shadow-cta" onClick={() => { setState('checking'); setRetry((n) => n + 1) }}>Try again</Button>
        </div>
      </Section>
    )
  }

  return (
    <Section title="Check your camera and mic" description="Make sure the doctor can see and hear you.">
      {mode === 'video' ? (
        <div className="relative aspect-video overflow-hidden rounded-tile bg-ink-900">
          <video ref={videoEl} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />
          {state === 'checking' ? <div className="absolute inset-0 grid place-items-center text-white/70"><Loader2 className="size-6 animate-spin" aria-label="Starting camera" /></div> : null}
          <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-caption font-semibold text-white"><span className="size-1.5 rounded-full bg-vital-500" />Your camera preview</span>
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {mode === 'video' ? (
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-caption font-semibold text-ink-500"><Camera className="size-3.5" aria-hidden />Camera</span>
            <Select ariaLabel="Camera" value={devices.camera || list.cams[0]?.deviceId || ''} onValueChange={(v) => setDevices({ ...devices, camera: v })} options={opts(list.cams, 'Camera')} disabled={state !== 'ready'} />
          </label>
        ) : null}
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-caption font-semibold text-ink-500"><Mic className="size-3.5" aria-hidden />Microphone</span>
          <Select ariaLabel="Microphone" value={devices.mic || list.mics[0]?.deviceId || ''} onValueChange={(v) => setDevices({ ...devices, mic: v })} options={opts(list.mics, 'Microphone')} disabled={state !== 'ready'} />
        </label>
        {canSink && list.outs.length ? (
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-caption font-semibold text-ink-500"><Volume2 className="size-3.5" aria-hidden />Speaker</span>
            <Select ariaLabel="Speaker" value={devices.speaker || list.outs[0]?.deviceId || ''} onValueChange={(v) => setDevices({ ...devices, speaker: v })} options={opts(list.outs, 'Speaker')} disabled={state !== 'ready'} />
          </label>
        ) : null}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Mic className="size-4 text-ink-400" aria-hidden />
        <div className="flex h-2 flex-1 items-center gap-1" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
          {Array.from({ length: 16 }, (_, i) => <span key={i} className={cn('h-full flex-1 rounded-full', i / 16 < level ? 'bg-vital-500' : 'bg-ink-50')} />)}
        </div>
        <span className="text-caption text-ink-400">Say something</span>
      </div>
      <Button size="lg" variant="success" className="mt-6 w-full shadow-cta" disabled={state !== 'ready'} onClick={onJoin}>
        {mode === 'video' ? <Video /> : <Mic />}
        Enter Consultation
      </Button>
    </Section>
  )
}

/* ================================================================== the call */

type Link_ = 'connecting' | 'connected' | 'reconnecting' | 'lost'

/** The call's media elements, owned by the screen; the engine attaches its tracks to them. */
interface CallRefs {
  remoteVideo: React.RefObject<HTMLVideoElement | null>
  localVideo: React.RefObject<HTMLVideoElement | null>
  audioBox: React.RefObject<HTMLDivElement | null>
}

/** What the call screen needs from a media provider (LiveKit or VideoSDK): state and controls. */
interface CallEngine {
  link: Link_
  error: string | null
  doctorHere: boolean
  doctorCam: boolean
  mic: boolean
  cam: boolean
  /** The network is limiting the call. */
  weak: boolean
  /** The browser blocked autoplay: a tap starts the doctor's audio. */
  needsAudio: boolean
  connectedAt: number | null
  devList: { cams: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }
  toggleMic: () => Promise<void>
  toggleCam: () => Promise<void>
  switchDevice: (kind: MediaDeviceKind, id: string) => void
  startAudio: () => void
}

interface EngineParams {
  enabled: boolean
  code: string
  mode: CallMode
  media: MediaCredentials
  name: string
  devices: Devices
  refs: CallRefs
}

const listDevices = async () => {
  const all = await navigator.mediaDevices.enumerateDevices()
  return { cams: all.filter((d) => d.kind === 'videoinput'), mics: all.filter((d) => d.kind === 'audioinput') }
}

/** The call on LiveKit. */
function useLiveKitCall({ enabled, code, mode, media, devices, refs }: EngineParams): CallEngine {
  const { url, token } = media
  const roomRef = useRef<Room | null>(null)
  const [link, setLink] = useState<Link_>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [doctorHere, setDoctorHere] = useState(false)
  const [doctorCam, setDoctorCam] = useState(false)
  const [mic, setMic] = useState(true)
  const [cam, setCam] = useState(mode === 'video')
  const [quality, setQuality] = useState<ConnectionQuality>(ConnectionQuality.Unknown)
  const [needsAudio, setNeedsAudio] = useState(false)
  const [connectedAt, setConnectedAt] = useState<number | null>(null)
  const [devList, setDevList] = useState<CallEngine['devList']>({ cams: [], mics: [] })

  useEffect(() => {
    if (!enabled) return
    const { remoteVideo, localVideo, audioBox } = refs
    const room = new Room({ adaptiveStream: true, dynacast: true, audioOutput: devices.speaker ? { deviceId: devices.speaker } : undefined })
    roomRef.current = room
    let live = true

    const attachRemote = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Video && remoteVideo.current) {
        track.attach(remoteVideo.current)
        setDoctorCam(true)
      } else if (track.kind === Track.Kind.Audio && audioBox.current) {
        const el = track.attach()
        audioBox.current.appendChild(el)
      }
    }
    const refreshRemote = () => {
      const ps = [...room.remoteParticipants.values()]
      setDoctorHere(ps.length > 0)
      setDoctorCam(ps.some((p: RemoteParticipant) => [...p.videoTrackPublications.values()].some((pub) => pub.isSubscribed && !pub.isMuted && pub.track)))
    }

    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        attachRemote(track)
        refreshRemote()
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => {
          if (el.tagName === 'AUDIO') el.remove()
        })
        refreshRemote()
      })
      .on(RoomEvent.TrackMuted, refreshRemote)
      .on(RoomEvent.TrackUnmuted, refreshRemote)
      .on(RoomEvent.ParticipantConnected, refreshRemote)
      .on(RoomEvent.ParticipantDisconnected, refreshRemote)
      .on(RoomEvent.Reconnecting, () => setLink('reconnecting'))
      .on(RoomEvent.Reconnected, () => {
        setLink('connected')
        void reportConnection(code, 'reconnected').catch(() => undefined)
      })
      .on(RoomEvent.Disconnected, (reason) => {
        if (reason === DisconnectReason.CLIENT_INITIATED || !live) return
        setLink('lost')
        void reportConnection(code, 'dropped').catch(() => undefined)
      })
      .on(RoomEvent.ConnectionQualityChanged, (q, p) => {
        if (p.isLocal) setQuality(q)
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudio(!room.canPlaybackAudio))
      .on(RoomEvent.LocalTrackPublished, (pub) => {
        if (pub.kind === Track.Kind.Video && pub.track && localVideo.current) pub.track.attach(localVideo.current)
      })

    ;(async () => {
      try {
        await room.connect(url, token)
        if (!live) return
        setLink('connected')
        setConnectedAt((t) => t ?? Date.now())
        await room.localParticipant.setMicrophoneEnabled(true, devices.mic ? { deviceId: devices.mic } : undefined)
        if (mode === 'video') await room.localParticipant.setCameraEnabled(true, devices.camera ? { deviceId: devices.camera } : undefined)
        refreshRemote()
        room.remoteParticipants.forEach((p) => p.trackPublications.forEach((pub) => pub.track && attachRemote(pub.track as RemoteTrack)))
        setNeedsAudio(!room.canPlaybackAudio)
        const list = await listDevices()
        if (live) setDevList(list)
      } catch (e) {
        if (!live) return
        setError(errorText(e))
        setLink('lost')
      }
    })()

    return () => {
      live = false
      void room.disconnect()
      roomRef.current = null
    }
  }, [enabled, code, url, token, mode, devices.mic, devices.camera, devices.speaker, refs])

  return {
    link,
    error,
    doctorHere,
    doctorCam,
    mic,
    cam,
    weak: quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost,
    needsAudio,
    connectedAt,
    devList,
    toggleMic: async () => {
      const r = roomRef.current
      if (!r) return
      await r.localParticipant.setMicrophoneEnabled(!mic).catch(() => undefined)
      setMic(r.localParticipant.isMicrophoneEnabled)
    },
    toggleCam: async () => {
      const r = roomRef.current
      if (!r) return
      await r.localParticipant.setCameraEnabled(!cam).catch(() => undefined)
      setCam(r.localParticipant.isCameraEnabled)
    },
    switchDevice: (kind, id) => void roomRef.current?.switchActiveDevice(kind, id).catch(() => undefined),
    startAudio: () => void roomRef.current?.startAudio().then(() => setNeedsAudio(false)),
  }
}


/**
 * The call on VideoSDK (js-sdk, loaded on demand in the browser). meetingId = the server's roomId;
 * the camera starts on only for a video consultation (VideoSDK tokens can't stop an audio
 * consultation from publishing video, so the browser must not).
 */
function useVideoSdkCall({ enabled, code, mode, media, name, devices, refs }: EngineParams): CallEngine {
  const { roomId, token, participantId } = media
  const meetingRef = useRef<VsMeeting | null>(null)
  const [link, setLink] = useState<Link_>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [doctorHere, setDoctorHere] = useState(false)
  const [doctorCam, setDoctorCam] = useState(false)
  const [mic, setMic] = useState(true)
  const [cam, setCam] = useState(mode === 'video')
  const [weak, setWeak] = useState(false)
  const [needsAudio, setNeedsAudio] = useState(false)
  const [connectedAt, setConnectedAt] = useState<number | null>(null)
  const [devList, setDevList] = useState<CallEngine['devList']>({ cams: [], mics: [] })

  useEffect(() => {
    if (!enabled) return
    const { remoteVideo, localVideo, audioBox } = refs
    let live = true
    let leaving = false
    let dropped = false
    let joined = false
    let meeting: VsMeeting | null = null
    const remoteCams = new Set<string>()
    const audios = new Map<string, HTMLAudioElement>()

    const reportDrop = () => {
      if (leaving || dropped) return
      dropped = true
      void reportConnection(code, 'dropped').catch(() => undefined)
    }
    const playAudio = (el: HTMLAudioElement) => el.play().then(() => setNeedsAudio(false), () => setNeedsAudio(true))
    const refreshRemote = () => {
      if (!meeting) return
      setDoctorHere([...meeting.participants.values()].some((p) => !p.local))
      setDoctorCam(remoteCams.size > 0)
    }
    const watchRemote = (p: VsParticipant) => {
      const onEnabled = (stream: VsStream) => {
        if (stream.kind === 'video') {
          remoteCams.add(p.id)
          if (remoteVideo.current) remoteVideo.current.srcObject = new MediaStream([stream.track])
        } else if (stream.kind === 'audio' && audioBox.current) {
          const el = audios.get(p.id) ?? document.createElement('audio')
          el.autoplay = true
          el.srcObject = new MediaStream([stream.track])
          if (devices.speaker && 'setSinkId' in el) void (el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(devices.speaker).catch(() => undefined)
          if (!audios.has(p.id)) {
            audios.set(p.id, el)
            audioBox.current.appendChild(el)
          }
          void playAudio(el)
        }
        refreshRemote()
      }
      const onDisabled = (stream: VsStream) => {
        if (stream.kind === 'video') {
          remoteCams.delete(p.id)
          if (remoteVideo.current && remoteCams.size === 0) remoteVideo.current.srcObject = null
        } else if (stream.kind === 'audio') {
          audios.get(p.id)?.remove()
          audios.delete(p.id)
        }
        refreshRemote()
      }
      p.on('stream-enabled', onEnabled)
      p.on('stream-disabled', onDisabled)
      p.streams.forEach((s) => onEnabled(s))
    }
    const watchLocal = (p: VsParticipant) => {
      p.on('stream-enabled', (stream: VsStream) => {
        if (stream.kind === 'video') {
          setCam(true)
          if (localVideo.current) localVideo.current.srcObject = new MediaStream([stream.track])
        } else if (stream.kind === 'audio') setMic(true)
      })
      p.on('stream-disabled', (stream: VsStream) => {
        if (stream.kind === 'video') {
          setCam(false)
          if (localVideo.current) localVideo.current.srcObject = null
        } else if (stream.kind === 'audio') setMic(false)
      })
    }

    ;(async () => {
      try {
        const { VideoSDK } = await import('@videosdk.live/js-sdk')
        if (!live) return
        VideoSDK.config(token)
        const customMicrophoneAudioTrack = devices.mic ? await VideoSDK.createMicrophoneAudioTrack({ microphoneId: devices.mic }) : undefined
        const customCameraVideoTrack = mode === 'video' && devices.camera ? await VideoSDK.createCameraVideoTrack({ cameraId: devices.camera }) : undefined
        if (!live) {
          customMicrophoneAudioTrack?.getTracks().forEach((t) => t.stop())
          customCameraVideoTrack?.getTracks().forEach((t) => t.stop())
          return
        }
        meeting = VideoSDK.initMeeting({
          meetingId: roomId,
          participantId,
          name,
          micEnabled: true,
          webcamEnabled: mode === 'video',
          customMicrophoneAudioTrack,
          customCameraVideoTrack,
        })
        meetingRef.current = meeting
        const m = meeting
        watchLocal(m.localParticipant)
        m.on('meeting-joined', () => {
          joined = true
          if (!live) return
          setLink('connected')
          setConnectedAt((t) => t ?? Date.now())
          m.participants.forEach((p) => !p.local && watchRemote(p))
          refreshRemote()
          void listDevices().then((list) => live && setDevList(list), () => undefined)
        })
        m.on('participant-joined', (p: VsParticipant) => {
          watchRemote(p)
          refreshRemote()
        })
        m.on('participant-left', (p: VsParticipant) => {
          remoteCams.delete(p.id)
          audios.get(p.id)?.remove()
          audios.delete(p.id)
          refreshRemote()
        })
        m.on('meeting-state-changed', ({ state }: { state: string }) => {
          if (!live || leaving) return
          if (state === 'RECONNECTING') {
            setLink('reconnecting')
            reportDrop()
          } else if (state === 'CONNECTED') {
            setLink('connected')
            if (dropped) {
              dropped = false
              void reportConnection(code, 'reconnected').catch(() => undefined)
            }
          } else if (state === 'FAILED' || state === 'DISCONNECTED') {
            setLink('lost')
            reportDrop()
          }
        })
        m.on('meeting-left', () => {
          if (!live || leaving) return
          setLink('lost')
          reportDrop()
        })
        m.on('quality-limitation', ({ state }: { state: string }) => setWeak(state === 'detected'))
        // An error before joining (bad token, room closed) ends the attempt; later ones are transient.
        m.on('error', ({ message }: { code: number; message: string }) => {
          if (!live || joined) return
          setError(message)
          setLink('lost')
        })
        await m.join()
      } catch (e) {
        if (!live) return
        setError(errorText(e))
        setLink('lost')
      }
    })()

    return () => {
      live = false
      leaving = true
      if (meeting) void Promise.resolve().then(() => meeting?.leave()).catch(() => undefined)
      audios.forEach((el) => el.remove())
      meetingRef.current = null
    }
  }, [enabled, code, roomId, token, participantId, name, mode, devices.mic, devices.camera, devices.speaker, refs])

  return {
    link,
    error,
    doctorHere,
    doctorCam,
    mic,
    cam,
    weak,
    needsAudio,
    connectedAt,
    devList,
    toggleMic: async () => {
      const m = meetingRef.current
      if (!m) return
      await (mic ? m.muteMic() : m.unmuteMic()).then(() => setMic(!mic), () => undefined)
    },
    toggleCam: async () => {
      const m = meetingRef.current
      if (!m || mode !== 'video') return
      await (cam ? m.disableWebcam() : m.enableWebcam()).then(() => setCam(!cam), () => undefined)
    },
    switchDevice: (kind, id) => {
      const m = meetingRef.current
      if (!m) return
      if (kind === 'videoinput') void m.changeWebcam(id).catch(() => undefined)
      else if (kind === 'audioinput') void m.changeMic(id).catch(() => undefined)
    },
    startAudio: () => {
      const els = [...(refs.audioBox.current?.querySelectorAll('audio') ?? [])]
      void Promise.all(els.map((el) => el.play())).then(() => setNeedsAudio(false), () => undefined)
    },
  }
}

function LiveCall({ a, mode, media, name, devices, session, rescheduleHref, onLeave, onRejoin }: { a: ConsultAppointment; mode: CallMode; media: MediaCredentials; name: string; devices: Devices; session: SessionView | null; rescheduleHref: string | null; onLeave: () => void; onRejoin: () => void }) {
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const localVideo = useRef<HTMLVideoElement>(null)
  const audioBox = useRef<HTMLDivElement>(null)
  const refs = useMemo<CallRefs>(() => ({ remoteVideo, localVideo, audioBox }), [])
  const videoSdk = media.provider === 'videosdk'
  const params = { code: a.code, mode, media, name, devices, refs }
  const lk = useLiveKitCall({ ...params, enabled: !videoSdk })
  const vs = useVideoSdkCall({ ...params, enabled: videoSdk })
  const { link, error, doctorHere, doctorCam, mic, cam, weak: limited, needsAudio, connectedAt, devList, toggleMic, toggleCam, switchDevice, startAudio } = videoSdk ? vs : lk
  const [online, setOnline] = useState(true)
  const [showDevices, setShowDevices] = useState(false)
  // Leaving by accident (the red button, closing or reloading the tab) asks first: the consultation keeps running.
  const [confirmLeave, setConfirmLeave] = useState(false)
  // Your video full-size and the doctor in the small tile (a click on the tile swaps back).
  const [swapped, setSwapped] = useState(false)
  const swap = useCallback(() => setSwapped((v) => !v), [])
  const { containerRef, headerRef, controlsRef, dragging, tileProps } = useCallTile({ onTap: swap })

  useEffect(() => {
    const stay = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Older browsers still need returnValue set to ask.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', stay)
    return () => window.removeEventListener('beforeunload', stay)
  }, [])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const startedAt = session?.startedAt ? Date.parse(session.startedAt) : null
  const seconds = useElapsed(doctorHere ? (startedAt ?? connectedAt) : null)
  const weak = limited || !online
  const doctorName = a.doctor?.name ?? 'the doctor'
  const status = !online || link === 'reconnecting' ? 'Reconnecting…' : link === 'connecting' ? 'Connecting…' : doctorHere ? null : `Waiting for ${doctorName} to join`
  const leaveDialog = (
    <Dialog open={confirmLeave} onOpenChange={setConfirmLeave}>
      <DialogContent title="Leave the call?" description="The consultation keeps running. You can rejoin from Home or your appointment until the doctor ends it.">
        <DialogFooter>
          <Button variant="secondary" onClick={() => setConfirmLeave(false)}>Stay</Button>
          <Button
            variant="destructive"
            onClick={() => {
              setConfirmLeave(false)
              onLeave()
            }}
          >
            Leave call
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  if (link === 'lost') {
    return (
      <div className={cn('relative flex min-h-[calc(100dvh-140px)] flex-col items-center justify-center overflow-hidden rounded-card px-6 py-12 text-center text-white shadow-lift', mode === 'video' ? 'bg-ink-900' : 'bg-gradient-to-br from-brand-900 to-brand-700')}>
        <span className="grid size-16 place-items-center rounded-full bg-white/10 ring-1 ring-white/20">{mode === 'video' ? <VideoOff className="size-7" aria-hidden /> : <PhoneOff className="size-7" aria-hidden />}</span>
        <p className="mt-6 font-display text-title-md font-extrabold">{mode === 'video' ? 'Connection lost' : 'Call disconnected'}</p>
        <p className="mt-2 max-w-md text-body text-white/70">
          {error ?? (mode === 'video' ? `We couldn’t keep you connected to ${doctorName}.` : `The call with ${doctorName} dropped${seconds !== null ? ` at ${fmtTimer(seconds)}` : ''}. You will not be charged for the interrupted time.`)}
        </p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-body-sm font-semibold"><AlertTriangle className="size-4 text-caution-400" aria-hidden />{online ? 'Weak network detected' : 'You’re offline'}</p>
        <div className="mt-8 flex w-full max-w-sm flex-col gap-2">
          <Button size="lg" className="shadow-cta" disabled={!online} onClick={onRejoin}>{mode === 'video' ? 'Rejoin consultation' : 'Call again'}</Button>
          <Button size="lg" variant="destructive" onClick={() => setConfirmLeave(true)}>Leave call</Button>
        </div>
        {mode === 'video' ? <p className="mt-4 text-caption text-white/45">If this keeps happening, turn your camera off or move somewhere with a stronger signal.</p> : null}
        {leaveDialog}
      </div>
    )
  }

  const header = (
    <div ref={headerRef} className="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent p-5">
      <div className="min-w-0">
        <p className="truncate font-display text-title-sm font-bold">{doctorName}</p>
        <p className="truncate text-body-sm text-white/75">{a.doctor?.specialty}</p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-vital-600/25 px-2.5 py-1 text-micro font-semibold text-vital-100 ring-1 ring-vital-500/30"><ShieldCheck className="size-3" aria-hidden />Private, encrypted call</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 text-caption font-semibold">
          {weak ? (online ? <Wifi className="size-3.5 text-caution-400" aria-hidden /> : <WifiOff className="size-3.5 text-caution-400" aria-hidden />) : <SignalHigh className="size-3.5 text-vital-500" aria-hidden />}
          {weak ? 'Weak' : mode === 'video' ? 'HD' : 'HD voice'}
        </span>
        {seconds !== null ? <span className="tnum inline-flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 text-caption font-bold"><span className="size-1.5 rounded-full bg-critical-500" />{fmtTimer(seconds)}</span> : null}
      </div>
    </div>
  )

  const tileClass = cn(
    'absolute z-10 h-36 w-28 cursor-grab touch-none overflow-hidden rounded-2xl border border-white/20 bg-ink-900 shadow-lift select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-44 sm:w-32',
    dragging ? 'cursor-grabbing' : 'transition-[left,top] duration-200 ease-out',
  )
  const ctl = 'grid size-14 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-white [&_svg]:size-6'
  const controls = (
    <div ref={controlsRef} className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 bg-gradient-to-t from-black/75 to-transparent p-5">
      {status && (doctorCam || mode === 'audio' || swapped) ? <span className="rounded-full bg-black/55 px-3 py-1.5 text-body-sm font-semibold" aria-live="polite">{status}</span> : null}
      {rescheduleHref && !doctorHere ? <Button asChild variant="secondary"><Link href={rescheduleHref}>Doctor hasn’t joined? Reschedule for free</Link></Button> : null}
      {needsAudio ? <Button variant="secondary" onClick={startAudio}><Volume2 />Tap to hear the doctor</Button> : null}
      <div className="flex items-center gap-3 rounded-full bg-white/10 p-2.5 ring-1 ring-white/15 backdrop-blur">
        <button type="button" onClick={toggleMic} aria-pressed={!mic} aria-label={mic ? 'Mute' : 'Unmute'} className={cn(ctl, mic ? 'bg-white/15 hover:bg-white/25' : 'bg-white text-ink-900')}>{mic ? <Mic /> : <MicOff />}</button>
        {mode === 'video' ? (
          <button type="button" onClick={toggleCam} aria-pressed={!cam} aria-label={cam ? 'Turn camera off' : 'Turn camera on'} className={cn(ctl, cam ? 'bg-white/15 hover:bg-white/25' : 'bg-white text-ink-900')}>{cam ? <Video /> : <VideoOff />}</button>
        ) : null}
        <button type="button" onClick={() => setShowDevices((v) => !v)} aria-expanded={showDevices} aria-label="Devices" className={cn(ctl, 'bg-white/15 hover:bg-white/25')}><Settings2 /></button>
        <button type="button" onClick={() => setConfirmLeave(true)} aria-label="Leave call" className={cn(ctl, 'bg-critical-600 hover:bg-critical-700')}><PhoneOff /></button>
      </div>
      {showDevices ? (
        <div className="grid w-full max-w-md gap-2 rounded-tile bg-white p-3 text-ink-900 shadow-lift sm:grid-cols-2">
          {mode === 'video' ? <Select ariaLabel="Camera" value={devices.camera || devList.cams[0]?.deviceId || ''} onValueChange={(v) => switchDevice('videoinput', v)} options={devList.cams.map((d, i) => ({ value: d.deviceId || `c${i}`, label: d.label || `Camera ${i + 1}` }))} /> : null}
          <Select ariaLabel="Microphone" value={devices.mic || devList.mics[0]?.deviceId || ''} onValueChange={(v) => switchDevice('audioinput', v)} options={devList.mics.map((d, i) => ({ value: d.deviceId || `m${i}`, label: d.label || `Microphone ${i + 1}` }))} />
        </div>
      ) : null}
    </div>
  )

  return (
    <div ref={containerRef} className={cn('relative min-h-[calc(100dvh-140px)] overflow-hidden rounded-card text-white shadow-lift', mode === 'video' ? 'bg-black' : 'bg-gradient-to-br from-brand-900 to-brand-700')}>
      <div ref={audioBox} className="hidden" />
      {mode === 'video' ? (
        <>
          {/* Both views stay mounted (the tracks are attached to these elements); a swap only moves them. */}
          <div className={swapped ? tileClass : 'absolute inset-0'} {...(swapped ? { ...tileProps, 'aria-label': `${doctorName} in the small view. Activate to show ${doctorName} full screen, or drag to move.` } : {})}>
            <video ref={remoteVideo} autoPlay playsInline className={cn('absolute inset-0 size-full object-cover', !doctorCam && 'invisible')} />
            {!doctorCam ? (
              swapped ? (
                <div className="absolute inset-0 grid place-items-center bg-ink-900"><Avatar name={doctorName} src={photoSrc(a.doctor?.photoUrl)} size={52} /></div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink-900 px-6 text-center">
                  <Avatar name={doctorName} src={photoSrc(a.doctor?.photoUrl)} size={120} />
                  <p className="mt-5 text-body-lg text-white/80" aria-live="polite">{status ?? `${doctorName}’s camera is off`}</p>
                  {link !== 'connected' ? <Loader2 className="mt-3 size-5 animate-spin text-white/60" aria-hidden /> : null}
                </div>
              )
            ) : null}
            {swapped ? <span className="absolute inset-x-2 bottom-1.5 truncate text-micro font-semibold [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">{doctorName}</span> : null}
          </div>
          <div className={swapped ? 'absolute inset-0' : tileClass} {...(swapped ? {} : { ...tileProps, 'aria-label': 'Your video in the small view. Activate to show your video full screen, or drag to move.' })}>
            <video ref={localVideo} autoPlay playsInline muted className={cn('absolute inset-0 size-full -scale-x-100 object-cover', !cam && 'invisible')} />
            {!cam ? (
              swapped ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink-900 px-6 text-center">
                  <Avatar name={name} size={120} />
                  <p className="mt-5 text-body-lg text-white/80">Your camera is off</p>
                </div>
              ) : (
                <div className="absolute inset-0 grid place-items-center"><VideoOff className="size-5 text-white/60" aria-hidden /></div>
              )
            ) : null}
            {swapped ? null : <span className="absolute bottom-1.5 left-2 text-micro font-semibold [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">You</span>}
          </div>
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <Avatar name={doctorName} src={photoSrc(a.doctor?.photoUrl)} size={150} />
          <p className="mt-6 font-display text-title-lg font-extrabold">{doctorName}</p>
          <p className="mt-1.5 text-body-lg text-white/70" aria-live="polite">{status ?? 'On the call'}</p>
        </div>
      )}
      {header}
      {controls}
      {mode === 'video' && link === 'reconnecting' ? <div className="absolute inset-0 z-[5] grid place-items-center bg-black/40"><Badge tone="caution">Reconnecting…</Badge></div> : null}
      {leaveDialog}
    </div>
  )
}
