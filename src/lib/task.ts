import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'

/** Runs a mutation with a success toast. Failures toast and rethrow, so a dialog stays open. */
export async function act<T>(task: () => Promise<T>, success: string | ((result: T) => string)): Promise<T> {
  try {
    const result = await task()
    toast.success(typeof success === 'function' ? success(result) : success)
    return result
  } catch (err) {
    toast.error(errorText(err))
    throw err
  }
}

/**
 * Actions started with fire() and not yet finished, keyed by the task's code and
 * success message, with their start time. The key can't tell rows apart (the
 * row is captured, not in the source text), so only a repeat within
 * DOUBLE_CLICK_MS is treated as a double click and ignored; a deliberate click
 * on another row a moment later still goes through. Server-side state checks
 * reject genuine repeats of one-way actions.
 */
const inFlight = new Map<string, number>()
const DOUBLE_CLICK_MS = 800

/** For direct clicks with no dialog to keep open. A double click is ignored while the first request runs. */
export const fire = <T,>(task: () => Promise<T>, success: string | ((result: T) => string), after?: () => void): Promise<void> => {
  const key = `${task.toString()}\u0000${success.toString()}`
  const started = inFlight.get(key)
  if (started !== undefined && Date.now() - started < DOUBLE_CLICK_MS) return Promise.resolve()
  inFlight.set(key, Date.now())
  return act(task, success)
    .then(() => after?.())
    .catch(() => undefined)
    .finally(() => inFlight.delete(key))
}
