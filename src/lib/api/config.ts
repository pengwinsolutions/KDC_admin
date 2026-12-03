/**
 * Where the panel gets its data.
 *
 * - Live: `NEXT_PUBLIC_KDC_API_URL` is set (e.g. https://api.kdcplus.com/api/v1). Every
 *   screen talks to the KDC+ backend; sign-in uses the /session routes of this app.
 * - Demo: the variable is unset. The original fictional dataset in the browser, as
 *   before the backend existed. Never use it with real people's data.
 *
 * NEXT_PUBLIC_ values are fixed at build time, so a build is either live or demo.
 */
export const API_URL = (process.env.NEXT_PUBLIC_KDC_API_URL ?? '').replace(/\/+$/, '')
export const LIVE = API_URL.length > 0
