// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/notifications.service'
import * as mock from './mock/notifications.service'

const impl: typeof mock = LIVE ? live : mock
export const {
  // the admin's own inbox
  listNotifications, getInboxSummary, setRead, markAllRead, bulkNotifications, deleteNotification,
  // campaigns (maker-checker)
  fetchCampaigns, getCampaign, getCampaignStats, getCampaignReport, getAudienceCatalog, getAudienceReach, saveCampaign, submitCampaign, withdrawCampaign, approveCampaign, rejectCampaign, sendCampaign, cancelCampaign, testCampaign, deleteCampaign, bulkCampaigns,
  // templates
  listTemplates, saveTemplate, resetTemplate, previewTemplate,
  // delivery log
  listDeliveries, getDeliveryStats, getDeliveryFailures, getChannelHealth, retryDelivery, retryDeliveries,
} = impl
/** Where a notification about a record leads in the panel (live notices carry the record's type and code). */
export { noticeHref } from './live/notifications.service'
