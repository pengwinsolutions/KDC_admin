'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Ban, FlaskConical, Pencil, RotateCcw, Send, ShieldCheck, ThumbsDown, ThumbsUp, Trash2, Undo2 } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, percent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getAudienceReach, getCampaign, getCampaignReport } from '@/services/notifications.service'
import { can } from '@/store/session.store'
import type { CampaignRecord, CampaignReport } from '@/types'
import { AllClear, useUrlSync } from '../kdc-store/ui'
import { approveFlow, cancelFlow, deleteFlow, rejectFlow, submitFlow, testFlow, withdrawFlow } from './campaign-actions'
import { CampaignBadge, ChannelIcon, ChannelPreview, smsInfo, whenIst } from './shared'

const TABS = ['overview', 'delivery', 'activity'] as const
type Tab = (typeof TABS)[number]

/** Notifications → Campaigns → one campaign: its content per channel, audience and live reach, the delivery funnel, failures and the audit trail. */
export function CampaignDetailScreen({ code }: { code: string }) {
  const router = useRouter()
  const sp = useSearchParams()
  const sync = useUrlSync()
  const [signal, reload] = useReloader()
  const fetchOne = useCallback(() => getCampaign(code), [code])
  const fetchReport = useCallback(() => getCampaignReport(code), [code])
  const res = useResource(fetchOne, String(signal))
  const report = useResource(fetchReport, String(signal))
  const [tab, setTabState] = useState<Tab>((TABS as readonly string[]).includes(sp.get('tab') ?? '') ? (sp.get('tab') as Tab) : 'overview')
  const setTab = (t: string) => {
    setTabState(t as Tab)
    sync({ tab: t === 'overview' ? null : t })
  }
  const c = res.data

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!c) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const canEdit = can('notifications.edit')
  const canApprove = can('notifications.approve')
  const editable = c.status === 'draft' || c.status === 'rejected'
  const afterDelete = () => router.push('/notifications/campaigns')
  const actions = (
    <>
      {canEdit && editable ? <Button variant="secondary" onClick={() => router.push(`/notifications/campaigns/${c.id}/edit`)}><Pencil />Edit</Button> : null}
      {canEdit ? <Button variant="secondary" onClick={() => testFlow(c)} title="Sends this campaign to you only"><FlaskConical />Test to me</Button> : null}
      {canEdit && editable ? <Button onClick={() => submitFlow(c, reload)}><Send />Submit for approval</Button> : null}
      {canEdit && c.status === 'pending_approval' && c.youCannotApprove ? <Button variant="secondary" onClick={() => withdrawFlow(c, reload)}><Undo2 />Withdraw</Button> : null}
      {canApprove && c.status === 'pending_approval' && !c.youCannotApprove ? (
        <>
          <Button variant="destructive-soft" onClick={() => rejectFlow(c, reload)}><ThumbsDown />Reject</Button>
          {c.scheduledAt ? <Button variant="secondary" onClick={() => void approveFlow(c, reload, true)}><Send />Approve and send now</Button> : null}
          <Button onClick={() => void approveFlow(c, reload)}><ThumbsUp />Approve</Button>
        </>
      ) : null}
      {canApprove && c.status === 'scheduled' && !c.youCannotApprove ? <Button variant="secondary" onClick={() => void approveFlow({ ...c, status: 'pending_approval' }, reload, true)}><Send />Send now</Button> : null}
      {canEdit && ['draft', 'pending_approval', 'scheduled', 'rejected'].includes(c.status) ? <Button variant="ghost" onClick={() => cancelFlow(c, reload)}><Ban />Cancel</Button> : null}
      {canEdit && ['draft', 'cancelled', 'rejected'].includes(c.status) ? <Button variant="ghost" onClick={() => deleteFlow(c, afterDelete)}><Trash2 />Delete</Button> : null}
    </>
  )

  return (
    <>
      <Link href="/notifications/campaigns" className="mb-2 inline-flex items-center gap-1 text-caption text-ink-500 hover:text-ink-800"><ArrowLeft className="size-3.5" />Campaigns</Link>
      <PageHeader title={c.title} description={`${c.id} · ${c.channel} to ${c.audience}`} actions={actions} />
      <div className="mb-3 flex flex-wrap items-center gap-2"><CampaignBadge status={c.status} /></div>

      {c.status === 'rejected' && c.rejectedReason ? (
        <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-800" role="status"><strong>Rejected by {c.rejectedBy?.name ?? 'an approver'}</strong> on {whenIst(c.rejectedAt)}: {c.rejectedReason} {canEdit ? 'Edit it and submit again.' : ''}</p>
      ) : null}
      {c.status === 'pending_approval' ? (
        <p className="mb-3 flex items-start gap-2 rounded-chip bg-caution-50 px-3 py-2 text-body-sm text-caution-800" role="status">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Waiting for approval since {whenIst(c.submittedAt)} (submitted by {c.submittedBy?.name ?? 'an admin'}). {c.youCannotApprove ? 'You wrote or submitted it, so someone else with approval rights must approve it.' : canApprove ? 'Check the content and reach, then approve or reject.' : 'Someone with approval rights will review it.'}</span>
        </p>
      ) : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="delivery">Delivery</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><Overview c={c} /></TabsContent>
        <TabsContent value="delivery"><Delivery c={c} report={report.data} error={report.error} retry={report.reload} /></TabsContent>
        <TabsContent value="activity"><Activity report={report.data} error={report.error} retry={report.reload} /></TabsContent>
      </Tabs>
    </>
  )
}

function Overview({ c }: { c: CampaignRecord }) {
  const fetchReach = useCallback(() => getAudienceReach(c.audienceKey, c.city), [c.audienceKey, c.city])
  const reach = useResource(fetchReach)
  const sms = c.channelKey === 'sms' ? smsInfo(c.body) : null
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <Panel title="Details">
        <KV
          items={[
            ['Channel', <span key="ch" className="inline-flex items-center gap-1.5"><ChannelIcon channel={c.channelKey} className="size-3.5 text-ink-400" />{c.channel}</span>],
            ['Audience', c.audience],
            ['Reach now (opted in)', reach.data ? `${count(reach.data.optedIn)} of ${count(reach.data.total)}` : reach.error ? 'Couldn’t count' : 'Counting…'],
            [c.status === 'sent' ? 'Sent' : c.approvedAt ? 'Goes out' : 'Proposed send time', c.status === 'sent' ? `${whenIst(c.sentAt)} IST` : c.scheduledAt ? `${whenIst(c.scheduledAt)} IST` : 'As soon as it’s approved'],
            ...(c.channelKey === 'sms' ? ([['DLT template id', c.providerTemplateId ?? '—']] as [string, React.ReactNode][]) : []),
            ['Written by', c.createdBy ? `${c.createdBy.name}${c.createdBy.you ? ' (you)' : ''} · ${whenIst(c.createdAt)}` : '—'],
            ['Submitted', c.submittedBy ? `${c.submittedBy.name} · ${whenIst(c.submittedAt)}` : 'Not yet'],
            [c.rejectedBy ? 'Rejected by' : 'Approved by', c.approvedBy ? `${c.approvedBy.name}${c.approvedBy.you ? ' (you)' : ''} · ${whenIst(c.approvedAt)}` : c.rejectedBy ? `${c.rejectedBy.name} · ${whenIst(c.rejectedAt)}` : 'Not yet'],
          ]}
        />
        <p className="mt-4 text-caption text-ink-400">Campaigns reach only people who opted in: patients’ “Offers” and doctors’ “Product updates” in the app’s notification settings. Everyone also gets it in the app’s inbox.</p>
      </Panel>
      <Panel title="Content" description={`As it appears: ${c.channel.toLowerCase()}`}>
        <div className="rounded-card bg-ink-50/60 p-3">
          <ChannelPreview channel={c.channelKey} title={c.title} body={c.body} />
        </div>
        {sms ? <p className="tnum mt-2 text-caption text-ink-500">{sms.length} characters · {sms.encoding} · {sms.segments} SMS segment{sms.segments === 1 ? '' : 's'} per person</p> : null}
        {c.channelKey !== 'in_app' ? (
          <>
            <p className="mt-3 mb-1 text-caption font-medium text-ink-500">In the app’s inbox</p>
            <ChannelPreview channel="in_app" title={c.title} body={c.body} />
          </>
        ) : null}
      </Panel>
    </div>
  )
}

function Delivery({ c, report, error, retry }: { c: CampaignRecord; report: CampaignReport | null; error: string | null; retry: () => void }) {
  if (error) return <ErrorState message={error} onRetry={retry} />
  if (!report) return <Skeleton className="h-64 w-full" />
  const f = report.funnel
  if (!['sending', 'sent'].includes(c.status) || !f.targeted) {
    return <Panel><AllClear>Nothing has been sent yet. The funnel fills in once the campaign goes out.</AllClear></Panel>
  }
  const steps: { label: string; value: number | null; hint?: string; tone: string }[] = [
    { label: 'Targeted', value: f.targeted, hint: 'Opted-in people in the audience', tone: 'bg-brand-200' },
    ...(c.channelKey === 'in_app' ? [] : [{ label: 'Sent (accepted by provider)', value: f.sent, tone: 'bg-brand-500' }, { label: 'Delivered (provider receipt)', value: f.delivered, hint: f.delivered === null ? 'Delivery receipts aren’t connected yet' : undefined, tone: 'bg-vital-500' }]),
    ...(c.channelKey === 'in_app' ? [{ label: 'In the inbox', value: f.sent, tone: 'bg-brand-500' }] : []),
    { label: 'Read in the app inbox', value: f.read, tone: 'bg-vital-600' },
    ...(c.channelKey === 'in_app' ? [] : [{ label: 'Failed', value: f.failed, tone: 'bg-critical-500' }, { label: 'Skipped (opted out, no device or address)', value: f.skipped, tone: 'bg-ink-300' }, ...(f.queued ? [{ label: 'Still queued', value: f.queued, tone: 'bg-caution-400' }] : [])]),
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Delivery funnel" description="From the delivery log; tests aren’t counted">
        <ul className="space-y-3">
          {steps.map((s) => (
            <li key={s.label}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-body-sm">
                <span className="min-w-0 text-ink-700">{s.label}</span>
                <span className="tnum shrink-0 font-semibold text-ink-900">{s.value === null ? '—' : count(s.value)}<span className="ml-1.5 text-caption font-normal text-ink-400">{s.value !== null && f.targeted ? percent((s.value / f.targeted) * 100, 1) : ''}</span></span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink-50">
                <div className={cn('h-full rounded-full', s.tone)} style={{ width: `${s.value && f.targeted ? Math.max(1, (s.value / f.targeted) * 100) : 0}%` }} />
              </div>
              {s.hint ? <p className="mt-0.5 text-caption text-ink-400">{s.hint}</p> : null}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Failures and skips by reason" actions={<Link className="text-caption font-medium text-brand-700 underline" href={`/notifications/deliveries?campaign=${encodeURIComponent(c.id)}`}>Open in delivery log</Link>}>
        {report.failures.length ? (
          <table className="w-full text-left text-body-sm">
            <thead><tr className="text-caption text-ink-400"><th className="pb-1 font-medium">Reason</th><th className="pb-1 text-right font-medium">People</th></tr></thead>
            <tbody>
              {report.failures.map((r) => (
                <tr key={`${r.status}${r.reason}`} className="border-t border-ink-50">
                  <td className="py-1.5 pr-2"><span className={cn('mr-1.5 inline-block size-2 rounded-full', r.status === 'failed' ? 'bg-critical-500' : 'bg-ink-300')} aria-hidden /><span className="break-words text-ink-700">{r.reason}</span> <span className="text-caption text-ink-400">({r.status})</span></td>
                  <td className="tnum py-1.5 text-right font-medium">{count(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <AllClear>No failures or skips.</AllClear>
        )}
      </Panel>
    </div>
  )
}

const ACTION_LABEL: Record<string, string> = { created: 'Created', updated: 'Edited', submitted: 'Submitted for approval', withdrawn: 'Withdrawn', approved: 'Approved', rejected: 'Rejected', sent: 'Sent now', started: 'Sending started', completed: 'Sending finished', cancelled: 'Cancelled', deleted: 'Deleted', test_sent: 'Test sent' }

function Activity({ report, error, retry }: { report: CampaignReport | null; error: string | null; retry: () => void }) {
  if (error) return <ErrorState message={error} onRetry={retry} />
  if (!report) return <Skeleton className="h-48 w-full" />
  return (
    <Panel title="Audit trail" description="Every step, from the audit log (IST)">
      {report.timeline.length ? (
        <ol className="relative ml-2 border-l border-ink-100">
          {report.timeline.map((t, i) => (
            <li key={i} className="mb-4 ml-4 last:mb-0">
              <span className={cn('absolute -left-[5px] mt-1.5 size-2.5 rounded-full ring-2 ring-white', t.action === 'rejected' || t.action === 'cancelled' ? 'bg-critical-500' : t.action === 'approved' || t.action === 'completed' ? 'bg-vital-500' : 'bg-brand-500')} aria-hidden />
              <div className="text-body-sm font-medium text-ink-800">{ACTION_LABEL[t.action] ?? t.action}</div>
              <div className="tnum text-caption text-ink-500">{t.actor} · {whenIst(t.at)}</div>
              {Object.keys(t.details).length ? <div className="mt-0.5 text-caption break-words text-ink-500">{detailText(t.details)}</div> : null}
            </li>
          ))}
        </ol>
      ) : (
        <AllClear>No recorded activity.</AllClear>
      )}
      <p className="mt-4 flex items-center gap-1.5 text-caption text-ink-400"><RotateCcw className="size-3" aria-hidden />The full audit log is in Settings → Audit trail.</p>
    </Panel>
  )
}

function detailText(d: Record<string, unknown>): string {
  const parts: string[] = []
  if (typeof d.reason === 'string') parts.push(`Reason: ${d.reason}`)
  if (typeof d.scheduledAt === 'string') parts.push(d.scheduledAt === 'on approval' ? 'To send on approval' : `Send time ${whenIst(d.scheduledAt)} IST`)
  if (d.sendNow === true) parts.push('Sent at once')
  if (typeof d.recipients === 'number') parts.push(`${count(d.recipients)} recipients`)
  if (typeof d.from === 'string') parts.push(`Was ${d.from.replace('_', ' ')}`)
  if (typeof d.channel === 'string' && !parts.length) parts.push(`Channel: ${d.channel}`)
  return parts.join(' · ')
}

