'use client'
import * as React from 'react'
import { CheckCircle2, ChevronDown, Copy, ExternalLink, FileUp, FlaskConical, Pencil, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { API_URL, LIVE } from '@/lib/api/config'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { listIntegrations, testIntegration, updateIntegration } from '@/services/integrations.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Integration, IntegrationCheck, IntegrationTestResult } from '@/types'
import { CATEGORIES, PROVIDERS, STATUS, type ConfigField, type ProviderMeta } from './integrations.meta'

const readFile = (file: File) => file.text()
const isBlank = (v: unknown) => v === undefined || v === null || String(v).trim() === ''

/** Every payment, call, push, SMS, email, maps and storage provider, configured and tested from here; `category` shows one type only. */
export function IntegrationsPanel({ category }: { category?: Integration['category'] } = {}) {
  const { data, error, reload } = useResource(listIntegrations)
  const [editing, setEditing] = React.useState<Integration | null>(null)
  const [testing, setTesting] = React.useState<Integration | null>(null)
  // Saving, switching and testing providers are settings.approve's.
  const canManage = can('settings.approve')

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!data) return <Skeleton className="h-96 rounded-card" />

  const toggle = (i: Integration, enabled: boolean) => {
    const go = () => act(() => updateIntegration(i.key, { enabled }), `${PROVIDERS[i.key]?.title ?? i.label} ${enabled ? 'switched on' : 'switched off'}`).then(reload, () => undefined)
    if (enabled) return void go()
    confirmAction({
      title: `Switch off ${PROVIDERS[i.key]?.title ?? i.label}?`,
      description: offWarning(i.category),
      confirmLabel: 'Switch off',
      destructive: true,
      onConfirm: async () => { await go() },
    })
  }

  return (
    <div className="space-y-6">
      {!LIVE ? <p className="rounded-card bg-caution-50 px-4 py-3 text-body-sm text-caution-700">Demo build: settings stay in this browser and nothing is sent to any provider.</p> : null}
      <p className="text-body-sm text-ink-500">
        Credentials are encrypted on the server and never shown again after saving; you’ll see only whether each one is set. Changing anything marks the provider as not tested until you test it again. A provider is used only while it is switched on and its test has passed.
      </p>
      <div className={category ? 'space-y-4' : 'grid grid-cols-1 items-start gap-6 xl:grid-cols-2'}>
      {CATEGORIES.filter((cat) => !category || cat.id === category).map((cat) => {
        const items = data.filter((i) => i.category === cat.id)
        if (!items.length) return null
        return (
          <section key={cat.id} aria-labelledby={`cat-${cat.id}`}>
            <div className={category ? 'sr-only' : 'mb-2 flex items-center gap-2'}>
              <cat.icon className="size-4 text-ink-300" />
              <h3 id={`cat-${cat.id}`} className="font-display text-[15px] font-bold text-ink-900">{cat.title}</h3>
              <span className="hidden truncate text-caption text-ink-400 2xl:inline">{cat.description}</span>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {items.map((i) => <IntegrationCard key={i.key} item={i} canManage={canManage} onEdit={() => setEditing(i)} onTest={() => setTesting(i)} onToggle={(v) => toggle(i, v)} />)}
            </div>
          </section>
        )
      })}
      </div>
      {editing ? <ConfigureDialog item={editing} onClose={() => setEditing(null)} onSaved={(next) => { setEditing(null); reload(); if (next.status !== 'unconfigured') setTesting(next) }} /> : null}
      {testing ? <TestDialog item={testing} onClose={() => { setTesting(null); reload() }} /> : null}
    </div>
  )
}

function offWarning(category: Integration['category']) {
  switch (category) {
    case 'payments': return 'Patients won’t be able to pay online until it’s switched back on. Cash on delivery keeps working where it’s offered.'
    case 'video': return 'Video consultations can’t connect until it’s switched back on.'
    case 'push': return 'Phones stop receiving push notifications. The in-app inbox keeps working.'
    case 'sms': return 'Sign-in codes and text alerts stop being sent.'
    case 'email': return 'Emails (receipts, invoices, account emails) stop being sent.'
    case 'ai': return 'The chat assistant disappears from the patient app until it’s switched back on.'
    default: return 'Features that depend on it stop working until it’s switched back on.'
  }
}

function IntegrationCard({ item, canManage, onEdit, onTest, onToggle }: { item: Integration; canManage: boolean; onEdit: () => void; onTest: () => void; onToggle: (v: boolean) => void }) {
  const meta = PROVIDERS[item.key]
  const status = STATUS[item.status]
  const rows = summary(item, meta)
  const failed = item.lastCheckResult?.checks?.filter((c) => !c.ok) ?? []
  return (
    <Panel
      title={<span className="flex items-center gap-2">{meta?.title ?? item.label}<StatusBadge label={status.label} tone={status.tone} /></span>}
      description={meta?.purpose ?? item.label}
      actions={
        <label className="flex items-center gap-2 text-caption text-ink-500">
          {item.enabled ? 'On' : 'Off'}
          <Switch aria-label={`Use ${meta?.title ?? item.label}`} checked={item.enabled} onCheckedChange={onToggle} disabled={!canManage || (item.status === 'unconfigured' && !item.enabled)} />
        </label>
      }
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-caption text-ink-400">{k}</dt>
            <dd className="tnum truncate text-body-sm text-ink-800" title={typeof v === 'string' ? v : undefined}>{v}</dd>
          </div>
        ))}
      </dl>
      {item.enabled && item.status !== 'valid' && item.liveCheck ? (
        <p className="mt-3 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">Switched on but not in use: test it to start using it.</p>
      ) : null}
      {failed.length ? (
        <ul className="mt-3 space-y-1 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">
          {failed.map((c) => <li key={c.name}>{c.message}</li>)}
        </ul>
      ) : null}
      {item.key === 'payments.cashfree' ? <WebhookHint /> : null}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {canManage ? <Button variant="secondary" size="sm" onClick={onEdit}><Pencil />{item.status === 'unconfigured' ? 'Set up' : 'Edit'}</Button> : null}
        {canManage ? <Button variant="secondary" size="sm" onClick={onTest} disabled={item.status === 'unconfigured'}><FlaskConical />Test</Button> : null}
        {meta?.docs ? <a className="ml-auto inline-flex items-center gap-1 text-caption text-brand-700 hover:underline" href={meta.docs} target="_blank" rel="noreferrer">Provider console<ExternalLink className="size-3" /></a> : null}
      </div>
    </Panel>
  )
}

function summary(item: Integration, meta: ProviderMeta | undefined): [string, React.ReactNode][] {
  const rows: [string, React.ReactNode][] = []
  for (const f of meta?.config ?? []) {
    if (f.advanced) continue
    const v = item.config[f.name]
    rows.push([f.label, f.kind === 'switch' ? (v ? 'Yes' : 'No') : isBlank(v) ? <span className="text-ink-300">Not set</span> : String(v)])
  }
  for (const f of meta?.secrets ?? []) {
    const s = item.secrets[f.name]
    // A file's last characters (e.g. `m" }` of a JSON file) mean nothing: just say it's saved.
    rows.push([f.label, s?.set ? (f.multiline ? 'Saved' : (s.preview ?? 'Set')) : <span className="text-ink-300">Not set</span>])
  }
  if (!meta) for (const [k, s] of Object.entries(item.secrets)) rows.push([k, s.set ? (s.preview ?? 'Set') : 'Not set'])
  rows.push(['Last tested', item.lastCheckedAt ? dateTime(item.lastCheckedAt) : <span className="text-ink-300">Never</span>])
  return rows
}

/** Where Cashfree sends payment and refund events: the API's own address plus the fixed path. */
function WebhookHint() {
  const url = `${API_URL || 'https://api.kdcplus.com/api/v1'}/webhooks/payments/cashfree`
  const local = /localhost|127\.0\.0\.1/.test(url)
  return (
    <div className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-600">
      <div className="flex items-center gap-2">
        <span className="shrink-0 font-medium">Webhook URL</span>
        <code className="min-w-0 truncate text-ink-800">{url}</code>
        <button type="button" className="ml-auto shrink-0 text-brand-700 hover:underline" onClick={() => navigator.clipboard?.writeText(url).then(() => toast.success('Webhook URL copied'), () => undefined)} aria-label="Copy webhook URL"><Copy className="size-3.5" /></button>
      </div>
      <p className="mt-1 text-ink-400">
        Cashfree dashboard → Developers → Webhooks → add this URL (version 2023-08-01) for payment and refund events.
        {local ? ' Cashfree can’t reach localhost; payments still confirm in the app, and a tunnel (e.g. ngrok) is needed only to test webhooks.' : ''}
      </p>
    </div>
  )
}

/* ---------------------------------------------------------------- configure */

function ConfigureDialog({ item, onClose, onSaved }: { item: Integration; onClose: () => void; onSaved: (next: Integration) => void }) {
  const meta = PROVIDERS[item.key]
  const initialConfig = Object.fromEntries((meta?.config ?? []).map((f) => [f.name, f.kind === 'switch' ? Boolean(item.config[f.name]) : isBlank(item.config[f.name]) ? '' : String(item.config[f.name])]))
  const [config, setConfig] = React.useState<Record<string, string | boolean>>(initialConfig)
  const [secrets, setSecrets] = React.useState<Record<string, string>>({})
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [advanced, setAdvanced] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  if (!meta) return null
  const configField = (f: ConfigField) => (
    <Field key={f.name} label={f.label} hint={f.hint} error={errors[`config.${f.name}`]}>
      {f.kind === 'switch' ? (
        <Switch aria-label={f.label} checked={Boolean(config[f.name])} onCheckedChange={(v) => setConfig((c) => ({ ...c, [f.name]: v }))} />
      ) : f.kind === 'select' ? (
        <Select
          id={`f-${f.name}`}
          ariaLabel={f.label}
          options={f.options ?? []}
          placeholder={f.placeholder}
          value={String(config[f.name] ?? '')}
          invalid={Boolean(errors[`config.${f.name}`])}
          onValueChange={(v) => setConfig((c) => ({ ...c, [f.name]: v }))}
        />
      ) : (
        <Input
          id={`f-${f.name}`}
          type={f.kind === 'number' ? 'number' : f.kind === 'email' ? 'email' : 'text'}
          inputMode={f.kind === 'number' ? 'numeric' : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={f.placeholder}
          value={String(config[f.name] ?? '')}
          aria-invalid={Boolean(errors[`config.${f.name}`])}
          onChange={(e) => setConfig((c) => ({ ...c, [f.name]: e.target.value }))}
        />
      )}
    </Field>
  )

  /** Firebase's service account: also fills the project ID from the file. */
  const loadSecretFile = async (name: string, file: File) => {
    const text = await readFile(file)
    setSecrets((s) => ({ ...s, [name]: text }))
    if (item.key === 'push.fcm') {
      try {
        const account = JSON.parse(text) as { project_id?: string; type?: string }
        if (account.type !== 'service_account') return setErrors((e) => ({ ...e, [`secrets.${name}`]: 'This isn’t a service account file. In Firebase use Service accounts → Generate new private key.' }))
        setErrors((e) => ({ ...e, [`secrets.${name}`]: '' }))
        if (account.project_id) setConfig((c) => ({ ...c, projectId: account.project_id! }))
      } catch {
        setErrors((e) => ({ ...e, [`secrets.${name}`]: 'This file isn’t valid JSON.' }))
      }
    }
  }

  const save = async () => {
    setErrors({})
    const outConfig: Record<string, unknown> = {}
    for (const f of meta.config) {
      const v = config[f.name]
      if (f.kind === 'switch') outConfig[f.name] = Boolean(v)
      else if (isBlank(v)) {
        if (f.nullable) outConfig[f.name] = null
        else if (!f.advanced && !isBlank(item.config[f.name])) outConfig[f.name] = ''
      } else outConfig[f.name] = f.kind === 'number' ? Number(v) : String(v).trim()
    }
    const outSecrets = Object.fromEntries(Object.entries(secrets).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]))
    setSaving(true)
    try {
      const next = await act(() => updateIntegration(item.key, { config: outConfig, ...(Object.keys(outSecrets).length ? { secrets: outSecrets } : {}) }), `${meta.title} saved`)
      onSaved(next)
    } catch (e) {
      if (e instanceof ApiError) setErrors(Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, v[0] ?? ''])))
    } finally {
      setSaving(false)
    }
  }

  const removeSecret = (name: string, label: string) =>
    confirmAction({
      title: `Remove the ${label.toLowerCase()}?`,
      description: 'The provider can’t be used until a new one is saved.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: async () => { onSaved(await act(() => updateIntegration(item.key, { enabled: false, secrets: { [name]: null } }), `${label} removed`)) },
    })

  const basic = meta.config.filter((f) => !f.advanced)
  const adv = meta.config.filter((f) => f.advanced)
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={`${item.status === 'unconfigured' ? 'Set up' : 'Edit'} ${meta.title}`} description={meta.purpose} className="max-w-xl">
        <DialogBody className="space-y-4">
          {item.enabled ? <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">This provider is in use. Saved changes take effect within a minute, after a successful test.</p> : null}
          {basic.map(configField)}
          {meta.secrets.map((f) => {
            const s = item.secrets[f.name]
            const err = errors[`secrets.${f.name}`]
            return (
              <Field key={f.name} label={f.label} hint={f.hint} error={err}>
                {f.file ? (
                  <FileButton accept={f.file.accept} label={secrets[f.name] ? 'Replace file' : f.file.label} onFile={(file) => void loadSecretFile(f.name, file)} />
                ) : null}
                {f.multiline ? (
                  <Textarea className="mt-2 font-mono text-caption" rows={4} spellCheck={false} autoComplete="off" placeholder={s?.set ? 'Saved. Leave blank to keep it, or upload a new file to replace it.' : 'Paste it here, or upload the file'} value={secrets[f.name] ?? ''} onChange={(e) => setSecrets((x) => ({ ...x, [f.name]: e.target.value }))} aria-invalid={Boolean(err)} />
                ) : (
                  <Input type="password" autoComplete="new-password" spellCheck={false} placeholder={s?.set ? `Saved (${s.preview ?? 'set'}). Leave blank to keep it.` : 'Enter it here'} value={secrets[f.name] ?? ''} onChange={(e) => setSecrets((x) => ({ ...x, [f.name]: e.target.value }))} aria-invalid={Boolean(err)} />
                )}
                {s?.set ? <button type="button" className="mt-1 text-caption text-critical-700 hover:underline" onClick={() => removeSecret(f.name, f.label)}>Remove saved {f.label.toLowerCase()}</button> : null}
              </Field>
            )
          })}
          {adv.length ? (
            <div>
              <button type="button" className="flex items-center gap-1 text-caption font-medium text-ink-500 hover:text-ink-800" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced}>
                <ChevronDown className={`size-3.5 transition-transform ${advanced ? 'rotate-180' : ''}`} />Advanced
              </button>
              {advanced ? <div className="mt-3 space-y-4">{adv.map(configField)}<p className="text-caption text-ink-400">Leave blank to keep the current address. Change these only for a proxy or a test server.</p></div> : null}
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label>{label}</Label>
      {children}
      {error ? <p className="mt-1 text-caption text-critical-700">{error}</p> : hint ? <p className="mt-1 text-caption text-ink-400">{hint}</p> : null}
    </div>
  )
}

function FileButton({ accept, label, onFile }: { accept: string; label: string; onFile: (f: File) => void }) {
  const ref = React.useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
      <Button type="button" variant="secondary" size="sm" onClick={() => ref.current?.click()}><FileUp />{label}</Button>
    </>
  )
}

/* ---------------------------------------------------------------- test */

function TestDialog({ item, onClose }: { item: Integration; onClose: () => void }) {
  const meta = PROVIDERS[item.key]
  const [to, setTo] = React.useState('')
  const [running, setRunning] = React.useState(false)
  const [result, setResult] = React.useState<IntegrationTestResult | null>(null)
  /* SMS can only be tested by sending one: wait for a 10-digit number. */
  const needsNumber = item.key === 'sms.msg91' && to.replace(/\D/g, '').length < 10

  const run = async () => {
    setRunning(true)
    setResult(null)
    try {
      const target = item.key === 'sms.msg91' ? to.replace(/\D/g, '').slice(-10) : to.trim()
      setResult(await testIntegration(item.key, target || undefined))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setRunning(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={`Test ${meta?.title ?? item.label}`} description={item.liveCheck || item.key === 'maps.google' ? 'Checks the saved credentials with the provider itself.' : 'Checks the saved credentials offline.'}>
        <DialogBody className="space-y-4">
          {meta?.testTo ? (
            <Field label={meta.testTo.label} hint={meta.testTo.hint}>
              <Input value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !running && !needsNumber) void run() }} placeholder={meta.testTo.placeholder} autoComplete="off" spellCheck={false} inputMode={item.key === 'email.smtp' ? 'email' : 'text'} />
            </Field>
          ) : null}
          {item.note ? <p className="text-caption text-ink-400">{item.note}</p> : null}
          {result ? <Checks result={result} enabled={item.enabled} /> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>{result ? 'Done' : 'Cancel'}</Button>
          <Button onClick={() => void run()} disabled={running || needsNumber}><FlaskConical />{running ? 'Testing…' : result ? 'Test again' : item.key === 'sms.msg91' ? 'Send test SMS' : to.trim() ? 'Run test and send' : 'Run test'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Checks({ result, enabled }: { result: IntegrationTestResult; enabled: boolean }) {
  return (
    <div className={`rounded-card px-4 py-3 ${result.ok ? 'bg-vital-50' : 'bg-critical-50'}`} role="status">
      <p className={`font-medium ${result.ok ? 'text-vital-700' : 'text-critical-700'}`}>
        {result.ok ? (result.verifiedWithProvider ? 'Working: confirmed with the provider.' : 'Looks right (checked offline).') : 'Not working yet.'}
        {result.ok && !enabled ? ' Switch it on to start using it.' : ''}
      </p>
      <ul className="mt-2 space-y-1.5">
        {result.checks.map((c: IntegrationCheck) => (
          <li key={c.name} className="flex items-start gap-2 text-body-sm">
            {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-vital-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-critical-600" />}
            <span className={c.ok ? 'text-ink-700' : 'text-critical-700'}>{c.message}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
