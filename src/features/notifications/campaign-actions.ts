import { count } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { approveCampaign, cancelCampaign, deleteCampaign, getAudienceReach, rejectCampaign, submitCampaign, testCampaign, withdrawCampaign } from '@/services/notifications.service'
import { confirmAction } from '@/store/overlay.store'
import type { CampaignRecord } from '@/types'
import { nowMs } from '@/lib/clock'
import { whenIst } from './shared'

/** Maker-checker moves, shared by the list and the detail page. Each confirms what it does; the server re-checks every rule. */

export function submitFlow(c: CampaignRecord, done: () => void) {
  confirmAction({
    title: `Submit “${c.title}” for approval?`,
    description: `Someone else with approval rights reviews it. ${c.scheduledAt ? `If approved, it goes out on ${whenIst(c.scheduledAt)} IST.` : 'If approved, it goes out straight away.'} You can withdraw it until then.`,
    confirmLabel: 'Submit for approval',
    onConfirm: async () => {
      await act(() => submitCampaign(c.id), 'Submitted for approval')
      done()
    },
  })
}

export const withdrawFlow = (c: CampaignRecord, done: () => void) => fire(() => withdrawCampaign(c.id), 'Withdrawn: back to draft', done)

/** A broadcast can't be recalled: say who it reaches, how many, and when, before approving. */
export async function approveFlow(c: CampaignRecord, done: () => void, sendNow = false) {
  const reach = await getAudienceReach(c.audienceKey, c.city).catch(() => null)
  const later = !sendNow && c.scheduledAt && Date.parse(c.scheduledAt) > nowMs()
  confirmAction({
    title: sendNow ? `Approve and send “${c.title}” now?` : `Approve “${c.title}”?`,
    description: `${c.channel} to ${c.audience}${reach ? `: ${count(reach.optedIn)} ${reach.optedIn === 1 ? 'person' : 'people'} who opted in (of ${count(reach.total)})` : ''}. ${later ? `It goes out on ${whenIst(c.scheduledAt)} IST.` : 'It goes out now.'} A sent campaign can’t be recalled. Recorded in the audit log.`,
    confirmLabel: sendNow || !later ? 'Approve and send' : 'Approve',
    onConfirm: async () => {
      await act(() => approveCampaign(c.id, sendNow, c.submittedAt), later ? 'Approved and scheduled' : 'Approved: sending now')
      done()
    },
  })
}

export function rejectFlow(c: CampaignRecord, done: () => void) {
  confirmAction({
    title: `Reject “${c.title}”?`,
    description: 'The maker sees your reason, can change the campaign and submit it again.',
    confirmLabel: 'Reject',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'What needs to change?' },
    onConfirm: async (reason) => {
      await act(() => rejectCampaign(c.id, reason), 'Campaign rejected')
      done()
    },
  })
}

export function cancelFlow(c: CampaignRecord, done: () => void) {
  confirmAction({
    title: `Cancel “${c.title}”?`,
    description: c.status === 'scheduled' ? 'It won’t be sent. This can’t be undone; write a new campaign to send it later.' : 'It won’t be sent. Recorded in the audit log.',
    confirmLabel: 'Cancel campaign',
    destructive: true,
    onConfirm: async () => {
      await act(() => cancelCampaign(c.id), 'Campaign cancelled')
      done()
    },
  })
}

export function deleteFlow(c: CampaignRecord, done: () => void) {
  confirmAction({
    title: `Delete “${c.title}”?`,
    description: 'The campaign is removed. Its audit trail stays.',
    confirmLabel: 'Delete',
    destructive: true,
    onConfirm: async () => {
      await act(() => deleteCampaign(c.id), 'Campaign deleted')
      done()
    },
  })
}

export const testFlow = (c: CampaignRecord, done?: () => void) =>
  fire(() => testCampaign(c.id), (r) => (r.note ? r.note : `Test sent to ${r.to ?? 'your inbox'}`), done)
