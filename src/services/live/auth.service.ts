import type { AdminSession } from '@/store/session.store'
import { ApiError } from '@/lib/api/errors'

/** Live sign-in has more steps (two-factor, first password): LoginScreen uses src/lib/api/session.ts. */
export function login(...args: [email: string, password: string]): Promise<AdminSession> {
  void args
  return Promise.reject(new ApiError('Use the live sign-in flow.', 400))
}
