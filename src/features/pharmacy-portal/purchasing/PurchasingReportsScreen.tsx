'use client'
import { useCallback, useState } from 'react'
import { ClipboardList, Download, Undo2 } from 'lucide-react'
import { PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useResource } from '@/hooks/useResource'
import { PO_STATUS_LABEL, PO_STATUSES } from '@/services/portal/store'
import { RETURN_REASON_LABEL, RETURN_REASONS, RETURN_STATUS_LABEL, RETURN_STATUSES } from '@/services/portal/stock-control'
import { useStoreCaps, useStoreScope } from '../store-scope'
import { downloadPurchaseOrdersCsv, downloadSupplierReturnsCsv } from './exports'

type Filters = { status: string; supplier: string; reason: string; from: string; to: string }
const EMPTY: Filters = { status: '', supplier: '', reason: '', from: '', to: '' }

/** Purchasing CSV reports from the server (reports.export): purchase orders, and supplier-return lines. Money columns follow inventory.costs. */
export function PurchasingReportsScreen() {
  const { purchasing } = useStoreScope()
  const caps = useStoreCaps()
  const allSuppliers = useCallback(() => purchasing.listSuppliers({ page: 1, pageSize: 500 }), [purchasing])
  const suppliers = useResource(allSuppliers)
  const supplierOptions = [{ value: '', label: 'All suppliers' }, ...(suppliers.data?.rows.map((s) => ({ value: s.code, label: s.name })) ?? [])]
  const money = caps.poMoney ? 'With values at cost (your account has cost access).' : 'Quantities only: values at cost need cost access (inventory.costs).'
  return (
    <>
      <PageHeader title="Purchasing reports" description="CSV files for your accountant or the distributor: up to 5000 rows, UTF-8, opens in Excel." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard
          icon={ClipboardList}
          title="Purchase orders"
          description={`One row per PO: supplier and GSTIN, dates, days overdue, lines and packs ordered / received. ${money}`}
          statusOptions={[{ value: '', label: 'Any status' }, { value: 'overdue', label: 'Overdue' }, ...PO_STATUSES.map((s) => ({ value: s, label: PO_STATUS_LABEL[s] }))]}
          supplierOptions={supplierOptions}
          download={(f) => downloadPurchaseOrdersCsv({ status: f.status && f.status !== 'overdue' ? f.status : undefined, overdue: f.status === 'overdue' ? 'true' : undefined, supplier: f.supplier || undefined, from: f.from || undefined, to: f.to || undefined })}
        />
        <ReportCard
          icon={Undo2}
          title="Supplier returns"
          description={`One row per returned batch: debit note, supplier, medicine, batch, expiry, reason, packs, credit note. ${money}`}
          statusOptions={[{ value: '', label: 'Any status' }, ...RETURN_STATUSES.map((s) => ({ value: s, label: RETURN_STATUS_LABEL[s] }))]}
          supplierOptions={supplierOptions}
          reasons
          download={(f) => downloadSupplierReturnsCsv({ status: f.status || undefined, supplier: f.supplier || undefined, reason: f.reason || undefined, from: f.from || undefined, to: f.to || undefined })}
        />
      </div>
    </>
  )
}

function ReportCard({ icon: Icon, title, description, statusOptions, supplierOptions, reasons, download }: { icon: React.ComponentType<{ className?: string }>; title: string; description: string; statusOptions: { value: string; label: string }[]; supplierOptions: { value: string; label: string }[]; reasons?: boolean; download: (f: Filters) => Promise<void> }) {
  const [f, setF] = useState<Filters>(EMPTY)
  const [busy, setBusy] = useState(false)
  const id = title.toLowerCase().replace(/\W+/g, '-')
  const bad = Boolean(f.from && f.to && f.from > f.to)
  const set = (k: keyof Filters) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Panel title={<span className="inline-flex items-center gap-2"><Icon className="size-4 text-ink-400" aria-hidden />{title}</span>} description={description}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${id}-status`}>Status</Label>
          <Select id={`${id}-status`} value={f.status} onValueChange={set('status')} options={statusOptions} />
        </div>
        <div>
          <Label htmlFor={`${id}-supplier`}>Supplier</Label>
          <Select id={`${id}-supplier`} value={f.supplier} onValueChange={set('supplier')} options={supplierOptions} />
        </div>
        {reasons ? (
          <div className="sm:col-span-2">
            <Label htmlFor={`${id}-reason`}>Reason</Label>
            <Select id={`${id}-reason`} value={f.reason} onValueChange={set('reason')} options={[{ value: '', label: 'Any reason' }, ...RETURN_REASONS.map((r) => ({ value: r, label: RETURN_REASON_LABEL[r] }))]} />
          </div>
        ) : null}
        <div>
          <Label htmlFor={`${id}-from`}>Created from</Label>
          <Input id={`${id}-from`} type="date" value={f.from} max={f.to || undefined} onChange={(e) => set('from')(e.target.value)} />
        </div>
        <div>
          <Label htmlFor={`${id}-to`}>Created to</Label>
          <Input id={`${id}-to`} type="date" value={f.to} min={f.from || undefined} onChange={(e) => set('to')(e.target.value)} aria-invalid={bad} />
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button onClick={() => (setBusy(true), void download(f).finally(() => setBusy(false)))} disabled={busy || bad}><Download />{busy ? 'Preparing…' : 'Download CSV'}</Button>
      </div>
    </Panel>
  )
}
