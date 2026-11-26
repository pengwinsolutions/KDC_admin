'use client'
/**
 * Payments & invoices (the app's Payments): what you've spent on KDC+ (net of refunds), every
 * transaction by service (20 at a time), refunds, a recent failed payment with the way to try
 * again, and invoice PDFs (20 at a time).
 */
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { AlertCircle, CreditCard, Download, Loader2, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'
import { errorText } from '@/lib/api/errors'
import { PAYMENTS_PAGE, getSpendSummary, invoicePdf, listInvoices, listPaymentsPage, num, type PaymentType, type PaymentView } from '@/services/portal/patient'
import { Badge, PageHeader, Section, StatTile, rupees, type Tone } from './ui/premium'
import { codeHref, download } from './common'

const STATUS: Record<string, { label: string; tone: Tone }> = {
  paid: { label: 'Paid', tone: 'vital' },
  refunded: { label: 'Refunded', tone: 'ink' },
  partially_refunded: { label: 'Partly refunded', tone: 'caution' },
  failed: { label: 'Failed', tone: 'critical' },
}
/** The server's payment types (`?type=`). */
const SEGMENTS: { id: 'all' | PaymentType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'consultation', label: 'Consults' },
  { id: 'pharmacy', label: 'Pharmacy' },
  { id: 'diagnostics', label: 'Labs' },
  { id: 'membership', label: 'KDC+ Plus' },
]

const getInvoice = (number: string) => download(() => invoicePdf(number), `${number}.pdf`)

export function PatientPaymentsScreen() {
  const summary = useResource(getSpendSummary)
  const invoices = useResource(listInvoices)
  const [segment, setSegment] = useState<'all' | PaymentType>('all')
  const fetchFirst = useCallback(() => listPaymentsPage(1, segment === 'all' ? undefined : segment), [segment])
  const first = useResource(fetchFirst, segment)
  // Later pages, for the segment they were loaded for.
  const [more, setMore] = useState<{ segment: string; rows: PaymentView[]; page: number } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [invoicesShown, setInvoicesShown] = useState(PAYMENTS_PAGE)
  const s = summary.data
  const extra = more?.segment === segment ? more : null
  const rows = first.data ? [...first.data.rows, ...(extra?.rows ?? [])] : null
  const total = first.data?.total ?? 0
  const loadMore = async () => {
    setLoadingMore(true)
    const page = (extra?.page ?? 1) + 1
    try {
      const r = await listPaymentsPage(page, segment === 'all' ? undefined : segment)
      setMore({ segment, rows: [...(extra?.rows ?? []), ...r.rows], page })
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setLoadingMore(false)
    }
  }
  // Recent ones only: an old failed attempt is history (the table keeps it), not something to retry.
  const [now] = useState(() => Date.now())
  const attention = segment === 'all' ? (first.data?.rows ?? []).filter((p) => p.status === 'failed' && now - Date.parse(p.date) < 86_400_000) : []

  return (
    <>
      <PageHeader title="Payments & invoices" subtitle="What you’ve paid KDC+, refunds, and your invoices." />
      <section className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-tile bg-gradient-to-br from-brand-800 to-brand-600 p-4 text-white shadow-card">
          <p className="text-caption font-medium text-white/70">Spent on KDC+</p>
          <p className="tnum mt-1 font-display text-title-md font-extrabold">{s ? rupees(num(s.total)) : <span className="inline-block h-7 w-24 animate-pulse rounded bg-white/20" />}</p>
          {s && num(s.membership) ? <p className="mt-0.5 text-caption text-white/60">Includes KDC+ Plus {rupees(num(s.membership))}</p> : null}
        </div>
        {(
          [
            ['Consultations', s?.consultations],
            ['Pharmacy', s?.pharmacy],
            ['Diagnostics', s?.diagnostics],
          ] as [string, number | undefined][]
        ).map(([k, v]) => (
          <StatTile key={k} label={k} value={v === undefined ? <span className="inline-block h-7 w-20 animate-pulse rounded bg-ink-50" /> : rupees(num(v))} />
        ))}
      </section>

      {attention.length ? (
        <div className="mb-5 space-y-2">
          {attention.map((p) => {
            const href = codeHref(p.ref)
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-tile bg-critical-50/60 p-4 ring-1 ring-inset ring-critical-100" role="status">
                <AlertCircle className="size-5 text-critical-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-semibold text-ink-900">Payment didn’t go through · {p.title}</p>
                  <p className="text-caption text-ink-600">{`${rupees(num(p.amount))} on ${date(p.date)}. No money was taken.`}</p>
                </div>
                {href ? (
                  <Button asChild size="sm" variant="secondary"><Link href={href}><RotateCcw />Try again</Link></Button>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      <Section
        title="Transactions"
        padded={false}
        className="mb-5"
      >
        <div className="px-5 pb-3 sm:px-6">
          <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-ink-50 p-1" role="group" aria-label="Service">
            {SEGMENTS.map((g) => (
              <button key={g.id} type="button" aria-pressed={segment === g.id} onClick={() => setSegment(g.id)} className={cn('shrink-0 rounded-full px-3 py-1 text-caption font-semibold', segment === g.id ? 'bg-white text-ink-900 shadow-tile' : 'text-ink-500 hover:text-ink-800')}>
                {g.label}
              </button>
            ))}
          </div>
        </div>
        <SimpleTable
          rows={rows}
          loading={first.loading}
          error={first.error}
          onRetry={first.reload}
          rowKey={(p) => p.id}
          caption="Payments"
          emptyTitle={segment === 'all' ? 'No payments yet' : 'No payments for this service'}
          columns={[
            {
              key: 'title',
              header: 'For',
              cell: (p) => {
                const href = codeHref(p.ref)
                return (
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="hidden size-9 shrink-0 place-items-center rounded-tile bg-ink-50 text-ink-500 sm:grid"><CreditCard className="size-4" /></span>
                    <div className="min-w-0">
                      <div className="font-medium text-ink-800">{p.title}</div>
                      <div className="tnum text-caption text-ink-400">{href ? <Link href={href} className="hover:text-brand-700 hover:underline">{p.ref}</Link> : p.ref}</div>
                    </div>
                  </div>
                )
              },
            },
            { key: 'date', header: 'Date', hideBelow: 'sm', cell: (p) => <span className="whitespace-nowrap">{date(p.date)}</span> },
            { key: 'method', header: 'Method', hideBelow: 'md', cell: (p) => p.method ?? '—' },
            {
              key: 'amount',
              header: 'Amount',
              align: 'right',
              cell: (p) => (
                <span className="tnum">
                  {rupees(num(p.amount))}
                  {num(p.refundedAmount) > 0 ? <span className="block text-caption text-ink-400">{rupees(num(p.refundedAmount))} refunded</span> : null}
                  {/* Phones: the status sits under the amount (its column is hidden), leaving room for the invoice button. */}
                  <span className="mt-1 block sm:hidden"><Badge tone={STATUS[p.status]?.tone ?? 'ink'}>{STATUS[p.status]?.label ?? humanize(p.status)}</Badge></span>
                </span>
              ),
            },
            { key: 'status', header: 'Status', hideBelow: 'sm', cell: (p) => <Badge tone={STATUS[p.status]?.tone ?? 'ink'}>{STATUS[p.status]?.label ?? humanize(p.status)}</Badge> },
          ]}
          actions={(p) =>
            p.invoiceNumber ? (
              <Button variant="ghost" size="sm" className="shrink-0" onClick={() => void getInvoice(p.invoiceNumber!)} aria-label={`Download invoice ${p.invoiceNumber}`}>
                <Download />
                <span className="hidden sm:inline">Invoice</span>
              </Button>
            ) : null
          }
        />
        {rows && rows.length < total ? (
          <div className="border-t border-ink-50 p-3 text-center">
            <Button variant="secondary" size="sm" onClick={() => void loadMore()} disabled={loadingMore}>
              {loadingMore ? <Loader2 className="animate-spin" /> : null}
              Show {Math.min(PAYMENTS_PAGE, total - rows.length)} more
            </Button>
            <p className="mt-1.5 text-caption text-ink-400">Showing {rows.length} of {total}</p>
          </div>
        ) : null}
      </Section>
      <Section title="Invoices" padded={false}>
        <SimpleTable
          rows={invoices.data ? invoices.data.slice(0, invoicesShown) : null}
          loading={invoices.loading}
          error={invoices.error}
          onRetry={invoices.reload}
          rowKey={(i) => i.number}
          caption="Invoices"
          emptyTitle="No invoices yet"
          columns={[
            { key: 'number', header: 'Invoice', cell: (i) => <span className="tnum font-medium text-ink-800">{i.number}</span> },
            { key: 'purpose', header: 'For', cell: (i) => humanize(i.purpose) },
            { key: 'issued', header: 'Issued', hideBelow: 'sm', cell: (i) => <span className="whitespace-nowrap">{date(i.issuedAt)}</span> },
            { key: 'total', header: 'Total', align: 'right', cell: (i) => <span className="tnum">{rupees(num(i.total))}</span> },
          ]}
          actions={(i) => (
            <Button variant="secondary" size="sm" onClick={() => void getInvoice(i.number)} aria-label={`Download invoice ${i.number}`}>
              <Download />
              <span className="hidden sm:inline">PDF</span>
            </Button>
          )}
        />
        {invoices.data && invoices.data.length > invoicesShown ? (
          <div className="border-t border-ink-50 p-3 text-center">
            <Button variant="secondary" size="sm" onClick={() => setInvoicesShown((n) => n + PAYMENTS_PAGE)}>
              Show {Math.min(PAYMENTS_PAGE, invoices.data.length - invoicesShown)} more
            </Button>
            <p className="mt-1.5 text-caption text-ink-400">Showing {invoicesShown} of {invoices.data.length}</p>
          </div>
        ) : null}
      </Section>
      <p className="mt-4 text-caption text-ink-400">Refunds are credited to the original payment method within 3–5 working days. Invoices are available for every paid transaction.</p>
    </>
  )
}
