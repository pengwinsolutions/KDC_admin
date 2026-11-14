// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/notifications.service'
import * as mock from './mock/notifications.service'

const impl: typeof mock = LIVE ? live : mock
export const { listNotifications, setRead, markAllRead, deleteNotification, listCampaigns, createCampaign, cancelCampaign, sendCampaign, deleteCampaign } = impl
