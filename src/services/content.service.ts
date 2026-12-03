// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/content.service'
import * as mock from './mock/content.service'

const impl: typeof mock = LIVE ? live : mock
export const { listBanners, listArticles, listFaqs, listPages, saveBanner, saveArticle, saveFaq, savePage, setContentStatus, deleteContent } = impl
export type { BannerInput, ArticleInput, FaqInput, PageInput } from './mock/content.service'
