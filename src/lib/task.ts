import { toast } from 'sonner'

/** Runs a mutation with a success toast. Failures toast and rethrow, so a dialog stays open. */
export async function act<T>(task: () => Promise<T>, success: string | ((result: T) => string)): Promise<T> {
  try {
    const result = await task()
    toast.success(typeof success === 'function' ? success(result) : success)
    return result
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Something went wrong.')
    throw err
  }
}

/** For direct clicks with no dialog to keep open. */
export const fire = <T,>(task: () => Promise<T>, success: string | ((result: T) => string), after?: () => void) =>
  act(task, success)
    .then(() => after?.())
    .catch(() => undefined)
