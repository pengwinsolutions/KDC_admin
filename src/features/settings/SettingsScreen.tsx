'use client'
import { LIVE } from '@/lib/api/config'
import { Bell, Building2, FlaskRound, Landmark, Pencil, RotateCcw, ShieldCheck, Stethoscope } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { ErrorState, KV, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useResource } from '@/hooks/useResource'
import { dateTime, rupee } from '@/lib/format'
import { plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { getSettings, listAudit, resetDemoData, updateSettings } from '@/services/settings.service'
import { useAppStore } from '@/store/app.store'
import { confirmAction, openForm, type FormField } from '@/store/overlay.store'
import type { AuditEntry, SystemSettings } from '@/types'
import { PharmacyMoneyPanel } from '../pharmacy-finance/PharmacyMoneyPanel'
import { FeatureFlagsPanel } from './FeatureFlagsPanel'
import { IntegrationsPanel } from './IntegrationsPanel'

interface Section {
  id: string
  title: string
  description: string
  icon: typeof Bell
  fields: FormField[]
  rows: (s: SystemSettings) => [string, React.ReactNode][]
}

const onOff = (v: boolean) => (v ? 'On' : 'Off')

const SECTIONS: Section[] = [
  {
    id: 'general', title: 'Organisation', description: 'Details shown on invoices and emails.', icon: Building2,
    fields: [
      { name: 'companyName', label: 'Legal name', required: true, full: true },
      { name: 'supportEmail', label: 'Support email', type: 'email', required: true },
      { name: 'supportPhone', label: 'Support phone', required: true },
      { name: 'gstin', label: 'GSTIN', required: true, validate: (v) => (/^[0-9A-Z]{15}$/.test(String(v).trim()) ? undefined : 'GSTIN must be 15 characters.') },
      { name: 'timezone', label: 'Time zone', type: 'select', required: true, options: plainOpts(['Asia/Kolkata (IST)']) },
    ],
    rows: (s) => [['Legal name', s.companyName], ['GSTIN', s.gstin], ['Support email', s.supportEmail], ['Support phone', s.supportPhone], ['Time zone', s.timezone]],
  },
  {
    id: 'booking', title: 'Booking and fees', description: 'Applied to new bookings.', icon: Stethoscope,
    fields: [
      { name: 'platformFee', label: 'Platform fee (₹)', type: 'number', required: true, min: 0, max: 500 },
      { name: 'cancellationHours', label: 'Free cancellation (hours)', type: 'number', required: true, min: 0, max: 72 },
      { name: 'videoMinutes', label: 'Video slot (min)', type: 'number', required: true, min: 5, max: 60 },
      { name: 'audioMinutes', label: 'Audio slot (min)', type: 'number', required: true, min: 5, max: 60 },
      { name: 'clinicMinutes', label: 'In-person slot (min)', type: 'number', required: true, min: 5, max: 90 },
    ],
    rows: (s) => [['Platform fee', rupee(s.platformFee)], ['Free cancellation', `${s.cancellationHours} ${s.cancellationHours === 1 ? 'hour' : 'hours'} before`], ['Video slot', `${s.videoMinutes} min`], ['Audio slot', `${s.audioMinutes} min`], ['In-person slot', `${s.clinicMinutes} min`]],
  },
  {
    id: 'finance', title: 'Finance and tax', description: 'Commission, TDS and settlement cycle.', icon: Landmark,
    fields: [
      { name: 'defaultCommission', label: 'Default commission (%)', type: 'number', required: true, min: 0, max: 50 },
      { name: 'tdsRate', label: 'TDS rate, Section 194J (%)', type: 'number', required: true, min: 0, max: 30 },
      { name: 'tdsThreshold', label: 'TDS threshold (₹)', type: 'number', required: true, min: 0 },
      { name: 'gstOnPlatformFee', label: 'GST on platform fee (%)', type: 'number', required: true, min: 0, max: 28 },
      { name: 'payoutCycle', label: 'Payout cycle', type: 'select', required: true, options: plainOpts(['Weekly', 'Fortnightly', 'Monthly']) },
    ],
    rows: (s) => [['Default commission', `${s.defaultCommission}%`], ['TDS, Section 194J', `${s.tdsRate}%`], ['TDS threshold', rupee(s.tdsThreshold)], ['GST on platform fee', `${s.gstOnPlatformFee}%`], ['Payout cycle', s.payoutCycle]],
  },
  {
    id: 'security', title: 'Security', description: 'Access rules for this console.', icon: ShieldCheck,
    fields: [
      { name: 'sessionTimeoutMin', label: 'Session timeout (minutes)', type: 'number', required: true, min: 5, max: 480 },
      // Not on the server yet (two-step sign-in is set per admin under Admin users): demo only.
      ...(LIVE ? [] : [
        { name: 'ipAllowlist', label: 'IP allowlist', placeholder: 'Comma separated, blank for any', full: true },
        { name: 'enforce2fa', label: 'Require two-factor authentication', type: 'switch' as const, full: true },
      ]),
      { name: 'maintenanceMode', label: 'Maintenance mode', type: 'switch', full: true },
    ],
    rows: (s) => [['Session timeout', `${s.sessionTimeoutMin} min`], ...(LIVE ? [] : [['Two-factor', onOff(s.enforce2fa)], ['IP allowlist', s.ipAllowlist || 'Any IP']] as [string, string][]), ['Maintenance mode', onOff(s.maintenanceMode)]],
  },
  {
    id: 'notifications', title: 'Notification channels', description: 'Channels used for alerts and campaigns. Credentials are under Integrations.', icon: Bell,
    fields: [
      { name: 'notifyPush', label: 'Push notifications', type: 'switch', full: true },
      { name: 'notifyEmail', label: 'Email', type: 'switch', full: true },
      { name: 'notifySms', label: 'SMS', type: 'switch', full: true },
      // WhatsApp isn't on the server yet: demo only.
      ...(LIVE ? [] : [{ name: 'notifyWhatsapp', label: 'WhatsApp', type: 'switch' as const, full: true }]),
    ],
    rows: (s) => [['Push', onOff(s.notifyPush)], ['Email', onOff(s.notifyEmail)], ['SMS', onOff(s.notifySms)], ...(LIVE ? [] : [['WhatsApp', onOff(s.notifyWhatsapp)]] as [string, string][])],
  },
]

// The server doesn't filter the audit log by person, and these are demo names: demo only.
const auditFilters: FilterDef[] = LIVE ? [] : [{ key: 'actor', label: 'Actors', options: plainOpts(['Nithya Raman', 'Farah Siddiqui', 'Vivek Bhargava', 'Lakshmi Prabhu', 'Anirudh Varma', 'Geeta Menon']) }]
const auditColumns: Column<AuditEntry>[] = [
  { key: 'at', header: 'When', sortable: true, cell: (a) => <span className="whitespace-nowrap">{dateTime(a.at)}</span>, csv: (a) => dateTime(a.at) },
  { key: 'actor', header: 'Who', sortable: !LIVE, cell: (a) => a.actor, csv: (a) => a.actor },
  { key: 'action', header: 'Action', sortable: !LIVE, cell: (a) => <span className="line-clamp-1">{a.action}</span>, csv: (a) => a.action },
  { key: 'entity', header: 'Record', hideBelow: 'md', cell: (a) => <span className="tnum text-ink-500">{a.entity}</span>, csv: (a) => a.entity },
]

export function SettingsScreen() {
  const router = useRouter()
  // ?tab=integrations links straight to a tab (e.g. from a "payments aren't set up" notice).
  const tab = useSearchParams().get('tab') ?? 'config'
  const { data, error, reload } = useResource(getSettings)
  const simulateFailure = useAppStore((s) => s.simulateFailure)
  const setSimulateFailure = useAppStore((s) => s.setSimulateFailure)

  if (error && !simulateFailure) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>

  const edit = (section: Section, current: SystemSettings) =>
    openForm<Partial<SystemSettings>>({
      title: `Edit ${section.title.toLowerCase()}`,
      fields: section.fields,
      initial: current as unknown as Record<string, string | number | boolean>,
      submitLabel: 'Save',
      onSubmit: async (v) => { await act(() => updateSettings(v, section.title), `${section.title} saved`); reload() },
    })

  const reset = () =>
    confirmAction({
      title: 'Reset demo data?', description: 'Every change made in this browser is discarded and the seeded data comes back.', confirmLabel: 'Reset data', destructive: true,
      onConfirm: async () => {
        await act(resetDemoData, 'Demo data reset')
        reload()
        router.refresh()
      },
    })

  return (
    <>
      <PageHeader title="System settings" description="Platform configuration, integrations, features and the audit trail." />
      <Tabs value={tab} onValueChange={(v) => router.replace(v === 'config' ? '/settings' : `/settings?tab=${v}`, { scroll: false })}>
        <TabsList>
          <TabsTrigger value="config">Configuration</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="features">Features</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
          {!LIVE ? <TabsTrigger value="demo">Demo data</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="config">
          {data ? (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {SECTIONS.map((s) => (
                <Panel key={s.id} title={<span className="flex items-center gap-2"><s.icon className="size-4 text-ink-300" />{s.title}</span>} description={s.description} actions={<Button variant="secondary" size="sm" onClick={() => edit(s, data)} aria-label={`Edit ${s.title}`}><Pencil />Edit</Button>}>
                  <KV items={s.rows(data)} />
                </Panel>
              ))}
              <PharmacyMoneyPanel />
            </div>
          ) : error ? <Panel><ErrorState message={error} onRetry={reload} /></Panel> : <Skeleton className="h-96 rounded-card" />}
        </TabsContent>
        <TabsContent value="integrations"><IntegrationsPanel /></TabsContent>
        <TabsContent value="features"><FeatureFlagsPanel /></TabsContent>
        <TabsContent value="audit">
          <DataTable fetcher={listAudit} columns={auditColumns} rowKey={(a) => a.id} filters={auditFilters} searchPlaceholder="Search action or record" defaultSort={{ key: 'at', dir: 'desc' }} exportName="kdc-audit-log" emptyTitle="No audit entries" />
        </TabsContent>
        <TabsContent value="demo">
          <Panel title={<span className="flex items-center gap-2"><FlaskRound className="size-4 text-ink-300" />Demo controls</span>} description="This build has no backend. Data lives in this browser.">
            <div className="flex items-center justify-between gap-4 border-b border-ink-50 py-3">
              <div>
                <p className="font-medium text-ink-800">Simulate API failures</p>
                <p className="text-caption text-ink-400">Every service call fails, so you can see the error states.</p>
              </div>
              <Switch aria-label="Simulate API failures" checked={simulateFailure} onCheckedChange={(v) => { setSimulateFailure(v); fire(async () => v, v ? 'API failures on. Lists will now show their error state.' : 'API failures off', reload) }} />
            </div>
            <div className="flex items-center justify-between gap-4 pt-3">
              <div>
                <p className="font-medium text-ink-800">Reset demo data</p>
                <p className="text-caption text-ink-400">Discards every change saved in this browser.</p>
              </div>
              <Button variant="destructive-soft" onClick={reset}><RotateCcw />Reset data</Button>
            </div>
          </Panel>
        </TabsContent>
      </Tabs>
    </>
  )
}
