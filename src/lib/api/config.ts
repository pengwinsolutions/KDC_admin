/**
 * Where the panel gets its data.
 *
 * Every build, development and production, talks to the live KDC+ API (api.kdcplus.com);
 * sign-in uses the /session routes of this app. NEXT_PUBLIC_KDC_API_URL may point a build at
 * another https KDC+ server (staging); http and localhost addresses are ignored.
 */
const PRODUCTION_API = 'https://api.kdcplus.com/api/v1'

/** Only a secure (https) server that isn't this computer: anything else falls back to the live API. */
const secureRemote = (url?: string): url is string => Boolean(url) && /^https:\/\//i.test(url!) && !/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url!)

/**
 * `next dev` only: NEXT_PUBLIC_KDC_LOCAL_API (e.g. http://localhost:4000/api/v1) points the panel at a
 * backend on this computer. Production builds inline NODE_ENV=production, so this never applies there.
 */
const localDev = (url?: string): url is string => process.env.NODE_ENV === 'development' && Boolean(url) && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url!)

/** The live KDC+ API in every build; NEXT_PUBLIC_KDC_API_URL may name another https server (e.g. staging). */
export const API_URL = (
  localDev(process.env.NEXT_PUBLIC_KDC_LOCAL_API) ? process.env.NEXT_PUBLIC_KDC_LOCAL_API! : secureRemote(process.env.NEXT_PUBLIC_KDC_API_URL) ? process.env.NEXT_PUBLIC_KDC_API_URL! : PRODUCTION_API
).replace(/\/+$/, '')
export const LIVE = API_URL.length > 0
