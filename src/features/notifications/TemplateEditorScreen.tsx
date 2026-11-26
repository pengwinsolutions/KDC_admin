'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Braces, RotateCcw, Save } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { listTemplates, previewTemplate, resetTemplate, saveTemplate } from '@/services/notifications.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { TemplateChannel, TemplateEvent } from '@/types'
import { useUrlSync } from '../kdc-store/ui'
import { ChannelPreview, Counter, channelLabel, smsInfo, whenIst } from './shared'
import { AUDIENCE_LABEL } from './TemplatesScreen'

const VAR = /\{\{\s*([a-zA-Z]+)\s*\}\}/g
const usedVars = (text: string) => [...text.matchAll(VAR)].map((m) => m[1])

/** Word-level diff (LCS): what changed from the default wording. */
function diffWords(a: string, b: string): { text: string; kind: 'same' | 'add' | 'del' }[] {
  const x = a.split(/(\s+)/)
  const y = b.split(/(\s+)/)
  const dp = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: { text: string; kind: 'same' | 'add' | 'del' }[] = []
  let i = 0
  let j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ text: x[i++], kind: 'same' })
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ text: x[i++], kind: 'del' })
    else out.push({ text: y[j++], kind: 'add' })
  }
  while (i < x.length) out.push({ text: x[i++], kind: 'del' })
  while (j < y.length) out.push({ text: y[j++], kind: 'add' })
  return out
}

function Diff({ from, to }: { from: string; to: string }) {
  if (from === to) return <span className="text-ink-400">Same as the default.</span>
  return (
    <span className="break-words whitespace-pre-wrap">
      {diffWords(from, to).map((p, i) => (
        <span key={i} className={cn(p.kind === 'add' && 'rounded-sm bg-vital-50 text-vital-800', p.kind === 'del' && 'rounded-sm bg-critical-50 text-critical-700 line-through')}>{p.text}</span>
      ))}
    </span>
  )
}

/** Notifications → Templates → one message: its wording per channel, with variables, a live preview, validation, a diff and reset. */
export function TemplateEditorScreen({ event }: { event: string }) {
  const res = useResource(listTemplates)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <div className="space-y-3" aria-busy><Skeleton className="h-8 w-72" /><Skeleton className="h-96 w-full" /></div>
  const t = res.data.find((x) => x.event === event)
  if (!t) return <ErrorState message="This notification doesn’t exist." onRetry={res.reload} />
  return <Editor key={t.event} initial={t} />
}

function Editor({ initial }: { initial: TemplateEvent }) {
  const sp = useSearchParams()
  const sync = useUrlSync()
  const [t, setT] = useState(initial)
  const [channel, setChannel] = useState<string>(t.channels.some((c) => c.channel === sp.get('channel')) ? sp.get('channel')! : t.channels[0].channel)
  const current = t.channels.find((c) => c.channel === channel)!
  const pick = (c: string) => {
    setChannel(c)
    sync({ channel: c })
  }
  return (
    <>
      <Link href="/notifications/templates" className="mb-2 inline-flex items-center gap-1 text-caption text-ink-500 hover:text-ink-800"><ArrowLeft className="size-3.5" />Templates</Link>
      <PageHeader title={t.channels[0].default.title.replace(VAR, (_, v: string) => `[${v}]`)} description={t.description} />
      <div className="mb-3 flex flex-wrap items-center gap-2 text-caption text-ink-500">
        <code className="rounded bg-ink-50 px-1.5 py-0.5 text-ink-600">{t.event}</code>
        <span>{AUDIENCE_LABEL[t.audience]}</span>
        <span>· {t.category}</span>
        {t.preference ? <span>· Can be turned off by the user</span> : <span>· Always sent (transactional)</span>}
        {t.customised ? <StatusBadge label="Customised" tone="info" /> : null}
      </div>
      <Tabs value={channel} onValueChange={pick}>
        <TabsList>
          {t.channels.map((c) => (
            <TabsTrigger key={c.channel} value={c.channel}>{channelLabel(c.channel)}{c.customised ? ' •' : ''}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <ChannelEditor key={`${channel}:${current.updatedAt ?? ''}`} t={t} c={current} onSaved={setT} />
    </>
  )
}

function ChannelEditor({ t, c, onSaved }: { t: TemplateEvent; c: TemplateChannel; onSaved: (t: TemplateEvent) => void }) {
  const canEdit = can('notifications.edit')
  const isSms = c.channel === 'sms'
  const [title, setTitle] = useState(c.title)
  const [body, setBody] = useState(c.body)
  const [dlt, setDlt] = useState(c.providerTemplateId ?? '')
  const [active, setActive] = useState(c.active)
  const [examples, setExamples] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState<Record<string, string>>({})
  const [sel, setSel] = useState<{ field: 'title' | 'body'; start: number; end: number }>({ field: 'body', start: c.body.length, end: c.body.length })
  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const unknown = useMemo(() => [...new Set([...usedVars(isSms ? '' : title), ...usedVars(body)])].filter((v) => !t.variables.includes(v)), [title, body, isSms, t.variables])
  const dirty = title !== c.title || body !== c.body || dlt !== (c.providerTemplateId ?? '') || active !== c.active
  const sms = isSms ? smsInfo(body) : null
  const tooLong = isSms ? body.length > t.smsMax : body.length > 1000

  // Live preview from the server (debounced), with the example values typed here.
  const [preview, setPreview] = useState<{ title: string; body: string } | null>(null)
  useEffect(() => {
    let alive = true
    const h = setTimeout(() => {
      const vars = Object.fromEntries(Object.entries(examples).filter(([, v]) => v.trim()))
      previewTemplate(t.event, c.channel, { title: isSms ? undefined : title, body, vars }).then((p) => alive && setPreview(p), () => undefined)
    }, 350)
    return () => {
      alive = false
      clearTimeout(h)
    }
  }, [t.event, c.channel, title, body, examples, isSms])

  const remember = (field: 'title' | 'body') => (e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setSel({ field, start: e.currentTarget.selectionStart ?? 0, end: e.currentTarget.selectionEnd ?? 0 })
  }
  const insert = useCallback(
    (v: string) => {
      const token = `{{${v}}}`
      const f = isSms ? 'body' : sel.field
      const text = f === 'title' ? title : body
      const { start, end } = sel.field === f ? sel : { start: text.length, end: text.length }
      const next = text.slice(0, start) + token + text.slice(end)
      if (f === 'title') setTitle(next)
      else setBody(next)
      const pos = start + token.length
      setSel({ field: f, start: pos, end: pos })
      requestAnimationFrame(() => {
        const el = f === 'title' ? titleRef.current : bodyRef.current
        el?.focus()
        el?.setSelectionRange(pos, pos)
      })
    },
    [title, body, isSms, sel],
  )

  async function save() {
    if (unknown.length || tooLong) return
    setBusy(true)
    setServerErr({})
    try {
      onSaved(await saveTemplate(t.event, c.channel, { ...(isSms ? {} : { title }), body, ...(isSms ? { providerTemplateId: dlt.trim() || null } : {}), active }))
      toast.success('Wording saved · recorded in the audit log')
    } catch (e) {
      if (e instanceof ApiError) setServerErr(Object.fromEntries(Object.entries(e.fields).map(([k, m]) => [k, m[0]])))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const reset = () =>
    confirmAction({
      title: `Reset the ${channelLabel(c.channel)} wording to the default?`,
      description: 'Your version is removed and the default wording is used from the next message.',
      confirmLabel: 'Reset to default',
      destructive: true,
      onConfirm: async () => {
        try {
          onSaved(await resetTemplate(t.event, c.channel))
          toast.success('Back to the default wording')
        } catch (e) {
          toast.error(errorText(e))
          throw e
        }
      },
    })

  return (
    <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <div className="min-w-0 space-y-4">
        <Panel title={`${channelLabel(c.channel)} wording`} description={c.customised ? `Customised${c.updatedBy ? ` by ${c.updatedBy}` : ''}${c.updatedAt ? ` · ${whenIst(c.updatedAt)}` : ''}` : 'Default wording'}>
          <div className="space-y-3">
            {!isSms ? (
              <div>
                <div className="flex items-baseline justify-between gap-2"><Label htmlFor="t-title">{c.channel === 'email' ? 'Subject' : 'Title'}</Label><Counter value={title.length} max={c.channel === 'push' ? 65 : 160} /></div>
                <Input id="t-title" ref={titleRef} value={title} onChange={(e) => (setTitle(e.target.value), remember('title')(e))} onSelect={remember('title')} onFocus={remember('title')} disabled={!canEdit} maxLength={160} aria-invalid={Boolean(serverErr.title) || undefined} />
                {serverErr.title ? <p className="mt-1 text-caption text-critical-700">{serverErr.title}</p> : null}
              </div>
            ) : null}
            <div>
              <div className="flex items-baseline justify-between gap-2"><Label htmlFor="t-body">{isSms ? 'SMS text' : 'Text'}</Label><Counter value={body.length} max={isSms ? t.smsMax : 1000} /></div>
              <Textarea id="t-body" ref={bodyRef} rows={5} value={body} onChange={(e) => (setBody(e.target.value), remember('body')(e))} onSelect={remember('body')} onFocus={remember('body')} disabled={!canEdit} maxLength={1000} aria-invalid={Boolean(serverErr.body || unknown.length) || undefined} />
              {sms ? <p className="tnum mt-1 text-caption text-ink-500">{sms.encoding} · {sms.segments} segment{sms.segments === 1 ? '' : 's'} before variables are filled in</p> : null}
              {unknown.length ? <p className="mt-1 text-caption text-critical-700">Unknown variable{unknown.length > 1 ? 's' : ''}: {unknown.map((v) => `{{${v}}}`).join(', ')}. This message only provides the ones listed below.</p> : null}
              {serverErr.body ? <p className="mt-1 text-caption text-critical-700">{serverErr.body}</p> : null}
            </div>
            <div>
              <p className="mb-1 flex items-center gap-1.5 text-caption font-medium text-ink-500"><Braces className="size-3.5" aria-hidden />Variables (click to insert at the cursor)</p>
              <div className="flex flex-wrap gap-1.5">
                {t.variables.map((v) => (
                  <button key={v} type="button" disabled={!canEdit} onClick={() => insert(v)} className={cn('rounded-chip px-2 py-1 font-mono text-caption ring-1 ring-inset', usedVars(`${title} ${body}`).includes(v) ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>{`{{${v}}}`}</button>
                ))}
              </div>
            </div>
            {isSms ? (
              <div>
                <Label htmlFor="t-dlt">DLT template id (MSG91 flow)</Label>
                <Input id="t-dlt" value={dlt} onChange={(e) => setDlt(e.target.value)} disabled={!canEdit} maxLength={64} placeholder="1107…" />
                <p className={cn('mt-1 text-caption', dlt ? 'text-ink-400' : 'text-caution-700')}>{dlt ? 'The text must match the DLT-registered template.' : 'Without it this message isn’t sent by SMS (the inbox and other channels still go).'}</p>
              </div>
            ) : null}
            <label className="flex items-center justify-between gap-3 rounded-chip bg-ink-50/60 px-3 py-2">
              <span className="text-body-sm text-ink-700">Send this message by {channelLabel(c.channel).toLowerCase()}<span className="block text-caption text-ink-400">Off: skipped on this channel and shown as skipped in the delivery log.</span></span>
              <Switch checked={active} onCheckedChange={setActive} disabled={!canEdit || c.channel === 'in_app'} aria-label="Active" />
            </label>
          </div>
          {canEdit ? (
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {c.customised ? <Button variant="ghost" onClick={reset}><RotateCcw />Reset to default</Button> : null}
              <Button variant="secondary" disabled={!dirty || busy} onClick={() => (setTitle(c.title), setBody(c.body), setDlt(c.providerTemplateId ?? ''), setActive(c.active))}>Discard changes</Button>
              <Button onClick={() => void save()} disabled={!dirty || busy || unknown.length > 0 || tooLong}><Save />{busy ? 'Saving…' : 'Save wording'}</Button>
            </div>
          ) : (
            <p className="mt-3 text-caption text-ink-500">You can read the wording; changing it needs notifications.edit.</p>
          )}
        </Panel>

        <Panel title="Changes from the default">
          <KV items={[...(isSms ? [] : ([[c.channel === 'email' ? 'Subject' : 'Title', <Diff key="t" from={c.default.title} to={title} />]] as [string, React.ReactNode][])), ['Text', <Diff key="b" from={c.default.body} to={body} />]]} className="sm:grid-cols-1" />
        </Panel>
      </div>

      <aside className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:self-start">
        <Panel title="Live preview" description="Rendered by the server with example values">
          <div className="rounded-card bg-ink-50/60 p-3">{preview ? <ChannelPreview channel={c.channel} title={preview.title} body={preview.body} /> : <Skeleton className="h-20 w-full" />}</div>
        </Panel>
        <Panel title="Example values">
          <div className="space-y-2">
            {t.variables.map((v) => (
              <div key={v} className="grid grid-cols-[100px_minmax(0,1fr)] items-center gap-2">
                <Label htmlFor={`ex-${v}`} className="truncate font-mono text-caption">{v}</Label>
                <Input id={`ex-${v}`} value={examples[v] ?? ''} onChange={(e) => setExamples((x) => ({ ...x, [v]: e.target.value }))} placeholder={`[${v}]`} className="h-8" />
              </div>
            ))}
          </div>
        </Panel>
      </aside>
    </div>
  )
}
