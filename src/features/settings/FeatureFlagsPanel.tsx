'use client'
import { ErrorState, Panel, StatusBadge } from '@/components/data/primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { dateTime } from '@/lib/format'
import { fire } from '@/lib/task'
import { listFeatureFlags, setFeatureFlag } from '@/services/integrations.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { FeatureFlag } from '@/types'

const APP = { patient: 'Patient app', doctor: 'Doctor app', agent: 'Agent app', admin: 'Admin panel' } as Record<string, string>

/** Whole features of the apps, switched on or off without an app release (apps pick it up within a minute). */
export function FeatureFlagsPanel() {
  const { data, error, reload } = useResource(listFeatureFlags)
  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!data) return <Skeleton className="h-80 rounded-card" />

  const toggle = (f: FeatureFlag, enabled: boolean) => {
    const go = () => fire(() => setFeatureFlag(f.key, enabled), `${f.description}: ${enabled ? 'on' : 'off'}`, reload)
    if (enabled) return void go()
    confirmAction({
      title: 'Switch this feature off?',
      description: `${f.description}. It disappears from the ${f.apps.map((a) => APP[a] ?? a).join(', ')} for everyone. Anything already booked or ordered carries on.`,
      confirmLabel: 'Switch off',
      destructive: true,
      onConfirm: async () => { await go() },
    })
  }

  return (
    <Panel title="Features" description="Pause a feature everywhere without releasing the apps. The apps pick up changes within a minute.">
      <ul className="divide-y divide-ink-50">
        {data.map((f) => (
          <li key={f.key} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-medium text-ink-800">
                {f.description}
                {f.enabled !== f.defaultEnabled ? <StatusBadge label={f.enabled ? 'On' : 'Paused'} tone={f.enabled ? 'success' : 'pending'} /> : null}
              </p>
              <p className="text-caption text-ink-400">
                {f.apps.map((a) => APP[a] ?? a).join(' · ')}
                {f.updatedAt ? ` · changed ${dateTime(f.updatedAt)}` : ''}
              </p>
            </div>
            <Switch aria-label={f.description} checked={f.enabled} onCheckedChange={(v) => toggle(f, v)} disabled={!can('settings.edit')} title={can('settings.edit') ? undefined : 'Needs settings edit permission'} />
          </li>
        ))}
      </ul>
    </Panel>
  )
}
