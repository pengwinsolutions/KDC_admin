'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Check, DatabaseBackup, Download, Eye, FolderOpen, Pencil, Plus, Trash2, X } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { ErrorState, KV, PageHeader, Panel, SectionTitle, StatusBadge, type Tone } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { openFile } from '@/features/pharmacy/partner/shared'
import { sizeText } from '@/features/pharmacy-portal/settings/shared'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime } from '@/lib/format'
import { opts } from '@/lib/options'
import { getChecklist, identityFile, listBackups, listIdentityChecks, listProcessors, listRetained } from '@/services/privacy.service'
import { can } from '@/store/session.store'
import { IDENTITY_DOCUMENTS, type BackupRun, type DataProcessor, type IdentityCheck, type OpenedAccount, type RetainedAccount } from '@/types'
import { approveId, deleteProcessor, downloadBackup, openAccount, openProcessorForm, rejectId, startBackup } from './privacy-actions'

const TABS = [
  { id: 'checklist', label: 'Checklist', perm: 'settings.view', Body: Checklist },
  { id: 'ids', label: 'Guardian ID checks', perm: 'patients.view', Body: IdentityChecks },
  { id: 'providers', label: 'Providers', perm: 'settings.view', Body: Providers },
  { id: 'backups', label: 'Backups', perm: 'settings.view', Body: Backups },
  { id: 'deleted', label: 'Deleted accounts', perm: 'audit_logs.view', Body: DeletedAccounts },
]

export function PrivacyScreen() {
  const router = useRouter()
  const param = useSearchParams().get('tab')
  const tabs = TABS.filter((t) => can(t.perm))
  const tab = tabs.find((t) => t.id === param) ?? tabs[0]
  return (
    <>
      <PageHeader title="Privacy & compliance" description="What the data protection law (DPDP Act) asks KDC+ to keep in order." />
      <Tabs value={tab?.id} onValueChange={(t) => router.replace(`/privacy?tab=${t}`, { scroll: false })}>
        <TabsList>
          {tabs.map((t) => <TabsTrigger key={t.id} value={t.id}>{t.label}</TabsTrigger>)}
        </TabsList>
        {tabs.map(({ id, Body }) => <TabsContent key={id} value={id}><Body /></TabsContent>)}
      </Tabs>
    </>
  )
}

function Checklist() {
  const { data, error, reload } = useResource(getChecklist)
  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!data) return <Skeleton className="h-96" />
  const pending = data.pendingIdentityChecks
  return (
    <Panel
      title={`${data.items.filter((i) => i.done).length} of ${data.items.length} done`}
      actions={<Button variant="secondary" asChild><Link href="/settings?open=privacy">Privacy settings</Link></Button>}
    >
      <ul className="divide-y divide-ink-50">
        {data.items.map((i) => (
          <li key={i.key} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-body-sm font-medium text-ink-800">{i.label}</p>
              {i.detail ? <p className="text-caption text-ink-500">{i.detail}</p> : null}
            </div>
            <StatusBadge label={i.done ? 'Done' : 'To do'} tone={i.done ? 'success' : 'pending'} />
          </li>
        ))}
      </ul>
      {pending ? <p className="border-t border-ink-50 pt-3 text-body-sm text-ink-600">{count(pending)} guardian {pending === 1 ? 'ID is' : 'IDs are'} waiting to be checked.</p> : null}
    </Panel>
  )
}

const idFilters: FilterDef[] = [{ key: 'status', label: 'Statuses', options: opts(['pending', 'approved', 'rejected']) }]
const idColumns: Column<IdentityCheck>[] = [
  { key: 'name', header: 'Name', cell: (c) => <span className="font-medium text-ink-800">{c.name ?? '—'}</span> },
  { key: 'patientCode', header: 'Patient', hideBelow: 'md', cell: (c) => <span className="tnum">{c.patientCode}</span> },
  { key: 'document', header: 'Document', hideBelow: 'md', cell: (c) => IDENTITY_DOCUMENTS[c.document] ?? c.document },
  { key: 'submittedAt', header: 'Sent', cell: (c) => dateTime(c.submittedAt) },
  { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
]

function IdentityChecks() {
  const [open, setOpen] = useState<IdentityCheck | null>(null)
  const [signal, reload] = useReloader()
  const decided = () => {
    setOpen(null)
    reload()
  }
  return (
    <>
      <p className="mb-3 text-body-sm text-ink-500">Parents and guardians send an ID to show that an adult consents for a child. The ID is deleted as soon as it is approved or rejected.</p>
      <DataTable fetcher={listIdentityChecks} columns={idColumns} rowKey={(c) => String(c.id)} filters={idFilters} initialFilters={{ status: 'pending' }} searchPlaceholder={null} onRowClick={setOpen} actions={(c) => [{ label: 'Open', icon: Eye, onSelect: () => setOpen(c) }]} reloadSignal={signal} emptyTitle="No IDs sent yet" />
      <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        {open ? <IdentityDrawer c={open} onDecided={decided} /> : null}
      </Sheet>
    </>
  )
}

function IdentityDrawer({ c, onDecided }: { c: IdentityCheck; onDecided: () => void }) {
  const decide = can('patients.approve') && c.status === 'pending'
  return (
    <SheetContent
      title={c.name ?? c.patientCode}
      badge={<StatusBadge status={c.status} />}
      footer={decide ? (
        <>
          <Button variant="destructive-soft" onClick={() => rejectId(c, onDecided)}><X />Reject</Button>
          <Button onClick={() => approveId(c, onDecided)}><Check />Approve</Button>
        </>
      ) : undefined}
    >
      <KV
        items={[
          ['Name', c.name ?? '—'],
          ['Date of birth', date(c.dob)],
          ['Patient code', c.patientCode],
          ['Document', IDENTITY_DOCUMENTS[c.document] ?? c.document],
          ['Sent', dateTime(c.submittedAt)],
          ['Decided', c.reviewedAt ? dateTime(c.reviewedAt) : 'Not yet'],
          ...(c.rejectReason ? [['Reason', c.rejectReason] as [string, string]] : []),
        ]}
      />
      <SectionTitle className="mt-6">Uploaded ID</SectionTitle>
      {c.hasFile ? (
        <>
          {can('patients.approve') ? <Button variant="secondary" onClick={() => void openFile(() => identityFile(c.id))}><Eye />Open the ID</Button> : null}
          <p className="mt-2 text-caption text-ink-500">Check that the name and date of birth match those above. Opening the ID is recorded, and it is deleted once you decide.</p>
        </>
      ) : <p className="text-body-sm text-ink-500">Deleted after it was checked.</p>}
    </SheetContent>
  )
}

const CONTRACT: Record<DataProcessor['contract'], { label: string; tone: Tone }> = { missing: { label: 'Missing', tone: 'pending' }, ended: { label: 'Ended', tone: 'danger' }, signed: { label: 'Signed', tone: 'success' } }
const providerColumns: Column<DataProcessor>[] = [
  { key: 'name', header: 'Provider', cell: (p) => <div><div className="font-medium text-ink-800">{p.name}</div><div className="text-caption text-ink-500">{p.purpose}</div></div>, csv: (p) => p.name },
  { key: 'purpose', header: 'Purpose', csvOnly: true, cell: (p) => p.purpose, csv: (p) => p.purpose },
  { key: 'dataShared', header: 'Data shared', cell: (p) => p.dataShared, csv: (p) => p.dataShared },
  { key: 'countries', header: 'Countries', cell: (p) => p.countries ?? 'Not recorded', csv: (p) => p.countries ?? '' },
  { key: 'inUse', header: 'In use', cell: (p) => (p.inUse ? 'Yes' : 'No'), csv: (p) => (p.inUse ? 'Yes' : 'No') },
  { key: 'contractEndsOn', header: 'Contract ends', cell: (p) => date(p.contractEndsOn), csv: (p) => p.contractEndsOn ?? '' },
  { key: 'contract', header: 'Contract', cell: (p) => <StatusBadge {...CONTRACT[p.contract]} />, csv: (p) => CONTRACT[p.contract].label },
]

function Providers() {
  const [signal, reload] = useReloader()
  const edit = can('settings.edit')
  return (
    <DataTable
      fetcher={listProcessors}
      columns={providerColumns}
      rowKey={(p) => String(p.id)}
      searchPlaceholder={null}
      reloadSignal={signal}
      exportName="kdc-data-providers"
      toolbar={edit ? <Button onClick={() => openProcessorForm(null, reload)}><Plus />Add provider</Button> : undefined}
      onRowClick={edit ? (p) => openProcessorForm(p, reload) : undefined}
      actions={edit ? (p) => [{ label: 'Edit', icon: Pencil, onSelect: () => openProcessorForm(p, reload) }, { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => deleteProcessor(p, reload) }] : undefined}
      emptyTitle="No providers listed"
      emptyBody="Add each company that handles patients’ data for KDC+."
    />
  )
}

const BACKUP: Record<BackupRun['status'], { label: string; tone: Tone }> = { running: { label: 'Running', tone: 'info' }, ok: { label: 'OK', tone: 'success' }, failed: { label: 'Failed', tone: 'danger' } }
const backupColumns: Column<BackupRun>[] = [
  { key: 'startedAt', header: 'Started', cell: (b) => dateTime(b.startedAt) },
  { key: 'status', header: 'Status', cell: (b) => <><StatusBadge {...BACKUP[b.status]} />{b.error ? <p className="mt-1 text-caption break-words text-critical-700">{b.error}</p> : null}</> },
  { key: 'sizeBytes', header: 'Size', align: 'right', cell: (b) => (b.sizeBytes === null ? '—' : sizeText(b.sizeBytes)) },
  { key: 'rowCount', header: 'Rows', align: 'right', cell: (b) => (b.rowCount === null ? '—' : count(b.rowCount)) },
  { key: 'verifiedAt', header: 'Verified', cell: (b) => dateTime(b.verifiedAt) },
]

function Backups() {
  const [signal, reload] = useReloader()
  const [busy, setBusy] = useState(false)
  const allowed = can('settings.approve')
  const run = async () => {
    setBusy(true)
    await startBackup()
    setBusy(false)
    reload()
  }
  return (
    <>
      <p className="mb-3 text-body-sm text-ink-500">A backup can only be opened with the server’s encryption keys. Keep a copy of those keys somewhere else too.</p>
      <DataTable
        fetcher={listBackups}
        columns={backupColumns}
        rowKey={(b) => String(b.id)}
        searchPlaceholder={null}
        reloadSignal={signal}
        toolbar={allowed ? <Button onClick={() => void run()} disabled={busy} aria-busy={busy}><DatabaseBackup />{busy ? 'Backing up… this can take a few minutes' : 'Back up now'}</Button> : undefined}
        actions={allowed ? (b) => (b.available ? [{ label: 'Download', icon: Download, onSelect: () => void downloadBackup(b) }] : []) : undefined}
        emptyTitle="No backups yet"
      />
    </>
  )
}

const retainedColumns: Column<RetainedAccount>[] = [
  { key: 'userId', header: 'Account', cell: (r) => <span className="tnum font-medium text-ink-800">{r.userId}</span> },
  { key: 'deletedAt', header: 'Deleted', cell: (r) => dateTime(r.deletedAt) },
  { key: 'eraseAfter', header: 'Kept until', cell: (r) => date(r.eraseAfter) },
]

function DeletedAccounts() {
  const [opened, setOpened] = useState<OpenedAccount | null>(null)
  return (
    <>
      <p className="mb-3 text-body-sm text-ink-500">Names, contact details and sign-ins of deleted accounts, kept for lawful requests until the date shown. Each opening is recorded.</p>
      <DataTable fetcher={listRetained} columns={retainedColumns} rowKey={(r) => String(r.userId)} searchPlaceholder={null} actions={can('audit_logs.approve') ? (r) => [{ label: 'Open', icon: FolderOpen, onSelect: () => openAccount(r, setOpened) }] : undefined} emptyTitle="No deleted accounts are kept" />
      <Sheet open={Boolean(opened)} onOpenChange={(o) => !o && setOpened(null)}>
        {opened ? (
          <SheetContent title={opened.name ?? `Account ${opened.userId}`} description={`Deleted ${dateTime(opened.deletedAt)}`}>
            <KV
              items={[
                ['Account', opened.userId],
                ['Mobile', opened.mobile ?? '—'],
                ['Email', opened.email ?? '—'],
                ['Joined', dateTime(opened.createdAt)],
                ['Kept until', date(opened.eraseAfter)],
              ]}
            />
            <SectionTitle className="mt-6">Sign-ins</SectionTitle>
            {opened.signIns.length ? (
              <ul className="divide-y divide-ink-50">
                {opened.signIns.map((s, i) => (
                  <li key={i} className="tnum py-2.5 text-body-sm text-ink-800">
                    {dateTime(s.at)} · {s.ip ?? 'No address'}
                    <p className="text-caption break-words text-ink-500">{s.userAgent ?? 'Unknown device'}{s.lastUsedAt ? ` · last used ${dateTime(s.lastUsedAt)}` : ''}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-body-sm text-ink-500">None recorded.</p>}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
