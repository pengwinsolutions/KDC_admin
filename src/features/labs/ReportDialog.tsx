'use client'
import { useCallback, useRef, useState } from 'react'
import { ExternalLink, FileUp, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime, humanize } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { amendReport, getReport, getSignatories, publishReport, REPORT_CATEGORIES, reportFileContent, RESULT_FLAGS, uploadReportFile, type BookingDetail, type BookingPerson, type LabReport, type ResultFlag, type ResultRow } from '@/services/portal/labs'
import { FieldMsg } from './shared'

type Mode = 'publish' | 'amend'
interface FileItem { fileId: number; name: string; pages: number }
interface Row { name: string; value: string; unit: string; rangeText: string; flag: ResultFlag }
const blankRow = (): Row => ({ name: '', value: '', unit: '', rangeText: '', flag: 'normal' })
const FLAG_TONE: Record<ResultFlag, 'success' | 'pending' | 'danger' | 'neutral' | 'info'> = { normal: 'success', borderline: 'pending', high: 'danger', low: 'danger', critical: 'danger' }

/** Opens a report file (PDF) in a new tab. */
export async function openReportFile(fileId: number) {
  try {
    const f = await reportFileContent(fileId)
    const url = URL.createObjectURL(f.blob)
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    toast.error(errorText(e))
  }
}

/**
 * Publish one person's report (PDFs, signatory, optional results and summary), or
 * amend a published one (a reason is required; the previous version is kept).
 */
export function ReportDialog({ open, onOpenChange, booking, mode, people, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; booking: BookingDetail; mode: Mode; people: BookingPerson[]; onDone: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && people.length ? <Body booking={booking} mode={mode} people={people} onClose={() => onOpenChange(false)} onDone={onDone} /> : null}
    </Dialog>
  )
}

function Body({ booking, mode, people, onClose, onDone }: { booking: BookingDetail; mode: Mode; people: BookingPerson[]; onClose: () => void; onDone: () => void }) {
  const [personId, setPersonId] = useState(people[0].id)
  const person = people.find((p) => p.id === personId) ?? people[0]
  const reportCode = person.report?.code ?? ''
  const fetchReport = useCallback(() => (mode === 'amend' && reportCode ? getReport(reportCode) : Promise.resolve(null)), [mode, reportCode])
  const report = useResource(fetchReport, `${mode}:${reportCode}`)
  const labCode = booking.lab?.code ?? ''
  const fetchSignatories = useCallback(() => getSignatories(labCode), [labCode])
  const signatories = useResource(fetchSignatories, labCode)

  return (
    <DialogContent title={mode === 'publish' ? 'Publish report' : 'Amend report'} description={`${booking.code} · ${booking.lab?.name ?? ''}`} className="max-w-3xl">
      {people.length > 1 ? (
        <div className="px-5 pb-2">
          <Label htmlFor="rp-person">Person</Label>
          <Select id="rp-person" value={String(personId)} onValueChange={(v) => setPersonId(Number(v))} options={people.map((p) => ({ value: String(p.id), label: `${p.name ?? 'Patient'} — ${p.tests.map((t) => t.name).join(', ')}` }))} ariaLabel="Person" />
        </div>
      ) : null}
      {mode === 'amend' && (report.loading || !report.data) ? (
        report.error ? <DialogBody><p className="text-caption text-critical-700">{report.error}</p></DialogBody> : <DialogBody><Skeleton className="h-40 w-full" /></DialogBody>
      ) : (
        <Editor key={`${person.id}:${report.data?.version ?? 0}`} booking={booking} mode={mode} person={person} report={report.data} signatories={(signatories.data ?? []).filter((s) => s.active || s.id === report.data?.signatory?.id)} signatoriesLoading={signatories.loading} signatoriesError={signatories.error} onClose={onClose} onDone={onDone} />
      )}
    </DialogContent>
  )
}

function Editor({ booking, mode, person, report, signatories, signatoriesLoading, signatoriesError, onClose, onDone }: { booking: BookingDetail; mode: Mode; person: BookingPerson; report: LabReport | null; signatories: { id: number; name: string; qualification: string; regNo: string; active: boolean }[]; signatoriesLoading: boolean; signatoriesError: string | null; onClose: () => void; onDone: () => void }) {
  const [files, setFiles] = useState<FileItem[]>([])
  const [uploading, setUploading] = useState(0)
  const [picked, setSignatoryId] = useState(report?.signatory?.id ? String(report.signatory.id) : '')
  // One active signatory: they're the default.
  const signatoryId = picked || (signatories.length === 1 ? String(signatories[0].id) : '')
  const [category, setCategory] = useState('blood')
  const [summary, setSummary] = useState(report?.summary ?? '')
  const [rows, setRows] = useState<Row[]>(() => (report?.results.length ? report.results.map((r) => ({ name: r.name, value: r.value, unit: r.unit ?? '', rangeText: r.rangeText ?? '', flag: r.flag })) : []))
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  async function addFiles(list: FileList | null) {
    if (!list?.length) return
    for (const f of Array.from(list)) {
      if (f.type && f.type !== 'application/pdf') {
        toast.error(`${f.name} isn’t a PDF.`)
        continue
      }
      setUploading((n) => n + 1)
      try {
        const up = await uploadReportFile(f)
        setFiles((xs) => [...xs, { fileId: up.id, name: up.name ?? f.name, pages: 1 }])
        setErrors((e) => ({ ...e, files: '' }))
      } catch (e) {
        toast.error(errorText(e))
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  function validate() {
    const e: Record<string, string> = {}
    if (mode === 'publish' && !files.length) e.files = 'Upload the signed report PDF.'
    if (!signatoryId) e.signatoryId = 'Choose who signed the report.'
    rows.forEach((r, i) => {
      const empty = !r.name.trim() && !r.value.trim() && !r.unit.trim() && !r.rangeText.trim()
      if (empty) return
      if (!r.name.trim()) e[`results.${i}.name`] = 'Name the result.'
      if (!r.value.trim()) e[`results.${i}.value`] = 'Enter the value.'
    })
    if (mode === 'amend' && reason.trim().length < 3) e.reason = 'Say why the report is being amended.'
    return e
  }

  async function submit() {
    const e = validate()
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    const results: ResultRow[] = rows
      .filter((r) => r.name.trim() || r.value.trim())
      .map((r) => ({ name: r.name.trim(), value: r.value.trim(), ...(r.unit.trim() ? { unit: r.unit.trim() } : {}), ...(r.rangeText.trim() ? { rangeText: r.rangeText.trim() } : {}), flag: r.flag }))
    const fileBody = files.map((f) => ({ fileId: f.fileId, pages: Math.max(1, Math.min(200, Math.round(f.pages) || 1)) }))
    setBusy(true)
    try {
      if (mode === 'publish') {
        await act(() => publishReport(booking.code, { patientId: person.id, signatoryId: Number(signatoryId), category, summary: summary.trim() || undefined, results, files: fileBody }), `Report published for ${person.name ?? 'the patient'}`)
      } else {
        await act(() => amendReport(report!.code, { reason: reason.trim(), signatoryId: Number(signatoryId), summary: summary.trim(), results, ...(fileBody.length ? { files: fileBody } : {}) }), `Report amended to v${(report?.version ?? 1) + 1}`)
      }
      onDone()
      onClose()
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k.replace(/^range$/, 'rangeText'), v[0]])))
      setBusy(false)
    }
  }

  const err = (k: string) => errors[k] || undefined
  const flagged = rows.filter((r) => ['high', 'low', 'critical'].includes(r.flag)).length
  const critical = rows.filter((r) => r.flag === 'critical').length

  return (
    <>
      <DialogBody>
        <div className="space-y-4 pb-2">
          <p className="text-body-sm text-ink-600">
            <span className="font-medium text-ink-800">{person.name ?? 'Patient'}</span> · {person.tests.map((t) => t.name).join(', ')}
            {report ? <> · currently <span className="font-medium">v{report.version}</span></> : null}
          </p>

          <section>
            <Label>Report PDF{mode === 'publish' ? <span className="text-critical-600"> *</span> : null}</Label>
            {mode === 'amend' && report?.files.length ? (
              <div className="mb-2 rounded-chip bg-ink-50/70 px-3 py-2 text-caption text-ink-600">
                Current files:{' '}
                {report.files.map((f, i) => (
                  <button key={f.id} type="button" onClick={() => openReportFile(f.id)} className="mr-2 inline-flex items-center gap-1 text-brand-700 hover:underline">
                    {f.name}{i === 0 ? ' (primary)' : ''}<ExternalLink className="size-3" />
                  </button>
                ))}
                <div className="mt-0.5 text-ink-400">Upload new files only to replace them; otherwise they stay.</div>
              </div>
            ) : null}
            {files.length ? (
              <ul className="mb-2 space-y-1">
                {files.map((f, i) => (
                  <li key={f.fileId} className="flex items-center gap-2 rounded-chip px-2 py-1 ring-1 ring-ink-100 ring-inset">
                    <span className="min-w-0 flex-1 truncate text-body-sm text-ink-700">{f.name}{i === 0 ? <span className="text-caption text-ink-400"> · primary</span> : null}</span>
                    <Label htmlFor={`pages-${f.fileId}`} className="mb-0 text-caption text-ink-500">Pages</Label>
                    <Input id={`pages-${f.fileId}`} type="number" min={1} max={200} value={f.pages} onChange={(e) => setFiles((xs) => xs.map((x) => (x.fileId === f.fileId ? { ...x, pages: Number(e.target.value) } : x)))} className="tnum h-8 w-16" />
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.name}`} onClick={() => setFiles((xs) => xs.filter((x) => x.fileId !== f.fileId))}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input ref={fileInput} type="file" accept="application/pdf" multiple className="sr-only" id="rp-file" onChange={(e) => void addFiles(e.target.files)} />
            <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()} disabled={uploading > 0}><FileUp />{uploading ? 'Uploading…' : files.length ? 'Add another PDF' : 'Upload PDF'}</Button>
            <FieldMsg error={err('files') ?? err('files.0.fileId')} hint="The lab’s signed PDF. The first file is the primary document." />
          </section>

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="rp-sig">Signatory<span className="text-critical-600"> *</span></Label>
              <Select id="rp-sig" value={signatoryId} onValueChange={setSignatoryId} options={signatories.map((s) => ({ value: String(s.id), label: `${s.name}, ${s.qualification} (${s.regNo})${s.active ? '' : ' — inactive'}` }))} placeholder={signatoriesLoading ? 'Loading…' : signatories.length ? 'Choose the pathologist' : signatoriesError ? 'Couldn’t load signatories' : 'No active signatories'} invalid={Boolean(err('signatoryId'))} ariaLabel="Signatory" />
              <FieldMsg error={err('signatoryId') ?? (!signatoriesLoading ? (signatoriesError ?? undefined) : undefined)} hint={!signatoriesLoading && !signatories.length ? 'Add one under the lab’s Signatories tab.' : undefined} />
            </div>
            {mode === 'publish' ? (
              <div>
                <Label htmlFor="rp-cat">Category</Label>
                <Select id="rp-cat" value={category} onValueChange={setCategory} options={REPORT_CATEGORIES.map((c) => ({ value: c, label: humanize(c) }))} ariaLabel="Category" />
                <FieldMsg error={err('category')} />
              </div>
            ) : null}
          </section>

          <section>
            <div className="mb-1 flex items-center justify-between gap-2">
              <Label className="mb-0">Results <span className="font-normal text-ink-400">(optional key values)</span></Label>
              <span className="tnum text-caption text-ink-500">{rows.length} rows{flagged ? ` · ${flagged} flagged` : ''}{critical ? ` · ${critical} critical` : ''}</span>
            </div>
            {rows.length ? (
              <div className="scrollbar-thin overflow-x-auto">
                <table className="w-full min-w-[620px] text-body-sm">
                  <thead>
                    <tr className="text-left text-caption text-ink-400">
                      <th className="py-1 pr-1 font-medium">Parameter</th>
                      <th className="py-1 pr-1 font-medium">Value</th>
                      <th className="py-1 pr-1 font-medium">Unit</th>
                      <th className="py-1 pr-1 font-medium">Reference range</th>
                      <th className="py-1 pr-1 font-medium">Flag</th>
                      <th className="py-1"><span className="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className={cn('align-top', r.flag === 'critical' && 'bg-critical-50/60')}>
                        <td className="py-0.5 pr-1"><Input aria-label={`Row ${i + 1} parameter`} value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} aria-invalid={Boolean(err(`results.${i}.name`))} className="h-8" /><FieldMsg error={err(`results.${i}.name`)} /></td>
                        <td className="py-0.5 pr-1"><Input aria-label={`Row ${i + 1} value`} value={r.value} onChange={(e) => setRow(i, { value: e.target.value })} aria-invalid={Boolean(err(`results.${i}.value`))} className="tnum h-8 w-24" /><FieldMsg error={err(`results.${i}.value`)} /></td>
                        <td className="py-0.5 pr-1"><Input aria-label={`Row ${i + 1} unit`} value={r.unit} onChange={(e) => setRow(i, { unit: e.target.value })} className="h-8 w-20" /><FieldMsg error={err(`results.${i}.unit`)} /></td>
                        <td className="py-0.5 pr-1"><Input aria-label={`Row ${i + 1} reference range`} value={r.rangeText} onChange={(e) => setRow(i, { rangeText: e.target.value })} placeholder="70–100" className="tnum h-8 w-28" /><FieldMsg error={err(`results.${i}.rangeText`)} /></td>
                        <td className="py-0.5 pr-1"><Select value={r.flag} onValueChange={(v) => setRow(i, { flag: v as ResultFlag })} options={RESULT_FLAGS.map((f) => ({ value: f, label: humanize(f) }))} ariaLabel={`Row ${i + 1} flag`} className={cn('h-8 w-[118px]', r.flag === 'critical' && 'font-semibold text-critical-700')} /></td>
                        <td className="py-0.5"><Button variant="ghost" size="icon-sm" aria-label={`Remove row ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Trash2 /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => setRows((rs) => [...rs, blankRow()])}><Plus />Add result</Button>
            {critical ? <p className="mt-1 rounded-chip bg-critical-50 px-3 py-1.5 text-caption text-critical-700" role="status">{critical} critical value{critical === 1 ? '' : 's'}: make sure the patient’s doctor is told.</p> : null}
            <FieldMsg error={err('results')} />
          </section>

          <section>
            <Label htmlFor="rp-summary">Summary <span className="font-normal text-ink-400">(shown to the patient)</span></Label>
            <Textarea id="rp-summary" value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={1000} aria-invalid={Boolean(err('summary'))} />
            <FieldMsg error={err('summary')} />
          </section>

          {mode === 'amend' ? (
            <section>
              <Label htmlFor="rp-reason">Reason for the amendment<span className="text-critical-600"> *</span></Label>
              <Input id="rp-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} placeholder="e.g. Corrected haemoglobin unit" aria-invalid={Boolean(err('reason'))} />
              <FieldMsg error={err('reason')} hint="Kept in the version history; the patient and their doctors are told the report was updated." />
            </section>
          ) : null}

          {report?.versions.length ? <Versions report={report} /> : null}
          {errors.patientId ? <p className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="alert">{errors.patientId}</p> : null}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={submit} disabled={busy || uploading > 0}>{busy ? 'Saving…' : mode === 'publish' ? 'Publish report' : `Save as v${(report?.version ?? 1) + 1}`}</Button>
      </DialogFooter>
    </>
  )
}

function Versions({ report }: { report: LabReport }) {
  const [openV, setOpenV] = useState<number | null>(null)
  return (
    <section>
      <Label className="mb-1">Versions</Label>
      <ol className="divide-y divide-ink-50 rounded-chip ring-1 ring-ink-100 ring-inset">
        {[...report.versions].reverse().map((v) => (
          <li key={v.version} className="px-3 py-2">
            <button type="button" className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpenV(openV === v.version ? null : v.version)} aria-expanded={openV === v.version}>
              <span className="min-w-0">
                <span className="text-body-sm font-medium text-ink-800">v{v.version}</span>
                {v.version === report.version ? <span className="ml-1.5"><StatusBadge label="Current" tone="success" /></span> : null}
                <span className="block text-caption text-ink-500">{v.reason ?? (v.version === 1 ? 'First published' : '—')}</span>
              </span>
              <span className="tnum shrink-0 text-right text-caption text-ink-400">{dateTime(v.at)}<span className="block">{v.by ?? v.signatory?.name ?? ''}</span></span>
            </button>
            {openV === v.version ? (
              <div className="mt-2 space-y-1 text-caption text-ink-600">
                {v.signatory ? <div>Signed by {v.signatory.name}{v.signatory.qualification ? `, ${v.signatory.qualification}` : ''}</div> : null}
                {v.summary ? <div>Summary: {v.summary}</div> : null}
                {v.results?.length ? (
                  <table className="w-full">
                    <tbody>
                      {v.results.map((r, i) => (
                        <tr key={i}>
                          <td className="py-0.5 pr-2">{r.name}</td>
                          <td className="tnum py-0.5 pr-2">{r.value} {r.unit ?? ''}</td>
                          <td className="tnum py-0.5 pr-2 text-ink-400">{r.rangeText ?? ''}</td>
                          <td className="py-0.5"><StatusBadge label={humanize(r.flag)} tone={FLAG_TONE[r.flag] ?? 'neutral'} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <div className="text-ink-400">No result rows.</div>}
                {v.files?.length ? (
                  <div>
                    Files:{' '}
                    {v.files.map((f, i) => {
                      const id = f.fileId ?? f.id
                      return id ? <button key={i} type="button" onClick={() => openReportFile(id)} className="mr-2 text-brand-700 hover:underline">{f.name ?? `File ${i + 1}`}</button> : null
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Read-only view of a published report (labs.view): results, summary, signatory, files and versions. */
export function ReportView({ code, onOpenChange }: { code: string | null; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={Boolean(code)} onOpenChange={onOpenChange}>
      {code ? <ViewBody code={code} onClose={() => onOpenChange(false)} /> : null}
    </Dialog>
  )
}

function ViewBody({ code, onClose }: { code: string; onClose: () => void }) {
  const fetchReport = useCallback(() => getReport(code), [code])
  const res = useResource(fetchReport, code)
  const r = res.data
  return (
    <DialogContent title={r ? `${r.name} · v${r.version}` : 'Report'} description={r ? [r.code, r.person?.name, r.lab?.name].filter(Boolean).join(' · ') : code} className="max-w-3xl">
      <DialogBody>
        {!r ? (
          res.error ? <p className="text-caption text-critical-700" role="alert">{res.error} <button type="button" className="text-brand-700 hover:underline" onClick={res.reload}>Retry</button></p> : <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-4 pb-2 text-body-sm">
            <p className="text-ink-600">
              {r.reportedAt ? <>Published {dateTime(r.reportedAt)}</> : 'Not published yet'}
              {r.signatory ? <> · signed by <span className="font-medium text-ink-800">{r.signatory.name}</span>{r.signatory.qualification ? `, ${r.signatory.qualification}` : ''}{r.signatory.regNo ? ` (${r.signatory.regNo})` : ''}</> : null}
              {r.amendedAt ? <> · amended {dateTime(r.amendedAt)}{r.amendReason ? `: ${r.amendReason}` : ''}</> : null}
            </p>
            <section>
              <Label className="mb-1">Files</Label>
              {r.files.length ? r.files.map((f) => (
                <button key={f.id} type="button" onClick={() => openReportFile(f.id)} className="mr-3 inline-flex items-center gap-1 text-brand-700 hover:underline">
                  {f.name}{f.primary ? ' (primary)' : ''}<ExternalLink className="size-3" />
                </button>
              )) : <span className="text-ink-400">No files.</span>}
            </section>
            <section>
              <Label className="mb-1">Results</Label>
              {r.results.length ? (
                <table className="w-full">
                  <tbody>
                    {r.results.map((x, i) => (
                      <tr key={i} className={cn(x.flag === 'critical' && 'bg-critical-50/60')}>
                        <td className="py-0.5 pr-2 text-ink-800">{x.name}</td>
                        <td className="tnum py-0.5 pr-2">{x.value} {x.unit ?? ''}</td>
                        <td className="tnum py-0.5 pr-2 text-ink-400">{x.rangeText ?? ''}</td>
                        <td className="py-0.5"><StatusBadge label={humanize(x.flag)} tone={FLAG_TONE[x.flag] ?? 'neutral'} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-ink-400">No result rows.</p>}
            </section>
            <section>
              <Label className="mb-1">Summary</Label>
              <p className="whitespace-pre-wrap text-ink-700">{r.summary || <span className="text-ink-400">None.</span>}</p>
            </section>
            {r.versions.length ? <Versions report={r} /> : null}
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </DialogFooter>
    </DialogContent>
  )
}
