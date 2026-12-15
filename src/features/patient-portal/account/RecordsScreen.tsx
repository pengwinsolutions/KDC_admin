'use client'
/**
 * Health records (the app's records.tsx): per family member, the four record types with
 * their counts, the health timeline (filters, months, load more) and the documents the
 * patient uploaded (images or PDFs: upload, view, delete).
 */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'
import { CalendarClock, ChevronRight, ShieldCheck, Stethoscope, Download, Eye, FileText, FileUp, FlaskConical, FolderOpen, Image as ImageIcon, Loader2, Lock, Pill, Trash2, Upload, Video } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { date, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { listMembers, type MemberView } from '@/services/portal/patient'
import {
  DEFAULT_UPLOADS,
  RECORDS_PRIVACY,
  acceptFor,
  addDocument,
  deleteDocument,
  documentFile,
  getRecordAccess,
  getRecordCounts,
  getTimeline,
  getUploadRules,
  listDocuments,
  revokeRecordAccess,
  typesLabel,
  uploadError,
  type DocumentKind,
  type DocumentRow,
  type RecordGrant,
  type TimelineFilter,
  type TimelineRow,
  type TimelineType,
} from '@/services/portal/patient-account'
import { Badge, CardSkeleton, EmptyState, PageHeader, Section, Tile } from '../ui/premium'
import { ChoiceChips, ConfirmDialog, Field, MemberSwitcher, discardOk, memberChipLabel, portalHref } from '../common'

const TL_META: Record<TimelineType, { icon: React.ComponentType<{ className?: string }>; tint: string; label: string }> = {
  consultation: { icon: Video, tint: 'bg-brand-50 text-brand-600', label: 'Consultation' },
  followup: { icon: CalendarClock, tint: 'bg-brand-50 text-brand-600', label: 'Follow-up' },
  prescription: { icon: FileText, tint: 'bg-vital-50 text-vital-600', label: 'Prescription' },
  pharmacy: { icon: Pill, tint: 'bg-caution-50 text-caution-600', label: 'Pharmacy' },
  lab: { icon: FlaskConical, tint: 'bg-ink-50 text-ink-600', label: 'Diagnostics' },
  report: { icon: FlaskConical, tint: 'bg-critical-50 text-critical-600', label: 'Report' },
}
/** The server's timeline filters (`?type=`). */
const FILTERS: { id: TimelineFilter; label: string }[] = [
  { id: 'all', label: 'All events' },
  { id: 'consultations', label: 'Consultations' },
  { id: 'prescriptions', label: 'Prescriptions' },
  { id: 'reports', label: 'Reports' },
  { id: 'pharmacy', label: 'Pharmacy' },
]
const KINDS: { value: DocumentKind; label: string }[] = [
  { value: 'prescription', label: 'Prescription' },
  { value: 'report', label: 'Report' },
  { value: 'other', label: 'Other' },
]
const monthOf = (iso: string) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso))
const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

export function RecordsScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const members = useResource(listMembers)
  const self = members.data?.find((m) => m.isSelf) ?? members.data?.[0]
  const memberId = Number(params.get('member')) || self?.id || null
  const member = members.data?.find((m) => m.id === memberId) ?? null
  const tab = params.get('tab') === 'documents' ? 'documents' : params.get('tab') === 'access' ? 'access' : 'timeline'
  const [uploading, setUploading] = useState(params.get('upload') === '1')
  const [docsKey, setDocsKey] = useState(0)

  const fetchCounts = useCallback(() => (memberId ? getRecordCounts(memberId) : Promise.resolve(null)), [memberId])
  const counts = useResource(fetchCounts, `${memberId}-${docsKey}`)
  const go = (q: { member?: number; tab?: string }) => {
    const sp = new URLSearchParams(params.toString())
    if (q.member) sp.set('member', String(q.member))
    if (q.tab) sp.set('tab', q.tab)
    sp.delete('upload')
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false })
  }

  const tiles = [
    { label: 'Prescriptions', icon: FileText, tint: 'bg-brand-50 text-brand-600', n: counts.data?.prescriptions, href: '/my/prescriptions' },
    { label: 'Lab reports', icon: FlaskConical, tint: 'bg-vital-50 text-vital-600', n: counts.data?.reports, href: '/my/reports' },
    { label: 'Consultations', icon: Video, tint: 'bg-caution-50 text-caution-600', n: counts.data?.consultations, href: '/my/appointments' },
    { label: 'Documents', icon: FolderOpen, tint: 'bg-ink-50 text-ink-600', n: counts.data?.documents, onClick: () => go({ tab: 'documents' }) },
  ]

  return (
    <>
      <PageHeader title="Health records" subtitle="Everything from your care, in one place." actions={<Button size="lg" className="shadow-cta" onClick={() => setUploading(true)} disabled={!members.data}><Upload />Upload a record</Button>} />
      {members.error ? (
        <EmptyState icon={<FolderOpen />} title="Couldn’t load your records" body={members.error} action={<Button onClick={members.reload}>Try again</Button>} />
      ) : (
        <div className="space-y-5">
          {members.data ? members.data.length > 1 ? <MemberSwitcher members={members.data} value={memberId} onChange={(id) => go({ member: id })} /> : null : <div className="h-10 w-72 animate-pulse rounded-full bg-white" />}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {tiles.map((t) => (
              <Tile key={t.label} href={t.href} onClick={t.onClick} className="p-5">
                <span className={cn('grid size-11 place-items-center rounded-tile', t.tint)}>
                  <t.icon className="size-5" />
                </span>
                <p className="mt-3 font-display text-body font-bold text-ink-900">{t.label}</p>
                <p className="tnum text-body-sm text-ink-400">{t.n === undefined ? <span className="inline-block h-3.5 w-16 animate-pulse rounded bg-ink-50 align-middle" /> : `${t.n} ${t.n === 1 ? 'record' : 'records'}`}</p>
              </Tile>
            ))}
          </div>
          <Tabs value={tab} onValueChange={(t) => go({ tab: t })}>
            <TabsList>
              <TabsTrigger value="timeline">Health timeline</TabsTrigger>
              <TabsTrigger value="documents">Documents{counts.data ? ` (${counts.data.documents})` : ''}</TabsTrigger>
              <TabsTrigger value="access">Access</TabsTrigger>
            </TabsList>
            <TabsContent value="timeline">{memberId ? <Timeline key={memberId} memberId={memberId} /> : <CardSkeleton rows={5} />}</TabsContent>
            <TabsContent value="documents">
              {member ? <Documents key={`${member.id}-${docsKey}`} member={member} onUpload={() => setUploading(true)} onChanged={() => setDocsKey((k) => k + 1)} /> : <CardSkeleton rows={4} />}
            </TabsContent>
            <TabsContent value="access">{memberId ? <AccessPanel key={memberId} memberId={memberId} /> : <CardSkeleton rows={3} />}</TabsContent>
          </Tabs>
          <p className="flex items-start gap-2 rounded-tile bg-brand-50/60 p-4 text-body-sm text-brand-800">
            <Lock className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-semibold">Your records are private.</span> {RECORDS_PRIVACY}
            </span>
          </p>
        </div>
      )}
      {members.data ? (
        <UploadDialog
          open={uploading}
          members={members.data}
          memberId={memberId}
          onClose={() => {
            setUploading(false)
            if (params.get('upload')) go({})
          }}
          onDone={(forMember) => {
            setUploading(false)
            setDocsKey((k) => k + 1)
            go({ member: forMember, tab: 'documents' })
          }}
        />
      ) : null}
    </>
  )
}

/* ================================================================ access */

const READ_LABEL: Record<string, string> = { patient_record: 'Health record', appointment: 'Appointment', prescription: 'Prescription', document: 'Document', timeline: 'Health timeline' }

/** Who can see this member's records (doctors they booked, for a limited time) and the latest reads; ending a doctor's access early. */
function AccessPanel({ memberId }: { memberId: number }) {
  const fetchAccess = useCallback(() => getRecordAccess(memberId), [memberId])
  const access = useResource(fetchAccess, String(memberId))
  const [revoking, setRevoking] = useState<RecordGrant | null>(null)
  if (access.error) return <EmptyState icon={<ShieldCheck />} title="Couldn’t load who can see these records" body={access.error} action={<Button variant="secondary" onClick={access.reload}>Try again</Button>} />
  if (!access.data) return <CardSkeleton rows={4} />
  const active = access.data.grants.filter((g) => g.active)
  const reads = access.data.recentAccess.slice(0, 15)
  return (
    <div className="space-y-5">
      <Section title="Doctors who can see these records" description="A doctor you book can see the records for the visit and for a limited time after it. You can end it sooner; booking them again shares the records again.">
        {active.length ? (
          <ul className="divide-y divide-ink-50">
            {active.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600">
                  <Stethoscope className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-semibold text-ink-900">{g.doctor.name}</p>
                  <p className="text-caption text-ink-500">{g.doctor.specialty ? `${g.doctor.specialty} · ` : ''}Access until {date(g.expiresAt)}</p>
                </div>
                <Button size="sm" variant="secondary" className="text-critical-700" onClick={() => setRevoking(g)}>
                  End access
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-ink-500">No doctor can see these records right now.</p>
        )}
      </Section>
      <Section title="Recent views" description="Each time someone opened these records.">
        {reads.length ? (
          <ul className="divide-y divide-ink-50">
            {reads.map((r, i) => (
              <li key={`${r.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-body-sm">
                <span className="text-ink-800">
                  <span className="font-semibold">{r.by}</span> viewed {(READ_LABEL[r.resource] ?? r.resource.replace(/_/g, ' ')).toLowerCase()}
                </span>
                <span className="tnum text-caption text-ink-400">{date(r.at)}, {time(r.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-ink-500">Nobody has opened these records yet.</p>
        )}
      </Section>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={revoking ? `End ${revoking.doctor.name}’s access?` : 'End access?'}
        body="They’ll no longer see these records. If you book them again, the records are shared for that visit."
        confirmLabel="End access"
        onConfirm={async () => {
          if (!revoking) return
          try {
            await revokeRecordAccess(revoking.id)
            toast.success('Access ended', { description: `${revoking.doctor.name} can no longer see these records.` })
            setRevoking(null)
            access.reload()
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </div>
  )
}

/* ================================================================ timeline */

function Timeline({ memberId }: { memberId: number }) {
  const [filter, setFilter] = useState<TimelineFilter>('all')
  return <TimelineList key={filter} memberId={memberId} filter={filter} onFilter={setFilter} />
}

function TimelineList({ memberId, filter, onFilter }: { memberId: number; filter: TimelineFilter; onFilter: (f: TimelineFilter) => void }) {
  const fetchFirst = useCallback(() => getTimeline(memberId, 1, filter), [memberId, filter])
  const first = useResource(fetchFirst, `${memberId}-${filter}`)
  const [extra, setExtra] = useState<{ rows: TimelineRow[]; page: number; total: number } | null>(null)
  const [more, setMore] = useState(false)
  const error = first.error
  const load = first.reload
  const base = first.data?.rows ?? null
  const rows = base ? [...base, ...(extra?.rows ?? []).filter((x) => !base.some((y) => y.type === x.type && y.ref === x.ref))] : null
  const total = extra?.total ?? first.data?.total ?? 0
  const page = extra?.page ?? 1
  const loadMore = async () => {
    setMore(true)
    try {
      const r = await getTimeline(memberId, page + 1, filter)
      setExtra({ rows: [...(extra?.rows ?? []), ...r.rows], page: page + 1, total: r.total })
    } catch {
      toast.error('Could not load earlier events.')
    } finally {
      setMore(false)
    }
  }

  if (error) return <EmptyState icon={<CalendarClock />} title="Couldn’t load the timeline" body={error} action={<Button onClick={load}>Try again</Button>} />
  if (!rows) return <CardSkeleton rows={6} />
  const visible = rows
  const months: { month: string; items: TimelineRow[] }[] = []
  for (const r of visible) {
    const m = monthOf(r.at)
    const last = months[months.length - 1]
    if (last?.month === m) last.items.push(r)
    else months.push({ month: m, items: [r] })
  }

  return (
    <Section>
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter events">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => onFilter(f.id)} className={cn('rounded-full px-3.5 py-1.5 text-body-sm font-semibold transition-colors', filter === f.id ? 'bg-ink-900 text-white' : 'bg-ink-50 text-ink-600 hover:bg-ink-100')}>
            {f.label}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <div className="py-10 text-center">
          <CalendarClock className="mx-auto size-8 text-ink-200" />
          <p className="mt-2 font-display text-body font-bold text-ink-800">{filter !== 'all' ? 'No events in this category' : 'Nothing added yet'}</p>
          <p className="text-body-sm text-ink-500">Consultations, prescriptions, tests and orders show up here.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {months.map((g) => (
            <div key={g.month}>
              <p className="mb-3 text-caption font-bold tracking-[.08em] text-ink-400 uppercase">{g.month}</p>
              <ol className="relative space-y-1 before:absolute before:top-2 before:bottom-2 before:left-5 before:w-px before:bg-ink-100">
                {g.items.map((e) => {
                  const meta = TL_META[e.type] ?? TL_META.lab
                  const to = portalHref(e.type, e.ref)
                  // A document opens on this member's documents, not the account holder's.
                  const href = to?.startsWith('/my/records?') ? `${to}&member=${memberId}` : to
                  const body = (
                    <>
                      <span className={cn('relative z-10 grid size-10 shrink-0 place-items-center rounded-tile ring-4 ring-white', meta.tint)}>
                        <meta.icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-body-sm font-semibold text-ink-900">{e.title}</span>
                          <Badge>{meta.label}</Badge>
                        </span>
                        <span className="mt-0.5 block truncate text-caption text-ink-500">{e.meta}</span>
                      </span>
                      <span className="tnum shrink-0 text-right text-caption text-ink-400">
                        {date(e.at)}
                        <br />
                        {time(e.at)}
                      </span>
                      {href ? <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden /> : null}
                    </>
                  )
                  return (
                    <li key={`${e.type}:${e.ref}`}>
                      {href ? (
                        <Link href={href} className="flex items-center gap-3 rounded-tile p-2 hover:bg-ink-50/70">
                          {body}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 p-2">{body}</div>
                      )}
                    </li>
                  )
                })}
              </ol>
            </div>
          ))}
        </div>
      )}
      {rows.length < total ? (
        <div className="mt-5 text-center">
          <Button
            variant="secondary"
            disabled={more}
            onClick={() => void loadMore()}
          >
            {more ? <Loader2 className="animate-spin" /> : null}
            Show earlier events
          </Button>
          <p className="mt-2 text-caption text-ink-400">
            Showing {rows.length} of {total}
          </p>
        </div>
      ) : null}
    </Section>
  )
}

/* ================================================================ documents */

export async function openDocument(d: Pick<DocumentRow, 'file'>) {
  // Opened first so the browser doesn't block it as a pop-up; filled once the file arrives.
  const w = window.open('', '_blank')
  if (w) w.opener = null // the new tab can't reach back into this one
  try {
    const { blob } = await documentFile(d.file.id)
    const url = URL.createObjectURL(blob)
    if (w) w.location.href = url
    else saveBlob(blob, d.file.name)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    w?.close()
    toast.error(errorText(e))
  }
}

async function downloadDocument(d: DocumentRow) {
  try {
    const { blob } = await documentFile(d.file.id)
    saveBlob(blob, d.file.name)
  } catch (e) {
    toast.error(errorText(e))
  }
}

function Documents({ member, onUpload, onChanged }: { member: MemberView; onUpload: () => void; onChanged: () => void }) {
  const fetchDocs = useCallback(() => listDocuments(member.id), [member.id])
  const docs = useResource(fetchDocs, String(member.id))
  const [deleting, setDeleting] = useState<DocumentRow | null>(null)
  if (docs.error) return <EmptyState icon={<FolderOpen />} title="Couldn’t load documents" body={docs.error} action={<Button onClick={docs.reload}>Try again</Button>} />
  if (!docs.data) return <CardSkeleton rows={4} />
  const rows = docs.data.rows
  if (rows.length === 0)
    return (
      <EmptyState
        icon={<FileUp />}
        title="No documents yet"
        body={`Upload ${member.isSelf ? 'your' : `${member.name.split(' ')[0]}’s`} old prescriptions, reports or scans (images or PDFs) to keep them with ${member.isSelf ? 'your' : 'their'} KDC+ records.`}
        action={<Button className="shadow-cta" onClick={onUpload}><Upload />Upload a record</Button>}
      />
    )
  return (
    <Section padded={false}>
      <ul className="divide-y divide-ink-50">
        {rows.map((d) => {
          const image = d.file.mime.startsWith('image/')
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
              <span className={cn('grid size-11 shrink-0 place-items-center rounded-tile', image ? 'bg-vital-50 text-vital-600' : 'bg-critical-50 text-critical-600')}>{image ? <ImageIcon className="size-5" /> : <FileText className="size-5" />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-sm font-semibold text-ink-900">{d.title}</p>
                <p className="truncate text-caption text-ink-500">
                  {KINDS.find((k) => k.value === d.kind)?.label ?? 'Other'} · {date(d.createdAt)} · {size(d.file.sizeBytes)}
                </p>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => void openDocument(d)} aria-label={`View ${d.title}`}><Eye /><span className="hidden sm:inline">View</span></Button>
                <Button variant="ghost" size="sm" onClick={() => void downloadDocument(d)} aria-label={`Download ${d.title}`}><Download /><span className="hidden sm:inline">Download</span></Button>
                <Button variant="ghost" size="sm" className="text-critical-700 hover:bg-critical-50" onClick={() => setDeleting(d)} aria-label={`Delete ${d.title}`}><Trash2 /></Button>
              </div>
            </li>
          )
        })}
      </ul>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this document?"
        body={deleting ? `“${deleting.title}” is removed from your records. This can’t be undone.` : null}
        confirmLabel="Delete document"
        cancelLabel="Keep it"
        onConfirm={async () => {
          if (!deleting) return
          try {
            await deleteDocument(deleting.id)
            toast.success('Document deleted')
            setDeleting(null)
            onChanged()
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </Section>
  )
}

function UploadDialog({ open, members, memberId, onClose, onDone }: { open: boolean; members: MemberView[]; memberId: number | null; onClose: () => void; onDone: (memberId: number) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? <UploadBody members={members} memberId={memberId} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  )
}

/** The upload form. `save` sends the file somewhere else than the records (a visit's reports); `children` go above the file. */
export function UploadBody({ members, memberId, onClose, onDone, save: send, title: heading = 'Upload a record', description = 'An old prescription, a lab report or a scan: images or PDFs.', action = 'Upload', children }: { members: MemberView[]; memberId: number | null; onClose: () => void; onDone: (memberId: number) => void; save?: (file: File, meta: { title: string; kind: DocumentKind }) => Promise<unknown>; title?: string; description?: string; action?: string; children?: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<DocumentKind>('report')
  const [who, setWho] = useState(String(memberId ?? members[0]?.id ?? ''))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const rules = useResource(getUploadRules).data ?? DEFAULT_UPLOADS
  const dirty = Boolean(file || title)

  const choose = (f: File | undefined) => {
    if (!f) return
    const wrong = uploadError(f, rules)
    if (wrong) return setError(wrong)
    setError(null)
    setFile(f)
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120))
  }
  const save = async () => {
    if (!file) return setError('Choose a file to upload')
    if (title.trim().length < 2) return setError('Give the document a name')
    setBusy(true)
    setError(null)
    try {
      if (send) await send(file, { kind, title: title.trim() })
      else {
        await addDocument(file, { kind, title, memberId: Number(who) })
        toast.success('Document saved', { description: title.trim() })
      }
      onDone(Number(who))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent
      title={heading}
      description={description}
      onEscapeKeyDown={(e) => (busy || !discardOk(dirty)) && e.preventDefault()}
      onPointerDownOutside={(e) => (busy || !discardOk(dirty)) && e.preventDefault()}
    >
      <DialogBody className="space-y-4 pb-3">
        {children}
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            choose(e.dataTransfer.files?.[0])
          }}
          className={cn('flex w-full flex-col items-center rounded-tile border-2 border-dashed px-4 py-7 text-center transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', over ? 'border-brand-400 bg-brand-50' : file ? 'border-vital-300 bg-vital-50/40' : 'border-ink-100 hover:border-brand-200 hover:bg-brand-50/30')}
        >
          {file ? <FileText className="size-7 text-vital-600" /> : <FileUp className="size-7 text-brand-600" />}
          <span className="mt-2 text-body-sm font-semibold text-ink-800">{file ? file.name : 'Choose a file or drop it here'}</span>
          <span className="text-caption text-ink-400">{file ? `${size(file.size)} · Choose another` : `${typesLabel(rules)}, up to ${rules.maxMb} MB`}</span>
        </button>
        <input ref={input} type="file" accept={acceptFor(rules)} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => choose(e.target.files?.[0])} />
        <Field id="up-title" label="Name" required>
          <Input id="up-title" className="h-10" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} placeholder="Blood test, March 2026" />
        </Field>
        <Field id="up-kind" label="Type">
          <ChoiceChips label="Type" options={KINDS} value={kind} onChange={(k) => setKind((k || 'other') as DocumentKind)} />
        </Field>
        {members.length > 1 ? (
          <Field id="up-who" label="Whose record is it?">
            <ChoiceChips label="Whose record is it?" options={members.map((m) => ({ value: String(m.id), label: memberChipLabel(m, members) }))} value={who} onChange={(v) => v && setWho(v)} />
          </Field>
        ) : null}
        {error ? <p className="text-caption text-critical-700" role="alert">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={() => discardOk(dirty) && onClose()} disabled={busy}>Cancel</Button>
        <Button className="shadow-cta" onClick={() => void save()} disabled={busy || !file}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />}
          {busy ? 'Uploading…' : action}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
