'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Eye, HandCoins, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { EmptyState, KV, PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { LIVE } from '@/lib/api/config'
import { dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { listBankAccounts, verifyBankAccount, type DoctorBankAccount } from '@/services/finance-ops.service'
import { openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'

const filters: FilterDef[] = [{ key: 'status', label: 'Statuses', options: [{ value: 'verifying', label: 'To verify' }, { value: 'verified', label: 'Verified' }, { value: 'failed', label: 'Failed' }] }]
const STATUS = { verifying: { label: 'To verify', tone: 'pending' }, verified: { label: 'Verified', tone: 'success' }, failed: { label: 'Failed', tone: 'danger' } } as const
const badge = (a: DoctorBankAccount) => <StatusBadge label={STATUS[a.status].label} tone={STATUS[a.status].tone} />

/**
 * Doctors' payout accounts. A new or changed account starts "verifying" and payouts
 * can't be released to it until operations checks it (a cancelled cheque or a test
 * credit) and verifies it here (payouts.edit). Rejecting tells the doctor why.
 */
export function BankAccountsScreen() {
  const [selected, setSelected] = useState<DoctorBankAccount | null>(null)
  const [signal, reload] = useReloader()
  const canVerify = can('payouts.edit')
  const refresh = () => {
    reload()
    setSelected(null)
  }

  const verify = (a: DoctorBankAccount) =>
    openForm<{ bankName: string; branch: string }>({
      title: `Verify ${a.doctor.name}’s account?`,
      description: `${a.name} ${a.account} · IFSC ${a.ifsc} · ${a.holder}. Payouts can be released to it once verified. Correct the bank name or branch if the check showed otherwise.`,
      fields: [
        { name: 'bankName', label: 'Bank name', placeholder: 'e.g. HDFC Bank', validate: (v) => (String(v).length === 1 ? 'At least 2 characters' : undefined) },
        { name: 'branch', label: 'Branch', placeholder: 'e.g. Banjara Hills', validate: (v) => (String(v).length === 1 ? 'At least 2 characters' : undefined) },
      ],
      initial: { bankName: a.name, branch: a.branch ?? '' },
      submitLabel: 'Verify account',
      onSubmit: async (v) => {
        await act(() => verifyBankAccount(a.id, { approve: true, ...(v.bankName && v.bankName !== a.name ? { bankName: v.bankName } : {}), ...(v.branch && v.branch !== (a.branch ?? '') ? { branch: v.branch } : {}) }), 'Bank account verified')
        refresh()
      },
    })
  const reject = (a: DoctorBankAccount) =>
    openForm<{ reason: string }>({
      title: `Reject ${a.doctor.name}’s account?`,
      description: `${a.name} ${a.account}. The doctor is told why and asked to add the account again.`,
      fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, full: true, placeholder: 'e.g. Holder name doesn’t match the cancelled cheque', validate: (v) => (String(v).length < 3 ? 'At least 3 characters' : String(v).length > 255 ? 'At most 255 characters' : undefined) }],
      submitLabel: 'Reject account',
      onSubmit: async (v) => {
        await act(() => verifyBankAccount(a.id, { approve: false, reason: v.reason }), 'Bank account rejected')
        refresh()
      },
    })

  const columns: Column<DoctorBankAccount>[] = [
    { key: 'doctor', header: 'Doctor', cell: (a) => <PersonCell name={a.doctor.name} sub={a.doctor.code} />, csv: (a) => a.doctor.name },
    { key: 'bank', header: 'Account', cell: (a) => <span className="whitespace-nowrap">{a.name} <span className="tnum text-ink-500">{a.account}</span></span>, csv: (a) => `${a.name} ${a.account}` },
    { key: 'ifsc', header: 'IFSC', hideBelow: 'md', cell: (a) => <span className="tnum">{a.ifsc}</span>, csv: (a) => a.ifsc },
    { key: 'holder', header: 'Holder', hideBelow: 'lg', cell: (a) => <span className="line-clamp-1">{a.holder}</span>, csv: (a) => a.holder },
    { key: 'type', header: 'Type', hideBelow: 'xl', cell: (a) => a.type, csv: (a) => a.type },
    { key: 'submittedAt', header: 'Submitted', hideBelow: 'lg', cell: (a) => <span className="whitespace-nowrap">{dateTime(a.submittedAt)}</span>, csv: (a) => dateTime(a.submittedAt) },
    { key: 'status', header: 'Status', cell: badge, csv: (a) => a.status },
  ]

  const actions = (a: DoctorBankAccount): RowAction[] => [
    { label: 'View account', icon: Eye, onSelect: () => setSelected(a) },
    ...(canVerify && a.status === 'verifying' ? [{ label: 'Verify', icon: CheckCircle2, onSelect: () => verify(a) }, { label: 'Reject', icon: XCircle, destructive: true, onSelect: () => reject(a) }] : []),
  ]

  const header = <PageHeader title="Doctor bank accounts" description="Payouts go only to verified accounts. Check each new account against a cancelled cheque or a test credit, then verify or reject it." actions={<Button variant="secondary" asChild><Link href="/finance/payouts"><HandCoins />Payouts</Link></Button>} />
  if (!LIVE) return <>{header}<EmptyState title="Bank accounts need the KDC+ server" body="Doctors’ payout accounts are kept by the KDC+ backend. Connect the panel to a server to verify them." /></>
  return (
    <>
      {header}
      <DataTable fetcher={listBankAccounts} columns={columns} rowKey={(a) => String(a.id)} filters={filters} initialFilters={{ status: 'verifying' }} searchPlaceholder="Search doctor, holder, IFSC" onRowClick={setSelected} actions={actions} reloadSignal={signal} exportName={can('payouts.approve') ? 'kdc-doctor-bank-accounts' : undefined} emptyTitle="No bank accounts" emptyBody="Nothing waits for a check." />
      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        {selected ? (
          <SheetContent
            title={selected.doctor.name}
            description={`${selected.doctor.code} · ${selected.name} ${selected.account}`}
            badge={badge(selected)}
            footer={canVerify && selected.status === 'verifying' ? <>
              <Button variant="destructive-soft" onClick={() => reject(selected)}><XCircle />Reject</Button>
              <Button onClick={() => verify(selected)}><CheckCircle2 />Verify</Button>
            </> : undefined}
          >
            <KV items={[['Bank', selected.name], ['Account', selected.account], ['IFSC', selected.ifsc], ['Branch', selected.branch ?? '—'], ['Type', selected.type], ['Holder', selected.holder], ['PAN', selected.pan ?? '—'], ['Name on PAN', selected.panHolder ?? '—'], ['Submitted', dateTime(selected.submittedAt)], ['Checked', dateTime(selected.verifiedAt)]]} />
            {selected.failureReason ? <p className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Rejected: {selected.failureReason}</p> : null}
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
