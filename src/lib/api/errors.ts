export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 500,
    /** Field-level messages from a 422, keyed by field name. */
    readonly fields: Record<string, string[]> = {},
    /** The rule a refusal names (`errorCode` in the failure envelope), when the server names one. */
    readonly errorCode: string | null = null,
    /** Structured detail sent with `errorCode`, if any. */
    readonly details: Record<string, unknown> | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** The first field message, else the general one: what a toast should say. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const first = Object.values(e.fields)[0]?.[0]
    return first ?? e.message
  }
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.'
}
