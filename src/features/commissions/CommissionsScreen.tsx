'use client'
import { FlaskConical, IndianRupee, Pause, Pencil, Pill, Play, Plus, Stethoscope, Trash2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { date, fromDateTimeInputs, humanize, rupee, rupeeCompact, toDateInput } from '@/lib/format'
import { nowIso } from '@/lib/clock'
import { opts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { createRule, deleteRule, getCommissionStats, listLedger, listRules, updateRule, type RuleInput } from '@/services/commissions.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { CommissionLedgerRow, CommissionRule } from '@/types'

const STREAMS = opts(['consultation', 'pharmacy', 'diagnostics'])
const ruleFilters: FilterDef[] = [{ key: 'stream', label: 'Streams', options: STREAMS }, { key: 'status', label: 'Statuses', options: opts(['active', 'paused', 'scheduled']) }]
const ledgerFilters: FilterDef[] = [{ key: 'stream', label: 'Streams', options: STREAMS }]

const ledgerColumns: Column<CommissionLedgerRow>[] = [
  { key: 'at', header: 'Date', cell: (r) => <span className="whitespace-nowrap">{date(r.at)}</span>, csv: (r) => date(r.at) },
  { key: 'ref', header: 'Reference', hideBelow: 'md', cell: (r) => <span className="tnum text-ink-500">{r.ref}</span>, csv: (r) => r.ref },
  { key: 'stream', header: 'Stream', hideBelow: 'md', cell: (r) => humanize(r.stream), csv: (r) => r.stream },
  { key: 'counterparty', header: 'Paid to', cell: (r) => <span className="line-clamp-1">{r.counterparty}</span>, csv: (r) => r.counterparty },
  { key: 'gross', header: 'Gross', align: 'right', hideBelow: 'lg', cell: (r) => rupee(r.gross), csv: (r) => r.gross },
  { key: 'rate', header: 'Rate', align: 'right', cell: (r) => `${r.rate}%`, csv: (r) => r.rate },
  { key: 'commission', header: 'Commission', align: 'right', cell: (r) => rupee(r.commission), csv: (r) => r.commission },
  { key: 'net', header: 'To partner', align: 'right', hideBelow: 'lg', cell: (r) => rupee(r.net), csv: (r) => r.net },
]

export function CommissionsScreen() {
  const [signal, reload] = useReloader()
  const stats = useResource(getCommissionStats, String(signal))

  // A stream default is the Settings value: only its percent can change, and it always applies.
  const editDefault = (rule: CommissionRule) =>
    openForm<{ percent: number }>({
      title: `Edit ${rule.name}`,
      description: 'The platform-wide rate for this stream. It always applies where no other rule matches.',
      fields: [{ name: 'percent', label: 'Commission (%)', type: 'number', required: true, min: 0, max: 50 }],
      initial: { percent: rule.percent },
      submitLabel: 'Save rule',
      onSubmit: async ({ percent }) => {
        await act(() => updateRule(rule.id, { percent }), 'Rule updated')
        reload()
      },
    })

  const form = (rule?: CommissionRule) =>
    rule?.isDefault ? editDefault(rule) :
    openForm<Omit<RuleInput, 'effectiveFrom'> & { effectiveDate: string }>({
      title: rule ? `Edit ${rule.name}` : 'Add commission rule',
      fields: [
        { name: 'name', label: 'Rule name', required: true, full: true },
        { name: 'stream', label: 'Stream', type: 'select', required: true, options: STREAMS },
        { name: 'percent', label: 'Commission (%)', type: 'number', required: true, min: 0, max: 50 },
        { name: 'scope', label: 'Applies to', required: true, full: true, placeholder: 'Specialty: Cardiologist' },
        { name: 'effectiveDate', label: 'Effective from', type: 'date', required: true },
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['active', 'paused']), hint: 'An active rule with a future "Effective from" date shows as scheduled.' },
      ],
      initial: rule ? { ...rule, status: rule.status === 'paused' ? 'paused' : 'active', effectiveDate: toDateInput(rule.effectiveFrom || nowIso()) } : { stream: 'consultation', status: 'active', effectiveDate: toDateInput(nowIso()) },
      submitLabel: rule ? 'Save rule' : 'Add rule',
      onSubmit: async ({ effectiveDate, ...v }) => {
        const input: RuleInput = { ...v, effectiveFrom: fromDateTimeInputs(effectiveDate, '00:00') }
        await act(() => (rule ? updateRule(rule.id, input) : createRule(input)), rule ? 'Rule updated' : 'Rule added')
        reload()
      },
    })

  const ruleColumns: Column<CommissionRule>[] = [
    { key: 'name', header: 'Rule', cell: (r) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{r.name}{r.isDefault ? <span className="ml-1.5 text-caption font-normal text-ink-400">Default</span> : null}</div><div className="truncate text-caption text-ink-400">{r.scope}</div></div>, csv: (r) => r.name },
    { key: 'stream', header: 'Stream', hideBelow: 'md', cell: (r) => humanize(r.stream), csv: (r) => r.stream },
    { key: 'percent', header: 'Rate', align: 'right', cell: (r) => <span className="font-medium">{r.percent}%</span>, csv: (r) => r.percent },
    { key: 'effectiveFrom', header: 'Effective from', hideBelow: 'md', cell: (r) => <span className="whitespace-nowrap">{date(r.effectiveFrom)}</span>, csv: (r) => date(r.effectiveFrom) },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} />, csv: (r) => r.status },
  ]

  // Adding, editing, pausing and deleting rules are commissions.edit's.
  const canEdit = can('commissions.edit')
  const ruleActions = (r: CommissionRule): RowAction[] => !canEdit ? [] : [
    { label: 'Edit rule', icon: Pencil, onSelect: () => form(r) },
    ...(r.isDefault ? [] : [r.status === 'paused' ? { label: 'Resume', icon: Play, onSelect: () => fire(() => updateRule(r.id, { status: 'active' }), 'Rule resumed', reload) } : { label: 'Pause', icon: Pause, onSelect: () => fire(() => updateRule(r.id, { status: 'paused' }), 'Rule paused', reload) }]),
    ...(!r.isDefault ? [{ label: 'Delete', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Delete ${r.name}?`, confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteRule(r.id), 'Rule deleted'); reload() } }) }] : []),
  ]

  const s = stats.data
  return (
    <>
      <PageHeader title="Commission management" description="What KDC+ earns on each stream." actions={canEdit ? <Button onClick={() => form()}><Plus />Add rule</Button> : undefined} />
      <StatRow loading={!s}>
        {s ? (
          <>
            <StatTile label="Earned (60 days)" value={rupeeCompact(s.total)} icon={IndianRupee} />
            <StatTile label="Consultations" value={rupeeCompact(s.consultation)} icon={Stethoscope} />
            <StatTile label="Pharmacy" value={rupeeCompact(s.pharmacy)} icon={Pill} />
            <StatTile label="Diagnostics" value={rupeeCompact(s.diagnostics)} icon={FlaskConical} />
          </>
        ) : null}
      </StatRow>
      <Tabs defaultValue="rules">
        <TabsList>
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
        </TabsList>
        <TabsContent value="rules"><DataTable fetcher={listRules} columns={ruleColumns} rowKey={(r) => r.id} filters={ruleFilters} searchPlaceholder="Search rule or scope" actions={ruleActions} reloadSignal={signal} exportName="kdc-commission-rules" emptyTitle="No rules" /></TabsContent>
        <TabsContent value="ledger"><DataTable fetcher={listLedger} columns={ledgerColumns} rowKey={(r) => r.id} filters={ledgerFilters} searchPlaceholder="Search partner or reference" reloadSignal={signal} defaultSort={{ key: 'at', dir: 'desc' }} exportName="kdc-commission-ledger" emptyTitle="No commission earned in this window" /></TabsContent>
      </Tabs>
    </>
  )
}
