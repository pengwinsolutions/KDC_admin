'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ChevronRight, PenLine, Search, X } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import { listTemplates } from '@/services/notifications.service'
import type { TemplateEvent } from '@/types'
import { useUrlSync } from '../kdc-store/ui'
import { relative } from '../patients/shared'
import { ChannelIcon, channelLabel, whenIst } from './shared'

export const AUDIENCE_LABEL: Record<TemplateEvent['audience'], string> = { patient: 'Patients', doctor: 'Doctors', agent: 'Field agents', admin: 'Admin team', pharmacy: 'Partner pharmacies' }

/** Notifications → Templates: every message KDC+ sends, by category, with its audience, channels and whether its wording was changed. */
export function TemplatesScreen() {
  const sp = useSearchParams()
  const sync = useUrlSync()
  const res = useResource(listTemplates)
  const [q, setQ] = useState(sp.get('q') ?? '')
  const [audience, setAudience] = useState(sp.get('audience') ?? '')
  const [state, setState] = useState(sp.get('state') ?? '')
  const update = (k: string, value: string, setter: (v: string) => void) => {
    setter(value)
    sync({ [k]: value })
  }

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (res.data ?? []).filter((e) => (!audience || e.audience === audience) && (!state || (state === 'customised' ? e.customised : !e.customised)) && (!t || [e.event, e.description, e.category, ...e.channels.map((c) => `${c.title} ${c.body}`)].some((x) => x.toLowerCase().includes(t))))
  }, [res.data, q, audience, state])
  const groups = useMemo(() => {
    const m = new Map<string, TemplateEvent[]>()
    for (const e of rows) {
      const key = e.category.charAt(0).toUpperCase() + e.category.slice(1)
      m.set(key, [...(m.get(key) ?? []), e])
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [rows])
  const customised = (res.data ?? []).filter((e) => e.customised).length
  const smsMissing = (res.data ?? []).filter((e) => e.channels.some((c) => c.channel === 'sms' && !c.ready)).length

  return (
    <>
      <PageHeader title="Templates" description="The wording of every notification, per channel. Events, audiences and channels are fixed in code; the words can be changed and reset." />
      {res.data ? (
        <p className="tnum mb-3 text-caption text-ink-500">
          {count(res.data.length)} messages · {count(customised)} customised{smsMissing ? <> · <span className="text-caution-700">{count(smsMissing)} SMS without a DLT template id (not sent by SMS until set)</span></> : null}
        </p>
      ) : null}

      <section className="rounded-card bg-white shadow-tile">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <Input value={q} onChange={(e) => update('q', e.target.value, setQ)} placeholder="Search event or wording" aria-label="Search templates" className="pl-9" />
          </div>
          <Select value={audience} onValueChange={(x) => update('audience', x, setAudience)} options={[{ value: '', label: 'All audiences' }, ...Object.entries(AUDIENCE_LABEL).map(([value, label]) => ({ value, label }))]} ariaLabel="Audience" className="w-auto min-w-[150px]" />
          <Select value={state} onValueChange={(x) => update('state', x, setState)} options={[{ value: '', label: 'Default and customised' }, { value: 'customised', label: 'Customised' }, { value: 'default', label: 'Default wording' }]} ariaLabel="Wording" className="w-auto min-w-[170px]" />
          {q || audience || state ? <Button variant="ghost" size="sm" onClick={() => (update('q', '', setQ), update('audience', '', setAudience), update('state', '', setState))}><X />Clear all</Button> : null}
        </div>
        {res.error ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : !res.data ? (
          <div className="space-y-2 px-4 pb-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : !rows.length ? (
          <EmptyState title="No messages match" body="Try another search or clear the filters." />
        ) : (
          groups.map(([category, events]) => (
            <div key={category}>
              <h2 className="border-y border-ink-50 bg-ink-50/60 px-4 py-1 text-micro font-semibold tracking-wide text-ink-500 uppercase">{category} <span className="font-normal">· {events.length}</span></h2>
              <ul>
                {events.map((e) => (
                  <li key={e.event} className="border-b border-ink-50 last:border-b-0">
                    <Link href={`/notifications/templates/${encodeURIComponent(e.event)}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-ink-50/50">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="truncate font-medium text-ink-800">{e.channels[0]?.title}</span>
                          {e.customised ? <StatusBadge label="Customised" tone="info" /> : null}
                          {e.priority === 'urgent' ? <StatusBadge label="Urgent" tone="danger" /> : null}
                        </div>
                        <div className="truncate text-caption text-ink-500">{e.description}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-micro text-ink-400">
                          <code className="text-ink-500">{e.event}</code>
                          <span>· {AUDIENCE_LABEL[e.audience]}</span>
                          <span className="inline-flex items-center gap-1">· {e.channels.map((c) => <span key={c.channel} title={channelLabel(c.channel)} className="inline-flex items-center gap-0.5"><ChannelIcon channel={c.channel} className={c.channel === 'sms' && !c.ready ? 'size-3 text-caution-600' : 'size-3'} />{channelLabel(c.channel)}</span>)}</span>
                          {e.lastEditedAt ? <span title={whenIst(e.lastEditedAt)}>· Edited {relative(e.lastEditedAt)} by {e.lastEditedBy}</span> : null}
                        </div>
                      </div>
                      <PenLine className="hidden size-4 shrink-0 text-ink-300 sm:block" aria-hidden />
                      <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </>
  )
}
