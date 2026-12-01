'use client'
import { Archive, Eye, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { count, date, fromDateTimeInputs, toDateInput } from '@/lib/format'
import { nowIso, DAY } from '@/lib/clock'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { LIVE } from '@/lib/api/config'
import { deleteContent, listArticles, listBanners, listFaqs, saveArticle, saveBanner, saveFaq, setContentStatus, type ArticleInput, type BannerInput, type FaqInput } from '@/services/content.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Article, Banner, Faq, PublishStatus } from '@/types'

const STATUS = opts(['draft', 'published', 'archived'])
const statusFilter: FilterDef = { key: 'status', label: 'Statuses', options: STATUS }
// The API calls the KDC+ Plus page's placement "Membership"; people see "Subscription".
const placementLabel = (p: string) => (p === 'Membership' ? 'Subscription' : p)
const PLACEMENTS = plainOpts(['Home hero', 'Pharmacy top', 'Diagnostics top', 'Membership']).map((o) => ({ ...o, label: placementLabel(o.value) }))
const CATEGORIES = plainOpts(['Heart Health', 'Diabetes', 'Women’s Health', 'Preventive Care', 'Using KDC+'])
const TOPICS = plainOpts(['Appointments', 'Payments & Refunds', 'Video Consultation', 'Pharmacy', 'Diagnostics', 'Account & Privacy', 'KDC+ Plus'])

type Collection = 'banners' | 'articles' | 'faqs'

export function ContentScreen() {
  const [signal, reload] = useReloader()
  const [tab, setTab] = useState('banners')

  // Every content change is content.edit's.
  const canEdit = can('content.edit')
  const statusActions = (collection: Collection, row: { id: string; status: PublishStatus }, title: string): RowAction[] => !canEdit ? [] : [
    ...(row.status !== 'published' ? [{ label: 'Publish', icon: Send, onSelect: () => fire(() => setContentStatus(collection, row.id, 'published'), 'Published', reload) }] : []),
    ...(row.status === 'published' ? [{ label: 'Unpublish', icon: Eye, onSelect: () => fire(() => setContentStatus(collection, row.id, 'draft'), 'Moved to draft', reload) }] : []),
    ...(row.status !== 'archived' ? [{ label: 'Archive', icon: Archive, onSelect: () => fire(() => setContentStatus(collection, row.id, 'archived'), 'Archived', reload) }] : []),
    { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Delete “${title}”?`, confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteContent(collection, row.id), 'Deleted'); reload() } }) },
  ]

  const bannerForm = (b?: Banner) => {
    const end = new Date(new Date(nowIso()).getTime() + 30 * DAY).toISOString()
    openForm<Omit<BannerInput, 'startsAt' | 'endsAt'> & { start: string; end: string }>({
      title: b ? 'Edit banner' : 'New banner',
      fields: [
        { name: 'title', label: 'Headline', required: true, full: true },
        { name: 'placement', label: 'Placement', type: 'select', required: true, options: PLACEMENTS },
        { name: 'link', label: 'Link', required: true, placeholder: '/app/offers' },
        { name: 'start', label: 'Starts', type: 'date', required: true },
        { name: 'end', label: 'Ends', type: 'date', required: true, validate: (v, all) => (String(v) < String(all.start) ? 'End date must be after the start date.' : undefined) },
        { name: 'status', label: 'Status', type: 'select', required: true, options: STATUS },
      ],
      initial: b ? { ...b, start: toDateInput(b.startsAt), end: toDateInput(b.endsAt) } : { status: 'draft', link: '/app/offers', start: toDateInput(nowIso()), end: toDateInput(end) },
      submitLabel: b ? 'Save banner' : 'Create banner',
      onSubmit: async ({ start, end: endDate, ...v }) => { await act(() => saveBanner(b?.id ?? null, { ...v, startsAt: fromDateTimeInputs(start, '00:00'), endsAt: fromDateTimeInputs(endDate, '23:59') }), b ? 'Banner updated' : 'Banner created'); reload() },
    })
  }
  const articleForm = (a?: Article) =>
    openForm<ArticleInput>({
      title: a ? 'Edit article' : 'New article',
      fields: [
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES },
        { name: 'author', label: 'Author', required: true, placeholder: 'Dr. Arjun Mehta' },
        { name: 'summary', label: 'Summary', type: 'textarea', required: true, full: true },
        ...(LIVE ? [{ name: 'body' as const, label: 'Article text', type: 'textarea' as const, required: !a, full: true, hint: a ? 'Leave empty to keep the current text.' : 'Paragraphs separated by a blank line.' }] : []),
        { name: 'status', label: 'Status', type: 'select', required: true, options: STATUS, full: true },
      ],
      initial: a ? { ...a } : { status: 'draft' },
      submitLabel: a ? 'Save article' : 'Create article',
      onSubmit: async (v) => { await act(() => saveArticle(a?.id ?? null, v), a ? 'Article updated' : 'Article created'); reload() },
    })
  const faqForm = (f?: Faq) =>
    openForm<FaqInput>({
      title: f ? 'Edit FAQ' : 'New FAQ',
      fields: [
        { name: 'question', label: 'Question', required: true, full: true },
        { name: 'answer', label: 'Answer', type: 'textarea', required: true, full: true },
        { name: 'topic', label: 'Topic', type: 'select', required: true, options: TOPICS },
        { name: 'status', label: 'Status', type: 'select', required: true, options: STATUS },
      ],
      initial: f ? { ...f } : { status: 'draft' },
      submitLabel: f ? 'Save FAQ' : 'Create FAQ',
      onSubmit: async (v) => { await act(() => saveFaq(f?.id ?? null, v), f ? 'FAQ updated' : 'FAQ created'); reload() },
    })

  const bannerColumns: Column<Banner>[] = [
    { key: 'title', header: 'Banner', sortable: true, cell: (b) => <span className="font-medium text-ink-800">{b.title}</span>, csv: (b) => b.title },
    { key: 'placement', header: 'Placement', sortable: true, hideBelow: 'md', cell: (b) => placementLabel(b.placement), csv: (b) => placementLabel(b.placement) },
    { key: 'startsAt', header: 'Runs', sortable: true, hideBelow: 'lg', cell: (b) => <span className="whitespace-nowrap">{date(b.startsAt)} – {date(b.endsAt)}</span>, csv: (b) => date(b.startsAt) },
    { key: 'clicks', header: 'Clicks', sortable: true, align: 'right', cell: (b) => count(b.clicks), csv: (b) => b.clicks },
    { key: 'status', header: 'Status', sortable: true, cell: (b) => <StatusBadge status={b.status} />, csv: (b) => b.status },
  ]
  const articleColumns: Column<Article>[] = [
    { key: 'title', header: 'Article', sortable: true, cell: (a) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{a.title}</div><div className="truncate text-caption text-ink-400">{a.author}</div></div>, csv: (a) => a.title },
    { key: 'category', header: 'Category', sortable: true, hideBelow: 'md', cell: (a) => a.category, csv: (a) => a.category },
    { key: 'updatedAt', header: 'Updated', sortable: true, hideBelow: 'lg', cell: (a) => <span className="whitespace-nowrap">{date(a.updatedAt)}</span>, csv: (a) => date(a.updatedAt) },
    { key: 'reads', header: 'Reads', sortable: true, align: 'right', cell: (a) => count(a.reads), csv: (a) => a.reads },
    { key: 'status', header: 'Status', sortable: true, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
  ]
  const faqColumns: Column<Faq>[] = [
    { key: 'question', header: 'Question', sortable: true, cell: (f) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{f.question}</div><div className="truncate text-caption text-ink-400">{f.answer}</div></div>, csv: (f) => f.question },
    { key: 'topic', header: 'Topic', sortable: true, hideBelow: 'md', cell: (f) => f.topic, csv: (f) => f.topic },
    { key: 'updatedAt', header: 'Updated', sortable: true, hideBelow: 'lg', cell: (f) => <span className="whitespace-nowrap">{date(f.updatedAt)}</span>, csv: (f) => date(f.updatedAt) },
    { key: 'status', header: 'Status', sortable: true, cell: (f) => <StatusBadge status={f.status} />, csv: (f) => f.status },
  ]

  const addLabel = tab === 'banners' ? 'New banner' : tab === 'articles' ? 'New article' : 'New FAQ'
  const add = () => (tab === 'banners' ? bannerForm() : tab === 'articles' ? articleForm() : faqForm())

  return (
    <>
      <PageHeader title="Content management" description="What patients see in the app: banners, articles and FAQs." actions={canEdit ? <Button onClick={add}><Plus />{addLabel}</Button> : undefined} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="banners">Banners</TabsTrigger>
          <TabsTrigger value="articles">Articles</TabsTrigger>
          <TabsTrigger value="faqs">FAQs</TabsTrigger>
        </TabsList>
        <TabsContent value="banners"><DataTable fetcher={listBanners} columns={bannerColumns} rowKey={(r) => r.id} filters={[statusFilter, { key: 'placement', label: 'Placements', options: PLACEMENTS }]} searchPlaceholder="Search banners" onRowClick={canEdit ? bannerForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => bannerForm(r) }] : []), ...statusActions('banners', r, r.title)]} reloadSignal={signal} exportName="kdc-banners" emptyTitle="No banners" /></TabsContent>
        <TabsContent value="articles"><DataTable fetcher={listArticles} columns={articleColumns} rowKey={(r) => r.id} filters={[statusFilter, { key: 'category', label: 'Categories', options: CATEGORIES }]} searchPlaceholder="Search articles" onRowClick={canEdit ? articleForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => articleForm(r) }] : []), ...statusActions('articles', r, r.title)]} reloadSignal={signal} defaultSort={{ key: 'updatedAt', dir: 'desc' }} exportName="kdc-articles" emptyTitle="No articles" /></TabsContent>
        <TabsContent value="faqs"><DataTable fetcher={listFaqs} columns={faqColumns} rowKey={(r) => r.id} filters={[statusFilter, { key: 'topic', label: 'Topics', options: TOPICS }]} searchPlaceholder="Search FAQs" onRowClick={canEdit ? faqForm : undefined} actions={(r) => [...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => faqForm(r) }] : []), ...statusActions('faqs', r, r.question)]} reloadSignal={signal} exportName="kdc-faqs" emptyTitle="No FAQs" /></TabsContent>
      </Tabs>
    </>
  )
}
