import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { Article, Banner, CmsPage, Faq, ListParams, Paged, PublishStatus } from '@/types'
import type { ArticleInput, BannerInput, FaqInput, PageInput } from '../mock/content.service'

type Collection = 'banners' | 'articles' | 'faqs' | 'pages'

/** The panel's placement labels ↔ the server's placements. */
const PLACEMENT: Record<string, string> = { 'Home hero': 'home_hero', 'Pharmacy top': 'pharmacy_top', 'Diagnostics top': 'diagnostics_top', Membership: 'membership' }

interface ApiBanner extends Omit<Banner, 'placement'> {
  placement: string
  placementKey: string
  subtitle: string | null
  imageUrl: string | null
  sort: number
}
interface ApiArticle extends Article {
  body?: string
  slug?: string
  coverUrl?: string | null
}
interface ApiFaq extends Faq {
  audience: string
  sort: number
}

const toBanner = (b: ApiBanner): Banner => ({ id: b.id, title: b.title, placement: b.placement, link: b.link, status: b.status, startsAt: b.startsAt, endsAt: b.endsAt, clicks: b.clicks })
const toArticle = (a: ApiArticle): Article => ({ id: a.id, title: a.title, category: a.category, author: a.author, summary: a.summary, status: a.status, updatedAt: a.updatedAt, reads: a.reads })
const toFaq = (f: ApiFaq): Faq => ({ id: f.id, question: f.question, answer: f.answer, topic: f.topic, status: f.status, updatedAt: f.updatedAt })

/** The server sorts content itself (banners by start, articles and FAQs by last change). */
const NO_SORT = { title: null, placement: null, startsAt: null, clicks: null, status: null, category: null, updatedAt: null, reads: null, question: null, topic: null }

/** GET /admin/content/banners */
export const listBanners = (params: ListParams): Promise<Paged<Banner>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<ApiBanner>>('/admin/content/banners', listQuery(p, { sort: NO_SORT, filters: { placement: (v) => ({ placement: PLACEMENT[v] ?? v }) } })), toBanner))

/** GET /admin/content/articles */
export const listArticles = (params: ListParams): Promise<Paged<Article>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<ApiArticle>>('/admin/content/articles', listQuery(p, { sort: NO_SORT })), toArticle))

/** GET /admin/content/faqs */
export const listFaqs = (params: ListParams): Promise<Paged<Faq>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<ApiFaq>>('/admin/content/faqs', listQuery(p, { sort: NO_SORT })), toFaq))

/**
 * POST /admin/content/banners, PUT /admin/content/banners/:code. Saving replaces
 * the whole banner, so the subtitle, image and order the panel doesn't edit are
 * carried over. Publishing needs content.approve.
 */
export async function saveBanner(id: string | null, input: BannerInput): Promise<Banner> {
  const placement = PLACEMENT[input.placement]
  if (!placement) throw new ApiError(`Choose a placement: ${Object.keys(PLACEMENT).join(', ')}.`, 422, { placement: ['Choose a placement'] })
  let keep: Partial<Pick<ApiBanner, 'subtitle' | 'imageUrl' | 'sort'>> = {}
  if (id) {
    const found = (await api.get<Paged<ApiBanner>>('/admin/content/banners', { q: id, limit: 5 })).rows.find((b) => b.id === id)
    if (!found) throw new ApiError('Banner not found.', 404)
    keep = { subtitle: found.subtitle, imageUrl: found.imageUrl, sort: found.sort }
  }
  const body = {
    title: input.title,
    placement,
    link: input.link,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    status: input.status,
    ...(keep.subtitle ? { subtitle: keep.subtitle } : {}),
    ...(keep.imageUrl ? { imageUrl: keep.imageUrl } : {}),
    ...(keep.sort !== undefined ? { sort: keep.sort } : {}),
  }
  const saved = id ? await api.put<ApiBanner>(`/admin/content/banners/${encodeURIComponent(id)}`, body) : await api.post<ApiBanner>('/admin/content/banners', body)
  return toBanner(saved)
}

/**
 * POST /admin/content/articles, PUT /admin/content/articles/:code. The server keeps
 * a full article body that the panel's form doesn't edit yet: an update keeps the
 * body, slug and cover; a new article starts with its summary as the body (the
 * server needs at least 20 characters).
 */
export async function saveArticle(id: string | null, input: ArticleInput): Promise<Article> {
  const existing = id ? await api.get<ApiArticle>(`/admin/content/articles/${encodeURIComponent(id)}`) : null
  const body = {
    title: input.title,
    category: input.category,
    author: input.author,
    summary: input.summary,
    status: input.status,
    body: input.body?.trim() || existing?.body || input.summary,
    ...(existing?.slug ? { slug: existing.slug } : {}),
    ...(existing?.coverUrl ? { coverUrl: existing.coverUrl } : {}),
  }
  const saved = id ? await api.put<ApiArticle>(`/admin/content/articles/${encodeURIComponent(id)}`, body) : await api.post<ApiArticle>('/admin/content/articles', body)
  return toArticle(saved)
}

/**
 * POST /admin/content/faqs, PUT /admin/content/faqs/:code. The app it's for
 * (patient by default) and its order are carried over on an update.
 */
export async function saveFaq(id: string | null, input: FaqInput): Promise<Faq> {
  let keep: { audience?: string; sort?: number } = {}
  if (id) {
    const found = (await allPages((page, limit) => api.get<Paged<ApiFaq>>('/admin/content/faqs', { page, limit }))).rows.find((f) => f.id === id)
    if (!found) throw new ApiError('FAQ not found.', 404)
    keep = { audience: found.audience, sort: found.sort }
  }
  const body = { question: input.question, answer: input.answer, topic: input.topic, status: input.status, ...keep }
  const saved = id ? await api.put<ApiFaq>(`/admin/content/faqs/${encodeURIComponent(id)}`, body) : await api.post<ApiFaq>('/admin/content/faqs', body)
  return toFaq(saved)
}

/**
 * GET /admin/content/pages. The server returns every page (there are a handful), so search,
 * the status filter and paging happen here.
 */
export async function listPages(params: ListParams): Promise<Paged<CmsPage>> {
  const all = await api.get<CmsPage[]>('/admin/content/pages')
  const q = params.q?.trim().toLowerCase()
  const status = params.filters?.status
  const rows = all.filter((p) => (!q || `${p.title} ${p.slug}`.toLowerCase().includes(q)) && (!status || p.status === status))
  const start = (params.page - 1) * params.pageSize
  return { rows: rows.slice(start, start + params.pageSize), total: rows.length, page: params.page, pageSize: params.pageSize }
}

/** PUT /admin/content/pages: creates or replaces the page for that slug and app. Publishing needs content.approve. */
export const savePage = (input: PageInput): Promise<CmsPage> => api.put<CmsPage>('/admin/content/pages', input)

/** PATCH /admin/content/:kind/:code/status {status}. Publishing needs content.approve. */
export async function setContentStatus(collection: Collection, id: string, status: PublishStatus): Promise<boolean> {
  await api.patch(`/admin/content/${collection}/${encodeURIComponent(id)}/status`, { status })
  return true
}

/** DELETE /admin/content/:kind/:code. */
export async function deleteContent(collection: Collection, id: string): Promise<boolean> {
  await api.del(`/admin/content/${collection}/${encodeURIComponent(id)}`)
  return true
}
