'use client'
import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, Clock, FlaskConical, Info, Save, Send, Users } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { DAY, nowMs } from '@/lib/clock'
import { count, fromDateTimeInputs, toDateInput, toTimeInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getAudienceCatalog, getAudienceReach, getCampaign, saveCampaign, testCampaign } from '@/services/notifications.service'
import { can } from '@/store/session.store'
import type { AudienceCatalog, AudienceKey, CampaignRecord, ChannelKey } from '@/types'
import { CHANNELS, ChannelPreview, Counter, smsInfo } from './shared'

interface Values {
  channelKey: ChannelKey
  title: string
  body: string
  providerTemplateId: string
  audienceKey: AudienceKey
  city: string
  timing: 'approval' | 'at'
  date: string
  time: string
}
type Field = keyof Values | 'scheduledAt'

const TITLE_LABEL: Record<ChannelKey, string> = { push: 'Push title', sms: 'Title (inbox and records; not in the SMS)', email: 'Email subject', in_app: 'Inbox title' }

function initial(c: CampaignRecord | null): Values {
  const tomorrow = new Date(nowMs() + DAY).toISOString()
  const at = c?.scheduledAt ?? tomorrow
  return { channelKey: c?.channelKey ?? 'push', title: c?.title ?? '', body: c?.body ?? '', providerTemplateId: c?.providerTemplateId ?? '', audienceKey: c?.audienceKey ?? 'all_patients', city: c?.city ?? '', timing: c?.scheduledAt ? 'at' : 'approval', date: toDateInput(at), time: c?.scheduledAt ? toTimeInput(at) : '11:00' }
}

/** Hour of day in India for an ISO instant. */
const istHour = (iso: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(new Date(iso)))

/** Notifications → Campaigns → New / Edit: a full-page composer for drafts. Sending needs someone else's approval. */
export function CampaignComposerScreen({ code }: { code?: string }) {
  const fetchOne = useCallback(() => (code ? getCampaign(code) : Promise.resolve(null)), [code])
  const res = useResource(fetchOne)
  const catalog = useResource(getAudienceCatalog)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (catalog.error) return <ErrorState message={catalog.error} onRetry={catalog.reload} />
  if (res.loading || !catalog.data) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    )
  }
  if (res.data && !['draft', 'rejected'].includes(res.data.status)) {
    return (
      <>
        <PageHeader title="Edit campaign" />
        <p className="rounded-card bg-white p-5 text-body-sm text-ink-600 shadow-tile" role="status">
          Only drafts and rejected campaigns can be changed. <Link className="text-brand-700 underline" href={`/notifications/campaigns/${res.data.id}`}>Back to the campaign</Link>
          {res.data.status === 'pending_approval' ? ' (withdraw it there first).' : '.'}
        </p>
      </>
    )
  }
  return <Composer campaign={res.data} catalog={catalog.data} />
}

function Composer({ campaign, catalog }: { campaign: CampaignRecord | null; catalog: AudienceCatalog }) {
  const router = useRouter()
  const [v, setV] = useState<Values>(() => initial(campaign))
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [busy, setBusy] = useState<null | 'draft' | 'submit' | 'test'>(null)
  const readOnly = !can('notifications.edit')
  const limits = catalog.limits[v.channelKey]
  const sms = v.channelKey === 'sms' ? smsInfo(v.body) : null
  const set = <K extends keyof Values>(k: K, value: Values[K]) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined, ...(k === 'date' || k === 'time' ? { scheduledAt: undefined } : {}) }))
  }

  const audience = catalog.audiences.find((a) => a.key === v.audienceKey)!
  const fetchReach = useCallback(() => (v.audienceKey === 'city_patients' && !v.city ? Promise.resolve(null) : getAudienceReach(v.audienceKey, v.city || null)), [v.audienceKey, v.city])
  const reach = useResource(fetchReach)
  const scheduledAt = v.timing === 'at' && v.date && v.time ? fromDateTimeInputs(v.date, v.time) : null
  const nightSms = v.channelKey === 'sms' && scheduledAt && (istHour(scheduledAt) < 9 || istHour(scheduledAt) >= 21)

  const check = useMemo(() => {
    const e: Partial<Record<Field, string>> = {}
    if (v.title.trim().length < 3) e.title = 'At least 3 characters.'
    else if (v.title.length > limits.title) e.title = `At most ${limits.title} characters for ${CHANNELS.find((c) => c.key === v.channelKey)!.label}.`
    if (v.body.trim().length < 3) e.body = 'At least 3 characters.'
    else if (v.body.length > limits.body) e.body = `At most ${limits.body} characters.`
    if (v.channelKey === 'sms' && v.providerTemplateId.trim().length < 2) e.providerTemplateId = 'The DLT-registered promotional template id (MSG91 flow id).'
    if (v.audienceKey === 'city_patients' && !v.city) e.city = 'Choose the city.'
    if (v.timing === 'at' && (!scheduledAt || Date.parse(scheduledAt) < nowMs() + 5 * 60_000)) e.scheduledAt = 'Choose a time at least 5 minutes from now.'
    return e
  }, [v, limits, scheduledAt])

  async function save(mode: 'draft' | 'submit' | 'test') {
    if (Object.keys(check).length) {
      setErrors(check)
      toast.error('Check the highlighted fields.')
      return
    }
    setBusy(mode)
    try {
      const saved = await saveCampaign({ title: v.title.trim(), body: v.body.trim(), channelKey: v.channelKey, providerTemplateId: v.channelKey === 'sms' ? v.providerTemplateId.trim() : null, audienceKey: v.audienceKey, city: v.audienceKey === 'city_patients' ? v.city : null, scheduledAt }, { code: campaign?.id, submit: mode === 'submit' })
      if (mode === 'test') {
        const t = await testCampaign(saved.id)
        toast.success(t.note ?? `Draft saved; test sent to ${t.to ?? 'your inbox'}`)
        if (!campaign) router.replace(`/notifications/campaigns/${saved.id}/edit`)
      } else {
        toast.success(mode === 'submit' ? 'Submitted for approval' : 'Draft saved')
        router.push(`/notifications/campaigns/${saved.id}`)
      }
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) {
        const map: Record<string, Field> = { audience: 'audienceKey', channel: 'channelKey' }
        setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, m]) => [map[k] ?? k, m[0]])))
      }
      toast.error(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Link href={campaign ? `/notifications/campaigns/${campaign.id}` : '/notifications/campaigns'} className="mb-2 inline-flex items-center gap-1 text-caption text-ink-500 hover:text-ink-800"><ArrowLeft className="size-3.5" />{campaign ? campaign.title : 'Campaigns'}</Link>
      <PageHeader title={campaign ? 'Edit campaign' : 'New campaign'} description="Write the message, choose who gets it and when. Someone else with approval rights sends it." />
      {campaign?.status === 'rejected' && campaign.rejectedReason ? <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-800">Rejected by {campaign.rejectedBy?.name ?? 'an approver'}: {campaign.rejectedReason}</p> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="min-w-0 space-y-4">
          <Panel title="Channel">
            <div role="radiogroup" aria-label="Channel" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CHANNELS.map((c) => {
                const on = v.channelKey === c.key
                return (
                  <button key={c.key} type="button" role="radio" aria-checked={on} disabled={readOnly} onClick={() => set('channelKey', c.key)} className={cn('flex min-w-0 flex-col items-start gap-1 rounded-tile p-3 text-left ring-1 ring-inset transition-colors', on ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-ink-100 hover:bg-ink-50')}>
                    <c.icon className={cn('size-4', on ? 'text-brand-700' : 'text-ink-400')} />
                    <span className="text-body-sm font-semibold text-ink-800">{c.label}</span>
                    <span className="text-caption text-ink-500">{c.hint}</span>
                  </button>
                )
              })}
            </div>
            <p className="mt-2 text-caption text-ink-400">Limits: title {limits.title} characters, message {limits.body}.{v.channelKey === 'sms' ? ' SMS is billed per segment: 160 GSM characters (153 when split) or 70 Unicode (67).' : ''}</p>
          </Panel>

          <Panel title="Message">
            <div className="space-y-3">
              <div>
                <div className="flex items-baseline justify-between gap-2"><Label htmlFor="c-title">{TITLE_LABEL[v.channelKey]}</Label><Counter value={v.title.length} max={limits.title} /></div>
                <Input id="c-title" value={v.title} onChange={(e) => set('title', e.target.value)} aria-invalid={Boolean(errors.title) || undefined} disabled={readOnly} maxLength={160} />
                {errors.title ? <p className="mt-1 text-caption text-critical-700">{errors.title}</p> : null}
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2"><Label htmlFor="c-body">{v.channelKey === 'sms' ? 'SMS text' : v.channelKey === 'email' ? 'Email text' : 'Message'}</Label><Counter value={v.body.length} max={limits.body} /></div>
                <Textarea id="c-body" rows={5} value={v.body} onChange={(e) => set('body', e.target.value)} aria-invalid={Boolean(errors.body) || undefined} disabled={readOnly} maxLength={500} />
                {errors.body ? <p className="mt-1 text-caption text-critical-700">{errors.body}</p> : null}
                {sms ? (
                  <p className={cn('tnum mt-1 text-caption', sms.segments > 1 ? 'text-caution-700' : 'text-ink-500')}>
                    {sms.encoding} · {sms.length} characters · {sms.segments} segment{sms.segments === 1 ? '' : 's'} · {sms.left} left in this segment
                    {sms.offending.length ? ` · Unicode because of ${sms.offending.map((c) => `“${c}”`).join(' ')}` : ''}
                  </p>
                ) : null}
              </div>
              {v.channelKey === 'sms' ? (
                <div>
                  <Label htmlFor="c-dlt">DLT template id (MSG91 flow)</Label>
                  <Input id="c-dlt" value={v.providerTemplateId} onChange={(e) => set('providerTemplateId', e.target.value)} placeholder="1107…" aria-invalid={Boolean(errors.providerTemplateId) || undefined} disabled={readOnly} maxLength={64} />
                  <p className={cn('mt-1 text-caption', errors.providerTemplateId ? 'text-critical-700' : 'text-ink-400')}>{errors.providerTemplateId ?? 'The text must match the promotional template registered on the DLT portal, or operators drop it.'}</p>
                </div>
              ) : null}
            </div>
          </Panel>

          <Panel title="Audience" description={`Only people who opted in are reached: patients’ “${catalog.optIn.patient}”, doctors’ “${catalog.optIn.doctor}”.`}>
            <div role="radiogroup" aria-label="Audience" className="space-y-1.5">
              {catalog.audiences.map((a) => {
                const on = v.audienceKey === a.key
                return (
                  <button key={a.key} type="button" role="radio" aria-checked={on} disabled={readOnly} onClick={() => set('audienceKey', a.key)} className={cn('flex w-full items-center justify-between gap-3 rounded-chip px-3 py-2 text-left ring-1 ring-inset', on ? 'bg-brand-50 ring-2 ring-brand-500' : 'ring-ink-100 hover:bg-ink-50')}>
                    <span className="min-w-0"><span className="block text-body-sm font-medium text-ink-800">{a.label}</span><span className="text-caption text-ink-400">{a.accountType === 'doctor' ? 'Doctor app' : 'Patient app'}</span></span>
                    <span className="tnum shrink-0 text-right text-caption text-ink-500">{a.optedIn === null ? 'Pick a city' : <><span className="font-semibold text-ink-800">{count(a.optedIn)}</span> of {count(a.total ?? 0)}</>}</span>
                  </button>
                )
              })}
            </div>
            {v.audienceKey === 'city_patients' ? (
              <div className="mt-3 max-w-xs">
                <Label htmlFor="c-city">City</Label>
                <Select id="c-city" value={v.city} onValueChange={(x) => set('city', x)} options={catalog.cities.map((c) => ({ value: c.city, label: `${c.city} (${count(c.patients)} patients)` }))} placeholder="Choose a city" invalid={Boolean(errors.city)} disabled={readOnly} ariaLabel="City" />
                {errors.city ? <p className="mt-1 text-caption text-critical-700">{errors.city}</p> : null}
              </div>
            ) : null}
          </Panel>

          <Panel title="When" description="India Standard Time (IST, UTC+5:30). The approver sends it; nothing goes out before approval.">
            <div role="radiogroup" aria-label="When" className="flex flex-wrap gap-2">
              {([['approval', 'As soon as it’s approved'], ['at', 'At a set time']] as const).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={v.timing === k} disabled={readOnly} onClick={() => set('timing', k)} className={cn('rounded-chip px-3 py-2 text-body-sm font-medium ring-1 ring-inset', v.timing === k ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-500' : 'text-ink-600 ring-ink-100 hover:bg-ink-50')}>{label}</button>
              ))}
            </div>
            {v.timing === 'at' ? (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div><Label htmlFor="c-date">Date</Label><Input id="c-date" type="date" value={v.date} onChange={(e) => set('date', e.target.value)} className="w-44" disabled={readOnly} /></div>
                <div><Label htmlFor="c-time">Time (IST)</Label><Input id="c-time" type="time" value={v.time} onChange={(e) => set('time', e.target.value)} className="w-32" disabled={readOnly} /></div>
              </div>
            ) : null}
            {errors.scheduledAt ? <p className="mt-1 text-caption text-critical-700">{errors.scheduledAt}</p> : null}
            {nightSms ? <p className="mt-2 flex items-start gap-1.5 text-caption text-caution-700"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />Promotional SMS may only be delivered between 9 AM and 9 PM (TRAI); operators hold the rest until morning.</p> : null}
            <p className="mt-2 flex items-start gap-1.5 text-caption text-ink-400"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />The server has no quiet-hours setting: choose a sensible time yourself. If approval comes after the time, it goes out at approval.</p>
          </Panel>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Panel title="Preview">
            <div className="rounded-card bg-ink-50/60 p-3"><ChannelPreview channel={v.channelKey} title={v.title} body={v.body} /></div>
          </Panel>
          <Panel title="Reach now">
            <div className="flex items-center gap-3">
              <Users className="size-5 shrink-0 text-ink-300" aria-hidden />
              <div className="tnum min-w-0">
                {reach.data ? (
                  <>
                    <div className="font-display text-[22px] leading-7 font-bold text-ink-900">{count(reach.data.optedIn)}</div>
                    <div className="text-caption text-ink-500">opted in, of {count(reach.data.total)} in “{audience.label}{v.audienceKey === 'city_patients' && v.city ? `: ${v.city}` : ''}”</div>
                  </>
                ) : reach.loading ? <Skeleton className="h-10 w-32" /> : <div className="text-caption text-ink-500">{reach.error ?? 'Pick a city to count.'}</div>}
              </div>
            </div>
            {reach.data && reach.data.optedIn === 0 ? <p className="mt-2 text-caption text-caution-700">Nobody in this audience has opted in yet: the campaign would reach no one.</p> : null}
          </Panel>
          {!readOnly ? (
            <div className="flex flex-col gap-2">
              <Button onClick={() => void save('submit')} disabled={Boolean(busy)}><Send />{busy === 'submit' ? 'Submitting…' : 'Save and submit for approval'}</Button>
              <Button variant="secondary" onClick={() => void save('draft')} disabled={Boolean(busy)}><Save />{busy === 'draft' ? 'Saving…' : 'Save draft'}</Button>
              <Button variant="ghost" onClick={() => void save('test')} disabled={Boolean(busy)}><FlaskConical />{busy === 'test' ? 'Sending…' : 'Save and send a test to me'}</Button>
              <p className="flex items-start gap-1.5 text-caption text-ink-400"><Clock className="mt-0.5 size-3.5 shrink-0" aria-hidden />Every save and step is recorded in the audit log.</p>
            </div>
          ) : (
            <p className="text-caption text-ink-500">You can view campaigns but not write them (needs notifications.edit).</p>
          )}
        </aside>
      </div>
    </>
  )
}
