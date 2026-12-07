import { toast } from 'sonner'
import { getDoctor } from '@/services/doctors.service'
import { listQueue } from '@/services/verification.service'

type Router = { push: (href: string) => void }

/** Application stages still in review: a doctor in one of these is opened at the review, not the profile. */
export const IN_REVIEW = ['submitted', 'in_review', 'docs_requested', 'ready']

/**
 * The oldest application a reviewer can move forward, other than `skip`, or null.
 * Applications sent back to the doctor (docs requested) wait on them, so they're skipped.
 */
export async function nextApplicationId(skip?: string): Promise<string | null> {
  const page = await listQueue({ page: 1, pageSize: 50, sort: { key: 'submittedAt', dir: 'asc' } })
  return page.rows.find((a) => a.id !== skip && a.status !== 'docs_requested')?.id ?? null
}

/** Opens the oldest application waiting for review, or says the queue is clear. */
export async function openNextApplication(router: Router, skip?: string) {
  try {
    const next = await nextApplicationId(skip)
    if (next) router.push(`/doctors/verification/${encodeURIComponent(next)}`)
    else toast.success('No applications are waiting for review')
  } catch {
    router.push('/doctors/verification')
  }
}

/** A doctor whose application is in review opens at the step-by-step review; anyone else at their profile. */
export async function openDoctorOrReview(router: Router, d: { id: string; verificationStatus?: string | null }) {
  if (!d.verificationStatus || !IN_REVIEW.includes(d.verificationStatus)) return router.push(`/doctors/${d.id}`)
  try {
    const detail = await getDoctor(d.id)
    router.push(detail.application ? `/doctors/verification/${encodeURIComponent(detail.application.id)}` : `/doctors/${d.id}`)
  } catch {
    router.push(`/doctors/${d.id}`)
  }
}
