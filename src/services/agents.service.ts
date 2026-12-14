// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/agents.service'
import * as mock from './mock/agents.service'

const impl: typeof mock = LIVE ? live : mock
export const {
  listAgents,
  getAgentStats,
  revealAgentContact,
  setAgentPassword,
  changeAgentMobile,
  exportAgents,
  bulkAgents,
  getFieldAgent,
  updateFieldAgent,
  registerFieldAgent,
  setAgentStatus,
  listAgentJobs,
  listAgentDeliveries,
  getAgentPerformance,
  getAgentCash,
  depositAgentCash,
  adjustAgentCash,
  getAgentTimeline,
  listAgentNotes,
  addAgentNote,
  setAgentNotePinned,
  listServiceAreas,
} = impl
export * from './agents.types'
