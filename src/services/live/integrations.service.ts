import { api } from '@/lib/api/http'
import type { FeatureFlag, Integration, IntegrationTestResult, IntegrationUpdate } from '@/types'

/** GET /admin/integrations: every provider, with masked secrets. */
export const listIntegrations = () => api.get<Integration[]>('/admin/integrations')

/** PUT /admin/integrations/:key (settings.approve). Config merges; each secret is replaced, removed (null) or kept (absent). */
export const updateIntegration = (key: string, update: IntegrationUpdate) => api.put<Integration>(`/admin/integrations/${encodeURIComponent(key)}`, update)

/** POST /admin/integrations/:key/test. `to`: a mobile (SMS), email address (email) or device token (push) for a real test message. */
export const testIntegration = (key: string, to?: string) => api.post<IntegrationTestResult>(`/admin/integrations/${encodeURIComponent(key)}/test`, to ? { to } : {})

/** GET /admin/feature-flags. */
export const listFeatureFlags = () => api.get<FeatureFlag[]>('/admin/feature-flags')

/** PATCH /admin/feature-flags/:key (settings.edit). */
export const setFeatureFlag = (key: string, enabled: boolean) => api.patch<FeatureFlag>(`/admin/feature-flags/${encodeURIComponent(key)}`, { enabled })
